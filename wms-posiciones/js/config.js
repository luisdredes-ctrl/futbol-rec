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
  // Bodegas de la empresa. "codigo" es lo que va en las etiquetas (no cambiarlo después
  // de imprimirlas); "nombre" es opcional y solo se muestra en pantalla.
  BODEGAS: [
    { codigo: "BOD.1", nombre: "" },
    { codigo: "BOD.2", nombre: "" },
    { codigo: "BOD.3", nombre: "" },
    { codigo: "BOD.4", nombre: "" },   // ← nombre pendiente
    { codigo: "BOD.8", nombre: "" },
  ],
  // Plano de cada bodega para la vista 3D (metros). x = ancho (de izquierda a derecha mirando
  // desde el portón hacia el fondo), z = largo (0 = muro del fondo).
  // "racks": posición inicial de cada rack mientras no se ajuste con "Editar plano".
  //   rot 90: posiciones avanzan hacia el portón y el frente mira a la derecha;
  //   rot 270: avanzan hacia el fondo y el frente mira a la izquierda; rot 180: contra el muro del fondo.
  PLANOS: {
    "BOD.1": {
      // Según el croquis del 27-11 (visto desde arriba: el acceso y la oficina quedan arriba).
      // Medidas estimadas por proporción: ajustar con "Editar plano" cuando se midan.
      // Números de rack PROPUESTOS (por confirmar): cada pasillo queda entre dos números seguidos,
      // así el letrero "B1 5-6" corresponde al pasillo entre los racks 5 y 6.
      ancho: 21, largo: 29, alto: 10,
      medidas: { ancho: 1.35, alto: 1.7, fondo: 1.1, porVano: 2 },
      racks: {
        "1": { x: 20.8, z: 8.7, rot: 180, invertir: true },  // bajo la oficina
        "2": { x: 12.7, z: 12.0, rot: 0 },                   // par doble 1
        "3": { x: 20.8, z: 14.2, rot: 180, invertir: true },
        "4": { x: 12.7, z: 17.3, rot: 0 },                   // par doble 2
        "5": { x: 20.8, z: 19.5, rot: 180, invertir: true },
        "6": { x: 12.7, z: 22.6, rot: 0 },                   // par doble 3
        "7": { x: 20.8, z: 24.8, rot: 180, invertir: true },
        "8": { x: 3.6, z: 27.7, rot: 0, invertir: true },    // muro de abajo, A en el extremo derecho
        "9": { x: 1.3, z: 1.8, rot: 90 },                    // muro izquierdo, A junto al acceso
      },
      elementos: [
        { tipo: "oficina", x: 10.4, z: 0, w: 10.6, d: 7.4, alto: 7, nombre: "Oficina" },
        { tipo: "porton", muro: "fondo", desde: 3.4, ancho: 5, alto: 5.5, nombre: "Acceso bodega" },
      ],
    },
  },
};
