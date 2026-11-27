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
    controls.enableDamping = true; controls.maxPolarAngle = Math.PI * 0.49; controls.minDistance = 2; controls.maxDistance = 160;

    scene.add(new T.HemisphereLight(0xffffff, 0x8a8f99, 0.75));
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
    let lastRacks = [];
    function setData(racks, keepCamera) {
      lastRacks = racks;
      disposeWorld();
      const bb = new T.Box3();
      for (const r of racks) {
        const grp = new T.Group(); grp.position.set(r.x, 0, r.z); grp.rotation.y = -r.rot * Math.PI / 180;
        const nb = Math.max(1, r.bays.length), nl = Math.max(1, r.levels.length);
        const W = nb * r.ancho, H = nl * r.alto + 0.25, D = r.fondo;
        const rd = { rackId: r.id };
        // parantes
        for (let k = 0; k <= nb; k++) for (const z of [0, D]) bar(M.upright, 0.08, H, 0.08, k * r.ancho, H / 2, z, grp, rd);
        // largueros (vigas) y bandejas por nivel
        for (let l = 1; l <= nl; l++) {
          const y = l === 1 ? 0.12 : (l - 1) * r.alto;
          for (let k = 0; k < nb; k++) {
            const cx = k * r.ancho + r.ancho / 2;
            for (const z of [0.02, D - 0.02]) bar(M.beam, r.ancho - 0.08, 0.11, 0.05, cx, y, z, grp, rd);
            if (l > 1) bar(M.deck, r.ancho - 0.1, 0.02, D - 0.06, cx, y + 0.055, D / 2, grp);
          }
        }
        for (let k = 0; k < nb; k++) for (const z of [0.02, D - 0.02]) bar(M.beam, r.ancho - 0.08, 0.11, 0.05, k * r.ancho + r.ancho / 2, nl * r.alto, z, grp, rd);
        // contenido de cada celda
        const bi = new Map(r.bays.map((b, i) => [b, i])), li = new Map(r.levels.map((a, i) => [a, i]));
        for (const c of r.cells) {
          const k = bi.get(c.pos), l = li.get(c.alt); if (k == null || l == null) continue;
          const cx = k * r.ancho + r.ancho / 2, y0 = l === 0 ? 0 : l * r.alto + 0.07, cz = D / 2;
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
        const lab = textSprite(r.label, { height: 0.42 }); lab.position.set(W / 2, H + 0.45, D / 2); grp.add(lab);
        r.bays.forEach((b, k) => { const s = textSprite(b, { height: 0.3, bg: "#1f56b3", fg: "#ffffff" }); s.position.set(k * r.ancho + r.ancho / 2, -0.0 + 0.32, -0.25); grp.add(s); });
        r.levels.forEach((a, l) => { const s = textSprite(String(a), { height: 0.26, bg: "#ffffff", fg: "#1f56b3" }); s.position.set(-0.3, l === 0 ? 0.3 : l * r.alto + 0.3, 0); grp.add(s); });
        world.add(grp); rackGroups.set(r.id, grp);
        grp.updateMatrixWorld(true); bb.expandByObject(grp);
      }
      // piso y grilla
      const size = bb.isEmpty() ? new T.Vector3(10, 0, 10) : bb.getSize(new T.Vector3());
      const center = bb.isEmpty() ? new T.Vector3(0, 0, 0) : bb.getCenter(new T.Vector3());
      const span = Math.ceil(Math.max(size.x, size.z) + 12);
      floor = new T.Mesh(new T.PlaneGeometry(span, span), new T.MeshStandardMaterial({ color: dark() ? COL.floorDark : COL.floor, roughness: 1 }));
      floor.rotation.x = -Math.PI / 2; floor.position.set(center.x, -0.001, center.z); floor.receiveShadow = true; scene.add(floor);
      grid = new T.GridHelper(span, span, dark() ? COL.gridDark : COL.grid, dark() ? COL.gridDark : COL.grid);
      grid.position.set(center.x, 0.001, center.z); scene.add(grid);
      scene.background = new T.Color(dark() ? 0x11141a : 0xf4f5f7);
      sun.position.set(center.x + 15, 30, center.z + 12); sun.target.position.copy(center); scene.add(sun.target);
      const sc = sun.shadow.camera; const half = span / 2; sc.left = -half; sc.right = half; sc.top = half; sc.bottom = -half; sc.far = 120; sc.updateProjectionMatrix();
      updateOutline();
      if (!keepCamera) fit(bb);
    }

    function fit(bb) {
      if (!bb || bb.isEmpty()) { controls.target.set(0, 0, 0); camera.position.set(10, 10, 14); controls.update(); return; }
      // Encuadre según el tamaño de la bodega y la forma de la pantalla (vertical en celular).
      const c = bb.getCenter(new T.Vector3()), radius = bb.getSize(new T.Vector3()).length() / 2;
      const vf = camera.fov * Math.PI / 180, hf = 2 * Math.atan(Math.tan(vf / 2) * camera.aspect);
      const d = (radius / Math.sin(Math.min(vf, hf) / 2)) * 1.2;
      const dir = new T.Vector3(0.55, 0.75, 0.85).normalize();
      controls.target.copy(c); camera.position.copy(c).addScaledVector(dir, d); controls.update();
    }
    function focusLoc(id) {
      const m = boxesByLoc.get(id); if (!m) return false;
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
      ray.setFromCamera(ptr, camera);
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
      renderer.render(scene, camera);
    }
    function resize() {
      const w = container.clientWidth || 300, h = container.clientHeight || 300;
      renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
    }
    const ro = new ResizeObserver(resize); ro.observe(container);
    return {
      setData, setHighlight, setSelectedLoc, focusLoc, selectRack, fit: () => setData(lastRacks, false),
      start() { if (running) return; running = true; resize(); raf = requestAnimationFrame(frame); },
      stop() { running = false; cancelAnimationFrame(raf); },
      snapshot: () => renderer.domElement.toDataURL("image/png"),
    };
  }

  window.WMS3D = { create };
})();
