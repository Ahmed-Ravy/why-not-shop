# WHY NOT SHOP

Digital products & services e-commerce platform (`https://whynotshopping.shop`) featuring wallet checkout, automatic/manual delivery, Google Sheets stock sync, Live OTP virtual numbers, single-device session enforcement, and a modular Admin dashboard.

**Support:** WhatsApp `01948942202` • Telegram `@abdurrohimridwan`

## Features

**Customer**
- Guest browsing across 5 main categories (with logos): Facebook ID (4 sub-categories), Virtual Number (Live OTP), YouTube Premium (Ready Gmail / Own Gmail × 1M/3M/6M), VPN, and Gmail (New & Old)
- Google OAuth & email registration with optional Name and mandatory Website Password
- Server-side **Single-Device Session Enforcement** (new login automatically signs out previous devices via DB + Realtime)
- Automatic delivery vault credentials (`UID | Password | 2FA`, `Gmail | Password`, `Username | Password | Token`) with one-click copy
- Pay-per-Success Virtual Number OTP flow (temporary wallet hold, auto-cancel & 100% auto-refund if no OTP arrives)
- Dynamic payment methods (bKash/Nagad auto gateway ready + manual fallback) with normalized duplicate TrxID protection
- Order history with status filters, Received orders, Wallet ledger history, Support tickets, Notifications & Privacy Policy

**Admin**
- Overview Dashboard (Total Orders, Sales, Profit, Users + Sales Overview chart)
- Payment method Enable/Disable toggles & manual deposit approval queue
- Product management with images, auto/manual delivery mode, purchase cost & selling price
- Digital Stock Vault bulk import + **Google Sheets two-way sync** & post-delivery row removal queue
- Virtual Number per-country pricing & service charge control
- Order approval, completion, cancel & refund
- Customer search by Gmail, manual wallet balance adjustment, force logout & **Audit Logs**

## Setup

1. Install dependencies and copy `.env.example` to `.env`:
   ```bash
   npm install
   ```
   Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`.

2. Apply database migrations **in order** (`00001` through `00012`) in Supabase SQL Editor.

3. Deploy Supabase Edge Functions under `supabase/functions/` and set secrets:
   - `session-enforce`
   - `sheets-sync` (`GOOGLE_SERVICE_ACCOUNT_JSON`)
   - `virtual-numbers` & `virtual-numbers-cleanup` (`GRIZZLYSMS_API_KEY` and/or `SMSPINVERIFY_API_KEY`, `CRON_SECRET`)
   - `payment-create` & `payment-webhook`:
     - bKash Merchant: `BKASH_APP_KEY`, `BKASH_APP_SECRET`, `BKASH_USERNAME`, `BKASH_PASSWORD`, `BKASH_BASE_URL`
     - UddoktaPay: `UDDOKTAPAY_API_KEY`, `UDDOKTAPAY_BASE_URL`
     - Personal SMS Forwarder / Generic Webhook: `PAYMENT_WEBHOOK_SECRET`

4. Run locally or build:
   ```bash
   npm run dev
   npm run lint
   npm run build
   ```
