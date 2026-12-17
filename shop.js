// OYA Studio : boutique en ligne (catalogue, panier, commandes) et sa gestion dans le back office.
import { artFor } from "./shop-art.js";

const CART = "oya-cart", PAYING = "oya-cart-paying";
export const ORDER_STATUS = { paid: ["À préparer", "warn"], ready: ["Prête au studio", "ok"], shipped: ["Expédiée", "blue"], done: ["Remise", ""], cancelled: ["Annulée", ""], pending: ["Paiement en cours", ""] };
const CATS = ["Pour la séance", "Rituels", "Maison", "Vêtements"];

export function createShop({ api, S, open, close, toast, loginDialog, pay, render, eur, esc, fmtD, bars }) {
  const st = { cat: "", ord: "todo", products: null };
  const $ = (s) => document.querySelector(s);
  const cart = { get: () => { try { return JSON.parse(localStorage.getItem(CART)) || []; } catch { return []; } }, set: (c) => { localStorage.setItem(CART, JSON.stringify(c)); badge(); } };
  const img = (p, cls = "pimg") => `<div class="${cls}">${artFor(p.image_url) || (p.image_url ? `<img src="${esc(p.image_url)}" alt="" loading="lazy">` : `<span>${esc(p.name.slice(0, 1))}</span>`)}</div>`;
  const avail = (p) => p.variants.reduce((s, v) => s + v.available, 0);
  const load = async (force) => { if (!st.products || force) st.products = await api.shop(); return st.products; };
  const findV = (vid) => { for (const p of st.products || []) { const v = p.variants.find((x) => x.id === vid); if (v) return { p, v }; } return null; };
  function badge() { const n = cart.get().reduce((s, i) => s + i.qty, 0), b = $("#cartBtn"); if (!b) return; b.hidden = !n; b.querySelector("b").textContent = n; }

  /* ---------- Vitrine ---------- */
  async function vBoutique() {
    const ps = await load(true), s = S.settings;
    const list = ps.filter((p) => !st.cat || p.category === st.cat);
    const cats = CATS.filter((c) => ps.some((p) => p.category === c)).concat([...new Set(ps.map((p) => p.category))].filter((c) => !CATS.includes(c)));
    return `<div class="shop-info"><span>Retrait gratuit au studio</span>${s.shop_ship ? `<span>Livraison ${eur(s.shop_shipping_cents)}, offerte dès ${eur(s.shop_free_from_cents)}</span>` : ""}<span>Paiement sécurisé par Stripe</span></div>
    <div class="bar" style="margin-top:22px"><button class="btn ${st.cat ? "ghost" : ""} sm" data-scat="">Tout</button>${cats.map((c) => `<button class="btn ${st.cat === c ? "" : "ghost"} sm" data-scat="${esc(c)}">${esc(c)}</button>`).join("")}</div>
    ${list.length ? `<div class="pgrid">${list.map((p) => { const a = avail(p); return `<button class="pcard" data-prod="${p.id}">${img(p)}${a === 0 ? '<span class="pbadge">Épuisé</span>' : a <= 3 ? '<span class="pbadge low">Dernières pièces</span>' : ""}<span class="pinfo"><span class="pcat">${esc(p.category)}</span><strong>${esc(p.name)}</strong><span class="ptag">${esc(p.tagline)}</span><span class="pprice">${eur(p.price_cents)}</span></span></button>`; }).join("")}</div>` : '<p class="empty-state">La boutique ouvre bientôt.</p>'}`;
  }

  function productDialog(p, vSel) {
    const v0 = vSel || p.variants.find((v) => v.available > 0)?.id || p.variants[0]?.id, single = p.variants.length === 1 && p.variants[0].label === "Unique";
    const cur = p.variants.find((v) => v.id === v0);
    open(`<div class="pdlg"><div>${img(p, "pimg big")}</div><div class="pd-info">
      <span class="pcat">${esc(p.category)}</span><h2>${esc(p.name)}</h2><p class="pprice big">${eur(p.price_cents)} <small>TTC</small></p>
      ${p.tagline ? `<p class="ptag">${esc(p.tagline)}</p>` : ""}<p>${esc(p.description)}</p>
      ${single ? "" : `<div class="cd-sec"><h3>${/^(XS|S|M|L|XL|\d)/.test(p.variants[0]?.label) ? "Taille" : "Modèle"}</h3><div class="vchips">${p.variants.map((v) => `<button class="vchip" data-pvar="${v.id}" data-p="${p.id}" aria-pressed="${v.id === v0}" ${v.available ? "" : "disabled"}>${esc(v.label)}${v.available ? "" : " · épuisé"}</button>`).join("")}</div></div>`}
      <div class="cd-sec"><div class="qtyrow"><div class="qty"><button data-pq="-1" aria-label="Moins">−</button><span id="pq">1</span><button data-pq="1" aria-label="Plus">+</button></div>
      <button class="btn hot" id="addCart" data-v="${v0 || ""}" ${cur?.available ? "" : "disabled"}>${cur?.available ? "Ajouter au panier" : "Épuisé"}</button></div>
      ${cur?.available && cur.available <= 3 ? `<p class="note">Plus que ${cur.available} en stock.</p>` : ""}</div>
      ${p.details ? `<div class="cd-sec"><h3>Détails</h3><ul class="bring">${p.details.split("\n").filter(Boolean).map((l) => `<li>${esc(l)}</li>`).join("")}</ul></div>` : ""}</div></div>
      <div class="df"><button class="btn ghost" data-close>Fermer</button></div>`);
    document.querySelector("dialog").classList.add("cdlg");
  }

  /* ---------- Panier ---------- */
  function cartDialog() {
    const items = cart.get().map((i) => ({ ...i, ...findV(i.v) })).filter((i) => i.p);
    if (items.length !== cart.get().length) cart.set(items.map(({ v, qty }) => ({ v: v.id ?? v, qty })));
    const s = S.settings, sub = items.reduce((t, i) => t + i.qty * i.p.price_cents, 0);
    const mode = S.delivery || "pickup", ship = mode === "ship" && sub < s.shop_free_from_cents ? s.shop_shipping_cents : 0;
    if (!items.length) { open(`<div class="dh"><h2>Ton panier</h2></div><div class="db"><p class="muted">Ton panier est vide.</p></div><div class="df"><button class="btn ghost" data-close>Fermer</button><a class="btn hot" href="#boutique" data-close>Voir la boutique</a></div>`); return; }
    open(`<div class="dh"><h2>Ton panier</h2></div><div class="db">
      ${items.map((i) => `<div class="cline">${img(i.p, "pimg sm")}<div><strong>${esc(i.p.name)}</strong>${i.v.label !== "Unique" ? `<div class="muted">${esc(i.v.label)}</div>` : ""}<div class="qty sm"><button data-cq="-1" data-v="${i.v.id}" aria-label="Moins">−</button><span>${i.qty}</span><button data-cq="1" data-v="${i.v.id}" aria-label="Plus" ${i.qty >= i.v.available ? "disabled" : ""}>+</button></div></div><div class="r"><strong>${eur(i.qty * i.p.price_cents)}</strong><button class="link" data-crm="${i.v.id}">Retirer</button></div></div>`).join("")}
      <div class="cd-sec" style="margin-top:18px"><h3>Réception</h3>
      <label class="opt"><input type="radio" name="dlv" value="pickup" ${mode === "pickup" ? "checked" : ""}> <span><strong>Retrait au studio</strong> · offert</span></label>
      ${s.shop_ship ? `<label class="opt"><input type="radio" name="dlv" value="ship" ${mode === "ship" ? "checked" : ""}> <span><strong>Livraison à domicile</strong> · ${sub >= s.shop_free_from_cents ? "offerte" : eur(s.shop_shipping_cents)}${sub >= s.shop_free_from_cents ? "" : `<br><small class="muted">Offerte dès ${eur(s.shop_free_from_cents)}</small>`}</span></label>` : ""}</div>
      <div class="ctot"><div><span>Articles</span><span>${eur(sub)}</span></div><div><span>Livraison</span><span>${mode === "ship" ? (ship ? eur(ship) : "Offerte") : "Retrait gratuit"}</span></div><div class="t"><span>Total TTC</span><span>${eur(sub + ship)}</span></div></div></div>
      <div class="df"><button class="btn ghost" data-close>Continuer mes achats</button><button class="btn hot" id="cartPay">Payer ${eur(sub + ship)}</button></div>`);
  }

  async function checkout(btn) {
    if (!S.profile) { S.pendingCart = true; return loginDialog(); }
    btn.disabled = true;
    try {
      const items = cart.get().map((i) => ({ variant: i.v, qty: i.qty }));
      localStorage.setItem(PAYING, "1");
      await pay("shop", { items, delivery: S.delivery || "pickup" }, "compte");
    } catch (e) { localStorage.removeItem(PAYING); await load(true); throw e; } finally { btn.disabled = false; }
  }

  /* ---------- Mon espace ---------- */
  function myOrdersHTML(orders) {
    if (!orders.length) return '<p class="muted">Aucune commande. <a href="#boutique">Voir la boutique</a></p>';
    return `<table class="stack"><thead><tr><th>N°</th><th>Date</th><th>Articles</th><th>Réception</th><th>Total</th><th>Statut</th></tr></thead><tbody>${orders.map((o) => `<tr><td data-l="N°">${o.number}</td><td data-l="Date">${new Date(o.paid_at || o.created_at).toLocaleDateString("fr-FR")}</td><td data-l="Articles">${o.order_items.map((i) => `${i.qty} × ${esc(i.product_name)}${i.variant_label !== "Unique" ? " (" + esc(i.variant_label) + ")" : ""}`).join("<br>")}</td><td data-l="Réception">${o.delivery === "ship" ? "Livraison" : "Retrait au studio"}</td><td data-l="Total">${eur(o.total_cents)}</td><td data-l="Statut"><span class="tag ${ORDER_STATUS[o.status]?.[1] || ""}">${o.status === "paid" ? "En préparation" : ORDER_STATUS[o.status]?.[0] || o.status}</span></td></tr>`).join("")}</tbody></table>`;
  }

  /* ---------- Back office : produits ---------- */
  async function vAdminShop() {
    const [ps, orders] = await Promise.all([api.shopAdmin(), api.orders(new Date(Date.now() - 90 * 864e5))]);
    const paid = orders.filter((o) => !["pending", "cancelled"].includes(o.status)), d30 = Date.now() - 30 * 864e5;
    const o30 = paid.filter((o) => new Date(o.paid_at) >= d30), rev30 = o30.reduce((s, o) => s + o.total_cents, 0);
    const margin30 = o30.reduce((s, o) => s + o.order_items.reduce((t, i) => t + i.qty * (i.unit_cents - i.cost_cents), 0), 0);
    const stockVal = ps.reduce((s, p) => s + p.cost_cents * p.variants.reduce((t, v) => t + v.stock, 0), 0);
    const low = ps.flatMap((p) => p.variants.filter((v) => p.active && v.stock <= 3).map((v) => ({ p, v })));
    const sold = {}; for (const o of paid) for (const i of o.order_items) sold[i.product_name] = (sold[i.product_name] || 0) + i.qty;
    const K = (v, l) => `<div class="card"><div class="kpi">${v}</div><div>${l}</div></div>`;
    return `<div class="grid">${K(eur(rev30), "de ventes boutique sur 30 jours (TTC)")}${K(eur(margin30), "de marge brute sur 30 jours, après prix d'achat")}${K(eur(stockVal), "de stock en magasin, au prix d'achat")}${K(low.length, low.length ? "tailles à réassortir (3 pièces ou moins)" : "rien à réassortir")}</div>
    <div class="two" style="margin-top:22px"><div><div class="bar"><h3>Produits</h3><button class="btn hot sm" id="newProd" style="margin-left:auto">+ Produit</button></div>
    <table class="stack ftable"><thead><tr><th></th><th>Produit</th><th class="r">Prix</th><th class="r">Marge</th><th>Stock par taille</th><th></th></tr></thead><tbody>
    ${ps.map((p) => `<tr class="${p.active ? "" : "off"}"><td>${img(p, "pimg xs")}</td><td data-l="Produit"><strong>${esc(p.name)}</strong><br><small class="muted">${esc(p.category)}${p.active ? "" : " · masqué"}</small></td><td class="r" data-l="Prix">${eur(p.price_cents)}</td><td class="r" data-l="Marge">${p.price_cents ? Math.round((1 - p.cost_cents * 1.2 / p.price_cents) * 100) + " %" : "–"}</td><td data-l="Stock"><div class="vchips">${p.variants.map((v) => `<span class="stk ${v.stock === 0 ? "zero" : v.stock <= 3 ? "low" : ""}">${esc(v.label === "Unique" ? "Stock" : v.label)} <b>${v.stock}</b></span>`).join("")}</div></td><td><button class="btn ghost sm" data-eprod="${p.id}">Modifier</button></td></tr>`).join("")}</tbody></table>
    </div>
    <div><div class="card"><h3 style="margin-bottom:14px">Meilleures ventes sur 90 jours</h3>${Object.keys(sold).length ? bars(Object.entries(sold).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([l, v]) => ({ l, v })), (v) => v + " vendus") : '<p class="muted">Pas encore de vente.</p>'}</div>
    ${low.length ? `<div class="card" style="margin-top:16px"><h3 style="margin-bottom:10px">À réassortir</h3>${low.map(({ p, v }) => `<div class="fbar"><span>${esc(p.name)}${v.label !== "Unique" ? " · " + esc(v.label) : ""}</span><span></span><strong>${v.stock}</strong></div>`).join("")}</div>` : ""}</div></div>`;
  }

  function productForm(p) {
    const v = p || { name: "", category: "Pour la séance", tagline: "", description: "", details: "", price_cents: 0, cost_cents: 0, image_url: "", active: true, sort: 99, variants: [{ label: "Unique", stock: 0 }] };
    const vrow = (x) => `<div class="vrow"><input class="v_label" value="${esc(x.label)}" aria-label="Taille ou modèle" placeholder="Taille ou modèle"><input class="v_stock" type="number" min="0" step="1" value="${x.stock}" aria-label="Stock"><input type="hidden" class="v_id" value="${x.id || ""}"><button type="button" class="btn ghost sm" data-vdel="1" aria-label="Retirer">×</button></div>`;
    open(`<div class="dh"><h2>${p ? "Modifier le produit" : "Nouveau produit"}</h2></div><div class="db"><form id="prodF" data-id="${p?.id || ""}">
      <label for="pr_name">Nom</label><input id="pr_name" required value="${esc(v.name)}">
      <div class="row2"><div><label for="pr_cat">Catégorie</label><input id="pr_cat" list="prCats" value="${esc(v.category)}"><datalist id="prCats">${CATS.map((c) => `<option value="${c}">`).join("")}</datalist></div><div><label for="pr_tag">Accroche</label><input id="pr_tag" value="${esc(v.tagline)}" placeholder="Une ligne sous le nom"></div></div>
      <div class="row2"><div><label for="pr_price">Prix de vente TTC (€)</label><input id="pr_price" type="number" step="0.01" min="0" required value="${(v.price_cents / 100).toFixed(2)}"></div><div><label for="pr_cost">Prix d'achat HT (€)</label><input id="pr_cost" type="number" step="0.01" min="0" value="${(v.cost_cents / 100).toFixed(2)}"></div><div><label for="pr_sort">Ordre</label><input id="pr_sort" type="number" step="1" value="${v.sort}"></div></div>
      <label for="pr_desc">Description</label><textarea id="pr_desc" rows="3">${esc(v.description)}</textarea>
      <label for="pr_det">Détails (une ligne par caractéristique)</label><textarea id="pr_det" rows="3">${esc(v.details)}</textarea>
      <label>Tailles ou modèles, et stock</label><div id="vrows">${v.variants.map(vrow).join("")}</div><button type="button" class="btn ghost sm" id="vAdd" style="margin-top:8px">+ Taille ou modèle</button>
      <label for="pr_photo">Photo ${v.image_url ? "(laisser vide pour garder l'actuelle)" : ""}</label><input id="pr_photo" type="file" accept="image/*">
      <label class="opt" style="margin-top:14px"><input type="checkbox" id="pr_active" ${v.active ? "checked" : ""}> Visible dans la boutique</label>
      <input type="hidden" id="pr_img" value="${esc(v.image_url)}"></form></div>
      <div class="df">${p ? `<button class="btn ghost" id="delProd" data-id="${p.id}" style="margin-right:auto">Supprimer</button>` : ""}<button class="btn ghost" data-close>Annuler</button><button class="btn hot" id="saveProd">Enregistrer</button></div>`);
    productForm.vrow = vrow;
  }

  /* ---------- Back office : commandes ---------- */
  async function vAdminOrders() {
    const all = (await api.orders(new Date(Date.now() - 365 * 864e5))).filter((o) => o.status !== "pending" && o.status !== "cancelled");
    const F = { todo: ["À traiter", (o) => o.status === "paid"], wait: ["Prêtes ou expédiées", (o) => o.status === "ready" || o.status === "shipped"], done: ["Remises", (o) => o.status === "done"], all: ["Toutes", () => true] };
    const list = all.filter(F[st.ord][1]);
    const who = (o) => o.profiles ? esc(((o.profiles.first_name || "") + " " + (o.profiles.last_name || "")).trim() || o.profiles.email) : "";
    const addr = (a) => a ? [a.name, a.address?.line1, a.address?.line2, [a.address?.postal_code, a.address?.city].filter(Boolean).join(" "), a.address?.country, a.phone].filter(Boolean).map(esc).join("<br>") : '<span class="muted">Adresse transmise par Stripe au paiement</span>';
    const next = (o) => o.status === "paid" ? (o.delivery === "ship" ? ["shipped", "Marquer expédiée"] : ["ready", "Marquer prête"]) : o.status === "ready" || o.status === "shipped" ? ["done", "Marquer remise"] : null;
    return `<div class="bar">${Object.entries(F).map(([k, [l, f]]) => `<button class="btn ${st.ord === k ? "" : "ghost"} sm" data-oflt="${k}">${l} <span class="cnt">${all.filter(f).length}</span></button>`).join("")}</div>
    ${list.length ? `<table class="stack ftable"><thead><tr><th>N°</th><th>Payée le</th><th>Cliente</th><th>Articles</th><th>Réception</th><th class="r">Total</th><th>Statut</th><th></th></tr></thead><tbody>${list.map((o) => { const n = next(o); return `<tr><td data-l="N°"><strong>${o.number}</strong></td><td data-l="Payée le">${new Date(o.paid_at || o.created_at).toLocaleDateString("fr-FR")}</td><td data-l="Cliente">${who(o)}<br><small class="muted">${esc(o.profiles?.email || "")}</small></td><td data-l="Articles">${o.order_items.map((i) => `${i.qty} × ${esc(i.product_name)}${i.variant_label !== "Unique" ? " (" + esc(i.variant_label) + ")" : ""}`).join("<br>")}</td><td data-l="Réception">${o.delivery === "ship" ? `<strong>Livraison</strong><br><small>${addr(o.shipping_address)}</small>` : "Retrait au studio"}</td><td class="r" data-l="Total">${eur(o.total_cents)}</td><td data-l="Statut"><span class="tag ${ORDER_STATUS[o.status][1]}">${ORDER_STATUS[o.status][0]}</span></td><td>${n ? `<button class="btn ${o.status === "paid" ? "hot" : "ghost"} sm" data-ostat="${n[0]}" data-o="${o.id}">${n[1]}</button>` : ""}</td></tr>`; }).join("")}</tbody></table>` : `<p class="empty-state">${st.ord === "todo" ? "Aucune commande à préparer." : "Aucune commande."}</p>`}`;
  }

  /* ---------- Actions ---------- */
  async function onClick(t) {
    const d = t.dataset;
    if (t.id === "cartBtn") { await load(); cartDialog(); return true; }
    if (d.scat !== undefined) { st.cat = d.scat; render(); return true; }
    if (d.prod) { await load(); const p = st.products.find((x) => x.id === d.prod); if (p) productDialog(p); return true; }
    if (d.pvar) { const p = st.products.find((x) => x.id === d.p); productDialog(p, d.pvar); return true; }
    if (d.pq) { const el = $("#pq"), b = $("#addCart"), f = findV(b?.dataset.v); const mx = f?.v.available || 1; el.textContent = Math.max(1, Math.min(mx, +el.textContent + +d.pq)); return true; }
    if (t.id === "addCart") {
      const c = cart.get(), f = findV(d.v), q = +$("#pq").textContent, line = c.find((i) => i.v === d.v), have = line ? line.qty : 0;
      if (have + q > f.v.available) { toast(`Il n'en reste que ${f.v.available}`); return true; }
      if (line) line.qty += q; else c.push({ v: d.v, qty: q });
      cart.set(c); close(); toast(`${f.p.name} ajouté au panier`); return true;
    }
    if (d.cq) { const c = cart.get(), l = c.find((i) => i.v === d.v); l.qty += +d.cq; cart.set(c.filter((i) => i.qty > 0)); cartDialog(); return true; }
    if (d.crm) { cart.set(cart.get().filter((i) => i.v !== d.crm)); cartDialog(); return true; }
    if (t.id === "cartPay") { await checkout(t); return true; }
    // back office
    if (t.id === "newProd") { productForm(null); return true; }
    if (d.eprod) { const p = (await api.shopAdmin()).find((x) => x.id === d.eprod); productForm(p); return true; }
    if (t.id === "vAdd") { $("#vrows").insertAdjacentHTML("beforeend", productForm.vrow({ label: "", stock: 0 })); return true; }
    if (d.vdel) { if (document.querySelectorAll(".vrow").length > 1) t.closest(".vrow").remove(); return true; }
    if (t.id === "saveProd") {
      const f = $("#prodF"); if (!f.reportValidity()) return true;
      const variants = [...document.querySelectorAll(".vrow")].map((r) => ({ id: r.querySelector(".v_id").value || undefined, label: r.querySelector(".v_label").value.trim() || "Unique", stock: Math.max(0, Math.round(+r.querySelector(".v_stock").value || 0)) }));
      const file = $("#pr_photo").files[0];
      t.disabled = true;
      try {
        const image_url = file ? await api.uploadPhoto(file, "boutique") : $("#pr_img").value;
        await api.productSave({ id: f.dataset.id || undefined, name: $("#pr_name").value.trim(), category: $("#pr_cat").value.trim() || "Pour la séance", tagline: $("#pr_tag").value.trim(), description: $("#pr_desc").value.trim(), details: $("#pr_det").value.trim(), price_cents: Math.round(+$("#pr_price").value * 100), cost_cents: Math.round(+$("#pr_cost").value * 100), sort: +$("#pr_sort").value || 0, active: $("#pr_active").checked, image_url, variants });
        close(); toast("Produit enregistré"); st.products = null; render();
      } finally { t.disabled = false; }
      return true;
    }
    if (t.id === "delProd") { if (!confirm("Supprimer ce produit ? Les commandes passées restent dans l'historique.")) return true; await api.productDelete(d.id); close(); toast("Produit supprimé"); st.products = null; render(); return true; }
    if (d.oflt) { st.ord = d.oflt; render(); return true; }
    if (d.ostat) { t.disabled = true; await api.orderStatus(d.o, d.ostat); toast("Commande mise à jour"); render(); return true; }
    return false;
  }
  function onChange(t) { if (t.name === "dlv") { S.delivery = t.value; cartDialog(); return true; } return false; }

  // retour de Stripe : le panier payé est vidé
  function afterReturn(u) { if (u.searchParams.has("paid") && localStorage.getItem(PAYING)) { cart.set([]); } if (u.searchParams.has("paid") || u.searchParams.has("cancelled")) localStorage.removeItem(PAYING); }
  function paidInDemo() { localStorage.removeItem(PAYING); cart.set([]); st.products = null; }

  return { vBoutique, vAdminShop, vAdminOrders, myOrdersHTML, cartDialog, onClick, onChange, badge, afterReturn, paidInDemo, load };
}

