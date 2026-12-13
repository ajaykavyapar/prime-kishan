import crypto from 'node:crypto';
import { Router } from 'express';
import {
  BillingDocument,
  Business,
  calculateDocumentTotals,
  deriveDocumentStatus,
  documentInputSchema,
  DocumentType,
  getStateByCode,
  paymentInputSchema,
  round2,
  validateGstin,
} from '../../../shared/src/index.js';
import { AuthedRequest, assertBusinessOwnership, requireAuth } from '../auth.js';
import { extractAndParseBill } from '../bill-ocr.js';
import type { DbClient, DbQueryExecutor } from '../db.js';
import {
  mapBusinessRow,
  mapCashAdjustmentRow,
  mapDocumentLineRow,
  mapDocumentRow,
  mapExpenseRow,
  mapItemRow,
  mapLoanAccountRow,
  mapOtherIncomeRow,
  mapPartyRow,
  mapPaymentRow,
  mapVoucherRow,
} from '../mappers.js';

const SEQUENCE_META: Record<
  DocumentType,
  {
    prefixField: keyof Business;
    nextField: keyof Business;
    nextColumn: string;
    stockSign: number;
  }
> = {
  TAX_INVOICE: {
    prefixField: 'invoicePrefix',
    nextField: 'nextInvoiceNumber',
    nextColumn: 'next_invoice_number',
    stockSign: -1,
  },
  ESTIMATE: {
    prefixField: 'estimatePrefix',
    nextField: 'nextEstimateNumber',
    nextColumn: 'next_estimate_number',
    stockSign: 0,
  },
  SALE_ORDER: {
    prefixField: 'saleOrderPrefix',
    nextField: 'nextSaleOrderNumber',
    nextColumn: 'next_sale_order_number',
    stockSign: 0,
  },
  DELIVERY_CHALLAN: {
    prefixField: 'challanPrefix',
    nextField: 'nextChallanNumber',
    nextColumn: 'next_challan_number',
    stockSign: -1,
  },
  CREDIT_NOTE: {
    prefixField: 'creditNotePrefix',
    nextField: 'nextCreditNoteNumber',
    nextColumn: 'next_credit_note_number',
    stockSign: 1,
  },
  DEBIT_NOTE: {
    prefixField: 'debitNotePrefix',
    nextField: 'nextDebitNoteNumber',
    nextColumn: 'next_debit_note_number',
    stockSign: -1,
  },
  PURCHASE_BILL: {
    prefixField: 'purchasePrefix',
    nextField: 'nextPurchaseNumber',
    nextColumn: 'next_purchase_number',
    stockSign: 1,
  },
};

const NON_PAYMENT_DOC_TYPES = new Set<DocumentType>([
  'ESTIMATE',
  'SALE_ORDER',
  'DELIVERY_CHALLAN',
]);

const CONVERTIBLE_DOC_TYPES = new Set<DocumentType>([
  'ESTIMATE',
  'SALE_ORDER',
  'DELIVERY_CHALLAN',
]);

export function formatSequentialNumber(prefix: string, num: number): string {
  return `${prefix}${String(num).padStart(4, '0')}`;
}

async function applyStockDelta(
  tx: DbQueryExecutor,
  businessId: string,
  lines: Array<{ itemId?: string | null; quantity: number }>,
  direction: number,
): Promise<void> {
  if (direction === 0) return;
  for (const line of lines) {
    if (!line.itemId || !line.quantity) continue;
    await tx.execute(
      `UPDATE items
       SET stock_qty = stock_qty + ?, updated_at = ?
       WHERE id = ? AND business_id = ? AND item_type = 'PRODUCT'`,
      [round2(line.quantity * direction), new Date().toISOString(), line.itemId, businessId],
    );
  }
}

