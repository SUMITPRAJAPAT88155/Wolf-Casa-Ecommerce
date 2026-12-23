# WOLF CASA E-COMMERCE — independent source code

This is the Phase 2 Wolf Casa storefront and admin system, adapted for self-hosting under your own control. It includes the existing design, 12 illustrative product concepts, catalogue images, the server-side commerce logic, database schema, and an independent Node.js server with email/password accounts. Your original ChatGPT-hosted site is not modified.

## 1. Windows + VS Code (easy steps)

1. Extract the ZIP file to a normal folder on your computer.
2. Install **Node.js 24 LTS** from https://nodejs.org/ (use the 24.x version).
3. Open VS Code → File → Open Folder → select the WOLF_CASA_ECOMMERCE folder.
4. Open Terminal → New Terminal. In PowerShell, run:

   ```powershell
   Copy-Item .env.example .env
   ```

5. Open the new **.env** file. Replace ADMIN_EMAIL with your own real email and ADMIN_PASSWORD with a strong unique password (at least 12 characters; never use the example placeholder). Keep these details private. Do not commit .env to Git or share it.
6. Start the website:

   ```powershell
   npm run dev
   ```

   No third-party npm packages are required. If you prefer, `npm install` is optional; it does not install external dependencies.
7. Open your browser:
   - Customer website: http://localhost:3000
   - Admin panel: http://localhost:3000/admin
   - Customer login: http://localhost:3000/login
   - Registration: http://localhost:3000/register

   Sign in to the admin panel using your own ADMIN_EMAIL and ADMIN_PASSWORD. The admin password is hashed in the local database on first startup. Admin credentials are never built into the website.

8. Stop the server using Ctrl+C. Restart with npm run dev after editing the frontend or backend.

### If you change the administrator's password

Changing ADMIN_PASSWORD in .env does not silently change an existing account. Stop the server, edit your password in .env, then run:

```powershell
npm run reset-admin
npm run dev
```

This resets the configured admin password and revokes their existing local sessions.

## 2. Folder structure

| Path | Purpose |
|---|---|
| web/index.html | Main storefront |
| web/style.css | Desktop/mobile design and admin UI styling |
| web/app.js | Catalogue, search, cart, variants, wishlist |
| web/commerce.js | Account, checkout, admin, stock, coupon, tracking, reporting UI |
| web/assets/ | Product and interior images |
| worker/index.mjs | Commerce logic, permission checks, order totals, stock, tax, payment verification |
| worker/seed.json | Initial sample product catalogue |
| drizzle/0000_commerce.sql | Database schema and warehouse stock rules |
| server.mjs | Independent Node.js HTTP server |
| server/auth.mjs | Password hashing and local session authentication |
| server/storage.mjs | SQLite and local product image storage |
| scripts/ | Build and admin password reset |
| tests/ | Local commerce and standalone HTTP tests |
| .env.example | Editable environment variable template (no real secrets) |
| data/ | Created automatically on first startup; your actual SQLite database and uploads |
| dist/ | Generated when you run npm run build or npm run dev |

## 3. Your admin control

Use Products to update or upload the actual catalogue, images and prices. Use the CSV template for bulk import. Define product HSN and confirmed GST rates, stock, delivery PIN zones and fees. The initial catalogue is sample data; it is deliberately not a verified selling catalogue.

Use Inventory, Orders, Customers, Coupons, Delivery, Reports and Settings in the admin panel. Warehouse stock is reserved on confirmation of an eligible commercial order, and restored on cancellation before processing. Sample orders are isolated. The admin panel also generates GST billing drafts and Excel-compatible CSV reports.

The Node server includes no default production admin credentials. It removes browser-provided identity headers and constructs trusted identity from validated local session cookies; admin APIs remain owner-restricted. Local accounts are independent of ChatGPT. Customer signup uses email/password, not email verification; a publicly exposed production store still needs email verification, password recovery, security review and appropriate abuse protection.

## 4. Database and backups

Data lives under DATA_DIR (default: ./data). The database is wolf-casa.sqlite, and upload files are in data/uploads/. The database schema is applied automatically and migrations are tracked. The supplied ZIP contains source and sample seed data, not hosting credentials, user records, previous hosted orders, or a live database export.

**To make a consistent backup:** Stop the store server, make a copy of the entire data folder (including uploads and any SQLite sidecar files), and also keep your .env safely in a separate encrypted backup. Keep multiple backups. Do not put data/ or .env in a public repository. If you move the store to another machine, stop the old server, move your persistent data safely and set the correct DATA_DIR. Test restore before launch.

## 5. Deploy on your own server

This project is a self-hosted Node.js application, not a purely static HTML site. Use a VPS or a Node.js-compatible hosting service that supports Node.js 24 and a **persistent disk**. A static-only host will not run the backend. Avoid temporary/ephemeral file storage, because SQLite and uploaded images must survive restarts.

1. Upload the extracted source files to the server, install Node.js 24 and prepare a private persistent data folder.
2. Create your server .env from .env.example.
3. Set HOST=127.0.0.1, PORT=3000, PUBLIC_ORIGIN=https://your-domain.example, your ADMIN_EMAIL and a unique ADMIN_PASSWORD. Point DATA_DIR to the persistent data directory.
4. Build and start, with the public origin replaced by your actual HTTPS domain:

   ```bash
   npm run build
   npm start
   ```

5. Configure an HTTPS reverse proxy using your own domain and TLS certificate to forward to http://127.0.0.1:3000. Set PUBLIC_ORIGIN to the exact browser origin, for example https://shop.your-domain.example. Configure a service manager (e.g. systemd) so the Node process restarts after reboot, and enable monitored backups, log rotation and firewall rules. Do not expose port 3000 directly to the public internet. On shared or multi-instance hosting, plan a managed database and shared media storage rather than using one local SQLite file.
6. Review security, privacy, email verification/password recovery, GST, invoices, customer terms, delivery regions and payment integration with your technical team before enabling public sales. Ensure database/media permissions are restricted. The application currently uses an in-memory rate limiter for authentication; for high-traffic production add a shared abuse-control layer.

### Payment configuration

Leave these in .env empty during development, with live payments disabled:
- RAZORPAY_KEY_ID
- RAZORPAY_KEY_SECRET
- RAZORPAY_ALLOW_LIVE=false

Once you have your own Razorpay merchant account, use test credentials first, verify the full test checkout and payment-status reconciliation, then configure approved live credentials securely and explicitly enable payment and verified commercial sales. UPI, cards and EMI depend on your merchant account and provider eligibility. No live merchant credentials or transactions are included in this package. The existing order payment flow verifies payment signatures and captured amount/order server-side. You must separately test merchant integration and refund/dispute handling before launch.

### GST and notifications

The current billing feature produces printable GST invoice **drafts**, not statutory tax invoices. Confirm GSTIN, HSN, rates and appropriate invoice requirements with your accounts team. Manual WhatsApp message links and delivery tracking updates are available; automated WhatsApp Business messages and courier API integrations need your own provider account and additional configuration/work.

## 6. Tests

Run:

```powershell
npm test
```

This builds the code, tests commerce rules (pricing, discounts, tax estimates, warehouse reservation/restoration, authorization and order statuses), then checks the standalone HTTP server (login, registration, session isolation, spoofed headers, product photo upload, order persistence after restart and logout). Tests use temporary local data, not your actual store.

### Reference documentation
- Node.js 24 documentation: https://nodejs.org/download/release/latest-v24.x/docs/api/
- Razorpay standard payment integration: https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/integration-steps/
#   W o l f - C a s a - E c o m m e r c e  
 