// Configuración del WMS de posiciones.
//
// Sin datos de Supabase la app funciona en MODO LOCAL: guarda todo en este
// navegador (sirve para probar o para un solo computador).
//
// Para que todo el equipo comparta los mismos datos, crea un proyecto gratis en
// https://supabase.com, ejecuta supabase/schema.sql y pega aquí la URL y la
// "anon public key" (Project Settings → API). Ver README.md.
window.WMS_CONFIG = {
  SUPABASE_URL: "",
  SUPABASE_ANON_KEY: "",
  // Minutos sin uso antes de cerrar la sesión (modo en línea).
  CIERRE_INACTIVIDAD_MIN: 30,
};
