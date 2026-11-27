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
      // BORRADOR armado con las fotos del 27-11. Lo confirmado en las fotos:
      //  · oficinas de 2 pisos adelante a la izquierda; portón adelante a la derecha;
      //  · muro del fondo de ladrillo con la puerta de salida (letrero "B1 7") en la esquina derecha
      //    y la abertura a la sala anexa (letrero "B1 5-6") a la izquierda;
      //  · rack contra el muro del fondo con la posición A en el extremo derecho;
      //  · rack largo contra el muro derecho, de A (adelante) a Q (al fondo, junto a la puerta);
      //  · racks dobles en el centro, con un paso peatonal delante de los pasillos;
      //  · cada letra es una posición de pallet: 2 letras por vano.
      // Por confirmar: números de los racks del centro, cuántas letras tiene cada uno y las medidas.
      ancho: 28, largo: 34, alto: 10,
      medidas: { ancho: 1.35, alto: 1.7, fondo: 1.1, porVano: 2 },
      racks: {
        "1": { x: 24.8, z: 1.3, rot: 180 },   // muro del fondo, A en el extremo derecho
        "2": { x: 9.0, z: 22.0, rot: 270 },   // racks dobles del centro
        "3": { x: 10.2, z: 4.45, rot: 90 },
        "4": { x: 14.6, z: 22.0, rot: 270 },
        "5": { x: 15.8, z: 4.45, rot: 90 },
        "6": { x: 20.2, z: 4.45, rot: 90 },
        "7": { x: 26.7, z: 24.5, rot: 270 },  // muro derecho: A adelante, Q al fondo junto a la salida
      },
      elementos: [
        { tipo: "oficina", x: 0, z: 26, w: 8, d: 8, alto: 7, nombre: "Oficinas" },
        { tipo: "porton", muro: "frente", desde: 20, ancho: 4.5, alto: 5.5, nombre: "Portón" },
        { tipo: "puerta", muro: "fondo", desde: 25.6, ancho: 1.2, alto: 2.3, nombre: "Salida · B1 7" },
        { tipo: "abertura", muro: "fondo", desde: 1, ancho: 4.5, alto: 5, nombre: "Sala anexa · B1 5-6" },
        { tipo: "paso", x: 8.5, z: 23.4, w: 17, d: 1.4 },
        { tipo: "zona", x: 9, z: 27, w: 10, d: 6, nombre: "Recepción y despacho" },
      ],
    },
  },
};
