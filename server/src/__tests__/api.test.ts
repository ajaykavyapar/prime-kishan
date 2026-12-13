import http from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { computeGstinCheckDigit } from '../../../shared/src/index.js';
import { createApp } from '../app.js';
import { createDbClient, DbClient } from '../db.js';
import { runMigrations } from '../schema.js';

describe('VyaparCloud API integration', () => {
  let db: DbClient;
  let server: http.Server;
  let baseUrl = '';

  beforeAll(async () => {
    db = await createDbClient(':memory:');
    await runMigrations(db);
    const app = createApp(db);
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await db.close();
  });

  async function api<T>(
    path: string,
    options?: { method?: string; token?: string; body?: unknown },
  ): Promise<{ status: number; data: T }> {
    const res = await fetch(`${baseUrl}${path}`, {
      method: options?.method || 'GET',
      headers: {
        'Content-Type': 'application/json',
        ...(options?.token ? { Authorization: `Bearer ${options.token}` } : {}),
      },
      body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
    const text = await res.text();
    let data: unknown = text;
    try {
      data = JSON.parse(text);
    } catch {
      // plain text / CSV
    }
    return { status: res.status, data: data as T };
  }

  it('rejects unauthenticated access to protected routes', async () => {
    const res = await api('/api/businesses');
    expect(res.status).toBe(401);
  });

  it('seeds demo workspace and loads full Vyapar dashboard metrics', async () => {
    const demo = await api<{
      token: string;
      user: { email: string };
      businesses: Array<{ id: string; name: string }>;
    }>('/api/auth/demo', { method: 'POST' });

    expect(demo.status).toBe(200);
    expect(demo.data.token).toBeTruthy();
    expect(demo.data.businesses).toHaveLength(1);

    const bizId = demo.data.businesses[0].id;
    const dash = await api<{
      summary: {
        totalTaxInvoices: number;
        totalEstimates: number;
        totalPurchases: number;
        netSalesAmount: number;
        totalStockValue: number;
        totalBankBalance: number;
      };
    }>(`/api/businesses/${bizId}/documents/dashboard`, { token: demo.data.token });

    expect(dash.status).toBe(200);
    expect(dash.data.summary.totalTaxInvoices).toBe(2);
    expect(dash.data.summary.totalEstimates).toBe(1);
    expect(dash.data.summary.totalPurchases).toBe(1);
    expect(dash.data.summary.netSalesAmount).toBeGreaterThan(0);
    expect(dash.data.summary.totalStockValue).toBeGreaterThan(0);
    expect(dash.data.summary.totalBankBalance).toBeGreaterThan(0);
  });

  it('runs complete Vyapar workflow: sale, purchase, stock adj, voucher, expense, reports', async () => {
    const reg = await api<{
      token: string;
      businesses: Array<{ id: string; stateCode: string }>;
    }>('/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Anita Verma',
        email: 'anita@vermatraders.in',
        password: 'StrongPassword123',
        businessName: 'Verma GST Enterprises',
        stateCode: '27',
      },
    });
    expect(reg.status).toBe(201);
    const token = reg.data.token;
    const bizId = reg.data.businesses[0].id;

    const validKaGstin = `29AAACV1234F1Z${computeGstinCheckDigit('29AAACV1234F1Z')}`;

    const partyRes = await api<{ party: { id: string; stateCode: string } }>(
      `/api/businesses/${bizId}/parties`,
      {
        method: 'POST',
        token,
        body: {
          name: 'Bengaluru Retail Co',
          partyType: 'BOTH',
          phone: '+91 9845011223',
          gstin: validKaGstin,
          stateCode: '29',
          billingAddress: 'MG Road, Bengaluru',
        },
      },
    );
    expect(partyRes.status).toBe(201);
    const partyId = partyRes.data.party.id;

    const itemRes = await api<{ item: { id: string; stockQty: number } }>(
      `/api/businesses/${bizId}/items`,
      {
        method: 'POST',
        token,
        body: {
          name: 'Smart Billing Terminal',
          itemType: 'PRODUCT',
          hsnSac: '8471',
          unit: 'PCS',
          salePrice: 10000,
          purchasePrice: 7000,
          taxIncluded: false,
          gstRate: 18,
          stockQty: 20,
        },
      },
    );
    expect(itemRes.status).toBe(201);
    const itemId = itemRes.data.item.id;

    // 1) Stock Adjustment (+5 -> 25)
    const adjRes = await api<{ item: { stockQty: number } }>(
      `/api/businesses/${bizId}/items/${itemId}/adjustments`,
      {
        method: 'POST',
        token,
        body: {
          adjustmentType: 'ADD',
          quantity: 5,
          unitPrice: 7000,
          adjustmentDate: '2026-12-09',
          reason: 'Opening physical count',
        },
      },
    );
    expect(adjRes.status).toBe(201);
    expect(adjRes.data.item.stockQty).toBe(25);

    // 2) Purchase Bill (+5 -> 30)
    const purRes = await api<{
      document: { documentNumber: string; grandTotal: number; totalIgst: number };
    }>(`/api/businesses/${bizId}/documents`, {
      method: 'POST',
      token,
      body: {
        documentType: 'PURCHASE_BILL',
        saleMode: 'CREDIT',
        issueDate: '2026-12-09',
        partyId,
        partyName: 'Bengaluru Retail Co',
        partyGstin: validKaGstin,
        placeOfSupplyCode: '29',
        lines: [
          {
            itemId,
            name: 'Smart Billing Terminal',
            hsnSac: '8471',
            quantity: 5,
            unit: 'PCS',
            unitPrice: 7000,
            taxIncluded: false,
            discountPercent: 0,
            discountAmount: 0,
            gstRate: 18,
            cessRate: 0,
          },
        ],
      },
    });
    expect(purRes.status).toBe(201);
    expect(purRes.data.document.documentNumber).toBe('PUR-0001');

    // 3) Sale Order -> Convert to Tax Invoice (30 - 2 = 28)
    const soRes = await api<{ document: { id: string; documentNumber: string } }>(
      `/api/businesses/${bizId}/documents`,
      {
        method: 'POST',
        token,
        body: {
          documentType: 'SALE_ORDER',
          issueDate: '2026-12-10',
          validUntil: '2026-12-25',
          partyId,
          partyName: 'Bengaluru Retail Co',
          partyGstin: validKaGstin,
          placeOfSupplyCode: '29',
          lines: [
            {
              itemId,
              name: 'Smart Billing Terminal',
              hsnSac: '8471',
              quantity: 2,
              unit: 'PCS',
              unitPrice: 10000,
              taxIncluded: false,
              discountPercent: 0,
              discountAmount: 0,
              gstRate: 18,
              cessRate: 0,
            },
          ],
        },
      },
    );
    expect(soRes.status).toBe(201);
    expect(soRes.data.document.documentNumber).toBe('SO-0001');

    const convRes = await api<{
      document: { id: string; documentType: string; documentNumber: string; grandTotal: number };
    }>(`/api/businesses/${bizId}/documents/${soRes.data.document.id}/convert-to-invoice`, {
      method: 'POST',
      token,
    });
    expect(convRes.status).toBe(201);
    expect(convRes.data.document.documentNumber).toBe('INV-0001');

    const itemCheck = await api<{ items: Array<{ stockQty: number }> }>(
      `/api/businesses/${bizId}/items`,
      { token },
    );
    expect(itemCheck.data.items[0].stockQty).toBe(28);

    // 4) Payment-In Voucher linked to Invoice
    const vRes = await api<{ voucher: { receiptNumber: string } }>(
      `/api/businesses/${bizId}/vouchers`,
      {
        method: 'POST',
        token,
        body: {
          voucherType: 'PAYMENT_IN',
          partyId,
          partyName: 'Bengaluru Retail Co',
          paymentDate: '2026-12-11',
          paymentMode: 'UPI',
          amount: 23600,
          referenceNo: 'UPI-999',
          linkedDocumentId: convRes.data.document.id,
        },
      },
    );
    expect(vRes.status).toBe(201);
    expect(vRes.data.voucher.receiptNumber).toBe('PIN-0001');

    // 5) Expense + Bank Account
    const expRes = await api<{ expense: { totalAmount: number } }>(
      `/api/businesses/${bizId}/expenses`,
      {
        method: 'POST',
        token,
        body: {
          category: 'Transport',
          expenseDate: '2026-12-11',
          partyName: 'BlueDart',
          paymentMode: 'CASH',
          amount: 1000,
          gstRate: 18,
        },
      },
    );
    expect(expRes.status).toBe(201);
    expect(expRes.data.expense.totalAmount).toBe(1180);

    const bankRes = await api<{ bankAccount: { accountName: string } }>(
      `/api/businesses/${bizId}/bank-accounts`,
      {
        method: 'POST',
        token,
        body: {
          accountName: 'ICICI Current',
          bankName: 'ICICI',
          openingBalance: 50000,
        },
      },
    );
    expect(bankRes.status).toBe(201);

    // 6) Verify Reports & Party Ledger & Item Transactions
    const repRes = await api<{
      gstr1: { b2b: unknown[] };
      gstr3b: { outwardIgst: number; itcIgst: number };
      pnl: { totalSalesNet: number; totalPurchasesNet: number; totalExpensesNet: number };
      dayBook: unknown[];
    }>(`/api/businesses/${bizId}/reports`, { token });
    expect(repRes.status).toBe(200);
    expect(repRes.data.gstr1.b2b).toHaveLength(1);
    expect(repRes.data.gstr3b.outwardIgst).toBe(3600);
    expect(repRes.data.gstr3b.itcIgst).toBe(6300);
    expect(repRes.data.pnl.totalSalesNet).toBe(20000);
    expect(repRes.data.pnl.totalPurchasesNet).toBe(35000);
    expect(repRes.data.pnl.totalExpensesNet).toBe(1000);
    expect(repRes.data.dayBook.length).toBeGreaterThanOrEqual(4);

    const itemTxRes = await api<{ transactions: unknown[] }>(
      `/api/businesses/${bizId}/items/${itemId}/transactions`,
      { token },
    );
    expect(itemTxRes.status).toBe(200);
    expect(itemTxRes.data.transactions.length).toBeGreaterThanOrEqual(3);
  });

  it('supports cash adjustments, cheques, loans, other income, bulk utilities, backup restore, and extended reports', async () => {
    const demo = await api<{
      token: string;
      businesses: Array<{ id: string }>;
    }>('/api/auth/demo', { method: 'POST', body: {} });
    expect(demo.status).toBe(200);
    const token = demo.data.token;
    const bizId = demo.data.businesses[0].id;

    // 1) Cash-in-hand + Adjust Cash
    const cashBefore = await api<{ cashInHand: number }>(`/api/businesses/${bizId}/bank-accounts`, {
      token,
    });
    expect(cashBefore.status).toBe(200);

    const adjRes = await api<{ cashAdjustment: { id: string; amount: number } }>(
      `/api/businesses/${bizId}/cash-adjustments`,
      {
        method: 'POST',
        token,
        body: {
          adjustmentType: 'ADD',
          amount: 5000,
          adjustmentDate: '2026-12-12',
          description: 'Opening petty cash top-up',
        },
      },
    );
    expect(adjRes.status).toBe(201);
    expect(adjRes.data.cashAdjustment.amount).toBe(5000);

    const cashAfter = await api<{ cashInHand: number; cashAdjustments: unknown[] }>(
      `/api/businesses/${bizId}/bank-accounts`,
      { token },
    );
    expect(cashAfter.status).toBe(200);
    expect(cashAfter.data.cashInHand).toBeCloseTo(cashBefore.data.cashInHand + 5000, 2);
    expect(cashAfter.data.cashAdjustments.length).toBeGreaterThanOrEqual(1);

    // 2) Cheques create & status transition
    const chqRes = await api<{ cheque: { id: string; status: string } }>(
      `/api/businesses/${bizId}/cheques`,
      {
        method: 'POST',
        token,
        body: {
          direction: 'RECEIVED',
          chequeNumber: 'CHQ-778899',
          chequeDate: '2026-12-12',
          partyName: 'Reliance Retail Ltd',
          bankName: 'HDFC Bank',
          amount: 15000,
          status: 'PENDING',
          notes: 'PDC cleared check',
        },
      },
    );
    expect(chqRes.status).toBe(201);
    expect(chqRes.data.cheque.status).toBe('PENDING');

    const chqPatch = await api<{ cheque: { status: string } }>(
      `/api/businesses/${bizId}/cheques/${chqRes.data.cheque.id}`,
      {
        method: 'PATCH',
        token,
        body: { status: 'CLEARED' },
      },
    );
    expect(chqPatch.status).toBe(200);
    expect(chqPatch.data.cheque.status).toBe('CLEARED');

    // 3) Loan accounts & EMI repayment
    const loanRes = await api<{ loan: { id: string; principalAmount: number; paidAmount: number } }>(
      `/api/businesses/${bizId}/loans`,
      {
        method: 'POST',
        token,
        body: {
          accountName: 'Working Capital CC',
          lenderName: 'SBI SME Branch',
          principalAmount: 200000,
          interestRate: 9.5,
          paidAmount: 20000,
          startDate: '2026-10-01',
          notes: 'OD facility',
        },
      },
    );
    expect(loanRes.status).toBe(201);
    expect(loanRes.data.loan.paidAmount).toBe(20000);

    const repayRes = await api<{ loan: { paidAmount: number } }>(
      `/api/businesses/${bizId}/loans/${loanRes.data.loan.id}/repay`,
      {
        method: 'POST',
        token,
        body: { amount: 10000 },
      },
    );
    expect(repayRes.status).toBe(200);
    expect(repayRes.data.loan.paidAmount).toBe(30000);

    // 4) Other Income
    const incRes = await api<{ otherIncome: { incomeNumber: string; amount: number } }>(
      `/api/businesses/${bizId}/other-incomes`,
      {
        method: 'POST',
        token,
        body: {
          category: 'Scrap Sale',
          incomeDate: '2026-12-12',
          partyName: 'Local Recycler',
          paymentMode: 'UPI',
          amount: 2500,
          notes: 'Packaging cartons',
        },
      },
    );
    expect(incRes.status).toBe(201);
    expect(incRes.data.otherIncome.amount).toBe(2500);

    // 5) Items Import, Bulk Update, Parties Import, Restore Backup
    const itemImp = await api<{ importedCount: number }>(
      `/api/businesses/${bizId}/items/import`,
      {
        method: 'POST',
        token,
        body: {
          items: [
            {
              name: 'USB-C Hub 8-in-1',
              itemType: 'PRODUCT',
              sku: 'SKU-HUB8',
              hsnSac: '84718000',
              unit: 'PCS',
              salePrice: 1800,
              purchasePrice: 1200,
              mrp: 2200,
              batchNo: 'B2612',
              expiryDate: '2028-12-31',
              gstRate: 18,
              stockQty: 12,
            },
          ],
        },
      },
    );
    expect(itemImp.status).toBe(201);
    expect(itemImp.data.importedCount).toBe(1);

    const itemsList = await api<{ items: Array<{ id: string; name: string }> }>(
      `/api/businesses/${bizId}/items?q=USB-C`,
      { token },
    );
    expect(itemsList.data.items).toHaveLength(1);
    const importedItemId = itemsList.data.items[0].id;

    const bulkUpd = await api<{ updatedCount: number }>(
      `/api/businesses/${bizId}/items/bulk-update`,
      {
        method: 'PUT',
        token,
        body: {
          items: [
            {
              id: importedItemId,
              hsnSac: '84718000',
              salePrice: 1950,
              purchasePrice: 1250,
              wholesalePrice: 1700,
              mrp: 2299,
              gstRate: 18,
              taxIncluded: false,
              stockQty: 15,
            },
          ],
        },
      },
    );
    expect(bulkUpd.status).toBe(200);
    expect(bulkUpd.data.updatedCount).toBe(1);

    const partyImp = await api<{ importedCount: number }>(
      `/api/businesses/${bizId}/parties/import`,
      {
        method: 'POST',
        token,
        body: {
          parties: [
            {
              name: 'Delhi Electronics Hub',
              partyType: 'CUSTOMER',
              phone: '9811001122',
              stateCode: '07',
            },
          ],
        },
      },
    );
    expect(partyImp.status).toBe(201);
    expect(partyImp.data.importedCount).toBe(1);

    const restoreRes = await api<{ importedParties: number; importedItems: number }>(
      `/api/businesses/${bizId}/restore-backup`,
      {
        method: 'POST',
        token,
        body: {
          parties: [{ name: 'Restored Jaipur Mart', partyType: 'CUSTOMER', stateCode: '08' }],
          items: [{ name: 'Restored HDMI Cable', salePrice: 450, gstRate: 18 }],
        },
      },
    );
    expect(restoreRes.status).toBe(200);
    expect(restoreRes.data.importedParties).toBe(1);
    expect(restoreRes.data.importedItems).toBe(1);

    // 6) Extended Reports & Home Date Filter
    const rep = await api<{
      pnl: { totalOtherIncomeNet: number };
      billWiseProfit: unknown[];
      itemWiseSale: unknown[];
      partySummary: unknown[];
      balanceSheet: { assets: { totalAssets: number }; liabilities: { totalLiabilities: number } };
      cashFlow: { totalInflow: number; totalOutflow: number; netCashFlow: number };
    }>(`/api/businesses/${bizId}/reports`, { token });
    expect(rep.status).toBe(200);
    expect(rep.data.pnl.totalOtherIncomeNet).toBeGreaterThanOrEqual(2500);
    expect(rep.data.billWiseProfit.length).toBeGreaterThanOrEqual(1);
    expect(rep.data.itemWiseSale.length).toBeGreaterThanOrEqual(1);
    expect(rep.data.partySummary.length).toBeGreaterThanOrEqual(1);
    expect(rep.data.balanceSheet.assets.totalAssets).toBeGreaterThan(0);
    expect(rep.data.cashFlow.totalInflow).toBeGreaterThan(0);

    const filteredDash = await api<{ summary: { totalTaxInvoices: number } }>(
      `/api/businesses/${bizId}/documents/dashboard?from=2025-01-01&to=2025-01-02`,
      { token },
    );
    expect(filteredDash.status).toBe(200);
    expect(filteredDash.data.summary.totalTaxInvoices).toBe(0);

    // 7) Upload Purchase Bill: OCR / Bill Extraction + Auto Supplier + Auto Inventory Stock Sync
    const validSupGstin = `29AABCS4321D1Z${computeGstinCheckDigit('29AABCS4321D1Z')}`;
    const sampleTextBill = [
      'APEX INDUSTRIAL SUPPLIES PVT LTD',
      `GSTIN: ${validSupGstin}  Invoice No: APX-2026-44`,
      'Date: 12/12/2026',
      '1. Copper Winding Wire 85441110 Qty 8 Rate 750.00 GST 18% 7080.00',
      'Grand Total: Rs. 7080.00',
    ].join('\n');
    const billDataUrl = `data:text/plain;base64,${Buffer.from(sampleTextBill, 'utf8').toString('base64')}`;

    const extractRes = await api<{
      extracted: {
        partyName: string;
        partyGstin: string;
        documentNumber: string;
        issueDate: string;
        lines: Array<{ name: string; hsnSac: string; quantity: number; unitPrice: number; gstRate: number }>;
      };
    }>(`/api/businesses/${bizId}/documents/extract-bill`, {
      method: 'POST',
      token,
      body: { fileName: 'apex-bill.txt', dataUrl: billDataUrl },
    });
    expect(extractRes.status).toBe(200);
    expect(extractRes.data.extracted.partyName).toContain('APEX INDUSTRIAL SUPPLIES');
    expect(extractRes.data.extracted.partyGstin).toBe(validSupGstin);
    expect(extractRes.data.extracted.documentNumber).toBe('APX-2026-44');
    expect(extractRes.data.extracted.issueDate).toBe('2026-12-12');
    expect(extractRes.data.extracted.lines).toHaveLength(1);
    expect(extractRes.data.extracted.lines[0].name).toBe('Copper Winding Wire');
    expect(extractRes.data.extracted.lines[0].quantity).toBe(8);
    expect(extractRes.data.extracted.lines[0].unitPrice).toBe(750);

    const upBillRes = await api<{
      document: {
        id: string;
        partyId: string | null;
        attachmentName: string;
        attachmentDataUrl: string;
        grandTotal: number;
      };
      autoCreatedParty: boolean;
      autoAddedItemsCount: number;
    }>(`/api/businesses/${bizId}/documents`, {
      method: 'POST',
      token,
      body: {
        documentType: 'PURCHASE_BILL',
        saleMode: 'CREDIT',
        documentNumber: 'APX-2026-44',
        issueDate: '2026-12-12',
        partyName: 'Apex Industrial Supplies Pvt Ltd',
        partyGstin: validSupGstin,
        placeOfSupplyCode: '29',
        paymentMode: 'BANK_TRANSFER',
        attachmentName: 'apex-bill.png',
        attachmentDataUrl: billDataUrl,
        autoCreateParty: true,
        autoAddItemsToInventory: true,
        lines: [
          {
            name: 'Copper Winding Wire',
            hsnSac: '85441110',
            quantity: 8,
            unit: 'KG',
            unitPrice: 750,
            taxIncluded: false,
            gstRate: 18,
          },
        ],
      },
    });
    expect(upBillRes.status).toBe(201);
    expect(upBillRes.data.autoCreatedParty).toBe(true);
    expect(upBillRes.data.autoAddedItemsCount).toBe(1);
    expect(upBillRes.data.document.partyId).toBeTruthy();
    expect(upBillRes.data.document.attachmentName).toBe('apex-bill.png');
    expect(upBillRes.data.document.grandTotal).toBe(7080);

    // Verify new material was added into Inventory with Stock Qty = 8, and repeat bill increments it to 13
    const invItemsAfter1 = await api<{ items: Array<{ id: string; name: string; stockQty: number }> }>(
      `/api/businesses/${bizId}/items?q=Copper`,
      { token },
    );
    expect(invItemsAfter1.status).toBe(200);
    expect(invItemsAfter1.data.items).toHaveLength(1);
    expect(invItemsAfter1.data.items[0].stockQty).toBe(8);

    const partiesAfter = await api<{ parties: Array<{ name: string; partyType: string }> }>(
      `/api/businesses/${bizId}/parties?q=Apex`,
      { token },
    );
    expect(partiesAfter.status).toBe(200);
    expect(partiesAfter.data.parties).toHaveLength(1);
    expect(partiesAfter.data.parties[0].partyType).toBe('SUPPLIER');

    const upBillRes2 = await api<{ autoCreatedParty: boolean; autoAddedItemsCount: number }>(
      `/api/businesses/${bizId}/documents`,
      {
        method: 'POST',
        token,
        body: {
          documentType: 'PURCHASE_BILL',
          saleMode: 'CREDIT',
          documentNumber: 'APX-2026-45',
          issueDate: '2026-12-12',
          partyName: 'Apex Industrial Supplies Pvt Ltd',
          partyGstin: validSupGstin,
          placeOfSupplyCode: '29',
          paymentMode: 'BANK_TRANSFER',
          autoCreateParty: true,
          autoAddItemsToInventory: true,
          lines: [
            {
              name: 'Copper Winding Wire',
              hsnSac: '85441110',
              quantity: 5,
              unit: 'KG',
              unitPrice: 750,
              taxIncluded: false,
              gstRate: 18,
            },
          ],
        },
      },
    );
    expect(upBillRes2.status).toBe(201);
    expect(upBillRes2.data.autoCreatedParty).toBe(false);
    expect(upBillRes2.data.autoAddedItemsCount).toBe(0);

    const invItemsAfter2 = await api<{ items: Array<{ stockQty: number }> }>(
      `/api/businesses/${bizId}/items?q=Copper`,
      { token },
    );
    expect(invItemsAfter2.data.items[0].stockQty).toBe(13);
  });

  it('persists custom salePrice on purchase bills, keeps GST tax for Composition buyers, and reverses voucher deletions cleanly', async () => {
    const reg = await api<{
      token: string;
      businesses: Array<{ id: string }>;
    }>('/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Kiran Stores',
        email: 'kiran@stores.in',
        password: 'password123',
        businessName: 'Kiran General Store',
        stateCode: '27',
      },
    });
    expect(reg.status).toBe(201);
    const token = reg.data.token;
    const bizId = reg.data.businesses[0].id;

    // Switch buyer business to COMPOSITION scheme
    const updBiz = await api(`/api/businesses/${bizId}`, {
      method: 'PUT',
      token,
      body: { name: 'Kiran General Store', stateCode: '27', registrationType: 'COMPOSITION' },
    });
    expect(updBiz.status).toBe(200);

    // Purchase bill with custom editable salePrice (supplier still charges GST)
    const purRes = await api<{
      document: { id: string; totalTaxAmount: number; grandTotal: number };
    }>(`/api/businesses/${bizId}/documents`, {
      method: 'POST',
      token,
      body: {
        documentType: 'PURCHASE_BILL',
        saleMode: 'CREDIT',
        documentNumber: 'SUP-901',
        issueDate: '2026-12-13',
        partyName: 'Metro Distributors',
        placeOfSupplyCode: '27',
        autoCreateParty: true,
        autoAddItemsToInventory: true,
        lines: [
          {
            name: 'Brass Nozzle',
            hsnSac: '8481',
            quantity: 10,
            unit: 'PCS',
            unitPrice: 100,
            salePrice: 135,
            taxIncluded: false,
            gstRate: 18,
          },
        ],
      },
    });
    expect(purRes.status).toBe(201);
    expect(purRes.data.document.totalTaxAmount).toBe(180);
    expect(purRes.data.document.grandTotal).toBe(1180);

    const itemsCheck = await api<{
      items: Array<{ id: string; hsnSac: string; purchasePrice: number; salePrice: number; gstRate: number; stockQty: number }>;
    }>(`/api/businesses/${bizId}/items?q=Brass`, { token });
    expect(itemsCheck.status).toBe(200);
    expect(itemsCheck.data.items).toHaveLength(1);
    expect(itemsCheck.data.items[0].purchasePrice).toBe(100);
    expect(itemsCheck.data.items[0].salePrice).toBe(135);
    expect(itemsCheck.data.items[0].stockQty).toBe(10);

    // Bulk-update salePrice via validated bulk endpoint
    const bulkRes = await api(`/api/businesses/${bizId}/items/bulk-update`, {
      method: 'PUT',
      token,
      body: {
        items: [
          {
            id: itemsCheck.data.items[0].id,
            hsnSac: itemsCheck.data.items[0].hsnSac,
            salePrice: 145,
            purchasePrice: itemsCheck.data.items[0].purchasePrice,
            gstRate: itemsCheck.data.items[0].gstRate,
            stockQty: itemsCheck.data.items[0].stockQty,
          },
        ],
      },
    });
    expect(bulkRes.status).toBe(200);
    const itemsAfterBulk = await api<{ items: Array<{ salePrice: number }> }>(
      `/api/businesses/${bizId}/items?q=Brass`,
      { token },
    );
    expect(itemsAfterBulk.data.items[0].salePrice).toBe(145);

    // Create linked PAYMENT_OUT voucher then delete it and verify balance restoration
    const partiesRes = await api<{ parties: Array<{ id: string; name: string }> }>(
      `/api/businesses/${bizId}/parties?q=Metro`,
      { token },
    );
    const supId = partiesRes.data.parties[0].id;
    const voucherRes = await api<{ voucher: { id: string } }>(
      `/api/businesses/${bizId}/vouchers`,
      {
        method: 'POST',
        token,
        body: {
          voucherType: 'PAYMENT_OUT',
          partyId: supId,
          partyName: 'Metro Distributors',
          linkedDocumentId: purRes.data.document.id,
          amount: 500,
          paymentMode: 'CASH',
          paymentDate: '2026-12-13',
        },
      },
    );
    expect(voucherRes.status).toBe(201);

    const docMid = await api<{ document: { receivedAmount: number; balanceDue: number; status: string } }>(
      `/api/businesses/${bizId}/documents/${purRes.data.document.id}`,
      { token },
    );
    expect(docMid.data.document.receivedAmount).toBe(500);
    expect(docMid.data.document.balanceDue).toBe(680);
    expect(docMid.data.document.status).toBe('PARTIAL');

    const delVRes = await api(
      `/api/businesses/${bizId}/vouchers/${voucherRes.data.voucher.id}`,
      { method: 'DELETE', token },
    );
    expect(delVRes.status).toBe(200);

    const docAfterDel = await api<{ document: { receivedAmount: number; balanceDue: number; status: string } }>(
      `/api/businesses/${bizId}/documents/${purRes.data.document.id}`,
      { token },
    );
    expect(docAfterDel.data.document.receivedAmount).toBe(0);
    expect(docAfterDel.data.document.balanceDue).toBe(1180);
    expect(docAfterDel.data.document.status).toBe('UNPAID');
  });

  it('exposes auth providers status and renders safe Android OAuth callback bridge', async () => {
    const prov = await api<{ googleEnabled: boolean; googleMode: string }>('/api/auth/providers');
    expect(prov.status).toBe(200);
    expect(typeof prov.data.googleEnabled).toBe('boolean');

    const cb = await api<string>('/api/auth/google/callback?platform=android');
    expect(cb.status).toBe(200);
    expect(String(cb.data)).toContain('ajaykavyapar://auth-callback');
  });
});
