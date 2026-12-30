# GURJIYA RAHUSA DATA APP (GRA)

A complete, production-ready, mobile-friendly Nigerian VTU (Virtual Top-Up) web application and installable Android PWA built for selling affordable mobile data, discounted airtime, and digital services in Nigerian Naira (`₦`).

## Features

- **Branding**: Custom geometric **GRA** metallic-gold monogram logo, dark emerald green (`#064531`), crisp white, and gold palette.
- **Customer Dashboard**: Welcome banner, wallet balance with privacy toggle, quick Buy Data / Buy Airtime / History / Support tiles, special offers, and real-time notifications.
- **Data Purchase**: Select **MTN, Airtel, Glo, or 9mobile**, Nigerian phone number validation with **auto-network detection**, bundle filtering (SME, Corporate, Gifting, Awoof), confirmation modal, and printable digital receipt.
- **Airtime Purchase**: Network selection, quick amount chips (`₦100`–`₦5,000`), live discount preview, confirmation modal, and receipt.
- **User Accounts**: Secure registration (with optional referral code), login/logout via `HttpOnly` JWT cookies, forgot/reset password, profile editing, password change, and referral tracking.
- **Wallet & Real Payment Integration**:
  - **Bank Transfer** submission (enters `pending` status until verified and approved by admin — never fakes credits).
  - **Paystack** server-side checkout initialization, verification (`/api/wallet/paystack/verify/:ref`), and HMAC-SHA512 webhook (`/api/webhooks/paystack`).
  - Immutable **Wallet Ledger** recording every credit and debit atomically.
- **Admin Dashboard** (RBAC-protected):
  - Sales & profit KPIs, wallet liability, pending payments, server integration status.
  - Manage users (search, suspend/activate, atomic wallet credit/debit with audit reason).
  - Manage data bundle prices, cost prices, profit margins, and provider variation codes.
  - Manage airtime discounts, provider costs, and min/max limits per network.
  - Approve or reject pending bank transfers.
  - Manage special offers, bank account details, WhatsApp support number, referral bonus, and broadcast notifications.
- **Installable Android PWA**: Complete `manifest.webmanifest`, service worker (`sw.js`), maskable icons, and Chrome Android install prompt.

## Security Guarantees

- **Zero hardcoded credentials or API keys** in frontend code.
- **No fake payments or fake VTU deliveries**:
  - When `VTU_PROVIDER` keys are absent, purchases return HTTP `503` without debiting the customer's wallet.
  - When `PAYSTACK_SECRET_KEY` is absent, online checkout returns HTTP `503` and directs customers to Bank Transfer.
  - Bank transfers always remain `pending` until explicitly approved by an admin.
- Passwords hashed with `bcryptjs` (cost 12).
- `Helmet` CSP headers, rate limiting, `zod` input validation, atomic DB wallet debits/credits preventing double-spending.

## Quick Start (Local Development)

Requires **Node.js 22+** for built-in SQLite persistence (`node:sqlite`), or set Supabase environment variables to use PostgreSQL on Node 20+.

```bash
cp .env.example .env
npm install
# Create your admin account securely (never hardcode in code):
npm run create-admin -- --email admin@yourdomain.ng --password "StrongPassword123!" --name "Your Name" --phone 08030000000
npm start
```

Open `http://localhost:3000` in your browser.

## Connecting Supabase (Production PostgreSQL)

1. Create a Supabase project at [supabase.com](https://supabase.com).
2. Open the **SQL Editor** and run the full contents of [`supabase/schema.sql`](supabase/schema.sql).
3. Add these two **server-only** environment variables to `.env` (or your host's environment panel):
   ```env
   SUPABASE_URL=https://your-project-ref.supabase.co
   SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
   ```
4. Restart the server. It automatically detects Supabase, runs catalog seeding if empty, and uses PostgreSQL atomic RPC functions (`debit_wallet` / `credit_wallet`).

## Connecting a Nigerian VTU Provider

### Option A: VTpass (Recommended)
```env
VTU_PROVIDER=vtpass
VTPASS_BASE_URL=https://sandbox.vtpass.com/api   # switch to https://vtpass.com/api for live
VTPASS_API_KEY=your_vtpass_api_key
VTPASS_PUBLIC_KEY=your_vtpass_public_key
VTPASS_SECRET_KEY=your_vtpass_secret_key
```

### Option B: Clubkonnect / Nellobytes
```env
VTU_PROVIDER=clubkonnect
CLUBKONNECT_BASE_URL=https://www.nellobytesystems.com
CLUBKONNECT_USER_ID=your_user_id
CLUBKONNECT_API_KEY=your_api_key
```

### Option C: VTUAgent
```env
VTU_PROVIDER=vtuagent
VTUAGENT_BASE_URL=https://api.vtuagent.com
VTUAGENT_API_KEY=your_vtuagent_api_key
```
Generate the key in the VTUAgent dashboard (Settings → API Keys) after API
approval, and fund the VTUAgent wallet — purchases are debited from it.
For data, each plan's **Provider Code** must be the `plan_id` returned by
`GET https://api.vtuagent.com/v1/data/plans` for your account (only plans
with a non-null `plan_id` can be bought). Airtime needs no code; the
network is sent as `mtn` / `airtel` / `glo` / `etisalat` (9mobile).
`200` = delivered, `202` = pending, `424` = failed and VTUAgent wallet
refunded; the customer's wallet is refunded on any failure.

> Make sure each plan's **Provider Code** in the Admin Dashboard → *Data Prices* matches your chosen provider's exact variation/plan code.

## Connecting Paystack

```env
PAYSTACK_SECRET_KEY=sk_live_...   # or sk_test_... for testing
PAYSTACK_PUBLIC_KEY=pk_live_...
```

Set your Paystack Webhook URL in the Paystack dashboard to:
`https://your-domain.com/api/webhooks/paystack`

## Installing on Android via Chrome (PWA)

Deploy over **HTTPS** (e.g., Render, Railway, Fly.io, or Nginx + Let's Encrypt). When visitors open the site on Android Chrome, they will see the in-app **Install** banner, or they can tap Chrome's **⋮ menu → Install app / Add to Home screen**.

## Useful Scripts

- `npm start` — Start production Express server
- `npm run dev` — Start with file watching
- `npm run create-admin` — Create or promote an admin account via CLI / env vars
- `npm run icons` — Regenerate PNG icons from `public/icons/gra-logo.svg`
- `npm run test:smoke` — Run automated API and security smoke tests against a running server
