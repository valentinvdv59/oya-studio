-- OYA Studio : schéma, sécurité (RLS) et règles métier
-- À exécuter une fois dans Supabase : SQL Editor > New query > coller > Run.

create extension if not exists pgcrypto;

-- ---------- Tables ----------
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  first_name text not null default '',
  last_name text not null default '',
  phone text not null default '',
  credits int not null default 0 check (credits >= 0),
  is_admin boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.classes (
  id uuid primary key default gen_random_uuid(),
  starts_at timestamptz not null,
  duration_min int not null default 45 check (duration_min between 10 and 240),
  type text not null,
  coach text not null default 'Zoé',
  capacity int not null default 10 check (capacity between 1 and 100),
  price_cents int not null default 3200 check (price_cents >= 0),
  created_at timestamptz not null default now()
);
create index on public.classes (starts_at);

create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  status text not null check (status in ('pending','booked','waitlist','cancelled')),
  paid_with text not null default 'credit' check (paid_with in ('credit','card','studio')),
  hold_until timestamptz,            -- place bloquée pendant un paiement en cours
  checked_in boolean not null default false,
  created_at timestamptz not null default now()
);
create unique index bookings_one_active on public.bookings (class_id, user_id) where status <> 'cancelled';
create index on public.bookings (user_id);

create table public.packs (
  id text primary key,
  name text not null,
  credits int not null check (credits > 0),
  price_cents int not null check (price_cents >= 0),
  note text not null default '',
  one_per_client boolean not null default false,
  active boolean not null default true,
  sort int not null default 0
);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('pack','single','studio')),
  label text not null,
  amount_cents int not null,
  status text not null default 'pending' check (status in ('pending','paid','cancelled')),
  pack_id text references public.packs(id),
  class_id uuid references public.classes(id) on delete set null,
  booking_id uuid references public.bookings(id) on delete set null,
  stripe_session_id text unique,
  created_at timestamptz not null default now(),
  paid_at timestamptz
);
create index on public.payments (user_id);
create index on public.payments (paid_at);

create table public.settings (
  id int primary key default 1 check (id = 1),
  cancel_hours int not null default 12 check (cancel_hours >= 0),
  studio_name text not null default 'OYA Studio',
  timezone text not null default 'Europe/Paris'  -- fuseau du studio (ex. America/Guadeloupe)
);
insert into public.settings default values;

insert into public.packs (id, name, credits, price_cents, note, one_per_client, sort) values
  ('decouverte', 'Séance découverte', 1, 2500, 'Une seule fois par personne', true, 1),
  ('pack5', 'Pack 5 séances', 5, 15000, 'Valable 2 mois', false, 2),
  ('pack10', 'Pack 10 séances', 10, 29000, 'Valable 4 mois', false, 3),
  ('pack20', 'Pack 20 séances', 20, 54000, 'Valable 6 mois', false, 4);

-- ---------- Helpers ----------
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select is_admin from public.profiles where id = auth.uid()), false)
$$;

-- Une place compte si réservée, ou bloquée par un paiement encore en cours
create or replace function public.seats_taken(p_class uuid) returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from public.bookings
  where class_id = p_class
    and (status = 'booked' or (status = 'pending' and hold_until > now()))
$$;

-- Profil créé automatiquement à l'inscription
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, first_name, last_name, phone)
  values (new.id, new.email,
          coalesce(new.raw_user_meta_data->>'first_name',''),
          coalesce(new.raw_user_meta_data->>'last_name',''),
          coalesce(new.raw_user_meta_data->>'phone',''))
  on conflict (id) do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Passe la 1re personne de la liste d'attente qui a un crédit
create or replace function public.promote_waitlist(p_class uuid) returns void
language plpgsql security definer set search_path = public as $$
declare c public.classes; w record;
begin
  select * into c from public.classes where id = p_class for update;
  if c.starts_at <= now() then return; end if;
  loop
    exit when public.seats_taken(p_class) >= c.capacity;
    select b.id, b.user_id into w from public.bookings b join public.profiles p on p.id = b.user_id
      where b.class_id = p_class and b.status = 'waitlist' and p.credits > 0
      order by b.created_at limit 1 for update of b;
    exit when not found;
    update public.profiles set credits = credits - 1 where id = w.user_id;
    update public.bookings set status = 'booked', paid_with = 'credit' where id = w.id;
  end loop;
end $$;

-- ---------- Planning public (avec taux de remplissage) ----------
create or replace function public.get_schedule(p_from timestamptz, p_to timestamptz)
returns table (id uuid, starts_at timestamptz, duration_min int, type text, coach text,
               capacity int, price_cents int, taken int, waiting int, my_status text, my_booking uuid)
language sql stable security definer set search_path = public as $$
  select c.id, c.starts_at, c.duration_min, c.type, c.coach, c.capacity, c.price_cents,
         public.seats_taken(c.id),
         (select count(*)::int from public.bookings w where w.class_id = c.id and w.status = 'waitlist'),
         m.status, m.id
  from public.classes c
  left join lateral (
    select b.id, b.status from public.bookings b
    where b.class_id = c.id and b.user_id = auth.uid()
      and (b.status in ('booked','waitlist') or (b.status = 'pending' and b.hold_until > now()))
    limit 1) m on true
  where c.starts_at >= p_from and c.starts_at < p_to
  order by c.starts_at
