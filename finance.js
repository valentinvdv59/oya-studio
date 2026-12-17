// OYA Studio : pilotage économique d'un studio Lagree.
// L'unité de base est la place sur machine (une Megaformer pendant une séance) : c'est le stock du studio.
//
// L'app fournit :
//   store : list(table) · put(table,row,isNew) · del(table,id) · getKV(key) · setKV(key,value)   (tables : expenses, accounts, bank_tx)
//   data() : { payments:[{amount,at:Date,kind,packId,credits,clientId}],
//              bookings:[{clientId,classId,start:Date,status,paidWith,checkin}],
//              classes:[{id,start:Date,cap,taken,waiting,type,coach,price}],
//              clients:[{id,name,created:Date,credits}], packs:[{id,name,credits,price,intro}] }
//   ui : { open(html), close(), toast(msg), rerender() }

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const eur = (n) => (isFinite(n) ? (Math.round(n * 100) / 100).toLocaleString("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: Math.abs(n) >= 100 || Number.isInteger(n) ? 0 : 2 }) : "–");
const pct = (x) => (isFinite(x) ? Math.round(x * 100) + " %" : "–");
const dec = (x, n = 1) => (isFinite(x) ? x.toFixed(n).replace(".", ",") : "–");
const pad = (n) => String(n).padStart(2, "0");
const ym = (d) => d.getFullYear() + "-" + pad(d.getMonth() + 1);
const ymAdd = (m, n) => { const [y, mo] = m.split("-").map(Number); return ym(new Date(y, mo - 1 + n, 1)); };
const ymDiff = (a, b) => { const [ya, ma] = a.split("-").map(Number), [yb, mb] = b.split("-").map(Number); return (yb - ya) * 12 + (mb - ma); };
const mLabel = (m, long) => new Date(m + "-15T12:00:00").toLocaleDateString("fr-FR", long ? { month: "long", year: "numeric" } : { month: "short", year: "2-digit" });
const today = () => { const d = new Date(); return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); };
const num = (v) => { const n = parseFloat(String(v).replace(/\s/g, "").replace(",", ".")); return isNaN(n) ? 0 : n; };
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2));
const DAYS = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];
const DAY = 864e5;
const sum = (a, f = (x) => x) => a.reduce((s, x) => s + f(x), 0);
const groupBy = (a, f) => a.reduce((o, x) => ((o[f(x)] ??= []).push(x), o), {});

export const CATS = ["Loyer du local", "Charges locatives", "Licence et formation Lagree", "Machines (crédit-bail ou location)", "Entretien des machines", "Énergie et eau", "Assurance RC pro et locaux", "Ménage et linge", "Logiciels et abonnements", "Marketing et réseaux", "Comptable et juridique", "Salaires fixes et charges", "Frais bancaires", "Remboursement d'emprunt", "Impôts et taxes", "Travaux et aménagement", "Matériel et déco", "Autre"];
const REC = { once: "Ponctuelle", monthly: "Mensuelle", quarterly: "Trimestrielle", yearly: "Annuelle" };

// Paramètres économiques du studio (modifiables dans Charges)
export const DEFAULT_STUDIO = { vat: 20, stripePct: 1.5, stripeFix: 0.25, coachBase: 35, coachHead: 0, lateFee: 0 };

export function expenseInMonth(e, m) {
  const start = (e.date || "").slice(0, 7), end = e.end_date ? e.end_date.slice(0, 7) : null;
  if (!start || m < start || (end && m > end)) return 0;
  const d = ymDiff(start, m);
  if (e.recurrence === "once") return d === 0 ? +e.amount : 0;
  if (e.recurrence === "quarterly") return d % 3 === 0 ? +e.amount : 0;
  if (e.recurrence === "yearly") return d % 12 === 0 ? +e.amount : 0;
  return +e.amount;
}
const monthlyEq = (e) => ({ once: 0, monthly: 1, quarterly: 1 / 3, yearly: 1 / 12 }[e.recurrence] || 0) * e.amount;
const fixedMonthly = (ex, m) => sum(ex.filter((e) => e.recurrence !== "once" && e.category !== "Remboursement d'emprunt" && e.date.slice(0, 7) <= m && (!e.end_date || e.end_date.slice(0, 7) >= m)), monthlyEq);

export function loanPayment(amount, ratePct, years) {
  const n = Math.round(years * 12), r = ratePct / 100 / 12;
  if (!amount || !n) return 0;
  return r ? (amount * r) / (1 - Math.pow(1 + r, -n)) : amount / n;
}

/* ===================== Moteur d'analyse de l'activité ===================== */
// Valeur d'un crédit = ce que rapporte réellement une séance de pack (prix des packs vendus ÷ crédits vendus)
function analyse(d, P, from, to) {
  const packPays = d.payments.filter((p) => p.kind === "pack" && p.credits);
  const creditValue = sum(packPays, (p) => p.credits) ? sum(packPays, (p) => p.amount) / sum(packPays, (p) => p.credits) : (d.packs.length ? sum(d.packs, (p) => p.price) / sum(d.packs, (p) => p.credits) : 0);
  const ht = (ttc) => ttc / (1 + P.vat / 100);
  const cls = d.classes.filter((c) => c.start >= from && c.start < to && c.start < new Date());
  const bk = groupBy(d.bookings.filter((b) => b.status === "booked"), (b) => b.classId);
  const rows = cls.map((c) => {
    const att = bk[c.id] || [];
    const ttc = sum(att, (b) => (b.paidWith === "credit" ? creditValue : c.price));
    const coach = P.coachBase + P.coachHead * att.length;
    const fees = sum(att, (b) => (b.paidWith === "studio" ? 0 : (b.paidWith === "credit" ? creditValue : c.price) * P.stripePct / 100)) + att.filter((b) => b.paidWith === "card").length * P.stripeFix;
    const rev = ht(ttc);
    return { c, n: att.length, rev, coach, fees, margin: rev - coach - fees, noShow: att.filter((b) => !b.checkin).length };
  });
  const seatsAvail = sum(cls, (c) => c.cap), seatsSold = sum(rows, (r) => r.n);
  return { rows, creditValue, seatsAvail, seatsSold, rev: sum(rows, (r) => r.rev), coach: sum(rows, (r) => r.coach), fees: sum(rows, (r) => r.fees), margin: sum(rows, (r) => r.margin), ht };
}

/* ===================== Prévisionnel ===================== */
export const DEFAULT_FORECAST = {
  start: ym(new Date()), months: 36,
  machines: 10, classesPerWeek: 30, fillStart: 30, fillTarget: 70, rampMonths: 12, visitsPerMember: 6,
  shareSingle: 25, priceSingle: 32, creditValue: 27, priceGrowth: 2,
  coachBase: 35, coachHead: 0, stripePct: 1.5, vat: 20,
  machinePrice: 0, works: 0, licence: 0, otherInvest: 0, amortYears: 7,
  equity: 0, loanAmount: 0, loanRate: 4.5, loanYears: 7,
  useExpenses: true, extraFixed: 0,
};

