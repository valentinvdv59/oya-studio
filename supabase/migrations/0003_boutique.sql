-- OYA Studio : boutique en ligne (produits, tailles et stock, commandes, paiement Stripe).
-- À exécuter après 0002_oya_finances.sql.

-- ---------- Catalogue ----------
create table public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  category text not null default 'Pour la séance',
  tagline text not null default '',
  description text not null default '',
  details text not null default '',          -- une ligne par caractéristique (matière, taille, entretien…)
  price_cents int not null check (price_cents >= 0),
  image_url text not null default '',
  active boolean not null default true,
  sort int not null default 0,
  created_at timestamptz not null default now()
);
create table public.product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  label text not null default 'Unique',       -- taille ou modèle
  stock int not null default 0 check (stock >= 0),
  sort int not null default 0
);
create index on public.product_variants (product_id);
-- Prix d'achat : séparé pour ne jamais être lisible par les clients
create table public.product_costs (
  product_id uuid primary key references public.products(id) on delete cascade,
  cost_cents int not null default 0 check (cost_cents >= 0)
);

-- ---------- Commandes ----------
create table public.orders (
  id uuid primary key default gen_random_uuid(),
  number bigint generated always as identity,
  user_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','paid','ready','shipped','done','cancelled')),
  delivery text not null check (delivery in ('pickup','ship')),
  subtotal_cents int not null,
  shipping_cents int not null default 0,
  total_cents int not null,
  shipping_address jsonb,
  hold_until timestamptz,
  created_at timestamptz not null default now(),
  paid_at timestamptz
);
create index on public.orders (user_id);
create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  variant_id uuid references public.product_variants(id) on delete set null,
  product_id uuid references public.products(id) on delete set null,
  product_name text not null,
  variant_label text not null,
  qty int not null check (qty > 0),
  unit_cents int not null,
  cost_cents int not null default 0
);
create index on public.order_items (order_id);

alter table public.payments drop constraint if exists payments_kind_check;
alter table public.payments add constraint payments_kind_check check (kind in ('pack','single','studio','shop'));
alter table public.payments add column if not exists order_id uuid references public.orders(id) on delete set null;

alter table public.settings
  add column if not exists shop_ship boolean not null default true,
  add column if not exists shop_shipping_cents int not null default 690,
  add column if not exists shop_free_from_cents int not null default 6000;

-- Quantité réellement disponible : stock moins les paniers en cours de paiement (30 min)
create or replace function public.variant_available(p_variant uuid) returns int
language sql stable security definer set search_path = public as $$
  select v.stock - coalesce((select sum(i.qty) from public.order_items i join public.orders o on o.id = i.order_id
    where i.variant_id = v.id and o.status = 'pending' and o.hold_until > now()), 0)::int
  from public.product_variants v where v.id = p_variant
$$;

-- Catalogue public : produits actifs, tailles et disponibilité
create or replace function public.get_shop() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', p.id, 'name', p.name, 'category', p.category, 'tagline', p.tagline, 'description', p.description,
    'details', p.details, 'price_cents', p.price_cents, 'image_url', p.image_url, 'sort', p.sort,
    'variants', (select coalesce(jsonb_agg(jsonb_build_object('id', v.id, 'label', v.label, 'available', greatest(0, public.variant_available(v.id))) order by v.sort, v.label), '[]'::jsonb)
                 from public.product_variants v where v.product_id = p.id)
  ) order by p.sort, p.name), '[]'::jsonb)
  from public.products p where p.active
$$;

-- Ouvre une commande en attente de paiement et bloque les articles 30 minutes.
-- p_items : [{"variant": "uuid", "qty": 2}, …]
create or replace function public.start_order(p_user uuid, p_items jsonb, p_delivery text) returns public.payments
language plpgsql security definer set search_path = public as $$
declare st public.settings; o public.orders; pay public.payments; it jsonb; v public.product_variants; p public.products;
  q int; sub int := 0; n int := 0; ship int := 0; cost int;
