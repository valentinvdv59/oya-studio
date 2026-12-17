# OYA Studio

L'app du studio de Lagree OYA, installable sur téléphone (PWA). Une seule app fait tout :

- **Côté clients** : planning des séances, réservation, liste d'attente, packs de crédits, paiement en ligne (Stripe), espace personnel, page À propos.
- **Côté studio** : planning et appel, clients et crédits, encaissements, réglages, et un pilotage économique pensé pour un studio : remplissage et revenu par place sur machine, rentabilité de chaque créneau et de chaque coach, cohortes de membres, compte de résultat, charges, banque et prévisionnel.

Tant que `config.js` n'est pas rempli, l'app tourne en **mode démo** (données d'exemple dans le navigateur, paiements simulés, code de connexion `123456`).

## Architecture

| Élément | Rôle |
|---|---|
| `index.html`, `style.css`, `app.js` | l'interface, sans étape de compilation |
| `finance.js` | le moteur de pilotage et le prévisionnel |
| `api-demo.js` / `api-supabase.js` | la même interface, branchée sur le navigateur (démo) ou sur Supabase (réel) |
| `supabase/migrations/` | la base : tables, règles de sécurité (RLS) et règles métier (crédits, liste d'attente, annulation) |
| `supabase/functions/` | le paiement Stripe : création du paiement et réception de la confirmation |
| `manifest.webmanifest`, `sw.js`, `icons/` | l'installation sur téléphone |

Les règles sensibles (débit des crédits, places, paiements) sont exécutées dans la base, jamais dans le navigateur : un client ne peut pas se donner de crédits ni réserver une place déjà prise.

## Mise en ligne

### 1. Supabase (base et comptes)
1. Crée un projet sur supabase.com (région Europe).
2. **SQL Editor** : colle et exécute `supabase/migrations/0001_init.sql`, puis `0002_oya_finances.sql`.
3. **Authentication > Emails > Templates > Magic Link** : remplace le contenu par un message qui contient le code, par exemple :
   `Ton code de connexion OYA : {{ .Token }}`
4. **Authentication > URL Configuration** : mets l'adresse du site dans *Site URL*.
5. Pour des e-mails fiables, configure un SMTP (Resend, Brevo…) dans **Authentication > SMTP** : l'envoi par défaut de Supabase est limité à quelques e-mails par heure.
6. Copie l'URL du projet et la clé `anon public` (**Project Settings > API**) dans `config.js`.

### 2. Ton compte gérante
Connecte-toi une première fois sur le site avec ton e-mail, puis dans **SQL Editor** :
```sql
update profiles set is_admin = true where email = 'ton@email.fr';
```

### 3. Stripe (paiement)
1. Sur dashboard.stripe.com, récupère la clé secrète (`sk_live_…`, ou `sk_test_…` pour tester).
2. Installe la CLI Supabase, puis depuis ce dossier :
```bash
supabase link --project-ref TON_PROJET
supabase functions deploy create-checkout
supabase functions deploy stripe-webhook --no-verify-jwt
supabase secrets set STRIPE_SECRET_KEY=sk_live_xxx SITE_URL=https://ton-domaine.fr
```
3. Stripe > **Développeurs > Webhooks** : ajoute l'adresse `https://TON_PROJET.supabase.co/functions/v1/stripe-webhook` avec les événements `checkout.session.completed`, `checkout.session.expired`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`. Copie le secret de signature puis :
```bash
supabase secrets set STRIPE_WEBHOOK_SECRET=whsec_xxx
```
4. Active Apple Pay et Google Pay dans Stripe > Paramètres > Moyens de paiement.

### 4. Hébergement
Le site est fait de fichiers statiques, hébergés gratuitement sur Cloudflare Workers depuis le dépôt privé. Le fichier `wrangler.jsonc` est déjà prêt, et `.assetsignore` empêche de servir le README, le dossier `supabase` et le dossier `.git`.

1. dash.cloudflare.com > Workers & Pages > Create application > GitHub.
2. Autoriser Cloudflare sur GitHub et choisir `oya-studio`.
3. Garder le nom du projet `oya-studio` (il doit être identique à celui de `wrangler.jsonc`), laisser la commande de build vide, garder `npx wrangler deploy`, puis Save and Deploy.
4. Le lien est de la forme `https://oya-studio.<ton-sous-domaine>.workers.dev`. Chaque envoi sur `main` met le site à jour.

Le HTTPS, fourni d'office, est obligatoire pour installer l'app sur le téléphone. Tu pourras brancher ton nom de domaine ensuite (Settings > Domains & Routes).

## Règles métier
- 1 réservation = 1 crédit, ou paiement de la séance à l'unité par carte.
- Annulation libre jusqu'au délai réglé (12 h par défaut) : crédit rendu. Après : séance due.
- Liste d'attente : la première personne avec un crédit prend la place libérée, automatiquement.
- Paiement par carte : la place est bloquée 30 minutes le temps de payer. Si elle est perdue entre-temps, la séance payée devient un crédit.
- Retrait par le studio ou suppression d'une séance : crédit toujours rendu.
- La séance découverte ne s'achète qu'une fois par personne.