export function computeForecast(h, expenses) {
  const invest = h.machines * h.machinePrice + h.works + h.licence + h.otherInvest;
  const pay = loanPayment(h.loanAmount, h.loanRate, h.loanYears);
  const classesM = (h.classesPerWeek * 52) / 12, capM = classesM * h.machines;
  let cash = h.equity + h.loanAmount - invest, debt = h.loanAmount;
  const rows = [];
  for (let i = 0; i < h.months; i++) {
    const m = ymAdd(h.start, i);
    const fill = Math.min(100, h.fillStart + (h.fillTarget - h.fillStart) * Math.min(1, h.rampMonths ? i / h.rampMonths : 1)) / 100;
    const g = Math.pow(1 + h.priceGrowth / 100, Math.floor(i / 12));
    const seatTTC = ((h.shareSingle / 100) * h.priceSingle + (1 - h.shareSingle / 100) * h.creditValue) * g;
    const seats = capM * fill;
    const revTTC = seats * seatTTC, rev = revTTC / (1 + h.vat / 100);
    const fees = (revTTC * h.stripePct) / 100;
    const coach = classesM * h.coachBase + seats * h.coachHead;
    const fixed = (h.useExpenses ? fixedMonthly(expenses, m) : 0) + h.extraFixed;
    const ebe = rev - fees - coach - fixed;
    const amort = h.amortYears ? (h.machines * h.machinePrice + h.works) / (h.amortYears * 12) : 0;
    const interest = debt > 0 ? (debt * h.loanRate) / 1200 : 0;
    const loan = debt > 0 ? Math.min(pay, debt + interest) : 0;
    debt = Math.max(0, debt - (loan - interest));
    cash += ebe - loan;
    rows.push({ m, fill, seats, members: seats / h.visitsPerMember, rev, fees, coach, fixed, ebe, amort, interest, result: ebe - amort - interest, loan, cash, seatTTC });
  }
  // Point mort : remplissage où l'EBE couvre aussi le remboursement d'emprunt
  const r0 = rows[Math.min(rows.length - 1, Math.max(0, Math.round(h.rampMonths)))] || rows[0] || {};
  const seatHT = (r0.seatTTC || 0) / (1 + h.vat / 100), seatNet = seatHT - (r0.seatTTC || 0) * h.stripePct / 100 - h.coachHead;
  const needSeats = seatNet > 0 ? (classesM * h.coachBase + (r0.fixed || 0) + pay) / seatNet : NaN;
  return { rows, invest, pay, classesM, capM, breakEvenFill: needSeats / capM, breakEvenMembers: needSeats / h.visitsPerMember, seatHT };
}

/* ===================== Graphiques ===================== */
function barsHTML(items, fmt = eur) {
  const mx = Math.max(1e-9, ...items.map((i) => Math.abs(i.v)));
  return items.map((i) => `<div class="fbar"><span>${esc(i.l)}</span><div class="meter" style="height:8px;margin:0"><i style="width:${(Math.abs(i.v) / mx) * 100}%;${i.v < 0 ? "background:var(--bad)" : ""}"></i></div><strong>${fmt(i.v)}</strong></div>`).join("");
}
function comboSVG(rows, a, b, labels) {
  const W = 820, H = 250, P = { l: 58, r: 10, t: 12, b: 28 };
  const A = rows.map((r) => r[a]), B = rows.map((r) => r[b]);
  const lo = Math.min(0, ...A, ...B), hi = Math.max(1, ...A, ...B), y = (v) => P.t + ((hi - v) / (hi - lo || 1)) * (H - P.t - P.b), bw = (W - P.l - P.r) / Math.max(1, rows.length);
  const k = (v) => (Math.abs(hi - lo) > 3000 ? Math.round(v / 1000) + " k€" : Math.round(v) + " €");
  return `<svg class="fchart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${labels[0]} (barres) et ${labels[1]} (ligne) par mois">
  ${[lo, (lo + hi) / 2, hi].map((v) => `<line x1="${P.l}" x2="${W - P.r}" y1="${y(v)}" y2="${y(v)}" class="gl"/><text x="${P.l - 8}" y="${y(v) + 4}" text-anchor="end">${k(v)}</text>`).join("")}
  <line x1="${P.l}" x2="${W - P.r}" y1="${y(0)}" y2="${y(0)}" stroke="currentColor" opacity=".5"/>
  ${rows.map((r, i) => `<rect x="${P.l + i * bw + 1}" width="${Math.max(1, bw - 2)}" y="${Math.min(y(0), y(r[a]))}" height="${Math.abs(y(r[a]) - y(0))}" fill="${r[a] < 0 ? "var(--bad)" : "var(--sage)"}" opacity=".85"><title>${mLabel(r.m, true)} · ${labels[0]} ${eur(r[a])} · ${labels[1]} ${eur(r[b])}</title></rect>`).join("")}
  <path d="${rows.map((r, i) => (i ? "L" : "M") + (P.l + i * bw + bw / 2).toFixed(1) + " " + y(r[b]).toFixed(1)).join("")}" fill="none" stroke="var(--ink)" stroke-width="2"/>
  ${rows.map((r, i) => (i % Math.ceil(rows.length / 8) === 0 ? `<text x="${P.l + i * bw + bw / 2}" y="${H - 8}" text-anchor="middle">${mLabel(r.m)}</text>` : "")).join("")}</svg>
  <div class="note" style="display:flex;gap:18px;flex-wrap:wrap"><span><i class="sw" style="background:var(--sage)"></i>${labels[0]}</span><span><i class="sw" style="background:var(--ink);height:2px"></i>${labels[1]}</span></div>`;
}

export const CSS = `.fbar{display:grid;grid-template-columns:minmax(0,12em) minmax(0,1fr) 7em;gap:12px;align-items:center;margin:8px 0}.fbar strong{text-align:right;font-weight:400}
.fchart{width:100%;height:auto;display:block;color:var(--mut)}.fchart text{fill:var(--mut);font-size:12px}.fchart .gl{stroke:var(--line)}
.sw{display:inline-block;width:18px;height:10px;margin-right:6px;vertical-align:middle}
.ftable td.r,.ftable th.r{text-align:right;font-variant-numeric:tabular-nums}.ftable tfoot td{font-weight:500;border-top:1px solid var(--ink)}.ftable tr.sub td{font-weight:500}
.heat td.c{text-align:center;font-size:13px;min-width:48px}.neg{color:var(--bad)}.pos{color:var(--ok)}
.hyp{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,180px),1fr));gap:0 14px}
.sect{margin:34px 0 12px}.verdict{font-size:13px;padding:2px 10px;border-radius:999px;border:1px solid var(--line);white-space:nowrap}
.v-add{border-color:var(--ok);color:var(--ok)}.v-bad{border-color:var(--bad);color:var(--bad)}.v-watch{border-color:var(--mut);color:var(--mut)}
.explain{font-size:14px;color:var(--mut);max-width:72ch;margin:-4px 0 14px}`;

