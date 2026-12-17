-- OYA Studio : page À propos, pilotage financier (charges, banque, paramètres) et photo.
-- À exécuter après 0001_init.sql.

alter table public.settings
  add column if not exists machines int not null default 10,
  add column if not exists about_name text not null default '',
  add column if not exists about_role text not null default '',
  add column if not exists about_lead text not null default '',
  add column if not exists about_story text not null default '',
  add column if not exists about_photo text not null default '',
  add column if not exists instagram text not null default '';
update public.settings set studio_name = 'OYA Studio' where id = 1;
update public.settings set about_name = 'Zoé', about_role = 'Fondatrice et coach Lagree' where id = 1 and about_name = '';

-- Charges fixes et dépenses
create table public.expenses (
  id text primary key default gen_random_uuid()::text,
  label text not null,
  category text not null,
  amount numeric(12,2) not null check (amount >= 0),
  recurrence text not null check (recurrence in ('once','monthly','quarterly','yearly')),
  date date not null,
  end_date date,
  note text not null default ''
);

-- Comptes bancaires et opérations
create table public.accounts (
  id text primary key default gen_random_uuid()::text,
  name text not null,
  bank text not null default '',
  opening_balance numeric(12,2) not null default 0,
  opening_date date not null default current_date
);
create table public.bank_tx (
  id text primary key default gen_random_uuid()::text,
  account_id text not null references public.accounts(id) on delete cascade,
  date date not null,
  label text not null,
  amount numeric(12,2) not null,
  category text not null default 'Autre'
);
create index on public.bank_tx (account_id, date);

-- Paramètres libres (coûts variables, hypothèses du prévisionnel)
create table public.kv (
  key text primary key,
  value jsonb not null
);

alter table public.expenses enable row level security;
alter table public.accounts enable row level security;
alter table public.bank_tx enable row level security;
alter table public.kv enable row level security;
create policy "charges: admin" on public.expenses for all using (public.is_admin()) with check (public.is_admin());
create policy "comptes: admin" on public.accounts for all using (public.is_admin()) with check (public.is_admin());
create policy "opérations: admin" on public.bank_tx for all using (public.is_admin()) with check (public.is_admin());
create policy "paramètres: admin" on public.kv for all using (public.is_admin()) with check (public.is_admin());

-- Stockage public pour la photo de la page À propos (lecture libre, écriture réservée à l'équipe)
insert into storage.buckets (id, name, public) values ('public', 'public', true) on conflict (id) do nothing;
create policy "photos: lecture" on storage.objects for select using (bucket_id = 'public');
create policy "photos: équipe écrit" on storage.objects for insert with check (bucket_id = 'public' and public.is_admin());
create policy "photos: équipe modifie" on storage.objects for update using (bucket_id = 'public' and public.is_admin());
create policy "photos: équipe supprime" on storage.objects for delete using (bucket_id = 'public' and public.is_admin());

-- Charges du studio au départ (modifiables dans Back office > Charges)
insert into public.expenses (label, category, amount, recurrence, date)
select v.label, v.category, v.amount, v.rec, date_trunc('month', now())::date
from (values
  ('Loyer du local', 'Loyer du local', 900, 'monthly'),
  ('Provision de charges', 'Charges locatives', 100, 'monthly'),
  ('Électricité et eau', 'Énergie et eau', 100, 'monthly'),
  ('Ménage et serviettes', 'Ménage et linge', 100, 'monthly'),
  ('Publicité Instagram', 'Marketing et réseaux', 100, 'monthly'),
  ('Logiciels, musique, téléphone', 'Logiciels et abonnements', 95, 'monthly'),
  ('Assurance RC pro et locaux', 'Assurance RC pro et locaux', 1100, 'yearly'),
  ('Expert-comptable', 'Comptable et juridique', 80, 'monthly'),
  ('Location des Megaformers', 'Machines (crédit-bail ou location)', 0, 'monthly')
) as v(label, category, amount, rec)
where not exists (select 1 from public.expenses);
