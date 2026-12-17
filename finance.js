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

export const CATS = ["Loyer du local", "Charges locatives", "Licence et formation Lagree", "Machines (crédit-bail ou location)", "Machines (achat)", "Entretien des machines", "Énergie et eau", "Assurance RC pro et locaux", "Ménage et linge", "Logiciels et abonnements", "Marketing et réseaux", "Comptable et juridique", "Salaires fixes et charges", "Frais bancaires", "Remboursement d'emprunt", "Impôts et taxes", "Travaux et aménagement", "Matériel et déco", "Autre"];
const REC = { once: "Ponctuelle", monthly: "Mensuelle", quarterly: "Trimestrielle", yearly: "Annuelle" };

// Paramètres économiques du studio (modifiables dans Charges)
export const DEFAULT_STUDIO = { vat: 20, stripePct: 1.5, stripeFix: 0.25 };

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
function analyse(d, P, from, to, future = false, share = 0) {
  const packPays = d.payments.filter((p) => p.kind === "pack" && p.credits);
  const creditValue = sum(packPays, (p) => p.credits) ? sum(packPays, (p) => p.amount) / sum(packPays, (p) => p.credits) : (d.packs.length ? sum(d.packs, (p) => p.price) / sum(d.packs, (p) => p.credits) : 0);
  const ht = (ttc) => ttc / (1 + P.vat / 100);
  const cls = d.classes.filter((c) => c.start >= from && c.start < to && (future || c.start < new Date()));
  const bk = groupBy(d.bookings.filter((b) => b.status === "booked"), (b) => b.classId);
  const rows = cls.map((c) => {
    const att = bk[c.id] || [];
    const ttc = sum(att, (b) => (b.paidWith === "credit" ? creditValue : c.price));
    const fees = sum(att, (b) => (b.paidWith === "studio" ? 0 : (b.paidWith === "credit" ? creditValue : c.price) * P.stripePct / 100)) + att.filter((b) => b.paidWith === "card").length * P.stripeFix;
    const rev = ht(ttc);
    return { c, n: att.length, rev, fees, margin: rev - fees - share, noShow: att.filter((b) => !b.checkin).length };
  });
  const seatsAvail = sum(cls, (c) => c.cap), seatsSold = sum(rows, (r) => r.n);
  return { rows, creditValue, seatsAvail, seatsSold, rev: sum(rows, (r) => r.rev), fees: sum(rows, (r) => r.fees), margin: sum(rows, (r) => r.margin), ht };
}

/* ===================== Prévisionnel ===================== */
export const DEFAULT_FORECAST = {
  start: ym(new Date()), months: 36,
  machines: 10, classesPerWeek: 20, fillStart: 30, fillTarget: 70, rampMonths: 12, visitsPerMember: 6,
  shareSingle: 25, priceSingle: 32, creditValue: 27, priceGrowth: 2,
  ownerPay: 0, stripePct: 1.5, vat: 20,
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
    const owner = h.ownerPay || 0;
    const fixed = (h.useExpenses ? fixedMonthly(expenses, m) : 0) + h.extraFixed;
    const ebe = rev - fees - owner - fixed;
    const amort = h.amortYears ? (h.machines * h.machinePrice + h.works) / (h.amortYears * 12) : 0;
    const interest = debt > 0 ? (debt * h.loanRate) / 1200 : 0;
    const loan = debt > 0 ? Math.min(pay, debt + interest) : 0;
    debt = Math.max(0, debt - (loan - interest));
    cash += ebe - loan;
    rows.push({ m, fill, seats, members: seats / h.visitsPerMember, rev, fees, owner, fixed, ebe, amort, interest, result: ebe - amort - interest, loan, cash, seatTTC });
  }
  // Point mort : remplissage où l'EBE couvre aussi le remboursement d'emprunt
  const r0 = rows[Math.min(rows.length - 1, Math.max(0, Math.round(h.rampMonths)))] || rows[0] || {};
  const seatHT = (r0.seatTTC || 0) / (1 + h.vat / 100), seatNet = seatHT - (r0.seatTTC || 0) * h.stripePct / 100;
  const needSeats = seatNet > 0 ? ((h.ownerPay || 0) + (r0.fixed || 0) + pay) / seatNet : NaN;
  return { rows, invest, pay, classesM, capM, breakEvenFill: needSeats / capM, breakEvenMembers: needSeats / h.visitsPerMember, seatHT };
}

/* ===================== Graphiques ===================== */
// Une seule série : bleu ardoise (--d1). Négatif : terre cuite (--dneg). Paire validée daltonisme, clair et sombre.
// Survol : chaque marque porte data-tip, lu par l'infobulle commune (.ctip) installée plus bas.
const tick = (lo, hi, n = 4) => {
  const span = hi - lo || 1, raw = span / n, mag = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((s) => span / s <= n) || 10 * mag;
  const out = []; for (let v = Math.floor(lo / step) * step; v - step < hi - 1e-9; v += step) out.push(+v.toFixed(10));
  return out;
};
const kEur = (v) => (Math.abs(v) >= 10000 ? dec(v / 1000, 0) + " k€" : Math.abs(v) >= 1000 ? dec(v / 1000, 1).replace(",0", "") + " k€" : Math.round(v) + " €");
const tipA = (t) => `data-tip="${esc(t)}"`;

// Barres horizontales : une valeur par ligne (catégories, répartition).
export function barsHTML(items, fmt = eur) {
  const mx = Math.max(1e-9, ...items.map((i) => Math.abs(i.v)));
  return `<div class="hbars">${items.map((i) => `<div class="hbar" ${tipA(i.l + " : " + fmt(i.v))}><span>${esc(i.l)}</span><div class="track"><i style="width:${Math.max(0.8, (Math.abs(i.v) / mx) * 100)}%;${i.v < 0 ? "background:var(--dneg)" : ""}"></i></div><strong>${fmt(i.v)}</strong></div>`).join("")}</div>`;
}

