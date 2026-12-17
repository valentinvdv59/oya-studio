// Reçoit les notifications Stripe : valide le paiement (crédits, réservation ou commande) ou libère la place et le stock.
import { createClient } from "npm:@supabase/supabase-js@2.119.2";
import { verifyStripeSignature } from "./verify.ts";

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Méthode non autorisée", { status: 405 });
  const raw = await req.text();
  const ok = await verifyStripeSignature(raw, req.headers.get("stripe-signature"), Deno.env.get("STRIPE_WEBHOOK_SECRET")!);
  if (!ok) return new Response("Signature invalide", { status: 400 });

  const event = JSON.parse(raw);
  const s = event.data?.object ?? {};
  const paymentId = s.metadata?.payment_id ?? s.client_reference_id;
  if (!paymentId) return new Response("ignoré", { status: 200 });

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });

  let res;
  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded":
      if (s.payment_status !== "paid") break; // paiement différé : on attend async_payment_succeeded
      res = await db.rpc("complete_payment", { p_payment: paymentId, p_session: s.id });
      // commande livrée : on garde l'adresse saisie sur la page Stripe
      const ship = s.collected_information?.shipping_details ?? s.shipping_details;
      if (!res.error && s.metadata?.order_id && ship) {
        await db.from("orders").update({ shipping_address: { ...ship, phone: s.customer_details?.phone ?? null } }).eq("id", s.metadata.order_id);
      }
      break;
    case "checkout.session.expired":
    case "checkout.session.async_payment_failed":
      res = await db.rpc("cancel_payment", { p_payment: paymentId });
      break;
  }
  if (res?.error) {
    console.error(event.type, res.error);
    return new Response("erreur", { status: 500 }); // Stripe renverra la notification
  }
  return new Response(JSON.stringify({ received: true, result: res?.data ?? null }), {
    headers: { "Content-Type": "application/json" },
  });
});
