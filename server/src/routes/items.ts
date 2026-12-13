import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import {
  itemInputSchema,
  round2,
  stockAdjustmentInputSchema,
} from '../../../shared/src/index.js';
import { AuthedRequest, assertBusinessOwnership, requireAuth } from '../auth.js';
import type { DbClient } from '../db.js';
import { mapItemRow, mapStockAdjustmentRow } from '../mappers.js';

export function createItemsRouter(db: DbClient): Router {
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
        'SELECT * FROM items WHERE business_id = ? ORDER BY name ASC',
        [req.params.businessId],
      );

      const mapped = rows.map(mapItemRow).filter((it) => {
        if (!q) return true;
        return (
          it.name.toLowerCase().includes(q) ||
          it.sku.toLowerCase().includes(q) ||
          it.hsnSac.toLowerCase().includes(q) ||
          it.batchNo.toLowerCase().includes(q)
        );
      });

      res.json({ items: mapped });
    } catch (err) {
      next(err);
    }
  });

  router.put('/bulk-update', async (req: AuthedRequest, res, next) => {
    try {
      const biz = await assertBusinessOwnership(db, req.params.businessId, req.user!.id);
      if (!biz) {
        res.status(404).json({ error: 'Business not found' });
        return;
      }

      const bulkRowSchema = z.object({
        id: z.string().min(1),
        hsnSac: z.string().trim().max(16).optional().default(''),
        salePrice: z.number().finite().min(0).optional().default(0),
        purchasePrice: z.number().finite().min(0).optional().default(0),
        wholesalePrice: z.number().finite().min(0).optional().default(0),
        mrp: z.number().finite().min(0).optional().default(0),
        gstRate: z.number().finite().min(0).max(100).optional().default(18),
        taxIncluded: z.boolean().optional().default(false),
        stockQty: z.number().finite().optional().default(0),
      });
      const parsedBulk = z.object({ items: z.array(bulkRowSchema) }).safeParse(req.body);
      if (!parsedBulk.success) {
        res.status(400).json({ error: parsedBulk.error.issues[0]?.message || 'Invalid bulk update payload' });
        return;
      }

      const rows = parsedBulk.data.items;
      const now = new Date().toISOString();
      let updatedCount = 0;

      await db.transaction(async (tx) => {
        for (const r of rows) {
          const exists = await tx.queryOne<{ id: string }>(
            'SELECT id FROM items WHERE id = ? AND business_id = ?',
            [r.id, req.params.businessId],
          );
          if (!exists) continue;
          await tx.execute(
            `UPDATE items SET
              hsn_sac = ?, sale_price = ?, purchase_price = ?, wholesale_price = ?,
              mrp = ?, gst_rate = ?, tax_included = ?, stock_qty = ?, updated_at = ?
            WHERE id = ? AND business_id = ?`,
            [
              r.hsnSac,
              round2(r.salePrice),
              round2(r.purchasePrice),
              round2(r.wholesalePrice),
              round2(r.mrp),
              round2(r.gstRate),
              r.taxIncluded ? 1 : 0,
              round2(r.stockQty),
              now,
              r.id,
              req.params.businessId,
            ],
          );
          updatedCount += 1;
        }
      });

      res.json({ updatedCount });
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

      const rows = Array.isArray(req.body?.items) ? req.body.items : [];
      const now = new Date().toISOString();
      let importedCount = 0;

      await db.transaction(async (tx) => {
        for (const raw of rows) {
          const parsed = itemInputSchema.safeParse(raw);
          if (!parsed.success) continue;
          const d = parsed.data;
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
              d.name,
              d.itemType,
              d.sku,
              d.hsnSac,
              d.unit,
              d.salePrice,
              d.purchasePrice,
              d.wholesalePrice,
              d.mrp,
              d.batchNo,
              d.expiryDate,
              d.taxIncluded ? 1 : 0,
              d.gstRate,
              d.cessRate,
              d.stockQty,
              d.lowStockAlert,
              d.location,
              d.description,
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

  router.get('/:itemId/transactions', async (req: AuthedRequest, res, next) => {
    try {
      const biz = await assertBusinessOwnership(db, req.params.businessId, req.user!.id);
      if (!biz) {
        res.status(404).json({ error: 'Business not found' });
        return;
      }

      const docLines = await db.query<{
        document_id: string;
        document_type: string;
        document_number: string;
        issue_date: string;
        party_name: string;
        status: string;
        quantity: number;
        unit_price: number;
        line_total: number;
      }>(
        `SELECT d.id AS document_id, d.document_type, d.document_number, d.issue_date,
                d.party_name, d.status, l.quantity, l.unit_price, l.line_total
         FROM document_lines l
         JOIN documents d ON d.id = l.document_id
         WHERE d.business_id = ? AND l.item_id = ?
         ORDER BY d.issue_date DESC, d.created_at DESC`,
        [req.params.businessId, req.params.itemId],
      );

      const adjustments = await db.query(
        'SELECT * FROM stock_adjustments WHERE business_id = ? AND item_id = ? ORDER BY adjustment_date DESC, created_at DESC',
        [req.params.businessId, req.params.itemId],
      );

      const transactions = [
        ...docLines.map((row) => ({
          id: row.document_id,
          source: 'DOCUMENT' as const,
          type: row.document_type,
          referenceNumber: row.document_number,
          date: row.issue_date,
          partyOrReason: row.party_name,
          quantity: Number(row.quantity),
          unitPrice: Number(row.unit_price),
          totalAmount: Number(row.line_total),
          status: row.status,
        })),
        ...adjustments.map((adjRow) => {
          const adj = mapStockAdjustmentRow(adjRow);
          return {
            id: adj.id,
            source: 'ADJUSTMENT' as const,
            type: adj.adjustmentType === 'ADD' ? 'STOCK_ADD' : 'STOCK_REDUCE',
            referenceNumber: 'ADJ',
            date: adj.adjustmentDate,
            partyOrReason: adj.reason || 'Manual stock adjustment',
            quantity: adj.adjustmentType === 'ADD' ? adj.quantity : -adj.quantity,
            unitPrice: adj.unitPrice,
            totalAmount: round2(adj.quantity * adj.unitPrice),
            status: 'COMPLETED',
          };
        }),
      ].sort((a, b) => b.date.localeCompare(a.date));

      res.json({ transactions });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:itemId/adjustments', async (req: AuthedRequest, res, next) => {
    try {
      const biz = await assertBusinessOwnership(db, req.params.businessId, req.user!.id);
      if (!biz) {
        res.status(404).json({ error: 'Business not found' });
        return;
      }

      const itemRow = await db.queryOne(
        'SELECT * FROM items WHERE id = ? AND business_id = ?',
        [req.params.itemId, req.params.businessId],
      );
      if (!itemRow) {
        res.status(404).json({ error: 'Item not found' });
        return;
      }

      const parsed = stockAdjustmentInputSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid adjustment' });
        return;
      }

      const d = parsed.data;
      const delta = d.adjustmentType === 'ADD' ? d.quantity : -d.quantity;
      const now = new Date().toISOString();

      await db.transaction(async (tx) => {
        await tx.execute(
          `INSERT INTO stock_adjustments (
            id, business_id, item_id, adjustment_type, quantity, unit_price, adjustment_date, reason, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            crypto.randomUUID(),
            req.params.businessId,
            req.params.itemId,
            d.adjustmentType,
            d.quantity,
            d.unitPrice,
            d.adjustmentDate,
            d.reason,
            now,
          ],
        );

        await tx.execute(
          'UPDATE items SET stock_qty = stock_qty + ?, updated_at = ? WHERE id = ? AND business_id = ?',
          [round2(delta), now, req.params.itemId, req.params.businessId],
        );
      });

      const updated = await db.queryOne('SELECT * FROM items WHERE id = ?', [req.params.itemId]);
      res.status(201).json({ item: mapItemRow(updated!) });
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

      const parsed = itemInputSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid item data' });
        return;
      }

      const d = parsed.data;
      const id = crypto.randomUUID();
      const now = new Date().toISOString();

      await db.execute(
        `INSERT INTO items (
          id, business_id, name, item_type, sku, hsn_sac, unit,
          sale_price, purchase_price, wholesale_price, mrp, batch_no, expiry_date,
          tax_included, gst_rate, cess_rate, stock_qty, low_stock_alert,
          location, description, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          req.params.businessId,
          d.name,
          d.itemType,
          d.sku,
          d.hsnSac,
          d.unit,
          d.salePrice,
          d.purchasePrice,
          d.wholesalePrice,
          d.mrp,
          d.batchNo,
          d.expiryDate,
          d.taxIncluded ? 1 : 0,
          d.gstRate,
          d.cessRate,
          d.stockQty,
          d.lowStockAlert,
          d.location,
          d.description,
          now,
          now,
        ],
      );

      const created = await db.queryOne('SELECT * FROM items WHERE id = ?', [id]);
      res.status(201).json({ item: mapItemRow(created!) });
    } catch (err) {
      next(err);
    }
  });

  router.put('/:itemId', async (req: AuthedRequest, res, next) => {
    try {
      const biz = await assertBusinessOwnership(db, req.params.businessId, req.user!.id);
      if (!biz) {
        res.status(404).json({ error: 'Business not found' });
        return;
      }

      const existing = await db.queryOne(
        'SELECT id FROM items WHERE id = ? AND business_id = ?',
        [req.params.itemId, req.params.businessId],
      );
      if (!existing) {
        res.status(404).json({ error: 'Item not found' });
        return;
      }

      const parsed = itemInputSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid item data' });
        return;
      }

      const d = parsed.data;
      const now = new Date().toISOString();

      await db.execute(
        `UPDATE items SET
          name = ?, item_type = ?, sku = ?, hsn_sac = ?, unit = ?,
          sale_price = ?, purchase_price = ?, wholesale_price = ?,
          mrp = ?, batch_no = ?, expiry_date = ?, tax_included = ?,
          gst_rate = ?, cess_rate = ?, stock_qty = ?, low_stock_alert = ?,
          location = ?, description = ?, updated_at = ?
        WHERE id = ? AND business_id = ?`,
        [
          d.name,
          d.itemType,
          d.sku,
          d.hsnSac,
          d.unit,
          d.salePrice,
          d.purchasePrice,
          d.wholesalePrice,
          d.mrp,
          d.batchNo,
          d.expiryDate,
          d.taxIncluded ? 1 : 0,
          d.gstRate,
          d.cessRate,
          d.stockQty,
          d.lowStockAlert,
          d.location,
          d.description,
          now,
          req.params.itemId,
          req.params.businessId,
        ],
      );

      const updated = await db.queryOne('SELECT * FROM items WHERE id = ?', [req.params.itemId]);
      res.json({ item: mapItemRow(updated!) });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/:itemId', async (req: AuthedRequest, res, next) => {
    try {
      const biz = await assertBusinessOwnership(db, req.params.businessId, req.user!.id);
      if (!biz) {
        res.status(404).json({ error: 'Business not found' });
        return;
      }

      await db.execute('DELETE FROM items WHERE id = ? AND business_id = ?', [
        req.params.itemId,
        req.params.businessId,
      ]);
      res.json({ deleted: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
