// Capa de datos del WMS. Misma interfaz para dos modos:
//  - "local":  localStorage (+ IndexedDB para fotos) de este navegador.
//  - "online": Supabase (PostgreSQL + Storage) compartido por todo el equipo.
// Todo se mantiene en memoria (store.cache) y la UI se redibuja con onChange().
// En modo en línea las reglas de seguridad las impone el servidor (ver supabase/schema.sql);
// lo que la app oculta según el rol es solo comodidad, no la protección.
(function () {
  "use strict";
  const KEY = "wms-posiciones-v1";
  const USER_KEY = "wms-posiciones-usuario";
  const MAX_MOVS = 5000;
  const BUCKET = "fotos";

  const cfg = window.WMS_CONFIG || {};
  const cache = { ubicaciones: [], racks: [], stock: [], movimientos: [] };
  const listeners = new Set();
  const emit = () => listeners.forEach((f) => { try { f(); } catch (e) { console.error(e); } });

  const uuid = () => (crypto.randomUUID ? crypto.randomUUID()
    : "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
        const r = crypto.getRandomValues(new Uint8Array(1))[0] & 15; return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
      }));

  // ---- cambios sobre la caché en memoria (iguales en ambos modos) ----
  const upsertBy = (key, list) => {
    const m = new Map(cache[key].map((u) => [u.id, u]));
    for (const u of list) m.set(u.id, { ...m.get(u.id), ...u });
    cache[key] = [...m.values()];
  };
  const apply = {
    upsertUbic: (list) => upsertBy("ubicaciones", list),
    upsertRacks: (list) => upsertBy("racks", list),
    delUbic(ids) { const s = new Set(ids); cache.ubicaciones = cache.ubicaciones.filter((u) => !s.has(u.id)); },
    insStock(rows) { cache.stock = cache.stock.concat(rows); },
    updStock(id, patch) { cache.stock = cache.stock.map((s) => (s.id === id ? { ...s, ...patch } : s)); },
    delStock(ids) { const s = new Set(ids); cache.stock = cache.stock.filter((r) => !s.has(r.id)); },
    insMov(movs) { cache.movimientos = movs.concat(cache.movimientos).slice(0, MAX_MOVS); },
  };

  // ======================= MODO LOCAL =======================
  function localBackend() {
    const load = () => {
      try {
        const d = JSON.parse(localStorage.getItem(KEY) || "null");
        if (d) for (const k of Object.keys(cache)) cache[k] = Array.isArray(d[k]) ? d[k] : [];
      } catch (e) { console.warn("No se pudo leer el almacenamiento local", e); }
    };
    const save = () => {
      try { localStorage.setItem(KEY, JSON.stringify(cache)); }
      catch (e) { throw new Error("No se pudo guardar en este navegador (¿almacenamiento lleno o bloqueado?)."); }
    };
    let userName = "";
    try { userName = localStorage.getItem(USER_KEY) || ""; } catch (_) {}

    // Fotos en IndexedDB (localStorage es muy chico para imágenes).
    let dbp = null;
    const idb = () => dbp || (dbp = new Promise((res, rej) => {
      const r = indexedDB.open("wms-fotos", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("fotos");
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    }));
    const tx = async (mode, fn) => { const db = await idb(); return new Promise((res, rej) => { const t = db.transaction("fotos", mode); const req = fn(t.objectStore("fotos")); t.oncomplete = () => res(req && req.result); t.onerror = () => rej(t.error); }); };

    return {
      mode: "local",
      async init() {
        load();
        window.addEventListener("storage", (e) => { if (e.key === KEY) { load(); emit(); } });
      },
      needsLogin: () => false,
      user: () => userName,
      role: () => "admin",
      setUserName(n) { userName = n; try { localStorage.setItem(USER_KEY, n); } catch (_) {} emit(); },
      async signIn() {}, async signOut() {},
      async upsertUbicaciones(list) { apply.upsertUbic(list); save(); emit(); },
      async deleteUbicaciones(ids) { apply.delUbic(ids); save(); emit(); },
      async upsertRacks(list) { apply.upsertRacks(list); save(); emit(); },
      async insertStock(rows) { apply.insStock(rows); save(); emit(); },
      async updateStock(id, patch) { apply.updStock(id, patch); save(); emit(); },
      async deleteStock(ids) { apply.delStock(ids); save(); emit(); },
      async insertMovs(movs) { apply.insMov(movs.map((m, i) => ({ id: Date.now() + "-" + i, ...m }))); save(); emit(); },
      async putFoto(blob) { const key = uuid(); await tx("readwrite", (s) => s.put(blob, key)); return "idb:" + key; },
      async fotoUrl(ref) {
        if (!ref || !ref.startsWith("idb:")) return "";
        const blob = await tx("readonly", (s) => s.get(ref.slice(4)));
        return blob ? URL.createObjectURL(blob) : "";
      },
      async deleteFoto(ref) { if (ref && ref.startsWith("idb:")) await tx("readwrite", (s) => s.delete(ref.slice(4))); },
      async listPerfiles() { return []; }, async setRol() {},
      async listAuditoria() { return []; },
    };
  }

  // ======================= MODO EN LÍNEA (Supabase) =======================
  function onlineBackend() {
    const sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, {
      auth: { persistSession: true, autoRefreshToken: true },
    });
    let session = null, rol = "pendiente";
    let reloadTimer = null;

    const check = ({ error }) => {
      if (!error) return;
      const m = error.message || "";
      if (/row-level security|permission denied/i.test(m)) throw new Error("Tu rol no permite esta acción.");
      if (/violates check constraint/i.test(m)) throw new Error("El servidor rechazó los datos: revisa largos y cantidades.");
      throw new Error(m || "Error de base de datos");
    };

    async function fetchAll(table) {
      const out = []; const page = 1000;
      for (let from = 0; ; from += page) {
        const { data, error } = await sb.from(table).select("*").range(from, from + page - 1);
        if (error) throw new Error(error.message);
        out.push(...data);
        if (data.length < page) break;
      }
      return out;
    }
    async function loadRol() {
      const { data } = await sb.from("perfiles").select("rol").eq("user_id", session.user.id).maybeSingle();
      rol = (data && data.rol) || "pendiente";
    }
    async function reload() {
      await loadRol();
      const [u, r, s, m] = await Promise.all([
        fetchAll("ubicaciones"), fetchAll("racks"), fetchAll("stock"),
        sb.from("movimientos").select("*").order("fecha", { ascending: false }).limit(MAX_MOVS).then((x) => { check(x); return x.data; }),
      ]);
      cache.ubicaciones = u; cache.racks = r; cache.stock = s; cache.movimientos = m;
      emit();
    }
    const scheduleReload = () => { clearTimeout(reloadTimer); reloadTimer = setTimeout(() => reload().catch(console.error), 700); };
    async function chunks(rows, fn) { for (let i = 0; i < rows.length; i += 500) await fn(rows.slice(i, i + 500)); }

    let channel = null;
    async function afterLogin() {
      await reload();
      if (!channel) {
        channel = sb.channel("wms-cambios");
        for (const t of ["ubicaciones", "racks", "stock", "movimientos", "perfiles"]) channel.on("postgres_changes", { event: "*", schema: "public", table: t }, scheduleReload);
        channel.subscribe();
      }
    }
    const clear = () => { for (const k of Object.keys(cache)) cache[k] = []; rol = "pendiente"; };

    return {
      mode: "online",
      async init() {
        const { data } = await sb.auth.getSession();
        session = data.session;
        sb.auth.onAuthStateChange((ev, s) => {
          session = s;
          if (ev === "SIGNED_OUT") { clear(); if (channel) { sb.removeChannel(channel); channel = null; } }
          emit();
        });
        if (session) await afterLogin();
      },
      needsLogin: () => !session,
      user: () => (session && session.user && session.user.email) || "",
      role: () => rol,
      setUserName() {},
      async signIn(email, password) {
        const { data, error } = await sb.auth.signInWithPassword({ email, password });
        if (error) throw new Error(/invalid login/i.test(error.message) ? "Correo o contraseña incorrectos." : error.message);
        session = data.session; await afterLogin();
      },
      async signOut() { await sb.auth.signOut(); session = null; clear(); emit(); },
      async upsertUbicaciones(list) { await chunks(list, async (c) => check(await sb.from("ubicaciones").upsert(c))); apply.upsertUbic(list); emit(); },
      async deleteUbicaciones(ids) { await chunks(ids, async (c) => check(await sb.from("ubicaciones").delete().in("id", c))); apply.delUbic(ids); emit(); },
      async upsertRacks(list) { check(await sb.from("racks").upsert(list)); apply.upsertRacks(list); emit(); },
      async insertStock(rows) { await chunks(rows, async (c) => check(await sb.from("stock").insert(c))); apply.insStock(rows); emit(); },
      async updateStock(id, patch) { check(await sb.from("stock").update(patch).eq("id", id)); apply.updStock(id, patch); emit(); },
      async deleteStock(ids) { await chunks(ids, async (c) => check(await sb.from("stock").delete().in("id", c))); apply.delStock(ids); emit(); },
      async insertMovs(movs) {
        await chunks(movs, async (c) => check(await sb.from("movimientos").insert(c)));
        apply.insMov(movs.map((m, i) => ({ id: "tmp-" + Date.now() + "-" + i, ...m })));
        emit();
      },
      async putFoto(blob) {
        const path = uuid() + ".jpg";
        const { error } = await sb.storage.from(BUCKET).upload(path, blob, { contentType: blob.type || "image/jpeg", upsert: false });
        if (error) throw new Error(/row-level|unauthorized/i.test(error.message) ? "Tu rol no permite subir fotos." : error.message);
        return "sb:" + path;
      },
      async fotoUrl(ref) {
        if (!ref || !ref.startsWith("sb:")) return "";
        const { data, error } = await sb.storage.from(BUCKET).createSignedUrl(ref.slice(3), 600);
        return error ? "" : data.signedUrl;
      },
      async deleteFoto(ref) { if (ref && ref.startsWith("sb:")) await sb.storage.from(BUCKET).remove([ref.slice(3)]); },
      async listPerfiles() { const r = await sb.from("perfiles").select("*").order("email"); check(r); return r.data; },
      async setRol(userId, nuevo) { check(await sb.from("perfiles").update({ rol: nuevo }).eq("user_id", userId)); },
      async listAuditoria() { const r = await sb.from("auditoria").select("*").order("fecha", { ascending: false }).limit(300); check(r); return r.data; },
    };
  }

  const online = !!(cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY);
  if (online && !window.supabase) console.error("Falta la librería de Supabase; se usa el modo local.");
  const backend = online && window.supabase ? onlineBackend() : localBackend();

  window.WMSStore = Object.assign(backend, {
    cache,
    uuid,
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  });
})();
