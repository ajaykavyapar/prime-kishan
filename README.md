# Ajay Ka Vyapar — VyaparCloud GST Billing, Inventory & Accounting Suite

> **Smart, Cloud-Synced Indian GST Billing, Purchase Bill OCR, Inventory & Business Accounting** for **Windows Desktop**, **Android Mobile**, and **Web**.  
> **Owner / Business Profile:** **Ajay Gupta** • **Premnagar Colony, Dharamjaigarh, Chhattisgarh**

---

## Downloads (Windows PC & Android Mobile)

Get the latest prebuilt apps directly from the **[GitHub Releases](https://github.com/freetopup07-bot/ajay-ka-vyapar/releases)** page:

| Platform | File | Notes |
| --- | --- | --- |
| **Android Mobile** | `VyaparCloud-1.0.0.apk` | Install on Android 8.0+ (`com.vyaparcloud.app`), connect via Cloud or LAN Server URL |
| **Windows PC (Installer)** | `VyaparCloud-Setup-1.0.0.exe` | Full Windows Desktop app with Start Menu & Desktop shortcut |
| **Windows PC (Portable)** | `VyaparCloud-Portable-1.0.0.exe` | Run directly from any folder or USB drive without installation |

---

## Key Features

### 1. Complete Indian GST Billing & Document Suite
- **All Document Types:** Tax Invoices, Estimates / Quotations, Sale Orders, Delivery Challans, Credit Notes (Sale Return), Debit Notes (Purchase Return), and Purchase Bills.
- **1-Click Conversion:** Convert Estimates, Sale Orders, and Delivery Challans directly into GST Tax Invoices.
- **GST Compliance:** Automatic CGST + SGST (Intra-State) vs IGST (Inter-State) calculation across 38 Indian States & UTs, Mod-36 GSTIN checksum validation, Cess, auto round-off, and Regular / Composition scheme handling.
- **Multi-Tab Workspace:** Keep multiple Sale & Purchase bills open simultaneously with keyboard shortcuts (`Alt+S` New Sale, `Alt+P` New Purchase).

### 2. Smart Purchase Bill Scanner (PDF / Busy / e-Invoice JSON / OCR)
- Upload supplier bill images, Busy/Tally PDFs, or GST e-Invoice JSON files to auto-extract supplier details, bill number, date, freight/additional charges, HSN, quantity, purchase rate, and GST%.
- **Editable Sale Price & Margin % Before Saving:** Review and adjust each item's `Sale Price ₹` or apply a bulk `Sale Margin %` (`Apply All`) right inside the scan preview before stock enters inventory.
- **Auto Inventory & Supplier Sync:** Automatically creates new suppliers/items when needed and updates item stock quantities and purchase/sale rates transactionally.

### 3. POS Counter, Thermal & A4 Printing + UPI QR
- **POS Billing Mode:** Barcode/SKU quick-scan bar, fast item cards, cash tendered & change calculator, and 1-click receipt print.
- **Print Templates:** Classic GST, Tally Theme, Modern Theme, French Elite, A5 Half-Page, Thermal 3" (80mm), and Thermal 2" (58mm).
- **Dynamic UPI Payment QR:** Built-in UPI QR generation on invoices along with company Logo, Digital Signature, and Original/Duplicate/Triplicate copy selectors.

### 4. Inventory, Parties, Banking & Financial Reports
- **Parties Ledger:** Receivable ("You'll Get") & Payable ("You'll Pay") tracking, opening balances, WhatsApp reminders, and transaction history.
- **Items & Stock Control:** Stock Add/Reduce adjustments, low-stock alerts, MRP/Batch/Expiry tracking, Bulk Item Update grid, CSV Import/Export, and printable Barcode label sheets.
- **Cash & Bank Operations:** Cash-in-Hand adjustments, multiple Bank Accounts, Payment-In / Payment-Out vouchers linked to bills, PDC Cheques register, Business Expenses, Other Income, and Loan / EMI tracking.
- **Tax & Business Reports:** GSTR-1 (B2B, B2CL, B2CS, CDNR, HSN Summary + JSON export), GSTR-3B (Outward Tax vs Input ITC vs Net Payable), Profit & Loss, Bill-Wise Profit, Item-Wise Sale, Day Book, Cash Flow, Balance Sheet, and Stock Valuation.

---

## Mobile App Connection Guide
1. Install `VyaparCloud-1.0.0.apk` on your Android phone.
2. On the login screen, expand **Cloud / LAN Server URL**:
   - **Cloud Server:** Enter your deployed `https://...` backend URL.
   - **Same Wi-Fi PC Server:** Start the backend on your Windows PC (`npm start`) and enter `http://<YOUR-PC-IP>:4000`.
3. Tap **Save & Test Connection** (`Connected (postgres)` / `Connected (sqlite)`), then sign in or launch your workspace.

---

## Tech Stack
- **Frontend:** React, TypeScript, Tailwind CSS, Vite, Lucide Icons
- **Backend API:** Node.js, Express, Zod, JWT Auth (`server/`)
- **Database:** PostgreSQL (Supabase-ready via `DATABASE_URL`) or built-in `node:sqlite` (`server/src/db.ts`)
- **Desktop & Mobile:** Electron (`electron/`) + Capacitor Android (`android/`)
- **OCR / PDF:** `pdf-parse`, `pdfjs-dist`, `tesseract.js`

---

## Developer Quick Start & Build Commands

```bash
# 1. Configure environment (.env is excluded from git for security)
cp .env.example .env

# 2. Install dependencies & run development mode
npm install
npm run dev
```

### Verification & Production Builds
```bash
# Typecheck shared, server, and client
npm run typecheck

# Run unit & API integration tests
npm test

# Build frontend & backend for production
npm run build
npm start

# Package Windows Desktop installers (.exe)
npm run dist

# Sync & build Android APK
npx cap sync android
cd android && ./gradlew assembleDebug
```

---

**Maintained for:** **Ajay Gupta** — *Premnagar Colony, Dharamjaigarh, Chhattisgarh*
