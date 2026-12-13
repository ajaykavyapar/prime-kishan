import crypto from 'node:crypto';
import { Router } from 'express';
import {
  bankAccountInputSchema,
  cashAdjustmentInputSchema,
  chequeInputSchema,
  ChequeStatus,
  deriveDocumentStatus,
  expenseInputSchema,
  loanAccountInputSchema,
  otherIncomeInputSchema,
  partyPaymentVoucherInputSchema,
  round2,
} from '../../../shared/src/index.js';
import { AuthedRequest, assertBusinessOwnership, requireAuth } from '../auth.js';
import type { DbClient, DbQueryExecutor } from '../db.js';
import {
  mapBankAccountRow,
  mapCashAdjustmentRow,
  mapChequeRow,
  mapDocumentLineRow,
  mapDocumentRow,
  mapExpenseRow,
  mapItemRow,
  mapLoanAccountRow,
  mapOtherIncomeRow,
  mapPartyRow,
  mapVoucherRow,
} from '../mappers.js';

async function nextPrefixedSequence(
  db: DbQueryExecutor,
  table: string,
  column: string,
  prefix: string,
  businessId: string,
): Promise<string> {
  const rows = await db.query<Record<string, unknown>>(
    `SELECT ${column} AS code FROM ${table} WHERE business_id = ?`,
    [businessId],
  );
  let maxNum = 0;
  for (const r of rows) {
    const code = String(r.code || '');
    if (code.startsWith(prefix)) {
      const n = Number.parseInt(code.slice(prefix.length), 10);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  return `${prefix}${String(maxNum + 1).padStart(4, '0')}`;
}

export function createOperationsRouter(db: DbClient): Router {
  const router = Router({ mergeParams: true });
  router.use(requireAuth);

  // ---------------- BANK ACCOUNTS & CASH ADJUSTMENTS ----------------
  router.get('/bank-accounts', async (req: AuthedRequest, res, next) => {
    try {
      const biz = await assertBusinessOwnership(db, req.params.businessId, req.user!.id);
      if (!biz) {
        res.status(404).json({ error: 'Business not found' });
        return;
      }

      const [accountRows, docPaymentRows, expenseRows, incomeRows, voucherRows, cashAdjRows] =
        await Promise.all([
          db.query('SELECT * FROM bank_accounts WHERE business_id = ? ORDER BY created_at ASC', [
            req.params.businessId,
          ]),
          db.query<{ document_type: string; payment_mode: string; amount: number }>(
            `SELECT d.document_type, p.payment_mode, p.amount
             FROM document_payments p
             JOIN documents d ON d.id = p.document_id
             WHERE p.business_id = ? AND d.status NOT IN ('DRAFT', 'CANCELLED')`,
            [req.params.businessId],
          ),
          db.query('SELECT payment_mode, total_amount FROM expenses WHERE business_id = ?', [
            req.params.businessId,
          ]),
          db.query('SELECT payment_mode, amount FROM other_incomes WHERE business_id = ?', [
            req.params.businessId,
          ]),
          db.query(
            'SELECT voucher_type, payment_mode, amount, linked_document_id FROM party_payment_vouchers WHERE business_id = ?',
            [req.params.businessId],
          ),
          db.query(
            'SELECT * FROM cash_adjustments WHERE business_id = ? ORDER BY adjustment_date DESC, created_at DESC',
            [req.params.businessId],
          ),
        ]);

      let cashInHand = 0;
      let bankNetDelta = 0;

      for (const p of docPaymentRows) {
        const amt = Number(p.amount ?? 0);
        if (!amt) continue;
        const type = String(p.document_type);
        const mode = String(p.payment_mode);
        const sign =
          type === 'PURCHASE_BILL' || type === 'CREDIT_NOTE'
            ? -1
            : type === 'TAX_INVOICE' || type === 'DEBIT_NOTE'
              ? 1
              : 0;
        if (!sign) continue;
        if (mode === 'CASH') cashInHand = round2(cashInHand + sign * amt);
        else bankNetDelta = round2(bankNetDelta + sign * amt);
      }

      for (const e of expenseRows) {
        const amt = Number(e.total_amount ?? 0);
        if (String(e.payment_mode) === 'CASH') cashInHand = round2(cashInHand - amt);
        else bankNetDelta = round2(bankNetDelta - amt);
      }

      for (const inc of incomeRows) {
        const amt = Number(inc.amount ?? 0);
        if (String(inc.payment_mode) === 'CASH') cashInHand = round2(cashInHand + amt);
        else bankNetDelta = round2(bankNetDelta + amt);
      }

      for (const v of voucherRows) {
        if (v.linked_document_id) continue;
        const amt = Number(v.amount ?? 0);
        const sign = String(v.voucher_type) === 'PAYMENT_IN' ? 1 : -1;
        if (String(v.payment_mode) === 'CASH') cashInHand = round2(cashInHand + sign * amt);
        else bankNetDelta = round2(bankNetDelta + sign * amt);
      }

      const cashAdjustments = cashAdjRows.map(mapCashAdjustmentRow);
      for (const adj of cashAdjustments) {
        cashInHand = round2(
          cashInHand + (adj.adjustmentType === 'ADD' ? adj.amount : -adj.amount),
        );
      }

      const defaultIdx = Math.max(
        0,
        accountRows.findIndex((row) => Boolean(row.is_default)),
      );
      const accounts = accountRows.map((row, idx) => {
        const opening = Number(row.opening_balance ?? 0);
        const balance = idx === defaultIdx ? round2(opening + bankNetDelta) : opening;
        return mapBankAccountRow(row, balance);
      });

      res.json({ cashInHand, bankAccounts: accounts, cashAdjustments });
    } catch (err) {
      next(err);
    }
  });

  router.post('/cash-adjustments', async (req: AuthedRequest, res, next) => {
    try {
      const biz = await assertBusinessOwnership(db, req.params.businessId, req.user!.id);
      if (!biz) {
        res.status(404).json({ error: 'Business not found' });
        return;
      }

      const parsed = cashAdjustmentInputSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid adjustment' });
        return;
      }

      const d = parsed.data;
      const id = crypto.randomUUID();
      const now = new Date().toISOString();

      await db.execute(
        `INSERT INTO cash_adjustments (
          id, business_id, adjustment_type, amount, adjustment_date, description, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [id, req.params.businessId, d.adjustmentType, round2(d.amount), d.adjustmentDate, d.description, now],
      );

      const created = await db.queryOne('SELECT * FROM cash_adjustments WHERE id = ?', [id]);
      res.status(201).json({ cashAdjustment: mapCashAdjustmentRow(created!) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/bank-accounts', async (req: AuthedRequest, res, next) => {
    try {
      const biz = await assertBusinessOwnership(db, req.params.businessId, req.user!.id);
      if (!biz) {
        res.status(404).json({ error: 'Business not found' });
        return;
      }

      const parsed = bankAccountInputSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid bank account' });
        return;
      }

      const d = parsed.data;
      const id = crypto.randomUUID();
      const now = new Date().toISOString();

      await db.execute(
        `INSERT INTO bank_accounts (
          id, business_id, account_name, bank_name, account_number, ifsc_code, upi_id,
          opening_balance, is_default, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          req.params.businessId,
          d.accountName,
          d.bankName,
          d.accountNumber,
          d.ifscCode.toUpperCase(),
          d.upiId,
          d.openingBalance,
          d.isDefault ? 1 : 0,
          now,
          now,
        ],
      );

      const created = await db.queryOne('SELECT * FROM bank_accounts WHERE id = ?', [id]);
      res.status(201).json({ bankAccount: mapBankAccountRow(created!) });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/bank-accounts/:accountId', async (req: AuthedRequest, res, next) => {
    try {
      const biz = await assertBusinessOwnership(db, req.params.businessId, req.user!.id);
      if (!biz) {
        res.status(404).json({ error: 'Business not found' });
        return;
      }

      await db.execute('DELETE FROM bank_accounts WHERE id = ? AND business_id = ?', [
        req.params.accountId,
        req.params.businessId,
      ]);
      res.json({ deleted: true });
    } catch (err) {
      next(err);
    }
  });

  // ---------------- CHEQUES ----------------
  router.get('/cheques', async (req: AuthedRequest, res, next) => {
    try {
      const biz = await assertBusinessOwnership(db, req.params.businessId, req.user!.id);
      if (!biz) {
        res.status(404).json({ error: 'Business not found' });
        return;
      }

      const rows = await db.query(
        'SELECT * FROM cheques WHERE business_id = ? ORDER BY cheque_date DESC, created_at DESC',
        [req.params.businessId],
      );
      res.json({ cheques: rows.map(mapChequeRow) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/cheques', async (req: AuthedRequest, res, next) => {
    try {
      const biz = await assertBusinessOwnership(db, req.params.businessId, req.user!.id);
      if (!biz) {
        res.status(404).json({ error: 'Business not found' });
        return;
      }

      const parsed = chequeInputSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid cheque' });
        return;
      }

      const d = parsed.data;
      const id = crypto.randomUUID();
      const now = new Date().toISOString();

      await db.execute(
        `INSERT INTO cheques (
          id, business_id, direction, cheque_number, cheque_date, party_name,
          bank_name, amount, status, notes, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          req.params.businessId,
          d.direction,
          d.chequeNumber,
          d.chequeDate,
          d.partyName,
          d.bankName,
          round2(d.amount),
          d.status,
          d.notes,
          now,
          now,
        ],
      );

      const created = await db.queryOne('SELECT * FROM cheques WHERE id = ?', [id]);
      res.status(201).json({ cheque: mapChequeRow(created!) });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/cheques/:chequeId', async (req: AuthedRequest, res, next) => {
    try {
      const biz = await assertBusinessOwnership(db, req.params.businessId, req.user!.id);
      if (!biz) {
        res.status(404).json({ error: 'Business not found' });
        return;
      }

      const status = String(req.body?.status || '') as ChequeStatus;
      if (!['PENDING', 'DEPOSITED', 'CLEARED', 'BOUNCED'].includes(status)) {
        res.status(400).json({ error: 'Invalid cheque status' });
        return;
      }

      const existing = await db.queryOne(
        'SELECT id FROM cheques WHERE id = ? AND business_id = ?',
        [req.params.chequeId, req.params.businessId],
      );
      if (!existing) {
        res.status(404).json({ error: 'Cheque not found' });
        return;
      }

      await db.execute(
        'UPDATE cheques SET status = ?, updated_at = ? WHERE id = ? AND business_id = ?',
        [status, new Date().toISOString(), req.params.chequeId, req.params.businessId],
      );
      const updated = await db.queryOne(
        'SELECT * FROM cheques WHERE id = ? AND business_id = ?',
        [req.params.chequeId, req.params.businessId],
      );
      res.json({ cheque: mapChequeRow(updated!) });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/cheques/:chequeId', async (req: AuthedRequest, res, next) => {
    try {
      const biz = await assertBusinessOwnership(db, req.params.businessId, req.user!.id);
      if (!biz) {
        res.status(404).json({ error: 'Business not found' });
        return;
      }
      await db.execute('DELETE FROM cheques WHERE id = ? AND business_id = ?', [
        req.params.chequeId,
        req.params.businessId,
      ]);
      res.json({ deleted: true });
    } catch (err) {
      next(err);
    }
  });

  // ---------------- LOAN ACCOUNTS ----------------
  router.get('/loans', async (req: AuthedRequest, res, next) => {
    try {
      const biz = await assertBusinessOwnership(db, req.params.businessId, req.user!.id);
      if (!biz) {
        res.status(404).json({ error: 'Business not found' });
        return;
      }
      const rows = await db.query(
        'SELECT * FROM loan_accounts WHERE business_id = ? ORDER BY created_at DESC',
        [req.params.businessId],
      );
      res.json({ loans: rows.map(mapLoanAccountRow) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/loans', async (req: AuthedRequest, res, next) => {
    try {
      const biz = await assertBusinessOwnership(db, req.params.businessId, req.user!.id);
      if (!biz) {
        res.status(404).json({ error: 'Business not found' });
        return;
      }
      const parsed = loanAccountInputSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid loan payload' });
        return;
      }
      const d = parsed.data;
      const id = crypto.randomUUID();
      const now = new Date().toISOString();

      await db.execute(
        `INSERT INTO loan_accounts (
          id, business_id, account_name, lender_name, principal_amount,
          interest_rate, paid_amount, start_date, notes, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          req.params.businessId,
          d.accountName,
          d.lenderName,
          round2(d.principalAmount),
          d.interestRate,
          round2(d.paidAmount),
          d.startDate,
          d.notes,
          now,
          now,
        ],
      );

      const created = await db.queryOne('SELECT * FROM loan_accounts WHERE id = ?', [id]);
      res.status(201).json({ loan: mapLoanAccountRow(created!) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/loans/:loanId/repay', async (req: AuthedRequest, res, next) => {
    try {
      const biz = await assertBusinessOwnership(db, req.params.businessId, req.user!.id);
      if (!biz) {
        res.status(404).json({ error: 'Business not found' });
        return;
      }
      const amount = round2(Number(req.body?.amount || 0));
      if (amount <= 0) {
        res.status(400).json({ error: 'Repayment amount must be positive' });
        return;
      }
      const existing = await db.queryOne(
        'SELECT id FROM loan_accounts WHERE id = ? AND business_id = ?',
        [req.params.loanId, req.params.businessId],
      );
      if (!existing) {
        res.status(404).json({ error: 'Loan account not found' });
        return;
      }
      await db.execute(
        'UPDATE loan_accounts SET paid_amount = paid_amount + ?, updated_at = ? WHERE id = ? AND business_id = ?',
        [amount, new Date().toISOString(), req.params.loanId, req.params.businessId],
      );
      const updated = await db.queryOne(
        'SELECT * FROM loan_accounts WHERE id = ? AND business_id = ?',
        [req.params.loanId, req.params.businessId],
      );
      res.json({ loan: mapLoanAccountRow(updated!) });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/loans/:loanId', async (req: AuthedRequest, res, next) => {
    try {
      const biz = await assertBusinessOwnership(db, req.params.businessId, req.user!.id);
      if (!biz) {
        res.status(404).json({ error: 'Business not found' });
        return;
      }
      await db.execute('DELETE FROM loan_accounts WHERE id = ? AND business_id = ?', [
        req.params.loanId,
        req.params.businessId,
      ]);
      res.json({ deleted: true });
    } catch (err) {
      next(err);
    }
  });

  // ---------------- EXPENSES ----------------
  router.get('/expenses', async (req: AuthedRequest, res, next) => {
    try {
      const biz = await assertBusinessOwnership(db, req.params.businessId, req.user!.id);
      if (!biz) {
        res.status(404).json({ error: 'Business not found' });
        return;
      }

      const rows = await db.query(
        'SELECT * FROM expenses WHERE business_id = ? ORDER BY expense_date DESC, created_at DESC',
        [req.params.businessId],
      );
      res.json({ expenses: rows.map(mapExpenseRow) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/expenses', async (req: AuthedRequest, res, next) => {
    try {
      const biz = await assertBusinessOwnership(db, req.params.businessId, req.user!.id);
      if (!biz) {
        res.status(404).json({ error: 'Business not found' });
        return;
      }

      const parsed = expenseInputSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid expense' });
        return;
      }

      const d = parsed.data;
      const expNo =
        d.expenseNumber?.trim() ||
        (await nextPrefixedSequence(db, 'expenses', 'expense_number', 'EXP-', req.params.businessId));
      const gstAmount = round2((d.amount * d.gstRate) / 100);
      const totalAmount = round2(d.amount + gstAmount);
      const id = crypto.randomUUID();
      const now = new Date().toISOString();

      await db.execute(
        `INSERT INTO expenses (
          id, business_id, expense_number, category, expense_date, party_name,
          payment_mode, amount, gst_rate, gst_amount, total_amount, notes, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          req.params.businessId,
          expNo,
          d.category,
          d.expenseDate,
          d.partyName,
          d.paymentMode,
          round2(d.amount),
          d.gstRate,
          gstAmount,
          totalAmount,
          d.notes,
          now,
          now,
        ],
      );

      const created = await db.queryOne('SELECT * FROM expenses WHERE id = ?', [id]);
      res.status(201).json({ expense: mapExpenseRow(created!) });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/expenses/:expenseId', async (req: AuthedRequest, res, next) => {
    try {
      const biz = await assertBusinessOwnership(db, req.params.businessId, req.user!.id);
      if (!biz) {
        res.status(404).json({ error: 'Business not found' });
        return;
      }

      await db.execute('DELETE FROM expenses WHERE id = ? AND business_id = ?', [
        req.params.expenseId,
        req.params.businessId,
      ]);
      res.json({ deleted: true });
    } catch (err) {
      next(err);
    }
  });

  // ---------------- OTHER INCOME ----------------
  router.get('/other-incomes', async (req: AuthedRequest, res, next) => {
    try {
      const biz = await assertBusinessOwnership(db, req.params.businessId, req.user!.id);
      if (!biz) {
        res.status(404).json({ error: 'Business not found' });
        return;
      }
      const rows = await db.query(
        'SELECT * FROM other_incomes WHERE business_id = ? ORDER BY income_date DESC, created_at DESC',
        [req.params.businessId],
      );
      res.json({ otherIncomes: rows.map(mapOtherIncomeRow) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/other-incomes', async (req: AuthedRequest, res, next) => {
    try {
      const biz = await assertBusinessOwnership(db, req.params.businessId, req.user!.id);
      if (!biz) {
        res.status(404).json({ error: 'Business not found' });
        return;
      }
      const parsed = otherIncomeInputSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid income payload' });
        return;
      }
      const d = parsed.data;
      const incNo =
        d.incomeNumber?.trim() ||
        (await nextPrefixedSequence(db, 'other_incomes', 'income_number', 'INC-', req.params.businessId));
      const id = crypto.randomUUID();
      const now = new Date().toISOString();

      await db.execute(
        `INSERT INTO other_incomes (
          id, business_id, income_number, category, income_date, party_name,
          payment_mode, amount, notes, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          req.params.businessId,
          incNo,
          d.category,
          d.incomeDate,
          d.partyName,
          d.paymentMode,
          round2(d.amount),
          d.notes,
          now,
        ],
      );

      const created = await db.queryOne('SELECT * FROM other_incomes WHERE id = ?', [id]);
      res.status(201).json({ otherIncome: mapOtherIncomeRow(created!) });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/other-incomes/:incomeId', async (req: AuthedRequest, res, next) => {
    try {
      const biz = await assertBusinessOwnership(db, req.params.businessId, req.user!.id);
      if (!biz) {
        res.status(404).json({ error: 'Business not found' });
        return;
      }
      await db.execute('DELETE FROM other_incomes WHERE id = ? AND business_id = ?', [
        req.params.incomeId,
        req.params.businessId,
      ]);
      res.json({ deleted: true });
    } catch (err) {
      next(err);
    }
  });

  // ---------------- PAYMENT IN / PAYMENT OUT VOUCHERS ----------------
  router.get('/vouchers', async (req: AuthedRequest, res, next) => {
    try {
      const biz = await assertBusinessOwnership(db, req.params.businessId, req.user!.id);
      if (!biz) {
        res.status(404).json({ error: 'Business not found' });
        return;
      }

      const type = typeof req.query.type === 'string' ? req.query.type : '';
      const rows = await db.query(
        'SELECT * FROM party_payment_vouchers WHERE business_id = ? ORDER BY payment_date DESC, created_at DESC',
        [req.params.businessId],
      );
      const mapped = rows
        .map(mapVoucherRow)
        .filter((v) => !type || v.voucherType === type);
      res.json({ vouchers: mapped });
    } catch (err) {
      next(err);
    }
  });

  router.post('/vouchers', async (req: AuthedRequest, res, next) => {
    try {
      const biz = await assertBusinessOwnership(db, req.params.businessId, req.user!.id);
      if (!biz) {
        res.status(404).json({ error: 'Business not found' });
        return;
      }

      const parsed = partyPaymentVoucherInputSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid voucher' });
        return;
      }

      const d = parsed.data;
      if (d.partyId) {
        const partyExists = await db.queryOne(
          'SELECT id FROM parties WHERE id = ? AND business_id = ?',
          [d.partyId, req.params.businessId],
        );
        if (!partyExists) {
          res.status(400).json({ error: 'Selected party does not belong to this business' });
          return;
        }
      }

      const prefix = d.voucherType === 'PAYMENT_IN' ? 'PIN-' : 'POUT-';
      const receiptNo =
        d.receiptNumber?.trim() ||
        (await nextPrefixedSequence(
          db,
          'party_payment_vouchers',
          'receipt_number',
          prefix,
          req.params.businessId,
        ));
      const id = crypto.randomUUID();
      const now = new Date().toISOString();

      try {
        await db.transaction(async (tx) => {
          let linkedDocNumber = '';
          if (d.linkedDocumentId) {
            const docRow = await tx.queryOne(
              'SELECT * FROM documents WHERE id = ? AND business_id = ?',
              [d.linkedDocumentId, req.params.businessId],
            );
            if (!docRow) {
              const e = new Error('Linked document not found') as Error & { status?: number };
              e.status = 404;
              throw e;
            }
            const doc = mapDocumentRow(docRow);
            if (
              ['ESTIMATE', 'SALE_ORDER', 'DELIVERY_CHALLAN'].includes(doc.documentType) ||
              doc.status === 'DRAFT' ||
              doc.status === 'CANCELLED'
            ) {
              const e = new Error('Cannot link payment voucher to this document type or status') as Error & {
                status?: number;
              };
              e.status = 400;
              throw e;
            }
            const validDirection =
              (d.voucherType === 'PAYMENT_IN' &&
                (doc.documentType === 'TAX_INVOICE' || doc.documentType === 'DEBIT_NOTE')) ||
              (d.voucherType === 'PAYMENT_OUT' &&
                (doc.documentType === 'PURCHASE_BILL' || doc.documentType === 'CREDIT_NOTE'));
            if (!validDirection) {
              const e = new Error('Voucher type does not match linked document type') as Error & {
                status?: number;
              };
              e.status = 400;
              throw e;
            }
            if (d.amount > doc.balanceDue + 0.005) {
              const e = new Error(
                `Voucher amount (${round2(d.amount)}) exceeds document balance due (${round2(doc.balanceDue)})`,
              ) as Error & { status?: number };
              e.status = 400;
              throw e;
            }

            linkedDocNumber = doc.documentNumber;
            const newReceived = round2(Math.min(doc.grandTotal, doc.receivedAmount + d.amount));
            const newBalance = round2(Math.max(0, doc.grandTotal - newReceived));
            const newStatus = deriveDocumentStatus(
              doc.documentType === 'PURCHASE_BILL' ? 'TAX_INVOICE' : doc.documentType,
              doc.grandTotal,
              newReceived,
            );

            await tx.execute(
              `INSERT INTO document_payments (
                id, business_id, document_id, amount, payment_date, payment_mode, reference_no, notes, voucher_id, created_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
              [
                crypto.randomUUID(),
                req.params.businessId,
                doc.id,
                round2(d.amount),
                d.paymentDate,
                d.paymentMode,
                d.referenceNo,
                d.notes || `Voucher ${receiptNo}`,
                id,
                now,
              ],
            );

            await tx.execute(
              'UPDATE documents SET received_amount = ?, balance_due = ?, status = ?, updated_at = ? WHERE id = ? AND business_id = ?',
              [newReceived, newBalance, newStatus, now, doc.id, req.params.businessId],
            );
          }

          await tx.execute(
            `INSERT INTO party_payment_vouchers (
              id, business_id, voucher_type, receipt_number, party_id, party_name,
              payment_date, payment_mode, amount, reference_no,
              linked_document_id, linked_document_number, notes, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              id,
              req.params.businessId,
              d.voucherType,
              receiptNo,
              d.partyId || null,
              d.partyName,
              d.paymentDate,
              d.paymentMode,
              round2(d.amount),
              d.referenceNo,
              d.linkedDocumentId || null,
              linkedDocNumber,
              d.notes,
              now,
            ],
          );
        });
      } catch (err) {
        const status = (err as { status?: number })?.status;
        if (status && status < 500) {
          res.status(status).json({ error: (err as Error).message });
          return;
        }
        throw err;
      }

      const created = await db.queryOne('SELECT * FROM party_payment_vouchers WHERE id = ?', [id]);
      res.status(201).json({ voucher: mapVoucherRow(created!) });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/vouchers/:voucherId', async (req: AuthedRequest, res, next) => {
    try {
      const biz = await assertBusinessOwnership(db, req.params.businessId, req.user!.id);
      if (!biz) {
        res.status(404).json({ error: 'Business not found' });
        return;
      }

      await db.transaction(async (tx) => {
        const voucherRow = await tx.queryOne(
          'SELECT * FROM party_payment_vouchers WHERE id = ? AND business_id = ?',
          [req.params.voucherId, req.params.businessId],
        );
        if (!voucherRow) return;
        const voucher = mapVoucherRow(voucherRow);

        await tx.execute(
          'DELETE FROM document_payments WHERE voucher_id = ? AND business_id = ?',
          [voucher.id, req.params.businessId],
        );

        if (voucher.linkedDocumentId) {
          const docRow = await tx.queryOne(
            'SELECT * FROM documents WHERE id = ? AND business_id = ?',
            [voucher.linkedDocumentId, req.params.businessId],
          );
          if (docRow) {
            const doc = mapDocumentRow(docRow);
            const sumRow = await tx.queryOne<{ total: number }>(
              'SELECT COALESCE(SUM(amount), 0) AS total FROM document_payments WHERE document_id = ? AND business_id = ?',
              [doc.id, req.params.businessId],
            );
            let nextReceived = round2(Number(sumRow?.total || 0));
            // Legacy fallback if document_payment was created before voucher_id existed
            if (nextReceived >= doc.receivedAmount && doc.receivedAmount >= voucher.amount) {
              nextReceived = round2(Math.max(0, doc.receivedAmount - voucher.amount));
            }
            nextReceived = round2(Math.min(doc.grandTotal, nextReceived));
            const nextBalance = round2(Math.max(0, doc.grandTotal - nextReceived));
            const nextStatus =
              doc.status === 'DRAFT' || doc.status === 'CANCELLED' || doc.status === 'CONVERTED'
                ? doc.status
                : deriveDocumentStatus(
                    doc.documentType === 'PURCHASE_BILL' ? 'TAX_INVOICE' : doc.documentType,
                    doc.grandTotal,
                    nextReceived,
                  );
            await tx.execute(
              'UPDATE documents SET received_amount = ?, balance_due = ?, status = ?, updated_at = ? WHERE id = ? AND business_id = ?',
              [nextReceived, nextBalance, nextStatus, new Date().toISOString(), doc.id, req.params.businessId],
            );
          }
        }

        await tx.execute('DELETE FROM party_payment_vouchers WHERE id = ? AND business_id = ?', [
          req.params.voucherId,
          req.params.businessId,
        ]);
      });
      res.json({ deleted: true });
    } catch (err) {
      next(err);
    }
  });

  // ---------------- FULL VYAPAR REPORTS SUITE ----------------
  router.get('/reports', async (req: AuthedRequest, res, next) => {
    try {
      const biz = await assertBusinessOwnership(db, req.params.businessId, req.user!.id);
      if (!biz) {
        res.status(404).json({ error: 'Business not found' });
        return;
      }

      const from = typeof req.query.from === 'string' ? req.query.from : '';
      const to = typeof req.query.to === 'string' ? req.query.to : '';

      const [
        docRows,
        lineRows,
        itemRows,
        partyRows,
        expenseRows,
        incomeRows,
        voucherRows,
        bankRows,
        loanRows,
        cashAdjRows,
      ] = await Promise.all([
        db.query(
          'SELECT * FROM documents WHERE business_id = ? ORDER BY issue_date DESC, created_at DESC',
          [req.params.businessId],
        ),
        db.query(
          `SELECT l.* FROM document_lines l
           JOIN documents d ON d.id = l.document_id
           WHERE d.business_id = ?`,
          [req.params.businessId],
        ),
        db.query('SELECT * FROM items WHERE business_id = ? ORDER BY name ASC', [
          req.params.businessId,
        ]),
        db.query('SELECT * FROM parties WHERE business_id = ? ORDER BY name ASC', [
          req.params.businessId,
        ]),
        db.query(
          'SELECT * FROM expenses WHERE business_id = ? ORDER BY expense_date DESC',
          [req.params.businessId],
        ),
        db.query(
          'SELECT * FROM other_incomes WHERE business_id = ? ORDER BY income_date DESC',
          [req.params.businessId],
        ),
        db.query(
          'SELECT * FROM party_payment_vouchers WHERE business_id = ? ORDER BY payment_date DESC',
          [req.params.businessId],
        ),
        db.query('SELECT * FROM bank_accounts WHERE business_id = ?', [req.params.businessId]),
        db.query('SELECT * FROM loan_accounts WHERE business_id = ?', [req.params.businessId]),
        db.query('SELECT * FROM cash_adjustments WHERE business_id = ?', [req.params.businessId]),
      ]);

      const inRange = (dt: string) => {
        if (from && dt < from) return false;
        if (to && dt > to) return false;
        return true;
      };

      const allActiveDocs = docRows
        .map((r) => mapDocumentRow(r))
        .filter((d) => d.status !== 'DRAFT' && d.status !== 'CANCELLED');
      const docs = allActiveDocs.filter((d) => inRange(d.issueDate));
      const allExpenses = expenseRows.map(mapExpenseRow);
      const expenses = allExpenses.filter((e) => inRange(e.expenseDate));
      const allOtherIncomes = incomeRows.map(mapOtherIncomeRow);
      const otherIncomes = allOtherIncomes.filter((i) => inRange(i.incomeDate));
      const allVouchers = voucherRows.map(mapVoucherRow);
      const vouchers = allVouchers.filter((v) => inRange(v.paymentDate));
      const cashAdjustments = cashAdjRows.map(mapCashAdjustmentRow);
      const items = itemRows.map(mapItemRow);
      const parties = partyRows.map(mapPartyRow);
      const loans = loanRows.map(mapLoanAccountRow);

      const itemCostMap = new Map(items.map((it) => [it.id, it.purchasePrice]));
      const linesByDoc = new Map<string, ReturnType<typeof mapDocumentLineRow>[]>();
      for (const lr of lineRows) {
        const docId = String(lr.document_id);
        const mappedLine = mapDocumentLineRow(lr);
        const list = linesByDoc.get(docId) || [];
        list.push(mappedLine);
        linesByDoc.set(docId, list);
      }

      // GSTR-1
      const salesDocs = docs.filter(
        (d) =>
          d.documentType === 'TAX_INVOICE' ||
          d.documentType === 'CREDIT_NOTE' ||
          d.documentType === 'DEBIT_NOTE',
      );
      const b2b = salesDocs.filter((d) => d.documentType === 'TAX_INVOICE' && Boolean(d.partyGstin));
      const b2cl = salesDocs.filter(
        (d) =>
          d.documentType === 'TAX_INVOICE' &&
          !d.partyGstin &&
          d.supplyType === 'INTER_STATE' &&
          d.grandTotal > 250000,
      );
      const b2cs = salesDocs.filter(
        (d) =>
          d.documentType === 'TAX_INVOICE' &&
          !d.partyGstin &&
          !(d.supplyType === 'INTER_STATE' && d.grandTotal > 250000),
      );
      const cdnr = salesDocs.filter(
        (d) => d.documentType === 'CREDIT_NOTE' || d.documentType === 'DEBIT_NOTE',
      );

      const hsnAggMap = new Map<
        string,
        {
          hsnSac: string;
          gstRate: number;
          quantity: number;
          taxableAmount: number;
          cgstAmount: number;
          sgstAmount: number;
          igstAmount: number;
          totalTaxAmount: number;
        }
      >();
      for (const doc of salesDocs) {
        const sign = doc.documentType === 'CREDIT_NOTE' ? -1 : 1;
        for (const h of doc.hsnSummary) {
          const key = `${h.hsnSac}|${h.gstRate}`;
          const cur = hsnAggMap.get(key) || {
            hsnSac: h.hsnSac,
            gstRate: h.gstRate,
            quantity: 0,
            taxableAmount: 0,
            cgstAmount: 0,
            sgstAmount: 0,
            igstAmount: 0,
            totalTaxAmount: 0,
          };
          cur.quantity = round2(cur.quantity + sign * h.quantity);
          cur.taxableAmount = round2(cur.taxableAmount + sign * h.taxableAmount);
          cur.cgstAmount = round2(cur.cgstAmount + sign * h.cgstAmount);
          cur.sgstAmount = round2(cur.sgstAmount + sign * h.sgstAmount);
          cur.igstAmount = round2(cur.igstAmount + sign * h.igstAmount);
          cur.totalTaxAmount = round2(cur.totalTaxAmount + sign * h.totalTaxAmount);
          hsnAggMap.set(key, cur);
        }
      }

      // GSTR-3B
      let outwardTaxable = 0;
      let outwardCgst = 0;
      let outwardSgst = 0;
      let outwardIgst = 0;
      let outwardCess = 0;
      for (const d of salesDocs) {
        const sign = d.documentType === 'CREDIT_NOTE' ? -1 : 1;
        outwardTaxable = round2(outwardTaxable + sign * d.subTotalTaxable);
        outwardCgst = round2(outwardCgst + sign * d.totalCgst);
        outwardSgst = round2(outwardSgst + sign * d.totalSgst);
        outwardIgst = round2(outwardIgst + sign * d.totalIgst);
        outwardCess = round2(outwardCess + sign * d.totalCess);
      }

      const purchaseDocs = docs.filter((d) => d.documentType === 'PURCHASE_BILL');
      let itcTaxable = 0;
      let itcCgst = 0;
      let itcSgst = 0;
      let itcIgst = 0;
      for (const p of purchaseDocs) {
        itcTaxable = round2(itcTaxable + p.subTotalTaxable);
        itcCgst = round2(itcCgst + p.totalCgst);
        itcSgst = round2(itcSgst + p.totalSgst);
        itcIgst = round2(itcIgst + p.totalIgst);
      }
      for (const e of expenses) {
        if (e.gstAmount > 0) {
          itcTaxable = round2(itcTaxable + e.amount);
          const halfCgst = round2(e.gstAmount / 2);
          const halfSgst = round2(e.gstAmount - halfCgst);
          itcCgst = round2(itcCgst + halfCgst);
          itcSgst = round2(itcSgst + halfSgst);
        }
      }

      // Bill-Wise Profit & Item-Wise Sale (includes TAX_INVOICE, DEBIT_NOTE, CREDIT_NOTE returns)
      const itemSalesMap = new Map<
        string,
        { name: string; hsnSac: string; unit: string; qtySold: number; salesValue: number; costValue: number; profit: number }
      >();
      const billWiseProfit = docs
        .filter(
          (d) =>
            d.documentType === 'TAX_INVOICE' ||
            d.documentType === 'CREDIT_NOTE' ||
            d.documentType === 'DEBIT_NOTE',
        )
        .map((inv) => {
          const sign = inv.documentType === 'CREDIT_NOTE' ? -1 : 1;
          const docLines = linesByDoc.get(inv.id) || [];
          let estimatedCost = 0;
          for (const ln of docLines) {
            const unitCost = ln.itemId ? itemCostMap.get(ln.itemId) || 0 : 0;
            const lineCost = round2(sign * unitCost * ln.quantity);
            estimatedCost = round2(estimatedCost + lineCost);

            const key = ln.itemId || ln.name;
            const cur = itemSalesMap.get(key) || {
              name: ln.name,
              hsnSac: ln.hsnSac || '',
              unit: ln.unit,
              qtySold: 0,
              salesValue: 0,
              costValue: 0,
              profit: 0,
            };
            cur.qtySold = round2(cur.qtySold + sign * ln.quantity);
            cur.salesValue = round2(cur.salesValue + sign * ln.taxableAmount);
            cur.costValue = round2(cur.costValue + lineCost);
            cur.profit = round2(cur.salesValue - cur.costValue);
            itemSalesMap.set(key, cur);
          }
          const netSaleAmt = round2(sign * inv.subTotalTaxable);
          return {
            id: inv.id,
            documentNumber: inv.documentNumber,
            issueDate: inv.issueDate,
            partyName: inv.partyName,
            saleAmount: netSaleAmt,
            estimatedCost,
            profit: round2(netSaleAmt - estimatedCost),
          };
        });

      const totalSalesNet = round2(
        salesDocs.reduce(
          (acc, d) => acc + (d.documentType === 'CREDIT_NOTE' ? -d.subTotalTaxable : d.subTotalTaxable),
          0,
        ),
      );
      const totalPurchasesNet = round2(
        purchaseDocs.reduce((acc, d) => acc + d.subTotalTaxable, 0),
      );
      const totalExpensesNet = round2(expenses.reduce((acc, e) => acc + e.amount, 0));
      const totalOtherIncomeNet = round2(otherIncomes.reduce((acc, i) => acc + i.amount, 0));
      const grossProfit = round2(totalSalesNet - totalPurchasesNet);
      const netProfit = round2(grossProfit + totalOtherIncomeNet - totalExpensesNet);

      // Party Summary (live receivables/payables across ALL active docs + opening balance + unlinked vouchers)
      const partySummary = parties.map((p) => {
        const pRangeDocs = docs.filter((d) => d.partyId === p.id);
        const pAllDocs = allActiveDocs.filter((d) => d.partyId === p.id);
        const pUnlinkedVouchers = allVouchers.filter((v) => v.partyId === p.id && !v.linkedDocumentId);
        const billed = round2(
          pRangeDocs
            .filter((d) => d.documentType === 'TAX_INVOICE' || d.documentType === 'DEBIT_NOTE')
            .reduce((a, d) => a + d.grandTotal, 0) -
            pRangeDocs
              .filter((d) => d.documentType === 'CREDIT_NOTE')
              .reduce((a, d) => a + d.grandTotal, 0),
        );
        const rawRec = pAllDocs
          .filter(
            (d) =>
              (d.documentType === 'TAX_INVOICE' || d.documentType === 'DEBIT_NOTE') &&
              (d.status === 'UNPAID' || d.status === 'PARTIAL'),
          )
          .reduce((a, d) => a + d.balanceDue, 0);
        const rawPay = pAllDocs
          .filter(
            (d) =>
              d.documentType === 'PURCHASE_BILL' &&
              (d.status === 'UNPAID' || d.status === 'PARTIAL'),
          )
          .reduce((a, d) => a + d.balanceDue, 0);
        const creditDue = pAllDocs
          .filter(
            (d) =>
              d.documentType === 'CREDIT_NOTE' &&
              (d.status === 'UNPAID' || d.status === 'PARTIAL'),
          )
          .reduce((a, d) => a + d.balanceDue, 0);
        const paidInUnlinked = pUnlinkedVouchers
          .filter((v) => v.voucherType === 'PAYMENT_IN')
          .reduce((a, v) => a + v.amount, 0);
        const paidOutUnlinked = pUnlinkedVouchers
          .filter((v) => v.voucherType === 'PAYMENT_OUT')
          .reduce((a, v) => a + v.amount, 0);
        const openRec = p.openingBalance > 0 ? p.openingBalance : 0;
        const openPay = p.openingBalance < 0 ? Math.abs(p.openingBalance) : 0;

        return {
          id: p.id,
          name: p.name,
          partyType: p.partyType,
          gstin: p.gstin,
          phone: p.phone,
          totalBilled: billed,
          receivable: round2(Math.max(0, rawRec + openRec - creditDue - paidInUnlinked)),
          payable: round2(Math.max(0, rawPay + openPay - paidOutUnlinked)),
        };
      });

      const stockItems = items.map((it) => ({
        ...it,
        stockValue: round2(
          Math.max(0, it.stockQty) * (it.purchasePrice > 0 ? it.purchasePrice : it.salePrice),
        ),
      }));

      const totalStockValuation = round2(stockItems.reduce((a, s) => a + s.stockValue, 0));
      const totalReceivables = round2(partySummary.reduce((a, p) => a + p.receivable, 0));
      const totalPayables = round2(partySummary.reduce((a, p) => a + p.payable, 0));
      const totalBankOpening = round2(
        bankRows.reduce((a, b) => a + Number(b.opening_balance ?? 0), 0),
      );
      const totalLoans = round2(loans.reduce((a, l) => a + l.currentBalance, 0));

      const dayBook = [
        ...docs.map((d) => ({
          id: d.id,
          date: d.issueDate,
          type: d.documentType,
          refNo: d.documentNumber,
          partyName: d.partyName,
          total: d.grandTotal,
          moneyIn:
            d.documentType === 'TAX_INVOICE' || d.documentType === 'DEBIT_NOTE'
              ? d.receivedAmount
              : 0,
          moneyOut:
            d.documentType === 'PURCHASE_BILL' || d.documentType === 'CREDIT_NOTE'
              ? d.receivedAmount
              : 0,
          status: d.status,
        })),
        ...expenses.map((e) => ({
          id: e.id,
          date: e.expenseDate,
          type: 'EXPENSE',
          refNo: e.expenseNumber,
          partyName: `${e.category}${e.partyName ? ` — ${e.partyName}` : ''}`,
          total: e.totalAmount,
          moneyIn: 0,
          moneyOut: e.totalAmount,
          status: 'PAID',
        })),
        ...otherIncomes.map((inc) => ({
          id: inc.id,
          date: inc.incomeDate,
          type: 'OTHER_INCOME',
          refNo: inc.incomeNumber,
          partyName: `${inc.category}${inc.partyName ? ` — ${inc.partyName}` : ''}`,
          total: inc.amount,
          moneyIn: inc.amount,
          moneyOut: 0,
          status: 'PAID',
        })),
        ...vouchers
          .filter((v) => !v.linkedDocumentId)
          .map((v) => ({
            id: v.id,
            date: v.paymentDate,
            type: v.voucherType,
            refNo: v.receiptNumber,
            partyName: v.partyName,
            total: v.amount,
            moneyIn: v.voucherType === 'PAYMENT_IN' ? v.amount : 0,
            moneyOut: v.voucherType === 'PAYMENT_OUT' ? v.amount : 0,
            status: 'PAID',
          })),
      ].sort((a, b) => b.date.localeCompare(a.date));

      const totalCashInflow = round2(dayBook.reduce((a, r) => a + r.moneyIn, 0));
      const totalCashOutflow = round2(dayBook.reduce((a, r) => a + r.moneyOut, 0));

      // Live Balance Sheet Cash & Bank across all time + cash adjustments (independent of report date filter)
      const allTimeCashIn = round2(
        allActiveDocs.reduce(
          (a, d) =>
            a +
            (d.documentType === 'TAX_INVOICE' || d.documentType === 'DEBIT_NOTE'
              ? d.receivedAmount
              : 0),
          0,
        ) +
          allOtherIncomes.reduce((a, i) => a + i.amount, 0) +
          allVouchers
            .filter((v) => !v.linkedDocumentId && v.voucherType === 'PAYMENT_IN')
            .reduce((a, v) => a + v.amount, 0) +
          cashAdjustments
            .filter((c) => c.adjustmentType === 'ADD')
            .reduce((a, c) => a + c.amount, 0),
      );
      const allTimeCashOut = round2(
        allActiveDocs.reduce(
          (a, d) =>
            a +
            (d.documentType === 'PURCHASE_BILL' || d.documentType === 'CREDIT_NOTE'
              ? d.receivedAmount
              : 0),
          0,
        ) +
          allExpenses.reduce((a, e) => a + e.totalAmount, 0) +
          allVouchers
            .filter((v) => !v.linkedDocumentId && v.voucherType === 'PAYMENT_OUT')
            .reduce((a, v) => a + v.amount, 0) +
          cashAdjustments
            .filter((c) => c.adjustmentType === 'REDUCE')
            .reduce((a, c) => a + c.amount, 0),
      );
      const liveCashAndBank = round2(totalBankOpening + allTimeCashIn - allTimeCashOut);

      res.json({
        gstr1: {
          b2b,
          b2cl,
          b2cs,
          cdnr,
          hsnSummary: Array.from(hsnAggMap.values()),
        },
        gstr3b: {
          outwardTaxable,
          outwardCgst,
          outwardSgst,
          outwardIgst,
          outwardCess,
          outwardTotalTax: round2(outwardCgst + outwardSgst + outwardIgst + outwardCess),
          itcTaxable,
          itcCgst,
          itcSgst,
          itcIgst,
          itcTotalTax: round2(itcCgst + itcSgst + itcIgst),
          netPayableCgst: round2(Math.max(0, outwardCgst - itcCgst)),
          netPayableSgst: round2(Math.max(0, outwardSgst - itcSgst)),
          netPayableIgst: round2(Math.max(0, outwardIgst - itcIgst)),
        },
        pnl: {
          totalSalesNet,
          totalPurchasesNet,
          totalExpensesNet,
          totalOtherIncomeNet,
          grossProfit,
          netProfit,
        },
        billWiseProfit,
        itemWiseSale: Array.from(itemSalesMap.values()),
        partySummary,
        balanceSheet: {
          assets: {
            bankOpeningAndFlow: liveCashAndBank,
            receivables: totalReceivables,
            stockValue: totalStockValuation,
            totalAssets: round2(liveCashAndBank + totalReceivables + totalStockValuation),
          },
          liabilities: {
            payables: totalPayables,
            loans: totalLoans,
            netTaxPayable: round2(
              Math.max(0, outwardCgst - itcCgst) +
                Math.max(0, outwardSgst - itcSgst) +
                Math.max(0, outwardIgst - itcIgst),
            ),
            totalLiabilities: round2(
              totalPayables +
                totalLoans +
                Math.max(0, outwardCgst - itcCgst) +
                Math.max(0, outwardSgst - itcSgst) +
                Math.max(0, outwardIgst - itcIgst),
            ),
          },
        },
        cashFlow: {
          totalInflow: totalCashInflow,
          totalOutflow: totalCashOutflow,
          netCashFlow: round2(totalCashInflow - totalCashOutflow),
        },
        dayBook,
        salesDocs,
        purchaseDocs,
        expenses,
        stockItems,
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