/* ===================== Module ===================== */
export function createFinance({ store, data, ui }) {
  const st = { period: 90, account: "" };
  const tabs = [["pilotage", "Pilotage"], ["creneaux", "Créneaux et coachs"], ["membres", "Membres"], ["resultat", "Résultat"], ["charges", "Charges"], ["banque", "Banque"], ["prev", "Prévisionnel"]];
  const params = async () => ({ ...DEFAULT_STUDIO, ...((await store.getKV("studio")) || {}) });
  const periodBar = () => `<div class="bar"><span class="muted">Période</span>${[[30, "30 jours"], [90, "3 mois"], [365, "12 mois"]].map(([n, l]) => `<button class="btn ${n === st.period ? "" : "ghost"} sm" data-fperiod="${n}">${l}</button>`).join("")}</div>`;
  const K = (v, l, cls = "") => `<div class="card"><div class="kpi ${cls}">${v}</div><div>${l}</div></div>`;

  /* ----- Pilotage : les chiffres qui font vivre un studio ----- */
  async function vPilotage() {
    const [d, P, ex] = await Promise.all([data(), params(), store.list("expenses")]);
    const now = new Date(), from = new Date(now - st.period * DAY);
    const A = analyse(d, P, from, now);
    const months = st.period / 30.4;
    const fixedM = fixedMonthly(ex, ym(now));
    const fill = A.seatsSold / A.seatsAvail;
    const perClass = A.rows.length ? A.margin / A.rows.length : NaN;
    const classesM = A.rows.length / months;
    // point mort : places à vendre par mois pour couvrir les charges fixes, au prix moyen actuel
    const seatNet = A.seatsSold ? (A.rev - A.fees - (A.coach - P.coachBase * A.rows.length)) / A.seatsSold : NaN;
    const beSeats = (fixedM + classesM * P.coachBase) / seatNet;
    const beFill = beSeats / (A.seatsAvail / months);
    const creditsOut = sum(d.clients, (c) => c.credits || 0);
    const intro = d.packs.filter((p) => p.intro).map((p) => p.id);
    const introBuyers = d.payments.filter((p) => intro.includes(p.packId) && p.at >= new Date(now - 365 * DAY));
    const converted = introBuyers.filter((ib) => d.payments.some((p) => p.clientId === ib.clientId && p.at > ib.at && p.at - ib.at < 60 * DAY && !intro.includes(p.packId)));
    const packBuys = groupBy(d.payments.filter((p) => p.kind === "pack" && !intro.includes(p.packId)), (p) => p.clientId);
    const renew = Object.values(packBuys).filter((a) => a.length > 1).length / (Object.keys(packBuys).length || NaN);
    const newC = d.clients.filter((c) => c.created >= from).length;
    const mkt = sum(ex.filter((e) => e.category === "Marketing et réseaux"), (e) => { let s = 0; for (let m = ym(from); m <= ym(now); m = ymAdd(m, 1)) s += expenseInMonth(e, m); return s; });
    const wait = sum(d.classes.filter((c) => c.start >= from && c.start < now), (c) => c.waiting || 0);
    return `${periodBar()}
    <p class="explain">Tout part de la place sur machine : une Megaformer pendant une séance. Une place vide est perdue pour toujours, d'où l'importance du remplissage et du revenu par place disponible. Montants hors TVA (${dec(P.vat, 1)} %) sauf mention.</p>
    <div class="grid">${K(pct(fill), `de remplissage · ${A.seatsSold} places vendues sur ${A.seatsAvail}`)}${K(eur(A.rev / A.seatsAvail), "de revenu par place disponible (HT)")}${K(eur(A.rev / A.seatsSold), "de revenu par place occupée (HT)")}${K(eur(perClass), "de marge par séance, après coach et Stripe", perClass < 0 ? "neg" : "")}</div>
    <h3 class="sect">Rentabilité</h3>
    <div class="grid">${K(pct(beFill), "de remplissage nécessaire pour couvrir les charges fixes")}${K(eur(fixedM), "de charges fixes par mois")}${K(pct(A.coach / A.rev), "du chiffre d'affaires part en coachs")}${K(eur(A.creditValue), "rapporté par une séance de pack (TTC)")}</div>
    <h3 class="sect">Clients et trésorerie</h3>
    <div class="grid">${K(pct(converted.length / introBuyers.length), `des séances découverte deviennent un pack sous 60 jours (${converted.length}/${introBuyers.length})`)}${K(pct(renew), "des clients qui ont acheté un pack en rachètent un")}${K(newC ? eur(mkt / newC) : "–", `coût marketing par nouveau client · ${newC} nouveaux`)}${K(creditsOut, `crédits prépayés à honorer, soit ${eur(creditsOut * A.creditValue)} déjà encaissés`)}</div>
    ${wait ? `<p class="note" style="margin-top:16px">${wait} demandes en liste d'attente sur la période : regarde l'onglet Créneaux et coachs pour savoir où ouvrir une séance de plus.</p>` : ""}`;
  }

  /* ----- Créneaux et coachs ----- */
  async function vCreneaux() {
    const [d, P] = await Promise.all([data(), params()]);
    const now = new Date(), A = analyse(d, P, new Date(now - st.period * DAY), now);
    const slots = groupBy(A.rows, (r) => ((r.c.start.getDay() + 6) % 7) + "|" + pad(r.c.start.getHours()) + ":" + pad(r.c.start.getMinutes()));
    const S = Object.entries(slots).map(([k, rs]) => {
      const [dd, hh] = k.split("|"), cap = sum(rs, (r) => r.c.cap), n = sum(rs, (r) => r.n), w = sum(rs, (r) => r.c.waiting || 0) / rs.length;
      const fill = n / cap, margin = sum(rs, (r) => r.margin) / rs.length;
      const v = fill >= 0.85 && w >= 1 ? ["v-add", "Ouvrir un créneau voisin"] : margin < 0 ? ["v-bad", "Perd de l'argent"] : fill < 0.4 ? ["v-watch", "À repenser"] : ["", "Rentable"];
      return { d: +dd, hh, k: rs.length, fill, w, rev: sum(rs, (r) => r.rev) / rs.length, margin, v, types: [...new Set(rs.map((r) => r.c.type))].join(", ") };
    }).sort((a, b) => a.d - b.d || a.hh.localeCompare(b.hh));
    // fidélisation des nouveaux : premier passage de chaque client, avec quel coach, et revient-il sous 30 jours ?
    const clsById = Object.fromEntries(d.classes.map((c) => [c.id, c]));
    const byClient = groupBy(d.bookings.filter((b) => b.status === "booked" && b.start < now).sort((a, b) => a.start - b.start), (b) => b.clientId);
    const firsts = Object.values(byClient).map((a) => ({ coach: clsById[a[0].classId]?.coach || "Sans coach", t: a[0].start, back: a.some((x) => x.start > a[0].start && x.start - a[0].start < 30 * DAY), recent: now - a[0].start > 30 * DAY }));
    const byCoach = groupBy(A.rows, (r) => r.c.coach || "Sans coach");
    const C = Object.entries(byCoach).map(([name, rs]) => {
      const f = firsts.filter((x) => x.coach === name && x.recent);
      return { name, k: rs.length, fill: sum(rs, (r) => r.n) / sum(rs, (r) => r.c.cap), margin: sum(rs, (r) => r.margin) / rs.length, cost: sum(rs, (r) => r.coach), ret: f.length ? f.filter((x) => x.back).length / f.length : NaN, nf: f.length };
    }).sort((a, b) => b.k - a.k);
    const tf = groupBy(A.rows, (r) => r.c.type);
    return `${periodBar()}
    <p class="explain">Chaque créneau récurrent (jour et heure) avec son remplissage, sa liste d'attente et ce qu'il laisse une fois le coach et Stripe payés. Un créneau plein avec de l'attente est le signal pour ouvrir une séance juste avant ou après.</p>
    <div class="scroll"><table class="ftable stack"><thead><tr><th>Créneau</th><th>Cours</th><th class="r">Séances</th><th class="r">Remplissage</th><th class="r">Attente moy.</th><th class="r">Revenu HT / séance</th><th class="r">Marge / séance</th><th>Verdict</th></tr></thead><tbody>
    ${S.map((s) => `<tr><td><strong>${DAYS[s.d]} ${s.hh}</strong></td><td>${esc(s.types)}</td><td class="r">${s.k}</td><td class="r">${pct(s.fill)}</td><td class="r">${dec(s.w)}</td><td class="r">${eur(s.rev)}</td><td class="r ${s.margin < 0 ? "neg" : ""}">${eur(s.margin)}</td><td><span class="verdict ${s.v[0]}">${s.v[1]}</span></td></tr>`).join("")}</tbody></table></div>
    <div class="two" style="margin-top:28px"><div><h3 style="margin-bottom:10px">Coachs</h3><div class="scroll"><table class="ftable stack"><thead><tr><th>Coach</th><th class="r">Séances</th><th class="r">Remplissage</th><th class="r">Nouveaux qui reviennent</th><th class="r">Marge / séance</th><th class="r">Coût total</th></tr></thead><tbody>${C.map((c) => `<tr><td><strong>${esc(c.name)}</strong></td><td class="r">${c.k}</td><td class="r">${pct(c.fill)}</td><td class="r">${pct(c.ret)} <small class="muted">(${c.nf})</small></td><td class="r ${c.margin < 0 ? "neg" : ""}">${eur(c.margin)}</td><td class="r">${eur(c.cost)}</td></tr>`).join("")}</tbody></table></div><p class="note">« Nouveaux qui reviennent » : parmi les clients dont la toute première séance était avec ce coach, la part revenue dans les 30 jours (entre parenthèses, le nombre de nouveaux). C\'est la meilleure mesure de l\'accueil d\'un coach.</p></div>
    <div class="card"><h3 style="margin-bottom:10px">Remplissage par cours</h3>${barsHTML(Object.entries(tf).map(([l, rs]) => ({ l, v: sum(rs, (r) => r.n) / sum(rs, (r) => r.c.cap) })), pct)}</div></div>`;
  }

  /* ----- Membres : cohortes, fréquence, conversion ----- */
  async function vMembres() {
    const d = await data(), now = new Date(), cur = ym(now);
    const past = d.bookings.filter((b) => b.status === "booked" && b.start < now);
    const byClient = groupBy(past, (b) => b.clientId);
    const first = {}; for (const [id, a] of Object.entries(byClient)) first[id] = ym(new Date(Math.min(...a.map((b) => b.start))));
    const cohorts = groupBy(Object.keys(first), (id) => first[id]);
    const cm = Array.from({ length: 6 }, (_, i) => ymAdd(cur, i - 6));
    const activeIn = (id, m) => (byClient[id] || []).some((b) => ym(b.start) === m);
    const a30 = groupBy(past.filter((b) => b.start >= new Date(now - 30 * DAY)), (b) => b.clientId);
    const freq = Object.values(a30).map((a) => a.length);
    const bucket = [["1 séance", (n) => n === 1], ["2 à 3", (n) => n >= 2 && n <= 3], ["4 à 7 (1 à 2 par semaine)", (n) => n >= 4 && n <= 7], ["8 et plus", (n) => n >= 8]];
    const risk = d.clients.filter((c) => byClient[c.id] && !a30[c.id] && Math.max(...byClient[c.id].map((b) => b.start)) > now - 75 * DAY).map((c) => ({ c, last: new Date(Math.max(...byClient[c.id].map((b) => b.start))) })).sort((a, b) => b.last - a.last);
    const spent = groupBy(d.payments, (p) => p.clientId);
    const ltv = Object.keys(spent).length ? sum(d.payments, (p) => p.amount) / Object.keys(spent).length : NaN;
    const actifs = Object.keys(a30).length;
    return `<div class="grid">${K(d.clients.length, "comptes clients")}${K(actifs, "membres actifs (venus sur 30 jours)")}${K(dec(freq.length ? sum(freq) / freq.length : NaN), "séances par membre actif et par mois")}${K(eur(ltv), "dépensés en moyenne par client depuis le début (TTC)")}</div>
    <h3 class="sect">Fidélité par cohorte</h3><p class="explain">Chaque ligne regroupe les clients venus pour la première fois le même mois. On lit quelle part revient le mois suivant, puis les suivants. C'est l'indicateur clé d'un studio : au-delà de 3 mois, un membre reste en général.</p>
    <div class="scroll"><table class="ftable heat"><thead><tr><th>1re venue</th><th class="r">Clients</th>${[1, 2, 3, 4, 5].map((i) => `<th class="r">M+${i}</th>`).join("")}</tr></thead><tbody>${cm.map((m) => { const ids = cohorts[m] || []; return `<tr><td>${mLabel(m, true)}</td><td class="r">${ids.length}</td>${[1, 2, 3, 4, 5].map((i) => { const mm = ymAdd(m, i); if (mm > cur || !ids.length) return '<td class="c"></td>'; const r = ids.filter((id) => activeIn(id, mm)).length / ids.length; return `<td class="c" style="background:color-mix(in srgb,var(--sage) ${Math.round(r * 80)}%,transparent);${r > 0.55 ? "color:#fff" : ""}">${pct(r)}</td>`; }).join("")}</tr>`; }).join("")}</tbody></table></div>
    <div class="two" style="margin-top:28px"><div class="card"><h3 style="margin-bottom:10px">Fréquence sur 30 jours</h3>${barsHTML(bucket.map(([l, f]) => ({ l, v: freq.filter(f).length })), (v) => v + " membres")}<p class="note">Le Lagree donne des résultats à 2 ou 3 séances par semaine : les membres à 1 séance par mois sont les plus faciles à faire progresser (et à perdre).</p></div>
    <div class="card"><h3 style="margin-bottom:10px">À relancer</h3>${risk.length ? `<p class="explain" style="margin:0 0 8px">Venus régulièrement, plus vus depuis 30 jours.</p>${risk.slice(0, 10).map((r) => `<div class="fbar"><span>${esc(r.c.name)}</span><span class="muted">${r.last.toLocaleDateString("fr-FR")}</span><strong>${r.c.credits} cr.</strong></div>`).join("")}` : '<p class="muted">Personne à relancer.</p>'}</div></div>`;
  }

  /* ----- Résultat mensuel (compte de résultat simplifié HT) ----- */
  async function vResultat() {
    const [d, P, ex] = await Promise.all([data(), params(), store.list("expenses")]);
    const cur = ym(new Date()), months = Array.from({ length: 12 }, (_, i) => ymAdd(cur, i - 11));
    const ht = (x) => x / (1 + P.vat / 100);
    const rows = months.map((m) => {
      const pays = d.payments.filter((p) => ym(p.at) === m);
      const cash = sum(pays, (p) => p.amount);
      const [y, mo] = m.split("-").map(Number);
      const A = analyse(d, P, new Date(y, mo - 1, 1), new Date(y, mo, 1));
      const fees = cash * P.stripePct / 100 + pays.filter((p) => p.kind !== "studio").length * P.stripeFix;
      const fixed = sum(ex.filter((e) => e.category !== "Remboursement d'emprunt"), (e) => expenseInMonth(e, m));
      const res = ht(cash) - fees - A.coach - fixed;
      return { m, cash, rev: ht(cash), fees, coach: A.coach, fixed, res };
    });
    let cum = 0; for (const r of rows) { cum += r.res; r.cum = cum; }
    const T = (k) => sum(rows, (r) => r[k]);
    return `<div class="grid">${K(eur(T("rev")), "de chiffre d'affaires HT sur 12 mois")}${K(eur(T("coach")), "de rémunération des coachs")}${K(eur(T("fixed")), "de charges fixes et dépenses")}${K(eur(T("res")), `de résultat avant impôt (${pct(T("res") / T("rev"))})`, T("res") < 0 ? "neg" : "")}</div>
    <div class="card" style="margin-top:22px"><h3 style="margin-bottom:8px">Résultat du mois et cumul</h3>${comboSVG(rows.map((r) => ({ m: r.m, a: r.res, b: r.cum })), "a", "b", ["Résultat du mois", "Cumul sur 12 mois"])}</div>
    <div class="scroll" style="margin-top:22px"><table class="ftable"><thead><tr><th>Mois</th><th class="r">Encaissé TTC</th><th class="r">CA HT</th><th class="r">Stripe</th><th class="r">Coachs</th><th class="r">Charges</th><th class="r">Résultat</th></tr></thead><tbody>${rows.map((r) => `<tr><td>${mLabel(r.m, true)}</td><td class="r">${eur(r.cash)}</td><td class="r">${eur(r.rev)}</td><td class="r">${eur(r.fees)}</td><td class="r">${eur(r.coach)}</td><td class="r">${eur(r.fixed)}</td><td class="r ${r.res < 0 ? "neg" : ""}">${eur(r.res)}</td></tr>`).join("")}</tbody><tfoot><tr><td>12 mois</td><td class="r">${eur(T("cash"))}</td><td class="r">${eur(T("rev"))}</td><td class="r">${eur(T("fees"))}</td><td class="r">${eur(T("coach"))}</td><td class="r">${eur(T("fixed"))}</td><td class="r">${eur(T("res"))}</td></tr></tfoot></table></div>
    <p class="note">Vue de gestion, en encaissements : un pack est compté le mois où il est payé, même si les séances sont faites plus tard. Coachs : calculés à partir des séances données et du tarif saisi dans Charges. Ton expert-comptable reste la référence pour le bilan officiel (amortissement des machines, TVA, impôt).</p>`;
  }

  /* ----- Charges + paramètres économiques ----- */
  async function vCharges() {
    const [ex, P] = await Promise.all([store.list("expenses"), params()]);
    const rec = ex.filter((e) => e.recurrence !== "once"), once = ex.filter((e) => e.recurrence === "once").sort((a, b) => b.date.localeCompare(a.date));
    const cur = ym(new Date()), monthly = fixedMonthly(ex, cur);
    const byCat = {}; for (const e of rec.filter((e) => e.date.slice(0, 7) <= cur && (!e.end_date || e.end_date.slice(0, 7) >= cur))) byCat[e.category] = (byCat[e.category] || 0) + monthlyEq(e);
    const row = (e) => `<tr><td><strong>${esc(e.label)}</strong><br><small class="muted">${esc(e.category)}</small></td><td>${REC[e.recurrence]}</td><td>${new Date(e.date + "T12:00").toLocaleDateString("fr-FR")}${e.end_date ? " → " + new Date(e.end_date + "T12:00").toLocaleDateString("fr-FR") : ""}</td><td class="r">${eur(+e.amount)}</td><td class="r">${e.recurrence === "once" ? "" : eur(monthlyEq(e))}</td><td><button class="btn ghost sm" data-fexp="${esc(e.id)}">Modifier</button></td></tr>`;
    const head = `<thead><tr><th>Charge</th><th>Fréquence</th><th>Période</th><th class="r">Montant</th><th class="r">Par mois</th><th></th></tr></thead>`;
    return `<div class="two"><div><div class="bar"><h3>Charges fixes : ${eur(monthly)} par mois</h3><button class="btn hot sm" data-fnew="1" style="margin-left:auto">+ Ajouter une charge</button></div>
    ${rec.length ? `<table class="stack ftable">${head}<tbody>${rec.sort((a, b) => monthlyEq(b) - monthlyEq(a)).map(row).join("")}</tbody></table>` : '<p class="muted">Aucune charge. Commence par le loyer du local et la licence.</p>'}
    <h3 class="sect">Dépenses ponctuelles</h3>${once.length ? `<table class="stack ftable">${head}<tbody>${once.slice(0, 30).map(row).join("")}</tbody></table>` : '<p class="muted">Aucune.</p>'}</div>
    <div><div class="card"><h3 style="margin-bottom:10px">Où part l'argent chaque mois</h3>${barsHTML(Object.entries(byCat).sort((a, b) => b[1] - a[1]).map(([l, v]) => ({ l, v })))}</div>
    <form id="fstudioF" class="card" style="margin-top:16px"><h3>Coûts variables et TVA</h3><p class="explain" style="margin:6px 0 0">Ils servent à calculer la marge de chaque séance.</p>
    <div class="row2"><div><label for="fs_coachBase">Coach : fixe par séance (€)</label><input id="fs_coachBase" type="number" step="1" value="${P.coachBase}"></div><div><label for="fs_coachHead">Coach : prime par client (€)</label><input id="fs_coachHead" type="number" step="0.5" value="${P.coachHead}"></div></div>
    <div class="row2"><div><label for="fs_stripePct">Commission Stripe (%)</label><input id="fs_stripePct" type="number" step="0.1" value="${P.stripePct}"></div><div><label for="fs_stripeFix">Stripe fixe par paiement (€)</label><input id="fs_stripeFix" type="number" step="0.05" value="${P.stripeFix}"></div></div>
    <label for="fs_vat">TVA sur les cours</label><select id="fs_vat">${[[20, "20 % (métropole)"], [8.5, "8,5 % (Guadeloupe, Martinique, Réunion)"], [0, "0 % (franchise en base)"]].map(([v, l]) => `<option value="${v}" ${+P.vat === v ? "selected" : ""}>${l}</option>`).join("")}</select>
    <button class="btn sm" style="margin-top:14px">Enregistrer</button><p class="note">Vérifie le taux de commission Stripe sur ta page de tarifs Stripe et le taux de TVA avec ton comptable.</p></form></div></div>`;
  }
  function expenseForm(e) {
    const v = e || { label: "", category: "Loyer du local", amount: "", recurrence: "monthly", date: today().slice(0, 8) + "01", end_date: "", note: "" };
    ui.open(`<div class="dh"><h2>${e ? "Modifier la charge" : "Nouvelle charge"}</h2></div><div class="db"><form id="fexpF" data-id="${e ? esc(e.id) : ""}">
    <label for="fx_label">Libellé</label><input id="fx_label" required value="${esc(v.label)}" placeholder="Ex. Loyer du studio">
    <div class="row2"><div><label for="fx_cat">Catégorie</label><select id="fx_cat">${CATS.map((c) => `<option ${c === v.category ? "selected" : ""}>${c}</option>`).join("")}</select></div><div><label for="fx_amt">Montant TTC (€)</label><input id="fx_amt" type="number" step="0.01" min="0" required value="${v.amount}"></div></div>
    <div class="row2"><div><label for="fx_rec">Fréquence</label><select id="fx_rec">${Object.entries(REC).map(([k, l]) => `<option value="${k}" ${k === v.recurrence ? "selected" : ""}>${l}</option>`).join("")}</select></div><div><label for="fx_date">Date ou début</label><input id="fx_date" type="date" required value="${v.date}"></div><div><label for="fx_end">Fin (facultatif)</label><input id="fx_end" type="date" value="${v.end_date || ""}"></div></div>
    <label for="fx_note">Note</label><input id="fx_note" value="${esc(v.note || "")}"></form></div>
    <div class="df">${e ? `<button class="btn ghost" data-fdel="${esc(e.id)}" style="margin-right:auto">Supprimer</button>` : ""}<button class="btn ghost" data-close>Annuler</button><button class="btn hot" data-fsave="1">Enregistrer</button></div>`);
  }

  /* ----- Banque ----- */
  async function vBanque() {
    const [acc, tx] = await Promise.all([store.list("accounts"), store.list("bank_tx")]);
    const bal = (a) => +a.opening_balance + sum(tx.filter((t) => t.account_id === a.id), (t) => +t.amount);
    const total = sum(acc, bal), list = tx.filter((t) => !st.account || t.account_id === st.account).sort((a, b) => b.date.localeCompare(a.date));
    const m3 = ymAdd(ym(new Date()), -2), recent = tx.filter((t) => t.date.slice(0, 7) >= m3);
    const inn = sum(recent.filter((t) => t.amount > 0), (t) => +t.amount), out = -sum(recent.filter((t) => t.amount < 0), (t) => +t.amount), burn = (out - inn) / 3;
    const byCat = {}; for (const t of recent.filter((t) => t.amount < 0)) byCat[t.category || "Autre"] = (byCat[t.category || "Autre"] || 0) - t.amount;
    return `<div class="grid">${K(eur(total), "de trésorerie, tous comptes")}${acc.map((a) => `<div class="card"><div class="kpi">${eur(bal(a))}</div><div>${esc(a.name)}${a.bank ? " · " + esc(a.bank) : ""}</div><button class="btn ghost sm" style="margin-top:12px" data-facc="${esc(a.id)}">Modifier</button></div>`).join("")}<div class="card" style="display:grid;place-items:center"><button class="btn ghost" data-faccnew="1">+ Ajouter un compte</button></div></div>
    <div class="two" style="margin-top:24px"><div><div class="bar"><h3>Opérations</h3><select id="faccSel" style="max-width:220px;margin-left:auto"><option value="">Tous les comptes</option>${acc.map((a) => `<option value="${esc(a.id)}" ${a.id === st.account ? "selected" : ""}>${esc(a.name)}</option>`).join("")}</select><button class="btn ghost sm" data-ftxnew="1">+ Opération</button><button class="btn ghost sm" data-fimport="1">Importer un relevé</button></div>
    ${list.length ? `<table class="stack ftable"><thead><tr><th>Date</th><th>Libellé</th><th>Catégorie</th><th class="r">Montant</th><th></th></tr></thead><tbody>${list.slice(0, 80).map((t) => `<tr><td>${new Date(t.date + "T12:00").toLocaleDateString("fr-FR")}</td><td>${esc(t.label)}</td><td>${esc(t.category || "")}</td><td class="r ${t.amount < 0 ? "neg" : "pos"}">${eur(+t.amount)}</td><td><button class="btn ghost sm" data-ftx="${esc(t.id)}">Modifier</button></td></tr>`).join("")}</tbody></table>` : '<p class="muted">Aucune opération. Ajoute-en ou importe le relevé CSV de ta banque.</p>'}</div>
    <div><div class="card"><h3>3 derniers mois</h3><div class="fbar"><span>Entrées</span><div></div><strong class="pos">${eur(inn)}</strong></div><div class="fbar"><span>Sorties</span><div></div><strong class="neg">${eur(-out)}</strong></div>${burn > 0 ? `<p class="note">Les sorties dépassent les entrées de ${eur(burn)} par mois${total > 0 ? ` : environ ${Math.floor(total / burn)} mois de trésorerie devant toi` : ""}.</p>` : '<p class="note">Les entrées couvrent les sorties.</p>'}</div>
    <div class="card" style="margin-top:16px"><h3 style="margin-bottom:8px">Sorties par catégorie</h3>${barsHTML(Object.entries(byCat).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([l, v]) => ({ l, v })))}</div></div></div>`;
  }
  const guessCat = (l, amt) => { const s = l.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""); const r = [["stripe", amt > 0 ? "Virements Stripe" : "Frais bancaires"], ["loyer", "Loyer du local"], ["lagree", "Licence et formation Lagree"], ["edf", "Énergie et eau"], ["engie", "Énergie et eau"], ["eau", "Énergie et eau"], ["orange", "Logiciels et abonnements"], ["free", "Logiciels et abonnements"], ["sfr", "Logiciels et abonnements"], ["assur", "Assurance RC pro et locaux"], ["axa", "Assurance RC pro et locaux"], ["maif", "Assurance RC pro et locaux"], ["urssaf", "Salaires fixes et charges"], ["salaire", "Salaires fixes et charges"], ["dgfip", "Impôts et taxes"], ["impot", "Impôts et taxes"], ["pret", "Remboursement d'emprunt"], ["echeance", "Remboursement d'emprunt"], ["leasing", "Machines (crédit-bail ou location)"], ["meta", "Marketing et réseaux"], ["facebook", "Marketing et réseaux"], ["google", "Marketing et réseaux"], ["frais", "Frais bancaires"], ["commission", "Frais bancaires"]]; const f = r.find(([k]) => s.includes(k)); return f ? f[1] : amt > 0 ? "Encaissements" : "Autre"; };
  function parseCSV(text) {
    const out = [];
    for (const line of text.split(/\r?\n/)) {
      if (!line.trim()) continue;
      const sep = line.includes(";") ? ";" : line.includes("\t") ? "\t" : ",";
      const c = line.split(sep).map((x) => x.trim().replace(/^"|"$/g, ""));
      const dm = c[0].match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})$/), di = c[0].match(/^(\d{4})-(\d{2})-(\d{2})/);
      if (!dm && !di) continue;
      const date = di ? `${di[1]}-${di[2]}-${di[3]}` : `${dm[3].length === 2 ? "20" + dm[3] : dm[3]}-${pad(dm[2])}-${pad(dm[1])}`;
      const amount = c.length >= 4 && (c[2] === "" || c[3] === "") ? (c[3] !== "" ? num(c[3]) : -Math.abs(num(c[2]))) : num(c[c.length - 1]);
      if (amount) out.push({ date, label: c[1] || "", amount, category: guessCat(c[1] || "", amount) });
    }
    return out;
  }

  /* ----- Prévisionnel d'un studio ----- */
  async function vPrev() {
    const [saved, ex, d] = await Promise.all([store.getKV("forecast"), store.list("expenses"), data()]);
    const h = { ...DEFAULT_FORECAST, ...(saved || {}) };
    if (!saved && d.packs.length) { const real = d.packs.filter((p) => !p.intro); if (real.length) h.creditValue = Math.round(sum(real, (p) => p.price) / sum(real, (p) => p.credits)); }
    const f = computeForecast(h, ex), years = {};
    for (const r of f.rows) { const y = r.m.slice(0, 4), a = (years[y] ??= { n: 0, rev: 0, fees: 0, coach: 0, fixed: 0, ebe: 0, amort: 0, interest: 0, result: 0, cash: 0, members: 0 }); a.n++; for (const k of ["rev", "fees", "coach", "fixed", "ebe", "amort", "interest", "result"]) a[k] += r[k]; a.cash = r.cash; a.members = r.members; }
    const minCash = Math.min(...f.rows.map((r) => r.cash)), firstPos = f.rows.find((r) => r.ebe - r.loan > 0), last = f.rows.at(-1) || {};
    const inp = (k, l, step = 1, suf = "") => `<div><label for="fh_${k}">${l}${suf ? " (" + suf + ")" : ""}</label><input id="fh_${k}" type="number" step="${step}" value="${h[k]}"></div>`;
    const Y = Object.entries(years), line = (l, k, sub) => `<tr class="${sub ? "sub" : ""}"><td>${l}</td>${Y.map(([, a]) => `<td class="r ${a[k] < 0 ? "neg" : ""}">${eur(a[k])}</td>`).join("")}</tr>`;
    return `<p class="explain">Le modèle part de ta capacité : ${h.machines} machines × ${h.classesPerWeek} séances par semaine = ${Math.round(f.capM)} places par mois. Le remplissage monte de ${h.fillStart} % à ${h.fillTarget} % en ${h.rampMonths} mois. Chaque place rapporte un mélange de séances à l'unité et de séances de pack. Tous les montants sont HT, TVA à ${dec(h.vat, 1)} %.</p>
    <div class="grid">${K(pct(f.breakEvenFill), "de remplissage pour payer charges, coachs et emprunt")}${K(Math.ceil(f.breakEvenMembers) || "–", `membres actifs nécessaires (à ${h.visitsPerMember} séances par mois)`)}${K(firstPos ? mLabel(firstPos.m, true) : "Pas sur la période", "premier mois où le studio dégage du cash")}${K(eur(minCash), minCash < 0 ? "point bas de trésorerie : il manque de l'argent au départ" : "point bas de trésorerie", minCash < 0 ? "neg" : "")}</div>
    <div class="card" style="margin-top:22px"><h3 style="margin-bottom:8px">Excédent brut du mois et trésorerie</h3>${comboSVG(f.rows.map((r) => ({ m: r.m, a: r.ebe, b: r.cash })), "a", "b", ["Excédent brut d'exploitation", "Trésorerie"])}</div>
    <div class="scroll" style="margin-top:22px"><table class="ftable"><thead><tr><th>Compte de résultat prévisionnel</th>${Y.map(([y, a]) => `<th class="r">${y}${a.n < 12 ? ` (${a.n} mois)` : ""}</th>`).join("")}</tr></thead><tbody>
    ${line("Chiffre d'affaires HT", "rev", true)}${line("Commissions Stripe", "fees")}${line("Coachs", "coach")}${line("Charges fixes", "fixed")}${line("Excédent brut d'exploitation", "ebe", true)}${line("Amortissement machines et travaux", "amort")}${line("Intérêts d'emprunt", "interest")}${line("Résultat avant impôt", "result", true)}${line("Trésorerie en fin d'année", "cash", true)}
    <tr><td>Membres actifs en fin d'année</td>${Y.map(([, a]) => `<td class="r">${Math.round(a.members)}</td>`).join("")}</tr></tbody></table></div>
    <form id="fhypF" class="card" style="margin-top:22px"><h3>Capacité et remplissage</h3><div class="hyp"><div><label for="fh_start">Ouverture</label><input id="fh_start" type="month" value="${h.start}"></div>${inp("months", "Durée", 1, "mois")}${inp("machines", "Megaformers")}${inp("classesPerWeek", "Séances par semaine")}${inp("fillStart", "Remplissage à l'ouverture", 1, "%")}${inp("fillTarget", "Remplissage de croisière", 1, "%")}${inp("rampMonths", "Mois pour y arriver")}${inp("visitsPerMember", "Séances par membre et par mois", 0.5)}</div>
    <h3 class="sect">Prix</h3><div class="hyp">${inp("shareSingle", "Part des places vendues à l'unité", 1, "%")}${inp("priceSingle", "Prix séance à l'unité", 0.5, "€ TTC")}${inp("creditValue", "Valeur d'une séance de pack", 0.5, "€ TTC")}${inp("priceGrowth", "Hausse des prix par an", 0.5, "%")}<div><label for="fh_vat">TVA</label><select id="fh_vat">${[[20, "20 %"], [8.5, "8,5 % (DOM)"], [0, "0 %"]].map(([v, l]) => `<option value="${v}" ${+h.vat === v ? "selected" : ""}>${l}</option>`).join("")}</select></div>${inp("stripePct", "Commission Stripe", 0.1, "%")}</div>
    <h3 class="sect">Coachs</h3><div class="hyp">${inp("coachBase", "Fixe par séance", 1, "€")}${inp("coachHead", "Prime par client", 0.5, "€")}</div>
    <h3 class="sect">Investissement de départ</h3><div class="hyp">${inp("machinePrice", "Prix d'une Megaformer", 100, "€ HT")}${inp("works", "Travaux et aménagement", 500, "€ HT")}${inp("licence", "Licence et formation", 500, "€ HT")}${inp("otherInvest", "Autres (son, déco, dépôt de garantie)", 500, "€")}${inp("amortYears", "Amortissement", 1, "ans")}</div>
    <p class="note">Total à financer : ${eur(f.invest)}. Mets tes devis réels : les montants par défaut sont à zéro exprès.</p>
    <h3 class="sect">Financement</h3><div class="hyp">${inp("equity", "Apport", 500, "€")}${inp("loanAmount", "Emprunt", 500, "€")}${inp("loanRate", "Taux", 0.05, "%")}${inp("loanYears", "Durée", 1, "ans")}</div><p class="note">Mensualité : ${eur(f.pay)}.</p>
    <h3 class="sect">Charges fixes</h3><label class="opt"><input type="checkbox" id="fh_useExpenses" ${h.useExpenses ? "checked" : ""}> Reprendre les charges récurrentes de l'onglet Charges (${eur(fixedMonthly(ex, ym(new Date())))} par mois aujourd'hui)</label><div class="hyp">${inp("extraFixed", "Charges fixes en plus par mois", 10, "€")}</div>
    <div class="bar" style="margin-top:18px"><button class="btn hot">Recalculer</button><button type="button" class="btn ghost" data-fprevreset="1">Revenir aux valeurs de départ</button></div></form>`;
  }

  async function render(tab) { return { pilotage: vPilotage, creneaux: vCreneaux, membres: vMembres, resultat: vResultat, charges: vCharges, banque: vBanque, prev: vPrev }[tab](); }

  const fv = (id) => document.getElementById(id)?.value ?? "";
  async function onClick(t) {
    const d = t.dataset;
    if (d.fperiod) { st.period = +d.fperiod; ui.rerender(); return true; }
    if (d.fnew) { expenseForm(null); return true; }
    if (d.fexp) { expenseForm((await store.list("expenses")).find((e) => e.id === d.fexp)); return true; }
    if (d.fsave) { const f = document.getElementById("fexpF"); if (!f.reportValidity()) return true; await store.put("expenses", { id: f.dataset.id || uid(), label: fv("fx_label").trim(), category: fv("fx_cat"), amount: num(fv("fx_amt")), recurrence: fv("fx_rec"), date: fv("fx_date"), end_date: fv("fx_end") || null, note: fv("fx_note") }, !f.dataset.id); ui.close(); ui.toast("Charge enregistrée"); ui.rerender(); return true; }
    if (d.fdel) { if (d.sure !== "1") { d.sure = "1"; t.textContent = "Confirmer la suppression"; return true; } await store.del("expenses", d.fdel); ui.close(); ui.rerender(); return true; }
    if (d.fprevreset) { await store.setKV("forecast", null); ui.rerender(); return true; }
    if (d.faccnew || d.facc) {
      const a = d.facc ? (await store.list("accounts")).find((x) => x.id === d.facc) : { name: "", bank: "", opening_balance: 0, opening_date: today() };
      ui.open(`<div class="dh"><h2>${d.facc ? "Modifier le compte" : "Nouveau compte"}</h2></div><div class="db"><form id="faccF" data-id="${d.facc ? esc(a.id) : ""}"><label for="fa_name">Nom</label><input id="fa_name" required value="${esc(a.name)}" placeholder="Ex. Compte courant pro"><label for="fa_bank">Banque</label><input id="fa_bank" value="${esc(a.bank || "")}"><div class="row2"><div><label for="fa_bal">Solde de départ (€)</label><input id="fa_bal" type="number" step="0.01" value="${a.opening_balance}"></div><div><label for="fa_date">Au</label><input id="fa_date" type="date" value="${a.opening_date}"></div></div></form></div><div class="df">${d.facc ? `<button class="btn ghost" data-faccdel="${esc(a.id)}" style="margin-right:auto">Supprimer</button>` : ""}<button class="btn ghost" data-close>Annuler</button><button class="btn hot" data-faccsave="1">Enregistrer</button></div>`);
      return true;
    }
    if (d.faccsave) { const f = document.getElementById("faccF"); if (!f.reportValidity()) return true; await store.put("accounts", { id: f.dataset.id || uid(), name: fv("fa_name").trim(), bank: fv("fa_bank").trim(), opening_balance: num(fv("fa_bal")), opening_date: fv("fa_date") || today() }, !f.dataset.id); ui.close(); ui.rerender(); return true; }
    if (d.faccdel) { if (d.sure !== "1") { d.sure = "1"; t.textContent = "Supprimer avec ses opérations"; return true; } for (const x of (await store.list("bank_tx")).filter((x) => x.account_id === d.faccdel)) await store.del("bank_tx", x.id); await store.del("accounts", d.faccdel); ui.close(); ui.rerender(); return true; }
    if (d.ftxnew || d.ftx) {
      const acc = await store.list("accounts"); if (!acc.length) { ui.toast("Crée d'abord un compte"); return true; }
      const x = d.ftx ? (await store.list("bank_tx")).find((y) => y.id === d.ftx) : { date: today(), label: "", amount: "", category: "Autre", account_id: st.account || acc[0].id };
      ui.open(`<div class="dh"><h2>${d.ftx ? "Modifier l'opération" : "Nouvelle opération"}</h2></div><div class="db"><form id="ftxF" data-id="${d.ftx ? esc(x.id) : ""}"><div class="row2"><div><label for="ft_acc">Compte</label><select id="ft_acc">${acc.map((a) => `<option value="${esc(a.id)}" ${a.id === x.account_id ? "selected" : ""}>${esc(a.name)}</option>`).join("")}</select></div><div><label for="ft_date">Date</label><input id="ft_date" type="date" required value="${x.date}"></div></div><label for="ft_label">Libellé</label><input id="ft_label" required value="${esc(x.label)}"><div class="row2"><div><label for="ft_amt">Montant (€, négatif = sortie)</label><input id="ft_amt" type="number" step="0.01" required value="${x.amount}"></div><div><label for="ft_cat">Catégorie</label><select id="ft_cat">${["Encaissements", "Virements Stripe", ...CATS].map((c) => `<option ${c === x.category ? "selected" : ""}>${c}</option>`).join("")}</select></div></div></form></div><div class="df">${d.ftx ? `<button class="btn ghost" data-ftxdel="${esc(x.id)}" style="margin-right:auto">Supprimer</button>` : ""}<button class="btn ghost" data-close>Annuler</button><button class="btn hot" data-ftxsave="1">Enregistrer</button></div>`);
      return true;
    }
    if (d.ftxsave) { const f = document.getElementById("ftxF"); if (!f.reportValidity()) return true; await store.put("bank_tx", { id: f.dataset.id || uid(), account_id: fv("ft_acc"), date: fv("ft_date"), label: fv("ft_label").trim(), amount: num(fv("ft_amt")), category: fv("ft_cat") }, !f.dataset.id); ui.close(); ui.rerender(); return true; }
    if (d.ftxdel) { await store.del("bank_tx", d.ftxdel); ui.close(); ui.rerender(); return true; }
    if (d.fimport) {
      const acc = await store.list("accounts"); if (!acc.length) { ui.toast("Crée d'abord un compte"); return true; }
      ui.open(`<div class="dh"><h2>Importer un relevé</h2></div><div class="db"><p style="margin-top:0">Exporte tes opérations en CSV depuis ton espace bancaire, puis choisis le fichier ou colle son contenu. Formats lus : <em>date;libellé;montant</em> ou <em>date;libellé;débit;crédit</em>. Les doublons sont ignorés.</p><label for="fi_acc">Compte</label><select id="fi_acc">${acc.map((a) => `<option value="${esc(a.id)}">${esc(a.name)}</option>`).join("")}</select><label for="fi_file">Fichier CSV</label><input id="fi_file" type="file" accept=".csv,.txt"><label for="fi_txt">Ou colle les lignes</label><textarea id="fi_txt" rows="6" placeholder="05/12/2026;PRLV EDF;-182,40"></textarea><p class="note" id="fi_prev"></p></div><div class="df"><button class="btn ghost" data-close>Annuler</button><button class="btn hot" data-fimpgo="1">Importer</button></div>`);
      return true;
    }
    if (d.fimpgo) {
      const rows = parseCSV(fv("fi_txt")), acc = fv("fi_acc"), ex = await store.list("bank_tx"), key = (r) => r.date + "|" + r.amount + "|" + r.label;
      const seen = new Set(ex.filter((x) => x.account_id === acc).map(key)); let n = 0;
      for (const r of rows) if (!seen.has(key(r))) { await store.put("bank_tx", { id: uid(), account_id: acc, ...r }, true); seen.add(key(r)); n++; }
      ui.close(); ui.toast(`${n} opération${n > 1 ? "s" : ""} importée${n > 1 ? "s" : ""}${rows.length - n ? `, ${rows.length - n} déjà présente${rows.length - n > 1 ? "s" : ""}` : ""}`); ui.rerender(); return true;
    }
    return false;
  }
  async function onSubmit(f) {
    if (f.id === "fhypF") {
      const h = { ...DEFAULT_FORECAST };
      for (const k of Object.keys(h)) { const el = document.getElementById("fh_" + k); if (!el) continue; h[k] = el.type === "checkbox" ? el.checked : el.type === "month" ? el.value || h[k] : num(el.value); }
      h.months = Math.min(120, Math.max(1, Math.round(h.months))); h.visitsPerMember = Math.max(0.5, h.visitsPerMember); h.machines = Math.max(1, h.machines);
      await store.setKV("forecast", h); ui.toast("Prévisionnel recalculé"); ui.rerender(); return true;
    }
    if (f.id === "fstudioF") {
      await store.setKV("studio", { vat: num(fv("fs_vat")), stripePct: num(fv("fs_stripePct")), stripeFix: num(fv("fs_stripeFix")), coachBase: num(fv("fs_coachBase")), coachHead: num(fv("fs_coachHead")) });
      ui.toast("Paramètres enregistrés"); ui.rerender(); return true;
    }
    return false;
  }
  function onChange(e) {
    if (e.target.id === "faccSel") { st.account = e.target.value; ui.rerender(); return true; }
    if (e.target.id === "fi_file" && e.target.files[0]) { e.target.files[0].text().then((t) => { document.getElementById("fi_txt").value = t; document.getElementById("fi_prev").textContent = parseCSV(t).length + " opérations reconnues"; }); return true; }
    return false;
  }
  function onInput(e) { if (e.target.id === "fi_txt") { document.getElementById("fi_prev").textContent = parseCSV(e.target.value).length + " opérations reconnues"; return true; } return false; }
  return { tabs, render, onClick, onSubmit, onChange, onInput, parseCSV };
}