// Courbe : évolution d'une seule mesure, avec une ligne de référence facultative (objectif, point mort).
function lineSVG(pts, { fmt = eur, axis = kEur, lo, hi, ref, label = "", W = 560 } = {}) {
  if (!pts.length) return '<p class="muted">Pas encore de données.</p>';
  const H = W > 700 ? 260 : 270, P = { l: 50, r: 84, t: 16, b: 30 }, vals = pts.map((p) => p.v).filter(isFinite);
  lo = lo ?? Math.min(0, ...vals); hi = hi ?? Math.max(...vals, ref?.v ?? -Infinity) * 1.08;
  const T = tick(lo, hi); lo = Math.min(lo, T[0]); hi = Math.max(hi, T.at(-1));
  const x = (i) => P.l + (pts.length === 1 ? 0 : (i / (pts.length - 1)) * (W - P.l - P.r)), y = (v) => P.t + ((hi - v) / (hi - lo || 1)) * (H - P.t - P.b);
  const d = pts.map((p, i) => (i ? "L" : "M") + x(i).toFixed(1) + " " + y(p.v).toFixed(1)).join("");
  const step = (W - P.l - P.r) / Math.max(1, pts.length - 1), every = Math.ceil(pts.length / (W > 700 ? 9 : 6)), last = pts.at(-1);
  return `<svg class="fchart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">
  ${T.map((v) => `<line x1="${P.l}" x2="${W - P.r}" y1="${y(v)}" y2="${y(v)}" class="gl"/><text x="${P.l - 10}" y="${y(v) + 4}" text-anchor="end">${axis(v)}</text>`).join("")}
  <line x1="${P.l}" x2="${W - P.r}" y1="${y(Math.max(lo, 0))}" y2="${y(Math.max(lo, 0))}" class="ax"/>
  <path d="${d}L${x(pts.length - 1).toFixed(1)} ${y(Math.max(lo, 0))}L${P.l} ${y(Math.max(lo, 0))}Z" class="area"/>
  ${ref ? `<line x1="${P.l}" x2="${W - P.r}" y1="${y(ref.v)}" y2="${y(ref.v)}" class="ref"/><text x="${W - P.r + 8}" y="${y(ref.v) - 3}" class="lab">${esc(ref.l)}</text><text x="${W - P.r + 8}" y="${y(ref.v) + 13}" class="lab b">${fmt(ref.v)}</text>` : ""}
  <path d="${d}" class="ln"/>
  <circle cx="${x(pts.length - 1)}" cy="${y(last.v)}" r="4.5" class="dot"/>
  <text x="${x(pts.length - 1) + 10}" y="${y(last.v) + 4}" class="lab b">${fmt(last.v)}</text>
  ${pts.map((p, i) => (i % every === 0 || i === pts.length - 1) && !(i !== pts.length - 1 && pts.length - 1 - i < every) ? `<text x="${x(i)}" y="${H - 8}" text-anchor="middle" class="xl ${(i / every) % 2 ? "odd" : ""}">${esc(p.l)}</text>` : "").join("")}
  ${pts.map((p, i) => `<g class="hit" ${tipA((p.tip || p.l) + " · " + fmt(p.v))}><rect x="${x(i) - step / 2}" y="${P.t}" width="${Math.max(step, 8)}" height="${H - P.t - P.b}"/><line x1="${x(i)}" x2="${x(i)}" y1="${P.t}" y2="${H - P.b}" class="xh"/><circle cx="${x(i)}" cy="${y(p.v)}" r="4.5" class="hd"/></g>`).join("")}
  </svg>`;
}

// Colonnes : une valeur par période. Coins arrondis côté valeur, carrés sur la ligne de base.
function colSVG(items, { fmt = eur, axis = kEur, label = "", line, lineLabel, W = 560 } = {}) {
  if (!items.length) return '<p class="muted">Pas encore de données.</p>';
  const H = W > 700 ? 260 : 270, P = { l: 50, r: 12, t: 24, b: 30 };
  const vals = items.flatMap((i) => [i.v, line ? i[line] : 0]).filter(isFinite);
  const T = tick(Math.min(0, ...vals), (Math.max(0, ...vals) || 1) * 1.05), lo = T[0], hi = T.at(-1);
  const bw = (W - P.l - P.r) / items.length, w = Math.min(24, bw * 0.62), y = (v) => P.t + ((hi - v) / (hi - lo || 1)) * (H - P.t - P.b), y0 = y(0);
  const col = (cx, v) => { const top = y(v), r = Math.min(4, Math.abs(y0 - top) / 2), l = cx - w / 2, R = cx + w / 2;
    return v >= 0 ? `M${l} ${y0}V${top + r}Q${l} ${top} ${l + r} ${top}H${R - r}Q${R} ${top} ${R} ${top + r}V${y0}Z` : `M${l} ${y0}V${top - r}Q${l} ${top} ${l + r} ${top}H${R - r}Q${R} ${top} ${R} ${top - r}V${y0}Z`; };
  const every = Math.ceil(items.length / (W > 700 ? 12 : 6)), mxI = items.reduce((m, it, i) => (it.v > items[m].v ? i : m), 0), lastI = items.length - 1;
  const mnI = items.reduce((m, it, i) => (it.v < items[m].v ? i : m), 0), marks = [...new Set([mxI, lastI, ...(items[mnI].v < 0 ? [mnI] : [])])], anyNeg = items.some((it) => it.v < 0);
  const cx = (i) => P.l + i * bw + bw / 2;
  return `<svg class="fchart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">
  ${T.map((v) => `<line x1="${P.l}" x2="${W - P.r}" y1="${y(v)}" y2="${y(v)}" class="gl"/><text x="${P.l - 10}" y="${y(v) + 4}" text-anchor="end">${axis(v)}</text>`).join("")}
  ${items.map((it, i) => `<path d="${col(cx(i), it.v)}" class="${it.v < 0 ? "cneg" : "col"}"/>`).join("")}
  <line x1="${P.l}" x2="${W - P.r}" y1="${y0}" y2="${y0}" class="ax"/>
  ${line ? `<path d="${items.map((it, i) => (i ? "L" : "M") + cx(i).toFixed(1) + " " + y(it[line]).toFixed(1)).join("")}" class="ln ink"/>${items.map((it, i) => `<circle cx="${cx(i)}" cy="${y(it[line])}" r="4" class="dot ink"/>`).join("")}` : ""}
  ${marks.map((i) => `<text x="${cx(i)}" y="${items[i].v >= 0 ? y(items[i].v) - 7 : y(items[i].v) + 15}" text-anchor="middle" class="lab b">${axis(items[i].v)}</text>`).join("")}
  ${items.map((it, i) => (i % every === 0 ? `<text x="${cx(i)}" y="${H - 8}" text-anchor="middle" class="xl ${(i / every) % 2 ? "odd" : ""}">${esc(it.l)}</text>` : "")).join("")}
  ${items.map((it, i) => `<g class="hit" ${tipA((it.tip || it.l) + " · " + fmt(it.v) + (line ? " · " + lineLabel + " " + fmt(it[line]) : ""))}><rect x="${P.l + i * bw}" y="${P.t}" width="${bw}" height="${H - P.t - P.b}"/></g>`).join("")}
  </svg>${line || anyNeg ? `<div class="legend2"><span><i class="sw"></i>${esc(line ? label.split(" et ")[0] : "Positif")}</span>${anyNeg ? '<span><i class="sw" style="background:var(--dneg)"></i>Négatif</span>' : ""}${line ? `<span><i class="sw ln2"></i>${esc(lineLabel)}</span>` : ""}</div>` : ""}`;
}

// Carte de chaleur : une couleur (bleu) du clair au foncé, la valeur écrite dans la case.
const heatCell = (r, txt, tip) => r == null ? '<td class="c"></td>' : `<td ${tipA(tip)} class="c ${r > 0.6 ? "hi" : ""}" style="background:color-mix(in srgb,var(--heat) ${Math.round(r > 0.6 ? 78 + (Math.min(1, r) - 0.6) * 55 : 6 + r * 73)}%,var(--card))">${txt}</td>`;

// Infobulle commune à tous les graphiques
if (typeof document !== "undefined" && !window.__ctip) {
  window.__ctip = true;
  const tip = document.createElement("div"); tip.className = "ctip"; tip.setAttribute("role", "status");
  document.addEventListener("pointermove", (e) => {
    const t = e.target.closest?.("[data-tip]");
    if (!t) { tip.style.display = "none"; return; }
    if (!tip.isConnected) document.body.append(tip);
    tip.textContent = t.dataset.tip; tip.style.display = "block";
    const w = tip.offsetWidth, x = Math.min(window.innerWidth - w - 8, e.clientX + 14), yy = e.clientY - tip.offsetHeight - 12;
    tip.style.left = Math.max(8, x) + "px"; tip.style.top = (yy < 8 ? e.clientY + 18 : yy) + "px";
  });
}