export const CSS = `
.shop-info{display:flex;flex-wrap:wrap;gap:8px 26px;font-size:14px;font-weight:500;color:var(--ink);padding:12px 18px;border:1px solid var(--line);border-radius:8px;background:var(--card)}
.shop-info span::before{content:"";display:inline-block;width:6px;height:6px;border-radius:50%;background:var(--ok);margin-right:9px;vertical-align:middle}
.pgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,250px),1fr));gap:22px}
.pcard{position:relative;display:flex;flex-direction:column;text-align:left;background:var(--card);border:1px solid var(--line);border-radius:10px;padding:0;overflow:hidden;transition:border-color .2s,transform .2s}
.pcard:hover{border-color:var(--ink)}.pcard:hover .pimg svg,.pcard:hover .pimg img{transform:scale(1.03)}
.pimg{aspect-ratio:1;background:var(--stone);overflow:hidden;display:grid;place-items:center}.pimg svg,.pimg img{width:100%;height:100%;object-fit:cover;display:block;transition:transform .4s}
.pimg span{font-family:var(--serif);font-size:64px;color:var(--mut)}
.pimg.big{border-radius:10px}.pimg.sm{width:72px;border-radius:6px;flex:none}.pimg.xs{width:52px;border-radius:6px}
.pinfo{display:flex;flex-direction:column;gap:3px;padding:16px 18px 18px}
.pcat{font-size:12px;font-weight:600;letter-spacing:.12em;text-transform:uppercase;color:var(--mut)}
.pinfo strong{font-size:17px;font-weight:600;line-height:1.3}.ptag{font-size:14px;color:var(--mut)}
.pprice{font-size:17px;font-weight:600;margin-top:6px}.pprice.big{font-size:26px;margin:6px 0 10px}.pprice small{font-size:13px;font-weight:400;color:var(--mut)}
.pbadge{position:absolute;top:12px;left:12px;background:var(--ink);color:var(--bg);font-size:12px;font-weight:600;padding:4px 10px;border-radius:999px}.pbadge.low{background:var(--card);color:var(--warn);border:1px solid var(--warn)}
.pdlg{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:28px;padding:28px 28px 8px}
@media(max-width:700px){.pdlg{grid-template-columns:minmax(0,1fr);padding:18px 20px 4px;gap:16px}}
.pd-info h2{margin:4px 0 0}
.vchips{display:flex;flex-wrap:wrap;gap:8px}
.vchip{min-width:52px;min-height:44px;padding:8px 14px;border:1px solid var(--line);border-radius:8px;background:var(--card);font-weight:500}
.vchip[aria-pressed=true]{border-color:var(--ink);box-shadow:inset 0 0 0 1px var(--ink)}.vchip:disabled{color:var(--mut);text-decoration:line-through;cursor:not-allowed;opacity:.7}
.qtyrow{display:flex;gap:12px;align-items:center;flex-wrap:wrap}.qtyrow .btn{flex:1;min-width:180px}
.qty{display:inline-flex;align-items:center;border:1px solid var(--line);border-radius:999px;background:var(--card)}
.qty button{width:44px;height:44px;border:0;background:none;font-size:20px}.qty button:disabled{opacity:.3}.qty span{min-width:28px;text-align:center;font-weight:600;font-variant-numeric:tabular-nums}
.qty.sm{margin-top:6px}.qty.sm button{width:36px;height:36px;font-size:17px}
.cline{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:14px;align-items:start;padding:12px 0;border-bottom:1px solid var(--line)}
.cline .r{text-align:right;display:flex;flex-direction:column;align-items:flex-end;gap:6px}
.link{border:0;background:none;padding:0;color:var(--mut);text-decoration:underline;font-size:14px;min-height:0}
.ctot{margin-top:16px;border-top:1px solid var(--ink);padding-top:10px}.ctot div{display:flex;justify-content:space-between;padding:4px 0;font-variant-numeric:tabular-nums}.ctot .t{font-weight:600;font-size:19px;padding-top:8px}
.opt span{line-height:1.4}
.cartbtn[hidden],body[data-route=admin] .cartbtn{display:none}
@media(max-width:700px){.toast{bottom:calc(80px + env(safe-area-inset-bottom))}}
.cartbtn{position:fixed;right:max(16px,env(safe-area-inset-right));bottom:calc(18px + env(safe-area-inset-bottom));z-index:8;display:inline-flex;align-items:center;gap:10px;background:var(--ink);color:var(--bg);border:0;border-radius:999px;padding:12px 20px;min-height:48px;font-weight:600;box-shadow:0 10px 30px #0003}
.cartbtn b{background:var(--bg);color:var(--ink);border-radius:999px;min-width:24px;height:24px;display:inline-grid;place-items:center;font-size:13px;padding:0 6px}
.stk{display:inline-flex;gap:5px;align-items:center;font-size:13px;padding:3px 9px;border-radius:999px;border:1px solid var(--line)}.stk b{font-weight:600}
.stk.low{border-color:var(--warn);color:var(--warn)}.stk.zero{border-color:var(--bad);color:var(--bad)}
tr.off td{opacity:.6}
.vrow{display:grid;grid-template-columns:minmax(0,1fr) 110px 44px;gap:8px;margin-top:8px}
.cnt{display:inline-block;margin-left:6px;font-size:12px;opacity:.75}
.tag.warn{border-color:var(--warn);color:var(--warn)}
`;
