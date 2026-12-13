import React, { useEffect, useState } from 'react';
import { formatInr } from '@shared/gst.js';
import { GST_RATES } from '@shared/indian-states.js';
import type {
  BankAccount,
  BillingDocument,
  CashAdjustment,
  ChequeRecord,
  ChequeStatus,
  ExpenseRecord,
  LoanAccount,
  OtherIncomeRecord,
  Party,
  PartyPaymentVoucher,
  PaymentMode,
  VoucherType,
} from '@shared/types.js';
import { ArrowUpDown, CreditCard, Landmark, Plus, Trash2, Wallet } from 'lucide-react';
import { formatDateDisplay, getLocalTodayIso } from '../lib/formatters.js';

// ---------------- PAYMENT IN / PAYMENT OUT VOUCHERS ----------------
export const VouchersView: React.FC<{
  voucherType: VoucherType;
  vouchers: PartyPaymentVoucher[];
  parties: Party[];
  documents: BillingDocument[];
  openCreateTrigger?: number;
  onCreateVoucher: (payload: Record<string, unknown>) => Promise<void>;
  onDeleteVoucher: (id: string) => Promise<void>;
}> = ({
  voucherType,
  vouchers,
  parties,
  documents,
  openCreateTrigger,
  onCreateVoucher,
  onDeleteVoucher,
}) => {
  const [modalOpen, setModalOpen] = useState(false);
  const [partyId, setPartyId] = useState('');
  const [partyName, setPartyName] = useState('');
  const [amount, setAmount] = useState('');
  const [paymentDate, setPaymentDate] = useState(() => getLocalTodayIso());
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('UPI');
  const [referenceNo, setReferenceNo] = useState('');
  const [linkedDocumentId, setLinkedDocumentId] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (openCreateTrigger && openCreateTrigger > 0) {
      setError('');
      setModalOpen(true);
    }
  }, [openCreateTrigger]);

  const filteredVouchers = vouchers.filter((v) => v.voucherType === voucherType);
  const openDocs = documents.filter((d) => {
    if (d.balanceDue <= 0 || d.status === 'DRAFT' || d.status === 'CANCELLED') return false;
    if (voucherType === 'PAYMENT_IN') {
      return d.documentType === 'TAX_INVOICE' || d.documentType === 'DEBIT_NOTE';
    }
    return d.documentType === 'PURCHASE_BILL';
  });

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    const amt = Number(amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setError('Amount must be greater than zero.');
      return;
    }
    setSaving(true);
    try {
      await onCreateVoucher({
        voucherType,
        partyId: partyId || null,
        partyName,
        paymentDate,
        paymentMode,
        amount: amt,
        referenceNo,
        linkedDocumentId: linkedDocumentId || null,
        notes,
      });
      setModalOpen(false);
      setPartyId('');
      setPartyName('');
      setAmount('');
      setReferenceNo('');
      setLinkedDocumentId('');
      setNotes('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save voucher');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs flex items-center justify-between">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            {voucherType === 'PAYMENT_IN' ? 'Payment-In Receipts' : 'Payment-Out Vouchers'}
          </h2>
          <p className="text-xs text-slate-500">
            {voucherType === 'PAYMENT_IN'
              ? 'Record customer payments received and settle unpaid invoices'
              : 'Record supplier payouts and settle unpaid purchase bills'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#ed1c24] hover:bg-red-700 text-white text-xs font-bold cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" /> Add{' '}
          {voucherType === 'PAYMENT_IN' ? 'Payment-In' : 'Payment-Out'}
        </button>
      </div>

      {error && !modalOpen && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs">
          {error}
        </div>
      )}

      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        {filteredVouchers.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            No {voucherType === 'PAYMENT_IN' ? 'Payment-In' : 'Payment-Out'} vouchers recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500 uppercase border-b border-slate-200">
              <tr>
                <th className="px-4 py-3 text-left">Receipt #</th>
                <th className="px-4 py-3 text-left">Date</th>
                <th className="px-4 py-3 text-left">Party</th>
                <th className="px-4 py-3 text-left">Mode &amp; Ref</th>
                <th className="px-4 py-3 text-left">Linked Bill</th>
                <th className="px-4 py-3 text-right">Amount</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredVouchers.map((v) => (
                <tr key={v.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 font-semibold text-slate-900">{v.receiptNumber}</td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    {formatDateDisplay(v.paymentDate)}
                  </td>
                  <td className="px-4 py-3 font-medium text-slate-800">{v.partyName}</td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    {v.paymentMode} {v.referenceNo ? `(${v.referenceNo})` : ''}
                  </td>
                  <td className="px-4 py-3 text-xs text-blue-700 font-medium">
                    {v.linkedDocumentNumber || 'On Account'}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums font-bold text-slate-900">
                    {formatInr(v.amount)}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={async () => {
                        setError('');
                        try {
                          await onDeleteVoucher(v.id);
                        } catch (err) {
                          setError(err instanceof Error ? err.message : 'Failed to delete voucher');
                        }
                      }}
                      className="p-1.5 rounded text-slate-400 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        )}
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-md max-h-[90vh] overflow-y-auto p-6">
            <h3 className="text-base font-bold text-slate-900 mb-4">
              {voucherType === 'PAYMENT_IN' ? 'New Payment-In Receipt' : 'New Payment-Out Voucher'}
            </h3>
            {error && (
              <div className="mb-3 p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs">
                {error}
              </div>
            )}
            <form onSubmit={handleSubmit} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Party *</label>
                <select
                  value={partyId}
                  onChange={(e) => {
                    setPartyId(e.target.value);
                    const p = parties.find((x) => x.id === e.target.value);
                    if (p) setPartyName(p.name);
                  }}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white mb-2"
                >
                  <option value="">-- Select Saved Party --</option>
                  {parties.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  required
                  value={partyName}
                  onChange={(e) => setPartyName(e.target.value)}
                  placeholder="Party name"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Link Unpaid Bill (Optional)
                </label>
                <select
                  value={linkedDocumentId}
                  onChange={(e) => {
                    setLinkedDocumentId(e.target.value);
                    const doc = openDocs.find((d) => d.id === e.target.value);
                    if (doc) {
                      setAmount(String(doc.balanceDue));
                      if (doc.partyId) setPartyId(doc.partyId);
                      setPartyName(doc.partyName);
                    }
                  }}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                >
                  <option value="">-- On Account (No specific bill) --</option>
                  {openDocs.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.documentNumber} — {d.partyName} (Due {formatInr(d.balanceDue)})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Amount (₹) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Date</label>
                  <input
                    type="date"
                    required
                    value={paymentDate}
                    onChange={(e) => setPaymentDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Mode</label>
                  <select
                    value={paymentMode}
                    onChange={(e) => setPaymentMode(e.target.value as PaymentMode)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                  >
                    <option value="UPI">UPI</option>
                    <option value="CASH">Cash</option>
                    <option value="BANK_TRANSFER">Bank Transfer</option>
                    <option value="CHEQUE">Cheque</option>
                    <option value="CARD">Card</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Ref / UTR
                  </label>
                  <input
                    type="text"
                    value={referenceNo}
                    onChange={(e) => setReferenceNo(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Notes</label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-sm cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-lg bg-blue-700 text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
                >
                  {saving ? 'Saving...' : 'Save Voucher'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

// ---------------- EXPENSES ----------------
export const ExpensesView: React.FC<{
  expenses: ExpenseRecord[];
  openCreateTrigger?: number;
  onCreateExpense: (payload: Partial<ExpenseRecord>) => Promise<void>;
  onDeleteExpense: (id: string) => Promise<void>;
}> = ({ expenses, openCreateTrigger, onCreateExpense, onDeleteExpense }) => {
  const [modalOpen, setModalOpen] = useState(false);
  const [category, setCategory] = useState('Office Rent & Utilities');
  const [expenseDate, setExpenseDate] = useState(() => getLocalTodayIso());
  const [partyName, setPartyName] = useState('');
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('CASH');
  const [amount, setAmount] = useState('');
  const [gstRate, setGstRate] = useState(0);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (openCreateTrigger && openCreateTrigger > 0) {
      setError('');
      setModalOpen(true);
    }
  }, [openCreateTrigger]);

  const totalExpenses = expenses.reduce((acc, e) => acc + e.totalAmount, 0);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    const amt = Number(amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setError('Expense amount must be greater than zero.');
      return;
    }
    setSaving(true);
    try {
      await onCreateExpense({
        category,
        expenseDate,
        partyName,
        paymentMode,
        amount: amt,
        gstRate,
        notes,
      });
      setModalOpen(false);
      setAmount('');
      setPartyName('');
      setNotes('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save expense');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900">Business Expenses</h2>
          <p className="text-xs text-slate-500">
            Total Recorded Expenses:{' '}
            <strong className="text-slate-900">{formatInr(totalExpenses)}</strong>
          </p>
        </div>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#ed1c24] hover:bg-red-700 text-white text-xs font-bold cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" /> Add Expense
        </button>
      </div>

      {error && !modalOpen && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs">
          {error}
        </div>
      )}

      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        {expenses.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            No expenses logged yet. Track rent, electricity, salaries, or travel with GST.
          </div>
        ) : (
          <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500 uppercase border-b border-slate-200">
              <tr>
                <th className="px-4 py-3 text-left">Exp #</th>
                <th className="px-4 py-3 text-left">Date</th>
                <th className="px-4 py-3 text-left">Category</th>
                <th className="px-4 py-3 text-left">Paid To</th>
                <th className="px-4 py-3 text-left">Mode</th>
                <th className="px-4 py-3 text-right">Amount</th>
                <th className="px-4 py-3 text-right">GST</th>
                <th className="px-4 py-3 text-right">Total</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {expenses.map((exp) => (
                <tr key={exp.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 font-semibold text-slate-900">{exp.expenseNumber}</td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    {formatDateDisplay(exp.expenseDate)}
                  </td>
                  <td className="px-4 py-3 font-medium text-slate-800">{exp.category}</td>
                  <td className="px-4 py-3 text-xs text-slate-600">{exp.partyName || '—'}</td>
                  <td className="px-4 py-3 text-xs text-slate-600">{exp.paymentMode}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{formatInr(exp.amount)}</td>
                  <td className="px-4 py-3 text-right tabular-nums text-xs text-slate-500">
                    {formatInr(exp.gstAmount)} ({exp.gstRate}%)
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums font-bold text-slate-900">
                    {formatInr(exp.totalAmount)}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={async () => {
                        setError('');
                        try {
                          await onDeleteExpense(exp.id);
                        } catch (err) {
                          setError(err instanceof Error ? err.message : 'Failed to delete expense');
                        }
                      }}
                      className="p-1.5 rounded text-slate-400 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        )}
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-md max-h-[90vh] overflow-y-auto p-6">
            <h3 className="text-base font-bold text-slate-900 mb-4">Add Expense</h3>
            {error && (
              <div className="mb-3 p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs">
                {error}
              </div>
            )}
            <form onSubmit={handleSubmit} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Category *
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                  >
                    <option>Office Rent &amp; Utilities</option>
                    <option>Electricity &amp; Internet</option>
                    <option>Staff Salary</option>
                    <option>Transport &amp; Freight</option>
                    <option>Tea &amp; Refreshments</option>
                    <option>Marketing &amp; Ads</option>
                    <option>Repairs &amp; Maintenance</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Date</label>
                  <input
                    type="date"
                    required
                    value={expenseDate}
                    onChange={(e) => setExpenseDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Paid To</label>
                <input
                  type="text"
                  value={partyName}
                  onChange={(e) => setPartyName(e.target.value)}
                  placeholder="Vendor / Landlord / Staff"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Amount (₹) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">GST %</label>
                  <select
                    value={gstRate}
                    onChange={(e) => setGstRate(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                  >
                    {GST_RATES.map((r) => (
                      <option key={r} value={r}>
                        {r}%
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Mode</label>
                  <select
                    value={paymentMode}
                    onChange={(e) => setPaymentMode(e.target.value as PaymentMode)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                  >
                    <option value="CASH">Cash</option>
                    <option value="UPI">UPI</option>
                    <option value="BANK_TRANSFER">Bank</option>
                    <option value="CARD">Card</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Notes</label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-sm cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-lg bg-blue-700 text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
                >
                  {saving ? 'Saving...' : 'Save Expense'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

// ---------------- OTHER INCOME ----------------
export const OtherIncomeView: React.FC<{
  otherIncomes: OtherIncomeRecord[];
  openCreateTrigger?: number;
  onCreateIncome: (payload: Partial<OtherIncomeRecord>) => Promise<void>;
  onDeleteIncome: (id: string) => Promise<void>;
}> = ({ otherIncomes, openCreateTrigger, onCreateIncome, onDeleteIncome }) => {
  const [modalOpen, setModalOpen] = useState(false);
  const [category, setCategory] = useState('Service / Commission');
  const [incomeDate, setIncomeDate] = useState(() => getLocalTodayIso());
  const [partyName, setPartyName] = useState('');
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('UPI');
  const [amount, setAmount] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (openCreateTrigger && openCreateTrigger > 0) {
      setError('');
      setModalOpen(true);
    }
  }, [openCreateTrigger]);

  const totalIncome = otherIncomes.reduce((acc, i) => acc + i.amount, 0);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    const amt = Number(amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setError('Income amount must be greater than zero.');
      return;
    }
    setSaving(true);
    try {
      await onCreateIncome({
        category,
        incomeDate,
        partyName,
        paymentMode,
        amount: amt,
        notes,
      });
      setModalOpen(false);
      setAmount('');
      setPartyName('');
      setNotes('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save income');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs flex items-center justify-between">
        <div>
          <h2 className="text-base font-bold text-slate-900">Other Income (Non-Sale)</h2>
          <p className="text-xs text-slate-500">
            Total Other Income: <strong className="text-emerald-700">{formatInr(totalIncome)}</strong>
          </p>
        </div>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" /> Add Other Income
        </button>
      </div>

      {error && !modalOpen && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs">
          {error}
        </div>
      )}

      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        {otherIncomes.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            No other income recorded yet (Interest, Commission, Scrap Sale, Setup Fees).
          </div>
        ) : (
          <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500 uppercase border-b border-slate-200">
              <tr>
                <th className="px-4 py-3 text-left">Ref #</th>
                <th className="px-4 py-3 text-left">Date</th>
                <th className="px-4 py-3 text-left">Category</th>
                <th className="px-4 py-3 text-left">Received From</th>
                <th className="px-4 py-3 text-left">Mode</th>
                <th className="px-4 py-3 text-right">Amount</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {otherIncomes.map((inc) => (
                <tr key={inc.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 font-semibold">{inc.incomeNumber}</td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    {formatDateDisplay(inc.incomeDate)}
                  </td>
                  <td className="px-4 py-3 font-medium">{inc.category}</td>
                  <td className="px-4 py-3 text-xs text-slate-600">{inc.partyName || '—'}</td>
                  <td className="px-4 py-3 text-xs text-slate-600">{inc.paymentMode}</td>
                  <td className="px-4 py-3 text-right tabular-nums font-bold text-emerald-700">
                    {formatInr(inc.amount)}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={async () => {
                        setError('');
                        try {
                          await onDeleteIncome(inc.id);
                        } catch (err) {
                          setError(err instanceof Error ? err.message : 'Failed to delete entry');
                        }
                      }}
                      className="p-1.5 rounded text-slate-400 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        )}
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-md max-h-[90vh] overflow-y-auto p-6">
            <h3 className="text-base font-bold text-slate-900 mb-4">Record Other Income</h3>
            {error && (
              <div className="mb-3 p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs">
                {error}
              </div>
            )}
            <form onSubmit={handleSubmit} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Category
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                  >
                    <option>Service / Commission</option>
                    <option>Bank Interest</option>
                    <option>Hardware Installation Fee</option>
                    <option>Scrap / Misc Sale</option>
                    <option>Discount Received</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Date</label>
                  <input
                    type="date"
                    required
                    value={incomeDate}
                    onChange={(e) => setIncomeDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Received From
                </label>
                <input
                  type="text"
                  value={partyName}
                  onChange={(e) => setPartyName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Amount (₹) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Mode</label>
                  <select
                    value={paymentMode}
                    onChange={(e) => setPaymentMode(e.target.value as PaymentMode)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                  >
                    <option value="UPI">UPI</option>
                    <option value="CASH">Cash</option>
                    <option value="BANK_TRANSFER">Bank Transfer</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Notes</label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-sm cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
                >
                  {saving ? 'Saving...' : 'Save Income'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

// ---------------- CASH & BANK (WITH ADJUST CASH) ----------------
export const CashBankView: React.FC<{
  cashInHand: number;
  bankAccounts: BankAccount[];
  cashAdjustments: CashAdjustment[];
  onAdjustCash: (payload: {
    adjustmentType: 'ADD' | 'REDUCE';
    amount: number;
    adjustmentDate: string;
    description: string;
  }) => Promise<void>;
  onCreateBank: (payload: Partial<BankAccount>) => Promise<void>;
  onDeleteBank: (id: string) => Promise<void>;
}> = ({
  cashInHand,
  bankAccounts,
  cashAdjustments,
  onAdjustCash,
  onCreateBank,
  onDeleteBank,
}) => {
  const [modalOpen, setModalOpen] = useState(false);
  const [cashModalOpen, setCashModalOpen] = useState(false);
  const [cashType, setCashType] = useState<'ADD' | 'REDUCE'>('ADD');
  const [cashAmount, setCashAmount] = useState('');
  const [cashDate, setCashDate] = useState(() => getLocalTodayIso());
  const [cashDesc, setCashDesc] = useState('');

  const [accountName, setAccountName] = useState('');
  const [bankName, setBankName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [ifscCode, setIfscCode] = useState('');
  const [upiId, setUpiId] = useState('');
  const [openingBalance, setOpeningBalance] = useState('0');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmitBank(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      await onCreateBank({
        accountName,
        bankName,
        accountNumber,
        ifscCode,
        upiId,
        openingBalance: Number(openingBalance) || 0,
      });
      setModalOpen(false);
      setAccountName('');
      setBankName('');
      setAccountNumber('');
      setIfscCode('');
      setUpiId('');
      setOpeningBalance('0');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save bank account');
    } finally {
      setSaving(false);
    }
  }

  async function handleSubmitCash(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    const amt = Number(cashAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setError('Adjustment amount must be greater than zero.');
      return;
    }
    setSaving(true);
    try {
      await onAdjustCash({
        adjustmentType: cashType,
        amount: amt,
        adjustmentDate: cashDate,
        description: cashDesc || 'Cash adjustment',
      });
      setCashModalOpen(false);
      setCashAmount('');
      setCashDesc('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to adjust cash');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
              <Wallet className="w-6 h-6" />
            </div>
            <div>
              <div className="text-xs font-semibold uppercase text-slate-500">Cash in Hand</div>
              <div className="text-2xl font-extrabold text-slate-900 tabular-nums mt-0.5">
                {formatInr(cashInHand)}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setError('');
              setCashModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-800 cursor-pointer shrink-0"
          >
            <ArrowUpDown className="w-3.5 h-3.5" /> Adjust Cash
          </button>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
              <Landmark className="w-6 h-6" />
            </div>
            <div>
              <div className="text-xs font-semibold uppercase text-slate-500">
                Bank Balance ({bankAccounts.length} Account{bankAccounts.length === 1 ? '' : 's'})
              </div>
              <div className="text-2xl font-extrabold text-slate-900 tabular-nums mt-0.5">
                {formatInr(bankAccounts.reduce((acc, b) => acc + b.currentBalance, 0))}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setError('');
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold cursor-pointer shrink-0"
          >
            <Plus className="w-3.5 h-3.5" /> Add Bank
          </button>
        </div>
      </div>

      {error && !modalOpen && !cashModalOpen && (
        <div className="px-4 py-2.5 rounded-xl border border-rose-200 bg-rose-50 text-xs text-rose-700 font-medium">
          {error}
        </div>
      )}

      {/* Bank Accounts Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 text-xs font-bold uppercase text-slate-600">
          Bank Accounts
        </div>
        {bankAccounts.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">No bank accounts added yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[640px]">
              <thead className="bg-slate-50 text-xs text-slate-500 uppercase border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3 text-left">Account Name</th>
                  <th className="px-4 py-3 text-left">Bank &amp; A/C No</th>
                  <th className="px-4 py-3 text-left">IFSC / UPI</th>
                  <th className="px-4 py-3 text-right">Opening</th>
                  <th className="px-4 py-3 text-right">Current Balance</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {bankAccounts.map((b) => (
                  <tr key={b.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-semibold text-slate-900">{b.accountName}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      <div>{b.bankName || '—'}</div>
                      <div className="font-mono">{b.accountNumber}</div>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      <div className="font-mono">{b.ifscCode}</div>
                      <div>{b.upiId}</div>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-slate-600">
                      {formatInr(b.openingBalance)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums font-bold text-blue-800">
                      {formatInr(b.currentBalance)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={async () => {
                          setError('');
                          try {
                            await onDeleteBank(b.id);
                          } catch (err) {
                            setError(err instanceof Error ? err.message : 'Failed to delete bank account');
                          }
                        }}
                        className="p-1.5 rounded text-slate-400 hover:text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Cash Adjustments Log */}
      {cashAdjustments.length > 0 && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 text-xs font-bold uppercase text-slate-600">
            Cash Adjustments History
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs min-w-[520px]">
              <thead className="bg-slate-50 text-slate-500 uppercase border-b border-slate-200">
                <tr>
                  <th className="px-4 py-2 text-left">Date</th>
                  <th className="px-4 py-2 text-left">Type</th>
                  <th className="px-4 py-2 text-left">Description</th>
                  <th className="px-4 py-2 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {cashAdjustments.map((c) => (
                  <tr key={c.id}>
                    <td className="px-4 py-2">{formatDateDisplay(c.adjustmentDate)}</td>
                    <td className="px-4 py-2 font-semibold">{c.adjustmentType}</td>
                    <td className="px-4 py-2">{c.description}</td>
                    <td
                      className={`px-4 py-2 text-right tabular-nums font-bold ${
                        c.adjustmentType === 'ADD' ? 'text-emerald-700' : 'text-rose-600'
                      }`}
                    >
                      {c.adjustmentType === 'ADD' ? '+' : '-'}
                      {formatInr(c.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {cashModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-sm max-h-[90vh] overflow-y-auto p-5 sm:p-6">
            <h3 className="text-base font-bold text-slate-900 mb-3">Adjust Cash in Hand</h3>
            <form onSubmit={handleSubmitCash} className="space-y-3">
              {error && (
                <div className="px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 font-medium">
                  {error}
                </div>
              )}
              <div className="grid grid-cols-2 gap-2 bg-slate-100 p-1 rounded-lg">
                <button
                  type="button"
                  onClick={() => setCashType('ADD')}
                  className={`py-1.5 text-xs font-bold rounded cursor-pointer ${
                    cashType === 'ADD' ? 'bg-white text-emerald-700 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  + Add Cash
                </button>
                <button
                  type="button"
                  onClick={() => setCashType('REDUCE')}
                  className={`py-1.5 text-xs font-bold rounded cursor-pointer ${
                    cashType === 'REDUCE' ? 'bg-white text-rose-600 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  - Reduce Cash
                </button>
              </div>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={cashAmount}
                onChange={(e) => setCashAmount(e.target.value)}
                placeholder="Amount (₹)"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
              <input
                type="date"
                required
                value={cashDate}
                onChange={(e) => setCashDate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
              <input
                type="text"
                value={cashDesc}
                onChange={(e) => setCashDesc(e.target.value)}
                placeholder="Description (e.g. Owner capital / Bank deposit)"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setCashModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-sm cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-lg bg-blue-700 text-white text-sm font-semibold cursor-pointer disabled:opacity-50"
                >
                  {saving ? 'Saving...' : 'Save'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-md max-h-[90vh] overflow-y-auto p-5 sm:p-6">
            <h3 className="text-base font-bold text-slate-900 mb-4">Add Bank Account</h3>
            <form onSubmit={handleSubmitBank} className="space-y-3">
              {error && (
                <div className="px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 font-medium">
                  {error}
                </div>
              )}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Account Display Name *
                </label>
                <input
                  type="text"
                  required
                  value={accountName}
                  onChange={(e) => setAccountName(e.target.value)}
                  placeholder="e.g. HDFC Current Account"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Bank Name
                  </label>
                  <input
                    type="text"
                    value={bankName}
                    onChange={(e) => setBankName(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Opening Balance (₹)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={openingBalance}
                    onChange={(e) => setOpeningBalance(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Account Number
                  </label>
                  <input
                    type="text"
                    value={accountNumber}
                    onChange={(e) => setAccountNumber(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    IFSC Code
                  </label>
                  <input
                    type="text"
                    value={ifscCode}
                    onChange={(e) => setIfscCode(e.target.value.toUpperCase())}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono uppercase"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">UPI ID</label>
                <input
                  type="text"
                  value={upiId}
                  onChange={(e) => setUpiId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-sm cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-lg bg-blue-700 text-white text-sm font-semibold cursor-pointer disabled:opacity-50"
                >
                  {saving ? 'Saving...' : 'Save Bank Account'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

// ---------------- CHEQUES REGISTER ----------------
export const ChequesView: React.FC<{
  cheques: ChequeRecord[];
  onCreateCheque: (payload: Partial<ChequeRecord>) => Promise<void>;
  onUpdateStatus: (id: string, status: ChequeStatus) => Promise<void>;
  onDeleteCheque: (id: string) => Promise<void>;
}> = ({ cheques, onCreateCheque, onUpdateStatus, onDeleteCheque }) => {
  const [modalOpen, setModalOpen] = useState(false);
  const [direction, setDirection] = useState<'RECEIVED' | 'ISSUED'>('RECEIVED');
  const [chequeNumber, setChequeNumber] = useState('');
  const [chequeDate, setChequeDate] = useState(() => getLocalTodayIso());
  const [partyName, setPartyName] = useState('');
  const [bankName, setBankName] = useState('');
  const [amount, setAmount] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    const amt = Number(amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setError('Cheque amount must be greater than zero.');
      return;
    }
    setSaving(true);
    try {
      await onCreateCheque({
        direction,
        chequeNumber,
        chequeDate,
        partyName,
        bankName,
        amount: amt,
        status: 'PENDING',
      });
      setModalOpen(false);
      setChequeNumber('');
      setPartyName('');
      setBankName('');
      setAmount('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save cheque');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900">Cheques Register (PDC &amp; Clearing)</h2>
          <p className="text-xs text-slate-500">
            Track received &amp; issued cheques from Pending to Deposited / Cleared / Bounced
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setError('');
            setModalOpen(true);
          }}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold cursor-pointer shrink-0"
        >
          <Plus className="w-3.5 h-3.5" /> Add Cheque
        </button>
      </div>

      {error && !modalOpen && (
        <div className="px-4 py-2.5 rounded-xl border border-rose-200 bg-rose-50 text-xs text-rose-700 font-medium">
          {error}
        </div>
      )}

      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        {cheques.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">No cheques recorded yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[680px]">
              <thead className="bg-slate-50 text-xs text-slate-500 uppercase border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3 text-left">Cheque #</th>
                  <th className="px-4 py-3 text-left">Date</th>
                  <th className="px-4 py-3 text-left">Direction</th>
                  <th className="px-4 py-3 text-left">Party &amp; Bank</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                  <th className="px-4 py-3 text-center">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {cheques.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono font-semibold">{c.chequeNumber}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {formatDateDisplay(c.chequeDate)}
                    </td>
                    <td className="px-4 py-3 text-xs font-semibold">
                      {c.direction === 'RECEIVED' ? 'Received (In)' : 'Issued (Out)'}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium">{c.partyName}</div>
                      <div className="text-[11px] text-slate-400">{c.bankName}</div>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums font-bold">
                      {formatInr(c.amount)}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <select
                        value={c.status}
                        onChange={async (e) => {
                          setError('');
                          try {
                            await onUpdateStatus(c.id, e.target.value as ChequeStatus);
                          } catch (err) {
                            setError(err instanceof Error ? err.message : 'Failed to update cheque status');
                          }
                        }}
                        className="px-2 py-1 rounded border border-slate-300 text-xs font-semibold bg-white"
                      >
                        <option value="PENDING">Pending</option>
                        <option value="DEPOSITED">Deposited</option>
                        <option value="CLEARED">Cleared</option>
                        <option value="BOUNCED">Bounced</option>
                      </select>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={async () => {
                          setError('');
                          try {
                            await onDeleteCheque(c.id);
                          } catch (err) {
                            setError(err instanceof Error ? err.message : 'Failed to delete cheque');
                          }
                        }}
                        className="p-1.5 rounded text-slate-400 hover:text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-md max-h-[90vh] overflow-y-auto p-5 sm:p-6">
            <h3 className="text-base font-bold text-slate-900 mb-4">Add Cheque Entry</h3>
            <form onSubmit={handleSubmit} className="space-y-3">
              {error && (
                <div className="px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 font-medium">
                  {error}
                </div>
              )}
              <div className="grid grid-cols-2 gap-2 bg-slate-100 p-1 rounded-lg">
                <button
                  type="button"
                  onClick={() => setDirection('RECEIVED')}
                  className={`py-1.5 text-xs font-bold rounded cursor-pointer ${
                    direction === 'RECEIVED' ? 'bg-white text-emerald-700 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Received Cheque
                </button>
                <button
                  type="button"
                  onClick={() => setDirection('ISSUED')}
                  className={`py-1.5 text-xs font-bold rounded cursor-pointer ${
                    direction === 'ISSUED' ? 'bg-white text-rose-600 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Issued Cheque
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  value={chequeNumber}
                  onChange={(e) => setChequeNumber(e.target.value)}
                  placeholder="Cheque #"
                  className="px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono"
                />
                <input
                  type="date"
                  required
                  value={chequeDate}
                  onChange={(e) => setChequeDate(e.target.value)}
                  className="px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <input
                type="text"
                required
                value={partyName}
                onChange={(e) => setPartyName(e.target.value)}
                placeholder="Party Name *"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  value={bankName}
                  onChange={(e) => setBankName(e.target.value)}
                  placeholder="Bank Name"
                  className="px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="Amount (₹) *"
                  className="px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-sm cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-lg bg-blue-700 text-white text-sm font-semibold cursor-pointer disabled:opacity-50"
                >
                  {saving ? 'Saving...' : 'Save Cheque'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

// ---------------- LOAN ACCOUNTS ----------------
export const LoansView: React.FC<{
  loans: LoanAccount[];
  onCreateLoan: (payload: Partial<LoanAccount>) => Promise<void>;
  onRepayLoan: (id: string, amount: number) => Promise<void>;
  onDeleteLoan: (id: string) => Promise<void>;
}> = ({ loans, onCreateLoan, onRepayLoan, onDeleteLoan }) => {
  const [modalOpen, setModalOpen] = useState(false);
  const [accountName, setAccountName] = useState('');
  const [lenderName, setLenderName] = useState('');
  const [principalAmount, setPrincipalAmount] = useState('');
  const [interestRate, setInterestRate] = useState('10.5');
  const [startDate, setStartDate] = useState(() => getLocalTodayIso());
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [repayLoanTarget, setRepayLoanTarget] = useState<LoanAccount | null>(null);
  const [repayAmount, setRepayAmount] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    const principal = Number(principalAmount);
    if (!Number.isFinite(principal) || principal <= 0) {
      setError('Principal amount must be greater than zero.');
      return;
    }
    setSaving(true);
    try {
      await onCreateLoan({
        accountName,
        lenderName,
        principalAmount: principal,
        interestRate: Number(interestRate) || 0,
        startDate,
        notes,
      });
      setModalOpen(false);
      setAccountName('');
      setLenderName('');
      setPrincipalAmount('');
      setNotes('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save loan account');
    } finally {
      setSaving(false);
    }
  }

  async function handleSubmitRepay(e: React.FormEvent) {
    e.preventDefault();
    if (!repayLoanTarget) return;
    setError('');
    const amt = Number(repayAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setError('Repayment amount must be greater than zero.');
      return;
    }
    setSaving(true);
    try {
      await onRepayLoan(repayLoanTarget.id, amt);
      setRepayLoanTarget(null);
      setRepayAmount('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record EMI repayment');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900">Loan Accounts</h2>
          <p className="text-xs text-slate-500">
            Total Outstanding Loan:{' '}
            <strong className="text-rose-600">
              {formatInr(loans.reduce((a, l) => a + l.currentBalance, 0))}
            </strong>
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setError('');
            setModalOpen(true);
          }}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold cursor-pointer shrink-0"
        >
          <Plus className="w-3.5 h-3.5" /> Add Loan Account
        </button>
      </div>

      {error && !modalOpen && !repayLoanTarget && (
        <div className="px-4 py-2.5 rounded-xl border border-rose-200 bg-rose-50 text-xs text-rose-700 font-medium">
          {error}
        </div>
      )}

      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        {loans.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            <CreditCard className="w-8 h-8 mx-auto text-slate-300 mb-2" />
            No loan accounts added yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[680px]">
              <thead className="bg-slate-50 text-xs text-slate-500 uppercase border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3 text-left">Loan Account</th>
                  <th className="px-4 py-3 text-left">Lender &amp; Start</th>
                  <th className="px-4 py-3 text-right">Principal</th>
                  <th className="px-4 py-3 text-right">Rate %</th>
                  <th className="px-4 py-3 text-right">Paid</th>
                  <th className="px-4 py-3 text-right">Balance</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loans.map((l) => (
                  <tr key={l.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-semibold">{l.accountName}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      <div>{l.lenderName || '—'}</div>
                      <div className="text-slate-400">{formatDateDisplay(l.startDate)}</div>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {formatInr(l.principalAmount)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">{l.interestRate}%</td>
                    <td className="px-4 py-3 text-right tabular-nums text-emerald-700">
                      {formatInr(l.paidAmount)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums font-bold text-rose-600">
                      {formatInr(l.currentBalance)}
                    </td>
                    <td className="px-4 py-3 text-right space-x-2">
                      {l.currentBalance > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setError('');
                            setRepayLoanTarget(l);
                            setRepayAmount(String(Math.min(10000, l.currentBalance)));
                          }}
                          className="px-2.5 py-1 rounded bg-emerald-50 text-emerald-700 text-xs font-semibold hover:bg-emerald-100 cursor-pointer"
                        >
                          Pay EMI
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={async () => {
                          setError('');
                          try {
                            await onDeleteLoan(l.id);
                          } catch (err) {
                            setError(err instanceof Error ? err.message : 'Failed to delete loan account');
                          }
                        }}
                        className="p-1.5 rounded text-slate-400 hover:text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {repayLoanTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-sm max-h-[90vh] overflow-y-auto p-5 sm:p-6">
            <h3 className="text-base font-bold text-slate-900">Record EMI / Loan Repayment</h3>
            <p className="text-xs text-slate-500 mt-1 mb-4">
              {repayLoanTarget.accountName} • Outstanding:{' '}
              <strong>{formatInr(repayLoanTarget.currentBalance)}</strong>
            </p>
            <form onSubmit={handleSubmitRepay} className="space-y-3">
              {error && (
                <div className="px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 font-medium">
                  {error}
                </div>
              )}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Repayment Amount (₹) *
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  max={repayLoanTarget.currentBalance}
                  required
                  value={repayAmount}
                  onChange={(e) => setRepayAmount(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-semibold"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setRepayLoanTarget(null)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-sm cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold cursor-pointer disabled:opacity-50"
                >
                  {saving ? 'Recording...' : 'Confirm Payment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-md max-h-[90vh] overflow-y-auto p-5 sm:p-6">
            <h3 className="text-base font-bold text-slate-900 mb-4">Add Loan Account</h3>
            <form onSubmit={handleSubmit} className="space-y-3">
              {error && (
                <div className="px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 font-medium">
                  {error}
                </div>
              )}
              <input
                type="text"
                required
                value={accountName}
                onChange={(e) => setAccountName(e.target.value)}
                placeholder="Loan Name (e.g. Working Capital OD) *"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
              <input
                type="text"
                value={lenderName}
                onChange={(e) => setLenderName(e.target.value)}
                placeholder="Lender Bank / NBFC"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  type="number"
                  step="0.01"
                  min="1"
                  required
                  value={principalAmount}
                  onChange={(e) => setPrincipalAmount(e.target.value)}
                  placeholder="Principal (₹)"
                  className="px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  value={interestRate}
                  onChange={(e) => setInterestRate(e.target.value)}
                  placeholder="Rate %"
                  className="px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
                <input
                  type="date"
                  required
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="EMI / Notes"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-sm cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-lg bg-blue-700 text-white text-sm font-semibold cursor-pointer disabled:opacity-50"
                >
                  {saving ? 'Saving...' : 'Save Loan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
