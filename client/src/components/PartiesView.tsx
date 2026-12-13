import React, { useEffect, useState } from 'react';
import { formatInr } from '@shared/gst.js';
import { INDIAN_STATES, validateGstin } from '@shared/indian-states.js';
import type {
  BillingDocument,
  Party,
  PartyPaymentVoucher,
  PartyType,
  VoucherType,
} from '@shared/types.js';
import {
  CheckCircle2,
  Edit3,
  MessageCircle,
  Plus,
  Printer,
  Search,
  Trash2,
  Users,
} from 'lucide-react';
import { apiClient } from '../lib/api.js';
import { DOCUMENT_TYPE_META, formatDateDisplay, STATUS_BADGE_MAP } from '../lib/formatters.js';

export interface PartyWithStats extends Party {
  totalBilled?: number;
  currentReceivable?: number;
  currentPayable?: number;
}

interface PartiesViewProps {
  businessId: string;
  parties: PartyWithStats[];
  onCreateParty: (payload: Partial<Party>) => Promise<Party>;
  onUpdateParty: (id: string, payload: Partial<Party>) => Promise<Party>;
  onDeleteParty: (id: string) => Promise<void>;
  onPrintDocument: (doc: BillingDocument) => void;
  onQuickVoucher: (party: Party, voucherType: VoucherType) => void;
}