async function insertDocumentLines(
  tx: DbQueryExecutor,
  docId: string,
  lines: BillingDocument['lines'],
): Promise<void> {
  for (const line of lines) {
    await tx.execute(
      `INSERT INTO document_lines (
        id, document_id, sort_order, item_id, name, description, hsn_sac,
        batch_no, expiry_date, mrp,
        quantity, unit, unit_price, tax_included, discount_percent, discount_amount,
        gst_rate, cess_rate, gross_amount, discount_total, taxable_amount,
        effective_gst_rate, cgst_rate, cgst_amount, sgst_rate, sgst_amount,
        igst_rate, igst_amount, cess_amount, total_tax_amount, line_total
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        crypto.randomUUID(),
        docId,
        line.sortOrder,
        line.itemId || null,
        line.name,
        line.description || '',
        line.hsnSac || '',
        line.batchNo || '',
        line.expiryDate || '',
        Number(line.mrp || 0),
        line.quantity,
        line.unit,
        line.unitPrice,
        line.taxIncluded ? 1 : 0,
        line.discountPercent,
        line.discountAmount,
        line.gstRate,
        line.cessRate,
        line.grossAmount,
        line.discountTotal,
        line.taxableAmount,
        line.effectiveGstRate,
        line.cgstRate,
        line.cgstAmount,
        line.sgstRate,
        line.sgstAmount,
        line.igstRate,
        line.igstAmount,
        line.cessAmount,
        line.totalTaxAmount,
        line.lineTotal,
      ],
    );
  }
}

async function fetchFullDocument(
  db: DbQueryExecutor,
  businessId: string,
  documentId: string,
): Promise<BillingDocument | null> {
  const docRow = await db.queryOne(
    'SELECT * FROM documents WHERE id = ? AND business_id = ?',
    [documentId, businessId],
  );
  if (!docRow) return null;

  const [lineRows, paymentRows] = await Promise.all([
    db.query('SELECT * FROM document_lines WHERE document_id = ? ORDER BY sort_order ASC', [
      documentId,
    ]),
    db.query(
      'SELECT * FROM document_payments WHERE document_id = ? ORDER BY payment_date DESC, created_at DESC',
      [documentId],
    ),
  ]);

  return mapDocumentRow(
    docRow,
    lineRows.map(mapDocumentLineRow),
    paymentRows.map(mapPaymentRow),
  );
}

function escapeCsvCell(value: unknown): string {
  const raw = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function isUniqueConstraintError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return msg.includes('UNIQUE constraint') || msg.includes('duplicate key');
}

async function resolveOrCreatePurchaseParty(
  tx: DbQueryExecutor,
  params: {
    businessId: string;
    partyId: string | null | undefined;
    partyName: string;
    partyPhone: string;
    partyEmail: string;
    gstinNormalized: string;
    pan: string;
    stateCode: string;
    stateName: string;
    billingAddress: string;
    shippingAddress: string;
    now: string;
  },
): Promise<{ partyId: string | null; created: boolean }> {
  if (params.partyId) return { partyId: params.partyId, created: false };
  const trimmedName = params.partyName.trim();
  if (!trimmedName) return { partyId: null, created: false };

  const existingParties = (
    await tx.query('SELECT * FROM parties WHERE business_id = ?', [params.businessId])
  ).map(mapPartyRow);
  const matched = existingParties.find(
    (p) =>
      (params.gstinNormalized &&
        p.gstin.toUpperCase() === params.gstinNormalized.toUpperCase()) ||
      p.name.trim().toLowerCase() === trimmedName.toLowerCase(),
  );
  if (matched) return { partyId: matched.id, created: false };

  const newPartyId = crypto.randomUUID();
  await tx.execute(
    `INSERT INTO parties (
      id, business_id, name, party_type, phone, email, gstin, pan,
      state_code, state_name, billing_address, shipping_address,
      opening_balance, credit_limit, notes, created_at, updated_at
    ) VALUES (?, ?, ?, 'SUPPLIER', ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 'Auto-created from Purchase Bill', ?, ?)`,
    [
      newPartyId,
      params.businessId,
      trimmedName,
      params.partyPhone,
      params.partyEmail,
      params.gstinNormalized,
      params.pan,
      params.stateCode,
      params.stateName,
      params.billingAddress,
      params.shippingAddress || params.billingAddress,
      params.now,
      params.now,
    ],
  );
  return { partyId: newPartyId, created: true };
}

async function resolveOrCreatePurchaseItems(
  tx: DbQueryExecutor,
  businessId: string,
  lines: BillingDocument['lines'],
  now: string,
): Promise<number> {
  const txItems = (
    await tx.query('SELECT * FROM items WHERE business_id = ?', [businessId])
  ).map(mapItemRow);

  let createdCount = 0;
  for (const line of lines) {
    const unitCostNet =
      line.quantity > 0 ? round2(line.taxableAmount / line.quantity) : round2(line.unitPrice);
    const hasCustomSalePrice =
      line.salePrice !== undefined && Number.isFinite(Number(line.salePrice)) && Number(line.salePrice) >= 0;
    const requestedSalePrice = hasCustomSalePrice ? round2(Number(line.salePrice)) : undefined;

    if (line.itemId) {
      const byId = txItems.find((it) => it.id === line.itemId);
      if (byId) {
        const shouldUpdatePurchase = byId.purchasePrice <= 0 && unitCostNet > 0;
        const shouldUpdateSale =
          requestedSalePrice !== undefined &&
          requestedSalePrice > 0 &&
          byId.salePrice !== requestedSalePrice;
        if (shouldUpdatePurchase || shouldUpdateSale) {
          const nextPurchase = shouldUpdatePurchase ? unitCostNet : byId.purchasePrice;
          const nextSale = shouldUpdateSale ? requestedSalePrice! : byId.salePrice;
          await tx.execute(
            'UPDATE items SET purchase_price = ?, sale_price = ?, updated_at = ? WHERE id = ? AND business_id = ?',
            [nextPurchase, nextSale, now, byId.id, businessId],
          );
          byId.purchasePrice = nextPurchase;
          byId.salePrice = nextSale;
        }
      }
      continue;
    }

    const normName = line.name.trim().toLowerCase();
    if (!normName) continue;

    const matchedItem = txItems.find((it) => it.name.trim().toLowerCase() === normName);
    if (matchedItem) {
      line.itemId = matchedItem.id;
      const shouldUpdatePurchase = matchedItem.purchasePrice <= 0 && unitCostNet > 0;
      const shouldUpdateSale =
        requestedSalePrice !== undefined &&
        requestedSalePrice > 0 &&
        matchedItem.salePrice !== requestedSalePrice;
      if (shouldUpdatePurchase || shouldUpdateSale) {
        const nextPurchase = shouldUpdatePurchase ? unitCostNet : matchedItem.purchasePrice;
        const nextSale = shouldUpdateSale ? requestedSalePrice! : matchedItem.salePrice;
        await tx.execute(
          'UPDATE items SET purchase_price = ?, sale_price = ?, updated_at = ? WHERE id = ? AND business_id = ?',
          [nextPurchase, nextSale, now, matchedItem.id, businessId],
        );
        matchedItem.purchasePrice = nextPurchase;
        matchedItem.salePrice = nextSale;
      }
      continue;
    }

    const newItemId = crypto.randomUUID();
    const lineMrp = Number(line.mrp || 0);
    const lineHsn = line.hsnSac || '';
    const lineGst = Number(line.gstRate ?? 18);
    const lineCess = Number(line.cessRate ?? 0);
    const suggestedSalePrice =
      requestedSalePrice !== undefined
        ? requestedSalePrice
        : lineMrp > 0
          ? lineMrp
          : unitCostNet > 0
            ? round2(unitCostNet * 1.15)
            : 0;

    await tx.execute(
      `INSERT INTO items (
        id, business_id, name, item_type, sku, hsn_sac, unit,
        sale_price, purchase_price, wholesale_price, mrp, batch_no, expiry_date,
        tax_included, gst_rate, cess_rate, stock_qty, low_stock_alert,
        location, description, created_at, updated_at
      ) VALUES (?, ?, ?, 'PRODUCT', '', ?, ?, ?, ?, 0, ?, ?, ?, 0, ?, ?, 0, 5, '', ?, ?, ?)`,
      [
        newItemId,
        businessId,
        line.name.trim(),
        lineHsn,
        line.unit || 'PCS',
        suggestedSalePrice,
        unitCostNet,
        lineMrp,
        line.batchNo || '',
        line.expiryDate || '',
        lineGst,
        lineCess,
        line.description || 'Added from Purchase Bill',
        now,
        now,
      ],
    );
    line.itemId = newItemId;
    createdCount += 1;
    txItems.push({
      id: newItemId,
      businessId,
      name: line.name.trim(),
      itemType: 'PRODUCT',
      sku: '',
      hsnSac: lineHsn,
      unit: line.unit || 'PCS',
      salePrice: suggestedSalePrice,
      purchasePrice: unitCostNet,
      wholesalePrice: 0,
      mrp: lineMrp,
      batchNo: line.batchNo || '',
      expiryDate: line.expiryDate || '',
      taxIncluded: false,
      gstRate: lineGst,
      cessRate: lineCess,
      stockQty: 0,
      lowStockAlert: 5,
      location: '',
      description: line.description || '',
      createdAt: now,
      updatedAt: now,
    });
  }
  return createdCount;
}

async function validateDocumentReferences(
  db: DbQueryExecutor,
  businessId: string,
  partyId: string | null | undefined,
  referenceDocumentId: string | null | undefined,
  lines: Array<{ itemId?: string | null }>,
): Promise<string | null> {
  if (partyId) {
    const p = await db.queryOne('SELECT id FROM parties WHERE id = ? AND business_id = ?', [
      partyId,
      businessId,
    ]);
    if (!p) return 'Selected party does not belong to this business';
  }
  if (referenceDocumentId) {
    const refDoc = await db.queryOne('SELECT id FROM documents WHERE id = ? AND business_id = ?', [
      referenceDocumentId,
      businessId,
    ]);
    if (!refDoc) return 'Referenced document does not belong to this business';
  }
  const uniqueItemIds = Array.from(
    new Set(lines.map((l) => l.itemId).filter((id): id is string => Boolean(id))),
  );
  for (const itemId of uniqueItemIds) {
    const it = await db.queryOne('SELECT id FROM items WHERE id = ? AND business_id = ?', [
      itemId,
      businessId,
    ]);
    if (!it) return 'One or more selected items do not belong to this business';
  }
  return null;
}

export function createDocumentsRouter(db: DbClient): Router {
  const router = Router({ mergeParams: true });
  router.use(requireAuth);

  router.get('/next-number', async (req: AuthedRequest, res, next) => {
    try {
      const bizRow = await assertBusinessOwnership(db, req.params.businessId, req.user!.id);
      if (!bizRow) {
        res.status(404).json({ error: 'Business not found' });
        return;
      }

      const typeParam = String(req.query.type || 'TAX_INVOICE') as DocumentType;
      const meta = SEQUENCE_META[typeParam];
      if (!meta) {
        res.status(400).json({ error: 'Invalid document type' });
        return;
      }

      const biz = mapBusinessRow(bizRow);
      const prefix = String(biz[meta.prefixField]);
      const nextNum = Number(biz[meta.nextField]);
      res.json({
        documentType: typeParam,
        nextNumber: nextNum,
        formatted: formatSequentialNumber(prefix, nextNum),
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/dashboard', async (req: AuthedRequest, res, next) => {
    try {
      const bizRow = await assertBusinessOwnership(db, req.params.businessId, req.user!.id);
      if (!bizRow) {
        res.status(404).json({ error: 'Business not found' });
        return;
      }

      const from = typeof req.query.from === 'string' ? req.query.from : '';
      const to = typeof req.query.to === 'string' ? req.query.to : '';
      const inRange = (dt: string) => {
        if (from && dt < from) return false;
        if (to && dt > to) return false;
        return true;
      };

      const [
        docRows,
        itemRows,
        expenseRows,
        incomeRows,
        bankRows,
        voucherRows,
        cashAdjRows,
        chequeRows,
        loanRows,
        docPaymentRows,
      ] = await Promise.all([
        db.query(
          'SELECT * FROM documents WHERE business_id = ? ORDER BY issue_date DESC, created_at DESC',
          [req.params.businessId],
        ),
        db.query('SELECT * FROM items WHERE business_id = ?', [req.params.businessId]),
        db.query('SELECT * FROM expenses WHERE business_id = ?', [req.params.businessId]),
        db.query('SELECT * FROM other_incomes WHERE business_id = ?', [req.params.businessId]),
        db.query('SELECT * FROM bank_accounts WHERE business_id = ?', [req.params.businessId]),
        db.query('SELECT * FROM party_payment_vouchers WHERE business_id = ?', [
          req.params.businessId,
        ]),
        db.query('SELECT * FROM cash_adjustments WHERE business_id = ?', [req.params.businessId]),
        db.query("SELECT id FROM cheques WHERE business_id = ? AND status = 'PENDING'", [
          req.params.businessId,
        ]),
        db.query('SELECT * FROM loan_accounts WHERE business_id = ?', [req.params.businessId]),
        db.query<{ document_type: string; payment_mode: string; amount: number }>(
          `SELECT d.document_type, p.payment_mode, p.amount
           FROM document_payments p
           JOIN documents d ON d.id = p.document_id
           WHERE p.business_id = ? AND d.status NOT IN ('DRAFT', 'CANCELLED')`,
          [req.params.businessId],
        ),
      ]);

      const allDocs = docRows.map((r) => mapDocumentRow(r));
      const items = itemRows.map(mapItemRow);
      const expenses = expenseRows.map(mapExpenseRow);
      const otherIncomes = incomeRows.map(mapOtherIncomeRow);
      const vouchers = voucherRows.map(mapVoucherRow);
      const cashAdjustments = cashAdjRows.map(mapCashAdjustmentRow);
      const loans = loanRows.map(mapLoanAccountRow);

      let totalTaxInvoices = 0;
      let totalEstimates = 0;
      let totalSaleOrders = 0;
      let totalChallans = 0;
      let totalCreditNotes = 0;
      let totalDebitNotes = 0;
      let totalPurchases = 0;
      let grossSalesAmount = 0;
      let netSalesAmount = 0;
      let totalPurchasesAmount = 0;
      let totalGstCollected = 0;
      let totalInputGst = 0;
      let totalCgstCollected = 0;
      let totalSgstCollected = 0;
      let totalIgstCollected = 0;
      let totalReceivedAmount = 0;
      let totalReceivableBalance = 0;
      let totalPayableBalance = 0;
      let openEstimatesValue = 0;

      let cashInHand = 0;
      let bankFlowNet = 0;

      const monthlyMap = new Map<
        string,
        { sales: number; purchases: number; tax: number; count: number }
      >();

      for (const doc of allDocs) {
        if (doc.status === 'CANCELLED' || doc.status === 'DRAFT') continue;

        // Live Receivable/Payable are current balances across all open docs
        if (doc.documentType === 'PURCHASE_BILL') {
          if (doc.status === 'UNPAID' || doc.status === 'PARTIAL') {
            totalPayableBalance = round2(totalPayableBalance + doc.balanceDue);
          }
        } else if (!NON_PAYMENT_DOC_TYPES.has(doc.documentType)) {
          if (doc.documentType === 'TAX_INVOICE' || doc.documentType === 'DEBIT_NOTE') {
            if (doc.status === 'UNPAID' || doc.status === 'PARTIAL') {
              totalReceivableBalance = round2(totalReceivableBalance + doc.balanceDue);
            }
          }
        }

        if (!inRange(doc.issueDate)) continue;

        if (doc.documentType === 'TAX_INVOICE') totalTaxInvoices += 1;
        else if (doc.documentType === 'ESTIMATE') totalEstimates += 1;
        else if (doc.documentType === 'SALE_ORDER') totalSaleOrders += 1;
        else if (doc.documentType === 'DELIVERY_CHALLAN') totalChallans += 1;
        else if (doc.documentType === 'CREDIT_NOTE') totalCreditNotes += 1;
        else if (doc.documentType === 'DEBIT_NOTE') totalDebitNotes += 1;
        else if (doc.documentType === 'PURCHASE_BILL') totalPurchases += 1;

        if (NON_PAYMENT_DOC_TYPES.has(doc.documentType)) {
          if (doc.documentType === 'ESTIMATE' && doc.status !== 'CONVERTED') {
            openEstimatesValue = round2(openEstimatesValue + doc.grandTotal);
          }
          continue;
        }

        if (doc.documentType === 'PURCHASE_BILL') {
          totalPurchasesAmount = round2(totalPurchasesAmount + doc.grandTotal);
          totalInputGst = round2(totalInputGst + doc.totalTaxAmount);
          const monthKey = doc.issueDate.slice(0, 7);
          if (monthKey) {
            const prev = monthlyMap.get(monthKey) || { sales: 0, purchases: 0, tax: 0, count: 0 };
            prev.purchases = round2(prev.purchases + doc.grandTotal);
            monthlyMap.set(monthKey, prev);
          }
          continue;
        }

        const sign = doc.documentType === 'CREDIT_NOTE' ? -1 : 1;
        if (doc.documentType === 'TAX_INVOICE' || doc.documentType === 'DEBIT_NOTE') {
          grossSalesAmount = round2(grossSalesAmount + doc.grandTotal);
          totalReceivedAmount = round2(totalReceivedAmount + doc.receivedAmount);
        }

        netSalesAmount = round2(netSalesAmount + sign * doc.grandTotal);
        totalGstCollected = round2(totalGstCollected + sign * doc.totalTaxAmount);
        totalCgstCollected = round2(totalCgstCollected + sign * doc.totalCgst);
        totalSgstCollected = round2(totalSgstCollected + sign * doc.totalSgst);
        totalIgstCollected = round2(totalIgstCollected + sign * doc.totalIgst);

        const monthKey = doc.issueDate.slice(0, 7);
        if (monthKey) {
          const prev = monthlyMap.get(monthKey) || { sales: 0, purchases: 0, tax: 0, count: 0 };
          prev.sales = round2(prev.sales + sign * doc.grandTotal);
          prev.tax = round2(prev.tax + sign * doc.totalTaxAmount);
          if (doc.documentType === 'TAX_INVOICE') prev.count += 1;
          monthlyMap.set(monthKey, prev);
        }
      }

      for (const p of docPaymentRows) {
        const amt = Number(p.amount ?? 0);
        if (!amt) continue;
        const t = String(p.document_type);
        const sign =
          t === 'PURCHASE_BILL' || t === 'CREDIT_NOTE'
            ? -1
            : t === 'TAX_INVOICE' || t === 'DEBIT_NOTE'
              ? 1
              : 0;
        if (!sign) continue;
        if (String(p.payment_mode) === 'CASH') cashInHand = round2(cashInHand + sign * amt);
        else bankFlowNet = round2(bankFlowNet + sign * amt);
      }

      let totalExpensesAmount = 0;
      for (const exp of expenses) {
        if (exp.paymentMode === 'CASH') cashInHand = round2(cashInHand - exp.totalAmount);
        else bankFlowNet = round2(bankFlowNet - exp.totalAmount);
        if (inRange(exp.expenseDate)) {
          totalExpensesAmount = round2(totalExpensesAmount + exp.totalAmount);
          totalInputGst = round2(totalInputGst + exp.gstAmount);
        }
      }

      let totalOtherIncomeAmount = 0;
      for (const inc of otherIncomes) {
        if (inc.paymentMode === 'CASH') cashInHand = round2(cashInHand + inc.amount);
        else bankFlowNet = round2(bankFlowNet + inc.amount);
        if (inRange(inc.incomeDate)) {
          totalOtherIncomeAmount = round2(totalOtherIncomeAmount + inc.amount);
        }
      }

      for (const adj of cashAdjustments) {
        const delta = adj.adjustmentType === 'ADD' ? adj.amount : -adj.amount;
        cashInHand = round2(cashInHand + delta);
      }

      for (const v of vouchers) {
        if (v.linkedDocumentId) continue;
        if (v.voucherType === 'PAYMENT_IN') {
          if (v.paymentMode === 'CASH') cashInHand = round2(cashInHand + v.amount);
          else bankFlowNet = round2(bankFlowNet + v.amount);
        } else {
          if (v.paymentMode === 'CASH') cashInHand = round2(cashInHand - v.amount);
          else bankFlowNet = round2(bankFlowNet - v.amount);
        }
      }

      const bankOpeningSum = bankRows.reduce(
        (acc, b) => round2(acc + Number(b.opening_balance ?? 0)),
        0,
      );
      const totalBankBalance = round2(bankOpeningSum + bankFlowNet);
      const totalLoanBalance = round2(loans.reduce((acc, l) => acc + l.currentBalance, 0));

      let totalStockValue = 0;
      let lowStockCount = 0;
      for (const it of items) {
        if (it.itemType === 'PRODUCT') {
          const rate = it.purchasePrice > 0 ? it.purchasePrice : it.salePrice;
          totalStockValue = round2(totalStockValue + Math.max(0, it.stockQty) * rate);
          if (it.stockQty <= it.lowStockAlert) lowStockCount += 1;
        }
      }

      const monthlySales = Array.from(monthlyMap.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .slice(-6)
        .map(([month, data]) => ({ month, ...data }));

      res.json({
        summary: {
          totalTaxInvoices,
          totalEstimates,
          totalSaleOrders,
          totalChallans,
          totalCreditNotes,
          totalDebitNotes,
          totalPurchases,
          grossSalesAmount,
          netSalesAmount,
          totalPurchasesAmount,
          totalExpensesAmount,
          totalOtherIncomeAmount,
          totalGstCollected,
          totalInputGst,
          totalCgstCollected,
          totalSgstCollected,
          totalIgstCollected,
          totalReceivedAmount,
          totalReceivableBalance,
          totalPayableBalance,
          cashInHand,
          totalBankBalance,
          totalLoanBalance,
          pendingChequesCount: chequeRows.length,
          totalStockValue,
          lowStockCount,
          openEstimatesValue,
          monthlySales,
          recentDocuments: allDocs.filter((d) => inRange(d.issueDate)).slice(0, 10),
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/export-csv', async (req: AuthedRequest, res, next) => {
    try {
      const bizRow = await assertBusinessOwnership(db, req.params.businessId, req.user!.id);
      if (!bizRow) {
        res.status(404).json({ error: 'Business not found' });
        return;
      }

      const rows = await db.query(
        'SELECT * FROM documents WHERE business_id = ? ORDER BY issue_date DESC, created_at DESC',
        [req.params.businessId],
      );
      const docs = rows.map((r) => mapDocumentRow(r));

      const headers = [
        'Document Type',
        'Sale Mode',
        'Document No',
        'Issue Date',
        'Party Name',
        'Party GSTIN',
        'Place of Supply',
        'Supply Type',
        'Taxable Value',
        'CGST',
        'SGST',
        'IGST',
        'Cess',
        'Total Tax',
        'Round Off',
        'Grand Total',
        'Received Amount',
        'Balance Due',
        'Status',
      ];

      const csvLines = [
        headers.map(escapeCsvCell).join(','),
        ...docs.map((d) =>
          [
            d.documentType,
            d.saleMode,
            d.documentNumber,
            d.issueDate,
            d.partyName,
            d.partyGstin,
            `${d.placeOfSupplyCode}-${d.placeOfSupplyName}`,
            d.supplyType,
            d.subTotalTaxable.toFixed(2),
            d.totalCgst.toFixed(2),
            d.totalSgst.toFixed(2),
            d.totalIgst.toFixed(2),
            d.totalCess.toFixed(2),
            d.totalTaxAmount.toFixed(2),
            d.roundOff.toFixed(2),
            d.grandTotal.toFixed(2),
            d.receivedAmount.toFixed(2),
            d.balanceDue.toFixed(2),
            d.status,
          ]
            .map(escapeCsvCell)
            .join(','),
        ),
      ];

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="gst-sales-register-${new Date().toISOString().slice(0, 10)}.csv"`,
      );
      res.send(csvLines.join('\r\n'));
    } catch (err) {
      next(err);
    }
  });

  router.get('/', async (req: AuthedRequest, res, next) => {
    try {
      const bizRow = await assertBusinessOwnership(db, req.params.businessId, req.user!.id);
      if (!bizRow) {
        res.status(404).json({ error: 'Business not found' });
        return;
      }

      const typeFilter = typeof req.query.type === 'string' ? req.query.type : '';
      const statusFilter = typeof req.query.status === 'string' ? req.query.status : '';
      const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
      const from = typeof req.query.from === 'string' ? req.query.from : '';
      const to = typeof req.query.to === 'string' ? req.query.to : '';

      const rows = await db.query(
        'SELECT * FROM documents WHERE business_id = ? ORDER BY issue_date DESC, created_at DESC',
        [req.params.businessId],
      );

      const docs = rows
        .map((r) => mapDocumentRow(r))
        .filter((doc) => {
          if (typeFilter && typeFilter !== 'ALL' && doc.documentType !== typeFilter) return false;
          if (statusFilter && statusFilter !== 'ALL' && doc.status !== statusFilter) return false;
          if (from && doc.issueDate < from) return false;
          if (to && doc.issueDate > to) return false;
          if (q) {
            const hay =
              `${doc.documentNumber} ${doc.partyName} ${doc.partyGstin} ${doc.partyPhone}`.toLowerCase();
            if (!hay.includes(q)) return false;
          }
          return true;
        });

      res.json({ documents: docs });
    } catch (err) {
      next(err);
    }
  });

  router.post('/extract-bill', async (req: AuthedRequest, res, next) => {
    try {
      const bizRow = await assertBusinessOwnership(db, req.params.businessId, req.user!.id);
      if (!bizRow) {
        res.status(404).json({ error: 'Business not found' });
        return;
      }

      const fileName = String(req.body?.fileName || 'bill').slice(0, 180);
      const dataUrl = String(req.body?.dataUrl || '');
      if (!dataUrl || dataUrl.length > 3200000) {
        res.status(400).json({ error: 'Valid bill file (under 2.2 MB) is required for OCR scan' });
        return;
      }

      const biz = mapBusinessRow(bizRow);
      const [partyRows, itemRows] = await Promise.all([
        db.query('SELECT * FROM parties WHERE business_id = ?', [biz.id]),
        db.query('SELECT * FROM items WHERE business_id = ?', [biz.id]),
      ]);

      const extracted = await extractAndParseBill({
        fileName,
        dataUrl,
        businessName: biz.name,
        businessGstin: biz.gstin,
        businessStateCode: biz.stateCode,
        existingParties: partyRows.map(mapPartyRow),
        existingItems: itemRows.map(mapItemRow),
      });

      res.json({ extracted });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:documentId', async (req: AuthedRequest, res, next) => {
    try {
      const bizRow = await assertBusinessOwnership(db, req.params.businessId, req.user!.id);
      if (!bizRow) {
        res.status(404).json({ error: 'Business not found' });
        return;
      }

      const doc = await fetchFullDocument(db, req.params.businessId, req.params.documentId);
      if (!doc) {
        res.status(404).json({ error: 'Document not found' });
        return;
      }
      res.json({ document: doc });
    } catch (err) {
      next(err);
    }
  });

  router.post('/', async (req: AuthedRequest, res, next) => {
    try {
      const bizRow = await assertBusinessOwnership(db, req.params.businessId, req.user!.id);
      if (!bizRow) {
        res.status(404).json({ error: 'Business not found' });
        return;
      }

      const parsed = documentInputSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid invoice payload' });
        return;
      }

      const d = parsed.data;
      const refError = await validateDocumentReferences(
        db,
        req.params.businessId,
        d.partyId,
        d.referenceDocumentId,
        d.lines,
      );
      if (refError) {
        res.status(400).json({ error: refError });
        return;
      }

      const biz = mapBusinessRow(bizRow);
      const gstinCheck = validateGstin(d.partyGstin);
      const placeCode = d.placeOfSupplyCode || gstinCheck.stateCode || biz.stateCode;
      const placeName = getStateByCode(placeCode)?.name || biz.stateName;
      const calcSupplierReg =
        d.documentType === 'PURCHASE_BILL' ? 'REGULAR' : biz.registrationType;

      const calcPre = calculateDocumentTotals({
        supplierStateCode: biz.stateCode,
        supplierRegistrationType: calcSupplierReg,
        placeOfSupplyCode: placeCode,
        lines: d.lines,
        invoiceDiscountPercent: d.invoiceDiscountPercent,
        invoiceDiscountAmount: d.invoiceDiscountAmount,
        additionalChargesLabel: d.additionalChargesLabel,
        additionalChargesAmount: d.additionalChargesAmount,
        additionalChargesGstRate: d.additionalChargesGstRate,
        autoRoundOff: d.autoRoundOff,
        receivedAmount: d.receivedAmount,
      });

      const effectiveReceived = NON_PAYMENT_DOC_TYPES.has(d.documentType)
        ? 0
        : d.saleMode === 'CASH' && d.receivedAmount === 0
          ? calcPre.grandTotal
          : d.receivedAmount;

      const calc =
        effectiveReceived === calcPre.receivedAmount
          ? calcPre
          : calculateDocumentTotals({
              supplierStateCode: biz.stateCode,
              supplierRegistrationType: calcSupplierReg,
              placeOfSupplyCode: placeCode,
              lines: d.lines,
              invoiceDiscountPercent: d.invoiceDiscountPercent,
              invoiceDiscountAmount: d.invoiceDiscountAmount,
              additionalChargesLabel: d.additionalChargesLabel,
              additionalChargesAmount: d.additionalChargesAmount,
              additionalChargesGstRate: d.additionalChargesGstRate,
              autoRoundOff: d.autoRoundOff,
              receivedAmount: effectiveReceived,
            });

      const status = NON_PAYMENT_DOC_TYPES.has(d.documentType)
        ? d.isDraft
          ? 'DRAFT'
          : 'UNPAID'
        : deriveDocumentStatus(
            d.documentType === 'PURCHASE_BILL' ? 'TAX_INVOICE' : d.documentType,
            calc.grandTotal,
            calc.receivedAmount,
            { isDraft: d.isDraft },
          );

      const docId = crypto.randomUUID();
      const now = new Date().toISOString();
      const meta = SEQUENCE_META[d.documentType];
      let resolvedPartyId = d.partyId || null;
      let autoCreatedParty = false;
      let autoAddedItemsCount = 0;

      await db.transaction(async (tx) => {
        const freshBizRow = await tx.queryOne('SELECT * FROM businesses WHERE id = ?', [biz.id]);
        const freshBiz = mapBusinessRow(freshBizRow!);

        if (d.documentType === 'PURCHASE_BILL' && d.autoCreateParty) {
          const partySync = await resolveOrCreatePurchaseParty(tx, {
            businessId: biz.id,
            partyId: resolvedPartyId,
            partyName: d.partyName,
            partyPhone: d.partyPhone,
            partyEmail: d.partyEmail,
            gstinNormalized: gstinCheck.normalized,
            pan: gstinCheck.pan || '',
            stateCode: placeCode,
            stateName: placeName,
            billingAddress: d.partyBillingAddress,
            shippingAddress: d.partyShippingAddress,
            now,
          });
          resolvedPartyId = partySync.partyId;
          autoCreatedParty = partySync.created;
        }

        if (d.documentType === 'PURCHASE_BILL' && !d.isDraft && d.autoAddItemsToInventory) {
          autoAddedItemsCount = await resolveOrCreatePurchaseItems(tx, biz.id, calc.lines, now);
        }

        const prefix = String(freshBiz[meta.prefixField]);
        const seqNum = Number(freshBiz[meta.nextField]);
        const docNumber =
          d.documentNumber && d.documentNumber.trim()
            ? d.documentNumber.trim()
            : formatSequentialNumber(prefix, seqNum);

        if (!d.documentNumber || !d.documentNumber.trim()) {
          await tx.execute(
            `UPDATE businesses SET ${meta.nextColumn} = ?, updated_at = ? WHERE id = ?`,
            [seqNum + 1, now, biz.id],
          );
        }

        await tx.execute(
          `INSERT INTO documents (
            id, business_id, document_type, sale_mode, document_number, issue_date, due_date, valid_until,
            party_id, party_name, party_phone, party_email, party_gstin,
            party_billing_address, party_shipping_address, place_of_supply_code, place_of_supply_name,
            supply_type, reverse_charge, po_number, eway_bill_number, vehicle_number,
            reference_document_id, reference_document_number, reference_document_date, reason,
            converted_to_document_id, converted_to_document_number, status, payment_mode,
            invoice_discount_percent, invoice_discount_amount, additional_charges_label,
            additional_charges_amount, additional_charges_gst_rate, auto_round_off,
            sub_total_taxable, total_discount, total_cgst, total_sgst, total_igst, total_cess,
            total_tax_amount, round_off, grand_total, received_amount, balance_due,
            amount_in_words, notes, terms_and_conditions, attachment_name, attachment_data_url,
            hsn_summary_json, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, '', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            docId,
            biz.id,
            d.documentType,
            d.saleMode,
            docNumber,
            d.issueDate,
            d.dueDate,
            d.validUntil,
            resolvedPartyId,
            d.partyName,
            d.partyPhone,
            d.partyEmail,
            gstinCheck.normalized,
            d.partyBillingAddress,
            d.partyShippingAddress || d.partyBillingAddress,
            placeCode,
            placeName,
            calc.supplyType,
            d.reverseCharge ? 1 : 0,
            d.poNumber,
            d.ewayBillNumber,
            d.vehicleNumber,
            d.referenceDocumentId || null,
            d.referenceDocumentNumber,
            d.referenceDocumentDate,
            d.reason,
            status,
            d.paymentMode,
            d.invoiceDiscountPercent,
            d.invoiceDiscountAmount,
            d.additionalChargesLabel,
            d.additionalChargesAmount,
            d.additionalChargesGstRate,
            d.autoRoundOff ? 1 : 0,
            calc.subTotalTaxable,
            round2(calc.totalLineDiscount + calc.invoiceDiscountTotal),
            calc.totalCgst,
            calc.totalSgst,
            calc.totalIgst,
            calc.totalCess,
            calc.totalTaxAmount,
            calc.roundOff,
            calc.grandTotal,
            calc.receivedAmount,
            calc.balanceDue,
            calc.amountInWords,
            d.notes,
            d.termsAndConditions || biz.termsAndConditions,
            d.attachmentName || '',
            d.attachmentDataUrl || '',
            JSON.stringify(calc.hsnSummary),
            now,
            now,
          ],
        );

        await insertDocumentLines(tx, docId, calc.lines);

        if (calc.receivedAmount > 0 && !NON_PAYMENT_DOC_TYPES.has(d.documentType)) {
          await tx.execute(
            `INSERT INTO document_payments (
              id, business_id, document_id, amount, payment_date, payment_mode, reference_no, notes, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, '', 'Initial payment on document creation', ?)`,
            [crypto.randomUUID(), biz.id, docId, calc.receivedAmount, d.issueDate, d.paymentMode, now],
          );
        }

        if (!d.isDraft) {
          await applyStockDelta(tx, biz.id, calc.lines, meta.stockSign);
        }
      });

      const createdDoc = await fetchFullDocument(db, biz.id, docId);
      res.status(201).json({
        document: createdDoc,
        autoCreatedParty,
        autoAddedItemsCount,
      });
    } catch (err) {
      if (isUniqueConstraintError(err)) {
        res.status(409).json({ error: 'A document with this number already exists' });
        return;
      }
      next(err);
    }
  });

  router.put('/:documentId', async (req: AuthedRequest, res, next) => {
    try {
      const bizRow = await assertBusinessOwnership(db, req.params.businessId, req.user!.id);
      if (!bizRow) {
        res.status(404).json({ error: 'Business not found' });
        return;
      }

      const existing = await fetchFullDocument(db, req.params.businessId, req.params.documentId);
      if (!existing) {
        res.status(404).json({ error: 'Document not found' });
        return;
      }

      const parsed = documentInputSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid document payload' });
        return;
      }

      const d = parsed.data;
      if (existing.status === 'CONVERTED' && d.isDraft) {
        res.status(400).json({ error: 'Cannot revert a converted document back to draft' });
        return;
      }
      const refError = await validateDocumentReferences(
        db,
        req.params.businessId,
        d.partyId,
        d.referenceDocumentId,
        d.lines,
      );
      if (refError) {
        res.status(400).json({ error: refError });
        return;
      }

      const biz = mapBusinessRow(bizRow);
      const gstinCheck = validateGstin(d.partyGstin);
      const placeCode = d.placeOfSupplyCode || gstinCheck.stateCode || biz.stateCode;
      const placeName = getStateByCode(placeCode)?.name || biz.stateName;
      const calcSupplierReg =
        d.documentType === 'PURCHASE_BILL' ? 'REGULAR' : biz.registrationType;

      const calcPre = calculateDocumentTotals({
        supplierStateCode: biz.stateCode,
        supplierRegistrationType: calcSupplierReg,
        placeOfSupplyCode: placeCode,
        lines: d.lines,
        invoiceDiscountPercent: d.invoiceDiscountPercent,
        invoiceDiscountAmount: d.invoiceDiscountAmount,
        additionalChargesLabel: d.additionalChargesLabel,
        additionalChargesAmount: d.additionalChargesAmount,
        additionalChargesGstRate: d.additionalChargesGstRate,
        autoRoundOff: d.autoRoundOff,
        receivedAmount: NON_PAYMENT_DOC_TYPES.has(d.documentType) ? 0 : d.receivedAmount,
      });

      const effectiveReceived = NON_PAYMENT_DOC_TYPES.has(d.documentType)
        ? 0
        : d.saleMode === 'CASH' && d.receivedAmount === 0
          ? calcPre.grandTotal
          : d.receivedAmount;

      const calc =
        effectiveReceived === calcPre.receivedAmount
          ? calcPre
          : calculateDocumentTotals({
              supplierStateCode: biz.stateCode,
              supplierRegistrationType: calcSupplierReg,
              placeOfSupplyCode: placeCode,
              lines: d.lines,
              invoiceDiscountPercent: d.invoiceDiscountPercent,
              invoiceDiscountAmount: d.invoiceDiscountAmount,
              additionalChargesLabel: d.additionalChargesLabel,
              additionalChargesAmount: d.additionalChargesAmount,
              additionalChargesGstRate: d.additionalChargesGstRate,
              autoRoundOff: d.autoRoundOff,
              receivedAmount: effectiveReceived,
            });

      const status = NON_PAYMENT_DOC_TYPES.has(d.documentType)
        ? existing.status === 'CONVERTED'
          ? 'CONVERTED'
          : d.isDraft
            ? 'DRAFT'
            : 'UNPAID'
        : deriveDocumentStatus(
            d.documentType === 'PURCHASE_BILL' ? 'TAX_INVOICE' : d.documentType,
            calc.grandTotal,
            calc.receivedAmount,
            {
              isDraft: d.isDraft,
              isConverted: existing.status === 'CONVERTED',
            },
          );

      const oldMeta = SEQUENCE_META[existing.documentType];
      const newMeta = SEQUENCE_META[d.documentType];
      const now = new Date().toISOString();
      let resolvedPartyId = d.partyId || null;

      await db.transaction(async (tx) => {
        if (existing.status !== 'DRAFT' && existing.status !== 'CANCELLED') {
          await applyStockDelta(tx, biz.id, existing.lines, -oldMeta.stockSign);
        }

        if (d.documentType === 'PURCHASE_BILL' && d.autoCreateParty) {
          const partySync = await resolveOrCreatePurchaseParty(tx, {
            businessId: biz.id,
            partyId: resolvedPartyId,
            partyName: d.partyName,
            partyPhone: d.partyPhone,
            partyEmail: d.partyEmail,
            gstinNormalized: gstinCheck.normalized,
            pan: gstinCheck.pan || '',
            stateCode: placeCode,
            stateName: placeName,
            billingAddress: d.partyBillingAddress,
            shippingAddress: d.partyShippingAddress,
            now,
          });
          resolvedPartyId = partySync.partyId;
        }

        if (d.documentType === 'PURCHASE_BILL' && !d.isDraft && status !== 'CANCELLED' && d.autoAddItemsToInventory) {
          await resolveOrCreatePurchaseItems(tx, biz.id, calc.lines, now);
        }

        await tx.execute(
          `UPDATE documents SET
            document_type = ?, sale_mode = ?, document_number = ?, issue_date = ?, due_date = ?, valid_until = ?,
            party_id = ?, party_name = ?, party_phone = ?, party_email = ?, party_gstin = ?,
            party_billing_address = ?, party_shipping_address = ?,
            place_of_supply_code = ?, place_of_supply_name = ?, supply_type = ?, reverse_charge = ?,
            po_number = ?, eway_bill_number = ?, vehicle_number = ?,
            reference_document_id = ?, reference_document_number = ?, reference_document_date = ?, reason = ?,
            status = ?, payment_mode = ?,
            invoice_discount_percent = ?, invoice_discount_amount = ?,
            additional_charges_label = ?, additional_charges_amount = ?, additional_charges_gst_rate = ?,
            auto_round_off = ?, sub_total_taxable = ?, total_discount = ?,
            total_cgst = ?, total_sgst = ?, total_igst = ?, total_cess = ?, total_tax_amount = ?,
            round_off = ?, grand_total = ?, received_amount = ?, balance_due = ?,
            amount_in_words = ?, notes = ?, terms_and_conditions = ?,
            attachment_name = ?, attachment_data_url = ?,
            hsn_summary_json = ?, updated_at = ?
          WHERE id = ? AND business_id = ?`,
          [
            d.documentType,
            d.saleMode,
            d.documentNumber?.trim() || existing.documentNumber,
            d.issueDate,
            d.dueDate,
            d.validUntil,
            resolvedPartyId,
            d.partyName,
            d.partyPhone,
            d.partyEmail,
            gstinCheck.normalized,
            d.partyBillingAddress,
            d.partyShippingAddress || d.partyBillingAddress,
            placeCode,
            placeName,
            calc.supplyType,
            d.reverseCharge ? 1 : 0,
            d.poNumber,
            d.ewayBillNumber,
            d.vehicleNumber,
            d.referenceDocumentId || null,
            d.referenceDocumentNumber,
            d.referenceDocumentDate,
            d.reason,
            status,
            d.paymentMode,
            d.invoiceDiscountPercent,
            d.invoiceDiscountAmount,
            d.additionalChargesLabel,
            d.additionalChargesAmount,
            d.additionalChargesGstRate,
            d.autoRoundOff ? 1 : 0,
            calc.subTotalTaxable,
            round2(calc.totalLineDiscount + calc.invoiceDiscountTotal),
            calc.totalCgst,
            calc.totalSgst,
            calc.totalIgst,
            calc.totalCess,
            calc.totalTaxAmount,
            calc.roundOff,
            calc.grandTotal,
            calc.receivedAmount,
            calc.balanceDue,
            calc.amountInWords,
            d.notes,
            d.termsAndConditions || biz.termsAndConditions,
            d.attachmentName || '',
            d.attachmentDataUrl || '',
            JSON.stringify(calc.hsnSummary),
            now,
            existing.id,
            biz.id,
          ],
        );

        await tx.execute('DELETE FROM document_lines WHERE document_id = ?', [existing.id]);
        await insertDocumentLines(tx, existing.id, calc.lines);

        // Reconcile initial document_payments row when no split payments exist
        const payRows = await tx.query<{ id: string; notes: string }>(
          'SELECT id, notes FROM document_payments WHERE document_id = ? AND business_id = ?',
          [existing.id, biz.id],
        );
        if (NON_PAYMENT_DOC_TYPES.has(d.documentType) || d.isDraft) {
          if (payRows.length === 1 && payRows[0].notes === 'Initial payment on document creation') {
            await tx.execute('DELETE FROM document_payments WHERE id = ?', [payRows[0].id]);
          }
        } else if (payRows.length === 0 && calc.receivedAmount > 0) {
          await tx.execute(
            `INSERT INTO document_payments (
              id, business_id, document_id, amount, payment_date, payment_mode, reference_no, notes, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, '', 'Initial payment on document creation', ?)`,
            [crypto.randomUUID(), biz.id, existing.id, calc.receivedAmount, d.issueDate, d.paymentMode, now],
          );
        } else if (payRows.length === 1 && payRows[0].notes === 'Initial payment on document creation') {
          if (calc.receivedAmount > 0) {
            await tx.execute(
              'UPDATE document_payments SET amount = ?, payment_date = ?, payment_mode = ? WHERE id = ?',
              [calc.receivedAmount, d.issueDate, d.paymentMode, payRows[0].id],
            );
          } else {
            await tx.execute('DELETE FROM document_payments WHERE id = ?', [payRows[0].id]);
          }
        }

        if (!d.isDraft && status !== 'CANCELLED') {
          await applyStockDelta(tx, biz.id, calc.lines, newMeta.stockSign);
        }
      });

      const updated = await fetchFullDocument(db, biz.id, existing.id);
      res.json({ document: updated });
    } catch (err) {
      if (isUniqueConstraintError(err)) {
        res.status(409).json({ error: 'A document with this number already exists' });
        return;
      }
      next(err);
    }
  });

  router.post('/:documentId/convert-to-invoice', async (req: AuthedRequest, res, next) => {
    try {
      const bizRow = await assertBusinessOwnership(db, req.params.businessId, req.user!.id);
      if (!bizRow) {
        res.status(404).json({ error: 'Business not found' });
        return;
      }

      const sourceDoc = await fetchFullDocument(db, req.params.businessId, req.params.documentId);
      if (!sourceDoc) {
        res.status(404).json({ error: 'Document not found' });
        return;
      }
      if (!CONVERTIBLE_DOC_TYPES.has(sourceDoc.documentType)) {
        res.status(400).json({
          error: 'Only Estimates, Sale Orders, or Delivery Challans can be converted to Tax Invoice',
        });
        return;
      }
      if (sourceDoc.status === 'CONVERTED') {
        res.status(400).json({ error: 'This document has already been converted to an invoice' });
        return;
      }
      if (sourceDoc.status === 'DRAFT' || sourceDoc.status === 'CANCELLED') {
        res.status(400).json({ error: 'Draft or cancelled documents cannot be converted to invoice' });
        return;
      }

      const biz = mapBusinessRow(bizRow);
      const newDocId = crypto.randomUUID();
      const now = new Date().toISOString();
      const today = now.slice(0, 10);

      await db.transaction(async (tx) => {
        const freshBizRow = await tx.queryOne('SELECT * FROM businesses WHERE id = ?', [biz.id]);
        const freshBiz = mapBusinessRow(freshBizRow!);
        const invNumber = formatSequentialNumber(
          freshBiz.invoicePrefix,
          freshBiz.nextInvoiceNumber,
        );

        await tx.execute(
          'UPDATE businesses SET next_invoice_number = ?, updated_at = ? WHERE id = ?',
          [freshBiz.nextInvoiceNumber + 1, now, biz.id],
        );

        await tx.execute(
          `INSERT INTO documents (
            id, business_id, document_type, sale_mode, document_number, issue_date, due_date, valid_until,
            party_id, party_name, party_phone, party_email, party_gstin,
            party_billing_address, party_shipping_address, place_of_supply_code, place_of_supply_name,
            supply_type, reverse_charge, po_number, eway_bill_number, vehicle_number,
            reference_document_id, reference_document_number, reference_document_date, reason,
            converted_to_document_id, converted_to_document_number, status, payment_mode,
            invoice_discount_percent, invoice_discount_amount, additional_charges_label,
            additional_charges_amount, additional_charges_gst_rate, auto_round_off,
            sub_total_taxable, total_discount, total_cgst, total_sgst, total_igst, total_cess,
            total_tax_amount, round_off, grand_total, received_amount, balance_due,
            amount_in_words, notes, terms_and_conditions, hsn_summary_json, created_at, updated_at
          ) VALUES (?, ?, 'TAX_INVOICE', 'CREDIT', ?, ?, ?, '', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, '', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?)`,
          [
            newDocId,
            biz.id,
            invNumber,
            today,
            today,
            sourceDoc.partyId,
            sourceDoc.partyName,
            sourceDoc.partyPhone,
            sourceDoc.partyEmail,
            sourceDoc.partyGstin,
            sourceDoc.partyBillingAddress,
            sourceDoc.partyShippingAddress,
            sourceDoc.placeOfSupplyCode,
            sourceDoc.placeOfSupplyName,
            sourceDoc.supplyType,
            sourceDoc.reverseCharge ? 1 : 0,
            sourceDoc.poNumber,
            sourceDoc.ewayBillNumber,
            sourceDoc.vehicleNumber,
            sourceDoc.id,
            sourceDoc.documentNumber,
            sourceDoc.issueDate,
            `Converted from ${sourceDoc.documentType}`,
            deriveDocumentStatus('TAX_INVOICE', sourceDoc.grandTotal, 0),
            sourceDoc.paymentMode,
            sourceDoc.invoiceDiscountPercent,
            sourceDoc.invoiceDiscountAmount,
            sourceDoc.additionalChargesLabel,
            sourceDoc.additionalChargesAmount,
            sourceDoc.additionalChargesGstRate,
            sourceDoc.autoRoundOff ? 1 : 0,
            sourceDoc.subTotalTaxable,
            sourceDoc.totalDiscount,
            sourceDoc.totalCgst,
            sourceDoc.totalSgst,
            sourceDoc.totalIgst,
            sourceDoc.totalCess,
            sourceDoc.totalTaxAmount,
            sourceDoc.roundOff,
            sourceDoc.grandTotal,
            sourceDoc.grandTotal,
            sourceDoc.amountInWords,
            sourceDoc.notes,
            sourceDoc.termsAndConditions,
            JSON.stringify(sourceDoc.hsnSummary),
            now,
            now,
          ],
        );

        await insertDocumentLines(tx, newDocId, sourceDoc.lines);

        await tx.execute(
          `UPDATE documents
           SET status = 'CONVERTED', converted_to_document_id = ?, converted_to_document_number = ?, updated_at = ?
           WHERE id = ?`,
          [newDocId, invNumber, now, sourceDoc.id],
        );

        if (sourceDoc.documentType !== 'DELIVERY_CHALLAN') {
          await applyStockDelta(tx, biz.id, sourceDoc.lines, -1);
        }
      });

      const createdInvoice = await fetchFullDocument(db, biz.id, newDocId);
      res.status(201).json({ document: createdInvoice });
    } catch (err) {
      if (isUniqueConstraintError(err)) {
        res.status(409).json({ error: 'A document with this invoice number already exists' });
        return;
      }
      next(err);
    }
  });

  router.post('/:documentId/payments', async (req: AuthedRequest, res, next) => {
    try {
      const bizRow = await assertBusinessOwnership(db, req.params.businessId, req.user!.id);
      if (!bizRow) {
        res.status(404).json({ error: 'Business not found' });
        return;
      }

      const doc = await fetchFullDocument(db, req.params.businessId, req.params.documentId);
      if (!doc) {
        res.status(404).json({ error: 'Document not found' });
        return;
      }
      if (NON_PAYMENT_DOC_TYPES.has(doc.documentType)) {
        res.status(400).json({ error: 'Cannot record payment against this document type' });
        return;
      }
      if (doc.status === 'DRAFT' || doc.status === 'CANCELLED') {
        res.status(400).json({ error: 'Cannot record payment against a draft or cancelled document' });
        return;
      }

      const parsed = paymentInputSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid payment payload' });
        return;
      }

      const d = parsed.data;
      if (d.amount > doc.balanceDue + 0.005) {
        res.status(400).json({
          error: `Payment amount (${round2(d.amount)}) exceeds balance due (${round2(doc.balanceDue)})`,
        });
        return;
      }
      const newReceived = round2(Math.min(doc.grandTotal, doc.receivedAmount + d.amount));
      const newBalance = round2(Math.max(0, doc.grandTotal - newReceived));
      const newStatus = deriveDocumentStatus(
        doc.documentType === 'PURCHASE_BILL' ? 'TAX_INVOICE' : doc.documentType,
        doc.grandTotal,
        newReceived,
      );
      const now = new Date().toISOString();

      await db.transaction(async (tx) => {
        await tx.execute(
          `INSERT INTO document_payments (
            id, business_id, document_id, amount, payment_date, payment_mode, reference_no, notes, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            crypto.randomUUID(),
            req.params.businessId,
            doc.id,
            round2(d.amount),
            d.paymentDate,
            d.paymentMode,
            d.referenceNo,
            d.notes,
            now,
          ],
        );

        await tx.execute(
          `UPDATE documents
           SET received_amount = ?, balance_due = ?, status = ?, updated_at = ?
           WHERE id = ? AND business_id = ?`,
          [newReceived, newBalance, newStatus, now, doc.id, req.params.businessId],
        );
      });

      const updated = await fetchFullDocument(db, req.params.businessId, doc.id);
      res.status(201).json({ document: updated });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/:documentId', async (req: AuthedRequest, res, next) => {
    try {
      const bizRow = await assertBusinessOwnership(db, req.params.businessId, req.user!.id);
      if (!bizRow) {
        res.status(404).json({ error: 'Business not found' });
        return;
      }

      const existing = await fetchFullDocument(db, req.params.businessId, req.params.documentId);
      if (!existing) {
        res.status(404).json({ error: 'Document not found' });
        return;
      }

      const meta = SEQUENCE_META[existing.documentType];

      await db.transaction(async (tx) => {
        if (existing.status !== 'DRAFT' && existing.status !== 'CANCELLED') {
          await applyStockDelta(tx, req.params.businessId, existing.lines, -meta.stockSign);
        }
        await tx.execute('DELETE FROM documents WHERE id = ? AND business_id = ?', [
          existing.id,
          req.params.businessId,
        ]);
      });

      res.json({ deleted: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