$$;

-- ---------- Actions client ----------
create or replace function public.book_with_credit(p_class uuid) returns text
language plpgsql security definer set search_path = public as $$
declare c public.classes; me public.profiles;
begin
  if auth.uid() is null then raise exception 'Connexion requise'; end if;
  select * into c from public.classes where id = p_class for update;
  if not found then raise exception 'Séance introuvable'; end if;
  if c.starts_at <= now() then raise exception 'Séance déjà commencée'; end if;
  if exists (select 1 from public.bookings where class_id = p_class and user_id = auth.uid()
             and (status in ('booked','waitlist') or (status = 'pending' and hold_until > now()))) then
    raise exception 'Tu es déjà inscrit·e à cette séance';
  end if;
  update public.bookings set status = 'cancelled'
    where class_id = p_class and user_id = auth.uid() and status = 'pending';
  select * into me from public.profiles where id = auth.uid() for update;
  if public.seats_taken(p_class) >= c.capacity then
    insert into public.bookings (class_id, user_id, status) values (p_class, auth.uid(), 'waitlist');
    return 'waitlist';
  end if;
  if me.credits < 1 then raise exception 'Plus de crédit : achète un pack ou paie la séance'; end if;
  update public.profiles set credits = credits - 1 where id = auth.uid();
  insert into public.bookings (class_id, user_id, status, paid_with) values (p_class, auth.uid(), 'booked', 'credit');
  return 'booked';
end $$;

create or replace function public.cancel_booking(p_booking uuid) returns text
language plpgsql security definer set search_path = public as $$
declare b public.bookings; c public.classes; s public.settings; refunded boolean := false;
begin
  select * into b from public.bookings where id = p_booking for update;
  if not found or (b.user_id <> auth.uid() and not public.is_admin()) then raise exception 'Réservation introuvable'; end if;
  if b.status = 'cancelled' then return 'already'; end if;
  select * into c from public.classes where id = b.class_id;
  select * into s from public.settings where id = 1;
  if c.starts_at <= now() and not public.is_admin() then raise exception 'Séance passée'; end if;
  if b.status = 'booked' and (public.is_admin() or c.starts_at - now() >= make_interval(hours => s.cancel_hours)) then
    update public.profiles set credits = credits + 1 where id = b.user_id;
    refunded := true;
  end if;
  update public.bookings set status = 'cancelled' where id = p_booking;
  perform public.promote_waitlist(b.class_id);
  return case when refunded then 'refunded' else 'cancelled' end;
end $$;

-- ---------- Actions back office ----------
create or replace function public.admin_add_booking(p_class uuid, p_user uuid) returns text
language plpgsql security definer set search_path = public as $$
declare c public.classes; me public.profiles;
begin
  if not public.is_admin() then raise exception 'Accès refusé'; end if;
  select * into c from public.classes where id = p_class for update;
  select * into me from public.profiles where id = p_user for update;
  if exists (select 1 from public.bookings where class_id = p_class and user_id = p_user and status in ('booked','waitlist')) then
    raise exception 'Déjà inscrit·e';
  end if;
  if public.seats_taken(p_class) >= c.capacity then
    insert into public.bookings (class_id, user_id, status) values (p_class, p_user, 'waitlist');
    return 'waitlist';
  end if;
  if me.credits > 0 then
    update public.profiles set credits = credits - 1 where id = p_user;
    insert into public.bookings (class_id, user_id, status, paid_with) values (p_class, p_user, 'booked', 'credit');
  else
    insert into public.bookings (class_id, user_id, status, paid_with) values (p_class, p_user, 'booked', 'studio');
  end if;
  return 'booked';
end $$;

