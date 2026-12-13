import crypto from 'node:crypto';
import { Router } from 'express';
import { businessInputSchema, getStateByCode, validateGstin } from '../../../shared/src/index.js';
import { AuthedRequest, assertBusinessOwnership, requireAuth } from '../auth.js';
import type { DbClient } from '../db.js';
import { mapBusinessRow, mapDocumentRow, mapItemRow, mapPartyRow } from '../mappers.js';

export function createBusinessesRouter(db: DbClient): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/', async (req: AuthedRequest, res, next) => {
    try {
      const rows = await db.query(
        'SELECT * FROM businesses WHERE user_id = ? ORDER BY created_at ASC',
        [req.user!.id],
      );
      res.json({ businesses: rows.map(mapBusinessRow) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/', async (req: AuthedRequest, res, next) => {
    try {
      const parsed = businessInputSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid business data' });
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
        `INSERT INTO businesses (
          id, user_id, name, legal_name, gstin, pan, registration_type,
          state_code, state_name, address, city, pincode, phone, email, website,
          bank_name, bank_account_no, bank_ifsc, bank_branch, upi_id,
          invoice_prefix, next_invoice_number, estimate_prefix, next_estimate_number,
          sale_order_prefix, next_sale_order_number, challan_prefix, next_challan_number,
          credit_note_prefix, next_credit_note_number, debit_note_prefix, next_debit_note_number,
          purchase_prefix, next_purchase_number,
          default_print_template, brand_color, logo_data_url, signature_data_url,
          terms_and_conditions, signatory_label,
          enable_batch_expiry, enable_mrp_column, show_party_balance_on_print,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          req.user!.id,
          d.name,
          d.legalName || d.name,
          gstinInfo.normalized,
          pan,
          d.registrationType,
          stateCode,
          stateName,
          d.address,
          d.city,
          d.pincode,
          d.phone,
          d.email,
          d.website,
          d.bankName,
          d.bankAccountNo,
          d.bankIfsc.toUpperCase(),
          d.bankBranch,
          d.upiId,
          d.invoicePrefix,
          d.nextInvoiceNumber,
          d.estimatePrefix,
          d.nextEstimateNumber,
          d.saleOrderPrefix,
          d.nextSaleOrderNumber,
          d.challanPrefix,
          d.nextChallanNumber,
          d.creditNotePrefix,
          d.nextCreditNoteNumber,
          d.debitNotePrefix,
          d.nextDebitNoteNumber,
          d.purchasePrefix,
          d.nextPurchaseNumber,
          d.defaultPrintTemplate,
          d.brandColor,
          d.logoDataUrl,
          d.signatureDataUrl,
          d.termsAndConditions,
          d.signatoryLabel,
          d.enableBatchExpiry ? 1 : 0,
          d.enableMrpColumn ? 1 : 0,
          d.showPartyBalanceOnPrint ? 1 : 0,
          now,
          now,
        ],
      );

      const created = await db.queryOne('SELECT * FROM businesses WHERE id = ?', [id]);
      res.status(201).json({ business: mapBusinessRow(created!) });
    } catch (err) {
      next(err);
    }
  });

  router.put('/:businessId', async (req: AuthedRequest, res, next) => {
    try {
      const existing = await assertBusinessOwnership(db, req.params.businessId, req.user!.id);
      if (!existing) {
        res.status(404).json({ error: 'Business not found' });
        return;
      }

      const parsed = businessInputSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid business data' });
        return;
      }

      const d = parsed.data;
      const gstinInfo = validateGstin(d.gstin);
      const stateCode = gstinInfo.stateCode || d.stateCode;
      const stateName = getStateByCode(stateCode)?.name || 'Maharashtra';
      const pan = d.pan || gstinInfo.pan || '';
      const now = new Date().toISOString();

      await db.execute(
        `UPDATE businesses SET
          name = ?, legal_name = ?, gstin = ?, pan = ?, registration_type = ?,
          state_code = ?, state_name = ?, address = ?, city = ?, pincode = ?,
          phone = ?, email = ?, website = ?, bank_name = ?, bank_account_no = ?,
          bank_ifsc = ?, bank_branch = ?, upi_id = ?,
          invoice_prefix = ?, next_invoice_number = ?,
          estimate_prefix = ?, next_estimate_number = ?,
          sale_order_prefix = ?, next_sale_order_number = ?,
          challan_prefix = ?, next_challan_number = ?,
          credit_note_prefix = ?, next_credit_note_number = ?,
          debit_note_prefix = ?, next_debit_note_number = ?,
          purchase_prefix = ?, next_purchase_number = ?,
          default_print_template = ?, brand_color = ?,
          logo_data_url = ?, signature_data_url = ?,
          terms_and_conditions = ?, signatory_label = ?,
          enable_batch_expiry = ?, enable_mrp_column = ?, show_party_balance_on_print = ?,
          updated_at = ?
        WHERE id = ? AND user_id = ?`,
        [
          d.name,
          d.legalName || d.name,
          gstinInfo.normalized,
          pan,
          d.registrationType,
          stateCode,
          stateName,
          d.address,
          d.city,
          d.pincode,
          d.phone,
          d.email,
          d.website,
          d.bankName,
          d.bankAccountNo,
          d.bankIfsc.toUpperCase(),
          d.bankBranch,
          d.upiId,
          d.invoicePrefix,
          d.nextInvoiceNumber,
          d.estimatePrefix,
          d.nextEstimateNumber,
          d.saleOrderPrefix,
          d.nextSaleOrderNumber,
          d.challanPrefix,
          d.nextChallanNumber,
          d.creditNotePrefix,
          d.nextCreditNoteNumber,
          d.debitNotePrefix,
          d.nextDebitNoteNumber,
          d.purchasePrefix,
          d.nextPurchaseNumber,
          d.defaultPrintTemplate,
          d.brandColor,
          d.logoDataUrl,
          d.signatureDataUrl,
          d.termsAndConditions,
          d.signatoryLabel,
          d.enableBatchExpiry ? 1 : 0,
          d.enableMrpColumn ? 1 : 0,
          d.showPartyBalanceOnPrint ? 1 : 0,
          now,
          req.params.businessId,
          req.user!.id,
        ],
      );

      const updated = await db.queryOne('SELECT * FROM businesses WHERE id = ?', [
        req.params.businessId,
      ]);
      res.json({ business: mapBusinessRow(updated!) });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:businessId/export-backup', async (req: AuthedRequest, res, next) => {
    try {
      const bizRow = await assertBusinessOwnership(db, req.params.businessId, req.user!.id);
      if (!bizRow) {
        res.status(404).json({ error: 'Business not found' });
        return;
      }

      const [partyRows, itemRows, docRows] = await Promise.all([
        db.query('SELECT * FROM parties WHERE business_id = ? ORDER BY name ASC', [
          req.params.businessId,
        ]),
        db.query('SELECT * FROM items WHERE business_id = ? ORDER BY name ASC', [
          req.params.businessId,
        ]),
        db.query('SELECT * FROM documents WHERE business_id = ? ORDER BY issue_date DESC', [
          req.params.businessId,
        ]),
      ]);

      res.json({
        exportedAt: new Date().toISOString(),
        business: mapBusinessRow(bizRow),
        parties: partyRows.map(mapPartyRow),
        items: itemRows.map(mapItemRow),
        documents: docRows.map((d) => mapDocumentRow(d)),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:businessId/restore-backup', async (req: AuthedRequest, res, next) => {
    try {
      const bizRow = await assertBusinessOwnership(db, req.params.businessId, req.user!.id);
      if (!bizRow) {
        res.status(404).json({ error: 'Business not found' });
        return;
      }

      const payload = req.body as {
        parties?: Array<Record<string, unknown>>;
        items?: Array<Record<string, unknown>>;
      };

      const finiteNum = (v: unknown, fallback = 0): number => {
        const n = Number(v);
        return Number.isFinite(n) ? n : fallback;
      };
      const nonNegNum = (v: unknown, fallback = 0): number => Math.max(0, finiteNum(v, fallback));

      const now = new Date().toISOString();
      let importedParties = 0;
      let importedItems = 0;

      await db.transaction(async (tx) => {
        if (Array.isArray(payload.parties)) {
          for (const p of payload.parties) {
            const name = String(p.name || '').trim();
            if (!name) continue;
            const existing = await tx.queryOne(
              'SELECT id FROM parties WHERE business_id = ? AND name = ?',
              [req.params.businessId, name],
            );
            if (!existing) {
              const rawCode = String(p.stateCode || '27').trim();
              const validState = getStateByCode(rawCode);
              const stCode = validState ? validState.code : '27';
              const pType = ['CUSTOMER', 'SUPPLIER', 'BOTH'].includes(String(p.partyType))
                ? String(p.partyType)
                : 'CUSTOMER';
              await tx.execute(
                `INSERT INTO parties (
                  id, business_id, name, party_type, phone, email, gstin, pan,
                  state_code, state_name, billing_address, shipping_address,
                  opening_balance, credit_limit, notes, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                  crypto.randomUUID(),
                  req.params.businessId,
                  name,
                  pType,
                  String(p.phone || ''),
                  String(p.email || ''),
                  String(p.gstin || ''),
                  String(p.pan || ''),
                  stCode,
                  validState?.name || 'Maharashtra',
                  String(p.billingAddress || ''),
                  String(p.shippingAddress || ''),
                  finiteNum(p.openingBalance, 0),
                  nonNegNum(p.creditLimit, 0),
                  String(p.notes || ''),
                  now,
                  now,
                ],
              );
              importedParties += 1;
            }
          }
        }

        if (Array.isArray(payload.items)) {
          for (const it of payload.items) {
            const name = String(it.name || '').trim();
            if (!name) continue;
            const existing = await tx.queryOne(
              'SELECT id FROM items WHERE business_id = ? AND name = ?',
              [req.params.businessId, name],
            );
            if (!existing) {
              const iType = it.itemType === 'SERVICE' ? 'SERVICE' : 'PRODUCT';
              await tx.execute(
                `INSERT INTO items (
                  id, business_id, name, item_type, sku, hsn_sac, unit,
                  sale_price, purchase_price, wholesale_price, mrp, batch_no, expiry_date,
                  tax_included, gst_rate, cess_rate, stock_qty, low_stock_alert,
                  location, description, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                  crypto.randomUUID(),
                  req.params.businessId,
                  name,
                  iType,
                  String(it.sku || ''),
                  String(it.hsnSac || ''),
                  String(it.unit || 'PCS') || 'PCS',
                  nonNegNum(it.salePrice, 0),
                  nonNegNum(it.purchasePrice, 0),
                  nonNegNum(it.wholesalePrice, 0),
                  nonNegNum(it.mrp, 0),
                  String(it.batchNo || ''),
                  String(it.expiryDate || ''),
                  it.taxIncluded ? 1 : 0,
                  Math.min(100, nonNegNum(it.gstRate, 18)),
                  Math.min(100, nonNegNum(it.cessRate, 0)),
                  finiteNum(it.stockQty, 0),
                  nonNegNum(it.lowStockAlert, 5),
                  String(it.location || ''),
                  String(it.description || ''),
                  now,
                  now,
                ],
              );
              importedItems += 1;
            }
          }
        }
      });

      res.json({ importedParties, importedItems });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
