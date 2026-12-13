import React, { useEffect, useState } from 'react';
import { formatInr } from '@shared/gst.js';
import type { Business } from '@shared/types.js';
import { Download, Printer } from 'lucide-react';
import { apiClient, triggerDownload, VyaparReportsPayload } from '../lib/api.js';
import { formatDateDisplay } from '../lib/formatters.js';

type ReportTab =
  | 'GSTR1'
  | 'GSTR3B'
  | 'DAYBOOK'
  | 'SALE'
  | 'PURCHASE'
  | 'PNL'
  | 'BILL_PROFIT'
  | 'ITEM_SALE'
  | 'ALL_PARTIES'
  | 'STOCK'
  | 'CASH_FLOW'
  | 'BALANCE_SHEET';

export const ReportsView: React.FC<{ business: Business }> = ({ business }) => {
  const [activeReport, setActiveReport] = useState<ReportTab>('GSTR1');
  const [gstr1Section, setGstr1Section] = useState<'B2B' | 'B2CS' | 'CDNR' | 'HSN'>('B2B');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [data, setData] = useState<VyaparReportsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [reportError, setReportError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setReportError('');
    apiClient
      .getReports(business.id, fromDate, toDate)
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) setReportError(err instanceof Error ? err.message : 'Failed to load reports');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [business.id, fromDate, toDate]);

  function downloadGstr1Json() {
    if (!data) return;
    const payload = {
      gstin: business.gstin,
      legalName: business.legalName || business.name,
      generatedAt: new Date().toISOString(),
      b2b: data.gstr1.b2b,
      b2cl: data.gstr1.b2cl,
      b2cs: data.gstr1.b2cs,
      cdnr: data.gstr1.cdnr,
      hsn: data.gstr1.hsnSummary,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    triggerDownload(blob, `gstr1-${business.gstin || 'report'}.json`);
  }

  const reportMenus: Array<{ id: ReportTab; group: string; label: string }> = [
    { id: 'GSTR1', group: 'GST Reports', label: 'GSTR-1 (Outward Supplies)' },
    { id: 'GSTR3B', group: 'GST Reports', label: 'GSTR-3B Summary' },
    { id: 'DAYBOOK', group: 'Transaction Reports', label: 'Day Book' },
    { id: 'SALE', group: 'Transaction Reports', label: 'Sale Report' },
    { id: 'PURCHASE', group: 'Transaction Reports', label: 'Purchase Report' },
    { id: 'BILL_PROFIT', group: 'Transaction Reports', label: 'Bill-Wise Profit' },
    { id: 'PNL', group: 'Financial Statements', label: 'Profit & Loss Statement' },
    { id: 'CASH_FLOW', group: 'Financial Statements', label: 'Cash Flow Statement' },
    { id: 'BALANCE_SHEET', group: 'Financial Statements', label: 'Balance Sheet' },
    { id: 'ALL_PARTIES', group: 'Party Reports', label: 'All Parties Balance' },
    { id: 'ITEM_SALE', group: 'Item / Stock Reports', label: 'Item-Wise Sale & Profit' },
    { id: 'STOCK', group: 'Item / Stock Reports', label: 'Stock Summary' },
  ];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
      <div className="no-print lg:col-span-3 bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 font-bold text-xs uppercase tracking-wider text-slate-600">
          Vyapar Reports ({reportMenus.length})
        </div>
        <div className="p-2 space-y-1 max-h-[calc(100vh-160px)] overflow-y-auto">
          {reportMenus.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveReport(item.id)}
              className={`w-full text-left px-3 py-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
                activeReport === item.id
                  ? 'bg-blue-700 text-white'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <div>{item.label}</div>
              <div
                className={`text-[10px] ${
                  activeReport === item.id ? 'text-blue-200' : 'text-slate-400'
                }`}
              >
                {item.group}
              </div>
            </button>
          ))}
        </div>
      </div>

      <div className="lg:col-span-9 space-y-4">
        <div className="no-print bg-white rounded-xl border border-slate-200 p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold text-slate-600">Date Range:</span>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-300"
            />
            <span className="text-slate-400">to</span>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-300"
            />
            {(fromDate || toDate) && (
              <button
                type="button"
                onClick={() => {
                  setFromDate('');
                  setToDate('');
                }}
                className="text-blue-700 font-semibold hover:underline cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            {activeReport === 'GSTR1' && (
              <button
                type="button"
                onClick={downloadGstr1Json}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> GSTR-1 JSON
              </button>
            )}
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" /> Print Report
            </button>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-5 overflow-x-auto">
          {reportError ? (
            <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm">
              {reportError}
            </div>
          ) : loading || !data ? (
            <div className="p-8 text-center text-sm text-slate-500">Generating report...</div>
          ) : activeReport === 'GSTR1' ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
                <div>
                  <h3 className="text-base font-bold text-slate-900">GSTR-1 Outward Supplies</h3>
                  <p className="text-xs text-slate-500">
                    GSTIN: {business.gstin || 'Unregistered'} • {business.stateName}
                  </p>
                </div>
                <div className="flex gap-1.5 bg-slate-100 p-1 rounded-lg">
                  {(['B2B', 'B2CS', 'CDNR', 'HSN'] as const).map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => setGstr1Section(sec)}
                      className={`px-3 py-1 rounded text-xs font-semibold cursor-pointer ${
                        gstr1Section === sec ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                      }`}
                    >
                      {sec}
                    </button>
                  ))}
                </div>
              </div>

              {gstr1Section === 'HSN' ? (
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 text-slate-500 uppercase border-b border-slate-200">
                    <tr>
                      <th className="py-2 px-3 text-left">HSN / SAC</th>
                      <th className="py-2 px-3 text-right">GST %</th>
                      <th className="py-2 px-3 text-right">Qty</th>
                      <th className="py-2 px-3 text-right">Taxable</th>
                      <th className="py-2 px-3 text-right">CGST</th>
                      <th className="py-2 px-3 text-right">SGST</th>
                      <th className="py-2 px-3 text-right">IGST</th>
                      <th className="py-2 px-3 text-right">Total Tax</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.gstr1.hsnSummary.map((h, idx) => (
                      <tr key={idx}>
                        <td className="py-2 px-3 font-mono font-semibold">{h.hsnSac}</td>
                        <td className="py-2 px-3 text-right">{h.gstRate}%</td>
                        <td className="py-2 px-3 text-right tabular-nums">{h.quantity}</td>
                        <td className="py-2 px-3 text-right tabular-nums">
                          {formatInr(h.taxableAmount)}
                        </td>
                        <td className="py-2 px-3 text-right tabular-nums">
                          {formatInr(h.cgstAmount)}
                        </td>
                        <td className="py-2 px-3 text-right tabular-nums">
                          {formatInr(h.sgstAmount)}
                        </td>
                        <td className="py-2 px-3 text-right tabular-nums">
                          {formatInr(h.igstAmount)}
                        </td>
                        <td className="py-2 px-3 text-right tabular-nums font-bold">
                          {formatInr(h.totalTaxAmount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <DocTable
                  docs={
                    gstr1Section === 'B2B'
                      ? data.gstr1.b2b
                      : gstr1Section === 'B2CS'
                        ? data.gstr1.b2cs
                        : data.gstr1.cdnr
                  }
                />
              )}
            </div>
          ) : activeReport === 'GSTR3B' ? (
            <div className="space-y-4">
              <h3 className="text-base font-bold text-slate-900 border-b border-slate-200 pb-2">
                GSTR-3B Monthly Tax Liability &amp; Input Tax Credit (ITC)
              </h3>
              <table className="w-full text-sm border border-slate-200">
                <thead className="bg-slate-50 text-xs uppercase text-slate-600">
                  <tr>
                    <th className="p-3 text-left border-b">Description</th>
                    <th className="p-3 text-right border-b">Taxable</th>
                    <th className="p-3 text-right border-b">IGST</th>
                    <th className="p-3 text-right border-b">CGST</th>
                    <th className="p-3 text-right border-b">SGST</th>
                    <th className="p-3 text-right border-b">Total Tax</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  <tr>
                    <td className="p-3 font-semibold">3.1 Outward Taxable Supplies (Sales)</td>
                    <td className="p-3 text-right tabular-nums">
                      {formatInr(data.gstr3b.outwardTaxable)}
                    </td>
                    <td className="p-3 text-right tabular-nums">
                      {formatInr(data.gstr3b.outwardIgst)}
                    </td>
                    <td className="p-3 text-right tabular-nums">
                      {formatInr(data.gstr3b.outwardCgst)}
                    </td>
                    <td className="p-3 text-right tabular-nums">
                      {formatInr(data.gstr3b.outwardSgst)}
                    </td>
                    <td className="p-3 text-right tabular-nums font-bold">
                      {formatInr(data.gstr3b.outwardTotalTax)}
                    </td>
                  </tr>
                  <tr>
                    <td className="p-3 font-semibold">4. Eligible ITC (Purchases &amp; Expenses)</td>
                    <td className="p-3 text-right tabular-nums">
                      {formatInr(data.gstr3b.itcTaxable)}
                    </td>
                    <td className="p-3 text-right tabular-nums text-emerald-700">
                      -{formatInr(data.gstr3b.itcIgst)}
                    </td>
                    <td className="p-3 text-right tabular-nums text-emerald-700">
                      -{formatInr(data.gstr3b.itcCgst)}
                    </td>
                    <td className="p-3 text-right tabular-nums text-emerald-700">
                      -{formatInr(data.gstr3b.itcSgst)}
                    </td>
                    <td className="p-3 text-right tabular-nums font-bold text-emerald-700">
                      -{formatInr(data.gstr3b.itcTotalTax)}
                    </td>
                  </tr>
                  <tr className="bg-blue-50/70 font-bold">
                    <td className="p-3">Net GST Payable (Head-wise)</td>
                    <td className="p-3 text-right">—</td>
                    <td className="p-3 text-right tabular-nums">
                      {formatInr(data.gstr3b.netPayableIgst)}
                    </td>
                    <td className="p-3 text-right tabular-nums">
                      {formatInr(data.gstr3b.netPayableCgst)}
                    </td>
                    <td className="p-3 text-right tabular-nums">
                      {formatInr(data.gstr3b.netPayableSgst)}
                    </td>
                    <td className="p-3 text-right tabular-nums text-blue-800">
                      {formatInr(
                        data.gstr3b.netPayableIgst +
                          data.gstr3b.netPayableCgst +
                          data.gstr3b.netPayableSgst,
                      )}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          ) : activeReport === 'PNL' ? (
            <div className="space-y-4 max-w-xl">
              <h3 className="text-base font-bold text-slate-900 border-b border-slate-200 pb-2">
                Profit &amp; Loss Statement (Excl. GST)
              </h3>
              <div className="space-y-2.5 text-sm">
                <div className="flex justify-between">
                  <span>Net Sales (Taxable Revenue)</span>
                  <span className="font-semibold tabular-nums">
                    {formatInr(data.pnl.totalSalesNet)}
                  </span>
                </div>
                <div className="flex justify-between text-rose-600">
                  <span>Less: Purchases (Excl. GST)</span>
                  <span className="font-semibold tabular-nums">
                    -{formatInr(data.pnl.totalPurchasesNet)}
                  </span>
                </div>
                <div className="flex justify-between pt-2 border-t border-slate-200 font-bold">
                  <span>Gross Profit</span>
                  <span className="tabular-nums">{formatInr(data.pnl.grossProfit)}</span>
                </div>
                <div className="flex justify-between text-emerald-700">
                  <span>Add: Other Income</span>
                  <span className="font-semibold tabular-nums">
                    +{formatInr(data.pnl.totalOtherIncomeNet)}
                  </span>
                </div>
                <div className="flex justify-between text-rose-600">
                  <span>Less: Indirect Expenses</span>
                  <span className="font-semibold tabular-nums">
                    -{formatInr(data.pnl.totalExpensesNet)}
                  </span>
                </div>
                <div className="flex justify-between pt-3 border-t-2 border-slate-300 text-lg font-extrabold">
                  <span>Net Profit / Loss</span>
                  <span
                    className={`tabular-nums ${
                      data.pnl.netProfit >= 0 ? 'text-emerald-700' : 'text-rose-600'
                    }`}
                  >
                    {formatInr(data.pnl.netProfit)}
                  </span>
                </div>
              </div>
            </div>
          ) : activeReport === 'BILL_PROFIT' ? (
            <div className="space-y-3">
              <h3 className="text-base font-bold text-slate-900">
                Bill-Wise Profit &amp; Loss (Based on Item Purchase Rate)
              </h3>
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-500 uppercase border-b border-slate-200">
                  <tr>
                    <th className="py-2 px-3 text-left">Invoice #</th>
                    <th className="py-2 px-3 text-left">Date</th>
                    <th className="py-2 px-3 text-left">Party</th>
                    <th className="py-2 px-3 text-right">Sale (Taxable)</th>
                    <th className="py-2 px-3 text-right">Est. Cost</th>
                    <th className="py-2 px-3 text-right">Profit / Loss</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.billWiseProfit.map((b) => (
                    <tr key={b.id}>
                      <td className="py-2 px-3 font-semibold">{b.documentNumber}</td>
                      <td className="py-2 px-3 text-slate-500">{formatDateDisplay(b.issueDate)}</td>
                      <td className="py-2 px-3">{b.partyName}</td>
                      <td className="py-2 px-3 text-right tabular-nums">
                        {formatInr(b.saleAmount)}
                      </td>
                      <td className="py-2 px-3 text-right tabular-nums text-slate-500">
                        {formatInr(b.estimatedCost)}
                      </td>
                      <td
                        className={`py-2 px-3 text-right tabular-nums font-bold ${
                          b.profit >= 0 ? 'text-emerald-700' : 'text-rose-600'
                        }`}
                      >
                        {formatInr(b.profit)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : activeReport === 'ITEM_SALE' ? (
            <div className="space-y-3">
              <h3 className="text-base font-bold text-slate-900">Item-Wise Sale &amp; Profit</h3>
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-500 uppercase border-b border-slate-200">
                  <tr>
                    <th className="py-2 px-3 text-left">Item</th>
                    <th className="py-2 px-3 text-left">HSN</th>
                    <th className="py-2 px-3 text-right">Qty Sold</th>
                    <th className="py-2 px-3 text-right">Sales Value</th>
                    <th className="py-2 px-3 text-right">Est. Cost</th>
                    <th className="py-2 px-3 text-right">Profit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.itemWiseSale.map((it, i) => (
                    <tr key={i}>
                      <td className="py-2 px-3 font-semibold">{it.name}</td>
                      <td className="py-2 px-3 font-mono">{it.hsnSac || '—'}</td>
                      <td className="py-2 px-3 text-right tabular-nums">
                        {it.qtySold} {it.unit}
                      </td>
                      <td className="py-2 px-3 text-right tabular-nums">
                        {formatInr(it.salesValue)}
                      </td>
                      <td className="py-2 px-3 text-right tabular-nums text-slate-500">
                        {formatInr(it.costValue)}
                      </td>
                      <td className="py-2 px-3 text-right tabular-nums font-bold text-emerald-700">
                        {formatInr(it.profit)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : activeReport === 'ALL_PARTIES' ? (
            <div className="space-y-3">
              <h3 className="text-base font-bold text-slate-900">All Parties Balance Summary</h3>
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-500 uppercase border-b border-slate-200">
                  <tr>
                    <th className="py-2 px-3 text-left">Party Name</th>
                    <th className="py-2 px-3 text-left">Type</th>
                    <th className="py-2 px-3 text-left">GSTIN</th>
                    <th className="py-2 px-3 text-right">Total Billed</th>
                    <th className="py-2 px-3 text-right">Receivable</th>
                    <th className="py-2 px-3 text-right">Payable</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.partySummary.map((p) => (
                    <tr key={p.id}>
                      <td className="py-2 px-3 font-semibold">{p.name}</td>
                      <td className="py-2 px-3 text-slate-500">{p.partyType}</td>
                      <td className="py-2 px-3 font-mono">{p.gstin || '—'}</td>
                      <td className="py-2 px-3 text-right tabular-nums">
                        {formatInr(p.totalBilled)}
                      </td>
                      <td className="py-2 px-3 text-right tabular-nums font-semibold text-emerald-700">
                        {formatInr(p.receivable)}
                      </td>
                      <td className="py-2 px-3 text-right tabular-nums font-semibold text-rose-600">
                        {formatInr(p.payable)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : activeReport === 'CASH_FLOW' ? (
            <div className="space-y-4 max-w-lg">
              <h3 className="text-base font-bold text-slate-900 border-b border-slate-200 pb-2">
                Cash Flow Summary
              </h3>
              <div className="space-y-2.5 text-sm">
                <div className="flex justify-between text-emerald-700">
                  <span>Total Cash &amp; Bank Inflow</span>
                  <span className="font-bold tabular-nums">{formatInr(data.cashFlow.totalInflow)}</span>
                </div>
                <div className="flex justify-between text-rose-600">
                  <span>Total Cash &amp; Bank Outflow</span>
                  <span className="font-bold tabular-nums">
                    -{formatInr(data.cashFlow.totalOutflow)}
                  </span>
                </div>
                <div className="flex justify-between pt-3 border-t-2 border-slate-300 text-lg font-extrabold">
                  <span>Net Cash Flow</span>
                  <span className="tabular-nums">{formatInr(data.cashFlow.netCashFlow)}</span>
                </div>
              </div>
            </div>
          ) : activeReport === 'BALANCE_SHEET' ? (
            <div className="space-y-4">
              <h3 className="text-base font-bold text-slate-900 border-b border-slate-200 pb-2">
                Balance Sheet Snapshot
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-sm">
                <div className="border border-slate-200 rounded-xl p-4 space-y-2">
                  <div className="font-bold text-xs uppercase text-slate-500">Assets</div>
                  <div className="flex justify-between">
                    <span>Cash &amp; Bank Balance</span>
                    <span className="tabular-nums font-semibold">
                      {formatInr(data.balanceSheet.assets.bankOpeningAndFlow)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Accounts Receivable (Debtors)</span>
                    <span className="tabular-nums font-semibold">
                      {formatInr(data.balanceSheet.assets.receivables)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Closing Stock Inventory</span>
                    <span className="tabular-nums font-semibold">
                      {formatInr(data.balanceSheet.assets.stockValue)}
                    </span>
                  </div>
                  <div className="flex justify-between pt-2 border-t font-extrabold text-blue-800">
                    <span>Total Assets</span>
                    <span className="tabular-nums">
                      {formatInr(data.balanceSheet.assets.totalAssets)}
                    </span>
                  </div>
                </div>

                <div className="border border-slate-200 rounded-xl p-4 space-y-2">
                  <div className="font-bold text-xs uppercase text-slate-500">Liabilities</div>
                  <div className="flex justify-between">
                    <span>Accounts Payable (Creditors)</span>
                    <span className="tabular-nums font-semibold">
                      {formatInr(data.balanceSheet.liabilities.payables)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Outstanding Loans</span>
                    <span className="tabular-nums font-semibold">
                      {formatInr(data.balanceSheet.liabilities.loans)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Net GST Payable</span>
                    <span className="tabular-nums font-semibold">
                      {formatInr(data.balanceSheet.liabilities.netTaxPayable)}
                    </span>
                  </div>
                  <div className="flex justify-between pt-2 border-t font-extrabold text-rose-700">
                    <span>Total Liabilities</span>
                    <span className="tabular-nums">
                      {formatInr(data.balanceSheet.liabilities.totalLiabilities)}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          ) : activeReport === 'DAYBOOK' ? (
            <div className="space-y-3">
              <h3 className="text-base font-bold text-slate-900">Day Book</h3>
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-500 uppercase border-b border-slate-200">
                  <tr>
                    <th className="py-2 px-3 text-left">Date</th>
                    <th className="py-2 px-3 text-left">Type</th>
                    <th className="py-2 px-3 text-left">Ref #</th>
                    <th className="py-2 px-3 text-left">Party / Particular</th>
                    <th className="py-2 px-3 text-right">Total</th>
                    <th className="py-2 px-3 text-right">Money In</th>
                    <th className="py-2 px-3 text-right">Money Out</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.dayBook.map((row) => (
                    <tr key={`${row.type}-${row.id}`}>
                      <td className="py-2 px-3 text-slate-600">{formatDateDisplay(row.date)}</td>
                      <td className="py-2 px-3 font-semibold">{row.type}</td>
                      <td className="py-2 px-3 font-mono">{row.refNo}</td>
                      <td className="py-2 px-3">{row.partyName}</td>
                      <td className="py-2 px-3 text-right tabular-nums">{formatInr(row.total)}</td>
                      <td className="py-2 px-3 text-right tabular-nums text-emerald-700 font-semibold">
                        {row.moneyIn > 0 ? formatInr(row.moneyIn) : '—'}
                      </td>
                      <td className="py-2 px-3 text-right tabular-nums text-rose-600 font-semibold">
                        {row.moneyOut > 0 ? formatInr(row.moneyOut) : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : activeReport === 'STOCK' ? (
            <div className="space-y-3">
              <h3 className="text-base font-bold text-slate-900">Stock Summary &amp; Valuation</h3>
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-500 uppercase border-b border-slate-200">
                  <tr>
                    <th className="py-2 px-3 text-left">Item</th>
                    <th className="py-2 px-3 text-left">HSN</th>
                    <th className="py-2 px-3 text-right">Sale Price</th>
                    <th className="py-2 px-3 text-right">Purchase Price</th>
                    <th className="py-2 px-3 text-right">Stock Qty</th>
                    <th className="py-2 px-3 text-right">Stock Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.stockItems.map((it) => (
                    <tr key={it.id}>
                      <td className="py-2 px-3 font-semibold">{it.name}</td>
                      <td className="py-2 px-3 font-mono">{it.hsnSac || '—'}</td>
                      <td className="py-2 px-3 text-right tabular-nums">
                        {formatInr(it.salePrice)}
                      </td>
                      <td className="py-2 px-3 text-right tabular-nums">
                        {formatInr(it.purchasePrice)}
                      </td>
                      <td className="py-2 px-3 text-right tabular-nums font-semibold">
                        {it.itemType === 'SERVICE' ? 'Service' : `${it.stockQty} ${it.unit}`}
                      </td>
                      <td className="py-2 px-3 text-right tabular-nums font-bold">
                        {formatInr(it.stockValue)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="space-y-3">
              <h3 className="text-base font-bold text-slate-900">
                {activeReport === 'SALE' ? 'Sale Register' : 'Purchase Register'}
              </h3>
              <DocTable docs={activeReport === 'SALE' ? data.salesDocs : data.purchaseDocs} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

const DocTable: React.FC<{ docs: VyaparReportsPayload['salesDocs'] }> = ({ docs }) => {
  if (docs.length === 0) {
    return <div className="py-6 text-center text-xs text-slate-400">No matching records.</div>;
  }
  return (
    <table className="w-full text-xs">
      <thead className="bg-slate-50 text-slate-500 uppercase border-b border-slate-200">
        <tr>
          <th className="py-2 px-3 text-left">Doc #</th>
          <th className="py-2 px-3 text-left">Date</th>
          <th className="py-2 px-3 text-left">Party &amp; GSTIN</th>
          <th className="py-2 px-3 text-right">Taxable</th>
          <th className="py-2 px-3 text-right">CGST+SGST</th>
          <th className="py-2 px-3 text-right">IGST</th>
          <th className="py-2 px-3 text-right">Total</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-100">
        {docs.map((d) => (
          <tr key={d.id}>
            <td className="py-2 px-3 font-semibold">{d.documentNumber}</td>
            <td className="py-2 px-3 text-slate-600">{formatDateDisplay(d.issueDate)}</td>
            <td className="py-2 px-3">
              <div>{d.partyName}</div>
              {d.partyGstin && (
                <div className="text-[10px] font-mono text-slate-400">{d.partyGstin}</div>
              )}
            </td>
            <td className="py-2 px-3 text-right tabular-nums">{formatInr(d.subTotalTaxable)}</td>
            <td className="py-2 px-3 text-right tabular-nums">
              {formatInr(d.totalCgst + d.totalSgst)}
            </td>
            <td className="py-2 px-3 text-right tabular-nums">{formatInr(d.totalIgst)}</td>
            <td className="py-2 px-3 text-right tabular-nums font-bold">
              {formatInr(d.grandTotal)}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
};
