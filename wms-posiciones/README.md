# WMS Posiciones

Sistema para saber **dónde está cada producto** en las bodegas: bodega → rack → posición → altura.
Es una app web que se abre en el celular o en el computador, se puede instalar como app y
escanea códigos QR o de barras con la cámara o con una pistola lectora.

## Qué hace

| Pantalla | Para qué sirve |
|---|---|
| **Buscar** | Escaneas o escribes un código de producto y ves en qué ubicaciones está y cuántas cajas o unidades hay. Si escaneas la etiqueta de una ubicación, ves qué contiene. |
| **Ingresar** | Registra un producto en una ubicación. Si el mismo producto (código, color y talla) ya está ahí, suma las cantidades. Si la ubicación no existe, la crea. |
| **Mover** | Eliges el producto, escaneas el destino e indicas cuánto mover (todo o una parte). |
| **Sacar** | Desde cualquier tarjeta: registra una salida o despacho con su motivo. |
| **Mapa** | Dibuja el rack con una columna por posición y un piso por altura, y muestra qué celdas están ocupadas o libres. |
| **Ubicaciones** | Crea de una vez todas las ubicaciones de un rack (ej. posiciones A–O, incluida la Ñ, con 4 alturas) e imprime sus etiquetas QR. |
| **Historial** | Cada ingreso, traslado, salida o ajuste, con fecha y usuario. |
| **Importar / Exportar** | Sube el Excel actual ("ADMINISTRACION POSICIONES") y descarga todo en Excel. |

Las ubicaciones tienen un código como `BOD2-R4-N-3` (Bodega 2, Rack 4, Posición N, Altura 3),
que es lo que va dentro del QR de la etiqueta.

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
3. En **Authentication → Users → Add user**, crea un usuario (correo y contraseña) por cada persona de la bodega.
4. En **Project Settings → API**, copia la *Project URL* y la *anon public key* y pégalas en [`js/config.js`](js/config.js).
5. Publica la carpeta `wms-posiciones/` en un hosting con **https**, que la cámara necesita. Algunas opciones gratis:
   - **Netlify Drop**: arrastra la carpeta a <https://app.netlify.com/drop>.
   - **GitHub Pages**: en *Settings → Pages* del repositorio, publica la rama y la carpeta.
   - **Vercel** o **Cloudflare Pages**.
6. En cada celular, abre la dirección y elige **"Agregar a pantalla de inicio"**.

Los cambios que hace una persona aparecen en vivo en los demás celulares.

> La *anon key* puede ir en el código: los datos quedan protegidos porque la base solo
> responde a usuarios con sesión iniciada (Row Level Security en `schema.sql`).

## Primeros pasos en la bodega

1. **Ubicaciones**: crea los racks de una bodega piloto e imprime las etiquetas (3 por fila, en una hoja A4 o carta).
2. Pega cada etiqueta en su viga, en la posición y altura que corresponda.
3. **Importar**: sube el Excel actual de posiciones. Si la hoja se llama "BOD.2 RACK 4", la bodega se completa sola.
4. Desde ese momento, todo ingreso, traslado o salida se registra en la app escaneando.

## Notas

- **Pistola lectora**: sirve cualquier lector USB o Bluetooth que funcione como teclado. Si el lector
  no escribe bien la **Ñ**, configúralo con distribución de teclado en español.
- **Sin señal**: la app abre igual porque queda guardada en el celular. En modo en línea, guardar
  cambios requiere conexión.
- **Respaldos**: usa *Exportar → Descargar Excel* cada cierto tiempo. En modo en línea, Supabase también guarda respaldos.

## Archivos

```
wms-posiciones/
├── index.html            pantallas
├── css/styles.css        estilos (incluye la impresión de etiquetas)
├── js/config.js          ← aquí van los datos de Supabase
├── js/store.js           datos: modo local o Supabase
├── js/app.js             lógica de la app
├── supabase/schema.sql   tablas: ubicaciones, stock, movimientos
├── sw.js, manifest…      instalación como app y funcionamiento sin señal
└── vendor/               librerías incluidas (Excel, escáner, QR, Supabase)
```
