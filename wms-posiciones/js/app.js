// WMS Posiciones: interfaz.
(function () {
  "use strict";
  const store = window.WMSStore;
  const $ = (id) => document.getElementById(id);

  // ---------------- utilidades ----------------
  const LETTERS = "ABCDEFGHIJKLMNÑOPQRSTUVWXYZ".split("");
  const norm = (v) => String(v ?? "").trim().replace(/\s+/g, " ").toUpperCase();
  const num = (v) => { const s = String(v ?? "").trim(); if (!s) return null; const n = parseInt(s, 10); return Number.isFinite(n) ? n : null; };
  const cmp = (a, b) => String(a ?? "").localeCompare(String(b ?? ""), "es", { numeric: true });
  const posIdx = (p) => { const i = LETTERS.indexOf(norm(p)); return i < 0 ? 100 + norm(p).charCodeAt(0) : i; };
  const addQ = (a, b) => (a == null && b == null ? null : (a || 0) + (b || 0));
  const now = () => new Date().toISOString();
  const bodegaCode = (b) => norm(b).replace(/[^A-Z0-9Ñ]/g, "") || "SB";
  const locId = (b, r, p, a) => `${bodegaCode(b)}-R${norm(r)}-${norm(p)}-${norm(a)}`;
  const sameProd = (s, d) => norm(s.codigo) === norm(d.codigo) && norm(s.color) === norm(d.color) && norm(s.talla) === norm(d.talla);
  const fmtDate = (iso) => { try { return new Date(iso).toLocaleString("es-CL", { dateStyle: "short", timeStyle: "short" }); } catch (_) { return iso; } };
  const userName = () => store.user() || "Sin nombre";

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
  function msg(id, text, kind) { const m = $(id); m.hidden = !text; m.textContent = text || ""; m.className = "note" + (kind ? " " + kind : ""); }
  function banner(text, kind) { const b = $("banner"); b.hidden = !text; b.textContent = text || ""; b.className = "banner" + (kind ? " " + kind : ""); }
  function errText(e) { return (e && e.message) || String(e); }

  // ---------------- consultas sobre la caché ----------------
  const C = store.cache;
  const ubicMap = () => new Map(C.ubicaciones.map((u) => [u.id, u]));
  const stockAt = (id) => C.stock.filter((s) => s.ubicacion_id === id);
  function sortStock(arr, um) {
    return arr.slice().sort((a, b) => {
      const ua = um.get(a.ubicacion_id) || {}, ub = um.get(b.ubicacion_id) || {};
      return cmp(a.codigo, b.codigo) || cmp(a.color, b.color) || cmp(a.talla, b.talla) || cmp(ua.bodega, ub.bodega) || cmp(ua.rack, ub.rack) || posIdx(ua.posicion) - posIdx(ub.posicion) || cmp(ua.altura, ub.altura);
    });
  }
  function findUbic(text) {
    const t = norm(text); if (!t) return null;
    return C.ubicaciones.find((u) => u.id === t) || null;
  }
  // Interpreta un código de ubicación escaneado ("BOD2-R4-N-3") aunque aún no exista.
  function parseLoc(text) {
    const u = findUbic(text); if (u) return { bodega: u.bodega, rack: u.rack, posicion: u.posicion, altura: u.altura };
    const m = norm(text).match(/^([A-Z0-9Ñ]+)-R([^-]+)-([^-]+)-([^-]+)$/);
    if (!m) return null;
    const known = C.ubicaciones.find((x) => bodegaCode(x.bodega) === m[1]);
    return { bodega: known ? known.bodega : (m[1] === "SB" ? "" : m[1]), rack: m[2], posicion: m[3], altura: m[4] };
  }

  // ---------------- operaciones ----------------
  async function ensureUbic(f) {
    const d = { bodega: norm(f.bodega), rack: norm(f.rack), posicion: norm(f.posicion), altura: norm(f.altura) };
    const miss = [["rack", "Rack"], ["posicion", "Posición"], ["altura", "Altura"]].filter(([k]) => !d[k]).map(([, l]) => l);
    if (miss.length) throw new Error("Falta la ubicación: " + miss.join(", ") + ".");
    const id = locId(d.bodega, d.rack, d.posicion, d.altura);
    let u = ubicMap().get(id);
    if (!u) { u = { id, ...d, created_at: now() }; await store.upsertUbicaciones([u]); }
    return u;
  }
  function mov(tipo, p, extra) {
    return { fecha: now(), usuario: userName(), tipo, codigo: norm(p.codigo), color: norm(p.color), talla: norm(p.talla), desde: "", hacia: "", cajas: null, unidades: null, nota: "", ...extra };
  }
  async function putStock(u, p, cajas, unidades, nota) {
    const ex = stockAt(u.id).find((s) => sameProd(s, p));
    if (ex) await store.updateStock(ex.id, { cajas: addQ(ex.cajas, cajas), unidades: addQ(ex.unidades, unidades), nota: nota || ex.nota || "", updated_at: now(), updated_by: userName() });
    else await store.insertStock([{ id: store.uuid(), ubicacion_id: u.id, codigo: norm(p.codigo), color: norm(p.color), talla: norm(p.talla), cajas, unidades, nota: nota || "", updated_at: now(), updated_by: userName() }]);
  }
  async function opIngresar(f) {
    if (!norm(f.codigo)) throw new Error("Falta el código del producto.");
    if ((f.cajas != null && f.cajas < 0) || (f.unidades != null && f.unidades < 0)) throw new Error("Las cantidades no pueden ser negativas.");
    const u = await ensureUbic(f);
    await putStock(u, f, f.cajas, f.unidades, f.nota);
    await store.insertMovs([mov("ingreso", f, { hacia: u.id, cajas: f.cajas, unidades: f.unidades, nota: f.nota || "" })]);
    return u;
  }
  async function opMover(stockId, dest, mc, mu) {
    const s = C.stock.find((x) => x.id === stockId);
    if (!s) throw new Error("Ese registro ya no existe (quizás alguien lo movió). Búscalo de nuevo.");
    if ((mc != null && mc <= 0) || (mu != null && mu <= 0)) throw new Error("Las cantidades a mover deben ser mayores que cero.");
    if (mc != null && s.cajas != null && mc > s.cajas) throw new Error(`Solo hay ${s.cajas} cajas en el origen.`);
    if (mu != null && s.unidades != null && mu > s.unidades) throw new Error(`Solo hay ${s.unidades} unidades en el origen.`);
    const u = await ensureUbic(dest);
    if (u.id === s.ubicacion_id) throw new Error("El destino es la misma ubicación de origen.");
    const full = (mc == null || s.cajas == null || mc >= s.cajas) && (mu == null || s.unidades == null || mu >= s.unidades);
    const movedC = full ? s.cajas : (mc != null ? mc : null);
    const movedU = full ? s.unidades : (mu != null ? mu : null);
    if (full) {
      const ex = stockAt(u.id).find((x) => sameProd(x, s));
      if (ex) { await store.updateStock(ex.id, { cajas: addQ(ex.cajas, s.cajas), unidades: addQ(ex.unidades, s.unidades), updated_at: now(), updated_by: userName() }); await store.deleteStock([s.id]); }
      else await store.updateStock(s.id, { ubicacion_id: u.id, updated_at: now(), updated_by: userName() });
    } else {
      await store.updateStock(s.id, { cajas: s.cajas != null && mc != null ? s.cajas - mc : s.cajas, unidades: s.unidades != null && mu != null ? s.unidades - mu : s.unidades, updated_at: now(), updated_by: userName() });
      await putStock(u, s, movedC, movedU, s.nota);
    }
    await store.insertMovs([mov("traslado", s, { desde: s.ubicacion_id, hacia: u.id, cajas: movedC, unidades: movedU, nota: full ? "" : "Traslado parcial" })]);
    return u;
  }
  async function opSacar(stockId, mc, mu, todo, motivo) {
    const s = C.stock.find((x) => x.id === stockId);
    if (!s) throw new Error("Ese registro ya no existe.");
    if (!todo && mc == null && mu == null) throw new Error("Indica cuántas cajas o unidades salen, o marca «Sacar todo».");
    if ((mc != null && mc <= 0) || (mu != null && mu <= 0)) throw new Error("Las cantidades deben ser mayores que cero.");
    if (!todo && mc != null && s.cajas != null && mc > s.cajas) throw new Error(`Solo hay ${s.cajas} cajas.`);
    if (!todo && mu != null && s.unidades != null && mu > s.unidades) throw new Error(`Solo hay ${s.unidades} unidades.`);
    const nc = todo ? 0 : (s.cajas != null && mc != null ? s.cajas - mc : s.cajas);
    const nu = todo ? 0 : (s.unidades != null && mu != null ? s.unidades - mu : s.unidades);
    const empty = todo || ((nc == null || nc === 0) && (nu == null || nu === 0));
    if (empty) await store.deleteStock([s.id]);
    else await store.updateStock(s.id, { cajas: nc, unidades: nu, updated_at: now(), updated_by: userName() });
    await store.insertMovs([mov("salida", s, { desde: s.ubicacion_id, cajas: todo ? s.cajas : mc, unidades: todo ? s.unidades : mu, nota: motivo || "" })]);
  }
  async function opEditar(stockId, f) {
    const s = C.stock.find((x) => x.id === stockId);
    if (!s) throw new Error("Ese registro ya no existe.");
    if (!norm(f.codigo)) throw new Error("Falta el código del producto.");
    const patch = { codigo: norm(f.codigo), color: norm(f.color), talla: norm(f.talla), cajas: f.cajas, unidades: f.unidades, nota: f.nota || "", updated_at: now(), updated_by: userName() };
    const changes = ["codigo", "color", "talla", "cajas", "unidades", "nota"].filter((k) => String(s[k] ?? "") !== String(patch[k] ?? "")).map((k) => `${k}: ${s[k] ?? "–"} → ${patch[k] ?? "–"}`);
    if (!changes.length) return;
    await store.updateStock(s.id, patch);
    await store.insertMovs([mov("ajuste", patch, { desde: s.ubicacion_id, hacia: s.ubicacion_id, cajas: patch.cajas, unidades: patch.unidades, nota: changes.join("; ") })]);
  }
  async function opEliminar(stockId) {
    const s = C.stock.find((x) => x.id === stockId); if (!s) return;
    await store.deleteStock([s.id]);
    await store.insertMovs([mov("eliminacion", s, { desde: s.ubicacion_id, cajas: s.cajas, unidades: s.unidades, nota: "Registro eliminado" })]);
  }

  // ---------------- componentes ----------------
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
      qtyText(s).map((t) => h("span", {}, t)), s.nota ? h("span", {}, s.nota) : null);
    const card = h("div", { class: "item" + (opts.selected ? " sel" : "") },
      h("div", { class: "what" }, h("div", { class: "code" }, s.codigo), meta),
      locTag(u, opts.noLocLink ? null : () => openLoc(s.ubicacion_id)));
    if (opts.pick) {
      card.append(h("div", { class: "actions" }, h("button", { class: "btn small primary", type: "button", onclick: () => opts.pick(s) }, opts.selected ? "Seleccionado" : "Mover este")));
    } else {
      card.append(h("div", { class: "actions" },
        h("button", { class: "btn small", type: "button", onclick: () => goMover(s.id) }, "Mover"),
        h("button", { class: "btn small", type: "button", onclick: () => dlgSacar(s) }, "Sacar"),
        h("button", { class: "btn small", type: "button", onclick: () => dlgEditar(s) }, "Editar"),
        h("button", { class: "btn small", type: "button", onclick: () => printLabels([prodLabel(s, u)]) }, "Etiqueta")));
    }
    return card;
  }
  function totalsLine(rows) {
    const c = rows.reduce((a, s) => (s.cajas != null ? (a ?? 0) + s.cajas : a), null);
    const u = rows.reduce((a, s) => (s.unidades != null ? (a ?? 0) + s.unidades : a), null);
    const locs = new Set(rows.map((s) => s.ubicacion_id)).size;
    return h("div", { class: "total" }, h("b", {}, rows.length), rows.length === 1 ? " registro en " : " registros en ", h("b", {}, locs), locs === 1 ? " ubicación" : " ubicaciones",
      c != null ? [" · ", h("b", {}, c), " cajas"] : null, u != null ? [" · ", h("b", {}, u), " unidades"] : null);
  }
  function locPanel(id) {
    const um = ubicMap(); const u = um.get(id);
    const rows = sortStock(stockAt(id), um);
    const wrap = h("div", { class: "stack" });
    wrap.append(h("div", { class: "loc-head" },
      h("div", { class: "stack" }, h("div", { class: "big" }, id), u ? locTag(u) : h("span", { class: "hint" }, "Esta ubicación no está registrada.")),
      h("div", { class: "row" },
        h("button", { class: "btn small primary", type: "button", onclick: () => goIngresar(u || parseLoc(id)) }, "Ingresar aquí"),
        u ? h("button", { class: "btn small", type: "button", onclick: () => printLabels([locLabel(u)]) }, "Etiqueta") : null)));
    if (!rows.length) wrap.append(h("div", { class: "empty" }, h("strong", {}, "Ubicación libre"), "No hay productos registrados aquí."));
    else { wrap.append(totalsLine(rows)); rows.forEach((s) => wrap.append(stockCard(s, um, { noLocLink: true }))); }
    return wrap;
  }

  // ---------------- navegación ----------------
  const VIEWS = ["buscar", "ingresar", "mover", "mapa", "ubicaciones", "historial", "importar"];
  let view = "buscar";
  function show(v) {
    if (!VIEWS.includes(v)) v = "buscar";
    view = v;
    VIEWS.forEach((x) => { $("v-" + x).hidden = x !== v; });
    document.querySelectorAll("#tabs button").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.view === v)));
    refresh();
  }
  function go(v) { if (location.hash !== "#" + v) location.hash = v; else show(v); }
  document.querySelectorAll("#tabs button").forEach((b) => b.addEventListener("click", () => go(b.dataset.view)));
  window.addEventListener("hashchange", () => show(location.hash.slice(1)));

  function openLoc(id) { $("b-q").value = id; go("buscar"); renderBuscar(); window.scrollTo(0, 0); }
  function fillLoc(prefix, l) { if (!l) return; ["bodega", "rack", "posicion", "altura"].forEach((k) => { $(prefix + "-" + k).value = l[k] ?? ""; }); }
  function goIngresar(l) { fillLoc("in", l); msg("in-msg", ""); go("ingresar"); $("in-codigo").focus(); }
  function goMover(stockId) { mover.sel = stockId; $("mv-q").value = ""; msg("mv-msg", ""); go("mover"); renderMover(); $("mv-rack").focus(); }

  // ---------------- render ----------------
  function refresh() {
    if (store.needsLogin()) return;
    renderHeader(); renderDatalists();
    ({ buscar: renderBuscar, mover: renderMover, mapa: renderMapa, ubicaciones: renderUbic, historial: renderHist, ingresar: () => {}, importar: () => {} })[view]();
  }
  function renderHeader() {
    const b = $("mode-badge");
    b.textContent = store.mode === "online" ? "En línea" : "Modo local";
    b.className = "badge" + (store.mode === "online" ? " online" : "");
    b.title = store.mode === "online" ? "Datos compartidos en Supabase" : "Los datos se guardan solo en este navegador";
    $("user-btn").textContent = store.mode === "online" ? "Salir (" + userName() + ")" : "Usuario: " + userName();
  }
  function renderDatalists() {
    const fill = (id, vals) => $(id).replaceChildren(...[...new Set(vals.filter(Boolean))].sort(cmp).slice(0, 400).map((v) => h("option", { value: v })));
    fill("dl-bodega", C.ubicaciones.map((u) => u.bodega)); fill("dl-color", C.stock.map((s) => s.color)); fill("dl-talla", C.stock.map((s) => s.talla));
  }

  // BUSCAR
  function renderBuscar() {
    const st = $("stats");
    const occ = new Set(C.stock.map((s) => s.ubicacion_id));
    st.replaceChildren(
      h("span", {}, h("b", {}, new Set(C.stock.map((s) => norm(s.codigo))).size), " códigos"),
      h("span", {}, h("b", {}, C.stock.length), " registros"),
      h("span", {}, h("b", {}, occ.size), " de ", h("b", {}, C.ubicaciones.length), " ubicaciones ocupadas"));
    const out = $("b-out"); out.replaceChildren();
    const q = norm($("b-q").value);
    if (!C.ubicaciones.length && !C.stock.length) {
      out.append(h("div", { class: "empty" }, h("strong", {}, "Todavía no hay datos"),
        "Crea los racks en ", h("a", { href: "#ubicaciones" }, "Ubicaciones"), ", ingresa productos en ", h("a", { href: "#ingresar" }, "Ingresar"), " o sube el Excel en ", h("a", { href: "#importar" }, "Importar"), "."));
      return;
    }
    if (!q) { out.append(h("p", { class: "hint" }, "Escribe o escanea para buscar.")); return; }
    const u = findUbic(q);
    if (u) { out.append(locPanel(u.id)); return; }
    const um = ubicMap();
    const terms = q.split(" ");
    const res = sortStock(C.stock.filter((s) => { const hay = [s.codigo, s.color, s.talla, s.nota, s.ubicacion_id].map(norm).join(" "); return terms.every((t) => hay.includes(t)); }), um);
    if (!res.length) {
      const pl = parseLoc(q);
      out.append(h("div", { class: "empty" }, h("strong", {}, "Sin resultados"), "Ningún producto coincide con «" + $("b-q").value.trim() + "».",
        pl ? h("div", { style: "margin-top:10px" }, h("button", { class: "btn small primary", type: "button", onclick: () => goIngresar(pl) }, "Ingresar productos en " + q)) : null));
      return;
    }
    out.append(totalsLine(res));
    res.slice(0, 200).forEach((s) => out.append(stockCard(s, um)));
    if (res.length > 200) out.append(h("p", { class: "hint" }, `Mostrando 200 de ${res.length}. Escribe más para filtrar.`));
  }
  let bT; $("b-q").addEventListener("input", () => { clearTimeout(bT); bT = setTimeout(renderBuscar, 120); });
  $("b-q").addEventListener("keydown", (e) => { if (e.key === "Enter") { clearTimeout(bT); renderBuscar(); } });
  $("b-scan").addEventListener("click", () => scan("Escanear producto o ubicación", (t) => { $("b-q").value = t; renderBuscar(); }));

  // INGRESAR
  const val = (id) => $(id).value;
  $("in-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = { bodega: val("in-bodega"), rack: val("in-rack"), posicion: val("in-posicion"), altura: val("in-altura"), codigo: val("in-codigo"), color: val("in-color"), talla: val("in-talla"), cajas: num(val("in-cajas")), unidades: num(val("in-unidades")), nota: val("in-nota").trim() };
    try {
      const u = await opIngresar(f);
      msg("in-msg", `Guardado: ${norm(f.codigo)} en ${u.id}.`, "ok");
      ["in-codigo", "in-color", "in-talla", "in-cajas", "in-unidades", "in-nota"].forEach((id) => { $(id).value = ""; });
      $("in-codigo").focus();
    } catch (err) { msg("in-msg", errText(err), "err"); }
  });

  // MOVER
  const mover = { sel: null };
  function renderMover() {
    const um = ubicMap();
    const list = $("mv-list"); list.replaceChildren();
    const selBox = $("mv-sel"); selBox.replaceChildren();
    const sel = C.stock.find((s) => s.id === mover.sel);
    if (mover.sel && !sel) mover.sel = null;
    $("mv-go").disabled = !sel;
    if (sel) {
      selBox.append(h("p", { class: "hint" }, "Vas a mover:"), stockCard(sel, um, { selected: true, pick: () => {} , noLocLink: true }),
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
      msg("mv-msg", "Movido a " + u.id + ".", "ok");
      renderMover();
    } catch (err) { msg("mv-msg", errText(err), "err"); }
  });

  // Botones "Escanear ubicación" de los formularios
  document.querySelectorAll("[data-scan-loc]").forEach((b) => b.addEventListener("click", () => {
    const p = b.dataset.scanLoc;
    scan("Escanear etiqueta de ubicación", (t) => {
      const l = parseLoc(t);
      if (!l) { msg(p + "-msg", "«" + t + "» no es un código de ubicación (formato BOD2-R4-N-3).", "err"); return; }
      fillLoc(p, l); msg(p + "-msg", "");
    });
  }));
  document.querySelectorAll("[data-scan-into]").forEach((b) => b.addEventListener("click", () => scan("Escanear código de producto", (t) => { $(b.dataset.scanInto).value = norm(t); })));

  // MAPA
  const mapa = { sel: null };
  function renderMapa() {
    const mb = $("m-bod"), mr = $("m-rack");
    const bods = [...new Set(C.ubicaciones.map((u) => u.bodega || ""))].sort(cmp);
    const pb = mb.value, pr = mr.value;
    mb.replaceChildren(...bods.map((b) => h("option", { value: b }, b || "Sin bodega")));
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
  const sortLocs = (arr) => arr.slice().sort((a, b) => cmp(a.bodega, b.bodega) || cmp(a.rack, b.rack) || posIdx(a.posicion) - posIdx(b.posicion) || cmp(a.altura, b.altura));

  // UBICACIONES
  function genList() {
    const b = norm(val("u-bodega")), r = norm(val("u-rack"));
    const d = LETTERS.indexOf(norm(val("u-desde"))), t = LETTERS.indexOf(norm(val("u-hasta")));
    const n = num(val("u-alturas"));
    if (!r || d < 0 || t < 0 || d > t || !n || n < 1 || n > 20) return null;
    const out = [];
    for (let i = d; i <= t; i++) for (let a = 1; a <= n; a++) out.push({ id: locId(b, r, LETTERS[i], a), bodega: b, rack: r, posicion: LETTERS[i], altura: String(a) });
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
      msg("u-msg", nuevas.length ? `Se crearon ${nuevas.length} ubicaciones.` : "Esas ubicaciones ya existían.", "ok");
      updGenPrev();
    } catch (err) { msg("u-msg", errText(err), "err"); }
  });
  const uiState = { confirmRack: null };
  function renderUbic() {
    updGenPrev();
    const list = $("u-list"); list.replaceChildren();
    const groups = new Map();
    for (const u of C.ubicaciones) { const k = (u.bodega || "") + "|" + u.rack; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(u); }
    if (!groups.size) { list.append(h("div", { class: "empty" }, h("strong", {}, "Sin racks"), "Usa el formulario de arriba para crear el primero.")); return; }
    const occ = new Set(C.stock.map((s) => s.ubicacion_id));
    [...groups.entries()].sort((a, b) => cmp(a[0], b[0])).forEach(([k, locs]) => {
      const [bod, rack] = k.split("|");
      const used = locs.filter((u) => occ.has(u.id)).length;
      const poss = [...new Set(locs.map((u) => u.posicion))].sort((a, b) => posIdx(a) - posIdx(b));
      const alts = [...new Set(locs.map((u) => u.altura))].sort(cmp);
      const actions = h("div", { class: "row" },
        h("button", { class: "btn small", type: "button", onclick: () => { go("mapa"); $("m-bod").value = bod; renderMapa(); $("m-rack").value = rack; renderMapa(); } }, "Ver mapa"),
        h("button", { class: "btn small", type: "button", onclick: () => printLabels(sortLocs(locs).map(locLabel)) }, "Etiquetas"));
      if (uiState.confirmRack === k) {
        actions.append(h("span", { class: "note err" }, `Se borrarán las ${locs.length - used} ubicaciones vacías` + (used ? ` (las ${used} ocupadas se mantienen)` : "") + ".",
          h("button", { class: "btn small danger", type: "button", onclick: async () => { uiState.confirmRack = null; try { await store.deleteUbicaciones(locs.filter((u) => !occ.has(u.id)).map((u) => u.id)); } catch (err) { banner(errText(err), "err"); } } }, "Confirmar"),
          h("button", { class: "btn small", type: "button", onclick: () => { uiState.confirmRack = null; renderUbic(); } }, "Cancelar")));
      } else actions.append(h("button", { class: "btn small danger", type: "button", onclick: () => { uiState.confirmRack = k; renderUbic(); } }, "Borrar vacías"));
      list.append(h("div", { class: "item" },
        h("div", { class: "what" }, h("div", { class: "code" }, (bod || "Sin bodega") + " · Rack " + rack),
          h("div", { class: "meta" }, h("span", {}, `Posiciones ${poss[0]}–${poss[poss.length - 1]}`), h("span", {}, `Alturas ${alts.join(", ")}`), h("span", {}, `${used} de ${locs.length} ocupadas`))),
        h("span", {}), h("div", { class: "actions" }, actions)));
    });
  }

  // HISTORIAL
  function renderHist() {
    const q = norm(val("h-q")); const terms = q ? q.split(" ") : [];
    const rows = C.movimientos.filter((m) => { if (!terms.length) return true; const hay = [m.tipo, m.codigo, m.color, m.talla, m.desde, m.hacia, m.usuario, m.nota].map(norm).join(" "); return terms.every((t) => hay.includes(t)); });
    const tbl = $("h-tbl"); tbl.replaceChildren(
      h("thead", {}, h("tr", {}, ["Fecha", "Tipo", "Código", "Color / talla", "Desde", "Hacia", "Cajas", "Unid.", "Usuario", "Nota"].map((t) => h("th", {}, t)))),
      h("tbody", {}, rows.slice(0, 300).map((m) => h("tr", {},
        h("td", {}, fmtDate(m.fecha)), h("td", {}, h("span", { class: "tag " + m.tipo }, m.tipo)), h("td", { class: "code" }, m.codigo),
        h("td", {}, [m.color, m.talla].filter(Boolean).join(" / ")), h("td", {}, m.desde), h("td", {}, m.hacia),
        h("td", {}, m.cajas ?? ""), h("td", {}, m.unidades ?? ""), h("td", {}, m.usuario), h("td", {}, m.nota)))));
    $("h-foot").textContent = rows.length ? (rows.length > 300 ? `Mostrando 300 de ${rows.length} movimientos.` : `${rows.length} movimientos.`) : "Todavía no hay movimientos.";
  }
  $("h-q").addEventListener("input", renderHist);

  // ---------------- diálogos ----------------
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
      h("div", { class: "grid-form" }, fld("d-cajas", "Cajas que salen", { type: "number", min: "0", inputmode: "numeric" }), fld("d-unid", "Unidades que salen", { type: "number", min: "0", inputmode: "numeric" }), fld("d-motivo", "Motivo / pedido", { wide: true, placeholder: "ej. Despacho pedido 1234" })),
      h("label", { class: "row" }, h("input", { type: "checkbox", id: "d-todo" }), "Sacar todo (vaciar este registro)"));
    openDialog("Sacar producto", body, "Registrar salida", () => opSacar(s.id, num($("d-cajas").value), num($("d-unid").value), $("d-todo").checked, $("d-motivo").value.trim()));
  }
  function dlgEditar(s) {
    const body = h("div", { class: "grid-form" },
      fld("e-codigo", "Código", { value: s.codigo }), fld("e-color", "Color", { value: s.color, list: "dl-color" }), fld("e-talla", "Talla", { value: s.talla, list: "dl-talla" }),
      fld("e-cajas", "Cajas", { type: "number", min: "0", value: s.cajas ?? "" }), fld("e-unid", "Unidades", { type: "number", min: "0", value: s.unidades ?? "" }),
      fld("e-nota", "Nota", { value: s.nota || "", wide: true }));
    const del = h("button", { class: "btn danger", type: "button", onclick: () => {
      openDialog("Eliminar registro", h("p", {}, `¿Eliminar ${s.codigo} de ${s.ubicacion_id}? Queda anotado en el historial.`), "Sí, eliminar", () => opEliminar(s.id));
    } }, "Eliminar");
    openDialog("Editar registro", body, "Guardar", () => opEditar(s.id, { codigo: $("e-codigo").value, color: $("e-color").value, talla: $("e-talla").value, cajas: num($("e-cajas").value), unidades: num($("e-unid").value), nota: $("e-nota").value.trim() }), del);
  }
  $("user-btn").addEventListener("click", () => {
    if (store.mode === "online") { store.signOut(); return; }
    openDialog("¿Quién está usando este equipo?", h("div", { class: "stack" }, fld("d-user", "Nombre", { value: store.user() }), h("p", { class: "hint" }, "Se anota en el historial de cada movimiento.")),
      "Guardar", () => { const n = $("d-user").value.trim(); if (!n) throw new Error("Escribe un nombre."); store.setUserName(n); });
  });

  // ---------------- escáner ----------------
  const scanDlg = $("scan"); let qr = null; let scanCb = null;
  async function stopCam() { if (qr) { try { await qr.stop(); } catch (_) {} try { qr.clear(); } catch (_) {} qr = null; } }
  function scan(title, cb) {
    scanCb = cb; $("scan-title").textContent = title; $("scan-text").value = ""; $("scan-err").hidden = true;
    scanDlg.showModal(); $("scan-text").focus();
    if (!window.Html5Qrcode) { $("scan-err").hidden = false; $("scan-err").textContent = "El lector de cámara no está disponible. Escribe el código o usa la pistola lectora."; return; }
    qr = new Html5Qrcode("reader", { verbose: false });
    qr.start({ facingMode: "environment" }, { fps: 10, qrbox: (w, hh) => { const s = Math.floor(Math.min(w, hh) * 0.75); return { width: s, height: Math.floor(s * 0.8) }; } },
      (text) => finishScan(text), () => {})
      .catch((e) => { qr = null; $("scan-err").hidden = false; $("scan-err").textContent = "No se pudo abrir la cámara (" + (e && e.name || "sin permiso") + "). La cámara necesita que la app se abra con https. Puedes escribir el código o usar la pistola lectora."; });
  }
  async function finishScan(text) {
    const cb = scanCb; scanCb = null;
    await stopCam(); scanDlg.close();
    if (cb && String(text).trim()) cb(String(text).trim());
  }
  $("scan-manual").addEventListener("submit", (e) => { e.preventDefault(); finishScan($("scan-text").value); });
  $("scan-cancel").addEventListener("click", async () => { scanCb = null; await stopCam(); scanDlg.close(); });
  scanDlg.addEventListener("close", () => { stopCam(); });

  // ---------------- etiquetas ----------------
  function qrSvg(text) {
    if (!window.qrcode) return "";
    const q = qrcode(0, "M"); q.addData(text); q.make();
    return q.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
  }
  function locLabel(u) { return { qr: u.id, big: u.id, small: (u.bodega ? u.bodega + " · " : "") + `Rack ${u.rack}`, bar: `POS ${u.posicion} · ALT ${u.altura}` }; }
  function prodLabel(s, u) { return { qr: s.codigo, big: s.codigo, small: [s.color, s.talla ? "Talla " + s.talla : "", qtyText(s).join(" · ")].filter(Boolean).join(" · "), bar: u ? u.id : s.ubicacion_id }; }
  function printLabels(labels) {
    if (!labels.length) return;
    const area = $("print-area");
    area.replaceChildren(...labels.map((l) => {
      const q = h("div", { class: "qr" }); q.innerHTML = qrSvg(l.qr);
      return h("div", { class: "label" }, q, h("div", { class: "txt" }, h("div", { class: "big" }, l.big), h("div", { class: "small" }, l.small), h("div", { class: "bar" }, l.bar)));
    }));
    setTimeout(() => window.print(), 50);
  }

  // ---------------- importar / exportar ----------------
  let wb = null, lastGrid = null, importRows = [], importLocs = [];
  $("i-file").addEventListener("change", async () => {
    const f = $("i-file").files[0]; if (!f) return;
    if (!window.XLSX) { msg("i-msg", "No se pudo cargar el lector de Excel. Usa la opción de pegar celdas.", "err"); return; }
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
    const need = ["rack", "posicion", "altura"].filter((k) => ix[k] < 0);
    if (need.length) { msg("i-msg", "Faltan columnas: " + need.map((k) => k.toUpperCase()).join(", ") + ".", "err"); return; }
    const defBod = norm(val("i-bod"));
    const existing = new Set(C.stock.map((s) => [s.ubicacion_id, norm(s.codigo), norm(s.color), norm(s.talla)].join("|")));
    const seen = new Set(); const um = ubicMap(); const newLocs = new Map();
    let noCode = 0, noLoc = 0, dup = 0;
    for (const r of grid.slice(hi + 1)) {
      const g = (k) => (ix[k] >= 0 ? r[ix[k]] : "");
      const d = { codigo: norm(g("codigo")), color: norm(g("color")), talla: norm(g("talla")), bodega: norm(g("bodega")) || defBod, rack: norm(g("rack")), posicion: norm(g("posicion")), altura: norm(g("altura")), cajas: num(g("cajas")), unidades: num(g("unidades")) };
      if (!d.codigo) { noCode++; continue; }
      if (!d.rack || !d.posicion || !d.altura) { noLoc++; continue; }
      d.ubicacion_id = locId(d.bodega, d.rack, d.posicion, d.altura);
      const k = [d.ubicacion_id, d.codigo, d.color, d.talla].join("|");
      if (existing.has(k) || seen.has(k)) { dup++; continue; }
      seen.add(k); importRows.push(d);
      if (!um.has(d.ubicacion_id) && !newLocs.has(d.ubicacion_id)) newLocs.set(d.ubicacion_id, { id: d.ubicacion_id, bodega: d.bodega, rack: d.rack, posicion: d.posicion, altura: d.altura, created_at: now() });
    }
    importLocs = [...newLocs.values()];
    const parts = [`${importRows.length} filas listas`, `${importLocs.length} ubicaciones nuevas`];
    if (noCode) parts.push(`${noCode} sin código (se omiten)`);
    if (noLoc) parts.push(`${noLoc} sin ubicación completa (se omiten)`);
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
      const rows = importRows.map((d) => ({ id: store.uuid(), ubicacion_id: d.ubicacion_id, codigo: d.codigo, color: d.color, talla: d.talla, cajas: d.cajas, unidades: d.unidades, nota: "", updated_at: t, updated_by: who }));
      await store.insertStock(rows);
      await store.insertMovs(rows.map((r) => mov("importacion", r, { hacia: r.ubicacion_id, cajas: r.cajas, unidades: r.unidades, nota: "Importado desde Excel" })));
      msg("i-msg", `Listo: ${rows.length} filas y ${importLocs.length} ubicaciones nuevas importadas.`, "ok");
      importRows = []; importLocs = []; lastGrid = null; $("i-prev").replaceChildren(); $("i-go").textContent = "Importar";
    } catch (err) { msg("i-msg", "Error al importar: " + errText(err), "err"); $("i-go").disabled = false; }
  });
  $("x-go").addEventListener("click", () => {
    if (!window.XLSX) { banner("No se pudo cargar la librería de Excel.", "err"); return; }
    const um = ubicMap();
    const pos = sortStock(C.stock, um).map((s) => { const u = um.get(s.ubicacion_id) || {}; return { CODIGO: s.codigo, COLOR: s.color, TALLA: s.talla, BODEGA: u.bodega || "", RACK: u.rack, POSICION: u.posicion, ALTURA: u.altura, CAJAS: s.cajas ?? "", UNIDADES: s.unidades ?? "", NOTA: s.nota || "", UBICACION: s.ubicacion_id, ACTUALIZADO: s.updated_at ? fmtDate(s.updated_at) : "", POR: s.updated_by || "" }; });
    const ub = sortLocs(C.ubicaciones).map((u) => ({ UBICACION: u.id, BODEGA: u.bodega, RACK: u.rack, POSICION: u.posicion, ALTURA: u.altura, PRODUCTOS: stockAt(u.id).length }));
    const mv = C.movimientos.map((m) => ({ FECHA: fmtDate(m.fecha), TIPO: m.tipo, CODIGO: m.codigo, COLOR: m.color, TALLA: m.talla, DESDE: m.desde, HACIA: m.hacia, CAJAS: m.cajas ?? "", UNIDADES: m.unidades ?? "", USUARIO: m.usuario, NOTA: m.nota }));
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(pos.length ? pos : [{ CODIGO: "" }]), "Posiciones");
    XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(ub.length ? ub : [{ UBICACION: "" }]), "Ubicaciones");
    XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(mv.length ? mv : [{ FECHA: "" }]), "Movimientos");
    XLSX.writeFile(book, `posiciones-bodega-${new Date().toISOString().slice(0, 10)}.xlsx`);
  });

  // ---------------- login y arranque ----------------
  $("login-form").addEventListener("submit", async (e) => {
    e.preventDefault(); msg("l-msg", "");
    try { await store.signIn(val("l-email").trim(), val("l-pass")); } catch (err) { msg("l-msg", errText(err), "err"); }
  });
  function gate() {
    const login = store.needsLogin();
    $("v-login").hidden = !login; $("tabs").hidden = login; document.querySelector("main").hidden = login;
    $("user-btn").hidden = login;
    if (login) { renderHeader(); $("mode-badge").textContent = "En línea"; $("mode-badge").className = "badge online"; }
  }
  store.onChange(() => { gate(); refresh(); });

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
