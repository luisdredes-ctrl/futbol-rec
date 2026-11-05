// Capa de datos del WMS. Misma interfaz para dos modos:
//  - "local":  localStorage de este navegador.
//  - "online": Supabase (PostgreSQL) compartido por todo el equipo.
// Todo se mantiene en memoria (store.cache) y la UI se redibuja con onChange().
(function () {
  const KEY = "wms-posiciones-v1";
  const USER_KEY = "wms-posiciones-usuario";
  const MAX_MOVS = 5000;

  const cfg = window.WMS_CONFIG || {};
  const cache = { ubicaciones: [], stock: [], movimientos: [] };
  const listeners = new Set();
  const emit = () => listeners.forEach((f) => { try { f(); } catch (e) { console.error(e); } });

  const uuid = () => (crypto.randomUUID ? crypto.randomUUID()
    : "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0; return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
      }));

  // ---- cambios sobre la caché en memoria (iguales en ambos modos) ----
  const apply = {
    upsertUbic(list) {
      const m = new Map(cache.ubicaciones.map((u) => [u.id, u]));
      for (const u of list) m.set(u.id, { ...m.get(u.id), ...u });
      cache.ubicaciones = [...m.values()];
    },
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
        if (d) { cache.ubicaciones = d.ubicaciones || []; cache.stock = d.stock || []; cache.movimientos = d.movimientos || []; }
      } catch (e) { console.warn("No se pudo leer el almacenamiento local", e); }
    };
    const save = () => {
      try { localStorage.setItem(KEY, JSON.stringify(cache)); }
      catch (e) { throw new Error("No se pudo guardar en este navegador (¿almacenamiento lleno o bloqueado?)."); }
    };
    let userName = "";
    try { userName = localStorage.getItem(USER_KEY) || ""; } catch (_) {}
    return {
      mode: "local",
      async init() {
        load();
        window.addEventListener("storage", (e) => { if (e.key === KEY) { load(); emit(); } });
      },
      needsLogin: () => false,
      user: () => userName,
      setUserName(n) { userName = n; try { localStorage.setItem(USER_KEY, n); } catch (_) {} emit(); },
      async signIn() {}, async signOut() {},
      async upsertUbicaciones(list) { apply.upsertUbic(list); save(); emit(); },
      async deleteUbicaciones(ids) { apply.delUbic(ids); save(); emit(); },
      async insertStock(rows) { apply.insStock(rows); save(); emit(); },
      async updateStock(id, patch) { apply.updStock(id, patch); save(); emit(); },
      async deleteStock(ids) { apply.delStock(ids); save(); emit(); },
      async insertMovs(movs) { apply.insMov(movs.map((m, i) => ({ id: Date.now() + "-" + i, ...m }))); save(); emit(); },
    };
  }

  // ======================= MODO EN LÍNEA (Supabase) =======================
  function onlineBackend() {
    const sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY);
    let session = null;
    let reloadTimer = null;

    const check = ({ error }) => { if (error) throw new Error(error.message || "Error de base de datos"); };

    async function fetchAll(table, order) {
      const out = []; const page = 1000;
      for (let from = 0; ; from += page) {
        let q = sb.from(table).select("*").range(from, from + page - 1);
        if (order) q = q.order(order.col, { ascending: order.asc });
        const { data, error } = await q;
        if (error) throw new Error(error.message);
        out.push(...data);
        if (data.length < page) break;
      }
      return out;
    }
    async function reload() {
      const [u, s, m] = await Promise.all([
        fetchAll("ubicaciones"),
        fetchAll("stock"),
        sb.from("movimientos").select("*").order("fecha", { ascending: false }).limit(MAX_MOVS).then((r) => { check(r); return r.data; }),
      ]);
      cache.ubicaciones = u; cache.stock = s; cache.movimientos = m;
      emit();
    }
    const scheduleReload = () => { clearTimeout(reloadTimer); reloadTimer = setTimeout(() => reload().catch(console.error), 700); };
    async function chunks(rows, fn) { for (let i = 0; i < rows.length; i += 500) await fn(rows.slice(i, i + 500)); }

    let subscribed = false;
    async function afterLogin() {
      await reload();
      if (!subscribed) {
        subscribed = true;
        sb.channel("wms-cambios")
          .on("postgres_changes", { event: "*", schema: "public", table: "ubicaciones" }, scheduleReload)
          .on("postgres_changes", { event: "*", schema: "public", table: "stock" }, scheduleReload)
          .on("postgres_changes", { event: "*", schema: "public", table: "movimientos" }, scheduleReload)
          .subscribe();
      }
    }

    return {
      mode: "online",
      async init() {
        const { data } = await sb.auth.getSession();
        session = data.session;
        sb.auth.onAuthStateChange((_ev, s) => { session = s; emit(); });
        if (session) await afterLogin();
      },
      needsLogin: () => !session,
      user: () => (session && session.user && session.user.email) || "",
      setUserName() {},
      async signIn(email, password) {
        const { data, error } = await sb.auth.signInWithPassword({ email, password });
        if (error) throw new Error(error.message === "Invalid login credentials" ? "Correo o contraseña incorrectos." : error.message);
        session = data.session; await afterLogin();
      },
      async signOut() { await sb.auth.signOut(); session = null; cache.ubicaciones = []; cache.stock = []; cache.movimientos = []; emit(); },
      async upsertUbicaciones(list) { await chunks(list, async (c) => check(await sb.from("ubicaciones").upsert(c))); apply.upsertUbic(list); emit(); },
      async deleteUbicaciones(ids) { await chunks(ids, async (c) => check(await sb.from("ubicaciones").delete().in("id", c))); apply.delUbic(ids); emit(); },
      async insertStock(rows) { await chunks(rows, async (c) => check(await sb.from("stock").insert(c))); apply.insStock(rows); emit(); },
      async updateStock(id, patch) { check(await sb.from("stock").update(patch).eq("id", id)); apply.updStock(id, patch); emit(); },
      async deleteStock(ids) { await chunks(ids, async (c) => check(await sb.from("stock").delete().in("id", c))); apply.delStock(ids); emit(); },
      async insertMovs(movs) {
        await chunks(movs, async (c) => check(await sb.from("movimientos").insert(c)));
        apply.insMov(movs.map((m, i) => ({ id: "tmp-" + Date.now() + "-" + i, ...m })));
        emit();
      },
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
