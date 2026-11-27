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
  // "racks": posición inicial de cada rack mientras no se ajuste con "Editar plano",
  //   y sus letras y alturas (para crear todas las ubicaciones con un clic en "Ubicaciones").
  //   rot 90: posiciones avanzan hacia el portón y el frente mira a la derecha;
  //   rot 270: avanzan hacia el fondo y el frente mira a la izquierda; rot 180: contra el muro del fondo.
  PLANOS: {
    "BOD.1": {
      // Según el croquis del 27-11, revisado con las fotos (visto desde arriba: acceso y oficina arriba).
      //  · Foto portón + foto rack muro izquierdo: la A del rack largo está junto al acceso; termina en Q.
      //  · Foto esquina inferior izquierda: puerta de salida con el letrero "B1 7" en el muro de ladrillo.
      //  · Foto rack del muro de abajo: la A está en el extremo izquierdo, junto a la salida → rack 7
      //    (coincide con la caja marcada "B1 7D2").
      //  · Letrero "B1 5-6" en la abertura del muro derecho: los racks 5 y 6 están en la sala anexa.
      //  · Rack bajo las ventanas de la oficina con el número 1.
      //  · Zócalo de ladrillo en el muro de abajo y el derecho; el resto es plancha metálica.
      // POR CONFIRMAR: número del rack del muro izquierdo, numeración de los 3 racks dobles y medidas.
      ancho: 21, largo: 29, alto: 10,
      ladrillo: ["frente", "derecho"],
      medidas: { ancho: 1.35, alto: 1.7, fondo: 1.1, porVano: 2 },
      racks: {
        "1": { x: 20.8, z: 8.7, rot: 180, invertir: true, letras: "A-F", alturas: 5 },     // bajo la oficina, A hacia el centro
        "2": { x: 12.7, z: 11.6, rot: 0, doble: true, letras: "A-L", alturas: 5 },         // racks dobles: cara de arriba A–F, cara de abajo G–L
        "3": { x: 12.7, z: 16.9, rot: 0, doble: true, letras: "A-L", alturas: 5 },
        "4": { x: 12.7, z: 22.2, rot: 0, doble: true, letras: "A-L", alturas: 5 },
        "7": { x: 3.4, z: 27.7, rot: 0, letras: "A-L", alturas: 5 },                       // muro de abajo, A junto a la salida
        "8": { x: 1.3, z: 1.8, rot: 90, letras: "A-Q", alturas: 5 },                       // muro izquierdo, A junto al acceso (número por confirmar)
      },
      elementos: [
        { tipo: "oficina", x: 10.4, z: 0, w: 10.6, d: 7.4, alto: 7, puertas: 3, nombre: "Oficina" },
        { tipo: "porton", muro: "fondo", desde: 3.4, ancho: 5, alto: 5.5, nombre: "Acceso bodega" },
        { tipo: "puerta", muro: "frente", desde: 1.6, ancho: 1.2, alto: 2.3, nombre: "Salida · B1 7" },
        { tipo: "abertura", muro: "derecho", desde: 25.3, ancho: 2.2, alto: 4.5, nombre: "Sala anexa · B1 5-6" },
        { tipo: "paso", vertical: true, x: 10.9, z: 9.2, w: 1.3, d: 16.5 },
        { tipo: "zona", x: 3.6, z: 11, w: 6, d: 13, nombre: "Pallets en piso" },
      ],
    },
  },
};
