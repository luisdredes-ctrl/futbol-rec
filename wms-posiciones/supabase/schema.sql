-- WMS de posiciones: esquema para Supabase (PostgreSQL).
-- Ejecutar en Supabase → SQL Editor → New query → Run.
-- Se puede volver a ejecutar sin perder datos (también actualiza la versión anterior).
--
-- Seguridad:
--   · Cada usuario tiene un rol en la tabla "perfiles":
--       admin     → todo: usuarios, plano, borrar ubicaciones, importar.
--       operador  → ingresar, mover, sacar, editar productos, crear ubicaciones y fotos.
--       lectura   → solo buscar y ver.
--       pendiente → no ve nada hasta que un admin le asigne un rol (valor por defecto).
--   · El primer usuario que exista queda como admin.
--   · Las reglas se aplican en el servidor (Row Level Security): aunque alguien
--     modifique la app en su navegador, la base de datos rechaza lo que su rol no permite.
--   · El usuario y la hora de cada cambio los pone el servidor, no el celular.
--   · La tabla "auditoria" guarda una copia de cada cambio (antes y después) y
--     nadie puede editarla ni borrarla desde la app.

-- =====================================================================
-- Tablas
-- =====================================================================

create table if not exists public.ubicaciones (
  id         text primary key,                 -- código de la etiqueta QR, ej. "BOD2-R4-N-3"
  bodega     text not null default '',
  rack       text not null,
  posicion   text not null,
  altura     text not null,
  foto       text not null default '',         -- ruta de la foto en Storage (bucket "fotos")
  created_at timestamptz not null default now()
);
alter table public.ubicaciones add column if not exists foto text not null default '';

-- Dónde está cada rack en el plano 3D (metros) y sus medidas.
create table if not exists public.racks (
  id         text primary key,                 -- ej. "BOD2-R4"
  bodega     text not null default '',
  rack       text not null,
  x          real not null default 0,
  z          real not null default 0,
  rot        integer not null default 0,
  ancho      real not null default 2.7,        -- ancho de cada posición (vano)
  alto       real not null default 1.5,        -- alto de cada nivel
  fondo      real not null default 1.1,
  updated_at timestamptz not null default now()
);

create table if not exists public.stock (
  id           uuid primary key,
  ubicacion_id text not null references public.ubicaciones(id) on update cascade on delete restrict,
  codigo       text not null,
  color        text not null default '',
  talla        text not null default '',
  cajas        integer,
  unidades     integer,
  nota         text not null default '',
  created_at   timestamptz not null default now(),  -- cuándo entró a esta ubicación (para sacar lo más antiguo)
  updated_at   timestamptz not null default now(),
  updated_by   text not null default ''
);
alter table public.stock add column if not exists created_at timestamptz not null default now();
create index if not exists stock_codigo_idx on public.stock (codigo);
create index if not exists stock_ubicacion_idx on public.stock (ubicacion_id);

create table if not exists public.movimientos (
  id       bigint generated always as identity primary key,
  fecha    timestamptz not null default now(),
  usuario  text not null default '',
  tipo     text not null,
  codigo   text not null default '',
  color    text not null default '',
  talla    text not null default '',
  desde    text not null default '',
  hacia    text not null default '',
  cajas    integer,
  unidades integer,
  nota     text not null default ''
);
create index if not exists movimientos_fecha_idx on public.movimientos (fecha desc);

create table if not exists public.perfiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email   text not null default '',
  nombre  text not null default '',
  rol     text not null default 'pendiente',
  creado  timestamptz not null default now()
);

create table if not exists public.auditoria (
  id       bigint generated always as identity primary key,
  fecha    timestamptz not null default now(),
  usuario  text not null default '',
  tabla    text not null,
  accion   text not null,
  registro text not null default '',
  antes    jsonb,
  despues  jsonb
);
create index if not exists auditoria_fecha_idx on public.auditoria (fecha desc);

-- =====================================================================
-- Validaciones (también en el servidor)
-- =====================================================================
do $$
begin
  alter table public.ubicaciones drop constraint if exists ubicaciones_largos;
  alter table public.ubicaciones add constraint ubicaciones_largos check (
    char_length(id) between 1 and 60 and char_length(bodega) <= 30 and char_length(rack) between 1 and 10
    and char_length(posicion) between 1 and 5 and char_length(altura) between 1 and 5 and char_length(foto) <= 200);

  alter table public.racks drop constraint if exists racks_valores;
  alter table public.racks add constraint racks_valores check (
    rot in (0, 90, 180, 270) and x between -500 and 500 and z between -500 and 500
    and ancho between 0.5 and 10 and alto between 0.3 and 5 and fondo between 0.3 and 5);

  alter table public.stock drop constraint if exists stock_valores;
  alter table public.stock add constraint stock_valores check (
    char_length(codigo) between 1 and 64 and char_length(color) <= 60 and char_length(talla) <= 40
    and char_length(nota) <= 500 and (cajas is null or cajas between 0 and 1000000)
    and (unidades is null or unidades between 0 and 100000000));

  alter table public.movimientos drop constraint if exists movimientos_valores;
  alter table public.movimientos add constraint movimientos_valores check (
    tipo in ('ingreso', 'traslado', 'salida', 'ajuste', 'eliminacion', 'importacion')
    and char_length(codigo) <= 64 and char_length(nota) <= 500);

  alter table public.perfiles drop constraint if exists perfiles_rol;
  alter table public.perfiles add constraint perfiles_rol check (rol in ('admin', 'operador', 'lectura', 'pendiente'));
