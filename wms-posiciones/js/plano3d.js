// Plano 3D de la bodega con Three.js.
// El modelo se genera a partir de los datos (racks, ubicaciones y stock): no necesita
// fotos ni escaneo, y siempre coincide con lo registrado en el sistema.
//
// Coordenadas: metros. Cada rack tiene su esquina frontal izquierda en (x, z), crece
// en +X por posiciones (vanos) y en +Z por fondo; "rot" lo gira sobre esa esquina.
(function () {
  "use strict";
  if (!window.THREE) { window.WMS3D = null; return; }
  const T = window.THREE;

  const COL = {
    upright: 0x1f56b3, beam: 0xf2a516, box: 0xc9a36b, boxTop: 0xb48a52, pallet: 0x9c7a4f,
    hi: 0x2f7bff, floor: 0xe9ebef, floorDark: 0x1b1f27, grid: 0xc9ced8, gridDark: 0x2c323d, sel: 0x16a34a,
  };

  function textSprite(text, opts = {}) {
    const fs = opts.size || 48, pad = 14;
    const c = document.createElement("canvas"); const g = c.getContext("2d");
    g.font = `700 ${fs}px "IBM Plex Sans", system-ui, sans-serif`;
    const w = Math.ceil(g.measureText(text).width) + pad * 2, h = fs + pad * 2;
    c.width = w; c.height = h;
    g.font = `700 ${fs}px "IBM Plex Sans", system-ui, sans-serif`;
    g.fillStyle = opts.bg || "#f2a516"; roundRect(g, 0, 0, w, h, 10); g.fill();
    g.fillStyle = opts.fg || "#1a1405"; g.textBaseline = "middle"; g.fillText(text, pad, h / 2 + 2);
    const tex = new T.CanvasTexture(c); tex.anisotropy = 4;
    const s = new T.Sprite(new T.SpriteMaterial({ map: tex, depthTest: opts.depthTest !== false, transparent: true }));
    const k = (opts.height || 0.35) / h; s.scale.set(w * k, h * k, 1);
    s.renderOrder = 2;
    return s;
  }
  function roundRect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }

  function create(container, opts) {
    const dark = () => window.matchMedia && matchMedia("(prefers-color-scheme: dark)").matches;
    const renderer = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);
    renderer.domElement.setAttribute("aria-label", "Plano 3D de la bodega");

    const scene = new T.Scene();
    const camera = new T.PerspectiveCamera(45, 1, 0.1, 500);
    camera.position.set(12, 12, 16);
    const controls = new T.OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true; controls.maxPolarAngle = Math.PI * 0.49; controls.minPolarAngle = 0; controls.minDistance = 2; controls.maxDistance = 160;

    scene.add(new T.HemisphereLight(0xffffff, 0x8a8f99, 0.85));
    const sun = new T.DirectionalLight(0xffffff, 0.75);
    sun.position.set(20, 30, 12); sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    scene.add(sun);

    const world = new T.Group(); scene.add(world);
    const pickables = []; let boxesByLoc = new Map(); let rackGroups = new Map();
    let highlight = new Set(); let selectedRack = null; let selectedLoc = null;
    let floor = null, grid = null, outline = null;

    // materiales compartidos
    const M = {
      upright: new T.MeshStandardMaterial({ color: COL.upright, metalness: 0.3, roughness: 0.5 }),
      beam: new T.MeshStandardMaterial({ color: COL.beam, metalness: 0.2, roughness: 0.5 }),
      box: new T.MeshStandardMaterial({ color: COL.box, roughness: 0.9 }),
      pallet: new T.MeshStandardMaterial({ color: COL.pallet, roughness: 0.95 }),
      hi: new T.MeshStandardMaterial({ color: COL.hi, emissive: COL.hi, emissiveIntensity: 0.45, roughness: 0.6 }),
      sel: new T.MeshStandardMaterial({ color: COL.sel, emissive: COL.sel, emissiveIntensity: 0.35, roughness: 0.6 }),
      ghost: new T.MeshBasicMaterial({ visible: false }),
      deck: new T.MeshStandardMaterial({ color: 0x8c95a3, metalness: 0.4, roughness: 0.6, transparent: true, opacity: 0.25 }),
    };
    const G = { unit: new T.BoxGeometry(1, 1, 1) };

    function disposeWorld() {
      world.traverse((o) => { if (o.isSprite) { o.material.map.dispose(); o.material.dispose(); } });
      world.clear(); pickables.length = 0; boxesByLoc = new Map(); rackGroups = new Map();
      if (floor) { scene.remove(floor); floor.geometry.dispose(); floor.material.dispose(); floor = null; }
      if (grid) { scene.remove(grid); grid.geometry.dispose(); grid.material.dispose(); grid = null; }
      if (outline) { scene.remove(outline); outline = null; }
    }
    function bar(mat, sx, sy, sz, x, y, z, parent, data) {
      const m = new T.Mesh(G.unit, mat); m.scale.set(sx, sy, sz); m.position.set(x, y, z);
      m.castShadow = true; m.receiveShadow = true; if (data) { m.userData = data; pickables.push(m); }
      parent.add(m); return m;
    }

    // racks: [{id, label, x, z, rot, ancho, alto, fondo, bays:[pos], levels:[alt], cells:[{locId,pos,alt,count}]}]
    let lastRacks = [], lastEnv = null, lastBB = null;
    function setData(racks, keepCamera, env) {
      lastRacks = racks; lastEnv = env || null;
      disposeWorld();
      const bb = new T.Box3();
      if (env) buildEnv(env, bb);
      const LS = env ? 2.4 : 1; // rótulos más grandes en el plano de un galpón completo
      for (const r of racks) {
        const grp = new T.Group(); grp.position.set(r.x, 0, r.z); grp.rotation.y = -r.rot * Math.PI / 180;
        const nb = Math.max(1, r.bays.length), nl = Math.max(1, r.levels.length);
        // Rack doble (espalda con espalda): la primera mitad de las letras va en la cara de adelante
        // y la segunda mitad en la de atrás, ambas empezando en el mismo extremo.
        const dbl = !!r.doble, NB = dbl ? Math.ceil(nb / 2) : nb, D = r.fondo, gap = 0.12;
        const rowsZ = dbl ? [0, D + gap] : [0], DT = dbl ? 2 * D + gap : D;
        const W = NB * r.ancho, H = nl * r.alto + 0.25;
        const rd = { rackId: r.id };
        const place = (i) => { const j = r.invertir ? nb - 1 - i : i; return !dbl || j < NB ? { k: r.invertir && dbl ? j - (nb - NB) : j, z0: 0, front: true } : { k: j - NB, z0: D + gap, front: false }; };
        // parantes: cada "porVano" posiciones (2 pallets por vano → un marco cada 2 letras)
        const pv = Math.max(1, r.porVano || 1);
        for (const z0 of rowsZ) {
          for (let k = 0; k <= NB; k++) if (k % pv === 0 || k === NB) for (const z of [z0, z0 + D]) bar(M.upright, 0.09, H, 0.09, k * r.ancho, H / 2, z, grp, rd);
          // largueros (vigas) y bandejas por nivel
          for (let l = 1; l <= nl + 1; l++) {
            const y = l === 1 ? 0.12 : (l - 1) * r.alto;
            for (let k = 0; k < NB; k++) {
              const cx = k * r.ancho + r.ancho / 2;
              for (const z of [z0 + 0.02, z0 + D - 0.02]) bar(M.beam, r.ancho - (pv > 1 ? 0 : 0.08), 0.11, 0.05, cx, y, z, grp, rd);
              if (l > 1 && l <= nl) bar(M.deck, r.ancho - 0.1, 0.02, D - 0.06, cx, y + 0.055, z0 + D / 2, grp);
            }
          }
        }
        // contenido de cada celda ("invertir": la posición A queda en el otro extremo del rack)
        const bi = new Map(r.bays.map((b, i) => [b, place(i)])), li = new Map(r.levels.map((a, i) => [a, i]));
        for (const c of r.cells) {
          const pp = bi.get(c.pos), l = li.get(c.alt); if (pp == null || l == null) continue;
          const cx = pp.k * r.ancho + r.ancho / 2, y0 = l === 0 ? 0 : l * r.alto + 0.07, cz = pp.z0 + D / 2;
          const data = { locId: c.locId, rackId: r.id };
          if (c.count > 0) {
            bar(M.pallet, r.ancho * 0.82, 0.12, D * 0.86, cx, y0 + 0.06, cz, grp);
            const h = Math.min(r.alto * 0.68, 0.35 + 0.12 * c.count);
            const mat = highlight.has(c.locId) ? M.hi : (selectedLoc === c.locId ? M.sel : M.box);
            const b = bar(mat, r.ancho * 0.78, h, D * 0.82, cx, y0 + 0.12 + h / 2, cz, grp, data);
            b.userData.baseY = b.position.y; boxesByLoc.set(c.locId, b);
          } else {
            const g = bar(M.ghost, r.ancho * 0.9, r.alto * 0.8, D * 0.9, cx, y0 + r.alto * 0.4, cz, grp, data);
            boxesByLoc.set(c.locId, g);
          }
        }
        // rótulos
        const lab = textSprite(r.label, { height: 0.42 * LS }); lab.position.set(env ? Math.min(W / 2, r.ancho * 1.2) : W / 2, H + 0.45 * LS, DT / 2); grp.add(lab);
        r.bays.forEach((b, i) => { const pp = place(i); const s = textSprite(b, { height: 0.3 * Math.min(LS, 1.8), bg: "#1f56b3", fg: "#ffffff" }); s.position.set(pp.k * r.ancho + r.ancho / 2, 0.32 * Math.min(LS, 1.8), pp.front ? -0.3 : DT + 0.3); grp.add(s); });
        r.levels.forEach((a, l) => { const s = textSprite(String(a), { height: 0.26, bg: "#ffffff", fg: "#1f56b3" }); s.position.set(-0.3, l === 0 ? 0.3 : l * r.alto + 0.3, 0); grp.add(s); });
        world.add(grp); rackGroups.set(r.id, grp);
        grp.updateMatrixWorld(true); bb.expandByObject(grp);
      }
      // piso y grilla (con plano de bodega: el piso es el galpón; sin él, un piso genérico)
      const size = bb.isEmpty() ? new T.Vector3(10, 0, 10) : bb.getSize(new T.Vector3());
      const center = bb.isEmpty() ? new T.Vector3(0, 0, 0) : bb.getCenter(new T.Vector3());
      const span = Math.ceil(Math.max(size.x, size.z) + 12);
      floor = new T.Mesh(new T.PlaneGeometry(span, span), new T.MeshStandardMaterial({ color: env ? (dark() ? 0x15181e : 0xdde0e4) : (dark() ? COL.floorDark : COL.floor), roughness: 1 }));
      floor.rotation.x = -Math.PI / 2; floor.position.set(center.x, -0.002, center.z); floor.receiveShadow = true; scene.add(floor);
      grid = new T.GridHelper(span, span, dark() ? COL.gridDark : COL.grid, dark() ? COL.gridDark : COL.grid);
      grid.position.set(center.x, 0.001, center.z); if (env) grid.material.opacity = 0.35, grid.material.transparent = true; scene.add(grid);
      lastBB = bb.clone();
      scene.background = new T.Color(dark() ? 0x11141a : 0xf4f5f7);
      sun.position.set(center.x + (env ? 6 : 15), env ? 45 : 30, center.z + (env ? 9 : 12)); sun.target.position.copy(center); scene.add(sun.target);
      const sc = sun.shadow.camera; const half = span / 2; sc.left = -half; sc.right = half; sc.top = half; sc.bottom = -half; sc.far = 120; sc.updateProjectionMatrix();
      updateOutline();
      if (!keepCamera) { if (cam !== camera) useCam(camera); fit(bb); }
    }

    // Galpón: piso de hormigón, muros que se ocultan del lado de la cámara (vista "casa de muñecas"),
    // zócalo de ladrillo, portones, puertas, oficinas y zonas marcadas en el piso.
    function buildEnv(env, bb) {
      const W = env.ancho, L = env.largo, H = env.alto || 9;
      const env3 = new T.Group(); world.add(env3);
      const conc = new T.Mesh(new T.PlaneGeometry(W, L), new T.MeshStandardMaterial({ color: dark() ? 0x2a2e35 : 0xc9ccd0, roughness: 0.95 }));
      conc.rotation.x = -Math.PI / 2; conc.position.set(W / 2, 0, L / 2); conc.receiveShadow = true; env3.add(conc);
      const wallMat = new T.MeshStandardMaterial({ color: dark() ? 0x3a404a : 0xe7e9ec, roughness: 0.9 });
      const brick = new T.MeshStandardMaterial({ color: 0x9a4b3a, roughness: 0.95 });
      const muros = { fondo: [W / 2, 0, 0, W], frente: [W / 2, L, Math.PI, W], izquierdo: [0, L / 2, Math.PI / 2, L], derecho: [W, L / 2, -Math.PI / 2, L] };
      const onWall = (muro, a, w, h, mat, y0 = 0, off = 0.03) => {
        const [cx, cz, ry] = muros[muro]; const m = new T.Mesh(new T.PlaneGeometry(w, h), mat);
        m.rotation.y = ry;
        const along = muro === "fondo" || muro === "frente";
        const px = along ? a + w / 2 : cx + (muro === "izquierdo" ? off : -off);
        const pz = along ? cz + (muro === "fondo" ? off : -off) : a + w / 2;
        m.position.set(px, y0 + h / 2, pz); env3.add(m); return m;
      };
      for (const [k, [cx, cz, ry, len]] of Object.entries(muros)) {
        const wall = new T.Mesh(new T.PlaneGeometry(len, H), wallMat); wall.rotation.y = ry; wall.position.set(cx, H / 2, cz); wall.receiveShadow = true; env3.add(wall);
        if (env.ladrillo && !env.ladrillo.includes(k)) continue;
        const z = new T.Mesh(new T.PlaneGeometry(len, 1.8), brick); z.rotation.y = ry; z.position.set(cx + (k === "izquierdo" ? 0.01 : k === "derecho" ? -0.01 : 0), 0.9, cz + (k === "fondo" ? 0.01 : k === "frente" ? -0.01 : 0)); env3.add(z);
      }
      for (const e of env.elementos || []) {
        if (e.tipo === "porton" || e.tipo === "puerta") {
          const mat = new T.MeshStandardMaterial({ color: e.tipo === "porton" ? 0x8e959f : 0x9b2c22, metalness: e.tipo === "porton" ? 0.5 : 0.1, roughness: 0.5 });
          onWall(e.muro, e.desde, e.ancho, e.alto, mat, 0, 0.05);
          const s = textSprite(e.nombre || (e.tipo === "porton" ? "Portón" : "Puerta"), { height: 1.0, bg: "#ffffff", fg: "#1a1405" });
          const [cx, cz] = muros[e.muro]; const along = e.muro === "fondo" || e.muro === "frente";
          s.position.set(along ? e.desde + e.ancho / 2 : cx + (e.muro === "izquierdo" ? 0.6 : -0.6), e.alto + 0.5, along ? cz + (e.muro === "fondo" ? 0.6 : -0.6) : e.desde + e.ancho / 2); env3.add(s);
        } else if (e.tipo === "oficina") {
          const h = e.alto || 3;
          const m = new T.Mesh(G.unit, new T.MeshStandardMaterial({ color: dark() ? 0x4a505a : 0xf4f4f1, roughness: 0.8 }));
          m.scale.set(e.w, h, e.d); m.position.set(e.x + e.w / 2, h / 2, e.z + e.d / 2); m.castShadow = true; m.receiveShadow = true; env3.add(m);
          const win = new T.MeshStandardMaterial({ color: 0x7d93ad, roughness: 0.2, metalness: 0.3 });
          const pisos = Math.max(1, Math.round(h / 3));
          const fz = e.z + e.d / 2 < L / 2 ? e.z + e.d + 0.02 : e.z - 0.02, fx = e.x + e.w / 2 < W / 2 ? e.x + e.w + 0.02 : e.x - 0.02;
          for (let f = 0; f < pisos; f++) {
            for (let i = 0; i < Math.floor(e.w / 2.2); i++) { const g = new T.Mesh(G.unit, win); g.scale.set(1.3, 0.9, 0.04); g.position.set(e.x + 1.2 + i * 2.2, f * 3 + 1.9, fz); env3.add(g); }
            for (let i = 0; i < Math.floor(e.d / 2.2); i++) { const g = new T.Mesh(G.unit, win); g.scale.set(0.04, 0.9, 1.3); g.position.set(fx, f * 3 + 1.9, e.z + 1.2 + i * 2.2); env3.add(g); }
          }
          // puertas en la fachada hacia el interior
          const door = new T.MeshStandardMaterial({ color: 0x6b7280 });
          for (let i = 0; i < (e.puertas || 0); i++) { const g = new T.Mesh(G.unit, door); g.scale.set(0.05, 2.1, 0.95); g.position.set(fx, 1.05, e.z + 1.5 + i * 1.8); env3.add(g); }
          const s = textSprite(e.nombre || "Oficinas", { height: 1.1, bg: "#0f1b2d", fg: "#ffffff" }); s.position.set(e.x + e.w / 2, h + 0.6, e.z + e.d / 2); env3.add(s);
        } else if (e.tipo === "abertura") {
          onWall(e.muro, e.desde, e.ancho, e.alto, new T.MeshBasicMaterial({ color: 0x2b3038 }), 0, 0.06);
          const s = textSprite(e.nombre || "Abertura", { height: 0.9, bg: "#ffffff", fg: "#1a1405" });
          const [cx, cz] = muros[e.muro]; const along = e.muro === "fondo" || e.muro === "frente";
          s.position.set(along ? e.desde + e.ancho / 2 : cx + (e.muro === "izquierdo" ? 1.2 : -1.2), 1.2, along ? cz + (e.muro === "fondo" ? 1.2 : -1.2) : e.desde + e.ancho / 2); env3.add(s);
        } else if (e.tipo === "paso" && e.vertical) {
          const n = Math.floor(e.d / 0.9);
          const mat = new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 });
          for (let i = 0; i < n; i++) { const m = new T.Mesh(new T.PlaneGeometry(e.w, 0.45), mat); m.rotation.x = -Math.PI / 2; m.position.set(e.x + e.w / 2, 0.012, e.z + 0.45 + i * 0.9); env3.add(m); }
          const band = new T.Mesh(new T.PlaneGeometry(e.w + 0.5, e.d), new T.MeshBasicMaterial({ color: 0xe6b422, transparent: true, opacity: 0.35, depthWrite: false }));
          band.rotation.x = -Math.PI / 2; band.position.set(e.x + e.w / 2, 0.008, e.z + e.d / 2); env3.add(band);
        } else if (e.tipo === "paso") {
          const n = Math.floor(e.w / 0.9);
          const mat = new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 });
          for (let i = 0; i < n; i++) { const m = new T.Mesh(new T.PlaneGeometry(0.45, e.d), mat); m.rotation.x = -Math.PI / 2; m.position.set(e.x + 0.45 + i * 0.9, 0.012, e.z + e.d / 2); env3.add(m); }
          const band = new T.Mesh(new T.PlaneGeometry(e.w, e.d + 0.5), new T.MeshBasicMaterial({ color: 0xe6b422, transparent: true, opacity: 0.35, depthWrite: false }));
          band.rotation.x = -Math.PI / 2; band.position.set(e.x + e.w / 2, 0.008, e.z + e.d / 2); env3.add(band);
        } else if (e.tipo === "zona") {
          const m = new T.Mesh(new T.PlaneGeometry(e.w, e.d), new T.MeshBasicMaterial({ color: 0xf2a516, transparent: true, opacity: 0.18, depthWrite: false }));
          m.rotation.x = -Math.PI / 2; m.position.set(e.x + e.w / 2, 0.01, e.z + e.d / 2); env3.add(m);
          const edges = new T.LineSegments(new T.EdgesGeometry(new T.PlaneGeometry(e.w, e.d)), new T.LineBasicMaterial({ color: 0xd99000 }));
          edges.rotation.x = -Math.PI / 2; edges.position.copy(m.position).setY(0.02); env3.add(edges);
          const s = textSprite(e.nombre || "Zona", { height: 0.9, bg: "#f2a516", fg: "#1a1405" }); s.position.set(e.x + e.w / 2, 0.5, e.z + e.d / 2); env3.add(s);
        }
      }
      const outline = new T.LineLoop(new T.BufferGeometry().setFromPoints([[0, 0], [W, 0], [W, L], [0, L]].map(([x, z]) => new T.Vector3(x, 0.03, z))), new T.LineBasicMaterial({ color: 0x5b4636 }));
      env3.add(outline);
      bb.expandByPoint(new T.Vector3(0, 0, 0)); bb.expandByPoint(new T.Vector3(W, H, L));
    }
    // Vista "Planta": cámara ortográfica cenital, como un plano dibujado (sin perspectiva ni sombras).
    const ortho = new T.OrthographicCamera(-10, 10, 10, -10, 0.1, 400);
    ortho.up.set(0, 0, -1);
    let cam = camera, orthoHalf = 10;
    function useCam(c) {
      cam = c; controls.object = c; controls.enableRotate = c === camera;
      sun.castShadow = c === camera; controls.update();
    }
    function sizeOrtho() {
      const a = camera.aspect || 1;
      ortho.left = -orthoHalf * a; ortho.right = orthoHalf * a; ortho.top = orthoHalf; ortho.bottom = -orthoHalf; ortho.updateProjectionMatrix();
    }
    function setView(name) {
      if (!lastBB || lastBB.isEmpty()) { useCam(camera); return fit(lastBB); }
      if (name === "planta") {
        const c = lastBB.getCenter(new T.Vector3()), s = lastBB.getSize(new T.Vector3());
        orthoHalf = Math.max(s.z / 2, s.x / 2 / (camera.aspect || 1)) * 1.06; ortho.zoom = 1; sizeOrtho();
        tw = null; ortho.position.set(c.x, 80, c.z); controls.target.set(c.x, 0, c.z); ortho.lookAt(c.x, 0, c.z);
        useCam(ortho);
      } else { useCam(camera); fit(lastBB); }
    }

    function fit(bb) {
      if (!bb || bb.isEmpty()) { controls.target.set(0, 0, 0); camera.position.set(10, 10, 14); controls.update(); return; }
      // Encuadre según el tamaño de la bodega y la forma de la pantalla (vertical en celular).
      const c = bb.getCenter(new T.Vector3()), radius = bb.getSize(new T.Vector3()).length() / 2;
      const vf = camera.fov * Math.PI / 180, hf = 2 * Math.atan(Math.tan(vf / 2) * camera.aspect);
      const d = (radius / Math.sin(Math.min(vf, hf) / 2)) * (lastEnv ? 0.78 : 1.2);
      const dir = new T.Vector3(0.55, 0.75, 0.85).normalize();
      controls.target.copy(c); camera.position.copy(c).addScaledVector(dir, d); controls.update();
    }
    function focusLoc(id) {
      const m = boxesByLoc.get(id); if (!m) return false;
      if (cam !== camera) { useCam(camera); fit(lastBB); }
      const p = m.getWorldPosition(new T.Vector3());
      const dir = camera.position.clone().sub(controls.target).normalize();
      tween(controls.target.clone(), p, camera.position.clone(), p.clone().add(dir.multiplyScalar(7)).setY(Math.max(p.y + 3, 4)));
      return true;
    }
    let tw = null;
    function tween(t0, t1, c0, c1) { tw = { t0, t1, c0, c1, start: performance.now(), dur: 650 }; }

    function setHighlight(ids) { highlight = new Set(ids); restyle(); }
    function setSelectedLoc(id) { selectedLoc = id; restyle(); }
    function restyle() {
      for (const [id, m] of boxesByLoc) if (m.material !== M.ghost) m.material = highlight.has(id) ? M.hi : (selectedLoc === id ? M.sel : M.box);
    }
    function selectRack(id) { selectedRack = id; updateOutline(); }
    function updateOutline() {
      if (outline) { scene.remove(outline); outline = null; }
      const g = selectedRack && rackGroups.get(selectedRack); if (!g) return;
      outline = new T.BoxHelper(g, COL.sel); scene.add(outline);
    }

    // selección con clic / toque (ignora arrastres)
    const ray = new T.Raycaster(); const ptr = new T.Vector2(); let down = null;
    renderer.domElement.addEventListener("pointerdown", (e) => { down = { x: e.clientX, y: e.clientY }; });
    renderer.domElement.addEventListener("pointerup", (e) => {
      if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) { down = null; return; }
      down = null;
      const r = renderer.domElement.getBoundingClientRect();
      ptr.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ptr, cam);
      const hit = ray.intersectObjects(pickables, false)[0];
      if (!hit) { opts.onPick && opts.onPick(null); return; }
      opts.onPick && opts.onPick(hit.object.userData);
    });

    // ciclo de dibujo (solo mientras la vista está abierta)
    let running = false, raf = 0;
    function frame(t) {
      if (!running) return;
      raf = requestAnimationFrame(frame);
      if (tw) {
        const k = Math.min(1, (t - tw.start) / tw.dur), e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
        controls.target.lerpVectors(tw.t0, tw.t1, e); camera.position.lerpVectors(tw.c0, tw.c1, e);
        if (k >= 1) tw = null;
      }
      if (highlight.size) M.hi.emissiveIntensity = 0.35 + 0.3 * (0.5 + 0.5 * Math.sin(t / 220));
      if (outline) outline.update();
      controls.update();
      renderer.render(scene, cam);
    }
    function resize() {
      const w = container.clientWidth || 300, h = container.clientHeight || 300;
      renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); sizeOrtho();
    }
    const ro = new ResizeObserver(resize); ro.observe(container);
    return {
      setData, setHighlight, setSelectedLoc, focusLoc, selectRack, setView, fit: () => setData(lastRacks, false, lastEnv),
      start() { if (running) return; running = true; resize(); raf = requestAnimationFrame(frame); },
      stop() { running = false; cancelAnimationFrame(raf); },
      snapshot: () => renderer.domElement.toDataURL("image/png"),
    };
  }

  window.WMS3D = { create };
})();
