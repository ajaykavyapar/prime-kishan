import React, { useEffect, useState } from 'react';
import { formatInr } from '@shared/gst.js';
import { GST_RATES } from '@shared/indian-states.js';
import type { Business, Item } from '@shared/types.js';
import {
  Barcode,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Printer,
  RefreshCw,
  Save,
  Upload,
} from 'lucide-react';
import { apiClient, triggerDownload } from '../lib/api.js';

type UtilityTab = 'BULK_ITEMS' | 'IMPORT_CSV' | 'BARCODE' | 'BACKUP';

export const UtilitiesView: React.FC<{
  business: Business;
  items: Item[];
  onRefresh: () => Promise<void>;
}> = ({ business, items, onRefresh }) => {
  const [tab, setTab] = useState<UtilityTab>('BULK_ITEMS');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  // Bulk Items spreadsheet state
  const [draftItems, setDraftItems] = useState<Item[]>(items);
  const [savingBulk, setSavingBulk] = useState(false);

  useEffect(() => {
    setDraftItems(items);
  }, [items]);

  // Barcode Generator state
  const [selectedBarcodeItemId, setSelectedBarcodeItemId] = useState(items[0]?.id || '');
  const [labelQty, setLabelQty] = useState(8);
  const selectedBarcodeItem =
    items.find((i) => i.id === selectedBarcodeItemId) || items[0] || null;

  function updateDraft(id: string, patch: Partial<Item>) {
    setDraftItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  }

  async function saveBulkItems() {
    setSavingBulk(true);
    setNotice('');
    setError('');
    try {
      const res = await apiClient.bulkUpdateItems(
        business.id,
        draftItems.map((d) => ({
          id: d.id,
          hsnSac: d.hsnSac,
          salePrice: Number(d.salePrice) || 0,
          purchasePrice: Number(d.purchasePrice) || 0,
          wholesalePrice: Number(d.wholesalePrice) || 0,
          mrp: Number(d.mrp) || 0,
          gstRate: Number(d.gstRate) || 0,
          taxIncluded: d.taxIncluded,
          stockQty: Number(d.stockQty) || 0,
        })),
      );
      await onRefresh();
      setNotice(`Updated ${res.updatedCount} items in bulk.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bulk update failed');
    } finally {
      setSavingBulk(false);
    }
  }

  function downloadItemTemplateCsv() {
    const csv = [
      'name,itemType,sku,hsnSac,unit,salePrice,purchasePrice,mrp,gstRate,stockQty',
      'Sample USB Cable,PRODUCT,SKU-USB-01,8544,PCS,250,150,299,18,50',
      'Installation Support,SERVICE,SVC-INST,998314,SVC,1200,0,1200,18,0',
    ].join('\r\n');
    triggerDownload(new Blob([csv], { type: 'text/csv' }), 'vyapar-items-template.csv');
  }

  function downloadPartyTemplateCsv() {
    const csv = [
      'name,partyType,phone,email,gstin,stateCode,billingAddress',
      'Metro Electronics,CUSTOMER,9820012345,accounts@metro.in,,27,"Andheri West, Mumbai"',
    ].join('\r\n');
    triggerDownload(new Blob([csv], { type: 'text/csv' }), 'vyapar-parties-template.csv');
  }

  function parseCsvLines(text: string): string[][] {
    const rows: string[][] = [];
    let row: string[] = [];
    let cur = '';
    let inQuotes = false;
    const normalized = text.replace(/^\uFEFF/, '');
    for (let i = 0; i < normalized.length; i++) {
      const ch = normalized[i];
      if (inQuotes) {
        if (ch === '"' && normalized[i + 1] === '"') {
          cur += '"';
          i += 1;
        } else if (ch === '"') {
          inQuotes = false;
        } else {
          cur += ch;
        }
      } else if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(cur.trim());
        cur = '';
      } else if (ch === '\r' || ch === '\n') {
        if (ch === '\r' && normalized[i + 1] === '\n') i += 1;
        row.push(cur.trim());
        if (row.some((c) => c.length > 0)) rows.push(row);
        row = [];
        cur = '';
      } else {
        cur += ch;
      }
    }
    row.push(cur.trim());
    if (row.some((c) => c.length > 0)) rows.push(row);
    return rows;
  }

  async function handleCsvUpload(
    e: React.ChangeEvent<HTMLInputElement>,
    kind: 'ITEMS' | 'PARTIES',
  ) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    setNotice('');
    try {
      const content = await file.text();
      const rows = parseCsvLines(content);
      if (rows.length < 2) {
        setError('CSV must have a header row and at least one data row.');
        return;
      }
      const headers = rows[0].map((h) => h.toLowerCase());
      const dataRows = rows.slice(1).map((cols) => {
        const obj: Record<string, string> = {};
        headers.forEach((h, idx) => {
          obj[h] = cols[idx] || '';
        });
        return obj;
      });

      if (kind === 'ITEMS') {
        const mapped = dataRows
          .filter((r) => r.name)
          .map((r) => ({
            name: r.name,
            itemType: (r.itemtype === 'SERVICE' ? 'SERVICE' : 'PRODUCT') as 'PRODUCT' | 'SERVICE',
            sku: r.sku || '',
            hsnSac: r.hsnsac || '',
            unit: r.unit || 'PCS',
            salePrice: Number(r.saleprice) || 0,
            purchasePrice: Number(r.purchaseprice) || 0,
            mrp: Number(r.mrp) || 0,
            gstRate: r.gstrate !== undefined && r.gstrate !== '' ? Number(r.gstrate) || 0 : 18,
            stockQty: Number(r.stockqty) || 0,
          }));
        const res = await apiClient.importItems(business.id, mapped);
        await onRefresh();
        setNotice(`Imported ${res.importedCount} items from CSV.`);
      } else {
        const mapped = dataRows
          .filter((r) => r.name)
          .map((r) => ({
            name: r.name,
            partyType: (r.partytype === 'SUPPLIER' ? 'SUPPLIER' : 'CUSTOMER') as
              | 'CUSTOMER'
              | 'SUPPLIER',
            phone: r.phone || '',
            email: r.email || '',
            gstin: r.gstin || '',
            stateCode: r.statecode || '27',
            billingAddress: r.billingaddress || '',
          }));
        const res = await apiClient.importParties(business.id, mapped);
        await onRefresh();
        setNotice(`Imported ${res.importedCount} parties from CSV.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Import failed');
    }
  }

  async function handleRestoreBackup(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    setNotice('');
    try {
      const json = JSON.parse(await file.text()) as Record<string, unknown>;
      const res = await apiClient.restoreBackup(business.id, json);
      await onRefresh();
      setNotice(
        `Restored ${res.importedParties} parties and ${res.importedItems} items from backup.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid backup JSON file');
    }
  }

  return (
    <div className="space-y-4">
      <div className="no-print bg-white rounded-xl border border-slate-200 p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 p-1 rounded-lg">
          {(
            [
              { id: 'BULK_ITEMS', label: 'Bulk Update Items' },
              { id: 'IMPORT_CSV', label: 'Import Items / Parties (CSV)' },
              { id: 'BARCODE', label: 'Barcode Generator' },
              { id: 'BACKUP', label: 'Backup & Restore' },
            ] as Array<{ id: UtilityTab; label: string }>
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTab(t.id);
                setNotice('');
                setError('');
              }}
              className={`px-3.5 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                tab === t.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {notice && (
        <div className="no-print p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-sm flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" /> {notice}
        </div>
      )}
      {error && (
        <div className="no-print p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm">
          {error}
        </div>
      )}

      {tab === 'BULK_ITEMS' && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Bulk Item Price &amp; Tax Editor</h3>
              <p className="text-xs text-slate-500">
                Edit HSN, Sale Rate, Purchase Rate, MRP, GST % and Stock across all items at once
              </p>
            </div>
            <button
              type="button"
              disabled={savingBulk}
              onClick={saveBulkItems}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" /> {savingBulk ? 'Saving...' : 'Save All Changes'}
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-500 uppercase border-b border-slate-200">
                <tr>
                  <th className="p-2.5 text-left">Item Name</th>
                  <th className="p-2.5 text-left w-24">HSN</th>
                  <th className="p-2.5 text-right w-24">Sale ₹</th>
                  <th className="p-2.5 text-right w-24">Purchase ₹</th>
                  <th className="p-2.5 text-right w-24">MRP ₹</th>
                  <th className="p-2.5 text-center w-24">GST %</th>
                  <th className="p-2.5 text-right w-24">Stock</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {draftItems.map((it) => (
                  <tr key={it.id}>
                    <td className="p-2.5 font-semibold text-slate-900">{it.name}</td>
                    <td className="p-2">
                      <input
                        type="text"
                        value={it.hsnSac}
                        onChange={(e) => updateDraft(it.id, { hsnSac: e.target.value })}
                        className="w-full px-2 py-1 rounded border border-slate-300 font-mono"
                      />
                    </td>
                    <td className="p-2">
                      <input
                        type="number"
                        step="0.01"
                        value={it.salePrice}
                        onChange={(e) =>
                          updateDraft(it.id, { salePrice: Number(e.target.value) || 0 })
                        }
                        className="w-full px-2 py-1 rounded border border-slate-300 text-right"
                      />
                    </td>
                    <td className="p-2">
                      <input
                        type="number"
                        step="0.01"
                        value={it.purchasePrice}
                        onChange={(e) =>
                          updateDraft(it.id, { purchasePrice: Number(e.target.value) || 0 })
                        }
                        className="w-full px-2 py-1 rounded border border-slate-300 text-right"
                      />
                    </td>
                    <td className="p-2">
                      <input
                        type="number"
                        step="0.01"
                        value={it.mrp}
                        onChange={(e) => updateDraft(it.id, { mrp: Number(e.target.value) || 0 })}
                        className="w-full px-2 py-1 rounded border border-slate-300 text-right"
                      />
                    </td>
                    <td className="p-2">
                      <select
                        value={it.gstRate}
                        onChange={(e) => updateDraft(it.id, { gstRate: Number(e.target.value) })}
                        className="w-full px-1.5 py-1 rounded border border-slate-300 bg-white"
                      >
                        {GST_RATES.map((r) => (
                          <option key={r} value={r}>
                            {r}%
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="p-2">
                      <input
                        type="number"
                        step="0.01"
                        disabled={it.itemType === 'SERVICE'}
                        value={it.stockQty}
                        onChange={(e) =>
                          updateDraft(it.id, { stockQty: Number(e.target.value) || 0 })
                        }
                        className="w-full px-2 py-1 rounded border border-slate-300 text-right disabled:bg-slate-100"
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'IMPORT_CSV' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-3">
            <div className="flex items-center gap-2 font-bold text-sm text-slate-900">
              <FileSpreadsheet className="w-4 h-4 text-blue-600" /> Import Items from CSV / Excel
            </div>
            <p className="text-xs text-slate-500">
              Upload a CSV file containing items (`name`, `sku`, `hsnSac`, `salePrice`, `purchasePrice`,
              `mrp`, `gstRate`, `stockQty`).
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={downloadItemTemplateCsv}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> Download Template
              </button>
              <label className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold cursor-pointer">
                <Upload className="w-3.5 h-3.5" /> Upload Items CSV
                <input
                  type="file"
                  accept=".csv,text/csv"
                  onChange={(e) => handleCsvUpload(e, 'ITEMS')}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-3">
            <div className="flex items-center gap-2 font-bold text-sm text-slate-900">
              <FileSpreadsheet className="w-4 h-4 text-emerald-600" /> Import Parties from CSV / Excel
            </div>
            <p className="text-xs text-slate-500">
              Upload a CSV file containing customers/suppliers (`name`, `partyType`, `phone`, `email`,
              `gstin`, `stateCode`, `billingAddress`).
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={downloadPartyTemplateCsv}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> Download Template
              </button>
              <label className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer">
                <Upload className="w-3.5 h-3.5" /> Upload Parties CSV
                <input
                  type="file"
                  accept=".csv,text/csv"
                  onChange={(e) => handleCsvUpload(e, 'PARTIES')}
                  className="hidden"
                />
              </label>
            </div>
          </div>
        </div>
      )}

      {tab === 'BARCODE' && (
        <div className="space-y-4">
          <div className="no-print bg-white rounded-xl border border-slate-200 p-4 shadow-xs flex flex-wrap items-end gap-3">
            <div className="flex-1 min-w-[220px]">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Select Item for Barcode Stickers
              </label>
              <select
                value={selectedBarcodeItem?.id || ''}
                onChange={(e) => setSelectedBarcodeItemId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
              >
                {items.map((it) => (
                  <option key={it.id} value={it.id}>
                    {it.name} ({it.sku || it.hsnSac || 'NO-SKU'})
                  </option>
                ))}
              </select>
            </div>
            <div className="w-28">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Label Count
              </label>
              <input
                type="number"
                min="1"
                max="40"
                value={labelQty}
                onChange={(e) => setLabelQty(Math.min(40, Math.max(1, Number(e.target.value) || 1)))}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" /> Print Barcode Sheet
            </button>
          </div>

          {selectedBarcodeItem && (
            <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {Array.from({ length: labelQty }).map((_, idx) => (
                  <div
                    key={idx}
                    className="break-inside-avoid border border-dashed border-slate-400 rounded-lg p-3 text-center space-y-1"
                  >
                    <div className="text-[10px] font-bold uppercase text-slate-500 truncate">
                      {business.name}
                    </div>
                    <div className="text-xs font-bold text-slate-900 truncate">
                      {selectedBarcodeItem.name}
                    </div>
                    <BarcodeSvg code={selectedBarcodeItem.sku || selectedBarcodeItem.id.slice(0, 8)} />
                    <div className="font-mono text-[10px] tracking-widest">
                      {selectedBarcodeItem.sku || selectedBarcodeItem.id.slice(0, 8)}
                    </div>
                    <div className="text-xs font-extrabold text-slate-900">
                      {selectedBarcodeItem.mrp > 0
                        ? `MRP ${formatInr(selectedBarcodeItem.mrp)}`
                        : formatInr(selectedBarcodeItem.salePrice)}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'BACKUP' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Export Cloud Backup (JSON)</h3>
            <p className="text-xs text-slate-500">
              Download your full business snapshot (settings, parties, items, documents) to your
              Windows PC.
            </p>
            <button
              type="button"
              onClick={async () => {
                setError('');
                try {
                  await apiClient.downloadBackup(business.id, business.name);
                } catch (err) {
                  setError(err instanceof Error ? err.message : 'Failed to download backup');
                }
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> Download JSON Backup
            </button>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Restore Parties &amp; Items</h3>
            <p className="text-xs text-slate-500">
              Import parties and items from an exported Prime Kishan JSON backup into this company.
            </p>
            <label className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 text-white text-xs font-semibold cursor-pointer">
              <RefreshCw className="w-3.5 h-3.5" /> Select Backup JSON
              <input
                type="file"
                accept=".json,application/json"
                onChange={handleRestoreBackup}
                className="hidden"
              />
            </label>
          </div>
        </div>
      )}
    </div>
  );
};

const BarcodeSvg: React.FC<{ code: string }> = ({ code }) => {
  const bars: number[] = [];
  for (let i = 0; i < code.length; i++) {
    const ch = code.charCodeAt(i);
    bars.push((ch % 3) + 1, ((ch >> 2) % 2) + 1, ((ch >> 4) % 3) + 1);
  }
  let x = 4;
  return (
    <svg viewBox="0 0 140 34" className="w-full h-8 mx-auto" aria-label={code}>
      <Barcode className="hidden" />
      {bars.map((w, idx) => {
        const curX = x;
        x += w + 1.5;
        if (curX > 136) return null;
        return idx % 2 === 0 ? (
          <rect key={idx} x={curX} y="2" width={w} height="30" fill="#0f172a" />
        ) : null;
      })}
    </svg>
  );
};
