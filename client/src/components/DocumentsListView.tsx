import React, { useState } from 'react';
import { formatInr } from '@shared/gst.js';
import type { BillingDocument, DocumentType, PaymentMode } from '@shared/types.js';
import {
  Copy,
  Download,
  Edit3,
  FileCheck2,
  IndianRupee,
  Paperclip,
  Plus,
  Printer,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { DOCUMENT_TYPE_META, formatDateDisplay, getLocalTodayIso, STATUS_BADGE_MAP } from '../lib/formatters.js';
import { BillAttachmentViewerModal } from './UploadPurchaseBillModal.js';

interface DocumentsListViewProps {
  documents: BillingDocument[];
  loading: boolean;
  activeTypeFilter: DocumentType | 'ALL';
  onChangeTypeFilter: (t: DocumentType | 'ALL') => void;
  onCreateNew: (type: DocumentType) => void;
  onEdit: (doc: BillingDocument) => void;
  onDuplicate: (doc: BillingDocument) => void;
  onPrint: (doc: BillingDocument) => void;
  onDelete: (doc: BillingDocument) => void;
  onConvertEstimate: (doc: BillingDocument) => void;
  onUploadPurchaseBill?: () => void;
  onRecordPayment: (
    doc: BillingDocument,
    payload: {
      amount: number;
      paymentDate: string;
      paymentMode: PaymentMode;
      referenceNo: string;
      notes: string;
    },
  ) => Promise<void>;
  onExportCsv: () => void;
}

const TYPE_TABS: Array<{ key: DocumentType | 'ALL'; label: string }> = [
  { key: 'ALL', label: 'All Transactions' },
  { key: 'TAX_INVOICE', label: 'Sale Invoices' },
  { key: 'ESTIMATE', label: 'Estimates' },
  { key: 'SALE_ORDER', label: 'Sale Orders' },
  { key: 'DELIVERY_CHALLAN', label: 'Delivery Challans' },
  { key: 'CREDIT_NOTE', label: 'Sale Return / CN' },
  { key: 'PURCHASE_BILL', label: 'Purchase Bills' },
  { key: 'DEBIT_NOTE', label: 'Purchase Return / DN' },
];

export const DocumentsListView: React.FC<DocumentsListViewProps> = ({
  documents,
  loading,
  activeTypeFilter,
  onChangeTypeFilter,
  onCreateNew,
  onEdit,
  onDuplicate,
  onPrint,
  onDelete,
  onConvertEstimate,
  onUploadPurchaseBill,
  onRecordPayment,
  onExportCsv,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [viewingAttachmentDoc, setViewingAttachmentDoc] = useState<BillingDocument | null>(null);
  const [paymentDoc, setPaymentDoc] = useState<BillingDocument | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payDate, setPayDate] = useState(() => getLocalTodayIso());
  const [payMode, setPayMode] = useState<PaymentMode>('UPI');
  const [payRef, setPayRef] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [savingPay, setSavingPay] = useState(false);
  const [payError, setPayError] = useState('');
  const [listError, setListError] = useState('');

  const filtered = documents.filter((d) => {
    if (activeTypeFilter !== 'ALL' && d.documentType !== activeTypeFilter) return false;
    if (statusFilter !== 'ALL' && d.status !== statusFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      const hay = `${d.documentNumber} ${d.partyName} ${d.partyGstin} ${d.partyPhone}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  function openPaymentModal(doc: BillingDocument) {
    setPaymentDoc(doc);
    setPayAmount(String(doc.balanceDue));
    setPayDate(getLocalTodayIso());
    setPayMode('UPI');
    setPayRef('');
    setPayNotes('');
    setPayError('');
  }

  async function handleSubmitPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!paymentDoc) return;
    setPayError('');
    const amt = Number(payAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setPayError('Enter a valid positive payment amount.');
      return;
    }
    setSavingPay(true);
    try {
      await onRecordPayment(paymentDoc, {
        amount: amt,
        paymentDate: payDate,
        paymentMode: payMode,
        referenceNo: payRef,
        notes: payNotes,
      });
      setPaymentDoc(null);
    } catch (err) {
      setPayError(err instanceof Error ? err.message : 'Failed to record payment');
    } finally {
      setSavingPay(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {TYPE_TABS.map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => onChangeTypeFilter(tab.key)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  activeTypeFilter === tab.key
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={async () => {
                setListError('');
                try {
                  await onExportCsv();
                } catch (err) {
                  setListError(err instanceof Error ? err.message : 'Failed to export CSV');
                }
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> Excel / CSV
            </button>
            {onUploadPurchaseBill &&
              (activeTypeFilter === 'PURCHASE_BILL' || activeTypeFilter === 'ALL') && (
                <button
                  type="button"
                  onClick={onUploadPurchaseBill}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-blue-300 bg-blue-50 hover:bg-blue-100 text-blue-800 text-xs font-semibold cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" /> Upload Purchase Bill
                </button>
              )}
            <button
              type="button"
              onClick={() =>
                onCreateNew(activeTypeFilter === 'ALL' ? 'TAX_INVOICE' : activeTypeFilter)
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#ed1c24] hover:bg-red-700 text-white text-xs font-semibold shadow-xs cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Add{' '}
              {activeTypeFilter === 'ALL'
                ? 'Sale'
                : DOCUMENT_TYPE_META[activeTypeFilter].shortLabel}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by invoice #, party name, GSTIN or phone..."
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white focus:ring-2 focus:ring-blue-500 outline-none"
          >
            <option value="ALL">All Statuses</option>
            <option value="PAID">Paid</option>
            <option value="PARTIAL">Partial</option>
            <option value="UNPAID">Unpaid</option>
            <option value="CONVERTED">Converted</option>
            <option value="DRAFT">Draft</option>
            <option value="CANCELLED">Cancelled</option>
          </select>
        </div>
        {listError && (
          <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs">
            {listError}
          </div>
        )}
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading transactions...</div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <p className="text-sm text-slate-500">No matching billing documents found.</p>
            <button
              type="button"
              onClick={() =>
                onCreateNew(activeTypeFilter === 'ALL' ? 'TAX_INVOICE' : activeTypeFilter)
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 text-white text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Create First Document
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500 uppercase border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3 text-left font-semibold">Date &amp; Doc #</th>
                  <th className="px-4 py-3 text-left font-semibold">Party &amp; POS</th>
                  <th className="px-4 py-3 text-right font-semibold">Taxable</th>
                  <th className="px-4 py-3 text-right font-semibold">GST</th>
                  <th className="px-4 py-3 text-right font-semibold">Total</th>
                  <th className="px-4 py-3 text-right font-semibold">Balance</th>
                  <th className="px-4 py-3 text-center font-semibold">Status</th>
                  <th className="px-4 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((doc) => {
                  const tMeta = DOCUMENT_TYPE_META[doc.documentType];
                  const sMeta = STATUS_BADGE_MAP[doc.status];
                  const isConvertible =
                    (doc.documentType === 'ESTIMATE' ||
                      doc.documentType === 'SALE_ORDER' ||
                      doc.documentType === 'DELIVERY_CHALLAN') &&
                    doc.status !== 'CONVERTED';
                  const hasPayment =
                    doc.documentType !== 'ESTIMATE' &&
                    doc.documentType !== 'SALE_ORDER' &&
                    doc.documentType !== 'DELIVERY_CHALLAN';
                  return (
                    <tr key={doc.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">{doc.documentNumber}</div>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          <span
                            className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${tMeta.badgeClass}`}
                          >
                            {tMeta.shortLabel}
                          </span>
                          <span className="text-[11px] text-slate-500">
                            {formatDateDisplay(doc.issueDate)}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-800">{doc.partyName}</div>
                        <div className="text-[11px] text-slate-500">
                          {doc.partyGstin ? `GSTIN: ${doc.partyGstin} • ` : ''}
                          {doc.supplyType === 'INTRA_STATE' ? 'CGST+SGST' : 'IGST'} (
                          {doc.placeOfSupplyName})
                        </div>
                        {doc.convertedToDocumentNumber && (
                          <div className="text-[11px] text-indigo-600 font-medium">
                            → Converted to {doc.convertedToDocumentNumber}
                          </div>
                        )}
                        {doc.attachmentDataUrl && (
                          <button
                            type="button"
                            onClick={() => setViewingAttachmentDoc(doc)}
                            className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-[10.5px] font-semibold cursor-pointer"
                          >
                            <Paperclip className="w-3 h-3" />
                            View Uploaded Bill
                          </button>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-slate-700">
                        {formatInr(doc.subTotalTaxable)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-slate-700">
                        {formatInr(doc.totalTaxAmount)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums font-bold text-slate-900">
                        {formatInr(doc.grandTotal)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums font-semibold">
                        {!hasPayment ? (
                          <span className="text-slate-400">—</span>
                        ) : doc.balanceDue > 0 ? (
                          <span className="text-rose-600">{formatInr(doc.balanceDue)}</span>
                        ) : (
                          <span className="text-emerald-600">₹0.00</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <span
                          className={`inline-block text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${sMeta.className}`}
                        >
                          {sMeta.label}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onPrint(doc)}
                            className="p-1.5 rounded-lg text-slate-600 hover:text-blue-700 hover:bg-blue-50 cursor-pointer"
                            title="Print / Preview"
                          >
                            <Printer className="w-4 h-4" />
                          </button>
                          {isConvertible && (
                            <button
                              type="button"
                              onClick={() => onConvertEstimate(doc)}
                              className="p-1.5 rounded-lg text-indigo-600 hover:bg-indigo-50 cursor-pointer"
                              title="Convert to Sale Invoice"
                            >
                              <FileCheck2 className="w-4 h-4" />
                            </button>
                          )}
                          {hasPayment && doc.balanceDue > 0 && doc.status !== 'CANCELLED' && (
                            <button
                              type="button"
                              onClick={() => openPaymentModal(doc)}
                              className="p-1.5 rounded-lg text-emerald-600 hover:bg-emerald-50 cursor-pointer"
                              title="Record Payment"
                            >
                              <IndianRupee className="w-4 h-4" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onEdit(doc)}
                            className="p-1.5 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                            title="Edit"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDuplicate(doc)}
                            className="p-1.5 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                            title="Duplicate"
                          >
                            <Copy className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDelete(doc)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                            title="Delete"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {viewingAttachmentDoc && (
        <BillAttachmentViewerModal
          doc={viewingAttachmentDoc}
          onClose={() => setViewingAttachmentDoc(null)}
        />
      )}

      {paymentDoc && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-md max-h-[90vh] overflow-y-auto p-6">
            <h3 className="text-base font-bold text-slate-900 mb-1">Record Payment</h3>
            <p className="text-xs text-slate-500 mb-4">
              {paymentDoc.documentNumber} • {paymentDoc.partyName} • Balance Due:{' '}
              <strong className="text-rose-600">{formatInr(paymentDoc.balanceDue)}</strong>
            </p>
            {payError && (
              <div className="mb-3 p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs">
                {payError}
              </div>
            )}
            <form onSubmit={handleSubmitPayment} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Amount (₹)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    max={paymentDoc.balanceDue}
                    required
                    value={payAmount}
                    onChange={(e) => setPayAmount(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Date</label>
                  <input
                    type="date"
                    required
                    value={payDate}
                    onChange={(e) => setPayDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Mode</label>
                  <select
                    value={payMode}
                    onChange={(e) => setPayMode(e.target.value as PaymentMode)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                  >
                    <option value="UPI">UPI</option>
                    <option value="CASH">Cash</option>
                    <option value="BANK_TRANSFER">Bank Transfer / NEFT</option>
                    <option value="CHEQUE">Cheque</option>
                    <option value="CARD">Card</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Ref / UTR No
                  </label>
                  <input
                    type="text"
                    value={payRef}
                    onChange={(e) => setPayRef(e.target.value)}
                    placeholder="Optional"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Notes</label>
                <input
                  type="text"
                  value={payNotes}
                  onChange={(e) => setPayNotes(e.target.value)}
                  placeholder="Optional payment note"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPaymentDoc(null)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingPay}
                  className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
                >
                  {savingPay ? 'Saving...' : 'Save Payment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