create or replace function public.admin_set_checkin(p_booking uuid, p_value boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Accès refusé'; end if;
  update public.bookings set checked_in = p_value where id = p_booking;
end $$;

create or replace function public.admin_set_credits(p_user uuid, p_credits int, p_studio_cents int default 0, p_label text default 'Encaissement studio')
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Accès refusé'; end if;
  update public.profiles set credits = greatest(0, p_credits) where id = p_user;
  if coalesce(p_studio_cents,0) > 0 then
    insert into public.payments (user_id, kind, label, amount_cents, status, paid_at)
    values (p_user, 'studio', p_label, p_studio_cents, 'paid', now());
  end if;
end $$;

create or replace function public.admin_delete_class(p_class uuid) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not public.is_admin() then raise exception 'Accès refusé'; end if;
  update public.profiles p set credits = credits + 1
    from public.bookings b where b.class_id = p_class and b.status = 'booked' and b.user_id = p.id;
  get diagnostics n = row_count;
  delete from public.classes where id = p_class;
  return n;
end $$;

-- Copie les séances d'une période vers la semaine suivante (sans doublon)
create or replace function public.admin_duplicate_week(p_from timestamptz, p_to timestamptz) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not public.is_admin() then raise exception 'Accès refusé'; end if;
  insert into public.classes (starts_at, duration_min, type, coach, capacity, price_cents)
  select c.starts_at + interval '7 days', c.duration_min, c.type, c.coach, c.capacity, c.price_cents
  from public.classes c
  where c.starts_at >= p_from and c.starts_at < p_to
    and not exists (select 1 from public.classes d where d.starts_at = c.starts_at + interval '7 days');
  get diagnostics n = row_count;
  return n;
end $$;

-- ---------- Paiement Stripe (appelées par les fonctions serveur uniquement) ----------
create or replace function public.start_payment(p_user uuid, p_kind text, p_ref text) returns public.payments
language plpgsql security definer set search_path = public as $$
declare pk public.packs; c public.classes; pay public.payments; bk uuid; tz text := (select timezone from public.settings where id = 1);
begin
  if p_kind = 'pack' then
    select * into pk from public.packs where id = p_ref and active;
    if not found then raise exception 'Offre introuvable'; end if;
    if pk.one_per_client and exists (select 1 from public.payments where user_id = p_user and pack_id = pk.id and status = 'paid') then
      raise exception 'Offre déjà utilisée';
    end if;
    insert into public.payments (user_id, kind, label, amount_cents, pack_id)
    values (p_user, 'pack', pk.name, pk.price_cents, pk.id) returning * into pay;
  elsif p_kind = 'single' then
    select * into c from public.classes where id = p_ref::uuid for update;
    if not found or c.starts_at <= now() then raise exception 'Séance indisponible'; end if;
    if exists (select 1 from public.bookings where class_id = c.id and user_id = p_user
               and (status in ('booked','waitlist') or (status = 'pending' and hold_until > now()))) then
      raise exception 'Tu es déjà inscrit·e à cette séance';
    end if;
    update public.bookings set status = 'cancelled' where class_id = c.id and user_id = p_user and status = 'pending';
    if public.seats_taken(c.id) >= c.capacity then raise exception 'Séance complète'; end if;
    insert into public.bookings (class_id, user_id, status, paid_with, hold_until)
    values (c.id, p_user, 'pending', 'card', now() + interval '31 minutes') returning id into bk;
    insert into public.payments (user_id, kind, label, amount_cents, class_id, booking_id)
    values (p_user, 'single', 'Séance ' || c.type || ' ' || to_char(c.starts_at at time zone tz, 'DD/MM HH24:MI'), c.price_cents, c.id, bk)
    returning * into pay;
  else
    raise exception 'Type de paiement inconnu';
  end if;
  return pay;
end $$;

create or replace function public.complete_payment(p_payment uuid, p_session text) returns text
language plpgsql security definer set search_path = public as $$
declare pay public.payments; pk public.packs; b public.bookings; c public.classes;
begin
  select * into pay from public.payments where id = p_payment for update;
  if not found then return 'unknown'; end if;
  if pay.status = 'paid' then return 'already'; end if;
  update public.payments set status = 'paid', paid_at = now(), stripe_session_id = p_session where id = p_payment;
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
  -- place perdue entre-temps : la séance payée devient un crédit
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
  if pay.booking_id is not null then
    update public.bookings set status = 'cancelled' where id = pay.booking_id and status = 'pending';
    perform public.promote_waitlist(pay.class_id);
  end if;
end $$;

-- ---------- Sécurité ----------
alter table public.profiles enable row level security;
alter table public.classes enable row level security;
alter table public.bookings enable row level security;
alter table public.packs enable row level security;
alter table public.payments enable row level security;
alter table public.settings enable row level security;

create policy "profil: lecture soi ou admin" on public.profiles for select using (id = auth.uid() or public.is_admin());
create policy "profil: modif soi" on public.profiles for update using (id = auth.uid()) with check (id = auth.uid());
revoke update on public.profiles from anon, authenticated;
grant update (first_name, last_name, phone) on public.profiles to authenticated;

create policy "séances: lecture publique" on public.classes for select using (true);
create policy "séances: admin écrit" on public.classes for all using (public.is_admin()) with check (public.is_admin());

create policy "réservations: lecture soi ou admin" on public.bookings for select using (user_id = auth.uid() or public.is_admin());

create policy "offres: lecture publique" on public.packs for select using (true);
create policy "offres: admin écrit" on public.packs for all using (public.is_admin()) with check (public.is_admin());

create policy "paiements: lecture soi ou admin" on public.payments for select using (user_id = auth.uid() or public.is_admin());

create policy "réglages: lecture publique" on public.settings for select using (true);
create policy "réglages: admin écrit" on public.settings for update using (public.is_admin()) with check (public.is_admin());

-- Les fonctions sensibles ne sont appelables que par le serveur
revoke execute on function public.start_payment(uuid, text, text) from public, anon, authenticated;
revoke execute on function public.complete_payment(uuid, text) from public, anon, authenticated;
revoke execute on function public.cancel_payment(uuid) from public, anon, authenticated;
revoke execute on function public.promote_waitlist(uuid) from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
grant execute on function public.start_payment(uuid, text, text) to service_role;
grant execute on function public.complete_payment(uuid, text) to service_role;
grant execute on function public.cancel_payment(uuid) to service_role;