export const PartiesView: React.FC<PartiesViewProps> = ({
  businessId,
  parties,
  onCreateParty,
  onUpdateParty,
  onDeleteParty,
  onPrintDocument,
  onQuickVoucher,
}) => {
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string>('');
  const [editing, setEditing] = useState<Party | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  const [ledgerDocs, setLedgerDocs] = useState<BillingDocument[]>([]);
  const [ledgerVouchers, setLedgerVouchers] = useState<PartyPaymentVoucher[]>([]);
  const [loadingLedger, setLoadingLedger] = useState(false);

  const filtered = parties.filter((p) => {
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    return (
      p.name.toLowerCase().includes(q) ||
      p.phone.toLowerCase().includes(q) ||
      p.gstin.toLowerCase().includes(q)
    );
  });

  const selectedParty =
    filtered.find((p) => p.id === selectedId) || filtered[0] || parties[0] || null;

  useEffect(() => {
    if (!selectedParty?.id) {
      setLedgerDocs([]);
      setLedgerVouchers([]);
      return;
    }
    let active = true;
    setLoadingLedger(true);
    apiClient
      .getPartyLedger(businessId, selectedParty.id)
      .then((res) => {
        if (active) {
          setLedgerDocs(res.documents);
          setLedgerVouchers(res.vouchers);
        }
      })
      .catch(() => {
        if (active) {
          setLedgerDocs([]);
          setLedgerVouchers([]);
        }
      })
      .finally(() => {
        if (active) setLoadingLedger(false);
      });
    return () => {
      active = false;
    };
  }, [businessId, selectedParty?.id, parties]);

  function openWhatsAppReminder(p: PartyWithStats) {
    const receivable = p.currentReceivable || 0;
    const msg = encodeURIComponent(
      `Namaste ${p.name}, gentle payment reminder: pending balance of ${formatInr(receivable)}. Thank you!`,
    );
    const rawDigits = p.phone.replace(/\D/g, '');
    if (!rawDigits) return;
    const digits = rawDigits.length === 10 ? `91${rawDigits}` : rawDigits;
    window.open(`https://wa.me/${digits}?text=${msg}`, '_blank', 'noopener,noreferrer');
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
      {/* Left Master List (Vyapar Split Pane) */}
      <div className="lg:col-span-4 bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden flex flex-col max-h-[calc(100vh-140px)]">
        <div className="p-3 border-b border-slate-200 space-y-2.5 bg-slate-50">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-600">
              Parties ({filtered.length})
            </h2>
            <button
              type="button"
              onClick={() => {
                setEditing(null);
                setModalOpen(true);
              }}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#ed1c24] hover:bg-red-700 text-white text-xs font-bold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Add Party
            </button>
          </div>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search party name, GSTIN, phone..."
              className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>

        <div className="overflow-y-auto divide-y divide-slate-100">
          {filtered.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-400">No parties match.</div>
          ) : (
            filtered.map((p) => {
              const active = selectedParty?.id === p.id;
              const rec = p.currentReceivable || 0;
              const pay = p.currentPayable || 0;
              const net = rec - pay;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSelectedId(p.id)}
                  className={`w-full text-left px-4 py-3 flex items-center justify-between gap-2 transition cursor-pointer ${
                    active ? 'bg-blue-50/90 border-l-4 border-l-blue-700' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-sm text-slate-900 truncate">{p.name}</div>
                    <div className="text-[11px] text-slate-500 truncate">
                      {p.gstin || p.phone || p.stateName}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    {net > 0 ? (
                      <>
                        <div className="text-xs font-bold text-emerald-700 tabular-nums">
                          {formatInr(net)}
                        </div>
                        <div className="text-[10px] text-emerald-600">You&apos;ll Get</div>
                      </>
                    ) : net < 0 ? (
                      <>
                        <div className="text-xs font-bold text-rose-600 tabular-nums">
                          {formatInr(Math.abs(net))}
                        </div>
                        <div className="text-[10px] text-rose-500">You&apos;ll Pay</div>
                      </>
                    ) : (
                      <div className="text-xs font-medium text-slate-400">₹0.00</div>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Right Detail Pane */}
      <div className="lg:col-span-8 space-y-4">
        {!selectedParty ? (
          <div className="bg-white rounded-xl border border-slate-200 p-12 text-center text-sm text-slate-500">
            <Users className="w-8 h-8 mx-auto text-slate-300 mb-2" />
            Select or create a party to view their details and transaction ledger.
          </div>
        ) : (
          <>
            <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-lg font-bold text-slate-900">{selectedParty.name}</h3>
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                      {selectedParty.partyType}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 mt-1 space-y-0.5">
                    {selectedParty.phone && <div>Phone: {selectedParty.phone}</div>}
                    {selectedParty.email && <div>Email: {selectedParty.email}</div>}
                    {selectedParty.gstin && (
                      <div className="font-mono">
                        GSTIN: {selectedParty.gstin} ({selectedParty.stateCode} -{' '}
                        {selectedParty.stateName})
                      </div>
                    )}
                    {selectedParty.billingAddress && (
                      <div>Address: {selectedParty.billingAddress}</div>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onQuickVoucher(selectedParty, 'PAYMENT_IN')}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                  >
                    + Payment In
                  </button>
                  <button
                    type="button"
                    onClick={() => onQuickVoucher(selectedParty, 'PAYMENT_OUT')}
                    className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold cursor-pointer"
                  >
                    - Payment Out
                  </button>
                  {(selectedParty.currentReceivable || 0) > 0 && selectedParty.phone && (
                    <button
                      type="button"
                      onClick={() => openWhatsAppReminder(selectedParty)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-emerald-300 bg-emerald-50 text-emerald-700 text-xs font-semibold cursor-pointer"
                    >
                      <MessageCircle className="w-3.5 h-3.5" /> Reminder
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setEditing(selectedParty);
                      setModalOpen(true);
                    }}
                    className="p-1.5 rounded-lg border border-slate-300 text-slate-600 hover:bg-slate-50 cursor-pointer"
                    title="Edit Party"
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteParty(selectedParty.id)}
                    className="p-1.5 rounded-lg border border-slate-300 text-slate-500 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                    title="Delete Party"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 border-t border-slate-100 text-xs">
                <div>
                  <div className="text-slate-400">Total Billed</div>
                  <div className="font-bold text-slate-900 text-sm tabular-nums">
                    {formatInr(selectedParty.totalBilled || 0)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">Receivable (To Collect)</div>
                  <div className="font-bold text-emerald-700 text-sm tabular-nums">
                    {formatInr(selectedParty.currentReceivable || 0)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">Payable (To Pay)</div>
                  <div className="font-bold text-rose-600 text-sm tabular-nums">
                    {formatInr(selectedParty.currentPayable || 0)}
                  </div>
                </div>
              </div>
            </div>

            {/* Party Transactions Table */}
            <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                  Party Transactions &amp; Payment Vouchers
                </h4>
              </div>
              {loadingLedger ? (
                <div className="p-6 text-center text-xs text-slate-500">
                  Loading party transactions...
                </div>
              ) : ledgerDocs.length === 0 && ledgerVouchers.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-400">
                  No invoices or payment vouchers recorded for {selectedParty.name} yet.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 text-slate-500 uppercase border-b border-slate-200">
                      <tr>
                        <th className="px-4 py-2.5 text-left">Type</th>
                        <th className="px-4 py-2.5 text-left">Number</th>
                        <th className="px-4 py-2.5 text-left">Date</th>
                        <th className="px-4 py-2.5 text-right">Total</th>
                        <th className="px-4 py-2.5 text-right">Balance</th>
                        <th className="px-4 py-2.5 text-center">Status</th>
                        <th className="px-4 py-2.5 text-right">Print</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {ledgerDocs.map((d) => {
                        const tMeta = DOCUMENT_TYPE_META[d.documentType];
                        const sMeta = STATUS_BADGE_MAP[d.status];
                        return (
                          <tr key={d.id} className="hover:bg-slate-50/70">
                            <td className="px-4 py-2.5">
                              <span
                                className={`inline-block text-[10px] font-semibold px-1.5 py-0.5 rounded border ${tMeta.badgeClass}`}
                              >
                                {tMeta.shortLabel}
                              </span>
                            </td>
                            <td className="px-4 py-2.5 font-semibold text-slate-900">
                              {d.documentNumber}
                            </td>
                            <td className="px-4 py-2.5 text-slate-600">
                              {formatDateDisplay(d.issueDate)}
                            </td>
                            <td className="px-4 py-2.5 text-right tabular-nums font-semibold">
                              {formatInr(d.grandTotal)}
                            </td>
                            <td className="px-4 py-2.5 text-right tabular-nums">
                              {formatInr(d.balanceDue)}
                            </td>
                            <td className="px-4 py-2.5 text-center">
                              <span
                                className={`inline-block text-[10px] font-semibold px-2 py-0.5 rounded-full border ${sMeta.className}`}
                              >
                                {sMeta.label}
                              </span>
                            </td>
                            <td className="px-4 py-2.5 text-right">
                              <button
                                type="button"
                                onClick={() => onPrintDocument(d)}
                                className="p-1 rounded text-slate-600 hover:text-blue-700 cursor-pointer"
                              >
                                <Printer className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                      {ledgerVouchers.map((v) => (
                        <tr key={v.id} className="hover:bg-slate-50/70 bg-emerald-50/20">
                          <td className="px-4 py-2.5">
                            <span className="inline-block text-[10px] font-semibold px-1.5 py-0.5 rounded border bg-emerald-50 text-emerald-700 border-emerald-200">
                              {v.voucherType === 'PAYMENT_IN' ? 'Payment In' : 'Payment Out'}
                            </span>
                          </td>
                          <td className="px-4 py-2.5 font-semibold text-slate-900">
                            {v.receiptNumber}
                          </td>
                          <td className="px-4 py-2.5 text-slate-600">
                            {formatDateDisplay(v.paymentDate)}
                          </td>
                          <td className="px-4 py-2.5 text-right tabular-nums font-semibold">
                            {formatInr(v.amount)}
                          </td>
                          <td className="px-4 py-2.5 text-right text-slate-400">—</td>
                          <td className="px-4 py-2.5 text-center">
                            <span className="text-[10px] text-slate-600">{v.paymentMode}</span>
                          </td>
                          <td className="px-4 py-2.5 text-right text-slate-400">
                            {v.linkedDocumentNumber || '—'}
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
        <PartyFormModal
          initial={editing}
          onClose={() => setModalOpen(false)}
          onSave={async (payload) => {
            if (editing) {
              await onUpdateParty(editing.id, payload);
            } else {
              const created = await onCreateParty(payload);
              setSelectedId(created.id);
            }
            setModalOpen(false);
          }}
        />
      )}
    </div>
  );
};

export const PartyFormModal: React.FC<{
  initial: Party | null;
  onClose: () => void;
  onSave: (payload: Partial<Party>) => Promise<void>;
}> = ({ initial, onClose, onSave }) => {
  const [name, setName] = useState(initial?.name || '');
  const [partyType, setPartyType] = useState<PartyType>(initial?.partyType || 'CUSTOMER');
  const [phone, setPhone] = useState(initial?.phone || '');
  const [email, setEmail] = useState(initial?.email || '');
  const [gstin, setGstin] = useState(initial?.gstin || '');
  const [stateCode, setStateCode] = useState(initial?.stateCode || '27');
  const [billingAddress, setBillingAddress] = useState(initial?.billingAddress || '');
  const [shippingAddress, setShippingAddress] = useState(initial?.shippingAddress || '');
  const [creditLimit, setCreditLimit] = useState(String(initial?.creditLimit ?? 0));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const gstinCheck = validateGstin(gstin);

  function handleGstinChange(val: string) {
    const upper = val.toUpperCase();
    setGstin(upper);
    const check = validateGstin(upper);
    if (check.stateCode) {
      setStateCode(check.stateCode);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!gstinCheck.valid) {
      setError(gstinCheck.error || 'Invalid GSTIN');
      return;
    }
    setError('');
    setSaving(true);
    try {
      await onSave({
        name,
        partyType,
        phone,
        email,
        gstin: gstinCheck.normalized,
        stateCode,
        billingAddress,
        shippingAddress: shippingAddress || billingAddress,
        creditLimit: Number(creditLimit) || 0,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save party');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-lg p-6 max-h-[90vh] overflow-y-auto">
        <h3 className="text-base font-bold text-slate-900 mb-4">
          {initial ? 'Edit Party' : 'Add New Party / Customer'}
        </h3>
        {error && (
          <div className="mb-3 p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs">
            {error}
          </div>
        )}
        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Party / Business Name *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Shree Ganesh Traders"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Type</label>
              <select
                value={partyType}
                onChange={(e) => setPartyType(e.target.value as PartyType)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
              >
                <option value="CUSTOMER">Customer</option>
                <option value="SUPPLIER">Supplier</option>
                <option value="BOTH">Both</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                GSTIN (Optional for B2C)
              </label>
              <input
                type="text"
                maxLength={15}
                value={gstin}
                onChange={(e) => handleGstinChange(e.target.value)}
                placeholder="15-digit GSTIN"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono uppercase"
              />
              {gstin && gstinCheck.valid && (
                <p className="text-[11px] text-emerald-600 mt-1 flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3" /> Valid GSTIN ({gstinCheck.stateName})
                </p>
              )}
              {gstin && !gstinCheck.valid && (
                <p className="text-[11px] text-rose-600 mt-1">{gstinCheck.error}</p>
              )}
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">State</label>
              <select
                value={stateCode}
                onChange={(e) => setStateCode(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
              >
                {INDIAN_STATES.map((s) => (
                  <option key={s.code} value={s.code}>
                    {s.code} - {s.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Phone</label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 98..."
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Email</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="accounts@party.in"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Credit Limit (₹)
              </label>
              <input
                type="number"
                min="0"
                value={creditLimit}
                onChange={(e) => setCreditLimit(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Billing Address
            </label>
            <textarea
              rows={2}
              value={billingAddress}
              onChange={(e) => setBillingAddress(e.target.value)}
              placeholder="Shop/Building, Street, City, Pincode"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Shipping Address (defaults to Billing if empty)
            </label>
            <textarea
              rows={2}
              value={shippingAddress}
              onChange={(e) => setShippingAddress(e.target.value)}
              placeholder="Optional separate delivery address"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>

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
              {saving ? 'Saving...' : initial ? 'Update Party' : 'Save Party'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
