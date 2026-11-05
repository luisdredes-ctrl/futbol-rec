-- WMS de posiciones: esquema para Supabase (PostgreSQL).
-- Ejecutar una vez en Supabase → SQL Editor → New query → Run.

-- Ubicaciones físicas: bodega / rack / posición / altura.
-- id = código que va en la etiqueta QR, ej. "BOD2-R4-N-3".
create table if not exists public.ubicaciones (
  id         text primary key,
  bodega     text not null default '',
  rack       text not null,
  posicion   text not null,
  altura     text not null,
  created_at timestamptz not null default now()
);

-- Qué hay en cada ubicación.
create table if not exists public.stock (
  id           uuid primary key,
  ubicacion_id text not null references public.ubicaciones(id) on update cascade on delete restrict,
  codigo       text not null,
  color        text not null default '',
  talla        text not null default '',
  cajas        integer,
  unidades     integer,
  nota         text not null default '',
  updated_at   timestamptz not null default now(),
  updated_by   text not null default ''
);
create index if not exists stock_codigo_idx on public.stock (codigo);
create index if not exists stock_ubicacion_idx on public.stock (ubicacion_id);

-- Historial de todo lo que pasa en la bodega.
create table if not exists public.movimientos (
  id       bigint generated always as identity primary key,
  fecha    timestamptz not null default now(),
  usuario  text not null default '',
  tipo     text not null,          -- ingreso | traslado | salida | ajuste | eliminacion | importacion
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

-- Seguridad: solo usuarios con sesión iniciada leen y escriben.
alter table public.ubicaciones enable row level security;
alter table public.stock       enable row level security;
alter table public.movimientos enable row level security;

drop policy if exists "usuarios ubicaciones" on public.ubicaciones;
drop policy if exists "usuarios stock" on public.stock;
drop policy if exists "usuarios movimientos leer" on public.movimientos;
drop policy if exists "usuarios movimientos crear" on public.movimientos;

create policy "usuarios ubicaciones" on public.ubicaciones for all to authenticated using (true) with check (true);
create policy "usuarios stock"       on public.stock       for all to authenticated using (true) with check (true);
-- El historial no se edita ni se borra desde la app.
create policy "usuarios movimientos leer"  on public.movimientos for select to authenticated using (true);
create policy "usuarios movimientos crear" on public.movimientos for insert to authenticated with check (true);

-- Actualización en vivo entre celulares.
do $$
begin
  begin alter publication supabase_realtime add table public.ubicaciones; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.stock;       exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.movimientos; exception when duplicate_object then null; end;
end $$;
