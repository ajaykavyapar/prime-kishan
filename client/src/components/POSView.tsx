import React, { useMemo, useState } from 'react';
import { calculateDocumentTotals, formatInr } from '@shared/gst.js';
import type {
  BillingDocument,
  Business,
  DocumentLineInput,
  Item,
  Party,
  PaymentMode,
} from '@shared/types.js';
import { Minus, Plus, Printer, Search, ShoppingCart, Trash2 } from 'lucide-react';
import { apiClient } from '../lib/api.js';
import { getLocalTodayIso } from '../lib/formatters.js';

interface POSViewProps {
  business: Business;
  items: Item[];
  parties: Party[];
  onCompleted: (doc: BillingDocument, openPrint: boolean) => Promise<void>;
}

export const POSView: React.FC<POSViewProps> = ({
  business,
  items,
  parties,
  onCompleted,
}) => {
  const [search, setSearch] = useState('');
  const [cart, setCart] = useState<DocumentLineInput[]>([]);
  const [selectedPartyId, setSelectedPartyId] = useState('');
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('CASH');
  const [tendered, setTendered] = useState('');
  const [discountPercent, setDiscountPercent] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const filteredItems = items.filter((it) => {
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    return (
      it.name.toLowerCase().includes(q) ||
      it.sku.toLowerCase().includes(q) ||
      it.hsnSac.toLowerCase().includes(q)
    );
  });

  const selectedParty = parties.find((p) => p.id === selectedPartyId) || null;

  const calc = useMemo(() => {
    return calculateDocumentTotals({
      supplierStateCode: business.stateCode,
      supplierRegistrationType: business.registrationType,
      placeOfSupplyCode: selectedParty?.stateCode || business.stateCode,
      lines: cart,
      invoiceDiscountPercent: discountPercent,
      invoiceDiscountAmount: 0,
      additionalChargesAmount: 0,
      additionalChargesGstRate: 0,
      autoRoundOff: true,
      receivedAmount: 0,
    });
  }, [
    business.stateCode,
    business.registrationType,
    selectedParty?.stateCode,
    cart,
    discountPercent,
  ]);

  function addItemToCart(item: Item) {
    setError('');
    setCart((prev) => {
      const idx = prev.findIndex((c) => c.itemId === item.id);
      if (idx >= 0) {
        return prev.map((row, i) => (i === idx ? { ...row, quantity: row.quantity + 1 } : row));
      }
      return [
        ...prev,
        {
          itemId: item.id,
          name: item.name,
          hsnSac: item.hsnSac,
          quantity: 1,
          unit: item.unit,
          unitPrice: item.salePrice,
          taxIncluded: item.taxIncluded,
          discountPercent: 0,
          discountAmount: 0,
          gstRate: item.gstRate,
          cessRate: item.cessRate,
        },
      ];
    });
  }

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    const q = search.trim().toLowerCase();
    if (!q) return;
    const exactSku = items.find((it) => it.sku.toLowerCase() === q);
    if (exactSku) {
      addItemToCart(exactSku);
      setSearch('');
      return;
    }
    if (filteredItems.length === 1) {
      addItemToCart(filteredItems[0]);
      setSearch('');
    }
  }

  async function handleCheckout(printBill: boolean) {
    if (cart.length === 0) {
      setError('Add at least one item to checkout.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const today = getLocalTodayIso();
      const res = await apiClient.createDocument(business.id, {
        documentType: 'TAX_INVOICE',
        saleMode: 'CASH',
        issueDate: today,
        dueDate: today,
        partyId: selectedParty?.id || null,
        partyName: selectedParty?.name || 'Cash Sale',
        partyPhone: selectedParty?.phone || '',
        partyEmail: selectedParty?.email || '',
        partyGstin: selectedParty?.gstin || '',
        partyBillingAddress: selectedParty?.billingAddress || 'POS Counter',
        placeOfSupplyCode: selectedParty?.stateCode || business.stateCode,
        paymentMode,
        invoiceDiscountPercent: discountPercent,
        receivedAmount: calc.grandTotal,
        autoRoundOff: true,
        lines: cart,
      });
      setCart([]);
      setTendered('');
      setDiscountPercent(0);
      await onCompleted(res.document, printBill);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'POS checkout failed');
    } finally {
      setSaving(false);
    }
  }

  const cashTendered = Number(tendered) || 0;
  const changeReturn = cashTendered > calc.grandTotal ? cashTendered - calc.grandTotal : 0;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
      {/* Left Item Catalog & Barcode Search */}
      <div className="lg:col-span-7 bg-white rounded-xl border border-slate-200 shadow-xs p-4 space-y-4">
        <form onSubmit={handleSearchSubmit} className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            autoFocus={typeof window !== 'undefined' && window.innerWidth >= 768}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Scan Barcode / Enter SKU or Search Item Name (Press Enter to add)..."
            className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
          />
        </form>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 max-h-[calc(100vh-230px)] overflow-y-auto pr-1">
          {filteredItems.map((it) => (
            <button
              key={it.id}
              type="button"
              onClick={() => addItemToCart(it)}
              className="text-left p-3 rounded-xl border border-slate-200 hover:border-blue-500 hover:bg-blue-50/40 transition cursor-pointer flex flex-col justify-between gap-2"
            >
              <div>
                <div className="font-semibold text-xs text-slate-900 line-clamp-2">{it.name}</div>
                <div className="text-[10px] text-slate-400 mt-0.5 font-mono">
                  {it.sku || it.hsnSac || it.itemType}
                </div>
              </div>
              <div className="flex items-center justify-between pt-1 border-t border-slate-100">
                <span className="font-bold text-sm text-blue-800 tabular-nums">
                  {formatInr(it.salePrice)}
                </span>
                <span className="text-[10px] font-medium text-slate-500">
                  {it.itemType === 'PRODUCT' ? `${it.stockQty} ${it.unit}` : 'SVC'}
                </span>
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Right POS Checkout Panel */}
      <div className="lg:col-span-5 bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden flex flex-col">
        <div className="p-3.5 bg-slate-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShoppingCart className="w-4 h-4 text-rose-400" />
            <span className="font-bold text-sm">POS Counter Bill</span>
          </div>
          <span className="text-xs text-slate-300">{cart.length} item(s)</span>
        </div>

        <div className="p-3.5 border-b border-slate-200 bg-slate-50">
          <select
            value={selectedPartyId}
            onChange={(e) => setSelectedPartyId(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium"
          >
            <option value="">Walk-in / Cash Sale</option>
            {parties.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} {p.phone ? `(${p.phone})` : ''}
              </option>
            ))}
          </select>
        </div>

        {error && (
          <div className="m-3 p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs">
            {error}
          </div>
        )}

        <div className="divide-y divide-slate-100 max-h-[280px] overflow-y-auto">
          {cart.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              Click items on the left or scan a barcode to add to POS bill.
            </div>
          ) : (
            cart.map((row, idx) => {
              const computed = calc.lines[idx];
              return (
                <div
                  key={`${row.itemId}-${idx}`}
                  className="p-3 flex flex-wrap items-center justify-between gap-2"
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-slate-900 truncate">{row.name}</div>
                    <div className="text-[10px] text-slate-500 tabular-nums">
                      {formatInr(row.unitPrice)} x {row.quantity} (GST {row.gstRate}%)
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        setCart((prev) =>
                          prev
                            .map((r, i) => (i === idx ? { ...r, quantity: r.quantity - 1 } : r))
                            .filter((r) => r.quantity > 0),
                        )
                      }
                      className="p-1 rounded border border-slate-300 hover:bg-slate-100 cursor-pointer"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <span className="w-7 text-center text-xs font-bold tabular-nums">
                      {row.quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setCart((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, quantity: r.quantity + 1 } : r)),
                        )
                      }
                      className="p-1 rounded border border-slate-300 hover:bg-slate-100 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>
                  <div className="w-20 text-right text-xs font-bold tabular-nums">
                    {formatInr(computed?.lineTotal || 0)}
                  </div>
                  <button
                    type="button"
                    onClick={() => setCart((prev) => prev.filter((_, i) => i !== idx))}
                    className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })
          )}
        </div>

        {/* Totals & Tender */}
        <div className="p-4 bg-slate-50 border-t border-slate-200 space-y-3">
          <div className="space-y-1 text-xs">
            <div className="flex justify-between text-slate-600">
              <span>Taxable Subtotal</span>
              <span className="tabular-nums">{formatInr(calc.subTotalTaxable)}</span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>GST ({calc.supplyType === 'INTRA_STATE' ? 'CGST+SGST' : 'IGST'})</span>
              <span className="tabular-nums">{formatInr(calc.totalTaxAmount)}</span>
            </div>
            <div className="flex justify-between items-center text-slate-600">
              <span>Bill Discount %</span>
              <input
                type="number"
                min="0"
                max="100"
                value={discountPercent}
                onChange={(e) =>
                  setDiscountPercent(Math.min(100, Math.max(0, Number(e.target.value) || 0)))
                }
                className="w-16 px-2 py-0.5 rounded border border-slate-300 bg-white text-right text-xs"
              />
            </div>
            <div className="flex justify-between pt-2 border-t border-slate-300 text-base font-extrabold text-slate-900">
              <span>Net Payable</span>
              <span className="tabular-nums text-blue-800">{formatInr(calc.grandTotal)}</span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[10px] font-semibold uppercase text-slate-500 mb-1">
                Payment Mode
              </label>
              <select
                value={paymentMode}
                onChange={(e) => setPaymentMode(e.target.value as PaymentMode)}
                className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold"
              >
                <option value="CASH">Cash</option>
                <option value="UPI">UPI / QR</option>
                <option value="CARD">Card</option>
                <option value="BANK_TRANSFER">Bank Transfer</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-semibold uppercase text-slate-500 mb-1">
                Cash Received (₹)
              </label>
              <input
                type="number"
                step="1"
                value={tendered}
                onChange={(e) => setTendered(e.target.value)}
                placeholder={String(calc.grandTotal)}
                className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-xs text-right font-semibold"
              />
            </div>
          </div>

          {changeReturn > 0 && (
            <div className="p-2 rounded-lg bg-emerald-50 border border-emerald-200 flex justify-between text-xs font-bold text-emerald-800">
              <span>Change to Return</span>
              <span className="tabular-nums">{formatInr(changeReturn)}</span>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              disabled={saving || cart.length === 0}
              onClick={() => handleCheckout(false)}
              className="py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              Save POS Bill
            </button>
            <button
              type="button"
              disabled={saving || cart.length === 0}
              onClick={() => handleCheckout(true)}
              className="inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-[#ed1c24] hover:bg-red-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              <Printer className="w-3.5 h-3.5" /> Save &amp; Print
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