export const CSS = `.fbar{display:grid;grid-template-columns:minmax(0,12em) minmax(0,1fr) 7em;gap:12px;align-items:center;margin:8px 0}.fbar strong{text-align:right;font-weight:600}
.hbars{display:grid;gap:10px}.hbar{display:grid;grid-template-columns:minmax(0,9.5em) minmax(0,1fr) auto;gap:12px;align-items:center;font-size:15px}
.hbar .track{height:10px;border-radius:5px;background:var(--grid);overflow:hidden}.hbar .track i{display:block;height:100%;border-radius:5px;background:var(--d1)}
.hbar strong{font-weight:600;font-variant-numeric:tabular-nums;text-align:right;min-width:5.5em}
@media(max-width:600px){.hbar{grid-template-columns:minmax(0,1fr) auto}.hbar .track{grid-column:1/-1;grid-row:2}}
.fchart{width:100%;height:auto;display:block;overflow:visible}.fchart text{fill:var(--mut);font-size:13px;font-family:var(--sans)}
.fchart .gl{stroke:var(--grid);stroke-width:1}.fchart .ax{stroke:var(--axis);stroke-width:1}
.fchart .ln{fill:none;stroke:var(--d1);stroke-width:2.5;stroke-linejoin:round;stroke-linecap:round}.fchart .ln.ink{stroke:var(--ink);stroke-width:2}
.fchart .area{fill:var(--d1);opacity:.1}.fchart .col{fill:var(--d1)}.fchart .cneg{fill:var(--dneg)}
.fchart .dot{fill:var(--d1);stroke:var(--card);stroke-width:2}.fchart .dot.ink{fill:var(--ink)}
.fchart .ref{stroke:var(--mut);stroke-width:1.5;stroke-dasharray:6 4}
.fchart .lab{fill:var(--ink);font-size:13px}.fchart .lab.b{font-weight:600}
.fchart .hit rect{fill:transparent}.fchart .hit .xh{stroke:var(--axis);stroke-width:1;opacity:0}.fchart .hit .hd{fill:var(--d1);stroke:var(--card);stroke-width:2;opacity:0}
.fchart .hit:hover .xh,.fchart .hit:hover .hd{opacity:1}.fchart .hit:hover rect{fill:color-mix(in srgb,var(--ink) 4%,transparent)}
@media(max-width:600px){.fchart text{font-size:21px}.fchart .lab{font-size:21px}.fchart .xl.odd{display:none}}
.ctip{position:fixed;z-index:20;display:none;pointer-events:none;background:var(--ink);color:var(--bg);font-size:14px;font-weight:500;padding:7px 12px;border-radius:6px;max-width:280px;box-shadow:0 8px 24px #0003}
.legend2{display:flex;gap:18px;flex-wrap:wrap;font-size:14px;color:var(--mut);margin-top:6px}.legend2 span{display:inline-flex;align-items:center;gap:7px}
.sw{display:inline-block;width:14px;height:14px;border-radius:3px;background:var(--d1);vertical-align:middle}.sw.ln2{height:3px;border-radius:2px;background:var(--ink)}
.ccard{padding:22px 22px 16px}.ccard h3{margin:0}.ccard .csub{color:var(--mut);font-size:14px;margin:4px 0 14px}
.ftable td.r,.ftable th.r{text-align:right;font-variant-numeric:tabular-nums}.ftable tfoot td{font-weight:600;border-top:1px solid var(--ink)}.ftable tr.sub td{font-weight:600}
.ftable td{font-size:15px}
.heat td.c{text-align:center;font-size:14px;font-weight:500;min-width:52px;border:2px solid var(--bg);border-radius:4px;font-variant-numeric:tabular-nums}
.neg{color:var(--bad)}.pos{color:var(--ok)}
.hyp{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,180px),1fr));gap:0 14px}
.sect{margin:38px 0 14px;font-size:20px}.verdict{font-size:13px;font-weight:600;padding:3px 10px;border-radius:999px;border:1px solid var(--line);white-space:nowrap}
.v-add{border-color:var(--ok);color:var(--ok)}.v-bad{border-color:var(--bad);color:var(--bad)}.v-watch{border-color:var(--warn);color:var(--warn)}
.explain{font-size:15px;color:var(--mut);max-width:76ch;margin:-4px 0 16px;line-height:1.55}
.gauge{padding-top:6px}.gtrack{position:relative;height:16px;border-radius:8px;background:var(--grid)}.gtrack i{display:block;height:100%;border-radius:8px;background:var(--d1)}.gtrack b{position:absolute;top:-6px;bottom:-6px;width:3px;margin-left:-1.5px;background:var(--ink);border-radius:2px}
.glab{display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;margin:12px 0 4px;font-size:15px}.glab strong{font-size:18px}
.heat td.c.hi{color:var(--heat-ink)}
.hmap{border-collapse:separate;border-spacing:0;width:100%}.hmap th{text-align:center;padding:6px 4px;border:0}.hmap tbody th{text-align:right;padding-right:10px;font-variant-numeric:tabular-nums;color:var(--ink);text-transform:none;letter-spacing:0;font-size:14px}.hmap td.c{height:44px;border:3px solid var(--card)}.hmap td.none{background:transparent}
.hscale{display:flex;align-items:center;gap:10px;font-size:13px;color:var(--mut);margin-top:10px}.hscale i{width:160px;height:10px;border-radius:5px;background:linear-gradient(90deg,color-mix(in srgb,var(--heat) 6%,var(--card)),var(--heat))}
.pdates{display:inline-flex;align-items:center;gap:8px;margin-left:auto}.pdates label{margin:0;font-size:14px;color:var(--mut)}.pdates input{width:auto;min-height:36px;padding:4px 10px}
@media(max-width:700px){.pbar{flex-wrap:wrap}.pdates{margin-left:0;width:100%}.pdates input{flex:1;min-width:0}}
.money.g3{grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr))}
.cgrid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,420px),1fr));gap:16px;margin-top:18px}`;

