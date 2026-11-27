# WMS Posiciones

Sistema para saber **dónde está cada producto** en las bodegas: bodega → rack → posición → altura.
Es una app web que se abre en el celular o en el computador, se puede instalar como app,
escanea códigos QR o de barras y muestra la bodega en **3D**.

## Qué hace

| Pantalla | Para qué sirve |
|---|---|
| **Inicio** | Indicadores: ocupación, productos, cajas, movimientos del día, ocupación por rack y últimos movimientos. También sugiere **consolidar** productos repartidos en varias ubicaciones con saldos chicos. |
| **Buscar** | Escaneas o escribes un código de producto y ves un **resumen por color y talla** con el total y todas sus ubicaciones, además del detalle de cada una. Si escaneas una ubicación, ves qué contiene y su foto. |
| **Plano 3D** | Racks, niveles y cajas dibujados a partir de los datos. Escribe un código y sus ubicaciones se iluminan en azul; toca una caja para ver su detalle. En modo edición, el admin mueve y gira cada rack para que quede como en la bodega real. |
| **Ingresar / Mover / Sacar** | Registra entradas, traslados (totales o parciales) y salidas con motivo. |
| **Despachar** | Si un producto está en varias ubicaciones, indica la cantidad y la app calcula de cuáles sacar (lo más antiguo, lo más accesible, los saldos chicos o la menor cantidad de ubicaciones) y entrega el recorrido ordenado. También se puede ver la ruta en 3D. |
| **Mapa de racks** | Vista frontal de cada rack, con una columna por posición y un piso por altura. |
| **Ubicaciones** | Crea de una vez todas las ubicaciones de un rack e imprime sus etiquetas QR. |
| **Fotos** | Cada ubicación puede tener una foto. Se reduce automáticamente y se le quitan los datos GPS. |
| **Historial** | Cada ingreso, traslado, salida o ajuste, con fecha y usuario. |
| **Importar / Exportar** | Sube el Excel actual ("ADMINISTRACION POSICIONES") y descarga todo en Excel. |
| **Usuarios y seguridad** | (Admin, modo en línea) Roles de cada persona y auditoría de cambios. |

Las ubicaciones tienen un código como `BOD2-R4-N-3` (Bodega 2, Rack 4, Posición N, Altura 3),
que es lo que va dentro del QR de la etiqueta.

### Mismo producto en varias ubicaciones

Cada ubicación guarda su propia cantidad y la fecha en que entró el producto. Ingresar en una
ubicación donde ya está el mismo código, color y talla suma las cantidades; ingresar en otra crea
un registro aparte. Al mover una parte, la fecha de entrada viaja con la mercadería.

### Bodegas

Las bodegas se definen en `js/config.js` (`BODEGAS`): hoy BOD.1, BOD.2, BOD.3, BOD.4 y BOD.8.
Si alguien escribe "bod 2" o solo "2", se guarda como "BOD.2". Cada bodega puede tener un
**nombre** que solo se muestra en pantalla; el código de las etiquetas no cambia.

## Instalar en un computador (Windows)

1. Descarga la carpeta `wms-posiciones` (o el .zip) y extráela, por ejemplo en Documentos.
2. Doble clic en **`Iniciar WMS.bat`**: se abre una ventana negra (el servidor local, déjala abierta)
   y el navegador en `http://localhost:8080`.
3. La primera vez: **Ubicaciones → Crear ubicaciones según el plano** crea todas las ubicaciones de la bodega 1.

En Mac o Linux se usa `iniciar-mac-linux.command` (requiere python3). Más detalle en `INSTALAR.txt`.

## Probarla en 1 minuto (modo local)

Sin configurar nada, la app guarda los datos **solo en el navegador donde se abre**.

```bash
cd wms-posiciones
python3 -m http.server 8080
# abrir http://localhost:8080
```

## Usarla con todo el equipo (modo en línea, gratis)

