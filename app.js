import { createFinance, barsHTML, CSS as FCSS } from "./finance.js";
import { createShop, CSS as SCSS } from "./shop.js";
import { info as classInfo, bodyMap, zoneList, CLASSES, CSS as CCSS } from "./classes.js";

const cfg = window.OYA_CONFIG || {};
const live = cfg.supabaseUrl && !cfg.supabaseUrl.includes("VOTRE-PROJET");
const api = live ? await (await import("./api-supabase.js")).createApi(cfg) : await (await import("./api-demo.js")).createApi();

/* ---------- Utilitaires ---------- */
const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const pad = (n) => String(n).padStart(2, "0");
const ymd = (d) => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
const hm = (d) => pad(d.getHours()) + ":" + pad(d.getMinutes());
const addD = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const monday = (d) => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); return addD(x, -((x.getDay() + 6) % 7)); };
const DAYS = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];
const fmtD = (d) => new Date(d).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
const eur = (c) => (c / 100).toLocaleString("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: c % 100 ? 2 : 0 });
const plural = (n, w, ws = w + "s") => n + " " + (n > 1 ? ws : w);
const TYPES = Object.fromEntries(Object.entries(CLASSES).map(([k, v]) => [k, v.sub]));
const nm = (p) => (p ? ((p.first_name || "") + " " + (p.last_name || "")).trim() || p.email : "");

const toast = (m) => { const t = $("#toast"); t.textContent = m; t.style.display = "block"; clearTimeout(toast.h); toast.h = setTimeout(() => (t.style.display = "none"), 3400); };
const dlg = $("#dlg");
const open = (html) => { if (!html.includes("cd-head")) dlg.classList.remove("cdlg"); dlg.innerHTML = html; if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0; };
dlg.addEventListener("click", (e) => { if (e.target === dlg || e.target.closest("[data-close]")) dlg.close(); });
const fail = (e) => { console.error(e); toast(e?.message || "Une erreur est survenue"); };
async function busy(btn, fn) { if (btn) btn.disabled = true; try { return await fn(); } catch (e) { fail(e); } finally { if (btn) btn.disabled = false; } }

/* ---------- État ---------- */
const S = { profile: null, settings: {}, packs: [], week: 0, adminWeek: 0, group: "gestion", tab: "pilotage", schedule: [], pendingClass: null, q: "", clientRows: [], payRows: [] };
const isAdmin = () => !!S.profile?.is_admin;
const shop = createShop({ api, S, open: (h) => open(h), close: () => dlg.close(), toast, loginDialog: () => loginDialog(), pay: (...a) => pay(...a), render: () => render(), eur, esc, fmtD, bars: (items, fmt) => barsHTML(items, fmt) });
const fin = createFinance({ store: api.store, data: api.financeData, ui: { open, close: () => dlg.close(), toast, rerender: () => render() } });
document.head.insertAdjacentHTML("beforeend", `<style>${FCSS}${CCSS}${SCSS}</style>`);

async function loadProfile() { S.profile = await api.profile(); $("#navAdmin").hidden = !isAdmin(); whoBar(); }
function whoBar() {
  const w = $("#who"), p = S.profile;
  w.hidden = !p;
  if (!p) { w.innerHTML = ""; return; }
  const sw = api.demo ? `<button class="btn ghost sm" data-demo="${p.is_admin ? "client" : "admin"}">${p.is_admin ? "Voir en cliente" : "Passer gérante"}</button>` : "";
  w.innerHTML = `<span class="whoN">${esc(p.first_name || p.email)}</span>${sw}<button class="btn ghost sm" data-out="1">Déconnexion</button>`;
}
async function loadRefs() { [S.settings, S.packs] = await Promise.all([api.settings(), api.packs()]); }
async function loadWeek(off) { const from = addD(monday(new Date()), off * 7); S.schedule = await api.schedule(from, addD(from, 7)); return from; }

/* ---------- Planning ---------- */
function clsState(c, adm) {
  const now = new Date(), st = new Date(c.starts_at), full = c.taken >= c.capacity, left = c.capacity - c.taken, mine = !adm && c.my_status, past = st < now;
  const low = !full && left <= Math.max(2, Math.round(c.capacity * 0.2));
  const s = past ? "past" : mine === "booked" ? "mine" : mine === "waitlist" || mine === "pending" ? "wait" : full ? "full" : low ? "low" : "open";
  const short = adm ? `${c.taken}/${c.capacity}` : past ? (mine === "booked" ? "Faite" : "Terminée") : mine === "booked" ? "Inscrit·e" : mine === "waitlist" ? "En attente" : mine === "pending" ? "Paiement…" : full ? "Complet" : left === 1 ? "1 place" : left + " places";
  return { st, s, short, past };
}
// Téléphone : bandeau des 7 jours, puis la liste du jour choisi
function mobilePlan(from, adm) {
  const now = new Date(), td = ymd(now), days = Array.from({ length: 7 }, (_, i) => addD(from, i));
  const lists = days.map((d) => S.schedule.filter((c) => ymd(new Date(c.starts_at)) === ymd(d)));
  const ok = (i) => lists[i].length && (adm || lists[i].some((c) => new Date(c.starts_at) >= now));
  let sel = S.mday?.[from.getTime()];
  if (sel == null || !lists[sel]?.length) { const t = days.findIndex((d) => ymd(d) === td); sel = t >= 0 && ok(t) ? t : [0, 1, 2, 3, 4, 5, 6].find(ok) ?? [0, 1, 2, 3, 4, 5, 6].find((i) => lists[i].length) ?? 0; }
  const strip = days.map((d, i) => { const open = lists[i].filter((c) => new Date(c.starts_at) >= now && c.taken < c.capacity).length;
    return `<button class="mday ${ymd(d) === td ? "today" : ""} ${ymd(d) < td ? "past" : ""}" data-mday="${i}" aria-pressed="${i === sel}" ${lists[i].length ? "" : "disabled"}><small>${DAYS[i]}</small><b>${d.getDate()}</b><i class="${lists[i].length ? (open || adm ? "on" : "off") : ""}"></i></button>`; }).join("");
  const body = days.map((d, i) => `<div class="mlist" data-ml="${i}" ${i === sel ? "" : "hidden"}><div class="mlh">${fmtD(d)}</div>${lists[i].map((c) => { const k = clsState(c, adm);
    return `<button class="mrow s-${k.s}" data-${adm ? "roster" : "c"}="${c.id}"><span class="mt"><b>${hm(k.st)}</b><small>${c.duration_min} min</small></span><span class="mi"><strong>${esc(c.type)}</strong><small>${esc(c.coach)} · ${eur(c.price_cents)}${adm && c.waiting ? ` · ${c.waiting} en attente` : ""}</small></span><span class="mp">${k.short}</span></button>`; }).join("") || '<p class="muted">Pas de séance ce jour-là.</p>'}</div>`).join("");
  return `<div class="mplan" data-from="${from.getTime()}"><div class="mstrip">${strip}</div>${body}</div>`;
}
function grid(from, adm) {
  const now = new Date(), td = ymd(now);
  let h = "";
  for (let i = 0; i < 7; i++) {
    const d = addD(from, i), list = S.schedule.filter((c) => ymd(new Date(c.starts_at)) === ymd(d));
    const gone = !adm && list.length && list.every((c) => new Date(c.starts_at) < now);
    h += `<div class="day ${ymd(d) === td ? "today" : ""} ${list.length ? "" : "empty"} ${gone ? "gone" : ""}"><h3><span>${DAYS[i]} ${d.getDate()}</span><span class="muted">${list.length || ""}</span></h3>`;
    for (const c of list) {
      const st = new Date(c.starts_at), full = c.taken >= c.capacity, left = c.capacity - c.taken, mine = !adm && c.my_status, past = st < now;
      const low = !full && left <= Math.max(2, Math.round(c.capacity * 0.2));
      const s = past ? "past" : mine === "booked" ? "mine" : mine === "waitlist" || mine === "pending" ? "wait" : full ? "full" : low ? "low" : "open";
      const info = adm ? `${c.taken}/${c.capacity} inscrits${c.waiting ? " · " + c.waiting + " en attente" : ""}`
        : past ? (mine === "booked" ? "Terminée · tu y étais" : "Terminée")
        : mine === "waitlist" ? "Liste d'attente" : mine === "booked" ? "Inscrit·e" : mine === "pending" ? "Paiement en cours" : full ? "Complet · liste d'attente" : low ? (left === 1 ? "Dernière place" : `Plus que ${left} places`) : plural(left, "place libre", "places libres");
      h += `<button class="cls s-${s}" data-${adm ? "roster" : "c"}="${c.id}"><b>${hm(st)}</b><span class="t">${esc(c.type)}</span><small>${esc(c.coach)} · ${c.duration_min} min · ${eur(c.price_cents)}</small><span class="st">${info}</span><div class="meter"><i style="width:${Math.min(100, (c.taken / c.capacity) * 100)}%"></i></div></button>`;
    }
    h += "</div>";
  }
  return h;
}
async function vPlanning() {
  const from = await loadWeek(S.week), p = S.profile;
  const wk = `<span class="mweek"><button class="ib" data-wk="-1" ${S.week <= 0 ? "disabled" : ""} aria-label="Semaine précédente">‹</button><strong>${from.toLocaleDateString("fr-FR", { day: "numeric", month: "short" })} – ${addD(from, 6).toLocaleDateString("fr-FR", { day: "numeric", month: "short" })}</strong><button class="ib" data-wk="1" ${S.week >= 4 ? "disabled" : ""} aria-label="Semaine suivante">›</button></span>`;
  return `<div class="bar mbar">${wk}<span class="mwho">${p ? plural(p.credits, "crédit") : `<button class="btn ghost sm" id="goLogin">Se connecter</button>`}</span></div>
  ${S.schedule.length ? mobilePlan(from, false) : ""}
  <div class="bar dbar"><button class="btn ghost sm" id="wp" ${S.week <= 0 ? "disabled" : ""}>← Préc.</button><strong>Semaine du ${from.toLocaleDateString("fr-FR", { day: "numeric", month: "long" })}</strong><button class="btn ghost sm" id="wn" ${S.week >= 4 ? "disabled" : ""}>Suiv. →</button><span class="legend"><span class="s-open">Places libres</span><span class="s-low">Dernières places</span><span class="s-full">Complet</span><span class="s-mine">Inscrit·e</span></span>
  <span class="muted" style="margin-left:auto">${p ? esc(p.first_name || p.email) + " · " + plural(p.credits, "crédit") : `<button class="btn ghost sm" id="goLogin">Se connecter</button>`}</span></div>
  ${S.schedule.length ? `<div class="week dweek">${grid(from, false)}</div>` : '<p class="empty-state">Pas encore de séance publiée cette semaine.</p>'}`;
}
function classDialog(c) {
  const st = new Date(c.starts_at), en = new Date(+st + c.duration_min * 6e4), full = c.taken >= c.capacity, past = st < new Date(), p = S.profile;
  const I = classInfo(c.type), left = c.capacity - c.taken, main = zoneList(I.zones, 3), second = zoneList(I.zones, 2).filter((z) => !main.includes(z));
  const dots = `<span class="dots" aria-hidden="true">${[1, 2, 3, 4, 5].map((i) => `<i class="${i <= I.intensity ? "on" : ""}"></i>`).join("")}</span>`;
  const seats = full ? `<strong>Complet</strong> · ${c.waiting ? plural(c.waiting, "personne") + " en liste d'attente" : "personne en liste d'attente pour l'instant"}`
    : `<strong>${plural(left, "machine libre", "machines libres")}</strong> sur ${c.capacity}`;
  let act = "", foot = '<button class="btn ghost" data-close>Fermer</button>';
  if (past) act = '<p class="note">Séance terminée.</p>';
  else if (!p) { act = "<p>Connecte-toi pour réserver : un code arrive par e-mail, pas de mot de passe.</p>"; foot += `<button class="btn hot" id="goLogin" data-c="${c.id}">Se connecter</button>`; }
  else if (c.my_status === "booked" || c.my_status === "waitlist") {
    const late = (st - new Date()) / 36e5 < S.settings.cancel_hours;
    act = `<p><strong>${c.my_status === "waitlist" ? "Tu es sur la liste d'attente." : "Tu es inscrit·e, ta machine t'attend."}</strong> ${c.my_status === "waitlist" ? "Si une place se libère, tu passes inscrit·e automatiquement et un crédit est utilisé." : ""}</p>${c.my_status === "booked" ? `<p class="note">${late ? `Moins de ${S.settings.cancel_hours} h avant la séance : en annulant, la séance reste due.` : `Annulation libre jusqu'à ${S.settings.cancel_hours} h avant : ton crédit est rendu.`}</p>` : ""}`;
    foot += `<button class="btn hot" id="cancelB" data-b="${c.my_booking}">${c.my_status === "waitlist" ? "Quitter la liste" : "Annuler ma place"}</button>`;
  } else if (full) {
    act = "<p class=\"note\">Inscris-toi sur la liste d'attente : tu prends la première place libérée si tu as un crédit.</p>";
    foot += `<button class="btn hot" id="bookCredit" data-c="${c.id}">Rejoindre la liste d'attente</button>`;
  } else {
    act = `<div class="paybox">${p.credits > 0 ? `<label class="opt"><input type="radio" name="pay" value="credit" checked> Utiliser 1 crédit (il t'en reste ${p.credits})</label>` : ""}
      <label class="opt"><input type="radio" name="pay" value="card" ${p.credits > 0 ? "" : "checked"}> Payer la séance : ${eur(c.price_cents)}</label>
      <p class="note">Paiement sécurisé Stripe · <a href="#tarifs" data-close>packs moins chers</a></p></div>`;
    foot += `<button class="btn hot" id="doBook" data-c="${c.id}">Réserver</button>`;
  }
  const body = `<div class="cd-head"><h2>${esc(c.type)}</h2><div class="when">${fmtD(st)} · ${hm(st)} à ${hm(en)} · avec ${esc(c.coach)}</div>
    <div class="chips"><span class="chip">Niveau <b>${I.level}</b></span><span class="chip">Intensité ${dots}<b>${I.intensity}/5</b></span><span class="chip">Durée <b>${c.duration_min} min</b></span><span class="chip">À l'unité <b>${eur(c.price_cents)}</b></span><span class="chip">Sans impact</span></div></div>
  <div class="cd-body"><div>${bodyMap(I.zones)}</div>
    <div><div class="cd-sec"><h3>Au programme</h3><p>${I.pitch}</p></div>
    ${main.length ? `<div class="cd-sec"><h3>Zones travaillées</h3><div class="ztags">${main.map((z) => `<span>${z}</span>`).join("")}</div>${second.length ? `<p class="note" style="margin-top:8px">Aussi : ${second.join(", ").toLowerCase()}.</p>` : ""}</div>` : ""}
    ${I.flow.length ? `<div class="cd-sec"><h3>Déroulé</h3><ol class="flow">${I.flow.map(([l, m]) => `<li><span>${l}</span><span>${m} min</span></li>`).join("")}</ol></div>` : ""}
    <div class="cd-sec"><h3>Places</h3><div class="seats"><span>${seats}</span></div><div class="meter" style="height:6px;border-radius:3px;margin-top:8px"><i style="width:${Math.min(100, (c.taken / c.capacity) * 100)}%;background:${full ? "var(--bad)" : left <= 2 ? "var(--warn)" : "var(--ok)"}"></i></div></div>
    <div class="cd-sec"><h3>À prévoir</h3><ul class="bring"><li>Chaussettes antidérapantes, obligatoires sur la machine</li><li>Une gourde et une petite serviette</li><li>Arrive 10 minutes avant pour ta première séance : Zoé règle la machine avec toi</li><li>Enceinte, blessée ou en reprise : préviens Zoé avant le cours</li></ul></div></div></div>
  <div class="cd-act">${act}</div>`;
  dlg.classList.add("cdlg");
  open(`${body}<div class="df" style="padding-top:18px">${foot}</div>`);
}

/* ---------- Connexion par code ---------- */
function loginDialog(afterClass) {
  S.pendingClass = afterClass || null;
  open(`<div class="dh"><h2>Connexion</h2><div>Pas de mot de passe : tu reçois un code par e-mail.</div></div><div class="db">
  ${api.demo ? `<div class="card" style="padding:14px 16px;margin-bottom:6px"><strong>Mode démo</strong><p class="note" style="margin:4px 0 10px">Code : 123456</p><div class="bar" style="margin:0"><button class="btn ghost sm" data-demo="client">Cliente démo</button><button class="btn ghost sm" data-demo="admin">Gérante du studio</button></div></div>` : ""}
  <form id="loginF"><label for="l_email">E-mail</label><input id="l_email" type="email" required autocomplete="email" placeholder="prenom@exemple.fr">
  <details style="margin-top:12px"><summary class="muted">Première visite ? Ajoute ton nom</summary><div class="row2"><div><label for="l_first">Prénom</label><input id="l_first" autocomplete="given-name"></div><div><label for="l_last">Nom</label><input id="l_last" autocomplete="family-name"></div></div><label for="l_tel">Téléphone</label><input id="l_tel" type="tel" autocomplete="tel"></details>
  <button class="btn hot" style="margin-top:18px;width:100%">Recevoir mon code</button></form></div>`);
}
function codeDialog(email, hint) {
  open(`<div class="dh"><h2>Ton code</h2><div>Envoyé à ${esc(email)}${hint ? "" : ". Regarde aussi dans les spams."}</div></div><div class="db">${hint ? `<p class="note" style="margin-top:0">${esc(hint)}</p>` : ""}
  <form id="codeF" data-email="${esc(email)}"><label for="l_code">Code reçu</label><input id="l_code" class="otp" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6,8}" maxlength="8" required>
  <button class="btn hot" style="margin-top:18px;width:100%">Valider</button></form></div><div class="df"><button class="btn ghost" id="relogin">Changer d'e-mail</button></div>`);
  setTimeout(() => $("#l_code")?.focus(), 50);
}
async function afterLogin() {
  await loadProfile(); dlg.close(); toast("Bienvenue " + (S.profile?.first_name || ""));
  if (S.pendingCart) { S.pendingCart = false; await render(); shop.cartDialog(); }
  else if (S.pendingClass) { location.hash = "#planning"; await render(); const c = S.schedule.find((x) => x.id === S.pendingClass); S.pendingClass = null; if (c) classDialog(c); }
  else render();
}

/* ---------- Paiement ---------- */
async function pay(kind, ref, back) {
  const r = await api.checkout(kind, ref, back);
  if (r?.url) { location.href = r.url; return; }
  if (r?.demo) open(`<div class="dh"><h2>Paiement</h2><div>${esc(r.label)}</div></div><div class="db"><p class="price">${eur(r.amount_cents)}</p><p class="note">Démo : paiement simulé.</p></div><div class="df"><button class="btn ghost" data-close>Annuler</button><button class="btn hot" id="demoPay" data-kind="${kind}" data-ref="${esc(r.ref ?? ref)}">Simuler le paiement</button></div>`);
}

/* ---------- Tarifs ---------- */
async function vTarifs() {
  return `<div class="grid">${S.packs.filter((p) => p.active).map((p) => `<div class="card"><h3>${esc(p.name)}</h3><div class="price" style="margin:18px 0 6px">${eur(p.price_cents)}</div><div class="muted">${p.credits > 1 ? eur(Math.round(p.price_cents / p.credits)) + " la séance" : "1 séance"}${p.note ? " · " + esc(p.note) : ""}</div><button class="btn hot" style="margin-top:20px;width:100%" data-buy="${esc(p.id)}">Choisir</button></div>`).join("")}</div>
  <p class="note" style="margin-top:18px">Un crédit = une séance, quel que soit le cours. Annulation libre jusqu'à ${S.settings.cancel_hours} h avant.</p>`;
}

/* ---------- À propos ---------- */
async function vAbout() {
  const s = S.settings, blank = (v, l) => (v ? esc(v) : `<span class="blank">${l}</span>`);
  return `<div class="about"><div class="portrait">${s.about_photo ? `<img src="${esc(s.about_photo)}" alt="Portrait de ${esc(s.about_name || "la fondatrice")}">` : "Ta photo ici<br><small>Back office › Réglages › Page À propos</small>"}</div>
  <div><h2>${blank(s.about_name, "Ton prénom")}</h2><p class="muted" style="margin:6px 0 0">${blank(s.about_role, "Fondatrice et coach certifiée")}</p>
  <p class="lead">${blank(s.about_lead, "Une phrase qui dit pourquoi tu as ouvert OYA.")}</p>
  ${(s.about_story || "").trim() ? s.about_story.split(/\n{2,}/).map((x) => `<p>${esc(x)}</p>`).join("") : '<p class="blank">Ton histoire : ton parcours, ta découverte du Lagree, ta formation, ce que tu veux que les gens ressentent en sortant d\'une séance. À écrire dans le back office.</p>'}
  ${s.instagram ? `<p><a href="https://instagram.com/${esc(s.instagram.replace(/^@/, ""))}">@${esc(s.instagram.replace(/^@/, ""))}</a> · <span class="muted">instagram.com/${esc(s.instagram.replace(/^@/, ""))}</span></p>` : ""}
  <a class="btn" href="#planning" style="margin-top:12px">Réserver une séance</a></div></div>
  <div class="pillars"><div><h3>Lent</h3><p class="muted">Chaque mouvement dure plusieurs secondes. Le muscle reste sous tension, sans élan ni à-coup.</p></div><div><h3>Intense</h3><p class="muted">Force, endurance, gainage et cardio dans la même séance de 45 minutes, sur la Megaformer.</p></div><div><h3>Sans impact</h3><p class="muted">Pas de saut, pas de choc sur les articulations. Accessible à tous les niveaux, en adaptant les ressorts.</p></div></div>`;
}

/* ---------- Mon compte ---------- */
async function vCompte() {
  const p = S.profile;
  if (!p) return `<div class="card" style="max-width:520px"><h2>Mon compte</h2><p class="muted">Connecte-toi pour voir tes réservations, tes crédits et tes paiements.</p><button class="btn hot" id="goLogin">Se connecter</button></div>`;
  const [bk, pays, ords] = await Promise.all([api.myBookings(), api.myPayments(), api.myOrders()]);
  const now = new Date(), rows = bk.filter((b) => b.classes).sort((a, b) => new Date(a.classes.starts_at) - new Date(b.classes.starts_at));
  const up = rows.filter((b) => new Date(b.classes.starts_at) >= now), past = rows.filter((b) => new Date(b.classes.starts_at) < now).reverse();
  const row = (b) => { const st = new Date(b.classes.starts_at); return `<tr><td>${fmtD(st)}</td><td>${hm(st)}</td><td>${esc(b.classes.type)}</td><td>${esc(b.classes.coach)}</td><td>${b.status === "waitlist" ? '<span class="tag blue">Attente</span>' : b.checked_in ? '<span class="tag ok">Présent·e</span>' : '<span class="tag">Réservé</span>'}</td><td>${st >= now ? `<button class="btn ghost sm" data-manage="${b.class_id}">Gérer</button>` : ""}</td></tr>`; };
  const tbl = (l) => `<table class="stack"><thead><tr><th>Date</th><th>Heure</th><th>Cours</th><th>Coach</th><th>Statut</th><th></th></tr></thead><tbody>${l.map(row).join("")}</tbody></table>`;
  return `<div class="two"><div><h2>Bonjour ${esc(p.first_name || "")}</h2>
  <h3 style="margin:28px 0 8px">Prochaines séances</h3>${up.length ? tbl(up) : '<p class="muted">Aucune séance à venir. <a href="#planning">Voir le planning</a></p>'}
  <h3 style="margin:28px 0 8px">Historique</h3>${past.length ? tbl(past.slice(0, 12)) : '<p class="muted">Rien pour l\'instant.</p>'}
  <h3 style="margin:28px 0 8px">Mes commandes</h3>${shop.myOrdersHTML(ords)}
  <h3 style="margin:28px 0 8px">Mes infos</h3><form id="profF" class="card"><div class="row2"><div><label for="p_first">Prénom</label><input id="p_first" value="${esc(p.first_name)}"></div><div><label for="p_last">Nom</label><input id="p_last" value="${esc(p.last_name)}"></div><div><label for="p_tel">Téléphone</label><input id="p_tel" type="tel" value="${esc(p.phone)}"></div></div><p class="note">E-mail : ${esc(p.email)}</p><button class="btn sm">Enregistrer</button></form></div>
  <div><div class="card"><div class="kpi">${p.credits}</div><div>${p.credits > 1 ? "crédits restants" : "crédit restant"}</div><a class="btn hot" style="margin-top:16px" href="#tarifs">Recharger</a></div>
  <div class="card" style="margin-top:14px"><h3>Paiements</h3>${pays.length ? pays.map((x) => `<div style="display:flex;justify-content:space-between;gap:8px;padding:8px 0;border-bottom:1px solid var(--line)"><span>${esc(x.label)}<br><small class="muted">${new Date(x.paid_at).toLocaleDateString("fr-FR")}</small></span><span>${eur(x.amount_cents)}</span></div>`).join("") : '<p class="muted">Aucun.</p>'}</div>
  <button class="btn ghost" style="margin-top:14px" id="logout">Se déconnecter</button></div></div>`;
}

/* ---------- Back office ---------- */
const GROUPS = { gestion: ["Gestion", fin.tabs], studio: ["Studio", [["plan", "Planning"], ["clients", "Clients"], ["pay", "Encaissements"], ["shop", "Boutique"], ["orders", "Commandes"], ["set", "Réglages"]]] };
async function vAdmin() {
  if (!isAdmin()) return `<div class="card" style="max-width:520px"><h2>Back office</h2><p class="muted">Réservé à l'équipe du studio.</p>${S.profile ? "" : '<button class="btn hot" id="goLogin">Se connecter</button>'}</div>`;
  const g = GROUPS[S.group];
  const nav = `<div class="tabs">${Object.entries(GROUPS).map(([k, [l]]) => `<button data-group="${k}" aria-pressed="${S.group === k}"><strong>${l}</strong></button>`).join("")}<span class="sep"></span>${g[1].map(([k, l]) => `<button data-tab="${k}" aria-pressed="${S.tab === k}">${l}</button>`).join("")}</div>`;
  const own = { plan: aPlan, clients: aClients, pay: aPay, shop: shop.vAdminShop, orders: shop.vAdminOrders, set: aSet };
  return nav + (own[S.tab] ? await own[S.tab]() : await fin.render(S.tab));
}
async function aPlan() {
  const from = await loadWeek(S.adminWeek);
  return `<div class="bar"><button class="btn ghost sm" id="awp">← Préc.</button><strong>Semaine du ${from.toLocaleDateString("fr-FR", { day: "numeric", month: "long" })}</strong><button class="btn ghost sm" id="awn">Suiv. →</button><span style="margin-left:auto;display:flex;gap:8px;flex-wrap:wrap"><button class="btn ghost sm" id="dupW">Copier vers la semaine suivante</button><button class="btn hot sm" id="newC">+ Séance</button></span></div>${S.schedule.length ? mobilePlan(from, true) : ""}<div class="week dweek">${grid(from, true)}</div>`;
}
function classForm(c) {
  const d = c ? new Date(c.starts_at) : (() => { const x = addD(monday(new Date()), S.adminWeek * 7); x.setHours(18, 30); return x; })();
  const v = c || { type: "Full Body", coach: "Zoé", duration_min: 45, capacity: S.settings.machines || 10, price_cents: 3200 };
  open(`<div class="dh"><h2>${c ? "Modifier la séance" : "Nouvelle séance"}</h2></div><div class="db"><form id="cf" data-id="${c ? c.id : ""}"><div class="row2"><div><label for="c_date">Date</label><input id="c_date" type="date" required value="${ymd(d)}"></div><div><label for="c_time">Heure</label><input id="c_time" type="time" required value="${hm(d)}"></div></div>
  <div class="row2"><div><label for="c_type">Cours</label><input id="c_type" required list="types" value="${esc(v.type)}"><datalist id="types">${Object.keys(TYPES).map((t) => `<option value="${t}">`).join("")}</datalist></div><input type="hidden" id="c_coach" value="${esc(v.coach || "Zoé")}"></div>
  <div class="row2"><div><label for="c_dur">Durée (min)</label><input id="c_dur" type="number" min="10" step="5" value="${v.duration_min}"></div><div><label for="c_cap">Machines</label><input id="c_cap" type="number" min="1" value="${v.capacity}"></div><div><label for="c_price">Prix à l'unité (€)</label><input id="c_price" type="number" min="0" step="0.5" value="${v.price_cents / 100}"></div></div></form></div>
  <div class="df">${c ? `<button class="btn ghost" id="delC" data-id="${c.id}" style="margin-right:auto">Supprimer</button>` : ""}<button class="btn ghost" data-close>Annuler</button><button class="btn hot" id="saveC">Enregistrer</button></div>`);
}
async function rosterDialog(id) {
  const c = S.schedule.find((x) => x.id === id) || (await api.classGet(id));
  const [list, clients] = await Promise.all([api.roster(id), api.clients()]);
  const others = clients.filter((x) => !list.some((b) => b.user_id === x.id)).sort((a, b) => nm(a).localeCompare(nm(b)));
  const st = new Date(c.starts_at), n = list.filter((b) => b.status === "booked").length;
  open(`<div class="dh"><h2>${hm(st)} · ${esc(c.type)}</h2><div>${fmtD(st)} · ${esc(c.coach)} · ${n}/${c.capacity}</div></div><div class="db">
  ${list.length ? `<table><thead><tr><th>Client</th><th>Payé</th><th>Présent</th><th></th></tr></thead><tbody>${list.map((b) => `<tr><td>${esc(nm(b.profiles))}${b.status !== "booked" ? ` <span class="tag blue">${b.status === "waitlist" ? "attente" : "paiement en cours"}</span>` : ""}</td><td>${{ card: "Carte", credit: "Crédit", studio: "Au studio" }[b.paid_with]}</td><td>${b.status === "booked" ? `<input type="checkbox" data-ci="${b.id}" ${b.checked_in ? "checked" : ""} aria-label="Présent" style="width:24px;height:24px;min-height:0;accent-color:var(--sage)">` : ""}</td><td>${b.status !== "pending" ? `<button class="btn ghost sm" data-rm="${b.id}" data-class="${id}">Retirer</button>` : ""}</td></tr>`).join("")}</tbody></table>` : '<p class="muted">Aucun inscrit.</p>'}
  <label for="addCl">Ajouter un client (1 crédit utilisé s'il en a, sinon à régler au studio)</label><div style="display:flex;gap:8px"><select id="addCl">${others.map((x) => `<option value="${x.id}">${esc(nm(x))} (${x.credits} cr.)</option>`).join("")}</select><button class="btn sm" id="addB" data-class="${id}">Ajouter</button></div></div>
  <div class="df"><button class="btn ghost" id="editC" data-id="${id}" style="margin-right:auto">Modifier la séance</button><button class="btn" data-close>Fermer</button></div>`);
}
async function aClients() {
  const [profiles, st] = await Promise.all([api.clients(), api.clientStats()]);
  const now = new Date(), spent = {}, done = {}, last = {};
  for (const p of st.payments) spent[p.user_id] = (spent[p.user_id] || 0) + p.amount_cents;
  for (const b of st.bookings) { const t = new Date(b.starts_at); if (t < now) { done[b.user_id] = (done[b.user_id] || 0) + 1; if (!last[b.user_id] || t > last[b.user_id]) last[b.user_id] = t; } }
  S.clientRows = profiles.map((c) => ({ c, n: done[c.id] || 0, last: last[c.id], spent: spent[c.id] || 0 }));
  return `<div class="bar"><input id="q" placeholder="Rechercher un client" value="${esc(S.q)}" style="max-width:340px"><span class="muted" id="qn"></span><button class="btn ghost sm" id="cpCl" style="margin-left:auto">Copier en CSV</button></div><div id="clTable"></div>`;
}
function drawClients() {
  const el = $("#clTable"); if (!el) return;
  const rows = S.clientRows.filter((r) => (nm(r.c) + " " + r.c.email).toLowerCase().includes(S.q.toLowerCase()));
  $("#qn").textContent = plural(rows.length, "client");
  el.innerHTML = `<table class="stack"><thead><tr><th>Client</th><th>Contact</th><th>Crédits</th><th>Séances</th><th>Dernière venue</th><th>Total payé</th><th></th></tr></thead><tbody>${rows.map((r) => `<tr><td><strong>${esc(nm(r.c))}</strong>${r.c.is_admin ? ' <span class="tag">équipe</span>' : ""}</td><td>${esc(r.c.email)}<br><small class="muted">${esc(r.c.phone)}</small></td><td>${r.c.credits}</td><td>${r.n}</td><td>${r.last ? r.last.toLocaleDateString("fr-FR") : "Jamais"}</td><td>${eur(r.spent)}</td><td><button class="btn ghost sm" data-cr="${r.c.id}">Crédits</button></td></tr>`).join("")}</tbody></table>`;
}
async function aPay() {
  const from = new Date(new Date().getFullYear(), new Date().getMonth() - 5, 1);
  const ps = (S.payRows = await api.payments(from));
  return `<div class="bar"><h3>Transactions des 6 derniers mois · ${eur(ps.reduce((s, p) => s + p.amount_cents, 0))}</h3><button class="btn ghost sm" id="cpPay" style="margin-left:auto">Copier en CSV</button></div>
  <table class="stack"><thead><tr><th>Date</th><th>Client</th><th>Libellé</th><th>Canal</th><th>Montant</th></tr></thead><tbody>${ps.slice(0, 150).map((p) => `<tr><td>${new Date(p.paid_at).toLocaleDateString("fr-FR")}</td><td>${esc(nm(p.profiles))}</td><td>${esc(p.label)}</td><td>${p.kind === "studio" ? "Studio" : "Stripe"}</td><td>${eur(p.amount_cents)}</td></tr>`).join("")}</tbody></table>`;
}
async function aSet() {
  const s = S.settings;
  return `<div class="two"><div><form id="setF" class="card"><h3>Offres et tarifs</h3>${S.packs.map((p) => `<div class="row2" style="border-bottom:1px solid var(--line);padding-bottom:12px"><div><label for="pn_${p.id}">Nom</label><input id="pn_${p.id}" value="${esc(p.name)}"></div><div><label for="pc_${p.id}">Séances</label><input id="pc_${p.id}" type="number" min="1" value="${p.credits}"></div><div><label for="pp_${p.id}">Prix (€)</label><input id="pp_${p.id}" type="number" min="0" step="1" value="${p.price_cents / 100}"></div><div><label for="pt_${p.id}">Mention</label><input id="pt_${p.id}" value="${esc(p.note)}"></div><label class="opt"><input type="checkbox" id="pa_${p.id}" ${p.active ? "checked" : ""}> En vente</label></div>`).join("")}
  <div class="row2"><div><label for="s_cancel">Annulation libre jusqu'à (h avant)</label><input id="s_cancel" type="number" min="0" value="${s.cancel_hours}"></div><div><label for="s_tz">Fuseau du studio</label><select id="s_tz">${["Europe/Paris", "America/Guadeloupe", "America/Martinique", "Indian/Reunion"].map((z) => `<option ${z === s.timezone ? "selected" : ""}>${z}</option>`).join("")}</select></div></div>
  <button class="btn hot" style="margin-top:18px">Enregistrer</button></form></div>
  <form id="aboutF" class="card"><h3>Page À propos</h3>
  <div class="row2"><div><label for="ab_name">Prénom et nom</label><input id="ab_name" value="${esc(s.about_name)}"></div><div><label for="ab_role">Titre</label><input id="ab_role" value="${esc(s.about_role)}" placeholder="Fondatrice et coach certifiée"></div></div>
  <label for="ab_lead">Phrase d'accroche</label><input id="ab_lead" value="${esc(s.about_lead)}"><label for="ab_story">Ton histoire (saute une ligne entre deux paragraphes)</label><textarea id="ab_story" rows="8">${esc(s.about_story)}</textarea>
  <div class="row2"><div><label for="ab_insta">Instagram</label><input id="ab_insta" value="${esc(s.instagram)}" placeholder="@oyastudio"></div><div><label for="ab_photo">Photo portrait</label><input id="ab_photo" type="file" accept="image/jpeg,image/png,image/webp"></div></div>
  <button class="btn hot" style="margin-top:18px">Enregistrer la page</button></form></div>`;
}
const csv = (rows) => rows.map((r) => r.map((v) => '"' + String(v ?? "").replace(/"/g, '""') + '"').join(";")).join("\n");
async function copy(t) { try { await navigator.clipboard.writeText(t); toast("Copié, à coller dans Excel"); } catch { toast("Copie refusée par le navigateur"); } }

/* ---------- Rendu ---------- */
const HERO = {
  planning: ["Ralentir pour se renforcer.", "Le Lagree sur Megaformer : des mouvements lents, sous tension, sans impact. Choisis ton créneau, ta machine t'attend."],
  boutique: ["La boutique", "Accessoires de séance et rituels zen."],
  tarifs: ["Tarifs", "Une séance, un crédit. Plus le pack est grand, plus la séance est douce."],
  about: ["À propos", "L'histoire d'OYA et de celle qui l'a imaginé."],
  compte: ["Mon espace", "Tes séances, tes crédits, tes paiements."],
  admin: ["Back office", "Le studio, ses chiffres et sa trésorerie."],
};
const route = () => (HERO[location.hash.slice(1)] ? location.hash.slice(1) : "planning");
let renderId = 0;
async function render() {
  const r = route(), id = ++renderId;
  $("#ht").textContent = HERO[r][0]; $("#hp").textContent = HERO[r][1];
  $("#cta").style.display = r === "planning" ? "none" : "";
  document.body.dataset.route = r;
  document.querySelectorAll("nav a").forEach((a) => a.toggleAttribute("aria-current", a.getAttribute("href") === "#" + r));
  $("#app").classList.add("loading");
  try {
    const html = await { planning: vPlanning, boutique: shop.vBoutique, tarifs: vTarifs, about: vAbout, compte: vCompte, admin: vAdmin }[r]();
    if (id !== renderId) return;
    $("#app").innerHTML = html;
    if (r === "admin" && S.tab === "clients") drawClients();
  } catch (e) { fail(e); $("#app").innerHTML = '<p class="empty-state">Impossible de charger. Vérifie ta connexion.</p>'; }
  finally { $("#app").classList.remove("loading"); }
}
const refresh = async () => { await loadProfile(); await render(); };
addEventListener("hashchange", render);

document.addEventListener("click", async (e) => {
  const t = e.target.closest("button, a[data-close]"); if (!t) return;
  const d = t.dataset;
  if (route() === "admin" && (await fin.onClick(t))) return;
  try { if (await shop.onClick(t)) return; } catch (err) { fail(err); return; }
  if (t.id === "wp") { S.week--; render(); }
  else if (t.id === "wn") { S.week++; render(); }
  else if (t.id === "awp") { S.adminWeek--; render(); }
  else if (t.id === "awn") { S.adminWeek++; render(); }
  else if (d.wk) { S.week = Math.max(0, Math.min(4, S.week + +d.wk)); render(); }
  else if (d.mday) { const box = t.closest(".mplan"); (S.mday ??= {})[box.dataset.from] = +d.mday; box.querySelectorAll(".mday").forEach((b) => b.setAttribute("aria-pressed", b === t)); box.querySelectorAll(".mlist").forEach((l) => (l.hidden = l.dataset.ml !== d.mday)); }
  else if (d.c && (t.classList.contains("cls") || t.classList.contains("mrow"))) { const c = S.schedule.find((x) => x.id === d.c); if (c) classDialog(c); }
  else if (d.manage) busy(t, async () => { const c = (await api.schedule(addD(new Date(), -1), addD(new Date(), 60))).find((x) => x.id === d.manage); if (c) classDialog(c); });
  else if (t.id === "goLogin") loginDialog(d.c);
  else if (t.id === "relogin") loginDialog(S.pendingClass);
  else if (d.demo) busy(t, async () => { await api.demoLogin(d.demo); if (d.demo === "admin") location.hash = "#admin"; await afterLogin(); });
  else if (t.id === "doBook") busy(t, async () => {
    const how = document.querySelector("[name=pay]:checked")?.value || "card";
    if (how === "card") return pay("single", d.c, "planning");
    const r = await api.book(d.c); dlg.close(); toast(r === "waitlist" ? "Ajouté·e à la liste d'attente" : "C'est réservé. À bientôt sur la machine."); refresh();
  });
  else if (t.id === "bookCredit") busy(t, async () => { const r = await api.book(d.c); dlg.close(); toast(r === "waitlist" ? "Ajouté·e à la liste d'attente" : "Réservé"); refresh(); });
  else if (t.id === "demoPay") busy(t, async () => {
    const r = await api.demoComplete(d.kind, d.ref); dlg.close();
    if (d.kind === "shop") { shop.paidInDemo(); toast("Commande payée, merci. Tu la retrouves dans Mon espace."); location.hash = "#compte"; return refresh(); }
    toast(r === "booked" ? "Paiement reçu, c'est réservé" : "Paiement reçu, crédits ajoutés"); refresh();
  });
  else if (t.id === "cancelB") busy(t, async () => { const r = await api.cancel(d.b); dlg.close(); toast(r === "refunded" ? "Annulé, ton crédit est rendu" : "Annulé"); refresh(); });
  else if (d.buy) { if (!S.profile) return loginDialog(); busy(t, () => pay("pack", d.buy, "compte")); }
  else if (t.id === "logout" || d.out) busy(t, async () => { await api.signOut(); S.profile = null; location.hash = "#planning"; refresh(); });
  else if (d.group) { S.group = d.group; S.tab = GROUPS[d.group][1][0][0]; render(); }
  else if (d.tab) { S.tab = d.tab; render(); }
  else if (t.id === "newC") classForm(null);
  else if (t.id === "editC") busy(t, async () => classForm(await api.classGet(d.id)));
  else if (d.roster) busy(t, () => rosterDialog(d.roster));
  else if (t.id === "saveC") busy(t, async () => {
    const f = $("#cf"); if (!f.reportValidity()) return;
    await api.classSave({ id: f.dataset.id || undefined, starts_at: new Date(`${$("#c_date").value}T${$("#c_time").value}`).toISOString(), type: $("#c_type").value.trim(), coach: $("#c_coach").value.trim(), duration_min: +$("#c_dur").value || 45, capacity: Math.max(1, +$("#c_cap").value || 10), price_cents: Math.round((+$("#c_price").value || 0) * 100) });
    dlg.close(); toast("Séance enregistrée"); render();
  });
  else if (t.id === "delC") {
    if (d.sure !== "1") { d.sure = "1"; t.textContent = "Confirmer (inscrits recrédités)"; return; }
    busy(t, async () => { const n = await api.classDelete(d.id); dlg.close(); toast("Séance supprimée" + (n ? ", " + plural(n, "crédit rendu", "crédits rendus") : "")); render(); });
  }
  else if (d.rm) busy(t, async () => { await api.cancel(d.rm); await loadWeek(S.adminWeek); await rosterDialog(d.class); render(); });
  else if (t.id === "addB") busy(t, async () => { const u = $("#addCl").value; if (!u) return; await api.addBooking(d.class, u); await loadWeek(S.adminWeek); await rosterDialog(d.class); render(); });
  else if (t.id === "dupW") busy(t, async () => { const from = addD(monday(new Date()), S.adminWeek * 7); const n = await api.duplicateWeek(from, addD(from, 7)); S.adminWeek++; toast(plural(n, "séance copiée", "séances copiées")); render(); });
  else if (d.cr) { const r = S.clientRows.find((x) => x.c.id === d.cr); open(`<div class="dh"><h2>${esc(nm(r.c))}</h2></div><div class="db"><label for="crN">Crédits</label><input id="crN" type="number" min="0" value="${r.c.credits}"><label for="crAmt">Encaissé au studio (€, facultatif)</label><input id="crAmt" type="number" min="0" step="0.5" value="0"></div><div class="df"><button class="btn ghost" data-close>Annuler</button><button class="btn hot" id="crSave" data-id="${r.c.id}">Enregistrer</button></div>`); }
  else if (t.id === "crSave") busy(t, async () => { await api.setCredits(d.id, Math.max(0, +$("#crN").value || 0), Math.round((+$("#crAmt").value || 0) * 100)); dlg.close(); toast("Client mis à jour"); render(); });
  else if (t.id === "cpCl") copy(csv([["Prénom", "Nom", "Email", "Téléphone", "Crédits", "Séances", "Total payé"], ...S.clientRows.map((r) => [r.c.first_name, r.c.last_name, r.c.email, r.c.phone, r.c.credits, r.n, (r.spent / 100).toFixed(2).replace(".", ",")])]));
  else if (t.id === "cpPay") copy(csv([["Date", "Client", "Libellé", "Canal", "Montant"], ...S.payRows.map((p) => [new Date(p.paid_at).toLocaleDateString("fr-FR"), nm(p.profiles), p.label, p.kind === "studio" ? "Studio" : "Stripe", (p.amount_cents / 100).toFixed(2).replace(".", ",")])]));
  else if (t.id === "install" && deferredInstall) { deferredInstall.prompt(); deferredInstall = null; t.style.display = "none"; }
});
document.addEventListener("change", (e) => {
  if (shop.onChange(e.target)) return;
  if (route() === "admin" && fin.onChange(e)) return;
  const ci = e.target.dataset?.ci; if (ci) api.setCheckin(ci, e.target.checked).catch(fail);
});
document.addEventListener("input", (e) => { if (fin.onInput(e)) return; if (e.target.id === "q") { S.q = e.target.value; drawClients(); } });
document.addEventListener("submit", async (e) => {
  e.preventDefault(); const f = e.target, btn = f.querySelector("button:not([type=button])");
  if (route() === "admin" && (await fin.onSubmit(f))) return;
  if (f.id === "loginF") busy(btn, async () => {
    const email = $("#l_email").value.trim().toLowerCase();
    const r = await api.signIn(email, { first_name: $("#l_first").value.trim(), last_name: $("#l_last").value.trim(), phone: $("#l_tel").value.trim() });
    codeDialog(email, r?.hint);
  });
  else if (f.id === "codeF") busy(btn, async () => { await api.verify(f.dataset.email, $("#l_code").value.trim()); await afterLogin(); });
  else if (f.id === "profF") busy(btn, async () => { await api.updateProfile({ first_name: $("#p_first").value.trim(), last_name: $("#p_last").value.trim(), phone: $("#p_tel").value.trim() }); toast("Infos enregistrées"); refresh(); });
  else if (f.id === "setF") busy(btn, async () => {
    for (const p of S.packs) await api.savePack({ id: p.id, name: $("#pn_" + p.id).value.trim() || p.name, credits: Math.max(1, +$("#pc_" + p.id).value || p.credits), price_cents: Math.round(Math.max(0, +$("#pp_" + p.id).value) * 100), note: $("#pt_" + p.id).value.trim(), active: $("#pa_" + p.id).checked });
    await api.saveSettings({ cancel_hours: Math.max(0, +$("#s_cancel").value), timezone: $("#s_tz").value });
    await loadRefs(); toast("Réglages enregistrés"); render();
  });
  else if (f.id === "aboutF") busy(btn, async () => {
    const file = $("#ab_photo").files[0], patch = { about_name: $("#ab_name").value.trim(), about_role: $("#ab_role").value.trim(), about_lead: $("#ab_lead").value.trim(), about_story: $("#ab_story").value, instagram: $("#ab_insta").value.trim() };
    if (file) { if (file.size > 5e6) throw new Error("Photo trop lourde (5 Mo maximum)"); patch.about_photo = await api.uploadPhoto(file, "about"); }
    await api.saveSettings(patch); await loadRefs(); toast("Page À propos enregistrée"); render();
  });
});

/* ---------- Téléphone : glisser pour changer de jour ---------- */
{
  let x0 = null, y0 = 0;
  document.addEventListener("touchstart", (e) => { if (e.target.closest(".mplan")) { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; } else x0 = null; }, { passive: true });
  document.addEventListener("touchend", (e) => {
    if (x0 == null) return; const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0; x0 = null;
    if (Math.abs(dx) < 60 || Math.abs(dy) > Math.abs(dx)) return;
    const box = document.querySelector(".mplan"), cur = box && box.querySelector('.mday[aria-pressed="true"]'); if (!cur) return;
    const all = [...box.querySelectorAll(".mday:not([disabled])")], i = all.indexOf(cur), nx = all[i + (dx < 0 ? 1 : -1)];
    if (nx) nx.click();
  }, { passive: true });
}

/* ---------- Visuel : ensō et ombre de palme ---------- */
{
  const g = $("#fronds"); let h = "";
  const frond = (x, y, a, len, bend) => {
    let px = x, py = y, ang = a; const pts = [];
    for (let i = 0; i <= 22; i++) { const t = i / 22; ang = a + bend * t; px += (Math.cos(ang) * len) / 22; py += (Math.sin(ang) * len) / 22; pts.push([px, py, ang, t]); }
    h += `<path d="M${x} ${y}${pts.map((p) => "L" + p[0].toFixed(1) + " " + p[1].toFixed(1)).join("")}" stroke-width="3"/>`;
    for (const [qx, qy, an, t] of pts.slice(1)) for (const s of [-1, 1]) { const L = (1 - t * 0.65) * len * 0.3, b = an + s * 1.0 + 0.4; h += `<path d="M${qx.toFixed(1)} ${qy.toFixed(1)}q${(Math.cos(b) * L * 0.5).toFixed(1)} ${(Math.sin(b) * L * 0.5 - 5).toFixed(1)} ${(Math.cos(b) * L).toFixed(1)} ${(Math.sin(b) * L + L * 0.3).toFixed(1)}" stroke-width="${(5 - t * 3).toFixed(1)}"/>`; }
  };
  frond(600, -30, 2.3, 300, 0.5); frond(620, 120, 2.9, 260, 0.45); frond(560, -40, 1.9, 220, 0.6);
  if (g) g.innerHTML = h;
  // ensō : un cercle tracé d'un seul geste de pinceau, épais au départ, qui s'effile
  const e = $("#enso");
  if (e) {
    const cx = 270, cy = 190, R = 120, a0 = -1.05, sweep = 5.55, N = 120, out = [], inn = [];
    let seed = 3; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i <= N; i++) {
      const t = i / N, a = a0 + t * sweep, w = 3 + 15 * Math.pow(1 - t, 0.7) * (0.92 + rnd() * 0.16), r = R + Math.sin(t * 9) * 1.5;
      out.push([cx + (r + w / 2) * Math.cos(a), cy + (r + w / 2) * Math.sin(a)]); inn.push([cx + (r - w / 2) * Math.cos(a), cy + (r - w / 2) * Math.sin(a)]);
    }
    const pts = [...out, ...inn.reverse()].map((p, i) => (i ? "L" : "M") + p[0].toFixed(1) + " " + p[1].toFixed(1)).join("") + "Z";
    let dry = ""; for (let k = 0; k < 5; k++) { const off = -6 + k * 3, t1 = 0.55 + rnd() * 0.3; let d = ""; for (let i = 0; i <= 40; i++) { const t = (i / 40) * t1, a = a0 + t * sweep; d += (i ? "L" : "M") + (cx + (R + off) * Math.cos(a)).toFixed(1) + " " + (cy + (R + off) * Math.sin(a)).toFixed(1); } dry += `<path d="${d}" fill="none" stroke="var(--stone)" stroke-width="${(0.6 + rnd()).toFixed(1)}" opacity=".55"/>`; }
    e.innerHTML = `<path d="${pts}" fill="currentColor" opacity=".9"/>` + dry;
  }
}

/* ---------- PWA ---------- */
let deferredInstall = null;
addEventListener("beforeinstallprompt", (ev) => { ev.preventDefault(); deferredInstall = ev; $("#install").style.display = "inline-flex"; });
try { if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {}); } catch {}

/* ---------- Démarrage ---------- */
if (api.demo) $("#demoBar").hidden = false;
{
  const u = new URL(location.href);
  if (u.searchParams.has("paid")) toast("Paiement reçu, merci. Mise à jour en cours…");
  if (u.searchParams.has("cancelled")) toast("Paiement annulé, rien n'a été débité");
  shop.afterReturn(u); shop.badge();
  if (u.search) try { history.replaceState(null, "", u.pathname + u.hash); } catch {}
  try { await Promise.all([loadProfile(), loadRefs()]); } catch (e) { fail(e); }
  await render();
  if (u.searchParams.has("paid")) setTimeout(refresh, 2500);
}
