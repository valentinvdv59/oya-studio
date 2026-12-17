// Crée une session de paiement Stripe Checkout : pack, séance à l'unité ou commande boutique.
// Appelée par l'app avec le jeton de la personne connectée.
import { createClient } from "npm:@supabase/supabase-js@2.119.2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Méthode non autorisée" }, 405);

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });
  const jwt = (req.headers.get("Authorization") ?? "").replace("Bearer ", "");
  const { data: auth } = await admin.auth.getUser(jwt);
  const user = auth?.user;
  if (!user) return json({ error: "Connexion requise" }, 401);

  let body: { kind?: string; ref?: string; return_to?: string; items?: { variant: string; qty: number }[]; delivery?: string };
  try { body = await req.json(); } catch { return json({ error: "Requête invalide" }, 400); }
  const shop = body.kind === "shop";
  if (shop ? !Array.isArray(body.items) || !body.items.length : !["pack", "single"].includes(body.kind ?? "") || !body.ref) return json({ error: "Requête invalide" }, 400);

  const { data: pay, error } = shop
    ? await admin.rpc("start_order", { p_user: user.id, p_items: body.items, p_delivery: body.delivery === "ship" ? "ship" : "pickup" })
    : await admin.rpc("start_payment", { p_user: user.id, p_kind: body.kind, p_ref: body.ref });
  if (error) return json({ error: error.message }, 400);

  const site = (Deno.env.get("SITE_URL") ?? new URL(req.headers.get("origin") ?? "http://localhost").origin).replace(/\/$/, "");
  const back = shop ? "compte" : body.return_to === "planning" ? "planning" : "compte";
  const f = new URLSearchParams({
    mode: "payment",
    locale: "fr",
    customer_email: user.email ?? "",
    client_reference_id: pay.id,
    "metadata[payment_id]": pay.id,
    "payment_intent_data[metadata][payment_id]": pay.id,
    success_url: `${site}/?paid=1#${back}`,
    cancel_url: `${site}/?cancelled=1#${shop ? "boutique" : back}`,
    expires_at: String(Math.floor(Date.now() / 1000) + 30 * 60), // places ou articles bloqués 30 min
  });
  if (shop) {
    // une ligne par article sur la page Stripe, plus la livraison
    const { data: order } = await admin.from("orders").select("delivery,shipping_cents,order_items(product_name,variant_label,qty,unit_cents)").eq("id", pay.order_id).single();
    const items = order?.order_items ?? [];
    items.forEach((it: { product_name: string; variant_label: string; qty: number; unit_cents: number }, i: number) => {
      f.set(`line_items[${i}][quantity]`, String(it.qty));
      f.set(`line_items[${i}][price_data][currency]`, "eur");
      f.set(`line_items[${i}][price_data][unit_amount]`, String(it.unit_cents));
      f.set(`line_items[${i}][price_data][product_data][name]`, it.variant_label === "Unique" ? it.product_name : `${it.product_name} · ${it.variant_label}`);
    });
    if (order?.shipping_cents) {
      const i = items.length;
      f.set(`line_items[${i}][quantity]`, "1");
      f.set(`line_items[${i}][price_data][currency]`, "eur");
      f.set(`line_items[${i}][price_data][unit_amount]`, String(order.shipping_cents));
      f.set(`line_items[${i}][price_data][product_data][name]`, "Livraison");
    }
    if (order?.delivery === "ship") {
      ["FR", "BE", "LU", "MC", "GP", "MQ", "GF", "RE", "YT"].forEach((c, i) => f.set(`shipping_address_collection[allowed_countries][${i}]`, c));
      f.set("phone_number_collection[enabled]", "true");
    }
    f.set("metadata[order_id]", pay.order_id);
  } else {
    f.set("line_items[0][quantity]", "1");
    f.set("line_items[0][price_data][currency]", "eur");
    f.set("line_items[0][price_data][unit_amount]", String(pay.amount_cents));
    f.set("line_items[0][price_data][product_data][name]", pay.label);
  }

  const r = await fetch("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${Deno.env.get("STRIPE_SECRET_KEY")}`,
      "Content-Type": "application/x-www-form-urlencoded",
      "Idempotency-Key": pay.id,
    },
    body: f,
  });
  const session = await r.json();
  if (!r.ok) {
    await admin.rpc("cancel_payment", { p_payment: pay.id });
    console.error("Stripe", session);
    return json({ error: "Le paiement n'a pas pu démarrer. Réessaie dans un instant." }, 502);
  }
  await admin.from("payments").update({ stripe_session_id: session.id }).eq("id", pay.id);
  return json({ url: session.url });
});