1. Crea una cuenta y un proyecto en [supabase.com](https://supabase.com). El plan gratuito alcanza.
2. En **SQL Editor → New query**, pega el contenido de [`supabase/schema.sql`](supabase/schema.sql) y presiona **Run**.
   Se puede volver a ejecutar sin perder datos; así también se actualiza una instalación anterior.
3. En **Authentication → Sign In / Providers**, **desactiva "Allow new users to sign up"**.
   Así solo entra quien tú crees.
4. En **Authentication → Users → Add user**, crea un usuario por persona. **El primer usuario queda como administrador**;
   los demás quedan *pendientes* hasta que el admin les asigne un rol en *Usuarios y seguridad*.
5. En **Project Settings → API**, copia la *Project URL* y la *anon public key* y pégalas en [`js/config.js`](js/config.js).
6. Publica la carpeta `wms-posiciones/` en un hosting con **https**, que la cámara necesita
   (Netlify Drop: arrastra la carpeta a <https://app.netlify.com/drop>; o GitHub Pages, Vercel o Cloudflare Pages).
7. En cada celular, abre la dirección y elige **"Agregar a pantalla de inicio"**.

## Seguridad

| Medida | Qué protege |
|---|---|
| **Roles en el servidor** (Row Level Security) | *Admin*: todo. *Operador*: ingresar, mover, sacar y fotos. *Lectura*: solo ver. *Pendiente*: nada. La base de datos rechaza lo que el rol no permite, aunque alguien modifique la app. |
| **Registro de cambios en el servidor** | La tabla `auditoria` guarda cada cambio con su versión anterior y la nueva. Nadie puede editarla ni borrarla desde la app, y solo el admin la ve. |
| **Usuario y hora puestos por el servidor** | El usuario y la hora de cada movimiento salen de la sesión, no del celular, así que no se pueden falsificar. |
| **Historial inalterable** | Los movimientos no se pueden editar ni borrar. |
| **Validaciones en la base de datos** | No acepta cantidades negativas, tipos de movimiento inventados ni textos excesivamente largos. |
| **Protección de los administradores** | Nadie puede cambiar su propio rol, y siempre queda al menos un administrador. |
| **Fotos privadas** | Se guardan en un bucket privado, se ven con enlaces que expiran a los 10 minutos y se limitan a 5 MB, solo en formatos de imagen. |
| **Política de seguridad del navegador (CSP)** | La app solo ejecuta su propio código y solo se conecta a Supabase. Bloquea scripts inyectados. |
| **Exportación segura** | Los textos que empiezan con `=`, `+`, `-` o `@` se exportan como texto, para que no se ejecuten como fórmulas en Excel. |
| **Cierre por inactividad** | La sesión se cierra tras 30 minutos sin uso (se ajusta en `config.js`), pensado para celulares compartidos. |

> La *anon key* puede ir en el código: por sí sola no da acceso a nada, porque la base solo
> responde según el rol del usuario con sesión iniciada.
> Si usas un dominio propio para Supabase, agrégalo a la línea `Content-Security-Policy` de `index.html`.

Recomendado además: activar la verificación en dos pasos (MFA) para los administradores y
programar los respaldos diarios de Supabase (plan Pro), o exportar a Excel cada semana.

## Primeros pasos en la bodega

1. **Ubicaciones**: crea los racks de una bodega piloto e imprime las etiquetas (3 por fila, en hoja A4 o carta).
2. Pega cada etiqueta en su viga, en la posición y altura que corresponda.
3. **Plano 3D → Editar plano**: ubica y gira cada rack, y ajusta el ancho de posición, el alto de nivel y el fondo con las medidas reales.
4. **Importar**: sube el Excel actual de posiciones.
5. Desde ese momento, todo ingreso, traslado o salida se registra en la app escaneando.

## Archivos

```
wms-posiciones/
├── index.html            pantallas
├── css/styles.css        diseño (incluye la impresión de etiquetas)
├── js/config.js          ← aquí van los datos de Supabase
├── js/store.js           datos: modo local o Supabase
├── js/plano3d.js         plano 3D (Three.js)
├── js/app.js             lógica de la app
├── supabase/schema.sql   tablas, roles, auditoría y fotos
├── sw.js, manifest…      instalación como app y funcionamiento sin señal
└── vendor/               librerías y tipografía incluidas (Excel, escáner, QR, Supabase, Three.js, IBM Plex)
```
