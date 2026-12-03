# WHY NOT SHOP

A premium digital products and services e-commerce platform with a manually verified wallet system.
Customers top up a wallet (bKash, Nagad, Binance), an admin verifies each payment, and customers then buy digital products with their wallet balance.

**Live demo:** https://why-not-shop-app.taiabahmed1806.workers.dev

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS, React Router
- **Backend:** Supabase (PostgreSQL, Auth, Storage, SQL functions / RPC)
- **Hosting:** Cloudflare (Workers Builds, auto-deploy from `main`)
- **Source control:** GitHub

## Features

**Customer**
- - Sign up, sign in (email and Google), password reset, profile editing
- Product catalog with categories and search
- Cart (saved in the browser) and wallet checkout
- Wallet balance and deposit requests (bKash, Nagad, Binance, minimum 20 BDT) with payment proof upload
- Order history with Orders / Completed / Received views and digital delivery details
- Support tickets, notifications, website policies

**Admin**
- Role-based admin panel (admin and support roles)
- Deposit review: approve or reject, with proof preview
- Product management: add products, update price, purchase cost and stock
- Order management: mark completed, add delivery details, refund to wallet

## Security Design

- Row Level Security is enabled on all 11 tables, and customers can only read or change their own data.
- Roles live in a separate `user_roles` table that only admins can modify, so users cannot promote themselves.
- Wallet balances and the transaction ledger have no client write access. All money movement goes through `SECURITY DEFINER` RPC functions:
  `approve_deposit`, `reject_deposit`, `place_wallet_order`, `refund_order`.
- Deposit approval, order payment and stock deduction each run in a single atomic transaction with row locks.
- Order prices are always read from the database, never trusted from the client.
- A database trigger (`guard_order_update`) blocks tampering with order amount, owner and status; refunds are only possible through `refund_order`.
- Duplicate transaction references are rejected, ignoring case and spaces.
- Column-level permissions restrict what customers can edit on profiles and notifications.
- No secrets are stored in the repository. Only the public (publishable) Supabase key is used in the frontend.

## Project Structure

```
src/
  app/          app setup
  components/   ui/ and layout/
  features/     auth, cart, wallet, orders, support, notifications, admin
  pages/        route-level screens
  lib/          Supabase client
  types/        TypeScript types
supabase/
  migrations/   ordered SQL migrations (00001 to 00005)
```

## Getting Started

1. Install dependencies:

```
npm install
```

2. Copy `.env.example` to `.env` and fill in your Supabase project values:

```
VITE_SUPABASE_URL=
VITE_SUPABASE_PUBLISHABLE_KEY=
```

3. In the Supabase SQL Editor, run the files in `supabase/migrations` in order (00001 to 00005).

4. Start the dev server:

```
npm run dev
```

## Deployment

Pushing to `main` triggers an automatic build on Cloudflare (`npm run build`, then `npx wrangler deploy`).
Set `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` and `NODE_VERSION=22` as build variables.

## Notes and Limitations

- Google sign-in runs in Google's "Testing" mode, so only approved test users can use it. Publishing it needs a public privacy policy page.
- Email confirmation is turned off in the demo project for easy sign-up. Enable it for production.
- Free-tier limits apply (Supabase Free pauses an inactive project after about a week).

## Roadmap

- Hide `purchase_cost` from the public product API (admin-only access)
- Sales reports, expense tracking, profit and loss, CSV export, audit logs
- Clean up remaining lint warnings and split the JS bundle