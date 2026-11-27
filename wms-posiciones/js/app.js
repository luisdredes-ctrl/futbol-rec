// WMS Posiciones: interfaz.
(function () {
  "use strict";
  const store = window.WMSStore;
  const $ = (id) => document.getElementById(id);

  // ================= utilidades =================
  const LETTERS = "ABCDEFGHIJKLMNÑOPQRSTUVWXYZ".split("");
  const norm = (v) => String(v ?? "").trim().replace(/\s+/g, " ").toUpperCase();
  const num = (v) => { const s = String(v ?? "").trim(); if (!s) return null; const n = parseInt(s, 10); return Number.isFinite(n) ? n : null; };
  const flt = (v, d) => { const n = parseFloat(String(v ?? "").replace(",", ".")); return Number.isFinite(n) ? n : d; };
  const cmp = (a, b) => String(a ?? "").localeCompare(String(b ?? ""), "es", { numeric: true });
  const posIdx = (p) => { const i = LETTERS.indexOf(norm(p)); return i < 0 ? 100 + norm(p).charCodeAt(0) : i; };
  const addQ = (a, b) => (a == null && b == null ? null : (a || 0) + (b || 0));
  const now = () => new Date().toISOString();
  const bodegaCode = (b) => norm(b).replace(/[^A-Z0-9Ñ]/g, "") || "SB";
  // Bodegas configuradas: "bod 2", "BOD2" o "2" se guardan como "BOD.2".
  const BODEGAS = ((window.WMS_CONFIG && window.WMS_CONFIG.BODEGAS) || []).map((b) => ({ codigo: norm(b.codigo), nombre: String(b.nombre || "").trim() }));
  const normBodega = (v) => {
    const t = norm(v); if (!t) return "";
    const hit = BODEGAS.find((b) => bodegaCode(b.codigo) === bodegaCode(t) || (/^\d+$/.test(t) && bodegaCode(b.codigo) === "BOD" + t));
    return hit ? hit.codigo : t;
  };
  const bodLabel = (b) => { if (!b) return "Sin bodega"; const x = BODEGAS.find((y) => y.codigo === b); return x && x.nombre ? `${b} · ${x.nombre}` : b; };
  // Código de ubicación con el formato que ya usa la bodega: B1-7-D-2 (bodega 1, rack 7, posición D, altura 2).
  const locBod = (b) => { const c = bodegaCode(b); const m = c.match(/^(?:BOD|B)(\d+)$/); return m ? "B" + m[1] : c; };
  const locId = (b, r, p, a) => `${locBod(b)}-${norm(r)}-${norm(p)}-${norm(a)}`;
  const rackId = (b, r) => `${locBod(b)}-${norm(r)}`;
  const sameProd = (s, d) => norm(s.codigo) === norm(d.codigo) && norm(s.color) === norm(d.color) && norm(s.talla) === norm(d.talla);
  const fmtDate = (iso) => { try { return new Date(iso).toLocaleString("es-CL", { dateStyle: "short", timeStyle: "short" }); } catch (_) { return iso; } };
  const fmtDay = (iso) => { try { return new Date(iso).toLocaleDateString("es-CL", { day: "2-digit", month: "2-digit", year: "2-digit" }); } catch (_) { return ""; } };
  const ago = (iso) => { const s = (Date.now() - new Date(iso).getTime()) / 1000; if (!(s >= 0)) return ""; if (s < 60) return "recién"; if (s < 3600) return `hace ${Math.floor(s / 60)} min`; if (s < 86400) return `hace ${Math.floor(s / 3600)} h`; return fmtDate(iso); };
  const userName = () => store.user() || "Sin nombre";
  const LIM = { codigo: 64, color: 60, talla: 40, nota: 500, bodega: 30, rack: 10, posicion: 5, altura: 5 };
  const clip = (v, k) => String(v ?? "").slice(0, LIM[k] || 200);

  // Roles: lo que la app oculta es comodidad; la protección real está en el servidor (RLS).
  const role = () => store.role();
  const canWrite = () => ["admin", "operador"].includes(role());
  const isAdmin = () => role() === "admin";
  const ROLE_NAMES = { admin: "Administrador", operador: "Operador", lectura: "Solo lectura", pendiente: "Pendiente" };

  function h(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k === "class") e.className = v;
      else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? "" : v);
    }
    for (const k of kids.flat(Infinity)) if (k !== null && k !== undefined && k !== false) e.append(k.nodeType ? k : document.createTextNode(String(k)));
    return e;
  }
  const icon = (name) => { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"); const u = document.createElementNS("http://www.w3.org/2000/svg", "use"); u.setAttribute("href", "#i-" + name); s.append(u); return s; };
  function msg(id, text, kind) { const m = $(id); m.hidden = !text; m.textContent = text || ""; m.className = "note" + (kind ? " " + kind : ""); }
  function banner(text, kind) { const b = $("banner"); b.hidden = !text; b.textContent = text || ""; b.className = "banner" + (kind ? " " + kind : ""); }
  function toast(text, kind) {
    const box = $("toasts"); while (box.children.length >= 3) box.firstChild.remove();
    const t = h("div", { class: "toast " + (kind || "") }, text); box.append(t);
    setTimeout(() => t.remove(), kind === "err" ? 6000 : 3200);
  }
  const errText = (e) => (e && e.message) || String(e);

  // ================= consultas =================
  const C = store.cache;
  const ubicMap = () => new Map(C.ubicaciones.map((u) => [u.id, u]));
  const stockAt = (id) => C.stock.filter((s) => s.ubicacion_id === id);
  function sortStock(arr, um) {
    return arr.slice().sort((a, b) => {
      const ua = um.get(a.ubicacion_id) || {}, ub = um.get(b.ubicacion_id) || {};
      return cmp(a.codigo, b.codigo) || cmp(a.color, b.color) || cmp(a.talla, b.talla) || cmp(ua.bodega, ub.bodega) || cmp(ua.rack, ub.rack) || posIdx(ua.posicion) - posIdx(ub.posicion) || cmp(ua.altura, ub.altura);
    });
  }
  const sortLocs = (arr) => arr.slice().sort((a, b) => cmp(a.bodega, b.bodega) || cmp(a.rack, b.rack) || posIdx(a.posicion) - posIdx(b.posicion) || cmp(a.altura, b.altura));
  // Lee un código de ubicación escrito o escaneado: "B1-7-D-2", "B1 7D2", "b17d2" (como se escribe a mano en las cajas).
  function parseRaw(text) {
    const t = norm(text);
    let m = t.match(/^B(\d+?)[\s-]*(\d+)[\s-]*([A-ZÑ])[\s-]*(\d+)$/);
    if (m) return { bodega: normBodega("BOD." + m[1]), rack: m[2], posicion: m[3], altura: m[4] };
    m = t.match(/^([A-Z0-9Ñ]+)-R?([^-\s]+)-([^-\s]+)-([^-\s]+)$/);
    if (m) { const known = C.ubicaciones.find((x) => locBod(x.bodega) === m[1]); return { bodega: known ? known.bodega : (m[1] === "SB" ? "" : normBodega(m[1])), rack: m[2], posicion: m[3], altura: m[4] }; }
    return null;
  }
  const findUbic = (text) => {
    const t = norm(text); if (!t) return null;
    const direct = C.ubicaciones.find((u) => u.id === t); if (direct) return direct;
    const r = parseRaw(t); return r ? C.ubicaciones.find((u) => u.id === locId(r.bodega, r.rack, r.posicion, r.altura)) || null : null;
  };
  function parseLoc(text) {
    const u = findUbic(text); if (u) return { bodega: u.bodega, rack: u.rack, posicion: u.posicion, altura: u.altura };
    return parseRaw(text);
  }
  const matchStock = (q) => { const terms = norm(q).split(" ").filter(Boolean); return C.stock.filter((s) => { const hay = [s.codigo, s.color, s.talla, s.nota, s.ubicacion_id].map(norm).join(" "); return terms.every((t) => hay.includes(t)); }); };

  // ================= operaciones =================
  function need(cond, text) { if (!cond) throw new Error(text); }
  async function ensureUbic(f) {
    const d = { bodega: clip(normBodega(f.bodega), "bodega"), rack: clip(norm(f.rack), "rack"), posicion: clip(norm(f.posicion), "posicion"), altura: clip(norm(f.altura), "altura") };
    const miss = [["rack", "Rack"], ["posicion", "Posición"], ["altura", "Altura"]].filter(([k]) => !d[k]).map(([, l]) => l);
    need(!miss.length, "Falta la ubicación: " + miss.join(", ") + ".");
    need(!/[-\s]/.test(d.rack + d.posicion + d.altura), "Rack, posición y altura no pueden tener guiones ni espacios.");
    const id = locId(d.bodega, d.rack, d.posicion, d.altura);
    let u = ubicMap().get(id);
    if (!u) { u = { id, ...d, foto: "", created_at: now() }; await store.upsertUbicaciones([u]); }
    return u;
  }
  function mov(tipo, p, extra) {
    return { fecha: now(), usuario: userName(), tipo, codigo: norm(p.codigo), color: norm(p.color), talla: norm(p.talla), desde: "", hacia: "", cajas: null, unidades: null, nota: "", ...extra };
  }
  function cleanProd(f) {
    return { codigo: clip(norm(f.codigo), "codigo"), color: clip(norm(f.color), "color"), talla: clip(norm(f.talla), "talla"), nota: clip(String(f.nota || "").trim(), "nota") };
  }
  function checkQty(c, u) { need((c == null || (c >= 0 && c <= 1e6)) && (u == null || (u >= 0 && u <= 1e8)), "Las cantidades deben ser números positivos."); }
  // created_at = cuándo entró ese producto a esa ubicación (sirve para sacar primero lo más antiguo).
  const since = (s) => s.created_at || s.updated_at || "";
  const older = (a, b) => (!a ? b : !b ? a : (a < b ? a : b));
  async function putStock(u, p, cajas, unidades, nota, desde) {
    const ex = stockAt(u.id).find((s) => sameProd(s, p));
    if (ex) await store.updateStock(ex.id, { cajas: addQ(ex.cajas, cajas), unidades: addQ(ex.unidades, unidades), nota: nota || ex.nota || "", created_at: older(since(ex), desde) || now(), updated_at: now(), updated_by: userName() });
    else await store.insertStock([{ id: store.uuid(), ubicacion_id: u.id, codigo: norm(p.codigo), color: norm(p.color), talla: norm(p.talla), cajas, unidades, nota: nota || "", created_at: desde || now(), updated_at: now(), updated_by: userName() }]);
  }
  async function opIngresar(f) {
    const p = cleanProd(f);
    need(p.codigo, "Falta el código del producto.");
    checkQty(f.cajas, f.unidades);
    const u = await ensureUbic(f);
    await putStock(u, p, f.cajas, f.unidades, p.nota);
    await store.insertMovs([mov("ingreso", p, { hacia: u.id, cajas: f.cajas, unidades: f.unidades, nota: p.nota })]);
    return u;
  }
  async function opMover(stockId, dest, mc, mu) {
    const s = C.stock.find((x) => x.id === stockId);
    need(s, "Ese registro ya no existe (quizás alguien lo movió). Búscalo de nuevo.");
    need((mc == null || mc > 0) && (mu == null || mu > 0), "Las cantidades a mover deben ser mayores que cero.");
    need(!(mc != null && s.cajas != null && mc > s.cajas), `Solo hay ${s.cajas} cajas en el origen.`);
    need(!(mu != null && s.unidades != null && mu > s.unidades), `Solo hay ${s.unidades} unidades en el origen.`);
    const u = await ensureUbic(dest);
    need(u.id !== s.ubicacion_id, "El destino es la misma ubicación de origen.");
    const full = (mc == null || s.cajas == null || mc >= s.cajas) && (mu == null || s.unidades == null || mu >= s.unidades);
    const movedC = full ? s.cajas : (mc != null ? mc : null);
    const movedU = full ? s.unidades : (mu != null ? mu : null);
    if (full) {
      const ex = stockAt(u.id).find((x) => sameProd(x, s));
      if (ex) { await store.updateStock(ex.id, { cajas: addQ(ex.cajas, s.cajas), unidades: addQ(ex.unidades, s.unidades), created_at: older(since(ex), since(s)), updated_at: now(), updated_by: userName() }); await store.deleteStock([s.id]); }
      else await store.updateStock(s.id, { ubicacion_id: u.id, updated_at: now(), updated_by: userName() });
    } else {
      await store.updateStock(s.id, { cajas: s.cajas != null && mc != null ? s.cajas - mc : s.cajas, unidades: s.unidades != null && mu != null ? s.unidades - mu : s.unidades, updated_at: now(), updated_by: userName() });
      await putStock(u, s, movedC, movedU, s.nota, since(s));
    }
    await store.insertMovs([mov("traslado", s, { desde: s.ubicacion_id, hacia: u.id, cajas: movedC, unidades: movedU, nota: full ? "" : "Traslado parcial" })]);
    return u;
  }
  async function opSacar(stockId, mc, mu, todo, motivo) {
    const s = C.stock.find((x) => x.id === stockId);
    need(s, "Ese registro ya no existe.");
    need(todo || mc != null || mu != null, "Indica cuántas cajas o unidades salen, o marca «Sacar todo».");
    need((mc == null || mc > 0) && (mu == null || mu > 0), "Las cantidades deben ser mayores que cero.");
    need(todo || !(mc != null && s.cajas != null && mc > s.cajas), `Solo hay ${s.cajas} cajas.`);
    need(todo || !(mu != null && s.unidades != null && mu > s.unidades), `Solo hay ${s.unidades} unidades.`);
    const nc = todo ? 0 : (s.cajas != null && mc != null ? s.cajas - mc : s.cajas);
    const nu = todo ? 0 : (s.unidades != null && mu != null ? s.unidades - mu : s.unidades);
    if (todo || ((nc == null || nc === 0) && (nu == null || nu === 0))) await store.deleteStock([s.id]);
    else await store.updateStock(s.id, { cajas: nc, unidades: nu, updated_at: now(), updated_by: userName() });
    await store.insertMovs([mov("salida", s, { desde: s.ubicacion_id, cajas: todo ? s.cajas : mc, unidades: todo ? s.unidades : mu, nota: clip(motivo, "nota") })]);
  }
  async function opEditar(stockId, f) {
    const s = C.stock.find((x) => x.id === stockId);
    need(s, "Ese registro ya no existe.");
    const p = cleanProd(f);
    need(p.codigo, "Falta el código del producto.");
    checkQty(f.cajas, f.unidades);
    const patch = { ...p, cajas: f.cajas, unidades: f.unidades, updated_at: now(), updated_by: userName() };
    const changes = ["codigo", "color", "talla", "cajas", "unidades", "nota"].filter((k) => String(s[k] ?? "") !== String(patch[k] ?? "")).map((k) => `${k}: ${s[k] ?? "–"} → ${patch[k] ?? "–"}`);
    if (!changes.length) return;
    await store.updateStock(s.id, patch);
    await store.insertMovs([mov("ajuste", patch, { desde: s.ubicacion_id, hacia: s.ubicacion_id, cajas: patch.cajas, unidades: patch.unidades, nota: clip(changes.join("; "), "nota") })]);
  }
  async function opEliminar(stockId) {
    const s = C.stock.find((x) => x.id === stockId); if (!s) return;
    await store.deleteStock([s.id]);
    await store.insertMovs([mov("eliminacion", s, { desde: s.ubicacion_id, cajas: s.cajas, unidades: s.unidades, nota: "Registro eliminado" })]);
  }

  // ================= componentes =================
  function locTag(u, onclick) {
    if (!u) return h("span", { class: "loc" }, h("span", {}, h("small", {}, "Ubicación"), "?"));
    const parts = [];
    if (u.bodega) parts.push(["Bod", u.bodega.replace(/^BOD\.?\s*/i, "")]);
    parts.push(["Rack", u.rack], ["Pos", u.posicion], ["Alt", u.altura]);
    return h(onclick ? "button" : "span", { class: "loc", type: onclick ? "button" : null, title: u.id, onclick }, parts.map(([l, v]) => h("span", {}, h("small", {}, l), v)));
  }
  function qtyText(s) {
    const p = [];
    if (s.cajas != null) p.push(s.cajas + (s.cajas === 1 ? " caja" : " cajas"));
    if (s.unidades != null) p.push(s.unidades + " u.");
    return p;
  }
  function stockCard(s, um, opts = {}) {
    const u = um.get(s.ubicacion_id);
    const meta = h("div", { class: "meta" },
      s.color ? h("span", {}, s.color) : null, s.talla ? h("span", {}, "Talla " + s.talla) : null,
      qtyText(s).map((t) => h("span", {}, t)), s.nota ? h("span", {}, s.nota) : null,
      since(s) ? h("span", { title: "Fecha en que entró a esta ubicación" }, "desde " + fmtDay(since(s))) : null);
    const card = h("div", { class: "item" + (opts.selected ? " sel" : "") },
      h("div", { class: "what" }, h("div", { class: "code" }, s.codigo), meta),
      locTag(u, opts.noLocLink ? null : () => openLoc(s.ubicacion_id)));
    if (opts.pick) {
      card.append(h("div", { class: "actions" }, h("button", { class: "btn small primary", type: "button", onclick: () => opts.pick(s) }, opts.selected ? "Seleccionado" : "Mover este")));
      return card;
    }
    const acts = h("div", { class: "actions" });
    if (canWrite()) acts.append(
      h("button", { class: "btn small", type: "button", onclick: () => goMover(s.id) }, icon("move"), "Mover"),
      h("button", { class: "btn small", type: "button", onclick: () => dlgSacar(s) }, icon("out"), "Sacar"),
      h("button", { class: "btn small", type: "button", onclick: () => dlgEditar(s) }, "Editar"));
    acts.append(
      h("button", { class: "btn small", type: "button", onclick: () => verEn3D(s.ubicacion_id) }, icon("3d"), "Ver en 3D"),
      h("button", { class: "btn small", type: "button", onclick: () => printLabels([prodLabel(s, u)]) }, "Etiqueta"));
    card.append(acts);
    return card;
  }
  function totalsLine(rows) {
    const c = rows.reduce((a, s) => (s.cajas != null ? (a ?? 0) + s.cajas : a), null);
    const u = rows.reduce((a, s) => (s.unidades != null ? (a ?? 0) + s.unidades : a), null);
    const locs = new Set(rows.map((s) => s.ubicacion_id)).size;
    return h("div", { class: "total" }, h("b", {}, rows.length), rows.length === 1 ? " registro en " : " registros en ", h("b", {}, locs), locs === 1 ? " ubicación" : " ubicaciones",
      c != null ? [" · ", h("b", {}, c), " cajas"] : null, u != null ? [" · ", h("b", {}, u), " unidades"] : null);
  }
  function locPanel(id, opts = {}) {
    const um = ubicMap(); const u = um.get(id);
    const rows = sortStock(stockAt(id), um);
    const wrap = h("div", { class: "stack" });
    const photo = h("div", { class: "loc-photo", hidden: true });
    const btns = h("div", { class: "row" });
    if (canWrite()) btns.append(h("button", { class: "btn small primary", type: "button", onclick: () => goIngresar(u || parseLoc(id)) }, icon("in"), "Ingresar aquí"));
    if (u && canWrite()) btns.append(h("button", { class: "btn small", type: "button", onclick: () => pickFoto(u) }, icon("camera"), u.foto ? "Cambiar foto" : "Foto"));
    if (u && u.foto && canWrite()) btns.append(h("button", { class: "btn small ghost", type: "button", onclick: () => quitarFoto(u) }, "Quitar foto"));
    if (u) btns.append(h("button", { class: "btn small", type: "button", onclick: () => printLabels([locLabel(u)]) }, "Etiqueta"));
    if (u && !opts.in3d) btns.append(h("button", { class: "btn small", type: "button", onclick: () => verEn3D(u.id) }, icon("3d"), "Ver en 3D"));
    wrap.append(h("div", { class: "loc-head" },
      h("div", { class: "stack" }, h("div", { class: "big" }, id), u ? locTag(u) : h("span", { class: "hint" }, "Esta ubicación no está registrada.")),
      h("span", {}), photo, h("div", { style: "grid-column:1/-1" }, btns)));
    if (u && u.foto) store.fotoUrl(u.foto).then((url) => { if (url) { photo.replaceChildren(h("img", { src: url, alt: "Foto de " + u.id, loading: "lazy" })); photo.hidden = false; } }).catch(() => {});
    if (!rows.length) wrap.append(h("div", { class: "empty" }, h("strong", {}, "Ubicación libre"), "No hay productos registrados aquí."));
    else { wrap.append(totalsLine(rows)); rows.forEach((s) => wrap.append(stockCard(s, um, { noLocLink: true }))); }
    return wrap;
  }

  // ================= navegación =================
  const VIEWS = { inicio: "Inicio", buscar: "Buscar", plano: "Plano 3D", ingresar: "Ingresar", mover: "Mover", despachar: "Despachar", mapa: "Mapa de racks", ubicaciones: "Ubicaciones", historial: "Historial", importar: "Importar / Exportar", usuarios: "Usuarios y seguridad" };
  const NEED = { ingresar: "operador", mover: "operador", despachar: "operador", usuarios: "admin" };
  let view = "inicio";
  const allowed = (v) => !(NEED[v] === "operador" && !canWrite()) && !(NEED[v] === "admin" && (!isAdmin() || store.mode !== "online"));
  function show(v) {
    if (!VIEWS[v] || !allowed(v)) v = "inicio";
    if (view === "plano" && v !== "plano" && p3) p3.stop();
    view = v;
    Object.keys(VIEWS).forEach((x) => { $("v-" + x).hidden = x !== v; });
    document.querySelectorAll("[data-view]").forEach((b) => { if (b.dataset.view === v) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current"); });
    $("view-title").textContent = VIEWS[v];
    document.title = VIEWS[v] + " · WMS Posiciones";
    closeMenu();
    refresh();
  }
  function go(v) { if (location.hash !== "#" + v) location.hash = v; else show(v); }
  document.querySelectorAll("[data-view]").forEach((b) => b.addEventListener("click", () => go(b.dataset.view)));
  window.addEventListener("hashchange", () => show(location.hash.slice(1)));
  const openMenu = () => { $("side").classList.add("open"); $("scrim").hidden = false; };
  const closeMenu = () => { $("side").classList.remove("open"); $("scrim").hidden = true; };
  $("menu-btn").addEventListener("click", openMenu); $("more-btn").addEventListener("click", openMenu); $("scrim").addEventListener("click", closeMenu);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeMenu(); });

  const globalScan = () => scan("Escanear producto o ubicación", (t) => { $("b-q").value = t; go("buscar"); renderBuscar(); });
  $("top-scan").addEventListener("click", globalScan); $("fab-scan").addEventListener("click", globalScan);
  document.querySelectorAll("[data-go]").forEach((b) => b.addEventListener("click", () => (b.dataset.go === "scan" ? globalScan() : go(b.dataset.go))));

  function openLoc(id) { $("b-q").value = id; go("buscar"); renderBuscar(); window.scrollTo(0, 0); }
  function fillLoc(prefix, l) { if (!l) return; ["bodega", "rack", "posicion", "altura"].forEach((k) => { $(prefix + "-" + k).value = l[k] ?? ""; }); }
  function goIngresar(l) { fillLoc("in", l); msg("in-msg", ""); go("ingresar"); $("in-codigo").focus(); }
  function goMover(stockId, destId) {
    mover.sel = stockId; $("mv-q").value = ""; msg("mv-msg", "");
    ["bodega", "rack", "posicion", "altura"].forEach((k) => { $("mv-" + k).value = ""; });
    if (destId) fillLoc("mv", parseLoc(destId));
    go("mover"); renderMover(); $("mv-rack").focus();
  }

  // ================= render =================
  function applyRoleVisibility() {
    document.querySelectorAll("[data-role]").forEach((el) => {
      const r = el.dataset.role;
      el.hidden = (r === "operador" && !canWrite()) || (r === "admin" && !isAdmin()) || (el.hasAttribute("data-online") && store.mode !== "online");
    });
  }
  function refresh() {
    if (store.needsLogin()) return;
    applyRoleVisibility(); renderHeader(); renderDatalists();
    ({ inicio: renderInicio, buscar: renderBuscar, plano: renderPlano, mover: renderMover, mapa: renderMapa, ubicaciones: renderUbic, historial: renderHist, usuarios: renderUsuarios, despachar: renderDespacho, ingresar: () => {}, importar: () => {} })[view]();
  }
  function renderHeader() {
    const b = $("mode-badge");
    b.textContent = store.mode === "online" ? "En línea" : "Modo local";
    b.className = "badge" + (store.mode === "online" ? " online" : "");
    b.title = store.mode === "online" ? "Datos compartidos en Supabase" : "Los datos se guardan solo en este navegador";
    $("me-name").textContent = userName();
    $("me-role").textContent = store.mode === "online" ? ROLE_NAMES[role()] || role() : "Equipo local";
    const ub = $("user-btn"); ub.replaceChildren(store.mode === "online" ? icon("logout") : "", store.mode === "online" ? "Salir" : "Cambiar");
  }
  function renderDatalists() {
    const fill = (id, vals) => $(id).replaceChildren(...[...new Set(vals.filter(Boolean))].sort(cmp).slice(0, 400).map((v) => h("option", { value: v })));
    fill("dl-bodega", BODEGAS.map((b) => b.codigo).concat(C.ubicaciones.map((u) => u.bodega))); fill("dl-color", C.stock.map((s) => s.color)); fill("dl-talla", C.stock.map((s) => s.talla));
  }

  // ---------- INICIO ----------
  function renderInicio() {
    const occ = new Set(C.stock.map((s) => s.ubicacion_id));
    const total = C.ubicaciones.length, used = C.ubicaciones.filter((u) => occ.has(u.id)).length;
    const pct = total ? Math.round((used / total) * 100) : 0;
    const cajas = C.stock.reduce((a, s) => a + (s.cajas || 0), 0), unid = C.stock.reduce((a, s) => a + (s.unidades || 0), 0);
    const today = new Date().toDateString();
    const hoy = C.movimientos.filter((m) => new Date(m.fecha).toDateString() === today).length;
    const fmt = (n) => n.toLocaleString("es-CL");
    const kpi = (ic, label, value, sub, meter) => h("div", { class: "kpi" }, h("div", { class: "k-l" }, icon(ic), label), h("div", { class: "k-v" }, value), meter != null ? h("div", { class: "meter" }, h("i", { style: `width:${meter}%` })) : null, sub ? h("div", { class: "k-s" }, sub) : null);
    $("kpis").replaceChildren(
      kpi("rack", "Ocupación", pct + "%", `${fmt(used)} de ${fmt(total)} ubicaciones`, pct),
      kpi("box", "Productos", fmt(new Set(C.stock.map((s) => norm(s.codigo))).size), `${fmt(C.stock.length)} registros`),
      kpi("in", "Cajas", fmt(cajas), fmt(unid) + " unidades"),
      kpi("clock", "Movimientos hoy", fmt(hoy), C.movimientos[0] ? "Último " + ago(C.movimientos[0].fecha) : "Sin movimientos"));
    // ocupación por rack
    const groups = new Map();
    for (const u of C.ubicaciones) { const k = (u.bodega || "") + "|" + u.rack; if (!groups.has(k)) groups.set(k, { bod: u.bodega || "", rack: u.rack, total: 0, used: 0 }); const g = groups.get(k); g.total++; if (occ.has(u.id)) g.used++; }
    const rows = [...groups.values()].sort((a, b) => cmp(a.bod, b.bod) || cmp(a.rack, b.rack));
    $("d-racks").replaceChildren(...(rows.length ? rows.slice(0, 12).map((g) => h("button", { class: "bar-row", type: "button", onclick: () => { go("mapa"); setTimeout(() => { $("m-bod").value = g.bod; renderMapa(); $("m-rack").value = g.rack; renderMapa(); }); } },
      h("span", {}, bodLabel(g.bod) + " · R" + g.rack), h("span", { class: "meter" }, h("i", { style: `width:${Math.round((g.used / g.total) * 100)}%` })), h("b", {}, `${g.used}/${g.total}`)))
      : [h("div", { class: "empty" }, h("strong", {}, "Todavía no hay racks"), canWrite() ? ["Créalos en ", h("a", { href: "#ubicaciones" }, "Ubicaciones"), " o importa el Excel."] : "")]));
    renderConsolidar();
    const movs = C.movimientos.slice(0, 7);
    $("d-movs").replaceChildren(...(movs.length ? movs.map((m) => h("div", { class: "feed-i" }, h("span", { class: "tag " + m.tipo }, m.tipo),
      h("span", { class: "t" }, h("b", {}, m.codigo), " ", [m.desde, m.hacia].filter(Boolean).join(" → ")), h("time", { datetime: m.fecha }, ago(m.fecha))))
      : [h("p", { class: "hint" }, "Aquí aparecerán los ingresos, traslados y salidas.")]));
  }

  // ---------- BUSCAR ----------
  function renderBuscar() {
    const out = $("b-out"); out.replaceChildren();
    const q = norm($("b-q").value);
    if (!C.ubicaciones.length && !C.stock.length) {
      out.append(h("div", { class: "empty" }, h("strong", {}, "Todavía no hay datos"),
        "Crea los racks en ", h("a", { href: "#ubicaciones" }, "Ubicaciones"), " o sube el Excel en ", h("a", { href: "#importar" }, "Importar"), "."));
      return;
    }
    if (!q) { out.append(h("p", { class: "hint" }, "Escribe o escanea para buscar.")); return; }
    const u = findUbic(q);
    if (u) { out.append(locPanel(u.id)); return; }
    const um = ubicMap();
    const res = sortStock(matchStock(q), um);
    if (!res.length) {
      const pl = parseLoc(q);
      out.append(h("div", { class: "empty" }, h("strong", {}, "Sin resultados"), "Ningún producto coincide con «" + $("b-q").value.trim() + "».",
        pl && canWrite() ? h("div", { style: "margin-top:10px" }, h("button", { class: "btn small primary", type: "button", onclick: () => goIngresar(pl) }, "Ingresar productos en " + q)) : null));
      return;
    }
    if (res.length > 1) out.append(resumenProductos(res, um));
    out.append(h("div", { class: "row" }, totalsLine(res), h("button", { class: "btn small", type: "button", onclick: () => { go("plano"); setTimeout(() => { $("p-q").value = $("b-q").value; renderPlano(); }); } }, icon("3d"), "Ver todos en 3D")));
    res.slice(0, 200).forEach((s) => out.append(stockCard(s, um)));
    if (res.length > 200) out.append(h("p", { class: "hint" }, `Mostrando 200 de ${res.length}. Escribe más para filtrar.`));
  }
  let bT; $("b-q").addEventListener("input", () => { clearTimeout(bT); bT = setTimeout(renderBuscar, 120); });
  $("b-q").addEventListener("keydown", (e) => { if (e.key === "Enter") { clearTimeout(bT); renderBuscar(); } });
  $("b-scan").addEventListener("click", () => scan("Escanear producto o ubicación", (t) => { $("b-q").value = t; renderBuscar(); }));

  // ---------- PLANO 3D ----------
  let p3 = null; const plano = { bod: null, sel: null, edit: false, draft: null };
  const DEF = { ancho: 2.7, alto: 1.5, fondo: 1.1 };
  function rackModels(bod) {
    const groups = new Map();
    for (const u of C.ubicaciones) if ((u.bodega || "") === bod) { const id = rackId(u.bodega, u.rack); if (!groups.has(id)) groups.set(id, { id, bodega: u.bodega || "", rack: u.rack, locs: [] }); groups.get(id).locs.push(u); }
    const layout = new Map(C.racks.map((r) => [r.id, r]));
    const counts = new Map(); for (const s of C.stock) counts.set(s.ubicacion_id, (counts.get(s.ubicacion_id) || 0) + 1);
    const list = [...groups.values()].sort((a, b) => cmp(a.rack, b.rack));
    let autoZ = 0;
    return list.map((g) => {
      const saved = layout.get(g.id) || (((planoBodega(bod) || {}).racks || {})[g.rack] ? { ...DEF, ...(planoBodega(bod).medidas || {}), ...planoBodega(bod).racks[g.rack] } : null);
      const L = { ...DEF, x: 0, z: autoZ, rot: 0, ...(saved || {}), ...(plano.draft && plano.draft.id === g.id ? plano.draft : {}) };
      if (!saved) autoZ += (L.fondo || DEF.fondo) + 3.2;
      else autoZ = Math.max(autoZ, (saved.z || 0) + (saved.fondo || DEF.fondo) + 3.2);
      return { id: g.id, label: "Rack " + g.rack, x: +L.x, z: +L.z, rot: +L.rot || 0, ancho: +L.ancho || DEF.ancho, alto: +L.alto || DEF.alto, fondo: +L.fondo || DEF.fondo, porVano: +L.porVano || 1, invertir: !!L.invertir, doble: !!L.doble,
        saved: !!layout.get(g.id), bays: [...new Set(g.locs.map((u) => norm(u.posicion)))].sort((a, b) => posIdx(a) - posIdx(b)),
        levels: [...new Set(g.locs.map((u) => norm(u.altura)))].sort(cmp), cells: g.locs.map((u) => ({ locId: u.id, pos: norm(u.posicion), alt: norm(u.altura), count: counts.get(u.id) || 0 })) };
    });
  }
  // Muros, portón, puertas, oficinas y zonas de cada bodega (js/config.js → PLANOS).
  const planoBodega = (bod) => ((window.WMS_CONFIG && window.WMS_CONFIG.PLANOS) || {})[bod] || null;
  function ensure3D() {
    if (p3 || !window.WMS3D) return p3;
    try {
      p3 = WMS3D.create($("p-canvas"), { onPick: (d) => {
        if (!d) { plano.sel = null; p3.setSelectedLoc(null); if (!plano.edit) renderPlanoSide(); return; }
        if (plano.edit) { plano.sel = d.rackId; plano.draft = null; p3.selectRack(d.rackId); renderPlanoSide(); return; }
        if (d.locId) { plano.sel = d.locId; p3.setSelectedLoc(d.locId); renderPlanoSide(); }
      } });
    } catch (e) { console.error(e); p3 = null; $("p-canvas").replaceChildren(h("div", { class: "empty" }, h("strong", {}, "Este equipo no puede mostrar 3D"), "El navegador no tiene WebGL activado. Usa el Mapa de racks.")); }
    return p3;
  }
  function renderPlano(keepCamera) {
    const bods = [...new Set(C.ubicaciones.map((u) => u.bodega || ""))].sort(cmp);
    const sel = $("p-bod"); const prev = plano.bod ?? sel.value;
    sel.replaceChildren(...bods.map((b) => h("option", { value: b }, bodLabel(b))));
    plano.bod = bods.includes(prev) ? prev : (bods[0] ?? "");
    sel.value = plano.bod;
    $("p-edit").textContent = plano.edit ? "Terminar edición" : "Editar plano";
    if (!bods.length) { $("p-side").replaceChildren(h("div", { class: "empty" }, h("strong", {}, "No hay racks para dibujar"), ["Ve a ", h("a", { href: "#ubicaciones" }, "Ubicaciones"), " y usa «Crear ubicaciones según el plano», o importa el Excel."])); }
    const v = ensure3D(); if (!v) return;
    v.setData(rackModels(plano.bod), keepCamera === true, planoBodega(plano.bod));
    const q = $("p-q").value.trim();
    const hits = q ? [...new Set(matchStock(q).map((s) => s.ubicacion_id))] : [];
    v.setHighlight(hits);
    if (plano.edit) v.selectRack(plano.sel); else { v.selectRack(null); v.setSelectedLoc(plano.sel); }
    v.start();
    if (bods.length) renderPlanoSide(hits);
  }
  function renderPlanoSide(hits) {
    const side = $("p-side"); side.replaceChildren();
    if (plano.edit) { side.append(rackEditor()); return; }
    const q = $("p-q").value.trim();
    if (q) {
      hits = hits || [...new Set(matchStock(q).map((s) => s.ubicacion_id))];
      side.append(h("div", { class: "note" }, hits.length ? `«${q}» está en ${hits.length} ${hits.length === 1 ? "ubicación" : "ubicaciones"} (en azul).` : `«${q}» no está en esta bodega.`));
      const um = ubicMap();
      hits.filter((id) => (um.get(id) || {}).bodega === plano.bod || ((um.get(id) || {}).bodega || "") === plano.bod).slice(0, 30).forEach((id) =>
        side.append(h("button", { class: "btn small", type: "button", onclick: () => { plano.sel = id; p3.setSelectedLoc(id); p3.focusLoc(id); renderPlanoSide(hits); } }, icon("pin"), id)));
    }
    if (plano.sel && findUbic(plano.sel)) side.append(locPanel(plano.sel, { in3d: true }));
    else if (!q) side.append(h("div", { class: "empty" }, h("strong", {}, "Toca una ubicación"), "Las cajas muestran las posiciones ocupadas. Escribe un código arriba para resaltarlo."));
  }
  function rackEditor() {
    const models = rackModels(plano.bod);
    const r = models.find((m) => m.id === plano.sel);
    if (!r) return h("div", { class: "empty" }, h("strong", {}, "Modo edición del plano"), "Toca un rack para moverlo, girarlo o cambiar sus medidas. Así el 3D queda igual a la bodega real.");
    const u0 = C.ubicaciones.find((u) => rackId(u.bodega, u.rack) === r.id) || {};
    const d = plano.draft || (plano.draft = { id: r.id, bodega: u0.bodega || "", rack: u0.rack, x: r.x, z: r.z, rot: r.rot, ancho: r.ancho, alto: r.alto, fondo: r.fondo });
    const upd = (patch) => { Object.assign(d, patch); renderPlano(true); };
    const nf = (id, label, key, step) => h("div", { class: "field" }, h("label", { for: id }, label), h("input", { id, type: "number", step, value: d[key], onchange: (e) => upd({ [key]: flt(e.target.value, d[key]) }) }));
    const nb = (txt, aria, fn) => h("button", { class: "btn", type: "button", "aria-label": aria, onclick: fn }, txt);
    return h("div", { class: "panel rack-edit" },
      h("h2", {}, r.label),
      h("p", { class: "hint" }, "Flechas: mover 0,5 m. Los cambios se ven al instante; guarda para que el equipo los vea."),
      h("div", { class: "nudge" }, h("span"), nb("↑", "Atrás", () => upd({ z: +(d.z - 0.5).toFixed(2) })), h("span"),
        nb("←", "Izquierda", () => upd({ x: +(d.x - 0.5).toFixed(2) })), nb("⟳", "Girar 90°", () => upd({ rot: (d.rot + 90) % 360 })), nb("→", "Derecha", () => upd({ x: +(d.x + 0.5).toFixed(2) })),
        h("span"), nb("↓", "Adelante", () => upd({ z: +(d.z + 0.5).toFixed(2) })), h("span")),
      h("div", { class: "grid-form" }, nf("re-x", "X (m)", "x", "0.1"), nf("re-z", "Z (m)", "z", "0.1"), nf("re-ancho", "Ancho posición (m)", "ancho", "0.1"), nf("re-alto", "Alto nivel (m)", "alto", "0.1"), nf("re-fondo", "Fondo (m)", "fondo", "0.1"),
        h("div", { class: "field" }, h("label", {}, "Giro"), h("div", { class: "hint" }, d.rot + "°"))),
      h("div", { class: "row" },
        h("button", { class: "btn primary", type: "button", onclick: async () => {
          try {
            const row = { id: d.id, bodega: d.bodega, rack: d.rack, x: clamp(d.x, -500, 500), z: clamp(d.z, -500, 500), rot: [0, 90, 180, 270].includes(d.rot) ? d.rot : 0, ancho: clamp(d.ancho, 0.5, 10), alto: clamp(d.alto, 0.3, 5), fondo: clamp(d.fondo, 0.3, 5) };
            await store.upsertRacks([row]); plano.draft = null; toast("Plano guardado", "ok");
          } catch (e) { toast(errText(e), "err"); }
        } }, "Guardar"),
        h("button", { class: "btn ghost", type: "button", onclick: () => { plano.draft = null; renderPlano(true); } }, "Descartar")));
  }
  const clamp = (v, a, b) => Math.min(b, Math.max(a, +v || 0));
  function verEn3D(id) {
    const u = findUbic(id); if (!u) return;
    plano.bod = u.bodega || ""; plano.sel = id; plano.edit = false; plano.draft = null; $("p-q").value = "";
    go("plano");
    setTimeout(() => { renderPlano(); if (p3) { p3.setSelectedLoc(id); setTimeout(() => p3.focusLoc(id), 50); } });
  }
  $("p-bod").addEventListener("change", () => { plano.bod = $("p-bod").value; plano.sel = null; plano.draft = null; renderPlano(); });
  let pT; $("p-q").addEventListener("input", () => { clearTimeout(pT); pT = setTimeout(() => { renderPlano(true); const hits = matchStock($("p-q").value).map((s) => s.ubicacion_id); if (hits[0] && p3) p3.focusLoc(hits[0]); }, 200); });
  $("p-fit").addEventListener("click", () => p3 && p3.setView("general"));
  $("p-top").addEventListener("click", () => p3 && p3.setView("planta"));
  $("p-edit").addEventListener("click", () => { plano.edit = !plano.edit; plano.sel = null; plano.draft = null; renderPlano(true); });

  // ---------- MISMO PRODUCTO EN VARIAS UBICACIONES ----------
  const prodKey = (s) => [norm(s.codigo), norm(s.color), norm(s.talla)].join("|");
  function groupByProduct(rows) {
    const g = new Map();
    for (const s of rows) { const k = prodKey(s); if (!g.has(k)) g.set(k, { codigo: s.codigo, color: s.color, talla: s.talla, rows: [] }); g.get(k).rows.push(s); }
    return [...g.values()].map((x) => ({ ...x,
      cajas: x.rows.some((r) => r.cajas != null) ? x.rows.reduce((a, r) => a + (r.cajas || 0), 0) : null,
      unidades: x.rows.some((r) => r.unidades != null) ? x.rows.reduce((a, r) => a + (r.unidades || 0), 0) : null }));
  }
  function resumenProductos(rows, um) {
    const groups = groupByProduct(rows).sort((a, b) => cmp(a.codigo, b.codigo) || cmp(a.color, b.color) || cmp(a.talla, b.talla));
    return h("div", { class: "panel flush" },
      h("div", { class: "panel-h pad" }, h("h2", {}, "Resumen por producto"), h("span", { class: "hint" }, "Total de cada código, color y talla, y dónde está")),
      h("div", { class: "tablewrap" }, h("table", { class: "tbl" },
        h("thead", {}, h("tr", {}, ["Código", "Color", "Talla", "Cajas", "Unid.", "Ubicaciones", ""].map((t) => h("th", {}, t)))),
        h("tbody", {}, groups.map((g) => h("tr", {},
          h("td", { class: "code" }, g.codigo), h("td", {}, g.color), h("td", {}, g.talla),
          h("td", {}, g.cajas ?? "–"), h("td", {}, g.unidades ?? "–"),
          h("td", { class: "locs" }, sortStock(g.rows, um).map((r) => h("button", { class: "chip", type: "button", title: qtyText(r).join(", "), onclick: () => openLoc(r.ubicacion_id) }, r.ubicacion_id, h("small", {}, qtyText(r)[0] || "")))),
          h("td", {}, canWrite() ? h("button", { class: "btn small", type: "button", onclick: () => goDespachar(g) }, icon("out"), "Despachar") : null)))))));
  }

  // Productos repartidos en varias ubicaciones con un saldo chico: conviene juntarlos.
  function sugerenciasConsolidar() {
    const out = [];
    for (const g of groupByProduct(C.stock)) {
      if (g.rows.length < 2) continue;
      const unit = g.cajas != null ? "cajas" : (g.unidades != null ? "unidades" : null);
      if (!unit) continue;
      const rs = g.rows.filter((r) => r[unit] != null).sort((a, b) => a[unit] - b[unit]);
      if (rs.length < 2) continue;
      const small = rs[0], big = rs[rs.length - 1], total = g[unit];
      const umbral = unit === "cajas" ? 2 : 24;
      if (small[unit] <= umbral || small[unit] <= total * 0.2) out.push({ g, small, big, unit, n: g.rows.length });
    }
    return out.sort((a, b) => b.n - a.n || a.small[a.unit] - b.small[b.unit]);
  }
  function renderConsolidar() {
    const box = $("d-consol"); if (!box) return;
    const list = sugerenciasConsolidar();
    $("p-consol").hidden = !list.length;
    box.replaceChildren(...list.slice(0, 6).map((x) => h("div", { class: "feed-i" },
      h("span", { class: "tag" }, x.n + " ubic."),
      h("span", { class: "t" }, h("b", {}, x.g.codigo), " ", [x.g.color, x.g.talla && "T" + x.g.talla].filter(Boolean).join(" "), " · mover ", x.small[x.unit] + " " + x.unit, " de ", x.small.ubicacion_id, " a ", x.big.ubicacion_id),
      canWrite() ? h("button", { class: "btn small", type: "button", onclick: () => goMover(x.small.id, x.big.ubicacion_id) }, "Consolidar") : h("span"))));
  }

  // ---------- DESPACHAR ----------
  const REGLAS = {
    antiguo: { label: "Lo más antiguo primero", sort: (a, b) => cmp(since(a.s), since(b.s)) },
    accesible: { label: "Lo más accesible (abajo) primero", sort: (a, b) => (num(a.u.altura) ?? 99) - (num(b.u.altura) ?? 99) || cmp(a.u.rack, b.u.rack) || posIdx(a.u.posicion) - posIdx(b.u.posicion) },
    saldos: { label: "Los saldos chicos primero (libera ubicaciones)", sort: (a, b) => a.q - b.q },
    menos: { label: "Menos ubicaciones posibles", sort: (a, b) => b.q - a.q },
  };
  const desp = { plan: null };
  function goDespachar(g) {
    $("dp-codigo").value = g.codigo; renderDespacho();
    $("dp-variante").value = prodKey(g); go("despachar"); renderDespacho(); $("dp-cant").focus();
  }
  // Calcula de qué ubicaciones sacar. Devuelve los pasos en orden de recorrido.
  function planDespacho(rows, unit, qty, regla) {
    const um = ubicMap();
    const cand = rows.filter((s) => s[unit] != null && s[unit] > 0).map((s) => ({ s, u: um.get(s.ubicacion_id) || {}, q: s[unit] }));
    const sinDato = rows.length - cand.length;
    let elegidos = [];
    if (regla === "menos") {
      const una = cand.filter((c) => c.q >= qty).sort((a, b) => a.q - b.q)[0];
      if (una) elegidos = [{ ...una, take: qty }];
    }
    if (!elegidos.length) {
      let falta = qty;
      for (const c of cand.slice().sort(REGLAS[regla].sort)) { if (falta <= 0) break; const take = Math.min(c.q, falta); elegidos.push({ ...c, take }); falta -= take; }
    }
    const tomado = elegidos.reduce((a, c) => a + c.take, 0);
    elegidos.sort((a, b) => cmp(a.u.bodega, b.u.bodega) || cmp(a.u.rack, b.u.rack) || posIdx(a.u.posicion) - posIdx(b.u.posicion) || cmp(a.u.altura, b.u.altura));
    return { pasos: elegidos, falta: Math.max(0, qty - tomado), disponible: cand.reduce((a, c) => a + c.q, 0), sinDato, unit, qty };
  }
  function renderDespacho() {
    const cod = norm($("dp-codigo").value);
    const rows = cod ? C.stock.filter((s) => norm(s.codigo) === cod) : [];
    const sel = $("dp-variante"); const prev = sel.value;
    const groups = groupByProduct(rows).sort((a, b) => cmp(a.color, b.color) || cmp(a.talla, b.talla));
    sel.replaceChildren(...groups.map((g) => h("option", { value: prodKey(g) }, [g.color || "Sin color", g.talla ? "Talla " + g.talla : ""].filter(Boolean).join(" · ") + ` (${g.rows.length} ubic.)`)));
    sel.disabled = !groups.length;
    if (groups.some((g) => prodKey(g) === prev)) sel.value = prev;
    const out = $("dp-plan"); out.replaceChildren(); desp.plan = null;
    $("dp-go").disabled = true; $("dp-3d").disabled = true;
    if (!cod) { out.append(h("p", { class: "hint" }, "Escribe o escanea el código del producto.")); return; }
    if (!groups.length) { out.append(h("div", { class: "empty" }, h("strong", {}, "Sin stock"), "No hay ubicaciones con el código " + cod + ".")); return; }
    const g = groups.find((x) => prodKey(x) === sel.value) || groups[0];
    const unit = $("dp-unidad").value, qty = num($("dp-cant").value), regla = $("dp-regla").value;
    const um = ubicMap();
    out.append(h("div", { class: "total" }, "Hay ", h("b", {}, g.cajas ?? "–"), " cajas y ", h("b", {}, g.unidades ?? "–"), " unidades en ", h("b", {}, g.rows.length), g.rows.length === 1 ? " ubicación." : " ubicaciones."));
    if (!qty || qty <= 0) { out.append(h("p", { class: "hint" }, "Indica la cantidad a despachar para ver de dónde sacarla.")); return; }
    const plan = desp.plan = planDespacho(g.rows, unit, qty, regla);
    if (plan.sinDato) out.append(h("div", { class: "note" }, `${plan.sinDato} ${plan.sinDato === 1 ? "ubicación no tiene" : "ubicaciones no tienen"} ${unit} registradas y no se consideran.`));
    if (!plan.pasos.length) { out.append(h("div", { class: "note err" }, `No hay ${unit} disponibles de este producto.`)); return; }
    out.append(h("ol", { class: "pick" }, plan.pasos.map((p, i) => h("li", {},
      h("span", { class: "step-n" }, i + 1), locTag(p.u.id ? p.u : null, () => openLoc(p.s.ubicacion_id)),
      h("div", { class: "pick-q" }, h("b", {}, p.take + " " + unit), h("span", { class: "hint" }, p.take >= p.q ? "Vacía la ubicación" : `quedan ${p.q - p.take}`, since(p.s) ? " · desde " + fmtDay(since(p.s)) : ""))))));
    if (plan.falta) out.append(h("div", { class: "note err" }, `Faltan ${plan.falta} ${unit}: solo hay ${plan.disponible} disponibles.`));
    else out.append(h("div", { class: "note ok" }, `Recorrido de ${plan.pasos.length} ${plan.pasos.length === 1 ? "ubicación" : "ubicaciones"}, ordenado por rack y posición.`));
    if (unit === "unidades" && plan.pasos.some((p) => p.take < p.q && p.s.cajas != null)) out.append(h("p", { class: "hint" }, "Al despachar en unidades no se descuentan cajas. Si sacas cajas completas, ajusta las cajas con «Editar» o despacha en cajas."));
    $("dp-go").disabled = !canWrite() || !!plan.falta; $("dp-3d").disabled = false;
    $("dp-go").textContent = `Confirmar despacho de ${qty} ${unit}`;
  }
  ["dp-codigo", "dp-cant"].forEach((id) => $(id).addEventListener("input", () => { clearTimeout(desp.t); desp.t = setTimeout(renderDespacho, 150); }));
  ["dp-variante", "dp-unidad", "dp-regla"].forEach((id) => $(id).addEventListener("change", renderDespacho));
  $("dp-3d").addEventListener("click", () => {
    if (!desp.plan) return; const ids = desp.plan.pasos.map((p) => p.s.ubicacion_id);
    const u = findUbic(ids[0]); plano.bod = u ? u.bodega || "" : plano.bod; plano.sel = null; $("p-q").value = "";
    go("plano"); setTimeout(() => { renderPlano(); if (p3) { p3.setHighlight(ids); p3.focusLoc(ids[0]); } renderPlanoSideRuta(ids); });
  });
  function renderPlanoSideRuta(ids) {
    const side = $("p-side"); side.replaceChildren(h("div", { class: "note" }, "Ruta de despacho: " + ids.length + " ubicaciones en azul."));
    ids.forEach((id, i) => side.append(h("button", { class: "btn small", type: "button", onclick: () => { p3.setSelectedLoc(id); p3.focusLoc(id); } }, (i + 1) + ". " + id)));
  }
  $("dp-go").addEventListener("click", async () => {
    const plan = desp.plan; if (!plan || plan.falta) return;
    const motivo = clip($("dp-pedido").value.trim(), "nota") || "Despacho";
    $("dp-go").disabled = true;
    let hechos = 0;
    try {
      for (const p of plan.pasos) {
        const actual = C.stock.find((s) => s.id === p.s.id);
        need(actual && actual[plan.unit] != null && actual[plan.unit] >= p.take, `El stock de ${p.s.ubicacion_id} cambió mientras despachabas. Revisa el plan.`);
        const todo = p.take >= actual[plan.unit];
        await opSacar(p.s.id, plan.unit === "cajas" ? p.take : null, plan.unit === "unidades" ? p.take : null, todo, motivo);
        hechos++;
      }
      toast(`Despacho registrado: ${plan.qty} ${plan.unit} desde ${hechos} ${hechos === 1 ? "ubicación" : "ubicaciones"}`, "ok");
      $("dp-cant").value = ""; $("dp-pedido").value = ""; msg("dp-msg", "");
    } catch (e) { msg("dp-msg", (hechos ? `Se registraron ${hechos} de ${plan.pasos.length} pasos. ` : "") + errText(e), "err"); }
    renderDespacho();
  });

  // ---------- INGRESAR ----------
  const val = (id) => $(id).value;
  $("in-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = { bodega: val("in-bodega"), rack: val("in-rack"), posicion: val("in-posicion"), altura: val("in-altura"), codigo: val("in-codigo"), color: val("in-color"), talla: val("in-talla"), cajas: num(val("in-cajas")), unidades: num(val("in-unidades")), nota: val("in-nota") };
    try {
      const u = await opIngresar(f);
      msg("in-msg", ""); toast(`Guardado: ${norm(f.codigo)} en ${u.id}`, "ok");
      ["in-codigo", "in-color", "in-talla", "in-cajas", "in-unidades", "in-nota"].forEach((id) => { $(id).value = ""; });
      $("in-codigo").focus();
    } catch (err) { msg("in-msg", errText(err), "err"); }
  });

  // ---------- MOVER ----------
  const mover = { sel: null };
  function renderMover() {
    const um = ubicMap();
    const list = $("mv-list"); list.replaceChildren();
    const selBox = $("mv-sel"); selBox.replaceChildren();
    const sel = C.stock.find((s) => s.id === mover.sel);
    if (mover.sel && !sel) mover.sel = null;
    $("mv-go").disabled = !sel;
    if (sel) {
      selBox.append(h("p", { class: "hint" }, "Vas a mover:"), stockCard(sel, um, { selected: true, pick: () => {}, noLocLink: true }),
        h("button", { class: "btn small ghost", type: "button", onclick: () => { mover.sel = null; renderMover(); } }, "Elegir otro"));
      return;
    }
    const q = norm($("mv-q").value);
    if (!q) { list.append(h("p", { class: "hint" }, "Busca el producto o escanea la ubicación de origen.")); return; }
    const u = findUbic(q);
    const res = sortStock(u ? stockAt(u.id) : C.stock.filter((s) => [s.codigo, s.color, s.talla].map(norm).join(" ").includes(q)), um);
    if (!res.length) { list.append(h("div", { class: "empty" }, h("strong", {}, "Sin resultados"), u ? "Esa ubicación está vacía." : "No hay productos con ese código.")); return; }
    res.slice(0, 50).forEach((s) => list.append(stockCard(s, um, { pick: (x) => { mover.sel = x.id; renderMover(); $("mv-rack").focus(); }, noLocLink: true })));
  }
  let mT; $("mv-q").addEventListener("input", () => { clearTimeout(mT); mT = setTimeout(renderMover, 120); });
  $("mv-scan").addEventListener("click", () => scan("Escanear producto u origen", (t) => { mover.sel = null; $("mv-q").value = t; renderMover(); }));
  $("mv-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!mover.sel) return;
    try {
      const u = await opMover(mover.sel, { bodega: val("mv-bodega"), rack: val("mv-rack"), posicion: val("mv-posicion"), altura: val("mv-altura") }, num(val("mv-cajas")), num(val("mv-unidades")));
      mover.sel = null;
      ["mv-cajas", "mv-unidades", "mv-q"].forEach((id) => { $(id).value = ""; });
      msg("mv-msg", ""); toast("Movido a " + u.id, "ok");
      renderMover();
    } catch (err) { msg("mv-msg", errText(err), "err"); }
  });

  document.querySelectorAll("[data-scan-loc]").forEach((b) => b.addEventListener("click", () => {
    const p = b.dataset.scanLoc;
    scan("Escanear etiqueta de ubicación", (t) => {
      const l = parseLoc(t);
      if (!l) { msg(p + "-msg", "«" + t + "» no es un código de ubicación (formato B1-7-D-2).", "err"); return; }
      fillLoc(p, l); msg(p + "-msg", "");
    });
  }));
  document.querySelectorAll("[data-scan-into]").forEach((b) => b.addEventListener("click", () => scan("Escanear código de producto", (t) => { $(b.dataset.scanInto).value = clip(norm(t), "codigo"); })));

  // ---------- MAPA ----------
  const mapa = { sel: null };
  function renderMapa() {
    const mb = $("m-bod"), mr = $("m-rack");
    const bods = [...new Set(C.ubicaciones.map((u) => u.bodega || ""))].sort(cmp);
    const pb = mb.value, pr = mr.value;
    mb.replaceChildren(...bods.map((b) => h("option", { value: b }, bodLabel(b))));
    if (bods.includes(pb)) mb.value = pb;
    const racks = [...new Set(C.ubicaciones.filter((u) => (u.bodega || "") === mb.value).map((u) => String(u.rack)))].sort(cmp);
    mr.replaceChildren(...racks.map((r) => h("option", { value: r }, "Rack " + r)));
    if (racks.includes(pr)) mr.value = pr;
    const rack = $("rack"); rack.replaceChildren(); $("m-loc").replaceChildren();
    $("m-labels").disabled = !racks.length;
    if (!racks.length) { rack.style.gridTemplateColumns = "1fr"; rack.append(h("div", { class: "empty" }, h("strong", {}, "No hay racks"), "Créalos en la pestaña Ubicaciones.")); return; }
    const locs = C.ubicaciones.filter((u) => (u.bodega || "") === mb.value && String(u.rack) === mr.value);
    const poss = [...new Set(locs.map((u) => norm(u.posicion)))].sort((a, b) => posIdx(a) - posIdx(b));
    const alts = [...new Set(locs.map((u) => norm(u.altura)))].sort((a, b) => cmp(b, a));
    const byKey = new Map(locs.map((u) => [norm(u.posicion) + "|" + norm(u.altura), u]));
    rack.style.gridTemplateColumns = `40px repeat(${poss.length}, minmax(118px, 1fr))`;
    rack.append(h("div", { class: "axis" }, "Alt"), ...poss.map((p) => h("div", { class: "collbl" }, p)));
    for (const a of alts) {
      rack.append(h("div", { class: "axis" }, a));
      for (const p of poss) {
        const u = byKey.get(p + "|" + a);
        if (!u) { rack.append(h("div", { class: "cell free", "aria-hidden": "true" })); continue; }
        const here = stockAt(u.id);
        rack.append(h("button", { type: "button", class: "cell" + (here.length ? "" : " free") + (mapa.sel === u.id ? " sel" : ""), "aria-label": `${u.id}: ${here.length} productos`, onclick: () => { mapa.sel = u.id; renderMapa(); $("m-loc").scrollIntoView({ behavior: "smooth", block: "start" }); } },
          here.length ? [h("span", { class: "n" }, here.length + " prod."), here.slice(0, 3).map((s) => h("span", { class: "c" }, s.codigo + (s.talla ? " · " + s.talla : "")))] : h("span", {}, "Libre")));
      }
    }
    if (mapa.sel && locs.some((u) => u.id === mapa.sel)) $("m-loc").append(locPanel(mapa.sel));
  }
  $("m-bod").addEventListener("change", () => { mapa.sel = null; $("m-rack").value = ""; renderMapa(); });
  $("m-rack").addEventListener("change", () => { mapa.sel = null; renderMapa(); });
  $("m-labels").addEventListener("click", () => {
    const locs = C.ubicaciones.filter((u) => (u.bodega || "") === $("m-bod").value && String(u.rack) === $("m-rack").value);
    printLabels(sortLocs(locs).map(locLabel));
  });

  // ---------- UBICACIONES ----------
  function genList() {
    const b = clip(normBodega(val("u-bodega")), "bodega"), r = clip(norm(val("u-rack")), "rack");
    const d = LETTERS.indexOf(norm(val("u-desde"))), t = LETTERS.indexOf(norm(val("u-hasta")));
    const n = num(val("u-alturas"));
    if (!r || /[-\s]/.test(r) || d < 0 || t < 0 || d > t || !n || n < 1 || n > 20) return null;
    const out = [];
    for (let i = d; i <= t; i++) for (let a = 1; a <= n; a++) out.push({ id: locId(b, r, LETTERS[i], a), bodega: b, rack: r, posicion: LETTERS[i], altura: String(a), foto: "" });
    return out;
  }
  function updGenPrev() {
    const l = genList();
    if (!l) { $("u-prev").textContent = "Completa rack, posiciones (A–Z, incluye Ñ) y alturas (1 a 20)."; return; }
    const um = ubicMap(); const nuevas = l.filter((u) => !um.has(u.id)).length;
    $("u-prev").textContent = `${l.length} ubicaciones (${l[0].id} … ${l[l.length - 1].id}); ${nuevas} nuevas.`;
  }
  ["u-bodega", "u-rack", "u-desde", "u-hasta", "u-alturas"].forEach((id) => $(id).addEventListener("input", updGenPrev));
  $("u-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const l = genList();
    if (!l) { msg("u-msg", "Revisa los datos: falta el rack o el rango de posiciones/alturas no es válido.", "err"); return; }
    const um = ubicMap(); const nuevas = l.filter((u) => !um.has(u.id)).map((u) => ({ ...u, created_at: now() }));
    try {
      if (nuevas.length) await store.upsertUbicaciones(nuevas);
      msg("u-msg", ""); toast(nuevas.length ? `Se crearon ${nuevas.length} ubicaciones` : "Esas ubicaciones ya existían", "ok");
      updGenPrev();
    } catch (err) { msg("u-msg", errText(err), "err"); }
  });
  // Ubicaciones definidas en el plano de cada bodega (config PLANOS → racks con letras y alturas).
  function ubicacionesDelPlano() {
    const out = [];
    for (const [bod, pl] of Object.entries((window.WMS_CONFIG && window.WMS_CONFIG.PLANOS) || {})) {
      for (const [rack, r] of Object.entries(pl.racks || {})) {
        const m = String(r.letras || "").toUpperCase().match(/^([A-ZÑ])\s*-\s*([A-ZÑ])$/); const n = +r.alturas;
        if (!m || !n) continue;
        const d = LETTERS.indexOf(m[1]), t = LETTERS.indexOf(m[2]);
        for (let i = d; i <= t; i++) for (let a = 1; a <= n; a++) out.push({ id: locId(bod, rack, LETTERS[i], a), bodega: bod, rack: String(rack), posicion: LETTERS[i], altura: String(a), foto: "" });
      }
    }
    return out;
  }
  function renderPlanoUbic() {
    const box = $("u-plano"); box.replaceChildren();
    const todas = ubicacionesDelPlano(); if (!todas.length) return;
    const um = ubicMap(); const faltan = todas.filter((u) => !um.has(u.id));
    if (!faltan.length) return;
    const porBod = {}; for (const u of faltan) porBod[u.bodega] = (porBod[u.bodega] || 0) + 1;
    box.append(h("div", { class: "panel" },
      h("h2", {}, "Crear ubicaciones según el plano"),
      h("p", { class: "sub" }, Object.entries(porBod).map(([b, n]) => `${bodLabel(b)}: ${n} ubicaciones nuevas`).join(" · ") + ". Se crean con las letras y alturas de cada rack definidas en el plano; las que ya existen no se tocan."),
      h("div", { class: "row" }, h("button", { class: "btn primary", type: "button", onclick: async (e) => {
        e.target.disabled = true;
        try { await store.upsertUbicaciones(faltan.map((u) => ({ ...u, created_at: now() }))); toast(`Se crearon ${faltan.length} ubicaciones`, "ok"); }
        catch (err) { toast(errText(err), "err"); e.target.disabled = false; }
      } }, `Crear ${faltan.length} ubicaciones`))));
  }
  const uiState = { confirmRack: null };
  function renderUbic() {
    updGenPrev();
    if (isAdmin()) renderPlanoUbic();
    const list = $("u-list"); list.replaceChildren();
    const groups = new Map();
    for (const u of C.ubicaciones) { const k = (u.bodega || "") + "|" + u.rack; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(u); }
    if (!groups.size) { list.append(h("div", { class: "empty" }, h("strong", {}, "Sin racks"), isAdmin() ? "Usa el formulario de arriba para crear el primero." : "Un administrador debe crearlos.")); return; }
    const occ = new Set(C.stock.map((s) => s.ubicacion_id));
    [...groups.entries()].sort((a, b) => cmp(a[0], b[0])).forEach(([k, locs]) => {
      const [bod, rack] = k.split("|");
      const used = locs.filter((u) => occ.has(u.id)).length;
      const poss = [...new Set(locs.map((u) => u.posicion))].sort((a, b) => posIdx(a) - posIdx(b));
      const alts = [...new Set(locs.map((u) => u.altura))].sort(cmp);
      const actions = h("div", { class: "row" },
        h("button", { class: "btn small", type: "button", onclick: () => { go("mapa"); setTimeout(() => { $("m-bod").value = bod; renderMapa(); $("m-rack").value = rack; renderMapa(); }); } }, icon("grid"), "Mapa"),
        h("button", { class: "btn small", type: "button", onclick: () => { plano.bod = bod; go("plano"); } }, icon("3d"), "3D"),
        h("button", { class: "btn small", type: "button", onclick: () => printLabels(sortLocs(locs).map(locLabel)) }, "Etiquetas"));
      if (isAdmin()) {
        if (uiState.confirmRack === k) {
          actions.append(h("span", { class: "note err" }, `Se borrarán las ${locs.length - used} ubicaciones vacías` + (used ? ` (las ${used} ocupadas se mantienen)` : "") + ".",
            " ", h("button", { class: "btn small danger", type: "button", onclick: async () => { uiState.confirmRack = null; try { await store.deleteUbicaciones(locs.filter((u) => !occ.has(u.id)).map((u) => u.id)); toast("Ubicaciones vacías borradas", "ok"); } catch (err) { toast(errText(err), "err"); } } }, "Confirmar"),
            " ", h("button", { class: "btn small", type: "button", onclick: () => { uiState.confirmRack = null; renderUbic(); } }, "Cancelar")));
        } else actions.append(h("button", { class: "btn small danger", type: "button", onclick: () => { uiState.confirmRack = k; renderUbic(); } }, "Borrar vacías"));
      }
      list.append(h("div", { class: "item" },
        h("div", { class: "what" }, h("div", { class: "code" }, bodLabel(bod) + " · Rack " + rack),
          h("div", { class: "meta" }, h("span", {}, `Posiciones ${poss[0]}–${poss[poss.length - 1]}`), h("span", {}, `Alturas ${alts.join(", ")}`), h("span", {}, `${used} de ${locs.length} ocupadas`))),
        h("div", { class: "meter", style: "width:120px" }, h("i", { style: `width:${Math.round((used / locs.length) * 100)}%` })),
        h("div", { class: "actions" }, actions)));
    });
  }

  // ---------- HISTORIAL ----------
  function renderHist() {
    const q = norm(val("h-q")); const terms = q ? q.split(" ") : [];
    const rows = C.movimientos.filter((m) => { if (!terms.length) return true; const hay = [m.tipo, m.codigo, m.color, m.talla, m.desde, m.hacia, m.usuario, m.nota].map(norm).join(" "); return terms.every((t) => hay.includes(t)); });
    $("h-tbl").replaceChildren(
      h("thead", {}, h("tr", {}, ["Fecha", "Tipo", "Código", "Color / talla", "Desde", "Hacia", "Cajas", "Unid.", "Usuario", "Nota"].map((t) => h("th", {}, t)))),
      h("tbody", {}, rows.slice(0, 300).map((m) => h("tr", {},
        h("td", {}, fmtDate(m.fecha)), h("td", {}, h("span", { class: "tag " + m.tipo }, m.tipo)), h("td", { class: "code" }, m.codigo),
        h("td", {}, [m.color, m.talla].filter(Boolean).join(" / ")), h("td", {}, m.desde), h("td", {}, m.hacia),
        h("td", {}, m.cajas ?? ""), h("td", {}, m.unidades ?? ""), h("td", {}, m.usuario), h("td", {}, m.nota)))));
    $("h-foot").textContent = rows.length ? (rows.length > 300 ? `Mostrando 300 de ${rows.length} movimientos.` : `${rows.length} movimientos.`) : "Todavía no hay movimientos.";
  }
  $("h-q").addEventListener("input", renderHist);

  // ---------- USUARIOS Y AUDITORÍA ----------
  async function renderUsuarios() {
    try {
      const [perfiles, audit] = await Promise.all([store.listPerfiles(), store.listAuditoria()]);
      $("us-tbl").replaceChildren(
        h("thead", {}, h("tr", {}, ["Correo", "Rol", "Desde"].map((t) => h("th", {}, t)))),
        h("tbody", {}, perfiles.map((p) => {
          const sel = h("select", { "aria-label": "Rol de " + p.email, disabled: p.email === store.user() ? true : null, onchange: async (e) => {
            try { await store.setRol(p.user_id, e.target.value); toast(`${p.email}: ${ROLE_NAMES[e.target.value]}`, "ok"); } catch (err) { toast(errText(err), "err"); renderUsuarios(); }
          } }, Object.entries(ROLE_NAMES).map(([k, v]) => h("option", { value: k, selected: p.rol === k ? true : null }, v)));
          return h("tr", {}, h("td", {}, p.email, p.email === store.user() ? " (tú)" : ""), h("td", {}, sel), h("td", {}, fmtDate(p.creado)));
        })));
      $("au-tbl").replaceChildren(
        h("thead", {}, h("tr", {}, ["Fecha", "Usuario", "Tabla", "Acción", "Registro"].map((t) => h("th", {}, t)))),
        h("tbody", {}, audit.map((a) => h("tr", {}, h("td", {}, fmtDate(a.fecha)), h("td", {}, a.usuario || "sistema"), h("td", {}, a.tabla), h("td", {}, h("span", { class: "tag " + a.accion }, a.accion)), h("td", { class: "code" }, a.registro)))));
    } catch (e) { msg("us-msg", errText(e), "err"); }
  }

  // ================= diálogos =================
  const dlg = $("dlg"), dlgForm = $("dlg-form");
  function openDialog(title, body, okLabel, onOk, extra) {
    const err = h("div", { class: "note err", hidden: true });
    dlgForm.replaceChildren(h("h2", {}, title), body, err,
      h("div", { class: "row" }, h("button", { class: "btn primary", type: "submit", value: "ok" }, okLabel), extra || null, h("button", { class: "btn", type: "button", onclick: () => dlg.close() }, "Cancelar")));
    dlgForm.onsubmit = async (e) => {
      e.preventDefault();
      try { await onOk(); dlg.close(); } catch (x) { err.hidden = false; err.textContent = errText(x); }
    };
    dlg.showModal();
  }
  const fld = (id, label, attrs = {}) => h("div", { class: "field" + (attrs.wide ? " wide" : "") }, h("label", { for: id }, label), h("input", { id, autocomplete: "off", ...attrs, wide: null }));
  function dlgSacar(s) {
    const body = h("div", { class: "stack" },
      h("p", { class: "sub" }, `${s.codigo} ${[s.color, s.talla].filter(Boolean).join(" / ")} en ${s.ubicacion_id}. Hay: ${qtyText(s).join(", ") || "cantidad sin registrar"}.`),
      h("div", { class: "grid-form" }, fld("d-cajas", "Cajas que salen", { type: "number", min: "0", inputmode: "numeric" }), fld("d-unid", "Unidades que salen", { type: "number", min: "0", inputmode: "numeric" }), fld("d-motivo", "Motivo / pedido", { wide: true, maxlength: "500", placeholder: "ej. Despacho pedido 1234" })),
      h("label", { class: "row" }, h("input", { type: "checkbox", id: "d-todo" }), "Sacar todo (vaciar este registro)"));
    openDialog("Sacar producto", body, "Registrar salida", async () => { await opSacar(s.id, num($("d-cajas").value), num($("d-unid").value), $("d-todo").checked, $("d-motivo").value.trim()); toast("Salida registrada", "ok"); });
  }
  function dlgEditar(s) {
    const body = h("div", { class: "grid-form" },
      fld("e-codigo", "Código", { value: s.codigo, maxlength: "64" }), fld("e-color", "Color", { value: s.color, list: "dl-color", maxlength: "60" }), fld("e-talla", "Talla", { value: s.talla, list: "dl-talla", maxlength: "40" }),
      fld("e-cajas", "Cajas", { type: "number", min: "0", value: s.cajas ?? "" }), fld("e-unid", "Unidades", { type: "number", min: "0", value: s.unidades ?? "" }),
      fld("e-nota", "Nota", { value: s.nota || "", wide: true, maxlength: "500" }));
    const del = h("button", { class: "btn danger", type: "button", onclick: () => {
      openDialog("Eliminar registro", h("p", {}, `¿Eliminar ${s.codigo} de ${s.ubicacion_id}? Queda anotado en el historial.`), "Sí, eliminar", async () => { await opEliminar(s.id); toast("Registro eliminado", "ok"); });
    } }, "Eliminar");
    openDialog("Editar registro", body, "Guardar", async () => { await opEditar(s.id, { codigo: $("e-codigo").value, color: $("e-color").value, talla: $("e-talla").value, cajas: num($("e-cajas").value), unidades: num($("e-unid").value), nota: $("e-nota").value.trim() }); toast("Cambios guardados", "ok"); }, del);
  }
  $("user-btn").addEventListener("click", () => {
    if (store.mode === "online") { store.signOut(); return; }
    openDialog("¿Quién está usando este equipo?", h("div", { class: "stack" }, fld("d-user", "Nombre", { value: store.user(), maxlength: "60" }), h("p", { class: "hint" }, "Se anota en el historial de cada movimiento.")),
      "Guardar", () => { const n = $("d-user").value.trim().slice(0, 60); if (!n) throw new Error("Escribe un nombre."); store.setUserName(n); });
  });

  // ================= fotos =================
  let fotoTarget = null;
  function pickFoto(u) { fotoTarget = u; $("foto-input").value = ""; $("foto-input").click(); }
  $("foto-input").addEventListener("change", async () => {
    const f = $("foto-input").files[0]; const u = fotoTarget; fotoTarget = null;
    if (!f || !u) return;
    if (!/^image\//.test(f.type)) { toast("El archivo no es una imagen.", "err"); return; }
    if (f.size > 25 * 1024 * 1024) { toast("La imagen es demasiado grande (máx. 25 MB).", "err"); return; }
    try {
      toast("Subiendo foto…");
      const blob = await compress(f, 1600, 0.8);
      const ref = await store.putFoto(blob);
      const old = u.foto;
      await store.upsertUbicaciones([{ ...u, foto: ref }]);
      if (old) store.deleteFoto(old).catch(() => {});
      toast("Foto guardada", "ok");
    } catch (e) { toast(errText(e), "err"); }
  });
  async function quitarFoto(u) {
    try { const old = u.foto; await store.upsertUbicaciones([{ ...u, foto: "" }]); if (old) store.deleteFoto(old).catch(() => {}); toast("Foto quitada", "ok"); }
    catch (e) { toast(errText(e), "err"); }
  }
  // Re-codifica la foto: reduce tamaño y elimina metadatos (ubicación GPS, modelo del equipo).
  async function compress(file, max, q) {
    const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas"); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height); bmp.close && bmp.close();
    return await new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("No se pudo procesar la imagen."))), "image/jpeg", q));
  }

  // ================= escáner =================
  const scanDlg = $("scan"); let qr = null; let scanCb = null;
  async function stopCam() { if (qr) { try { await qr.stop(); } catch (_) {} try { qr.clear(); } catch (_) {} qr = null; } }
  function scan(title, cb) {
    scanCb = cb; $("scan-title").textContent = title; $("scan-text").value = ""; $("scan-err").hidden = true;
    scanDlg.showModal(); $("scan-text").focus();
    if (!window.Html5Qrcode) { $("scan-err").hidden = false; $("scan-err").textContent = "El lector de cámara no está disponible. Escribe el código o usa la pistola lectora."; return; }
    qr = new Html5Qrcode("reader", { verbose: false });
    qr.start({ facingMode: "environment" }, { fps: 10, qrbox: (w, hh) => { const s = Math.floor(Math.min(w, hh) * 0.75); return { width: s, height: Math.floor(s * 0.8) }; } },
      (text) => finishScan(text), () => {})
      .catch((e) => { qr = null; $("scan-err").hidden = false; $("scan-err").textContent = "No se pudo abrir la cámara (" + ((e && e.name) || "sin permiso") + "). La cámara necesita que la app se abra con https. Puedes escribir el código o usar la pistola lectora."; });
  }
  async function finishScan(text) {
    const cb = scanCb; scanCb = null;
    await stopCam(); scanDlg.close();
    const t = String(text).trim().slice(0, 80);
    if (cb && t) cb(t);
  }
  $("scan-manual").addEventListener("submit", (e) => { e.preventDefault(); finishScan($("scan-text").value); });
  $("scan-cancel").addEventListener("click", async () => { scanCb = null; await stopCam(); scanDlg.close(); });
  scanDlg.addEventListener("close", () => { stopCam(); });

  // ================= etiquetas =================
  function qrSvg(text) {
    if (!window.qrcode) return "";
    const q = qrcode(0, "M"); q.addData(text); q.make();
    return q.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
  }
  const locLabel = (u) => ({ qr: u.id, big: u.id, small: (u.bodega ? u.bodega + " · " : "") + `Rack ${u.rack}`, bar: `POS ${u.posicion} · ALT ${u.altura}` });
  const prodLabel = (s, u) => ({ qr: s.codigo, big: s.codigo, small: [s.color, s.talla ? "Talla " + s.talla : "", qtyText(s).join(" · ")].filter(Boolean).join(" · "), bar: u ? u.id : s.ubicacion_id });
  function printLabels(labels) {
    if (!labels.length) return;
    $("print-area").replaceChildren(...labels.map((l) => {
      const q = h("div", { class: "qr" }); q.innerHTML = qrSvg(l.qr); // SVG generado localmente por la librería de QR
      return h("div", { class: "label" }, q, h("div", { class: "txt" }, h("div", { class: "big" }, l.big), h("div", { class: "small" }, l.small), h("div", { class: "bar" }, l.bar)));
    }));
    setTimeout(() => window.print(), 50);
  }

  // ================= importar / exportar =================
  let wb = null, lastGrid = null, importRows = [], importLocs = [];
  $("i-file").addEventListener("change", async () => {
    const f = $("i-file").files[0]; if (!f) return;
    if (!window.XLSX) { msg("i-msg", "No se pudo cargar el lector de Excel. Usa la opción de pegar celdas.", "err"); return; }
    if (f.size > 20 * 1024 * 1024) { msg("i-msg", "El archivo es demasiado grande (máx. 20 MB).", "err"); return; }
    try {
      wb = XLSX.read(await f.arrayBuffer(), { type: "array" });
      const s = $("i-sheet"); s.replaceChildren(...wb.SheetNames.map((n) => h("option", { value: n }, n))); s.disabled = false;
      s.value = wb.SheetNames.find((n) => /todas/i.test(n)) || wb.SheetNames[0];
      readSheet();
    } catch (e) { msg("i-msg", "No se pudo leer el archivo. Verifica que sea un Excel o CSV.", "err"); }
  });
  $("i-sheet").addEventListener("change", () => { $("i-bod").value = ""; readSheet(); });
  $("i-bod").addEventListener("input", () => buildPreview(lastGrid));
  function readSheet() {
    const name = $("i-sheet").value;
    const m = name.match(/BOD\.?\s*(\d+)/i); if (m && !$("i-bod").value) $("i-bod").value = "BOD." + m[1];
    buildPreview(XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, defval: "", raw: false }));
  }
  $("i-paste-go").addEventListener("click", () => buildPreview($("i-paste").value.replace(/\r/g, "").split("\n").map((l) => l.split("\t"))));
  function buildPreview(grid) {
    lastGrid = grid; importRows = []; importLocs = []; $("i-prev").replaceChildren(); $("i-go").disabled = true; $("i-go").textContent = "Importar";
    if (!grid || !grid.length) return;
    const hi = grid.findIndex((r) => r.some((c) => /^\s*C[OÓ]DIGO/i.test(String(c))));
    if (hi < 0) { msg("i-msg", "No encontré la fila de encabezados: debe haber una columna llamada CODIGO.", "err"); return; }
    const H = grid[hi].map((c) => norm(c).normalize("NFD").replace(/[̀-ͯ]/g, ""));
    const find = (...p) => H.findIndex((x) => p.some((q) => x.startsWith(q)));
    const ix = { codigo: find("CODIGO"), color: find("COLOR"), talla: find("TALLA"), rack: find("RACK"), posicion: find("POSICI", "POS"), altura: find("ALTUR", "NIVEL"), bodega: find("BODEGA"), cajas: find("CAJA"), unidades: find("UNIDAD", "CANTIDAD", "CANT") };
    const miss = ["rack", "posicion", "altura"].filter((k) => ix[k] < 0);
    if (miss.length) { msg("i-msg", "Faltan columnas: " + miss.map((k) => k.toUpperCase()).join(", ") + ".", "err"); return; }
    const defBod = clip(normBodega(val("i-bod")), "bodega");
    const existing = new Set(C.stock.map((s) => [s.ubicacion_id, norm(s.codigo), norm(s.color), norm(s.talla)].join("|")));
    const seen = new Set(); const um = ubicMap(); const newLocs = new Map();
    let noCode = 0, noLoc = 0, dup = 0;
    for (const r of grid.slice(hi + 1, hi + 1 + 50000)) {
      const g = (k) => (ix[k] >= 0 ? r[ix[k]] : "");
      const q = (v) => { const n = num(v); return n != null && n >= 0 ? n : null; };
      const d = { codigo: clip(norm(g("codigo")), "codigo"), color: clip(norm(g("color")), "color"), talla: clip(norm(g("talla")), "talla"), bodega: clip(normBodega(g("bodega")), "bodega") || defBod, rack: clip(norm(g("rack")), "rack"), posicion: clip(norm(g("posicion")), "posicion"), altura: clip(norm(g("altura")), "altura"), cajas: q(g("cajas")), unidades: q(g("unidades")) };
      if (!d.codigo) { noCode++; continue; }
      if (!d.rack || !d.posicion || !d.altura || /[-\s]/.test(d.rack + d.posicion + d.altura)) { noLoc++; continue; }
      d.ubicacion_id = locId(d.bodega, d.rack, d.posicion, d.altura);
      const k = [d.ubicacion_id, d.codigo, d.color, d.talla].join("|");
      if (existing.has(k) || seen.has(k)) { dup++; continue; }
      seen.add(k); importRows.push(d);
      if (!um.has(d.ubicacion_id) && !newLocs.has(d.ubicacion_id)) newLocs.set(d.ubicacion_id, { id: d.ubicacion_id, bodega: d.bodega, rack: d.rack, posicion: d.posicion, altura: d.altura, foto: "", created_at: now() });
    }
    importLocs = [...newLocs.values()];
    const parts = [`${importRows.length} filas listas`, `${importLocs.length} ubicaciones nuevas`];
    if (noCode) parts.push(`${noCode} sin código (se omiten)`);
    if (noLoc) parts.push(`${noLoc} sin ubicación válida (se omiten)`);
    if (dup) parts.push(`${dup} ya registradas o repetidas`);
    msg("i-msg", parts.join(" · ") + ".", importRows.length ? "" : "err");
    if (!importRows.length) return;
    const cols = ["codigo", "color", "talla", "ubicacion_id", "cajas", "unidades"];
    $("i-prev").append(h("table", { class: "tbl" }, h("thead", {}, h("tr", {}, cols.map((c) => h("th", {}, c === "ubicacion_id" ? "ubicación" : c)))),
      h("tbody", {}, importRows.slice(0, 10).map((d) => h("tr", {}, cols.map((c) => h("td", {}, d[c] ?? "–")))))));
    if (importRows.length > 10) $("i-prev").append(h("p", { class: "hint" }, `… y ${importRows.length - 10} más.`));
    $("i-go").disabled = false; $("i-go").textContent = `Importar ${importRows.length} filas`;
  }
  $("i-go").addEventListener("click", async () => {
    if (!importRows.length) return;
    $("i-go").disabled = true; msg("i-msg", "Importando…");
    const t = now(), who = userName();
    try {
      if (importLocs.length) await store.upsertUbicaciones(importLocs);
      const rows = importRows.map((d) => ({ id: store.uuid(), ubicacion_id: d.ubicacion_id, codigo: d.codigo, color: d.color, talla: d.talla, cajas: d.cajas, unidades: d.unidades, nota: "", created_at: t, updated_at: t, updated_by: who }));
      await store.insertStock(rows);
      await store.insertMovs(rows.map((r) => mov("importacion", r, { hacia: r.ubicacion_id, cajas: r.cajas, unidades: r.unidades, nota: "Importado desde Excel" })));
      msg("i-msg", `Listo: ${rows.length} filas y ${importLocs.length} ubicaciones nuevas importadas.`, "ok");
      importRows = []; importLocs = []; lastGrid = null; $("i-prev").replaceChildren(); $("i-go").textContent = "Importar";
    } catch (err) { msg("i-msg", "Error al importar: " + errText(err), "err"); $("i-go").disabled = false; }
  });
  // Evita que un texto como "=HYPERLINK(...)" se ejecute como fórmula al abrir el Excel exportado.
  const safeCell = (v) => (typeof v === "string" && /^[=+\-@\t\r]/.test(v) ? "'" + v : v);
  const safeRows = (rows) => rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, safeCell(v)])));
  $("x-go").addEventListener("click", () => {
    if (!window.XLSX) { toast("No se pudo cargar la librería de Excel.", "err"); return; }
    const um = ubicMap();
    const pos = sortStock(C.stock, um).map((s) => { const u = um.get(s.ubicacion_id) || {}; return { CODIGO: s.codigo, COLOR: s.color, TALLA: s.talla, BODEGA: u.bodega || "", RACK: u.rack, POSICION: u.posicion, ALTURA: u.altura, CAJAS: s.cajas ?? "", UNIDADES: s.unidades ?? "", NOTA: s.nota || "", UBICACION: s.ubicacion_id, ACTUALIZADO: s.updated_at ? fmtDate(s.updated_at) : "", POR: s.updated_by || "" }; });
    const ub = sortLocs(C.ubicaciones).map((u) => ({ UBICACION: u.id, BODEGA: u.bodega, RACK: u.rack, POSICION: u.posicion, ALTURA: u.altura, PRODUCTOS: stockAt(u.id).length }));
    const mv = C.movimientos.map((m) => ({ FECHA: fmtDate(m.fecha), TIPO: m.tipo, CODIGO: m.codigo, COLOR: m.color, TALLA: m.talla, DESDE: m.desde, HACIA: m.hacia, CAJAS: m.cajas ?? "", UNIDADES: m.unidades ?? "", USUARIO: m.usuario, NOTA: m.nota }));
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(pos.length ? safeRows(pos) : [{ CODIGO: "" }]), "Posiciones");
    XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(ub.length ? safeRows(ub) : [{ UBICACION: "" }]), "Ubicaciones");
    XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(mv.length ? safeRows(mv) : [{ FECHA: "" }]), "Movimientos");
    XLSX.writeFile(book, `posiciones-bodega-${new Date().toISOString().slice(0, 10)}.xlsx`);
  });

  // ================= sesión =================
  $("login-form").addEventListener("submit", async (e) => {
    e.preventDefault(); msg("l-msg", "");
    const btn = e.submitter; if (btn) btn.disabled = true;
    try { await store.signIn(val("l-email").trim(), val("l-pass")); $("l-pass").value = ""; }
    catch (err) { msg("l-msg", errText(err), "err"); }
    finally { if (btn) btn.disabled = false; }
  });
  // Cierre de sesión automático tras 30 minutos sin uso (celulares compartidos en bodega).
  const IDLE_MS = (window.WMS_CONFIG && window.WMS_CONFIG.CIERRE_INACTIVIDAD_MIN || 30) * 60000;
  let idleT = null;
  const resetIdle = () => {
    if (store.mode !== "online" || store.needsLogin()) return;
    clearTimeout(idleT);
    idleT = setTimeout(async () => { await store.signOut(); banner("Se cerró la sesión por inactividad. Vuelve a ingresar."); }, IDLE_MS);
  };
  ["pointerdown", "keydown", "visibilitychange"].forEach((ev) => document.addEventListener(ev, resetIdle, { passive: true }));

  function gate() {
    const login = store.needsLogin();
    const pend = !login && store.mode === "online" && !["admin", "operador", "lectura"].includes(role());
    $("v-login").hidden = !login; $("v-pendiente").hidden = !pend;
    $("main").hidden = login || pend; $("side").hidden = login; $("shell").classList.toggle("no-side", login); $("bottom").hidden = login || pend; $("top-scan").hidden = login || pend; $("menu-btn").hidden = login;
    if (login) $("view-title").textContent = "Iniciar sesión";
    else if (pend) $("view-title").textContent = "Cuenta pendiente";
    renderHeader();
    resetIdle();
  }
  store.onChange(() => { gate(); if (!allowed(view)) show("inicio"); else refresh(); });

  (async () => {
    try { await store.init(); }
    catch (err) { banner("No se pudo conectar con la base de datos: " + errText(err), "err"); }
    gate();
    if (store.mode === "local") banner("Modo local: los datos se guardan solo en este navegador. Para compartirlos con el equipo, configura Supabase (ver README).");
    show(location.hash.slice(1));
    if (store.mode === "local" && !store.user()) $("user-btn").click();
  })();

  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }
})();
