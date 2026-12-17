// Mode réel : la même interface que api-demo.js, branchée sur Supabase (base, comptes, stockage) et Stripe.
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.2/+esm";

async function q(p) { const { data, error } = await p; if (error) throw new Error(error.message); return data; }

export async function createApi(cfg) {
  const sb = createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, { auth: { persistSession: true, autoRefreshToken: true } });
  const uidNow = async () => (await sb.auth.getSession()).data.session?.user?.id || null;
  const PROF = "profiles(first_name,last_name,email)";

  return {
    demo: false,
    async profile() { const id = await uidNow(); return id ? q(sb.from("profiles").select("*").eq("id", id).maybeSingle()) : null; },
    async settings() { return q(sb.from("settings").select("*").eq("id", 1).single()); },
    async packs() { return (await q(sb.from("packs").select("*").order("sort"))).map((p) => ({ ...p, intro: p.one_per_client })); },
    async signIn(email, meta) {
      const { error } = await sb.auth.signInWithOtp({ email, options: { shouldCreateUser: true, data: meta } });
      if (error) throw new Error(error.message.includes("rate") ? "Trop de demandes, réessaie dans une minute" : error.message);
    },
    async verify(email, token) {
      const { error } = await sb.auth.verifyOtp({ email, token, type: "email" });
      if (error) throw new Error("Code incorrect ou expiré");
    },
    async demoLogin() {},
    async signOut() { await sb.auth.signOut(); },
    async schedule(from, to) { return q(sb.rpc("get_schedule", { p_from: from.toISOString(), p_to: to.toISOString() })); },
    async book(id) { return q(sb.rpc("book_with_credit", { p_class: id })); },
    async cancel(id) { return q(sb.rpc("cancel_booking", { p_booking: id })); },
    async checkout(kind, ref, back) {
      const body = kind === "shop" ? { kind, items: ref.items, delivery: ref.delivery, return_to: back } : { kind, ref, return_to: back };
      const { data, error } = await sb.functions.invoke("create-checkout", { body });
      if (error) { let m = error.message; try { m = (await error.context.json()).error || m; } catch {} throw new Error(m); }
      return data; // { url }
    },
    async demoComplete() { throw new Error("Indisponible"); },
    async myBookings() { const id = await uidNow(); return q(sb.from("bookings").select("id,status,checked_in,class_id,classes(starts_at,type,coach,duration_min)").eq("user_id", id).in("status", ["booked", "waitlist"])); },
    async myPayments() { const id = await uidNow(); return q(sb.from("payments").select("*").eq("user_id", id).eq("status", "paid").order("paid_at", { ascending: false }).limit(10)); },
    async updateProfile(f) { const id = await uidNow(); await q(sb.from("profiles").update(f).eq("id", id)); },
    // ----- back office -----
    async classGet(id) { return q(sb.from("classes").select("*").eq("id", id).single()); },
    async classSave(row) { const { id, ...r } = row; if (id) await q(sb.from("classes").update(r).eq("id", id)); else await q(sb.from("classes").insert(r)); },
    async classDelete(id) { return q(sb.rpc("admin_delete_class", { p_class: id })); },
    async roster(id) { return q(sb.from("bookings").select(`id,status,paid_with,checked_in,user_id,created_at,${PROF}`).eq("class_id", id).in("status", ["booked", "waitlist", "pending"]).order("created_at")); },
    async clients() { return q(sb.from("profiles").select("*").order("created_at", { ascending: false })); },
    async clientStats() {
      const [payments, bk] = await Promise.all([q(sb.from("payments").select("user_id,amount_cents").eq("status", "paid")), q(sb.from("bookings").select("user_id,classes(starts_at)").eq("status", "booked"))]);
      return { payments, bookings: bk.map((b) => ({ user_id: b.user_id, starts_at: b.classes?.starts_at })) };
    },
    async addBooking(c, u) { return q(sb.rpc("admin_add_booking", { p_class: c, p_user: u })); },
    async setCheckin(id, v) { return q(sb.rpc("admin_set_checkin", { p_booking: id, p_value: v })); },
    async setCredits(u, n, cents) { return q(sb.rpc("admin_set_credits", { p_user: u, p_credits: n, p_studio_cents: cents })); },
    async duplicateWeek(from, to) { return q(sb.rpc("admin_duplicate_week", { p_from: from.toISOString(), p_to: to.toISOString() })); },
    async payments(from) { return q(sb.from("payments").select(`*,${PROF}`).eq("status", "paid").gte("paid_at", from.toISOString()).order("paid_at", { ascending: false })); },
    async saveSettings(patch) { await q(sb.from("settings").update(patch).eq("id", 1)); },
    async savePack({ id, ...p }) { await q(sb.from("packs").update(p).eq("id", id)); },
    // ----- boutique -----
    async shop() { return q(sb.rpc("get_shop")); },
    async myOrders() { const id = await uidNow(); return q(sb.from("orders").select("*,order_items(*)").eq("user_id", id).neq("status", "pending").neq("status", "cancelled").order("created_at", { ascending: false }).limit(20)); },
    async shopAdmin() {
      const [ps, vs, cs] = await Promise.all([q(sb.from("products").select("*").order("sort")), q(sb.from("product_variants").select("*").order("sort")), q(sb.from("product_costs").select("*"))]);
      const cost = Object.fromEntries(cs.map((c) => [c.product_id, c.cost_cents]));
      return ps.map((p) => ({ ...p, cost_cents: cost[p.id] || 0, variants: vs.filter((v) => v.product_id === p.id) }));
    },
    async productSave({ id, variants, cost_cents, ...p }) {
      if (id) await q(sb.from("products").update(p).eq("id", id)); else id = (await q(sb.from("products").insert(p).select("id").single())).id;
      await q(sb.from("product_costs").upsert({ product_id: id, cost_cents }));
      const keep = variants.filter((v) => v.id).map((v) => v.id), old = await q(sb.from("product_variants").select("id").eq("product_id", id));
      const gone = old.map((v) => v.id).filter((x) => !keep.includes(x));
      if (gone.length) await q(sb.from("product_variants").delete().in("id", gone));
      for (const [i, v] of variants.entries()) { const row = { product_id: id, label: v.label, stock: v.stock, sort: i + 1 }; if (v.id) await q(sb.from("product_variants").update(row).eq("id", v.id)); else await q(sb.from("product_variants").insert(row)); }
    },
    async productDelete(id) { await q(sb.from("products").delete().eq("id", id)); },
    async orders(from) { return q(sb.from("orders").select(`*,order_items(*),${PROF}`).gte("created_at", from.toISOString()).order("created_at", { ascending: false })); },
    async orderStatus(id, status) { await q(sb.from("orders").update({ status }).eq("id", id)); },
    async uploadPhoto(file, folder = "about") {
      const path = folder + "/" + (folder === "about" ? "portrait-" : "produit-") + Date.now() + "." + (file.type.split("/")[1] || "jpg");
      await q(sb.storage.from("public").upload(path, file, { upsert: true, contentType: file.type }));
      return sb.storage.from("public").getPublicUrl(path).data.publicUrl;
    },
    // ----- finances -----
    store: {
      async list(t) { return q(sb.from(t).select("*")); },
      async put(t, row) { await q(sb.from(t).upsert(row)); },
      async del(t, id) { await q(sb.from(t).delete().eq("id", id)); },
      async getKV(k) { const r = await q(sb.from("kv").select("value").eq("key", k).maybeSingle()); return r?.value ?? null; },
      async setKV(k, v) { if (v == null) await q(sb.from("kv").delete().eq("key", k)); else await q(sb.from("kv").upsert({ key: k, value: v })); },
    },
    async financeData() {
      const now = new Date().toISOString();
      const all = async (build) => { const out = []; for (let i = 0; ; i += 1000) { const page = await q(build().range(i, i + 999)); out.push(...page); if (page.length < 1000) return out; } };
      const [pays, bks, cls, profs, packs, ords] = await Promise.all([
        all(() => sb.from("payments").select("amount_cents,paid_at,kind,pack_id,user_id,order_id").eq("status", "paid").lte("paid_at", now).order("paid_at")),
        all(() => sb.from("bookings").select("user_id,class_id,status,paid_with,checked_in,classes(starts_at)").order("created_at")),
        all(() => sb.from("classes").select("id,starts_at,capacity,type,coach,price_cents").order("starts_at")),
        all(() => sb.from("profiles").select("id,first_name,last_name,email,created_at,credits,is_admin").order("created_at")),
        q(sb.from("packs").select("*")),
        all(() => sb.from("orders").select("id,paid_at,shipping_cents,order_items(qty,cost_cents)").not("paid_at", "is", null).order("paid_at")),
      ]);
      const pk = Object.fromEntries(packs.map((p) => [p.id, p]));
      const cnt = {}, wt = {};
      for (const b of bks) { if (b.status === "booked") cnt[b.class_id] = (cnt[b.class_id] || 0) + 1; if (b.status === "waitlist") wt[b.class_id] = (wt[b.class_id] || 0) + 1; }
      return {
        payments: pays.map((p) => ({ amount: p.amount_cents / 100, at: new Date(p.paid_at), kind: p.kind, packId: p.pack_id, credits: pk[p.pack_id]?.credits || 0, clientId: p.user_id })),
        bookings: bks.map((b) => ({ clientId: b.user_id, classId: b.class_id, start: new Date(b.classes?.starts_at), status: b.status, paidWith: b.paid_with, checkin: b.checked_in })),
        classes: cls.map((c) => ({ id: c.id, start: new Date(c.starts_at), cap: c.capacity, taken: cnt[c.id] || 0, waiting: wt[c.id] || 0, type: c.type, coach: c.coach, price: c.price_cents / 100 })),
        clients: profs.filter((p) => !p.is_admin).map((p) => ({ id: p.id, name: ((p.first_name || "") + " " + (p.last_name || "")).trim() || p.email, created: new Date(p.created_at), credits: p.credits })),
        packs: packs.map((p) => ({ id: p.id, name: p.name, credits: p.credits, price: p.price_cents / 100, intro: p.one_per_client })),
        shop: ords.map((o) => ({ at: new Date(o.paid_at), cogs: o.order_items.reduce((s, i) => s + i.qty * i.cost_cents, 0) / 100, shipping: o.shipping_cents / 100 })),
      };
    },
  };
}
