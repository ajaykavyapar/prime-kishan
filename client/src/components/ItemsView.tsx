import React, { useEffect, useState } from 'react';
import { formatInr } from '@shared/gst.js';
import { GST_RATES, UNIT_OPTIONS } from '@shared/indian-states.js';
import type { Item, ItemType } from '@shared/types.js';
import {
  AlertTriangle,
  ArrowUpDown,
  Edit3,
  Package,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { apiClient, ItemTransactionRow } from '../lib/api.js';
import { formatDateDisplay, getLocalTodayIso } from '../lib/formatters.js';

interface ItemsViewProps {
  businessId: string;
  items: Item[];
  onCreateItem: (payload: Partial<Item>) => Promise<Item>;
  onUpdateItem: (id: string, payload: Partial<Item>) => Promise<Item>;
  onDeleteItem: (id: string) => Promise<void>;
  onAdjustStock: (
    itemId: string,
    payload: {
      adjustmentType: 'ADD' | 'REDUCE';
      quantity: number;
      unitPrice: number;
      adjustmentDate: string;
      reason: string;
    },
  ) => Promise<void>;
}

export const ItemsView: React.FC<ItemsViewProps> = ({
  businessId,
  items,
  onCreateItem,
  onUpdateItem,
  onDeleteItem,
  onAdjustStock,
}) => {
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string>('');
  const [editing, setEditing] = useState<Item | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  const [adjustModalItem, setAdjustModalItem] = useState<Item | null>(null);
  const [adjType, setAdjType] = useState<'ADD' | 'REDUCE'>('ADD');
  const [adjQty, setAdjQty] = useState('1');
  const [adjPrice, setAdjPrice] = useState('0');
  const [adjDate, setAdjDate] = useState(() => getLocalTodayIso());
  const [adjReason, setAdjReason] = useState('');
  const [savingAdj, setSavingAdj] = useState(false);
  const [adjError, setAdjError] = useState('');

  const [transactions, setTransactions] = useState<ItemTransactionRow[]>([]);
  const [loadingTx, setLoadingTx] = useState(false);
  const [txError, setTxError] = useState('');

  const filtered = items.filter((it) => {
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    return (
      it.name.toLowerCase().includes(q) ||
      it.hsnSac.toLowerCase().includes(q) ||
      it.sku.toLowerCase().includes(q) ||
      it.batchNo.toLowerCase().includes(q)
    );
  });

  const selectedItem =
    filtered.find((it) => it.id === selectedId) || filtered[0] || items[0] || null;

  useEffect(() => {
    if (!selectedItem?.id) {
      setTransactions([]);
      return;
    }
    let active = true;
    setLoadingTx(true);
    setTxError('');
    apiClient
      .listItemTransactions(businessId, selectedItem.id)
      .then((res) => {
        if (active) setTransactions(res.transactions);
      })
      .catch((err) => {
        if (active) setTxError(err instanceof Error ? err.message : 'Failed to load item history');
      })
      .finally(() => {
        if (active) setLoadingTx(false);
      });
    return () => {
      active = false;
    };
  }, [businessId, selectedItem?.id, items]);

  async function handleSubmitAdjustment(e: React.FormEvent) {
    e.preventDefault();
    if (!adjustModalItem) return;
    setAdjError('');
    const q = Number(adjQty);
    if (!Number.isFinite(q) || q <= 0) {
      setAdjError('Quantity must be greater than zero.');
      return;
    }
    setSavingAdj(true);
    try {
      await onAdjustStock(adjustModalItem.id, {
        adjustmentType: adjType,
        quantity: q,
        unitPrice: Number(adjPrice) || 0,
        adjustmentDate: adjDate,
        reason: adjReason || 'Manual stock adjustment',
      });
      setAdjustModalItem(null);
    } catch (err) {
      setAdjError(err instanceof Error ? err.message : 'Failed to adjust stock');
    } finally {
      setSavingAdj(false);
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
      <div className="lg:col-span-4 bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden flex flex-col max-h-[calc(100vh-140px)]">
        <div className="p-3 border-b border-slate-200 space-y-2.5 bg-slate-50">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-600">
              Items ({filtered.length})
            </h2>
            <button
              type="button"
              onClick={() => {
                setEditing(null);
                setModalOpen(true);
              }}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#ed1c24] hover:bg-red-700 text-white text-xs font-bold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Add Item
            </button>
          </div>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search item name, SKU, HSN, batch..."
              className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>

        <div className="overflow-y-auto divide-y divide-slate-100">
          {filtered.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-400">No items match.</div>
          ) : (
            filtered.map((it) => {
              const active = selectedItem?.id === it.id;
              const isLow = it.itemType === 'PRODUCT' && it.stockQty <= it.lowStockAlert;
              return (
                <button
                  key={it.id}
                  type="button"
                  onClick={() => setSelectedId(it.id)}
                  className={`w-full text-left px-4 py-3 flex items-center justify-between gap-2 transition cursor-pointer ${
                    active ? 'bg-blue-50/90 border-l-4 border-l-blue-700' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-sm text-slate-900 truncate">{it.name}</div>
                    <div className="text-[11px] text-slate-500 truncate">
                      {it.hsnSac ? `HSN ${it.hsnSac}` : it.itemType} • GST {it.gstRate}%
                      {it.batchNo ? ` • Batch ${it.batchNo}` : ''}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    {it.itemType === 'SERVICE' ? (
                      <span className="text-[11px] text-slate-400">Service</span>
                    ) : (
                      <span
                        className={`text-xs font-bold tabular-nums ${
                          isLow ? 'text-rose-600' : 'text-emerald-700'
                        }`}
                      >
                        {it.stockQty} {it.unit}
                      </span>
                    )}
                    <div className="text-[10px] text-slate-400 tabular-nums">
                      {formatInr(it.salePrice)}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      <div className="lg:col-span-8 space-y-4">
        {!selectedItem ? (
          <div className="bg-white rounded-xl border border-slate-200 p-12 text-center text-sm text-slate-500">
            <Package className="w-8 h-8 mx-auto text-slate-300 mb-2" />
            Select or create an item to manage stock and view transactions.
          </div>
        ) : (
          <>
            <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-lg font-bold text-slate-900">{selectedItem.name}</h3>
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200">
                      GST {selectedItem.gstRate}%
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 mt-1 flex flex-wrap gap-3">
                    <span>Type: {selectedItem.itemType}</span>
                    {selectedItem.sku && <span className="font-mono">SKU: {selectedItem.sku}</span>}
                    {selectedItem.hsnSac && (
                      <span className="font-mono">HSN/SAC: {selectedItem.hsnSac}</span>
                    )}
                    {selectedItem.location && <span>Location: {selectedItem.location}</span>}
                    {selectedItem.batchNo && <span>Batch: {selectedItem.batchNo}</span>}
                    {selectedItem.expiryDate && (
                      <span>Exp: {formatDateDisplay(selectedItem.expiryDate)}</span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {selectedItem.itemType === 'PRODUCT' && (
                    <button
                      type="button"
                      onClick={() => {
                        setAdjustModalItem(selectedItem);
                        setAdjType('ADD');
                        setAdjQty('1');
                        setAdjPrice(String(selectedItem.purchasePrice || 0));
                        setAdjDate(getLocalTodayIso());
                        setAdjReason('');
                        setAdjError('');
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
                    >
                      <ArrowUpDown className="w-3.5 h-3.5" /> Adjust Stock
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setEditing(selectedItem);
                      setModalOpen(true);
                    }}
                    className="p-1.5 rounded-lg border border-slate-300 text-slate-600 hover:bg-slate-50 cursor-pointer"
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteItem(selectedItem.id)}
                    className="p-1.5 rounded-lg border border-slate-300 text-slate-500 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-slate-100 text-xs">
                <div>
                  <div className="text-slate-400">Sale Price</div>
                  <div className="font-bold text-slate-900 text-sm tabular-nums">
                    {formatInr(selectedItem.salePrice)}
                  </div>
                  <div className="text-[10px] text-slate-400">
                    {selectedItem.taxIncluded ? 'Tax Inclusive' : 'Tax Exclusive'}
                    {selectedItem.mrp > 0 ? ` • MRP ${formatInr(selectedItem.mrp)}` : ''}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">Purchase Price</div>
                  <div className="font-bold text-slate-900 text-sm tabular-nums">
                    {formatInr(selectedItem.purchasePrice)}
                  </div>
                  {selectedItem.wholesalePrice > 0 && (
                    <div className="text-[10px] text-slate-400">
                      Wholesale: {formatInr(selectedItem.wholesalePrice)}
                    </div>
                  )}
                </div>
                <div>
                  <div className="text-slate-400">Stock Quantity</div>
                  <div
                    className={`font-bold text-sm tabular-nums inline-flex items-center gap-1 ${
                      selectedItem.itemType === 'PRODUCT' &&
                      selectedItem.stockQty <= selectedItem.lowStockAlert
                        ? 'text-rose-600'
                        : 'text-emerald-700'
                    }`}
                  >
                    {selectedItem.itemType === 'PRODUCT' &&
                      selectedItem.stockQty <= selectedItem.lowStockAlert && (
                        <AlertTriangle className="w-3.5 h-3.5" />
                      )}
                    {selectedItem.itemType === 'SERVICE'
                      ? 'N/A'
                      : `${selectedItem.stockQty} ${selectedItem.unit}`}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">Stock Value</div>
                  <div className="font-bold text-slate-900 text-sm tabular-nums">
                    {selectedItem.itemType === 'SERVICE'
                      ? '₹0.00'
                      : formatInr(
                          Math.max(0, selectedItem.stockQty) *
                            (selectedItem.purchasePrice > 0
                              ? selectedItem.purchasePrice
                              : selectedItem.salePrice),
                        )}
                  </div>
                </div>
              </div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 bg-slate-50">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                  Item Transactions &amp; Stock Movement
                </h4>
              </div>
              {loadingTx ? (
                <div className="p-6 text-center text-xs text-slate-500">Loading history...</div>
              ) : transactions.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-400">
                  No sales, purchases, or stock adjustments recorded for this item yet.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 text-slate-500 uppercase border-b border-slate-200">
                      <tr>
                        <th className="px-4 py-2.5 text-left">Type</th>
                        <th className="px-4 py-2.5 text-left">Ref #</th>
                        <th className="px-4 py-2.5 text-left">Party / Reason</th>
                        <th className="px-4 py-2.5 text-left">Date</th>
                        <th className="px-4 py-2.5 text-right">Qty</th>
                        <th className="px-4 py-2.5 text-right">Rate</th>
                        <th className="px-4 py-2.5 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {transactions.map((tx, i) => (
                        <tr key={`${tx.id}-${i}`} className="hover:bg-slate-50/70">
                          <td className="px-4 py-2.5 font-semibold text-slate-700">{tx.type}</td>
                          <td className="px-4 py-2.5 font-mono">{tx.referenceNumber}</td>
                          <td className="px-4 py-2.5">{tx.partyOrReason}</td>
                          <td className="px-4 py-2.5 text-slate-500">
                            {formatDateDisplay(tx.date)}
                          </td>
                          <td className="px-4 py-2.5 text-right tabular-nums font-semibold">
                            {tx.quantity}
                          </td>
                          <td className="px-4 py-2.5 text-right tabular-nums">
                            {formatInr(tx.unitPrice)}
                          </td>
                          <td className="px-4 py-2.5 text-right tabular-nums font-semibold">
                            {formatInr(tx.totalAmount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {modalOpen && (
        <ItemFormModal
          initial={editing}
          onClose={() => setModalOpen(false)}
          onSave={async (payload) => {
            if (editing) {
              await onUpdateItem(editing.id, payload);
            } else {
              const created = await onCreateItem(payload);
              setSelectedId(created.id);
            }
            setModalOpen(false);
          }}
        />
      )}

      {adjustModalItem && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-md max-h-[90vh] overflow-y-auto p-6">
            <h3 className="text-base font-bold text-slate-900 mb-1">Adjust Stock</h3>
            <p className="text-xs text-slate-500 mb-4">
              {adjustModalItem.name} • Current: {adjustModalItem.stockQty} {adjustModalItem.unit}
            </p>
            {adjError && (
              <div className="mb-3 p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs">
                {adjError}
              </div>
            )}
            <form onSubmit={handleSubmitAdjustment} className="space-y-3">
              <div className="grid grid-cols-2 gap-2 bg-slate-100 p-1 rounded-lg">
                <button
                  type="button"
                  onClick={() => setAdjType('ADD')}
                  className={`py-1.5 text-xs font-bold rounded-md cursor-pointer ${
                    adjType === 'ADD' ? 'bg-white text-emerald-700 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  + Add Stock
                </button>
                <button
                  type="button"
                  onClick={() => setAdjType('REDUCE')}
                  className={`py-1.5 text-xs font-bold rounded-md cursor-pointer ${
                    adjType === 'REDUCE' ? 'bg-white text-rose-600 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  - Reduce Stock
                </button>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Quantity ({adjustModalItem.unit})
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={adjQty}
                    onChange={(e) => setAdjQty(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Date</label>
                  <input
                    type="date"
                    required
                    value={adjDate}
                    onChange={(e) => setAdjDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  At Rate (₹)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={adjPrice}
                  onChange={(e) => setAdjPrice(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Reason</label>
                <input
                  type="text"
                  value={adjReason}
                  onChange={(e) => setAdjReason(e.target.value)}
                  placeholder="e.g. Damaged / Opening stock / Audit"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAdjustModalItem(null)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-sm cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingAdj}
                  className="px-4 py-2 rounded-lg bg-blue-700 text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
                >
                  {savingAdj ? 'Saving...' : 'Save Adjustment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export const ItemFormModal: React.FC<{
  initial: Item | null;
  onClose: () => void;
  onSave: (payload: Partial<Item>) => Promise<void>;
}> = ({ initial, onClose, onSave }) => {
  const [name, setName] = useState(initial?.name || '');
  const [itemType, setItemType] = useState<ItemType>(initial?.itemType || 'PRODUCT');
  const [sku, setSku] = useState(initial?.sku || '');
  const [hsnSac, setHsnSac] = useState(initial?.hsnSac || '');
  const [unit, setUnit] = useState(initial?.unit || 'PCS');
  const [salePrice, setSalePrice] = useState(String(initial?.salePrice ?? 0));
  const [purchasePrice, setPurchasePrice] = useState(String(initial?.purchasePrice ?? 0));
  const [wholesalePrice, setWholesalePrice] = useState(String(initial?.wholesalePrice ?? 0));
  const [mrp, setMrp] = useState(String(initial?.mrp ?? 0));
  const [batchNo, setBatchNo] = useState(initial?.batchNo || '');
  const [expiryDate, setExpiryDate] = useState(initial?.expiryDate || '');
  const [taxIncluded, setTaxIncluded] = useState(initial?.taxIncluded ?? false);
  const [gstRate, setGstRate] = useState(initial?.gstRate ?? 18);
  const [cessRate, setCessRate] = useState(String(initial?.cessRate ?? 0));
  const [stockQty, setStockQty] = useState(String(initial?.stockQty ?? 0));
  const [lowStockAlert, setLowStockAlert] = useState(String(initial?.lowStockAlert ?? 5));
  const [location, setLocation] = useState(initial?.location || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      await onSave({
        name,
        itemType,
        sku,
        hsnSac,
        unit,
        salePrice: Number(salePrice) || 0,
        purchasePrice: Number(purchasePrice) || 0,
        wholesalePrice: Number(wholesalePrice) || 0,
        mrp: Number(mrp) || 0,
        batchNo,
        expiryDate,
        taxIncluded,
        gstRate,
        cessRate: Number(cessRate) || 0,
        stockQty: Number(stockQty) || 0,
        lowStockAlert: Number(lowStockAlert) || 0,
        location,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save item');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-lg p-6 max-h-[90vh] overflow-y-auto">
        <h3 className="text-base font-bold text-slate-900 mb-4">
          {initial ? 'Edit Item / Service' : 'Add Product / Service'}
        </h3>
        {error && (
          <div className="mb-3 p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs">
            {error}
          </div>
        )}
        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Item Name *</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Thermal Printer 80mm"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Kind</label>
              <select
                value={itemType}
                onChange={(e) => setItemType(e.target.value as ItemType)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
              >
                <option value="PRODUCT">Product</option>
                <option value="SERVICE">Service</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">HSN / SAC</label>
              <input
                type="text"
                value={hsnSac}
                onChange={(e) => setHsnSac(e.target.value)}
                placeholder="e.g. 844332"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Item Code / Barcode
              </label>
              <input
                type="text"
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                placeholder="SKU / Barcode"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Unit</label>
              <select
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
              >
                {UNIT_OPTIONS.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Sale Price (₹)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={salePrice}
                onChange={(e) => setSalePrice(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Tax Mode</label>
              <select
                value={taxIncluded ? 'INCL' : 'EXCL'}
                onChange={(e) => setTaxIncluded(e.target.value === 'INCL')}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
              >
                <option value="EXCL">Without Tax (Excl)</option>
                <option value="INCL">With Tax (Incl)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">GST Rate %</label>
              <select
                value={gstRate}
                onChange={(e) => setGstRate(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
              >
                {GST_RATES.map((rate) => (
                  <option key={rate} value={rate}>
                    GST {rate}%
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Purchase Rate (₹)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={purchasePrice}
                onChange={(e) => setPurchasePrice(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Wholesale Price (₹)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={wholesalePrice}
                onChange={(e) => setWholesalePrice(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">MRP (₹)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={mrp}
                onChange={(e) => setMrp(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Batch No.</label>
              <input
                type="text"
                value={batchNo}
                onChange={(e) => setBatchNo(e.target.value)}
                placeholder="Optional"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Expiry Date
              </label>
              <input
                type="date"
                value={expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Cess %</label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={cessRate}
                onChange={(e) => setCessRate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
          </div>

          {itemType === 'PRODUCT' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Opening / Stock Qty
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={stockQty}
                  onChange={(e) => setStockQty(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Low Stock Alert
                </label>
                <input
                  type="number"
                  min="0"
                  value={lowStockAlert}
                  onChange={(e) => setLowStockAlert(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Rack / Location
                </label>
                <input
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="Rack A1"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
            >
              {saving ? 'Saving...' : initial ? 'Update Item' : 'Save Item'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
