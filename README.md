# VyaparCloud — Cloud GST Billing & Invoicing (Windows PWA + Web App)

A full-stack, Vyapar-style **Cloud GST Billing, Inventory & Accounting** web application and **Windows installable PWA** built with React, TypeScript, Tailwind CSS, Express, and a dual PostgreSQL / built-in `node:sqlite` backend.

## Features Matching Vyapar Windows Desktop

- **Vyapar Windows Shell & Navigation**
  - Dark charcoal/navy sidebar (`#1e2636`) with company switcher, **Open Anything** search, collapsible **Sale**, **Purchase & Expense**, and **Cash & Bank** groups with inline `+` quick-create buttons
  - Top toolbar with **`+ Add Sale`** (`Alt+S`), **`+ Add Purchase`** (`Alt+P`), **`+ Add More`** dropdown, **POS Mode**, and built-in **Quick Calculator**
  - **Multi-Tab Open Bills Strip** so multiple invoices, estimates, or purchases stay open simultaneously
  - **Home Dashboard** with Vyapar **Timeframe Filter** (`All Time`, `This Month`, `Last Month`, `This Financial Year (Apr–Mar)`) and live KPIs
- **Complete Sales & Purchase Document Suite**
  - **Sale Invoices** (`TAX_INVOICE`) with Vyapar-style **Credit / Cash** switch, barcode/SKU quick-scan bar, **Batch/Expiry/MRP** & line **Description** fields, and **Party Current Balance** badge
  - **Estimates / Quotations**, **Sale Orders**, and **Delivery Challans** — each with 1-click **Convert to Sale Invoice**
  - **Sale Return / Credit Notes**, **Purchase Bills** (with Input GST/ITC tracking), **Upload Purchase Bill** (attach/preview supplier photos, PDFs, or e-Invoice JSON with metadata auto-fill), and **Purchase Return / Debit Notes**
  - **POS Counter Mode** (`POSView`) with barcode/SKU enter-to-add, quick item grid, cash tendered & change calculator, and 1-click Thermal print
- **Split-Pane Master-Detail Views**
  - **Parties**: Left list with green **"You'll Get"** / red **"You'll Pay"** balances; right detail pane with WhatsApp payment reminders, Payment In/Out buttons, and full party transaction ledger
  - **Items & Inventory**: Left item list with low-stock indicators; right detail pane with **Adjust Stock** (`ADD`/`REDUCE`), Batch/Expiry/MRP metadata, stock valuation, wholesale/purchase/sale rates, and item movement history
- **Cash, Bank, Cheques, Loans, Income & Expenses**
  - **Payment-In Receipts** and **Payment-Out Vouchers** (linked to unpaid invoices/purchases or on account)
  - **Business Expenses** (with category & optional GST ITC) and **Other Income** tracking
  - **Cash & Bank Accounts** with automatic Cash-in-Hand, **Adjust Cash** (`ADD`/`REDUCE`), and Bank balance tracking
  - **Cheques** tracking (Received/Issued with Pending → Deposited → Cleared / Bounced status actions)
  - **Loan Accounts** with principal, interest rate, outstanding balance, and 1-click **Record EMI / Repayment**
- **Utilities Hub**
  - **Bulk Update Items** (edit HSN, Sale/Purchase/Wholesale/MRP, GST%, Tax-Inclusive flag, and Stock in one grid)
  - **CSV Import** for Items and Parties
  - **Barcode Generator** for printable item/SKU label sheets
  - **Backup & Restore** (full JSON workspace export and restore/merge)
- **Reports Hub**
  - **GSTR-1** (B2B, B2CL, B2CS, CDNR, HSN Summary + JSON export), **GSTR-3B Summary** (Outward Tax vs Input ITC vs Net Payable)
  - **Profit & Loss**, **Bill-Wise Profit**, **Item-Wise Sale**, **All Parties Summary**, **Day Book**, **Cash Flow**, **Balance Sheet**, **Sale & Purchase Registers**, and **Stock Summary**
- **Print Themes, Branding & UPI QR**
  - **Classic GST**, **Tally Theme**, **Modern Theme**, **French Elite**, **A5 Half-Page**, **Thermal 3" (80mm)**, and **Thermal 2" (58mm)**
  - Configurable settings for **Enable Batch & Expiry**, **Enable MRP Column**, and **Show Party Balance on Print**
  - Company **Logo** & **Digital Signature** upload, **Original / Duplicate / Triplicate** copy selector, offline dynamic **UPI Payment QR**, and WhatsApp summary copy

## Quick Start (Local Windows / Dev)

```bash
npm install
npm run dev
```

- Frontend dev server: `http://localhost:5173`
- Backend API server: `http://localhost:4000`
- Click **"Launch Instant Demo Workspace"** on the login screen to load prebuilt GST invoices, estimates, purchase bills, parties, items, bank account, and expenses.

## Production Build & Windows PWA Install

```bash
npm run build
npm start
```

Open `http://localhost:4000` in Microsoft Edge or Google Chrome on Windows and click **Install Windows App** (or the address bar install button) to run it as a standalone Windows app.

## Cloud Deployment (Docker + PostgreSQL)

Copy `.env.example` to `.env`, set `JWT_SECRET` and `DATABASE_URL=postgres://...`, or run:

```bash
docker compose up --build -d
```

## Verification Commands

```bash
npm run typecheck
npm test
npm run build
```