end $$;

-- =====================================================================
-- Funciones de apoyo
-- =====================================================================

-- Correo del usuario que hace la petición (lo entrega Supabase en el token, no el celular).
create or replace function public.wms_email() returns text
language sql stable as $$ select coalesce(auth.jwt() ->> 'email', '') $$;

-- Rol del usuario actual.
create or replace function public.wms_rol() returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select rol from public.perfiles where user_id = auth.uid()), 'pendiente')
$$;

-- Usuario y hora del servidor en cada cambio de stock.
create or replace function public.wms_sellar_stock() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  -- La fecha de entrada nunca puede quedar en el futuro; al actualizar solo puede ir hacia atrás
  -- (cuando se junta con mercadería más antigua). Todo cambio queda en la auditoría.
  if tg_op = 'INSERT' then new.created_at := least(coalesce(new.created_at, now()), now());
  else new.created_at := least(old.created_at, coalesce(new.created_at, old.created_at)); end if;
  if public.wms_email() <> '' then new.updated_by := public.wms_email(); end if;
  return new;
end $$;
drop trigger if exists wms_sellar_stock on public.stock;
create trigger wms_sellar_stock before insert or update on public.stock
  for each row execute function public.wms_sellar_stock();

create or replace function public.wms_sellar_racks() returns trigger
language plpgsql as $$ begin new.updated_at := now(); return new; end $$;
drop trigger if exists wms_sellar_racks on public.racks;
create trigger wms_sellar_racks before insert or update on public.racks
  for each row execute function public.wms_sellar_racks();

-- El historial no acepta fechas ni usuarios inventados.
create or replace function public.wms_sellar_mov() returns trigger
language plpgsql as $$
begin
  new.fecha := now();
  if public.wms_email() <> '' then new.usuario := public.wms_email(); end if;
  return new;
end $$;
drop trigger if exists wms_sellar_mov on public.movimientos;
create trigger wms_sellar_mov before insert on public.movimientos
  for each row execute function public.wms_sellar_mov();

-- Auditoría: copia de cada cambio, escrita por el servidor.
create or replace function public.wms_auditar() returns trigger
language plpgsql security definer set search_path = public as $$
declare fila jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
begin
  insert into public.auditoria (usuario, tabla, accion, registro, antes, despues)
  values (public.wms_email(), tg_table_name, tg_op,
          coalesce(fila ->> 'id', fila ->> 'user_id', ''),
          case when tg_op <> 'INSERT' then to_jsonb(old) end,
          case when tg_op <> 'DELETE' then to_jsonb(new) end);
  return null;
end $$;
drop trigger if exists wms_auditar on public.stock;
drop trigger if exists wms_auditar on public.ubicaciones;
drop trigger if exists wms_auditar on public.racks;
drop trigger if exists wms_auditar on public.perfiles;
create trigger wms_auditar after insert or update or delete on public.stock       for each row execute function public.wms_auditar();
create trigger wms_auditar after insert or update or delete on public.ubicaciones for each row execute function public.wms_auditar();
create trigger wms_auditar after insert or update or delete on public.racks       for each row execute function public.wms_auditar();
create trigger wms_auditar after insert or update or delete on public.perfiles    for each row execute function public.wms_auditar();

-- Nadie puede cambiar su propio rol, ni dejar el sistema sin administradores.
create or replace function public.wms_proteger_perfiles() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and new.user_id <> old.user_id then
    raise exception 'No se puede cambiar el usuario de un perfil';
  end if;
  if tg_op = 'UPDATE' and auth.uid() is not null and new.user_id = auth.uid() and new.rol <> old.rol then
    raise exception 'No puedes cambiar tu propio rol';
  end if;
  if old.rol = 'admin' and (tg_op = 'DELETE' or new.rol <> 'admin')
     and not exists (select 1 from public.perfiles where rol = 'admin' and user_id <> old.user_id) then
    raise exception 'Debe quedar al menos un administrador';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
drop trigger if exists wms_proteger_perfiles on public.perfiles;
create trigger wms_proteger_perfiles before update or delete on public.perfiles
  for each row execute function public.wms_proteger_perfiles();

-- Perfil automático para cada usuario nuevo (sin acceso hasta que un admin le dé rol).
create or replace function public.wms_nuevo_usuario() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.perfiles (user_id, email, rol)
  values (new.id, coalesce(new.email, ''),
          case when not exists (select 1 from public.perfiles where rol = 'admin') then 'admin' else 'pendiente' end)
  on conflict (user_id) do nothing;
  return new;
