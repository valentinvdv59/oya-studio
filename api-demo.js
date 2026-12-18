// Mode démo : même interface que api-supabase.js, données d'exemple gardées dans le navigateur.
// Les règles (crédits, liste d'attente, annulation tardive) reprennent celles de la base Supabase.

const KEY = "oya-demo-v9";
const DAY = 864e5;
const uid = () => Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 6);
const pad = (n) => String(n).padStart(2, "0");
const ymd = (d) => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
const addD = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const monday = (d) => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); return addD(x, -((x.getDay() + 6) % 7)); };

/* ---------- Données d'exemple : 5 mois d'activité d'un studio de 10 machines ---------- */
function seed() {
  let r = 7; const rnd = () => ((r = (r * 16807) % 2147483647) / 2147483647);
  const now = new Date(), start = addD(monday(now), -21 * 7);
  const FIRST = ["Léa", "Chloé", "Manon", "Camille", "Inès", "Sarah", "Jade", "Louise", "Emma", "Clara", "Julie", "Lucie", "Nora", "Maya", "Anaïs", "Alice", "Lola", "Eva", "Agathe", "Margaux", "Lina", "Elsa", "Romane", "Laura", "Marion", "Hugo", "Thomas", "Lucas", "Nicolas", "Karim", "Mathilde", "Pauline", "Céline", "Audrey", "Océane", "Mélissa", "Yasmine", "Aurélie", "Justine", "Charlotte"];
  const LAST = ["Martin", "Bernard", "Petit", "Durand", "Leroy", "Moreau", "Simon", "Laurent", "Michel", "Garcia", "Roux", "Fournier", "Girard", "Bonnet", "Lambert", "Fontaine", "Rousseau", "Vincent", "Muller", "Faure", "André", "Mercier", "Blanc", "Guérin", "Boyer", "Chevalier", "Robin", "Masson", "Henry", "Marchand"];
  const norm = (s) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const profiles = [{ id: "admin", email: "studio@oya.fr", first_name: "Gérante", last_name: "(démo)", phone: "", credits: 0, is_admin: true, created_at: start.toISOString() }];
  const traits = {};
  const packs = [
    { id: "decouverte", name: "Séance découverte", credits: 1, price_cents: 2500, note: "Une fois par personne", one_per_client: true, active: true, sort: 1, intro: true },
    { id: "pack5", name: "5 séances", credits: 5, price_cents: 15000, note: "Valable 2 mois", one_per_client: false, active: true, sort: 2 },
    { id: "pack10", name: "10 séances", credits: 10, price_cents: 28000, note: "Valable 4 mois", one_per_client: false, active: true, sort: 3 },
    { id: "pack20", name: "20 séances", credits: 20, price_cents: 52000, note: "Valable 6 mois", one_per_client: false, active: true, sort: 4 },
  ];
  const TPL = [ // [jour 0=lundi, heure, cours, attractivité]
    // Zoé donne tous les cours seule : 20 séances par semaine, pas de dimanche, des cours variés
    [0, "07:00", "Full Body", 0.55], [0, "12:15", "Express", 0.5], [0, "18:30", "Jambes & Fessiers", 0.95],
    [1, "07:00", "Haut du corps", 0.5], [1, "12:15", "Express", 0.5], [1, "18:30", "Full Body", 0.97], [1, "19:30", "Core & Abs", 0.72],
    [2, "07:00", "Jambes & Fessiers", 0.55], [2, "12:15", "Core & Abs", 0.45], [2, "18:30", "Full Body", 0.97],
    [3, "07:00", "Full Body", 0.55], [3, "12:15", "Express", 0.5], [3, "18:30", "Haut du corps", 0.85], [3, "19:30", "Jambes & Fessiers", 0.75],
    [4, "07:00", "Core & Abs", 0.45], [4, "12:15", "Express", 0.35], [4, "18:30", "Full Body", 0.9],
    [5, "09:00", "Débutant", 0.8], [5, "10:00", "Jambes & Fessiers", 0.95], [5, "11:00", "Haut du corps", 0.6],
  ];
  const COACH = ["Zoé"];
  const classes = [], bookings = [], payments = [];
  let k = 0;
  for (let w = 0; w < 25; w++) for (const [d, t, type, pop] of TPL) {
    const [h, m] = t.split(":").map(Number), dt = addD(start, w * 7 + d); dt.setHours(h, m, 0, 0);
    classes.push({ id: uid(), starts_at: dt.toISOString(), duration_min: type === "Express" ? 30 : 45, type, coach: COACH[(d + (h > 12 ? 1 : 0) + (k++ % 2)) % COACH.length], capacity: 10, price_cents: type === "Express" ? 2500 : 3200, pop });
  }
  classes.sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  const newClient = (when, i) => {
    const f = i === 0 ? "Léa" : FIRST[Math.floor(rnd() * FIRST.length)], l = i === 0 ? "Martin" : LAST[Math.floor(rnd() * LAST.length)];
    const p = { id: uid(), email: norm(f) + "." + norm(l) + (i ? i : "") + "@exemple.fr", first_name: f, last_name: l, phone: "06 " + pad(10 + (i % 89)) + " " + pad(Math.floor(rnd() * 99)) + " " + pad(Math.floor(rnd() * 99)) + " " + pad(Math.floor(rnd() * 99)), credits: 0, is_admin: false, created_at: when.toISOString() };
    if (i === 0) p.email = "lea.martin@exemple.fr";
    traits[p.id] = { rate: i === 0 ? 2.2 : [0.4, 0.6, 0.8, 1, 1.2, 1.5, 2, 2.5][Math.floor(rnd() * 8)], until: i === 0 ? Infinity : when.getTime() + (rnd() < 0.3 ? 14 : rnd() < 0.5 ? 60 : 400) * DAY, single: rnd() < 0.25 };
    profiles.push(p); return p;
  };
  // clients qui arrivent au fil des semaines (le bouche-à-oreille accélère)
  let ci = 0;
  for (let w = 0; w < 25; w++) { const n = Math.round(3 + w * 0.25 + rnd() * 3); for (let j = 0; j < n; j++) newClient(addD(start, w * 7 + Math.floor(rnd() * 7)), ci++); }
  const pay = (p, kind, label, cents, at, extra = {}) => payments.push({ id: uid(), user_id: p.id, kind, label, amount_cents: cents, status: "paid", paid_at: new Date(at).toISOString(), created_at: new Date(at).toISOString(), ...extra });
  const usedIntro = new Set();
  for (const c of classes) {
    const t = new Date(c.starts_at), isPast = t < now, ahead = (t - now) / DAY;
    // un client actif reste tant que sa période de fréquentation dure, ou qu'il lui reste des crédits à utiliser
    const pool = profiles.filter((p) => !p.is_admin && new Date(p.created_at) <= t && (traits[p.id].until > t.getTime() || p.credits > 0));
    const factor = (isPast ? 1 : Math.max(0.2, 1 - ahead / 12)) * Math.min(1.1, 0.7 + (t - start) / (150 * DAY) * 0.4);
    const picked = pool.filter((p) => rnd() < (traits[p.id].rate * c.pop * factor) / 15.5).sort(() => rnd() - 0.5);
    picked.forEach((p, i) => {
      const at = t.getTime() - (1 + rnd() * 4) * DAY;
      if (i >= c.capacity) { bookings.push({ id: uid(), class_id: c.id, user_id: p.id, status: "waitlist", paid_with: "credit", checked_in: false, created_at: new Date(at).toISOString() }); return; }
      let paid = "credit";
      if (p.credits < 1) {
        if (!usedIntro.has(p.id)) { usedIntro.add(p.id); pay(p, "pack", "Séance découverte", 2500, at, { pack_id: "decouverte" }); p.credits += 1; }
        else if (traits[p.id].single) { paid = "card"; pay(p, "single", "Séance " + c.type, c.price_cents, at, { class_id: c.id }); }
        else { const pk = traits[p.id].rate >= 2 && rnd() < 0.5 ? packs[3] : traits[p.id].rate >= 1 ? packs[2] : packs[1]; pay(p, "pack", pk.name, pk.price_cents, at, { pack_id: pk.id }); p.credits += pk.credits; }
      }
      if (paid === "credit") p.credits--;
      bookings.push({ id: uid(), class_id: c.id, user_id: p.id, status: "booked", paid_with: paid, checked_in: isPast && rnd() < 0.94, created_at: new Date(at).toISOString() });
    });
    delete c.pop;
  }
  // quelques ventes au studio
  for (let i = 0; i < 8; i++) { const p = profiles[1 + Math.floor(rnd() * (profiles.length - 1))]; pay(p, "studio", "Encaissement studio", 3200, addD(start, Math.floor(rnd() * 140)).getTime()); }

  // Boutique : catalogue de départ (le même que la migration 0003) et commandes passées
  const PRODUCTS = [
    ["Chaussettes antidérapantes OYA", "Pour la séance", "Obligatoires sur la Megaformer", "Semelle en picots de silicone pour une accroche nette sur le chariot et la plateforme. Bord-côte qui ne glisse pas.", "80 % coton, 17 % polyamide, 3 % élasthanne\nPicots silicone sur toute la semelle\nLavage à 30 °C, pas de sèche-linge", 1600, "art:socks", 450, [["35-38", 30], ["39-42", 30]]],
    ["Gourde isotherme 500 ml", "Pour la séance", "Froid 24 h, chaud 12 h", "Double paroi en inox, bouchon étanche avec anse. Elle tient dans le porte-gourde de la machine.", "Inox 18/8, double paroi sous vide\n500 ml · 26 cm\nSans BPA · lavage à la main", 2800, "art:bottle", 1100, [["Sable", 12], ["Sauge", 12]]],
    ["Serviette de séance", "Pour la séance", "Microfibre absorbante, séchage rapide", "Taillée pour la Megaformer : assez longue pour couvrir le chariot, légère dans un sac.", "Microfibre 300 g/m²\n110 × 45 cm\nLavage à 40 °C", 1800, "art:towel", 600, [["Unique", 20]]],
    ["Bougie Santal & Figue", "Maison", "Cire de soja, mèche en coton", "Le parfum du studio, chez toi. Notes de bois de santal, de figue et une pointe de vétiver.", "Cire de soja végétale · 180 g\nEnviron 40 h de combustion", 3200, "art:candle", 1100, [["Unique", 15]]],
    ["Encens bois de santal", "Rituels", "Boîte de 20 bâtonnets", "Pour un moment calme après la séance : respiration, étirements ou lecture.", "20 bâtonnets · 30 min chacun\nBois de santal et résines naturelles", 1200, "art:incense", 400, [["Unique", 25]]],
    ["Thé vert sencha", "Rituels", "Boîte de 100 g", "Un thé vert japonais doux et végétal, à infuser 2 minutes à 70 °C.", "100 g · environ 40 tasses\nInfusion 2 min à 70 °C", 1400, "art:tea", 550, [["Unique", 20]]],
    ["Tote bag OYA", "Maison", "Coton épais", "Assez grand pour la serviette, la gourde et une tenue de rechange.", "Coton 340 g/m²\n38 × 42 cm, soufflet 10 cm\nPoche intérieure", 2200, "art:tote", 700, [["Unique", 15]]],
    ["Brassière Sculpt", "Vêtements", "Maintien moyen, dos croisé", "Tissu doux et couvrant, coutures plates pour bouger sans gêne sur la machine.", "78 % polyamide recyclé, 22 % élasthanne\nCoussinets amovibles\nLavage à 30 °C", 4900, "art:bra", 1800, [["XS", 4], ["S", 6], ["M", 6], ["L", 4]]],
    ["Legging Sculpt 7/8", "Vêtements", "Taille haute, gainant", "Longueur 7/8 pour laisser la cheville libre, taille haute qui ne roule pas pendant le gainage.", "78 % polyamide recyclé, 22 % élasthanne\nPoche à la taille\nLavage à 30 °C", 6900, "art:legging", 2500, [["XS", 4], ["S", 6], ["M", 6], ["L", 4]]],
  ];
  const products = PRODUCTS.map(([name, category, tagline, description, details, price_cents, image_url, cost_cents, vs], i) => ({ id: uid(), name, category, tagline, description, details, price_cents, image_url, cost_cents, active: true, sort: i + 1, variants: vs.map(([label, stock], j) => ({ id: uid(), label, stock, sort: j + 1 })) }));
  const orders = [], shopStart = addD(now, -70);
  const POP = [6, 3, 3, 2, 3, 2, 2, 1.5, 1.5]; // ce qui part le plus : chaussettes, gourde, serviette…
  const buyers = profiles.filter((p) => !p.is_admin && new Date(p.created_at) < addD(now, -3));
  let num = 1000;
  for (let d = shopStart; d < addD(now, -1); d = addD(d, 1)) {
    const n = rnd() < 0.55 ? 1 : rnd() < 0.3 ? 2 : 0;
    for (let j = 0; j < n; j++) {
      const who = buyers[Math.floor(rnd() * buyers.length)], lines = [], k = rnd() < 0.3 ? 2 : 1;
      for (let x = 0; x < k; x++) {
        let r0 = rnd() * POP.reduce((a, b) => a + b), pi = 0; while (r0 > POP[pi]) r0 -= POP[pi++];
        const p = products[pi], v = p.variants.filter((v) => v.stock > 1)[Math.floor(rnd() * p.variants.length)] || p.variants.find((v) => v.stock > 1);
        if (!v || lines.some((l) => l.variant_id === v.id)) continue;
        v.stock--; lines.push({ id: uid(), variant_id: v.id, product_id: p.id, product_name: p.name, variant_label: v.label, qty: 1, unit_cents: p.price_cents, cost_cents: p.cost_cents });
      }
      if (!lines.length) continue;
      const at = new Date(d); at.setHours(9 + Math.floor(rnd() * 11), Math.floor(rnd() * 60));
      const sub = lines.reduce((s, l) => s + l.qty * l.unit_cents, 0), ship = rnd() < 0.25 ? "ship" : "pickup", sc = ship === "ship" && sub < 6000 ? 690 : 0;
      const age = (now - at) / DAY, status = age > 6 ? "done" : age > 2 ? (ship === "ship" ? "shipped" : "ready") : "paid";
      const o = { id: uid(), number: ++num, user_id: who.id, status, delivery: ship, subtotal_cents: sub, shipping_cents: sc, total_cents: sub + sc, shipping_address: ship === "ship" ? { name: who.first_name + " " + who.last_name, address: { line1: (12 + Math.floor(rnd() * 80)) + " rue des Lilas", postal_code: "75011", city: "Paris", country: "FR" }, phone: who.phone } : null, hold_until: null, created_at: at.toISOString(), paid_at: at.toISOString(), order_items: lines };
      orders.push(o);
      pay(who, "shop", `Commande boutique n° ${o.number} (${lines.length} article${lines.length > 1 ? "s" : ""})`, o.total_cents, at.getTime(), { order_id: o.id });
    }
  }
  // Charges, comptes et opérations bancaires d'exemple
  const s0 = ymd(addD(start, -40)).slice(0, 8) + "01";
  const expenses = [ // charges réelles du studio
    ["Loyer du local", "Loyer du local", 900, "monthly"], ["Provision de charges", "Charges locatives", 100, "monthly"], ["Électricité et eau", "Énergie et eau", 100, "monthly"],
    ["Ménage et serviettes", "Ménage et linge", 100, "monthly"], ["Publicité Instagram", "Marketing et réseaux", 100, "monthly"], ["Logiciels, musique, téléphone", "Logiciels et abonnements", 95, "monthly"],
    ["Assurance RC pro et locaux", "Assurance RC pro et locaux", 1100, "yearly"], ["Expert-comptable", "Comptable et juridique", 80, "monthly"], ["Location des Megaformers", "Machines (crédit-bail ou location)", 0, "monthly"],
  ].map(([label, category, amount, recurrence]) => ({ id: uid(), label, category, amount, recurrence, date: s0, end_date: null, note: "" }));
  expenses.push({ id: uid(), label: "Aménagement du studio", category: "Travaux et aménagement", amount: 18000, recurrence: "once", date: s0, end_date: null, note: "" });
  const acc = { id: uid(), name: "Compte courant pro", bank: "Banque", opening_balance: 26000, opening_date: s0 }, acc2 = { id: uid(), name: "Épargne", bank: "Banque", opening_balance: 8000, opening_date: s0 };
  const tx = [];
  for (let w = 0; w < 22; w++) { const a = addD(start, w * 7), b = addD(a, 7); if (b > now) break; const ps = payments.filter((p) => p.kind !== "studio" && new Date(p.paid_at) >= a && new Date(p.paid_at) < b); const v = ps.reduce((s, p) => s + p.amount_cents * 0.985 - 25, 0) / 100; if (v) tx.push({ id: uid(), account_id: acc.id, date: ymd(addD(b, 2)), label: "VIR STRIPE PAYOUT", amount: Math.round(v * 100) / 100, category: "Virements Stripe" }); }
  for (let m = new Date(s0); m <= now; m = new Date(m.getFullYear(), m.getMonth() + 1, 1)) for (const e of expenses) {
    const first = new Date(e.date + "T12:00"), diff = (m.getFullYear() - first.getFullYear()) * 12 + m.getMonth() - first.getMonth();
    const due = e.recurrence === "monthly" || (e.recurrence === "yearly" && diff % 12 === 0) || (e.recurrence === "once" && diff === 0);
    const day = new Date(m.getFullYear(), m.getMonth(), 5); if (due && e.amount && day <= now) tx.push({ id: uid(), account_id: acc.id, date: ymd(day), label: (e.recurrence === "once" ? "VIR " : "PRLV ") + e.label.toUpperCase(), amount: -e.amount, category: e.category });
  }
  return { profiles, classes, bookings, payments, packs, settings: { id: 1, cancel_hours: 12, timezone: "Europe/Paris", machines: 10, about_name: "Zoé", about_role: "Fondatrice et coach Lagree", about_lead: "", about_story: "", about_photo: "", instagram: "", shop_ship: true, shop_shipping_cents: 690, shop_free_from_cents: 6000 }, products, orders, fin: { expenses, accounts: [acc, acc2], bank_tx: tx }, kv: {}, me: null, pendingLogin: null };
}