begin
  if p_delivery not in ('pickup','ship') then raise exception 'Mode de livraison inconnu'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'Panier vide'; end if;
  select * into st from public.settings where id = 1;
  if p_delivery = 'ship' and not st.shop_ship then raise exception 'La livraison n''est pas proposée pour le moment'; end if;
  insert into public.orders (user_id, delivery, subtotal_cents, total_cents, hold_until)
    values (p_user, p_delivery, 0, 0, now() + interval '31 minutes') returning * into o;
  for it in select * from jsonb_array_elements(p_items) loop
    q := (it->>'qty')::int;
    if q is null or q < 1 or q > 20 then raise exception 'Quantité invalide'; end if;
    select * into v from public.product_variants where id = (it->>'variant')::uuid for update;
    if not found then raise exception 'Article introuvable'; end if;
    select * into p from public.products where id = v.product_id;
    if not p.active then raise exception '% n''est plus disponible', p.name; end if;
    if public.variant_available(v.id) < q then
      raise exception 'Plus assez de stock pour % (%)', p.name, v.label;
    end if;
    select coalesce(c.cost_cents, 0) into cost from public.product_costs c where c.product_id = p.id;
    insert into public.order_items (order_id, variant_id, product_id, product_name, variant_label, qty, unit_cents, cost_cents)
      values (o.id, v.id, p.id, p.name, v.label, q, p.price_cents, coalesce(cost, 0));
    sub := sub + q * p.price_cents; n := n + q;
  end loop;
  if p_delivery = 'ship' and sub < st.shop_free_from_cents then ship := st.shop_shipping_cents; end if;
  update public.orders set subtotal_cents = sub, shipping_cents = ship, total_cents = sub + ship where id = o.id;
  insert into public.payments (user_id, kind, label, amount_cents, order_id)
    values (p_user, 'shop', 'Commande boutique n° ' || o.number || ' (' || n || ' article' || case when n > 1 then 's' else '' end || ')', sub + ship, o.id)
    returning * into pay;
  return pay;
end $$;

-- Paiement validé : la commande passe en « payée » et le stock est décompté (une seule fois)
create or replace function public.complete_payment(p_payment uuid, p_session text) returns text
language plpgsql security definer set search_path = public as $$
declare pay public.payments; pk public.packs; b public.bookings; c public.classes;
begin
  select * into pay from public.payments where id = p_payment for update;
  if not found then return 'unknown'; end if;
  if pay.status = 'paid' then return 'already'; end if;
  update public.payments set status = 'paid', paid_at = now(), stripe_session_id = p_session where id = p_payment;
  if pay.kind = 'shop' then
    update public.orders set status = 'paid', paid_at = now(), hold_until = null where id = pay.order_id;
    update public.product_variants v set stock = greatest(0, v.stock - i.qty)
      from public.order_items i where i.order_id = pay.order_id and i.variant_id = v.id;
    return 'ordered';
  end if;
  if pay.kind = 'pack' then
    select * into pk from public.packs where id = pay.pack_id;
    update public.profiles set credits = credits + pk.credits where id = pay.user_id;
    return 'credited';
  end if;
  select * into b from public.bookings where id = pay.booking_id for update;
  select * into c from public.classes where id = pay.class_id for update;
  if b.id is not null and (b.status = 'pending'
      or (b.status = 'cancelled' and c.id is not null and public.seats_taken(c.id) < c.capacity
          and not exists (select 1 from public.bookings x where x.class_id = c.id and x.user_id = b.user_id and x.status in ('booked','waitlist')))) then
    update public.bookings set status = 'booked', hold_until = null where id = b.id;
    return 'booked';
  end if;
  update public.profiles set credits = credits + 1 where id = pay.user_id;
  return 'credited';
end $$;

create or replace function public.cancel_payment(p_payment uuid) returns void
language plpgsql security definer set search_path = public as $$
declare pay public.payments;
begin
  select * into pay from public.payments where id = p_payment for update;
  if not found or pay.status <> 'pending' then return; end if;
  update public.payments set status = 'cancelled' where id = p_payment;
  if pay.order_id is not null then
    update public.orders set status = 'cancelled', hold_until = null where id = pay.order_id and status = 'pending';
  end if;
  if pay.booking_id is not null then
    update public.bookings set status = 'cancelled' where id = pay.booking_id and status = 'pending';
    perform public.promote_waitlist(pay.class_id);
  end if;
end $$;

-- ---------- Sécurité ----------
alter table public.products enable row level security;
alter table public.product_variants enable row level security;
alter table public.product_costs enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;

create policy "produits visibles" on public.products for select using (active or public.is_admin());
create policy "produits gérés par l'admin" on public.products for all using (public.is_admin()) with check (public.is_admin());
create policy "tailles visibles" on public.product_variants for select using (true);
create policy "tailles gérées par l'admin" on public.product_variants for all using (public.is_admin()) with check (public.is_admin());
create policy "prix d'achat admin" on public.product_costs for all using (public.is_admin()) with check (public.is_admin());
create policy "mes commandes" on public.orders for select using (user_id = auth.uid() or public.is_admin());
create policy "suivi des commandes par l'admin" on public.orders for update using (public.is_admin()) with check (public.is_admin());
create policy "articles de mes commandes" on public.order_items for select
  using (exists (select 1 from public.orders o where o.id = order_id and (o.user_id = auth.uid() or public.is_admin())));

revoke execute on function public.start_order(uuid, jsonb, text) from public, anon, authenticated;
grant execute on function public.start_order(uuid, jsonb, text) to service_role;
revoke execute on function public.complete_payment(uuid, text) from public, anon, authenticated;
revoke execute on function public.cancel_payment(uuid) from public, anon, authenticated;
grant execute on function public.complete_payment(uuid, text) to service_role;
grant execute on function public.cancel_payment(uuid) to service_role;
grant execute on function public.get_shop() to anon, authenticated;
revoke execute on function public.variant_available(uuid) from public, anon, authenticated;