end $$;
drop trigger if exists wms_nuevo_usuario on auth.users;
create trigger wms_nuevo_usuario after insert on auth.users
  for each row execute function public.wms_nuevo_usuario();

-- Usuarios que ya existían antes de ejecutar este archivo.
insert into public.perfiles (user_id, email, rol)
select id, coalesce(email, ''), 'pendiente' from auth.users
on conflict (user_id) do nothing;
update public.perfiles set rol = 'admin'
where user_id = (select id from auth.users order by created_at limit 1)
  and not exists (select 1 from public.perfiles where rol = 'admin');

-- =====================================================================
-- Permisos por rol (Row Level Security)
-- =====================================================================
alter table public.ubicaciones enable row level security;
alter table public.racks       enable row level security;
alter table public.stock       enable row level security;
alter table public.movimientos enable row level security;
alter table public.perfiles    enable row level security;
alter table public.auditoria   enable row level security;

do $$
declare p record;
begin
  -- Borra las políticas anteriores de estas tablas para recrearlas limpias.
  for p in select policyname, tablename from pg_policies
           where schemaname = 'public' and tablename in ('ubicaciones','racks','stock','movimientos','perfiles','auditoria')
  loop
    execute format('drop policy %I on public.%I', p.policyname, p.tablename);
  end loop;
end $$;

-- Ver: cualquier rol activo.
create policy "ver ubicaciones" on public.ubicaciones for select to authenticated using (public.wms_rol() in ('admin','operador','lectura'));
create policy "ver racks"       on public.racks       for select to authenticated using (public.wms_rol() in ('admin','operador','lectura'));
create policy "ver stock"       on public.stock       for select to authenticated using (public.wms_rol() in ('admin','operador','lectura'));
create policy "ver movimientos" on public.movimientos for select to authenticated using (public.wms_rol() in ('admin','operador','lectura'));

-- Operar la bodega: admin y operador.
create policy "crear ubicaciones"  on public.ubicaciones for insert to authenticated with check (public.wms_rol() in ('admin','operador'));
create policy "editar ubicaciones" on public.ubicaciones for update to authenticated using (public.wms_rol() in ('admin','operador')) with check (public.wms_rol() in ('admin','operador'));
create policy "crear stock"        on public.stock for insert to authenticated with check (public.wms_rol() in ('admin','operador'));
create policy "editar stock"       on public.stock for update to authenticated using (public.wms_rol() in ('admin','operador')) with check (public.wms_rol() in ('admin','operador'));
create policy "borrar stock"       on public.stock for delete to authenticated using (public.wms_rol() in ('admin','operador'));
create policy "crear movimientos"  on public.movimientos for insert to authenticated with check (public.wms_rol() in ('admin','operador'));
-- (sin políticas de update/delete en movimientos: el historial no se puede alterar)

-- Solo administradores.
create policy "borrar ubicaciones" on public.ubicaciones for delete to authenticated using (public.wms_rol() = 'admin');
create policy "crear racks"        on public.racks for insert to authenticated with check (public.wms_rol() = 'admin');
create policy "editar racks"       on public.racks for update to authenticated using (public.wms_rol() = 'admin') with check (public.wms_rol() = 'admin');
create policy "borrar racks"       on public.racks for delete to authenticated using (public.wms_rol() = 'admin');
create policy "ver auditoria"      on public.auditoria for select to authenticated using (public.wms_rol() = 'admin');

-- Perfiles: cada uno ve el suyo; el admin ve y cambia todos.
create policy "ver perfiles"    on public.perfiles for select to authenticated using (user_id = auth.uid() or public.wms_rol() = 'admin');
create policy "editar perfiles" on public.perfiles for update to authenticated using (public.wms_rol() = 'admin') with check (public.wms_rol() = 'admin');

-- =====================================================================
-- Fotos de ubicaciones (Supabase Storage, bucket privado)
-- =====================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos', 'fotos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "wms ver fotos" on storage.objects;
drop policy if exists "wms subir fotos" on storage.objects;
drop policy if exists "wms borrar fotos" on storage.objects;
create policy "wms ver fotos"    on storage.objects for select to authenticated using (bucket_id = 'fotos' and public.wms_rol() in ('admin','operador','lectura'));
create policy "wms subir fotos"  on storage.objects for insert to authenticated with check (bucket_id = 'fotos' and public.wms_rol() in ('admin','operador'));
create policy "wms borrar fotos" on storage.objects for delete to authenticated using (bucket_id = 'fotos' and public.wms_rol() in ('admin','operador'));

-- =====================================================================
-- Actualización en vivo entre celulares
-- =====================================================================
do $$
declare t text;
begin
  foreach t in array array['ubicaciones','racks','stock','movimientos','perfiles'] loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then null;
    end;
  end loop;
end $$;
