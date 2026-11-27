# Servidor local de WMS Posiciones para Windows. No necesita instalar nada:
# usa PowerShell, que ya viene con Windows. Lo abre "Iniciar WMS.bat".
$ErrorActionPreference = 'Stop'
$port = 8080   # no cambiarlo: los datos del modo local quedan guardados para esta direccion
$root = (Resolve-Path (Split-Path -Parent $MyInvocation.MyCommand.Path)).Path.TrimEnd('\') + '\'
$url = "http://localhost:$port/"

$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add($url)
try {
  $listener.Start()
} catch {
  Write-Host ""
  Write-Host "  El puerto $port ya esta en uso. Probablemente WMS Posiciones ya esta abierto en otra ventana." -ForegroundColor Yellow
  Write-Host "  Se abrira el navegador en $url"
  Start-Process $url
  Read-Host "  Presiona Enter para cerrar esta ventana"
  exit 1
}

$types = @{
  '.html' = 'text/html; charset=utf-8'; '.js' = 'text/javascript; charset=utf-8'; '.css' = 'text/css; charset=utf-8'
  '.svg' = 'image/svg+xml'; '.webmanifest' = 'application/manifest+json'; '.json' = 'application/json'
  '.woff2' = 'font/woff2'; '.png' = 'image/png'; '.jpg' = 'image/jpeg'; '.txt' = 'text/plain; charset=utf-8'
}

Write-Host ""
Write-Host "  WMS Posiciones esta funcionando en $url" -ForegroundColor Green
Write-Host "  Deja esta ventana abierta (puede quedar minimizada) mientras usas la app."
Write-Host "  Para apagarla, cierra esta ventana."
Write-Host ""
Start-Process $url

while ($listener.IsListening) {
  $ctx = $listener.GetContext()
  $res = $ctx.Response
  try {
    $rel = [Uri]::UnescapeDataString($ctx.Request.Url.AbsolutePath).TrimStart('/')
    if ($rel -eq '') { $rel = 'index.html' }
    $file = [IO.Path]::GetFullPath([IO.Path]::Combine($root, $rel.Replace('/', '\')))
    if ($file.StartsWith($root, [StringComparison]::OrdinalIgnoreCase) -and [IO.File]::Exists($file)) {
      $bytes = [IO.File]::ReadAllBytes($file)
      $ext = [IO.Path]::GetExtension($file).ToLower()
      if ($types.ContainsKey($ext)) { $res.ContentType = $types[$ext] } else { $res.ContentType = 'application/octet-stream' }
      $res.Headers.Add('Cache-Control', 'no-cache')
      $res.ContentLength64 = $bytes.Length
      $res.OutputStream.Write($bytes, 0, $bytes.Length)
    } else {
      $res.StatusCode = 404
    }
  } catch {
    try { $res.StatusCode = 500 } catch {}
  } finally {
    $res.Close()
  }
}
