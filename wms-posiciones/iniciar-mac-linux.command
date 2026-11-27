#!/bin/bash
# Mac / Linux: doble clic (Mac) o ./iniciar-mac-linux.command. Necesita python3.
cd "$(dirname "$0")"
URL="http://localhost:8080/"
( sleep 1; (command -v open >/dev/null && open "$URL") || xdg-open "$URL" ) >/dev/null 2>&1 &
echo "WMS Posiciones funcionando en $URL  (cierra esta ventana para apagarlo)"
python3 -m http.server 8080 --bind 127.0.0.1
