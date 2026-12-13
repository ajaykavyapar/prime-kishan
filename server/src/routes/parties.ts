import crypto from 'node:crypto';
import { Router } from 'express';
import { getStateByCode, partyInputSchema, round2, validateGstin } from '../../../shared/src/index.js';
import { AuthedRequest, assertBusinessOwnership, requireAuth } from '../auth.js';
import type { DbClient } from '../db.js';
import { mapDocumentRow, mapPartyRow, mapVoucherRow } from '../mappers.js';

export function createPartiesRouter(db: DbClient): Router {
  const router = Router({ mergeParams: true });
  router.use(requireAuth);

  router.get('/', async (req: AuthedRequest, res, next) => {
    try {
      const biz = await assertBusinessOwnership(db, req.params.businessId, req.user!.id);
      if (!biz) {
        res.status(404).json({ error: 'Business not found' });
        return;
      }

      const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
      const rows = await db.query(
        'SELECT * FROM parties WHERE business_id = ? ORDER BY name ASC',
        [req.params.businessId],
      );

      const balanceRows = await db.query<{
        party_id: string;
        total_billed: number;
        total_receivable: number;
        total_payable: number;
        credit_note_due: number;
      }>(
        `SELECT party_id,
          COALESCE(SUM(CASE WHEN document_type IN ('TAX_INVOICE', 'DEBIT_NOTE') AND status NOT IN ('CANCELLED', 'DRAFT') THEN grand_total WHEN document_type = 'CREDIT_NOTE' AND status NOT IN ('CANCELLED', 'DRAFT') THEN -grand_total ELSE 0 END), 0) AS total_billed,
          COALESCE(SUM(CASE WHEN document_type IN ('TAX_INVOICE', 'DEBIT_NOTE') AND status IN ('UNPAID', 'PARTIAL') THEN balance_due ELSE 0 END), 0) AS total_receivable,
          COALESCE(SUM(CASE WHEN document_type = 'PURCHASE_BILL' AND status IN ('UNPAID', 'PARTIAL') THEN balance_due ELSE 0 END), 0) AS total_payable,
          COALESCE(SUM(CASE WHEN document_type = 'CREDIT_NOTE' AND status IN ('UNPAID', 'PARTIAL') THEN balance_due ELSE 0 END), 0) AS credit_note_due
        FROM documents
        WHERE business_id = ? AND party_id IS NOT NULL
        GROUP BY party_id`,
        [req.params.businessId],
      );

      const unlinkedVoucherRows = await db.query<{
        party_id: string;
        voucher_type: string;
        total_amount: number;
      }>(
        `SELECT party_id, voucher_type, COALESCE(SUM(amount), 0) AS total_amount
         FROM party_payment_vouchers
         WHERE business_id = ? AND party_id IS NOT NULL AND (linked_document_id IS NULL OR linked_document_id = '')
         GROUP BY party_id, voucher_type`,
        [req.params.businessId],
      );

      const voucherAdjMap = new Map<string, { paidIn: number; paidOut: number }>();
      for (const vr of unlinkedVoucherRows) {
        const cur = voucherAdjMap.get(vr.party_id) || { paidIn: 0, paidOut: 0 };
        if (vr.voucher_type === 'PAYMENT_IN') cur.paidIn += Number(vr.total_amount || 0);
        else cur.paidOut += Number(vr.total_amount || 0);
        voucherAdjMap.set(vr.party_id, cur);
      }

      const balanceMap = new Map(
        balanceRows.map((b) => [
          b.party_id,
          {
            totalBilled: round2(Number(b.total_billed || 0)),
            totalReceivable: round2(Number(b.total_receivable || 0)),
            totalPayable: round2(Number(b.total_payable || 0)),
            creditNoteDue: round2(Number(b.credit_note_due || 0)),
          },
        ]),
      );

      const mapped = rows
        .map((row) => {
          const party = mapPartyRow(row);
          const stats = balanceMap.get(party.id) || {
            totalBilled: 0,
            totalReceivable: 0,
            totalPayable: 0,
            creditNoteDue: 0,
          };
          const vAdj = voucherAdjMap.get(party.id) || { paidIn: 0, paidOut: 0 };
          const openingRec = party.openingBalance > 0 ? party.openingBalance : 0;
          const openingPay = party.openingBalance < 0 ? Math.abs(party.openingBalance) : 0;
          const netReceivable = round2(
            Math.max(0, stats.totalReceivable + openingRec - stats.creditNoteDue - vAdj.paidIn),
          );
          const netPayable = round2(Math.max(0, stats.totalPayable + openingPay - vAdj.paidOut));
          return {
            ...party,
            totalBilled: stats.totalBilled,
            currentReceivable: netReceivable,
            currentPayable: netPayable,
          };
        })
        .filter((p) => {
          if (!q) return true;
          return (
            p.name.toLowerCase().includes(q) ||
            p.phone.toLowerCase().includes(q) ||
            p.gstin.toLowerCase().includes(q)
          );
        });

      res.json({ parties: mapped });
    } catch (err) {
      next(err);
    }
  });

  router.post('/import', async (req: AuthedRequest, res, next) => {
    try {
      const biz = await assertBusinessOwnership(db, req.params.businessId, req.user!.id);
      if (!biz) {
        res.status(404).json({ error: 'Business not found' });
        return;
      }

      const rows = Array.isArray(req.body?.parties) ? req.body.parties : [];
      const now = new Date().toISOString();
      let importedCount = 0;

      await db.transaction(async (tx) => {
        for (const raw of rows) {
          const parsed = partyInputSchema.safeParse(raw);
          if (!parsed.success) continue;
          const d = parsed.data;
          const gstinInfo = validateGstin(d.gstin);
          const stateCode = gstinInfo.stateCode || d.stateCode;
          const stateName = getStateByCode(stateCode)?.name || 'Maharashtra';
          await tx.execute(
            `INSERT INTO parties (
              id, business_id, name, party_type, phone, email, gstin, pan,
              state_code, state_name, billing_address, shipping_address,
              opening_balance, credit_limit, notes, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              crypto.randomUUID(),
              req.params.businessId,
              d.name,
              d.partyType,
              d.phone,
              d.email,
              gstinInfo.normalized,
              d.pan || gstinInfo.pan || '',
              stateCode,
              stateName,
              d.billingAddress,
              d.shippingAddress || d.billingAddress,
              d.openingBalance,
              d.creditLimit,
              d.notes,
              now,
              now,
            ],
          );
          importedCount += 1;
        }
      });

      res.status(201).json({ importedCount });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:partyId/ledger', async (req: AuthedRequest, res, next) => {
    try {
      const biz = await assertBusinessOwnership(db, req.params.businessId, req.user!.id);
      if (!biz) {
        res.status(404).json({ error: 'Business not found' });
        return;
      }

      const [docRows, voucherRows] = await Promise.all([
        db.query(
          'SELECT * FROM documents WHERE business_id = ? AND party_id = ? ORDER BY issue_date DESC, created_at DESC',
          [req.params.businessId, req.params.partyId],
        ),
        db.query(
          'SELECT * FROM party_payment_vouchers WHERE business_id = ? AND party_id = ? ORDER BY payment_date DESC, created_at DESC',
          [req.params.businessId, req.params.partyId],
        ),
      ]);

      res.json({
        documents: docRows.map((d) => mapDocumentRow(d)),
        vouchers: voucherRows.map(mapVoucherRow),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/', async (req: AuthedRequest, res, next) => {
    try {
      const biz = await assertBusinessOwnership(db, req.params.businessId, req.user!.id);
      if (!biz) {
        res.status(404).json({ error: 'Business not found' });
        return;
      }

      const parsed = partyInputSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid party data' });
        return;
      }

      const d = parsed.data;
      const gstinInfo = validateGstin(d.gstin);
      const stateCode = gstinInfo.stateCode || d.stateCode;
      const stateName = getStateByCode(stateCode)?.name || 'Maharashtra';
      const pan = d.pan || gstinInfo.pan || '';
      const id = crypto.randomUUID();
      const now = new Date().toISOString();

      await db.execute(
        `INSERT INTO parties (
          id, business_id, name, party_type, phone, email, gstin, pan,
          state_code, state_name, billing_address, shipping_address,
          opening_balance, credit_limit, notes, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          req.params.businessId,
          d.name,
          d.partyType,
          d.phone,
          d.email,
          gstinInfo.normalized,
          pan,
          stateCode,
          stateName,
          d.billingAddress,
          d.shippingAddress || d.billingAddress,
          d.openingBalance,
          d.creditLimit,
          d.notes,
          now,
          now,
        ],
      );

      const created = await db.queryOne('SELECT * FROM parties WHERE id = ?', [id]);
      res.status(201).json({ party: mapPartyRow(created!) });
    } catch (err) {
      next(err);
    }
  });

  router.put('/:partyId', async (req: AuthedRequest, res, next) => {
    try {
      const biz = await assertBusinessOwnership(db, req.params.businessId, req.user!.id);
      if (!biz) {
        res.status(404).json({ error: 'Business not found' });
        return;
      }

      const existing = await db.queryOne(
        'SELECT id FROM parties WHERE id = ? AND business_id = ?',
        [req.params.partyId, req.params.businessId],
      );
      if (!existing) {
        res.status(404).json({ error: 'Party not found' });
        return;
      }

      const parsed = partyInputSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid party data' });
        return;
      }

      const d = parsed.data;
      const gstinInfo = validateGstin(d.gstin);
      const stateCode = gstinInfo.stateCode || d.stateCode;
      const stateName = getStateByCode(stateCode)?.name || 'Maharashtra';
      const pan = d.pan || gstinInfo.pan || '';
      const now = new Date().toISOString();

      await db.execute(
        `UPDATE parties SET
          name = ?, party_type = ?, phone = ?, email = ?, gstin = ?, pan = ?,
          state_code = ?, state_name = ?, billing_address = ?, shipping_address = ?,
          opening_balance = ?, credit_limit = ?, notes = ?, updated_at = ?
        WHERE id = ? AND business_id = ?`,
        [
          d.name,
          d.partyType,
          d.phone,
          d.email,
          gstinInfo.normalized,
          pan,
          stateCode,
          stateName,
          d.billingAddress,
          d.shippingAddress || d.billingAddress,
          d.openingBalance,
          d.creditLimit,
          d.notes,
          now,
          req.params.partyId,
          req.params.businessId,
        ],
      );

      const updated = await db.queryOne('SELECT * FROM parties WHERE id = ?', [req.params.partyId]);
      res.json({ party: mapPartyRow(updated!) });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/:partyId', async (req: AuthedRequest, res, next) => {
    try {
      const biz = await assertBusinessOwnership(db, req.params.businessId, req.user!.id);
      if (!biz) {
        res.status(404).json({ error: 'Business not found' });
        return;
      }

      await db.execute('DELETE FROM parties WHERE id = ? AND business_id = ?', [
        req.params.partyId,
        req.params.businessId,
      ]);
      res.json({ deleted: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