export async function createApi() {
  let D;
  try { D = JSON.parse(localStorage.getItem(KEY)); } catch {}
  if (!D || !D.profiles) D = seed();
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(D)); } catch {} };
  save();
  const me = () => D.profiles.find((p) => p.id === D.me) || null;
  const cls = (id) => D.classes.find((c) => c.id === id);
  const prof = (id) => D.profiles.find((p) => p.id === id);
  const taken = (cid) => D.bookings.filter((b) => b.class_id === cid && b.status === "booked").length;
  const need = () => { if (!me()) throw new Error("Connexion requise"); return me(); };
  const admin = () => { if (!me()?.is_admin) throw new Error("Accès refusé"); };
  const promote = (cid) => {
    const c = cls(cid); if (new Date(c.starts_at) <= new Date()) return;
    while (taken(cid) < c.capacity) {
      const w = D.bookings.filter((b) => b.class_id === cid && b.status === "waitlist" && prof(b.user_id).credits > 0).sort((a, b) => a.created_at.localeCompare(b.created_at))[0];
      if (!w) break; w.status = "booked"; w.paid_with = "credit"; prof(w.user_id).credits--;
    }
  };
  const active = (cid, uid) => D.bookings.find((b) => b.class_id === cid && b.user_id === uid && (b.status === "booked" || b.status === "waitlist"));
  const withProfile = (x) => ({ ...x, profiles: prof(x.user_id) });
  const nowIso = () => new Date().toISOString();
  D.products ??= []; D.orders ??= [];
  const held = (vid) => D.orders.filter((o) => o.status === "pending" && new Date(o.hold_until) > new Date()).reduce((s, o) => s + o.order_items.filter((i) => i.variant_id === vid).reduce((t, i) => t + i.qty, 0), 0);
  const variantOf = (vid) => { for (const p of D.products) { const v = p.variants.find((x) => x.id === vid); if (v) return { p, v }; } return null; };
  const pub = (p) => ({ id: p.id, name: p.name, category: p.category, tagline: p.tagline, description: p.description, details: p.details, price_cents: p.price_cents, image_url: p.image_url, sort: p.sort, variants: [...p.variants].sort((a, b) => a.sort - b.sort).map((v) => ({ id: v.id, label: v.label, available: Math.max(0, v.stock - held(v.id)) })) });

  return {
    demo: true,
    async profile() { return me() && { ...me() }; },
    async settings() { return { ...D.settings }; },
    async packs() { return [...D.packs].sort((a, b) => a.sort - b.sort); },
    async signIn(email, meta) { D.pendingLogin = { email, meta }; save(); return { hint: "Démo : aucun e-mail n'est envoyé, le code est 123456." }; },
    async verify(email, code) {
      if (code !== "123456") throw new Error("Code incorrect. En démo, c'est 123456.");
      let p = D.profiles.find((x) => x.email === email);
      if (!p) { const m = D.pendingLogin?.meta || {}; p = { id: uid(), email, first_name: m.first_name || email.split("@")[0], last_name: m.last_name || "", phone: m.phone || "", credits: 0, is_admin: false, created_at: nowIso() }; D.profiles.push(p); }
      D.me = p.id; D.pendingLogin = null; save();
    },
    async demoLogin(kind) { D.me = kind === "admin" ? "admin" : D.profiles.find((p) => p.email === "lea.martin@exemple.fr")?.id; save(); },
    async signOut() { D.me = null; save(); },
    async schedule(from, to) {
      return D.classes.filter((c) => new Date(c.starts_at) >= from && new Date(c.starts_at) < to).sort((a, b) => a.starts_at.localeCompare(b.starts_at)).map((c) => {
        const m = D.me && active(c.id, D.me);
        return { ...c, taken: taken(c.id), waiting: D.bookings.filter((b) => b.class_id === c.id && b.status === "waitlist").length, my_status: m?.status || null, my_booking: m?.id || null };
      });
    },
    async book(cid) {
      const p = need(), c = cls(cid);
      if (!c) throw new Error("Séance introuvable");
      if (new Date(c.starts_at) <= new Date()) throw new Error("Séance déjà commencée");
      if (active(cid, p.id)) throw new Error("Tu es déjà inscrit·e à cette séance");
      if (taken(cid) >= c.capacity) { D.bookings.push({ id: uid(), class_id: cid, user_id: p.id, status: "waitlist", paid_with: "credit", checked_in: false, created_at: nowIso() }); save(); return "waitlist"; }
      if (p.credits < 1) throw new Error("Plus de crédit : achète un pack ou paie la séance");
      p.credits--; D.bookings.push({ id: uid(), class_id: cid, user_id: p.id, status: "booked", paid_with: "credit", checked_in: false, created_at: nowIso() }); save(); return "booked";
    },
    async cancel(bid) {
      const p = need(), b = D.bookings.find((x) => x.id === bid);
      if (!b || (b.user_id !== p.id && !p.is_admin)) throw new Error("Réservation introuvable");
      if (b.status === "cancelled") return "already";
      const c = cls(b.class_id), early = new Date(c.starts_at) - new Date() >= D.settings.cancel_hours * 36e5;
      if (new Date(c.starts_at) <= new Date() && !p.is_admin) throw new Error("Séance passée");
      let refunded = false;
      if (b.status === "booked" && (p.is_admin || early)) { prof(b.user_id).credits++; refunded = true; }
      b.status = "cancelled"; promote(c.id); save(); return refunded ? "refunded" : "cancelled";
    },
    async checkout(kind, ref) {
      const p = need();
      if (kind === "shop") {
        const { items, delivery } = ref, st = D.settings;
        if (!items?.length) throw new Error("Panier vide");
        if (delivery === "ship" && !st.shop_ship) throw new Error("La livraison n'est pas proposée pour le moment");
        const lines = items.map(({ variant, qty }) => {
          const f = variantOf(variant); if (!f || !f.p.active) throw new Error("Article introuvable");
          if (!(qty >= 1 && qty <= 20)) throw new Error("Quantité invalide");
          if (f.v.stock - held(f.v.id) < qty) throw new Error(`Plus assez de stock pour ${f.p.name}${f.v.label !== "Unique" ? " (" + f.v.label + ")" : ""}`);
          return { id: uid(), variant_id: f.v.id, product_id: f.p.id, product_name: f.p.name, variant_label: f.v.label, qty, unit_cents: f.p.price_cents, cost_cents: f.p.cost_cents };
        });
        const sub = lines.reduce((s, l) => s + l.qty * l.unit_cents, 0), sc = delivery === "ship" && sub < st.shop_free_from_cents ? st.shop_shipping_cents : 0;
        const o = { id: uid(), number: Math.max(1000, ...D.orders.map((x) => x.number)) + 1, user_id: p.id, status: "pending", delivery, subtotal_cents: sub, shipping_cents: sc, total_cents: sub + sc, shipping_address: null, hold_until: new Date(Date.now() + 31 * 6e4).toISOString(), created_at: nowIso(), paid_at: null, order_items: lines };
        D.orders.push(o); save();
        const n = lines.reduce((s, l) => s + l.qty, 0);
        return { demo: true, label: `Commande boutique n° ${o.number} (${n} article${n > 1 ? "s" : ""})`, amount_cents: o.total_cents, ref: o.id };
      }
      if (kind === "pack") {
        const pk = D.packs.find((x) => x.id === ref && x.active); if (!pk) throw new Error("Offre introuvable");
        if (pk.one_per_client && D.payments.some((x) => x.user_id === p.id && x.pack_id === pk.id)) throw new Error("Offre déjà utilisée");
        return { demo: true, label: pk.name, amount_cents: pk.price_cents };
      }
      const c = cls(ref); if (!c || new Date(c.starts_at) <= new Date()) throw new Error("Séance indisponible");
      if (active(ref, p.id)) throw new Error("Tu es déjà inscrit·e à cette séance");
      if (taken(ref) >= c.capacity) throw new Error("Séance complète");
      return { demo: true, label: "Séance " + c.type, amount_cents: c.price_cents };
    },
    async demoComplete(kind, ref) {
      const p = need();
      if (kind === "shop") {
        const o = D.orders.find((x) => x.id === ref && x.user_id === p.id); if (!o) throw new Error("Commande introuvable");
        if (o.status !== "pending") return "already";
        for (const i of o.order_items) { const f = variantOf(i.variant_id); if (f) f.v.stock = Math.max(0, f.v.stock - i.qty); }
        Object.assign(o, { status: "paid", paid_at: nowIso(), hold_until: null, shipping_address: o.delivery === "ship" ? { name: p.first_name + " " + p.last_name, address: { line1: "Adresse saisie sur Stripe", city: "", country: "FR" }, phone: p.phone } : null });
        const n = o.order_items.reduce((s, i) => s + i.qty, 0);
        D.payments.push({ id: uid(), user_id: p.id, kind: "shop", label: `Commande boutique n° ${o.number} (${n} article${n > 1 ? "s" : ""})`, amount_cents: o.total_cents, order_id: o.id, status: "paid", paid_at: nowIso(), created_at: nowIso() });
        save(); return "ordered";
      }
      if (kind === "pack") { const pk = D.packs.find((x) => x.id === ref); D.payments.push({ id: uid(), user_id: p.id, kind: "pack", label: pk.name, amount_cents: pk.price_cents, pack_id: pk.id, status: "paid", paid_at: nowIso(), created_at: nowIso() }); p.credits += pk.credits; save(); return "credited"; }
      const c = cls(ref);
      D.payments.push({ id: uid(), user_id: p.id, kind: "single", label: "Séance " + c.type, amount_cents: c.price_cents, class_id: c.id, status: "paid", paid_at: nowIso(), created_at: nowIso() });
      if (taken(ref) < c.capacity && !active(ref, p.id)) { D.bookings.push({ id: uid(), class_id: c.id, user_id: p.id, status: "booked", paid_with: "card", checked_in: false, created_at: nowIso() }); save(); return "booked"; }
      p.credits++; save(); return "credited";
    },
    async myBookings() { const p = need(); return D.bookings.filter((b) => b.user_id === p.id && (b.status === "booked" || b.status === "waitlist")).map((b) => ({ ...b, classes: cls(b.class_id) })); },
    async myPayments() { const p = need(); return D.payments.filter((x) => x.user_id === p.id && x.status === "paid").sort((a, b) => b.paid_at.localeCompare(a.paid_at)).slice(0, 10); },
    // ----- boutique -----
    async shop() { return D.products.filter((p) => p.active).sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name)).map(pub); },
    async myOrders() { const p = need(); return structuredClone(D.orders.filter((o) => o.user_id === p.id && o.status !== "pending" && o.status !== "cancelled").sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 20)); },
    async shopAdmin() { admin(); return structuredClone([...D.products].sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name))); },
    async productSave({ id, variants, ...row }) {
      admin(); let p = D.products.find((x) => x.id === id);
      if (!p) { p = { id: uid(), variants: [] }; D.products.push(p); }
      Object.assign(p, row);
      p.variants = variants.map((v, i) => ({ id: v.id || uid(), label: v.label, stock: v.stock, sort: i + 1 }));
      save();
    },
    async productDelete(id) { admin(); D.products = D.products.filter((p) => p.id !== id); save(); },
    async orders(from) { admin(); return D.orders.filter((o) => new Date(o.created_at) >= from).sort((a, b) => b.created_at.localeCompare(a.created_at)).map((o) => structuredClone(withProfile(o))); },
    async orderStatus(id, status) { admin(); D.orders.find((o) => o.id === id).status = status; save(); },
    async updateProfile(f) { Object.assign(need(), { first_name: f.first_name, last_name: f.last_name, phone: f.phone }); save(); },
    // ----- back office -----
    async classGet(id) { admin(); return { ...cls(id) }; },
    async classSave(row) { admin(); if (row.id) Object.assign(cls(row.id), row); else D.classes.push({ ...row, id: uid() }); if (row.id) promote(row.id); save(); },
    async classDelete(id) { admin(); let n = 0; for (const b of D.bookings.filter((b) => b.class_id === id && b.status === "booked")) { prof(b.user_id).credits++; n++; } D.bookings = D.bookings.filter((b) => b.class_id !== id); D.classes = D.classes.filter((c) => c.id !== id); save(); return n; },
    async roster(id) { admin(); return D.bookings.filter((b) => b.class_id === id && b.status !== "cancelled").sort((a, b) => (a.status > b.status) - (a.status < b.status) || a.created_at.localeCompare(b.created_at)).map(withProfile); },
    async clients() { admin(); return [...D.profiles].sort((a, b) => b.created_at.localeCompare(a.created_at)); },
    async clientStats() { admin(); return { payments: D.payments.filter((p) => p.status === "paid"), bookings: D.bookings.filter((b) => b.status === "booked").map((b) => ({ user_id: b.user_id, starts_at: cls(b.class_id)?.starts_at })) }; },
    async addBooking(cid, u) {
      admin(); const c = cls(cid), p = prof(u);
      if (active(cid, u)) throw new Error("Déjà inscrit·e");
      if (taken(cid) >= c.capacity) D.bookings.push({ id: uid(), class_id: cid, user_id: u, status: "waitlist", paid_with: "credit", checked_in: false, created_at: nowIso() });
      else { const cr = p.credits > 0; if (cr) p.credits--; D.bookings.push({ id: uid(), class_id: cid, user_id: u, status: "booked", paid_with: cr ? "credit" : "studio", checked_in: false, created_at: nowIso() }); }
      save();
    },
    async setCheckin(id, v) { admin(); D.bookings.find((b) => b.id === id).checked_in = v; save(); },
    async setCredits(u, n, cents) { admin(); prof(u).credits = n; if (cents > 0) D.payments.push({ id: uid(), user_id: u, kind: "studio", label: "Encaissement studio", amount_cents: cents, status: "paid", paid_at: nowIso(), created_at: nowIso() }); save(); },
    async duplicateWeek(from, to) { admin(); let n = 0; for (const c of D.classes.filter((c) => new Date(c.starts_at) >= from && new Date(c.starts_at) < to)) { const s = new Date(new Date(c.starts_at).getTime() + 7 * DAY).toISOString(); if (!D.classes.some((x) => x.starts_at === s)) { D.classes.push({ ...c, id: uid(), starts_at: s }); n++; } } save(); return n; },
    async payments(from) { admin(); return D.payments.filter((p) => p.status === "paid" && new Date(p.paid_at) >= from && new Date(p.paid_at) <= new Date()).sort((a, b) => b.paid_at.localeCompare(a.paid_at)).map(withProfile); },
    async saveSettings(patch) { admin(); Object.assign(D.settings, patch); save(); },
    async savePack(p) { admin(); Object.assign(D.packs.find((x) => x.id === p.id), p); save(); },
    async uploadPhoto(file) {
      admin();
      const img = await createImageBitmap(file), s = Math.min(1, 900 / Math.max(img.width, img.height)), cv = document.createElement("canvas");
      cv.width = Math.round(img.width * s); cv.height = Math.round(img.height * s); cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height);
      return cv.toDataURL("image/jpeg", 0.82);
    },
    // ----- finances -----
    store: {
      async list(t) { admin(); return structuredClone(D.fin[t] || []); },
      async put(t, row) { admin(); const a = (D.fin[t] ??= []), i = a.findIndex((x) => x.id === row.id); if (i >= 0) a[i] = row; else a.push(row); save(); },
      async del(t, id) { admin(); D.fin[t] = (D.fin[t] || []).filter((x) => x.id !== id); save(); },
      async getKV(k) { return D.kv[k] ?? null; },
      async setKV(k, v) { admin(); if (v == null) delete D.kv[k]; else D.kv[k] = v; save(); },
    },
    async financeData() {
      admin();
      const now = new Date();
      return {
        payments: D.payments.filter((p) => p.status === "paid" && new Date(p.paid_at) <= now).map((p) => ({ amount: p.amount_cents / 100, at: new Date(p.paid_at), kind: p.kind, packId: p.pack_id || null, credits: p.pack_id ? D.packs.find((x) => x.id === p.pack_id)?.credits || 0 : 0, clientId: p.user_id })),
        bookings: D.bookings.map((b) => ({ clientId: b.user_id, classId: b.class_id, start: new Date(cls(b.class_id)?.starts_at), status: b.status, paidWith: b.paid_with, checkin: b.checked_in })),
        classes: D.classes.map((c) => ({ id: c.id, start: new Date(c.starts_at), cap: c.capacity, taken: taken(c.id), waiting: D.bookings.filter((b) => b.class_id === c.id && b.status === "waitlist").length, type: c.type, coach: c.coach, price: c.price_cents / 100 })),
        clients: D.profiles.filter((p) => !p.is_admin).map((p) => ({ id: p.id, name: ((p.first_name || "") + " " + (p.last_name || "")).trim() || p.email, created: new Date(p.created_at), credits: p.credits })),
        packs: D.packs.map((p) => ({ id: p.id, name: p.name, credits: p.credits, price: p.price_cents / 100, intro: !!p.intro || !!p.one_per_client })),
        shop: D.orders.filter((o) => o.paid_at && new Date(o.paid_at) <= now).map((o) => ({ at: new Date(o.paid_at), cogs: o.order_items.reduce((s, i) => s + i.qty * i.cost_cents, 0) / 100, shipping: o.shipping_cents / 100 })),
      };
    },
  };
}