-- ---------- Catalogue de départ (à adapter dans le back office) ----------
-- Les images « art:… » sont des illustrations intégrées à l'app, à remplacer par tes photos.
with p as (
  insert into public.products (name, category, tagline, description, details, price_cents, image_url, sort) values
  ('Chaussettes antidérapantes OYA', 'Pour la séance', 'Obligatoires sur la Megaformer', 'Semelle en picots de silicone pour une accroche nette sur le chariot et la plateforme. Bord-côte qui ne glisse pas.', E'80 % coton, 17 % polyamide, 3 % élasthanne\nPicots silicone sur toute la semelle\nLavage à 30 °C, pas de sèche-linge', 1600, 'art:socks', 1),
  ('Gourde isotherme 500 ml', 'Pour la séance', 'Froid 24 h, chaud 12 h', 'Double paroi en inox, bouchon étanche avec anse. Elle tient dans le porte-gourde de la machine.', E'Inox 18/8, double paroi sous vide\n500 ml · 26 cm\nSans BPA · lavage à la main', 2800, 'art:bottle', 2),
  ('Serviette de séance', 'Pour la séance', 'Microfibre absorbante, séchage rapide', 'Taillée pour la Megaformer : assez longue pour couvrir le chariot, légère dans un sac.', E'Microfibre 300 g/m²\n110 × 45 cm\nLavage à 40 °C', 1800, 'art:towel', 3),
  ('Bougie Santal & Figue', 'Maison', 'Cire de soja, mèche en coton', 'Le parfum du studio, chez toi. Notes de bois de santal, de figue et une pointe de vétiver.', E'Cire de soja végétale · 180 g\nEnviron 40 h de combustion', 3200, 'art:candle', 4),
  ('Encens bois de santal', 'Rituels', 'Boîte de 20 bâtonnets', 'Pour un moment calme après la séance : respiration, étirements ou lecture.', E'20 bâtonnets · 30 min chacun\nBois de santal et résines naturelles', 1200, 'art:incense', 5),
  ('Thé vert sencha', 'Rituels', 'Boîte de 100 g', 'Un thé vert japonais doux et végétal, à infuser 2 minutes à 70 °C.', E'100 g · environ 40 tasses\nInfusion 2 min à 70 °C', 1400, 'art:tea', 6),
  ('Tote bag OYA', 'Maison', 'Coton épais', 'Assez grand pour la serviette, la gourde et une tenue de rechange.', E'Coton 340 g/m²\n38 × 42 cm, soufflet 10 cm\nPoche intérieure', 2200, 'art:tote', 7),
  ('Brassière Sculpt', 'Vêtements', 'Maintien moyen, dos croisé', 'Tissu doux et couvrant, coutures plates pour bouger sans gêne sur la machine.', E'78 % polyamide recyclé, 22 % élasthanne\nCoussinets amovibles\nLavage à 30 °C', 4900, 'art:bra', 8),
  ('Legging Sculpt 7/8', 'Vêtements', 'Taille haute, gainant', 'Longueur 7/8 pour laisser la cheville libre, taille haute qui ne roule pas pendant le gainage.', E'78 % polyamide recyclé, 22 % élasthanne\nPoche à la taille\nLavage à 30 °C', 6900, 'art:legging', 9)
  returning id, image_url
)
insert into public.product_variants (product_id, label, stock, sort)
select p.id, v.label, v.stock, v.sort from p
join (values
  ('art:socks', '35-38', 30, 1), ('art:socks', '39-42', 30, 2),
  ('art:bottle', 'Sable', 12, 1), ('art:bottle', 'Sauge', 12, 2),
  ('art:towel', 'Unique', 20, 1),
  ('art:candle', 'Unique', 15, 1),
  ('art:incense', 'Unique', 25, 1),
  ('art:tea', 'Unique', 20, 1),
  ('art:tote', 'Unique', 15, 1),
  ('art:bra', 'XS', 4, 1), ('art:bra', 'S', 6, 2), ('art:bra', 'M', 6, 3), ('art:bra', 'L', 4, 4),
  ('art:legging', 'XS', 4, 1), ('art:legging', 'S', 6, 2), ('art:legging', 'M', 6, 3), ('art:legging', 'L', 4, 4)
) as v(img, label, stock, sort) on v.img = p.image_url;

insert into public.product_costs (product_id, cost_cents)
select id, case image_url when 'art:socks' then 450 when 'art:bottle' then 1100 when 'art:towel' then 600 when 'art:candle' then 1100
  when 'art:incense' then 400 when 'art:tea' then 550 when 'art:tote' then 700 when 'art:bra' then 1800 when 'art:legging' then 2500 else 0 end
from public.products;