/* ===================== Module ===================== */
export function createFinance({ store, data, ui }) {
  const st = { period: "m", account: "", cFrom: "", cTo: "" };
  const tabs = [["pilotage", "Pilotage"], ["creneaux", "Créneaux"], ["membres", "Membres"], ["resultat", "Résultat"], ["charges", "Charges"], ["banque", "Banque"], ["prev", "Prévisionnel"]];
  const params = async () => ({ ...DEFAULT_STUDIO, ...((await store.getKV("studio")) || {}) });
  const ymdS = (t) => t.getFullYear() + "-" + pad(t.getMonth() + 1) + "-" + pad(t.getDate());
  const periodBar = () => { const R = range();
    return `<div class="bar pbar">${[["d", "Aujourd'hui"], ["w", "Cette semaine"], ["m", "Ce mois"], [365, "12 mois"]].map(([n, l]) => `<button class="btn ${String(n) === String(st.period) ? "" : "ghost"} sm" data-fperiod="${n}">${l}</button>`).join("")}
    <span class="pdates"><label for="fpFrom">Du</label><input type="date" id="fpFrom" value="${ymdS(R.from)}"><label for="fpTo">au</label><input type="date" id="fpTo" value="${ymdS(new Date(+R.to - DAY))}"></span></div>`; };
  // période choisie : aujourd'hui et cette semaine comptent aussi les réservations à venir
  const range = () => {
    const now = new Date(), d0 = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    if (st.period === "d") return { from: d0, to: new Date(+d0 + DAY), future: true, short: "d" };
    if (st.period === "w") { const m = new Date(d0); m.setDate(m.getDate() - ((m.getDay() + 6) % 7)); return { from: m, to: new Date(+m + 7 * DAY), future: true, short: "w" }; }
    if (st.period === "m") { const a = new Date(now.getFullYear(), now.getMonth(), 1); return { from: a, to: new Date(now.getFullYear(), now.getMonth() + 1, 1), future: true, short: "m" }; }
    if (st.period === "c" && st.cFrom && st.cTo) { const a = new Date(st.cFrom + "T00:00"), b = new Date(st.cTo + "T00:00"); const [x, y] = a <= b ? [a, b] : [b, a]; return { from: x, to: new Date(+y + DAY), future: true, short: +y - +x < DAY ? "d" : "c" }; }
    return { from: new Date(d0 - 364 * DAY), to: new Date(+d0 + DAY), future: false };
  };
  // séances données par mois au rythme actuel (4 dernières semaines), pour répartir les charges fixes
  const perMonth = (d) => { const now = new Date(), n = d.classes.filter((c) => c.start < now && c.start >= new Date(now - 28 * DAY)).length; return n ? n * 30.4 / 28 : NaN; };
  const K = (v, l, cls = "") => `<div class="card"><div class="kpi ${cls}">${v}</div><div>${l}</div></div>`;
  const CC = (title, sub, inner, extra = "") => `<div class="card ccard" ${extra}><h3>${title}</h3>${sub ? `<p class="csub">${sub}</p>` : '<div style="height:12px"></div>'}${inner}</div>`;

  /* ----- Pilotage : les chiffres qui font vivre un studio ----- */
  async function vPilotage() {
    const [d, P, ex] = await Promise.all([data(), params(), store.list("expenses")]);
    const now = new Date(), R = range(), from = R.from;
    const fixedM = fixedMonthly(ex, ym(now)), cpm = perMonth(d), share = isFinite(fixedM / cpm) ? fixedM / cpm : 0;
    const A = analyse(d, P, from, R.to, R.future, share);
    const months = (R.to - from) / DAY / 30.4;
    const fill = A.seatsSold / A.seatsAvail;
    const perClass = A.rows.length ? A.margin / A.rows.length : NaN;
    // point mort : places à vendre par mois pour couvrir les charges fixes, au prix moyen actuel
    const seatNet = A.seatsSold ? (A.rev - A.fees) / A.seatsSold : NaN;
    const capM = cpm * (A.rows.length ? A.seatsAvail / A.rows.length : 10);
    const beFill = fixedM / seatNet / capM;
    const creditsOut = sum(d.clients, (c) => c.credits || 0);
    const intro = d.packs.filter((p) => p.intro).map((p) => p.id);
    const introBuyers = d.payments.filter((p) => intro.includes(p.packId) && p.at >= new Date(now - 365 * DAY));
    const converted = introBuyers.filter((ib) => d.payments.some((p) => p.clientId === ib.clientId && p.at > ib.at && p.at - ib.at < 60 * DAY && !intro.includes(p.packId)));
    const packBuys = groupBy(d.payments.filter((p) => p.kind === "pack" && !intro.includes(p.packId)), (p) => p.clientId);
    const renew = Object.values(packBuys).filter((a) => a.length > 1).length / (Object.keys(packBuys).length || NaN);
    const newC = d.clients.filter((c) => c.created >= from && c.created <= now).length;
    const mkt = sum(ex.filter((e) => e.category === "Marketing et réseaux" && e.recurrence !== "once"), monthlyEq) * Math.max(months, 1 / 30.4);
    const wait = sum(d.classes.filter((c) => c.start >= from && c.start < R.to && (R.future || c.start < now)), (c) => c.waiting || 0);
    const wk = (t) => { const x = new Date(t.getFullYear(), t.getMonth(), t.getDate()); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
    const byW = groupBy(A.rows, (r) => +wk(r.c.start));
    const wpts = Object.keys(byW).sort().map((k) => { const rs = byW[k], d0 = new Date(+k); return { l: d0.toLocaleDateString("fr-FR", { day: "numeric", month: "short" }), tip: "Semaine du " + d0.toLocaleDateString("fr-FR", { day: "numeric", month: "long" }), v: sum(rs, (r) => r.n) / sum(rs, (r) => r.c.cap) }; });
    const cur = ym(now), m12 = Array.from({ length: 12 }, (_, i) => ymAdd(cur, i - 11));
    const caM = m12.map((m) => ({ l: mLabel(m), tip: mLabel(m, true), v: sum(d.payments.filter((p) => ym(p.at) === m), (p) => p.amount) / (1 + P.vat / 100) }));
    const inP = d.payments.filter((p) => p.at >= from && p.at < R.to && p.at <= now), kindOf = (p) => (p.kind === "pack" ? (intro.includes(p.packId) ? "Séances découverte" : "Packs de séances") : p.kind === "single" ? "Séances à l'unité" : p.kind === "shop" ? "Boutique" : "Ventes au studio");
    const mix = Object.entries(groupBy(inP, kindOf)).map(([l, a]) => ({ l, v: sum(a, (p) => p.amount) / (1 + P.vat / 100) })).sort((a, b) => b.v - a.v);
    const hm = (t) => pad(t.getHours()) + ":" + pad(t.getMinutes());
    const first = R.short === "d"
      ? CC("Séances du jour", "", A.rows.length ? barsHTML(A.rows.map((r) => ({ l: `${hm(r.c.start)} ${r.c.type}`, v: r.n / r.c.cap })), (v) => pct(v)) + `<p class="note">${A.rows.map((r) => `${hm(r.c.start)} : ${r.n}/${r.c.cap}${r.c.waiting ? ` (+${r.c.waiting} attente)` : ""}`).join(" · ")}</p>` : '<p class="muted">Aucune séance aujourd\'hui.</p>')
      : R.short === "w"
      ? CC("Remplissage jour par jour", "", (() => { const byD = groupBy(A.rows, (r) => (r.c.start.getDay() + 6) % 7); return colSVG(DAYS.map((x, i) => [x, i]).filter(([, i]) => byD[i] || i < 5).map(([x, i]) => { const rs = byD[i] || []; return { l: x.slice(0, 3), tip: `${x} · ${sum(rs, (r) => r.n)}/${sum(rs, (r) => r.c.cap)} places`, v: rs.length ? sum(rs, (r) => r.n) / sum(rs, (r) => r.c.cap) : 0 }; }), { fmt: pct, axis: pct, label: "Remplissage par jour" }); })())
      : null;
    // ----- l'argent : CA, marge sans et avec les charges, séances, jour par jour -----
    const ht = (x) => x / (1 + P.vat / 100), endT = new Date(Math.min(+R.to, +new Date(now.getFullYear(), now.getMonth(), now.getDate()) + DAY));
    const money1 = (a, b) => {
      const ps = d.payments.filter((p) => p.at >= a && p.at < b && p.at <= now), ttc = sum(ps, (p) => p.amount);
      const fees = ttc * P.stripePct / 100 + ps.filter((p) => p.kind !== "studio").length * P.stripeFix;
      const cogs = sum((d.shop || []).filter((o) => o.at >= a && o.at < b), (o) => o.cogs);
      const days = Math.max(0, Math.round((Math.min(+b, +endT) - +a) / DAY));
      let ch = 0; for (let i = 0; i < days; i++) { const t = new Date(a.getFullYear(), a.getMonth(), a.getDate() + i); ch += fixedMonthly(ex, ym(t)) / new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate(); }
      const cl = d.classes.filter((c) => c.start >= a && c.start < b), places = sum(cl, (c) => c.taken), cap = sum(cl, (c) => c.cap);
      const past = cl.filter((c) => c.start < now), ids = new Set(past.map((c) => c.id)), placesDone = sum(past, (c) => c.taken), came = d.bookings.filter((x) => ids.has(x.classId) && x.status === "booked" && x.checkin).length;
      // chiffre d'affaires de la période : la valeur des places réservées aux séances (packs au prix réel) + la boutique
      const G = analyse(d, P, a, b, true, 0), Gp = analyse(d, P, a, new Date(Math.min(+b, +now)), false, 0);
      const shopTTC = sum(ps.filter((p) => p.kind === "shop"), (p) => p.amount), shopHT = ht(shopTTC);
      const caA = G.rev + shopHT, sansA = caA - G.fees - shopTTC * P.stripePct / 100 - cogs;
      return { ttc, ca: ht(ttc), sans: ht(ttc) - fees - cogs, ch, avec: ht(ttc) - fees - cogs - ch, caA, sansA, avecA: sansA - ch, toCome: G.rev - Gp.rev, shopHT, n: cl.length, done: past.length, places, cap, placesDone, came, days };
    };
    const M = money1(from, R.to), long = (R.to - from) / DAY > 62;
    const steps = []; for (let t = new Date(from); t < R.to; t = long ? new Date(t.getFullYear(), t.getMonth() + 1, 1) : new Date(t.getFullYear(), t.getMonth(), t.getDate() + 1)) steps.push(t);
    const lines = steps.map((t, i) => ({ t, ...money1(t, steps[i + 1] || R.to) })).filter((x) => x.t < endT && (x.n || x.ttc || x.days)).reverse();
    const fmtT = (t) => long ? mLabel(ym(t), true) : t.toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" });
    const td = (v) => `<td class="r ${v < 0 ? "neg" : ""}">${eur(v)}</td>`;
    const money = `<h3 class="sect" style="margin-top:6px">Chiffre d'affaires</h3>
    <div class="grid money">${K(eur(M.caA), `de CA HT${M.toCome > 0.5 ? `, dont ${eur(M.toCome)} de séances à venir` : ""}${M.shopHT ? ` · boutique ${eur(M.shopHT)}` : ""}`)}${K(eur(M.sansA), "de marge sans les charges", M.sansA < 0 ? "neg" : "")}${K(eur(M.avecA), `de marge avec les charges (${eur(M.ch)} de charges)`, M.avecA < 0 ? "neg" : "")}${K(eur(M.n ? (M.caA - M.shopHT) / M.n : NaN), "en moyenne par séance")}</div>
    <h3 class="sect">Séances</h3>
    <div class="grid money">${K(M.n, `séances${M.n - M.done ? ` · ${M.done} faites, ${M.n - M.done} à venir` : " faites"}`)}${K(M.places, `places réservées sur ${M.cap} (${pct(M.places / M.cap)})`)}${K(M.came, `clientes venues sur ${M.placesDone} inscrites aux séances faites`)}${K(M.cap - M.places, "places encore libres")}</div>
    <h3 class="sect">Argent entré sur le compte</h3>
    <div class="grid money g3">${K(eur(M.ca), `HT · ${eur(M.ttc)} TTC (packs comptés le jour de l'achat)`)}${K(eur(M.sans), "de marge sans les charges", M.sans < 0 ? "neg" : "")}${K(eur(M.avec), "de marge avec les charges", M.avec < 0 ? "neg" : "")}</div>
    ${lines.length > 1 ? `<div class="scroll" style="margin-top:16px"><table class="ftable stack"><thead><tr><th>${long ? "Mois" : "Jour"}</th><th class="r">Séances</th><th class="r">Places<br><small>réservées</small></th><th class="r">CA HT</th><th class="r">Marge<br><small>sans charges</small></th><th class="r">Marge<br><small>avec charges</small></th><th class="r">Argent entré<br><small>HT</small></th></tr></thead><tbody>${lines.map((x) => `<tr><td data-l="${long ? "Mois" : "Jour"}"><strong>${fmtT(x.t)}</strong></td><td class="r" data-l="Séances">${x.n}</td><td class="r" data-l="Places réservées">${x.places}</td>${td(x.caA).replace("<td", '<td data-l="CA HT"')}${td(x.sansA).replace("<td", '<td data-l="Marge sans charges"')}${td(x.avecA).replace("<td", '<td data-l="Marge avec charges"')}${td(x.ca).replace("<td", '<td data-l="Argent entré HT"')}</tr>`).join("")}</tbody><tfoot><tr><td>Total</td><td class="r">${M.n}</td><td class="r">${M.places}</td>${td(M.caA)}${td(M.sansA)}${td(M.avecA)}${td(M.ca)}</tr></tfoot></table></div>` : ""}`;
    const charts = `<div class="cgrid">${first || CC("Remplissage semaine par semaine", "", lineSVG(wpts, { fmt: pct, axis: pct, lo: 0, hi: 1, ref: isFinite(beFill) ? { v: beFill, l: "Seuil" } : null, label: "Remplissage par semaine" }))}
      ${CC("Chiffre d'affaires HT par mois", "", colSVG(caM, { label: "Chiffre d'affaires HT par mois" }))}</div>
      <div class="cgrid">${CC("D'où vient le CA (HT)", "", barsHTML(mix))}
      ${CC("Réservé contre seuil de rentabilité", "", `<div class="gauge"><div class="gtrack"><i style="width:${Math.min(100, fill * 100)}%"></i>${isFinite(beFill) ? `<b style="left:${Math.min(100, beFill * 100)}%" ${tipA("Seuil : " + pct(beFill))}></b>` : ""}</div><div class="glab"><span>Réservé <strong>${pct(fill)}</strong></span>${isFinite(beFill) ? `<span>Seuil <strong>${pct(beFill)}</strong></span>` : ""}</div>${isFinite(fill - beFill) ? `<p class="note">${fill >= beFill ? `+${Math.round((fill - beFill) * 100)} points au-dessus du seuil` : `−${Math.round((beFill - fill) * 100)} points · ${Math.ceil((beFill - fill) * capM)} places/mois à vendre en plus`}</p>` : ""}</div>`)}</div>`;
    return `${periodBar()}
    ${money}
    <h3 class="sect">Remplissage</h3>
    <div class="grid">${K(pct(fill), `des machines réservées (${A.seatsSold} places sur ${A.seatsAvail})`)}${K(pct(beFill), "de remplissage minimum pour payer les charges")}${K(eur(fixedM), "de charges chaque mois (loyer, machines…)")}${K(isFinite(cpm) ? Math.round(cpm * 12 / 52) : "–", "séances par semaine")}</div>
    ${charts}
    <h3 class="sect">Clients et trésorerie</h3>
    <div class="grid">${K(pct(converted.length / introBuyers.length), `des clientes achètent un pack après la séance découverte (${converted.length} sur ${introBuyers.length})`)}${K(pct(renew), "des clientes rachètent un pack")}${K(newC ? eur(mkt / newC) : "–", `de pub pour gagner une cliente (${newC} nouvelles)`)}${K(creditsOut, `séances déjà payées, encore à donner (${eur(creditsOut * A.creditValue)})`)}</div>
    ${wait ? `<p class="note" style="margin-top:16px">${wait} en liste d'attente sur la période</p>` : ""}`;
  }

  /* ----- Créneaux ----- */
  async function vCreneaux() {
    const [d, P, ex] = await Promise.all([data(), params(), store.list("expenses")]);
    const share = fixedMonthly(ex, ym(new Date())) / perMonth(d);
    const now = new Date(), R = range(), A = analyse(d, P, R.from, R.to, R.future, isFinite(share) ? share : 0);
    const slots = groupBy(A.rows, (r) => ((r.c.start.getDay() + 6) % 7) + "|" + pad(r.c.start.getHours()) + ":" + pad(r.c.start.getMinutes()));
    const S = Object.entries(slots).map(([k, rs]) => {
      const [dd, hh] = k.split("|"), cap = sum(rs, (r) => r.c.cap), n = sum(rs, (r) => r.n), w = sum(rs, (r) => r.c.waiting || 0) / rs.length;
      const fill = n / cap, margin = sum(rs, (r) => r.margin) / rs.length;
      const v = fill >= 0.85 && w >= 1 ? ["v-add", "Ouvrir un créneau voisin"] : margin < 0 ? ["v-bad", "Perd de l'argent"] : fill < 0.4 ? ["v-watch", "À repenser"] : ["", "Rentable"];
      return { d: +dd, hh, k: rs.length, fill, w, rev: sum(rs, (r) => r.rev) / rs.length, margin, v, types: [...new Set(rs.map((r) => r.c.type))].join(", ") };
    }).sort((a, b) => a.d - b.d || a.hh.localeCompare(b.hh));
    const tf = groupBy(A.rows, (r) => r.c.type);
    return `${periodBar()}
    
    ${(() => { const hours = [...new Set(S.map((x) => x.hh))].sort(), at = (dd, hh) => S.find((x) => x.d === dd && x.hh === hh);
      return CC("Carte du remplissage", "", `<div class="scroll"><table class="heat hmap"><thead><tr><th></th>${DAYS.map((x) => `<th>${x.slice(0, 3)}.</th>`).join("")}</tr></thead><tbody>${hours.map((hh) => `<tr><th>${hh}</th>${DAYS.map((_, dd) => { const x = at(dd, hh); return x ? heatCell(x.fill, pct(x.fill), `${DAYS[dd]} ${hh} · ${esc(x.types)} · ${pct(x.fill)} · ${x.k} séances · attente ${dec(x.w)}`) : '<td class="c none"></td>'; }).join("")}</tr>`).join("")}</tbody></table></div><div class="hscale"><span>0 %</span><i></i><span>100 %</span></div>`); })()}
    <h3 class="sect">Détail par créneau</h3>
    <div class="scroll"><table class="ftable stack"><thead><tr><th>Créneau</th><th>Cours</th><th class="r">Séances</th><th class="r">Remplissage</th><th class="r">En attente</th><th class="r">Rapporte</th><th class="r">Te reste</th><th>Verdict</th></tr></thead><tbody>
    ${S.map((s) => `<tr><td><strong>${DAYS[s.d]} ${s.hh}</strong></td><td>${esc(s.types)}</td><td class="r">${s.k}</td><td class="r">${pct(s.fill)}</td><td class="r">${dec(s.w)}</td><td class="r">${eur(s.rev)}</td><td class="r ${s.margin < 0 ? "neg" : ""}">${eur(s.margin)}</td><td><span class="verdict ${s.v[0]}">${s.v[1]}</span></td></tr>`).join("")}</tbody></table></div>
    <div class="card" style="margin-top:28px"><h3 style="margin-bottom:14px">Remplissage par cours</h3>${barsHTML(Object.entries(tf).map(([l, rs]) => ({ l, v: sum(rs, (r) => r.n) / sum(rs, (r) => r.c.cap) })), pct)}</div>`;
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
    return `<div class="grid">${K(d.clients.length, "comptes clients")}${K(actifs, "membres actifs (venus sur 30 jours)")}${K(dec(freq.length ? sum(freq) / freq.length : NaN), "séances par membre actif et par mois")}${K(eur(ltv), "dépensés en moyenne par cliente depuis le début")}</div>
    ${(() => { const m12 = Array.from({ length: 12 }, (_, i) => ymAdd(cur, i - 11));
      const act = m12.map((m) => ({ l: mLabel(m), tip: mLabel(m, true), v: new Set(past.filter((b) => ym(b.start) === m).map((b) => b.clientId)).size }));
      const nw = m12.map((m) => ({ l: mLabel(m), tip: mLabel(m, true), v: Object.values(first).filter((f) => f === m).length }));
      const n = (v) => Math.round(v) + "";
      return `<div class="cgrid">${CC("Membres actifs par mois", "", lineSVG(act, { fmt: (v) => v + " membres", axis: n, lo: 0, label: "Membres actifs par mois" }))}${CC("Nouveaux clients par mois", "", colSVG(nw, { fmt: (v) => v + " nouveaux", axis: n, label: "Nouveaux clients par mois" }))}</div>`; })()}
    <h3 class="sect">Fidélité par cohorte</h3>
    <div class="scroll"><table class="ftable heat"><thead><tr><th>1re venue</th><th class="r">Clients</th>${[1, 2, 3, 4, 5].map((i) => `<th class="r">M+${i}</th>`).join("")}</tr></thead><tbody>${cm.map((m) => { const ids = cohorts[m] || []; return `<tr><td>${mLabel(m, true)}</td><td class="r">${ids.length}</td>${[1, 2, 3, 4, 5].map((i) => { const mm = ymAdd(m, i); if (mm > cur || !ids.length) return '<td class="c"></td>'; const r = ids.filter((id) => activeIn(id, mm)).length / ids.length; return heatCell(r, pct(r), `Venus en ${mLabel(m, true)} · revenus à M+${i} : ${pct(r)}`); }).join("")}</tr>`; }).join("")}</tbody></table></div>
    <div class="two" style="margin-top:28px"><div class="card"><h3 style="margin-bottom:14px">Fréquence sur 30 jours</h3>${barsHTML(bucket.map(([l, f]) => ({ l, v: freq.filter(f).length })), (v) => v + " membres")}</div>
    <div class="card"><h3 style="margin-bottom:10px">À relancer <small class="muted">(absents depuis 30 j)</small></h3>${risk.length ? `${risk.slice(0, 10).map((r) => `<div class="fbar"><span>${esc(r.c.name)}</span><span class="muted">${r.last.toLocaleDateString("fr-FR")}</span><strong>${r.c.credits} cr.</strong></div>`).join("")}` : '<p class="muted">Personne à relancer.</p>'}</div></div>`;
  }

  /* ----- Résultat mensuel (compte de résultat simplifié HT) ----- */
  async function vResultat() {
    const [d, P, ex] = await Promise.all([data(), params(), store.list("expenses")]);
    const cur = ym(new Date()), firstPay = d.payments.length ? ym(d.payments.reduce((a, p) => (p.at < a ? p.at : a), d.payments[0].at)) : cur;
    const n = Math.min(12, ymDiff(firstPay, cur) + 1), months = Array.from({ length: n }, (_, i) => ymAdd(cur, i - n + 1));
    const ht = (x) => x / (1 + P.vat / 100);
    // travaux et machines achetées : amortis sur 7 ans au lieu de peser sur un seul mois
    const INVEST = ["Travaux et aménagement", "Machines (achat)"], isInv = (e) => e.recurrence === "once" && INVEST.includes(e.category);
    const amortIn = (m) => sum(ex.filter(isInv), (e) => { const k = ymDiff(e.date.slice(0, 7), m); return k >= 0 && k < 84 ? e.amount / 84 : 0; });
    const rows = months.map((m) => {
      const pays = d.payments.filter((p) => ym(p.at) === m);
      const cash = sum(pays, (p) => p.amount);
      const [y, mo] = m.split("-").map(Number);
      const A = analyse(d, P, new Date(y, mo - 1, 1), new Date(y, mo, 1));
      const fees = cash * P.stripePct / 100 + pays.filter((p) => p.kind !== "studio").length * P.stripeFix;
      const fixed = sum(ex.filter((e) => e.category !== "Remboursement d'emprunt" && !isInv(e)), (e) => expenseInMonth(e, m)) + amortIn(m);
      const cogs = sum((d.shop || []).filter((o) => ym(o.at) === m), (o) => o.cogs);
      const res = ht(cash) - fees - cogs - fixed;
      return { m, cash, rev: ht(cash), fees, cogs, fixed, res };
    });
    let cum = 0; for (const r of rows) { cum += r.res; r.cum = cum; }
    const T = (k) => sum(rows, (r) => r[k]);
    return `<div class="grid">${K(eur(T("rev")), `de chiffre d'affaires HT sur ${n} mois`)}${K(eur(T("fixed")), "de charges (travaux amortis sur 7 ans)")}${K(eur(T("res")), `de résultat avant impôt (${pct(T("res") / T("rev"))})`, T("res") < 0 ? "neg" : "")}${K(eur(T("res") / n), "te reste en moyenne par mois, avant impôt", T("res") < 0 ? "neg" : "")}</div>
    <div style="margin-top:22px">${CC("Résultat du mois et cumul", "", colSVG(rows.map((r) => ({ l: mLabel(r.m), tip: mLabel(r.m, true), v: r.res, cum: r.cum })), { line: "cum", lineLabel: "Cumul depuis l'ouverture", label: "Résultat du mois et cumul", W: 1000 }))}</div>
    <div class="scroll" style="margin-top:22px"><table class="ftable"><thead><tr><th>Mois</th><th class="r">Encaissé TTC</th><th class="r">CA HT</th><th class="r">Stripe</th><th class="r">Achats boutique</th><th class="r">Charges</th><th class="r">Résultat</th></tr></thead><tbody>${rows.map((r) => `<tr><td>${mLabel(r.m, true)}</td><td class="r">${eur(r.cash)}</td><td class="r">${eur(r.rev)}</td><td class="r">${eur(r.fees)}</td><td class="r">${eur(r.cogs)}</td><td class="r">${eur(r.fixed)}</td><td class="r ${r.res < 0 ? "neg" : ""}">${eur(r.res)}</td></tr>`).join("")}</tbody><tfoot><tr><td>${n} mois</td><td class="r">${eur(T("cash"))}</td><td class="r">${eur(T("rev"))}</td><td class="r">${eur(T("fees"))}</td><td class="r">${eur(T("cogs"))}</td><td class="r">${eur(T("fixed"))}</td><td class="r">${eur(T("res"))}</td></tr></tfoot></table></div>
    `;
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
    <div><div class="card"><h3 style="margin-bottom:14px">Où part l'argent chaque mois</h3>${barsHTML(Object.entries(byCat).sort((a, b) => b[1] - a[1]).map(([l, v]) => ({ l, v })))}</div>
    <form id="fstudioF" class="card" style="margin-top:16px"><h3>Stripe et TVA</h3>
    <div class="row2"><div><label for="fs_stripePct">Commission Stripe (%)</label><input id="fs_stripePct" type="number" step="0.1" value="${P.stripePct}"></div><div><label for="fs_stripeFix">Stripe fixe par paiement (€)</label><input id="fs_stripeFix" type="number" step="0.05" value="${P.stripeFix}"></div></div>
    <label for="fs_vat">TVA sur les cours</label><select id="fs_vat">${[[20, "20 % (métropole)"], [8.5, "8,5 % (Guadeloupe, Martinique, Réunion)"], [0, "0 % (franchise en base)"]].map(([v, l]) => `<option value="${v}" ${+P.vat === v ? "selected" : ""}>${l}</option>`).join("")}</select>
    <button class="btn sm" style="margin-top:14px">Enregistrer</button></form></div></div>`;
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
    const opening = sum(acc, (a) => +a.opening_balance), wks = Array.from({ length: 26 }, (_, i) => { const d0 = new Date(); d0.setDate(d0.getDate() - (25 - i) * 7); return d0; });
    const base = st.account ? +(acc.find((a) => a.id === st.account)?.opening_balance || 0) : opening, txs = tx.filter((t) => !st.account || t.account_id === st.account);
    const balPts = wks.map((d0) => { const iso = d0.getFullYear() + "-" + pad(d0.getMonth() + 1) + "-" + pad(d0.getDate()); return { l: d0.toLocaleDateString("fr-FR", { day: "numeric", month: "short" }), tip: "Au " + d0.toLocaleDateString("fr-FR", { day: "numeric", month: "long" }), v: base + sum(txs.filter((t) => t.date <= iso), (t) => +t.amount) }; });
    return `<div class="grid">${K(eur(total), "de trésorerie, tous comptes")}${acc.map((a) => `<div class="card"><div class="kpi">${eur(bal(a))}</div><div>${esc(a.name)}${a.bank ? " · " + esc(a.bank) : ""}</div><button class="btn ghost sm" style="margin-top:12px" data-facc="${esc(a.id)}">Modifier</button></div>`).join("")}<div class="card" style="display:grid;place-items:center"><button class="btn ghost" data-faccnew="1">+ Ajouter un compte</button></div></div>
    <div style="margin-top:18px">${CC("Évolution de la trésorerie", st.account ? "Compte sélectionné, 6 derniers mois." : "Tous comptes, 6 derniers mois.", lineSVG(balPts, { label: "Solde de trésorerie", W: 1000 }))}</div>
    <div class="two" style="margin-top:24px"><div><div class="bar"><h3>Opérations</h3><select id="faccSel" style="max-width:220px;margin-left:auto"><option value="">Tous les comptes</option>${acc.map((a) => `<option value="${esc(a.id)}" ${a.id === st.account ? "selected" : ""}>${esc(a.name)}</option>`).join("")}</select><button class="btn ghost sm" data-ftxnew="1">+ Opération</button><button class="btn ghost sm" data-fimport="1">Importer un relevé</button></div>
    ${list.length ? `<table class="stack ftable"><thead><tr><th>Date</th><th>Libellé</th><th>Catégorie</th><th class="r">Montant</th><th></th></tr></thead><tbody>${list.slice(0, 80).map((t) => `<tr><td>${new Date(t.date + "T12:00").toLocaleDateString("fr-FR")}</td><td>${esc(t.label)}</td><td>${esc(t.category || "")}</td><td class="r ${t.amount < 0 ? "neg" : "pos"}">${eur(+t.amount)}</td><td><button class="btn ghost sm" data-ftx="${esc(t.id)}">Modifier</button></td></tr>`).join("")}</tbody></table>` : '<p class="muted">Aucune opération. Ajoute-en ou importe le relevé CSV de ta banque.</p>'}</div>
    <div><div class="card"><h3>3 derniers mois</h3><div class="fbar"><span>Entrées</span><div></div><strong class="pos">${eur(inn)}</strong></div><div class="fbar"><span>Sorties</span><div></div><strong class="neg">${eur(-out)}</strong></div>${burn > 0 ? `<p class="note">Les sorties dépassent les entrées de ${eur(burn)} par mois${total > 0 ? ` : environ ${Math.floor(total / burn)} mois de trésorerie devant toi` : ""}.</p>` : '<p class="note">Les entrées couvrent les sorties.</p>'}</div>
    <div class="card" style="margin-top:16px"><h3 style="margin-bottom:14px">Sorties par catégorie</h3>${barsHTML(Object.entries(byCat).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([l, v]) => ({ l, v })))}</div></div></div>`;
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
    for (const r of f.rows) { const y = r.m.slice(0, 4), a = (years[y] ??= { n: 0, rev: 0, fees: 0, owner: 0, fixed: 0, ebe: 0, amort: 0, interest: 0, result: 0, cash: 0, members: 0 }); a.n++; for (const k of ["rev", "fees", "owner", "fixed", "ebe", "amort", "interest", "result"]) a[k] += r[k]; a.cash = r.cash; a.members = r.members; }
    const minCash = Math.min(...f.rows.map((r) => r.cash)), firstPos = f.rows.find((r) => r.ebe - r.loan > 0), last = f.rows.at(-1) || {};
    const inp = (k, l, step = 1, suf = "") => `<div><label for="fh_${k}">${l}${suf ? " (" + suf + ")" : ""}</label><input id="fh_${k}" type="number" step="${step}" value="${h[k]}"></div>`;
    const Y = Object.entries(years), line = (l, k, sub) => `<tr class="${sub ? "sub" : ""}"><td>${l}</td>${Y.map(([, a]) => `<td class="r ${a[k] < 0 ? "neg" : ""}">${eur(a[k])}</td>`).join("")}</tr>`;
    return `
    <div class="grid">${K(pct(f.breakEvenFill), "de remplissage pour payer charges, emprunt et ton salaire")}${K(Math.ceil(f.breakEvenMembers) || "–", `membres actifs nécessaires (à ${h.visitsPerMember} séances par mois)`)}${K(firstPos ? mLabel(firstPos.m, true) : "Pas sur la période", "premier mois où le studio dégage du cash")}${K(eur(minCash), minCash < 0 ? "point bas de trésorerie : il manque de l'argent au départ" : "point bas de trésorerie", minCash < 0 ? "neg" : "")}</div>
    <div class="cgrid">${CC("Trésorerie prévue", "", lineSVG(f.rows.map((r) => ({ l: mLabel(r.m), tip: mLabel(r.m, true), v: r.cash })), { ref: { v: 0, l: "Zéro" }, label: "Trésorerie prévue" }))}
    ${CC("Remplissage prévu", "", lineSVG(f.rows.map((r) => ({ l: mLabel(r.m), tip: mLabel(r.m, true), v: r.fill })), { fmt: pct, axis: pct, lo: 0, hi: 1, ref: isFinite(f.breakEvenFill) ? { v: f.breakEvenFill, l: "Seuil" } : null, label: "Remplissage prévu" }))}</div>
    <div style="margin-top:16px">${CC(h.ownerPay ? "Excédent brut chaque mois, après ton salaire" : "Ce qui te reste chaque mois (avant emprunt et impôt)", "", colSVG(f.rows.map((r) => ({ l: mLabel(r.m), tip: mLabel(r.m, true), v: r.ebe })), { label: "Excédent brut d'exploitation", W: 1000 }))}</div>
    <div class="scroll" style="margin-top:22px"><table class="ftable"><thead><tr><th>Compte de résultat prévisionnel</th>${Y.map(([y, a]) => `<th class="r">${y}${a.n < 12 ? ` (${a.n} mois)` : ""}</th>`).join("")}</tr></thead><tbody>
    ${line("Chiffre d'affaires HT", "rev", true)}${line("Commissions Stripe", "fees")}${line("Ta rémunération", "owner")}${line("Charges fixes", "fixed")}${line("Excédent brut", "ebe", true)}${line("Amortissement machines et travaux", "amort")}${line("Intérêts d'emprunt", "interest")}${line("Résultat avant impôt", "result", true)}${line("Trésorerie en fin d'année", "cash", true)}
    <tr><td>Membres actifs en fin d'année</td>${Y.map(([, a]) => `<td class="r">${Math.round(a.members)}</td>`).join("")}</tr></tbody></table></div>
    <form id="fhypF" class="card" style="margin-top:22px"><h3>Capacité et remplissage</h3><div class="hyp"><div><label for="fh_start">Ouverture</label><input id="fh_start" type="month" value="${h.start}"></div>${inp("months", "Durée", 1, "mois")}${inp("machines", "Megaformers")}${inp("classesPerWeek", "Séances par semaine")}${inp("fillStart", "Remplissage à l'ouverture", 1, "%")}${inp("fillTarget", "Remplissage de croisière", 1, "%")}${inp("rampMonths", "Mois pour y arriver")}${inp("visitsPerMember", "Séances par membre et par mois", 0.5)}</div>
    <h3 class="sect">Prix</h3><div class="hyp">${inp("shareSingle", "Part des places vendues à l'unité", 1, "%")}${inp("priceSingle", "Prix séance à l'unité", 0.5, "€ TTC")}${inp("creditValue", "Valeur d'une séance de pack", 0.5, "€ TTC")}${inp("priceGrowth", "Hausse des prix par an", 0.5, "%")}<div><label for="fh_vat">TVA</label><select id="fh_vat">${[[20, "20 %"], [8.5, "8,5 % (DOM)"], [0, "0 %"]].map(([v, l]) => `<option value="${v}" ${+h.vat === v ? "selected" : ""}>${l}</option>`).join("")}</select></div>${inp("stripePct", "Commission Stripe", 0.1, "%")}</div>
    <h3 class="sect">Toi</h3><div class="hyp">${inp("ownerPay", "Ta rémunération mensuelle", 50, "€, charges comprises")}</div>
    <h3 class="sect">Investissement de départ</h3><div class="hyp">${inp("machinePrice", "Prix d'une Megaformer", 100, "€ HT")}${inp("works", "Travaux et aménagement", 500, "€ HT")}${inp("licence", "Licence et formation", 500, "€ HT")}${inp("otherInvest", "Autres (son, déco, dépôt de garantie)", 500, "€")}${inp("amortYears", "Amortissement", 1, "ans")}</div>
    <p class="note">Total à financer : ${eur(f.invest)}</p>
    <h3 class="sect">Financement</h3><div class="hyp">${inp("equity", "Apport", 500, "€")}${inp("loanAmount", "Emprunt", 500, "€")}${inp("loanRate", "Taux", 0.05, "%")}${inp("loanYears", "Durée", 1, "ans")}</div><p class="note">Mensualité : ${eur(f.pay)}.</p>
    <h3 class="sect">Charges fixes</h3><label class="opt"><input type="checkbox" id="fh_useExpenses" ${h.useExpenses ? "checked" : ""}> Reprendre les charges récurrentes de l'onglet Charges (${eur(fixedMonthly(ex, ym(new Date())))} par mois aujourd'hui)</label><div class="hyp">${inp("extraFixed", "Charges fixes en plus par mois", 10, "€")}</div>
    <div class="bar" style="margin-top:18px"><button class="btn hot">Recalculer</button><button type="button" class="btn ghost" data-fprevreset="1">Revenir aux valeurs de départ</button></div></form>`;
  }

  async function render(tab) { return { pilotage: vPilotage, creneaux: vCreneaux, membres: vMembres, resultat: vResultat, charges: vCharges, banque: vBanque, prev: vPrev }[tab](); }

  const fv = (id) => document.getElementById(id)?.value ?? "";
  async function onClick(t) {
    const d = t.dataset;
    if (d.fperiod) { st.period = isNaN(+d.fperiod) ? d.fperiod : +d.fperiod; ui.rerender(); return true; }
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
      await store.setKV("studio", { vat: num(fv("fs_vat")), stripePct: num(fv("fs_stripePct")), stripeFix: num(fv("fs_stripeFix")) });
      ui.toast("Paramètres enregistrés"); ui.rerender(); return true;
    }
    return false;
  }
  function onChange(e) {
    if (e.target.id === "fpFrom" || e.target.id === "fpTo") { const a = document.getElementById("fpFrom").value, b = document.getElementById("fpTo").value; if (a && b) { st.period = "c"; st.cFrom = a; st.cTo = b; ui.rerender(); } return true; }
    if (e.target.id === "faccSel") { st.account = e.target.value; ui.rerender(); return true; }
    if (e.target.id === "fi_file" && e.target.files[0]) { e.target.files[0].text().then((t) => { document.getElementById("fi_txt").value = t; document.getElementById("fi_prev").textContent = parseCSV(t).length + " opérations reconnues"; }); return true; }
    return false;
  }
  function onInput(e) { if (e.target.id === "fi_txt") { document.getElementById("fi_prev").textContent = parseCSV(e.target.value).length + " opérations reconnues"; return true; } return false; }
  return { tabs, render, onClick, onSubmit, onChange, onInput, parseCSV };
}
