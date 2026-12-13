import React from 'react';
import { formatInr } from '@shared/gst.js';
import type { BillingDocument, DashboardSummary, DocumentType } from '@shared/types.js';
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Calendar,
  CreditCard,
  Landmark,
  MonitorSmartphone,
  Package,
  Plus,
  Printer,
  ShoppingBag,
  Upload,
  Wallet,
} from 'lucide-react';
import { DOCUMENT_TYPE_META, formatDateDisplay, STATUS_BADGE_MAP } from '../lib/formatters.js';

export type HomeTimeframe = 'ALL' | 'THIS_MONTH' | 'LAST_MONTH' | 'THIS_FY';

interface DashboardViewProps {
  summary: DashboardSummary | null;
  loading: boolean;
  timeframe: HomeTimeframe;
  onChangeTimeframe: (t: HomeTimeframe) => void;
  onCreateDocument: (type: DocumentType) => void;
  onPrintDocument: (doc: BillingDocument) => void;
  onOpenDocuments: (type?: DocumentType | 'ALL') => void;
  onConvertEstimate: (doc: BillingDocument) => void;
  onOpenPos: () => void;
  onOpenReports: () => void;
  onOpenCheques: () => void;
  onOpenLoans: () => void;
  onUploadPurchaseBill: () => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  summary,
  loading,
  timeframe,
  onChangeTimeframe,
  onCreateDocument,
  onPrintDocument,
  onOpenDocuments,
  onConvertEstimate,
  onOpenPos,
  onOpenReports,
  onOpenCheques,
  onOpenLoans,
  onUploadPurchaseBill,
}) => {
  if (loading && !summary) {
    return (
      <div className="p-8 text-center text-slate-500">Loading your Prime Kishan Home...</div>
    );
  }

  const s = summary || {
    totalTaxInvoices: 0,
    totalEstimates: 0,
    totalSaleOrders: 0,
    totalChallans: 0,
    totalCreditNotes: 0,
    totalDebitNotes: 0,
    totalPurchases: 0,
    grossSalesAmount: 0,
    netSalesAmount: 0,
    totalPurchasesAmount: 0,
    totalExpensesAmount: 0,
    totalOtherIncomeAmount: 0,
    totalGstCollected: 0,
    totalInputGst: 0,
    totalCgstCollected: 0,
    totalSgstCollected: 0,
    totalIgstCollected: 0,
    totalReceivedAmount: 0,
    totalReceivableBalance: 0,
    totalPayableBalance: 0,
    cashInHand: 0,
    totalBankBalance: 0,
    totalLoanBalance: 0,
    pendingChequesCount: 0,
    totalStockValue: 0,
    lowStockCount: 0,
    openEstimatesValue: 0,
    monthlySales: [],
    recentDocuments: [],
  };

  const maxMonthlyVal = Math.max(
    1,
    ...s.monthlySales.map((m) => Math.max(m.sales, m.purchases, 0)),
  );

  return (
    <div className="space-y-4">
      {/* Vyapar Period Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
          Business Overview
        </div>
        <div className="inline-flex items-center gap-1.5 bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 shadow-2xs">
          <Calendar className="w-3.5 h-3.5 text-slate-400" />
          <select
            value={timeframe}
            onChange={(e) => onChangeTimeframe(e.target.value as HomeTimeframe)}
            className="text-xs font-semibold text-slate-700 bg-transparent outline-none cursor-pointer"
          >
            <option value="ALL">All Time</option>
            <option value="THIS_MONTH">This Month</option>
            <option value="LAST_MONTH">Last Month</option>
            <option value="THIS_FY">This Financial Year (Apr–Mar)</option>
          </select>
        </div>
      </div>

      {/* Primary Cash/Receivable/Payable Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs flex items-start justify-between">
          <div>
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
              <span className="w-6 h-6 rounded-full bg-emerald-100 text-emerald-700 inline-flex items-center justify-center">
                <ArrowDownLeft className="w-3.5 h-3.5" />
              </span>
              You&apos;ll Receive
            </div>
            <div className="text-2xl font-extrabold text-emerald-700 tabular-nums mt-2">
              {formatInr(s.totalReceivableBalance)}
            </div>
            <p className="text-[11px] text-slate-400 mt-1">
              Total Collected: {formatInr(s.totalReceivedAmount)}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onOpenDocuments('TAX_INVOICE')}
            className="text-[11px] font-semibold text-blue-700 hover:underline cursor-pointer"
          >
            Invoices →
          </button>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs flex items-start justify-between">
          <div>
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
              <span className="w-6 h-6 rounded-full bg-rose-100 text-rose-700 inline-flex items-center justify-center">
                <ArrowUpRight className="w-3.5 h-3.5" />
              </span>
              You&apos;ll Pay
            </div>
            <div className="text-2xl font-extrabold text-rose-600 tabular-nums mt-2">
              {formatInr(s.totalPayableBalance)}
            </div>
            <p className="text-[11px] text-slate-400 mt-1">{s.totalPurchases} Purchase Bills</p>
          </div>
          <button
            type="button"
            onClick={() => onOpenDocuments('PURCHASE_BILL')}
            className="text-[11px] font-semibold text-blue-700 hover:underline cursor-pointer"
          >
            Purchases →
          </button>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
          <div className="text-xs font-semibold text-slate-500">Total Sale (Net)</div>
          <div className="text-2xl font-extrabold text-slate-900 tabular-nums mt-2">
            {formatInr(s.netSalesAmount)}
          </div>
          <p className="text-[11px] text-slate-500 mt-1">
            {s.totalTaxInvoices} Invoices • Output GST: {formatInr(s.totalGstCollected)}
          </p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
          <div className="text-xs font-semibold text-slate-500">Purchases &amp; Expenses</div>
          <div className="text-2xl font-extrabold text-slate-900 tabular-nums mt-2">
            {formatInr(s.totalPurchasesAmount + s.totalExpensesAmount)}
          </div>
          <p className="text-[11px] text-slate-500 mt-1">
            Input GST (ITC): {formatInr(s.totalInputGst)}
            {s.totalOtherIncomeAmount > 0
              ? ` • Other Inc: ${formatInr(s.totalOtherIncomeAmount)}`
              : ''}
          </p>
        </div>
      </div>

      {/* Business Health Strip: Cash in Hand, Bank Balance, Stock Value, Loans & Cheques */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
            <Wallet className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-[11px] font-semibold text-slate-500 uppercase">Cash in Hand</div>
            <div className="text-lg font-bold text-slate-900 tabular-nums">
              {formatInr(s.cashInHand)}
            </div>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
              <Landmark className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-semibold text-slate-500 uppercase">Bank Balance</div>
              <div className="text-lg font-bold text-slate-900 tabular-nums">
                {formatInr(s.totalBankBalance)}
              </div>
              {s.pendingChequesCount > 0 && (
                <button
                  type="button"
                  onClick={onOpenCheques}
                  className="text-[10px] font-semibold text-amber-700 hover:underline cursor-pointer"
                >
                  {s.pendingChequesCount} Pending Cheque{s.pendingChequesCount > 1 ? 's' : ''}
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
              <Package className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-semibold text-slate-500 uppercase">Stock Value</div>
              <div className="text-lg font-bold text-slate-900 tabular-nums">
                {formatInr(s.totalStockValue)}
              </div>
              {s.lowStockCount > 0 && (
                <div className="text-[10px] font-semibold text-rose-600">
                  {s.lowStockCount} Low Stock Alert{s.lowStockCount > 1 ? 's' : ''}
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="bg-gradient-to-br from-slate-900 to-blue-950 rounded-xl p-4 text-white shadow-xs flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[11px] uppercase tracking-wider text-blue-300 font-semibold">
              Retail POS
            </div>
            <div className="text-sm font-bold mt-0.5">Fast Counter Bill</div>
            {s.totalLoanBalance > 0 ? (
              <button
                type="button"
                onClick={onOpenLoans}
                className="text-[10px] text-amber-300 hover:underline inline-flex items-center gap-1 cursor-pointer mt-0.5"
              >
                <CreditCard className="w-3 h-3" /> Loan Due: {formatInr(s.totalLoanBalance)}
              </button>
            ) : (
              <div className="text-[11px] text-slate-300">Barcode + Thermal</div>
            )}
          </div>
          <button
            type="button"
            onClick={onOpenPos}
            className="px-3 py-2 rounded-lg bg-[#ed1c24] hover:bg-red-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <MonitorSmartphone className="w-4 h-4" /> POS
          </button>
        </div>
      </div>

      {/* Quick Actions Strip */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onCreateDocument('TAX_INVOICE')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#ed1c24] hover:bg-red-700 text-white text-xs font-bold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Add Sale
          </button>
          <button
            type="button"
            onClick={() => onCreateDocument('PURCHASE_BILL')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer"
          >
            <ShoppingBag className="w-3.5 h-3.5" /> Add Purchase
          </button>
          <button
            type="button"
            onClick={onUploadPurchaseBill}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-blue-300 bg-blue-50 hover:bg-blue-100 text-xs font-bold text-blue-800 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" /> Upload Bill
          </button>
          <button
            type="button"
            onClick={() => onCreateDocument('ESTIMATE')}
            className="px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
          >
            + Estimate / Quote
          </button>
          <button
            type="button"
            onClick={() => onCreateDocument('SALE_ORDER')}
            className="px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
          >
            + Sale Order
          </button>
          <button
            type="button"
            onClick={() => onCreateDocument('DELIVERY_CHALLAN')}
            className="px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
          >
            + Challan
          </button>
          <button
            type="button"
            onClick={() => onCreateDocument('CREDIT_NOTE')}
            className="px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
          >
            + Sale Return
          </button>
        </div>

        <button
          type="button"
          onClick={onOpenReports}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold cursor-pointer"
        >
          <BarChart3 className="w-3.5 h-3.5" /> GSTR-1 / Reports
        </button>
      </div>

      {/* Chart + Recent Transactions */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs flex flex-col">
          <div className="mb-3">
            <h3 className="text-sm font-bold text-slate-900">Sale vs Purchase Trend</h3>
            <p className="text-xs text-slate-500">Monthly turnover comparison</p>
          </div>
          {s.monthlySales.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-xs text-slate-400 py-10">
              No transactions in selected period.
            </div>
          ) : (
            <div className="flex-1 flex items-end gap-3 pt-6 pb-2 min-h-[190px]">
              {s.monthlySales.map((m) => {
                const salePct = Math.max(
                  m.sales > 0 ? 6 : 0,
                  Math.round((Math.max(0, m.sales) / maxMonthlyVal) * 100),
                );
                const purPct = Math.max(
                  m.purchases > 0 ? 6 : 0,
                  Math.round((Math.max(0, m.purchases) / maxMonthlyVal) * 100),
                );
                return (
                  <div key={m.month} className="flex-1 flex flex-col items-center gap-1.5">
                    <div className="w-full h-32 flex items-end justify-center gap-1">
                      {salePct > 0 && (
                        <div
                          className="w-4 bg-blue-600 rounded-t-sm"
                          style={{ height: `${salePct}%` }}
                          title={`Sales: ${formatInr(m.sales)}`}
                        />
                      )}
                      {purPct > 0 && (
                        <div
                          className="w-4 bg-amber-500 rounded-t-sm"
                          style={{ height: `${purPct}%` }}
                          title={`Purchases: ${formatInr(m.purchases)}`}
                        />
                      )}
                    </div>
                    <span className="text-[11px] font-medium text-slate-500">{m.month}</span>
                  </div>
                );
              })}
            </div>
          )}
          <div className="mt-3 pt-3 border-t border-slate-100 flex items-center gap-4 text-[11px] text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-blue-600 inline-block" /> Sale
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-amber-500 inline-block" /> Purchase
            </span>
          </div>
        </div>

        <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">Recent Transactions</h3>
            <button
              type="button"
              onClick={() => onOpenDocuments('ALL')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-800 cursor-pointer"
            >
              View All <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          {s.recentDocuments.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No transactions in this period.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-xs text-slate-500 uppercase">
                  <tr>
                    <th className="px-4 py-2.5 text-left font-semibold">Doc #</th>
                    <th className="px-4 py-2.5 text-left font-semibold">Party</th>
                    <th className="px-4 py-2.5 text-left font-semibold">Date</th>
                    <th className="px-4 py-2.5 text-right font-semibold">Total</th>
                    <th className="px-4 py-2.5 text-center font-semibold">Status</th>
                    <th className="px-4 py-2.5 text-right font-semibold">Print</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {s.recentDocuments.map((doc) => {
                    const typeMeta = DOCUMENT_TYPE_META[doc.documentType];
                    const statusMeta = STATUS_BADGE_MAP[doc.status];
                    const isConvertible =
                      (doc.documentType === 'ESTIMATE' ||
                        doc.documentType === 'SALE_ORDER' ||
                        doc.documentType === 'DELIVERY_CHALLAN') &&
                      doc.status !== 'CONVERTED';
                    return (
                      <tr key={doc.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-2.5">
                          <div className="font-semibold text-slate-900">{doc.documentNumber}</div>
                          <span
                            className={`inline-block mt-0.5 text-[10px] font-semibold px-1.5 py-0.5 rounded border ${typeMeta.badgeClass}`}
                          >
                            {typeMeta.shortLabel}
                          </span>
                        </td>
                        <td className="px-4 py-2.5">
                          <div className="font-medium text-slate-800">{doc.partyName}</div>
                          <div className="text-[11px] text-slate-400">{doc.placeOfSupplyName}</div>
                        </td>
                        <td className="px-4 py-2.5 text-xs text-slate-600">
                          {formatDateDisplay(doc.issueDate)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-semibold tabular-nums">
                          {formatInr(doc.grandTotal)}
                        </td>
                        <td className="px-4 py-2.5 text-center">
                          <span
                            className={`inline-block text-[11px] font-semibold px-2 py-0.5 rounded-full border ${statusMeta.className}`}
                          >
                            {statusMeta.label}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <div className="inline-flex items-center gap-1">
                            {isConvertible && (
                              <button
                                type="button"
                                onClick={() => onConvertEstimate(doc)}
                                className="px-2 py-1 text-[11px] font-semibold rounded bg-indigo-50 text-indigo-700 hover:bg-indigo-100 cursor-pointer"
                              >
                                Convert
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onPrintDocument(doc)}
                              className="p-1.5 rounded-lg text-slate-600 hover:text-blue-700 hover:bg-blue-50 cursor-pointer"
                            >
                              <Printer className="w-4 h-4" />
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
      </div>
    </div>
  );
};
