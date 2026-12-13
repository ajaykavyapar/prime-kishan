import React, { useEffect, useState } from 'react';
import { buildUpiPaymentUri } from '@shared/gst.js';
import { INDIAN_STATES, validateGstin } from '@shared/indian-states.js';
import type { Business, GstRegistrationType, PrintTemplate } from '@shared/types.js';
import { CheckCircle2, Download, ImagePlus, Plus, Save, Trash2 } from 'lucide-react';
import { useQrCodeDataUrl } from '../lib/upi-qr.js';

interface SettingsViewProps {
  business: Business;
  onUpdateBusiness: (payload: Partial<Business>) => Promise<void>;
  onCreateBusiness: (payload: Partial<Business>) => Promise<void>;
  onDownloadBackup: () => Promise<void>;
}

type SettingsTab = 'GENERAL' | 'PRINT' | 'TRANSACTIONS' | 'BANK';

export const SettingsView: React.FC<SettingsViewProps> = ({
  business,
  onUpdateBusiness,
  onCreateBusiness,
  onDownloadBackup,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTab>('GENERAL');
  const [form, setForm] = useState<Business>(business);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState('');
  const [error, setError] = useState('');
  const [newBizName, setNewBizName] = useState('');
  const [showNewBiz, setShowNewBiz] = useState(false);

  useEffect(() => {
    setForm(business);
  }, [business]);

  const gstinCheck = validateGstin(form.gstin);
  const previewUpiUri = buildUpiPaymentUri({
    upiId: form.upiId,
    payeeName: form.name,
    amount: 100,
    transactionNote: 'Test QR',
  });
  const qrDataUrl = useQrCodeDataUrl(previewUpiUri, 110);

  function updateField<K extends keyof Business>(key: K, value: Business[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  function handleGstinChange(raw: string) {
    const upper = raw.toUpperCase();
    const check = validateGstin(upper);
    setForm((prev) => ({
      ...prev,
      gstin: upper,
      ...(check.stateCode ? { stateCode: check.stateCode } : {}),
      ...(check.pan ? { pan: check.pan } : {}),
    }));
  }

  function handleImageUpload(
    e: React.ChangeEvent<HTMLInputElement>,
    field: 'logoDataUrl' | 'signatureDataUrl',
  ) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 300000) {
      setError('Image size must be under 300 KB');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        updateField(field, reader.result);
      }
    };
    reader.readAsDataURL(file);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!gstinCheck.valid) {
      setError(gstinCheck.error || 'Invalid GSTIN');
      return;
    }
    setError('');
    setSavedNotice('');
    setSaving(true);
    try {
      await onUpdateBusiness(form);
      setSavedNotice('Settings saved & synced to cloud.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save settings');
    } finally {
      setSaving(false);
    }
  }

  async function handleAddNewBusiness(e: React.FormEvent) {
    e.preventDefault();
    if (newBizName.trim().length < 2) {
      setError('Business name must be at least 2 characters.');
      return;
    }
    setError('');
    try {
      await onCreateBusiness({ name: newBizName.trim(), stateCode: form.stateCode });
      setNewBizName('');
      setShowNewBiz(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create business');
    }
  }

  const themeCards: Array<{ key: PrintTemplate; title: string; desc: string }> = [
    { key: 'A4_CLASSIC', title: 'A4 Classic GST', desc: 'Vyapar bordered tax & HSN table' },
    { key: 'A4_TALLY', title: 'A4 Tally Standard', desc: 'Dense accounting GST voucher style' },
    { key: 'A4_MODERN', title: 'A4 Double Modern', desc: 'Colored header & sleek cards' },
    { key: 'A4_FRENCH_ELITE', title: 'A4 French Elite', desc: 'Gold & navy double-frame luxury' },
    { key: 'A5_HALF', title: 'A5 Half-Page', desc: 'Compact landscape/half-sheet print' },
    { key: 'THERMAL_80MM', title: 'Thermal 3" (80mm)', desc: 'POS counter receipt with QR' },
    { key: 'THERMAL_58MM', title: 'Thermal 2" (58mm)', desc: 'Portable Bluetooth mini printer' },
  ];

  return (
    <div className="space-y-5 max-w-5xl">
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 p-1 rounded-lg">
          {(
            [
              { key: 'GENERAL', label: 'Company & Logo' },
              { key: 'PRINT', label: 'Print Themes & Signature' },
              { key: 'TRANSACTIONS', label: 'Transactions, Batch & MRP' },
              { key: 'BANK', label: 'Bank & UPI QR' },
            ] as Array<{ key: SettingsTab; label: string }>
          ).map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setActiveTab(t.key)}
              className={`px-3.5 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                activeTab === t.key ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onDownloadBackup}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> Backup JSON
          </button>
          <button
            type="button"
            onClick={() => setShowNewBiz((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Add Company
          </button>
        </div>
      </div>

      {showNewBiz && (
        <form
          onSubmit={handleAddNewBusiness}
          className="bg-blue-50 border border-blue-200 rounded-xl p-4 flex flex-wrap items-center gap-3"
        >
          <input
            type="text"
            required
            value={newBizName}
            onChange={(e) => setNewBizName(e.target.value)}
            placeholder="New Company / Branch Name..."
            className="flex-1 min-w-[220px] px-3 py-2 rounded-lg border border-blue-300 bg-white text-sm"
          />
          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-blue-700 text-white text-sm font-semibold cursor-pointer"
          >
            Create Company
          </button>
        </form>
      )}

      {error && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm">
          {error}
        </div>
      )}
      {savedNotice && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-sm flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" /> {savedNotice}
        </div>
      )}

      <form onSubmit={handleSave} className="space-y-5">
        {activeTab === 'GENERAL' && (
          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-100">
              <div className="flex items-center gap-4">
                {form.logoDataUrl ? (
                  <img
                    src={form.logoDataUrl}
                    alt="Company Logo"
                    className="w-16 h-16 object-contain rounded-lg border border-slate-200 p-1 bg-white"
                  />
                ) : (
                  <div className="w-16 h-16 rounded-lg border-2 border-dashed border-slate-300 flex items-center justify-center text-slate-400 text-[10px] text-center p-1">
                    No Logo
                  </div>
                )}
                <div className="space-y-1.5">
                  <div className="text-xs font-bold text-slate-800">Company Logo</div>
                  <div className="flex items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 cursor-pointer">
                      <ImagePlus className="w-3.5 h-3.5" /> Upload Logo
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => handleImageUpload(e, 'logoDataUrl')}
                        className="hidden"
                      />
                    </label>
                    {form.logoDataUrl && (
                      <button
                        type="button"
                        onClick={() => updateField('logoDataUrl', '')}
                        className="p-1.5 rounded text-rose-600 hover:bg-rose-50 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Business Name *
                </label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => updateField('name', e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Legal Name
                </label>
                <input
                  type="text"
                  value={form.legalName}
                  onChange={(e) => updateField('legalName', e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  GST Registration Type
                </label>
                <select
                  value={form.registrationType}
                  onChange={(e) =>
                    updateField('registrationType', e.target.value as GstRegistrationType)
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                >
                  <option value="REGULAR">Regular GST Dealer</option>
                  <option value="COMPOSITION">Composition Scheme</option>
                  <option value="UNREGISTERED">Unregistered (Non-GST)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">GSTIN</label>
                <input
                  type="text"
                  maxLength={15}
                  value={form.gstin}
                  onChange={(e) => handleGstinChange(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono uppercase"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">State *</label>
                <select
                  value={form.stateCode}
                  onChange={(e) => updateField('stateCode', e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                >
                  {INDIAN_STATES.map((st) => (
                    <option key={st.code} value={st.code}>
                      {st.code} - {st.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Phone</label>
                <input
                  type="text"
                  value={form.phone}
                  onChange={(e) => updateField('phone', e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Email</label>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => updateField('email', e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">City</label>
                <input
                  type="text"
                  value={form.city}
                  onChange={(e) => updateField('city', e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Pincode</label>
                <input
                  type="text"
                  value={form.pincode}
                  onChange={(e) => updateField('pincode', e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Business Address
              </label>
              <input
                type="text"
                value={form.address}
                onChange={(e) => updateField('address', e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
          </div>
        )}

        {activeTab === 'PRINT' && (
          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-5">
            <div>
              <h3 className="text-sm font-bold text-slate-900 mb-3">
                Select Invoice Print Theme (Vyapar, A5 &amp; Thermal Themes)
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                {themeCards.map((tc) => (
                  <button
                    key={tc.key}
                    type="button"
                    onClick={() => updateField('defaultPrintTemplate', tc.key)}
                    className={`text-left p-3 rounded-xl border-2 transition cursor-pointer ${
                      form.defaultPrintTemplate === tc.key
                        ? 'border-blue-700 bg-blue-50/70'
                        : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="text-xs font-bold text-slate-900">{tc.title}</div>
                    <div className="text-[11px] text-slate-500 mt-1">{tc.desc}</div>
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-slate-100">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Theme Accent Color
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={form.brandColor || '#1e40af'}
                    onChange={(e) => updateField('brandColor', e.target.value)}
                    className="h-9 w-12 rounded border border-slate-300 cursor-pointer"
                  />
                  <input
                    type="text"
                    value={form.brandColor}
                    onChange={(e) => updateField('brandColor', e.target.value)}
                    className="flex-1 px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Signatory Label
                </label>
                <input
                  type="text"
                  value={form.signatoryLabel}
                  onChange={(e) => updateField('signatoryLabel', e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Digital Signature Image
                </label>
                <div className="flex items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 cursor-pointer">
                    <ImagePlus className="w-3.5 h-3.5" /> Upload Signature
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => handleImageUpload(e, 'signatureDataUrl')}
                      className="hidden"
                    />
                  </label>
                  {form.signatureDataUrl && (
                    <>
                      <img
                        src={form.signatureDataUrl}
                        alt="Signature"
                        className="h-9 object-contain border border-slate-200 rounded px-1"
                      />
                      <button
                        type="button"
                        onClick={() => updateField('signatureDataUrl', '')}
                        className="p-1 text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-100">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.showPartyBalanceOnPrint}
                  onChange={(e) => updateField('showPartyBalanceOnPrint', e.target.checked)}
                />
                Show Received &amp; Balance Due Summary on Printed Invoices
              </label>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Default Terms &amp; Conditions
              </label>
              <textarea
                rows={3}
                value={form.termsAndConditions}
                onChange={(e) => updateField('termsAndConditions', e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
          </div>
        )}

        {activeTab === 'TRANSACTIONS' && (
          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-5">
            <div>
              <h3 className="text-sm font-bold text-slate-900 mb-3">
                Item &amp; Invoice Column Toggles (Pharmacy / Retail / FMCG)
              </h3>
              <div className="flex flex-wrap gap-6 text-xs font-semibold text-slate-700">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.enableMrpColumn}
                    onChange={(e) => updateField('enableMrpColumn', e.target.checked)}
                  />
                  Enable MRP Column on Items &amp; Invoices
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.enableBatchExpiry}
                    onChange={(e) => updateField('enableBatchExpiry', e.target.checked)}
                  />
                  Enable Batch No. &amp; Expiry Date Tracking
                </label>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100">
              <h3 className="text-sm font-bold text-slate-900 mb-3">
                Document Prefixes &amp; Next Auto-Numbers
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <SeqField
                  label="Invoice Prefix"
                  value={form.invoicePrefix}
                  onChange={(v) => updateField('invoicePrefix', v)}
                />
                <NumField
                  label="Next Invoice #"
                  value={form.nextInvoiceNumber}
                  onChange={(v) => updateField('nextInvoiceNumber', v)}
                />
                <SeqField
                  label="Estimate Prefix"
                  value={form.estimatePrefix}
                  onChange={(v) => updateField('estimatePrefix', v)}
                />
                <NumField
                  label="Next Estimate #"
                  value={form.nextEstimateNumber}
                  onChange={(v) => updateField('nextEstimateNumber', v)}
                />
                <SeqField
                  label="Sale Order Prefix"
                  value={form.saleOrderPrefix}
                  onChange={(v) => updateField('saleOrderPrefix', v)}
                />
                <NumField
                  label="Next Sale Order #"
                  value={form.nextSaleOrderNumber}
                  onChange={(v) => updateField('nextSaleOrderNumber', v)}
                />
                <SeqField
                  label="Challan Prefix"
                  value={form.challanPrefix}
                  onChange={(v) => updateField('challanPrefix', v)}
                />
                <NumField
                  label="Next Challan #"
                  value={form.nextChallanNumber}
                  onChange={(v) => updateField('nextChallanNumber', v)}
                />
                <SeqField
                  label="Credit Note Prefix"
                  value={form.creditNotePrefix}
                  onChange={(v) => updateField('creditNotePrefix', v)}
                />
                <NumField
                  label="Next Credit Note #"
                  value={form.nextCreditNoteNumber}
                  onChange={(v) => updateField('nextCreditNoteNumber', v)}
                />
                <SeqField
                  label="Debit Note Prefix"
                  value={form.debitNotePrefix}
                  onChange={(v) => updateField('debitNotePrefix', v)}
                />
                <NumField
                  label="Next Debit Note #"
                  value={form.nextDebitNoteNumber}
                  onChange={(v) => updateField('nextDebitNoteNumber', v)}
                />
                <SeqField
                  label="Purchase Prefix"
                  value={form.purchasePrefix}
                  onChange={(v) => updateField('purchasePrefix', v)}
                />
                <NumField
                  label="Next Purchase #"
                  value={form.nextPurchaseNumber}
                  onChange={(v) => updateField('nextPurchaseNumber', v)}
                />
              </div>
            </div>
          </div>
        )}

        {activeTab === 'BANK' && (
          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-4">
            <h3 className="text-sm font-bold text-slate-900">
              Invoice Bank Details &amp; Dynamic UPI QR
            </h3>
            <div className="flex flex-col sm:flex-row gap-5">
              <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Bank Name
                  </label>
                  <input
                    type="text"
                    value={form.bankName}
                    onChange={(e) => updateField('bankName', e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Account Number
                  </label>
                  <input
                    type="text"
                    value={form.bankAccountNo}
                    onChange={(e) => updateField('bankAccountNo', e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    IFSC Code
                  </label>
                  <input
                    type="text"
                    value={form.bankIfsc}
                    onChange={(e) => updateField('bankIfsc', e.target.value.toUpperCase())}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono uppercase"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Branch</label>
                  <input
                    type="text"
                    value={form.bankBranch}
                    onChange={(e) => updateField('bankBranch', e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    UPI ID (Printed as QR Code on Invoices)
                  </label>
                  <input
                    type="text"
                    value={form.upiId}
                    onChange={(e) => updateField('upiId', e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
              </div>
              <div className="w-full sm:w-40 flex flex-col items-center justify-center p-3 rounded-xl bg-slate-50 border border-slate-200">
                {qrDataUrl ? (
                  <>
                    <img src={qrDataUrl} alt="UPI QR Preview" className="w-24 h-24 rounded" />
                    <span className="text-[11px] font-medium text-slate-600 mt-1.5">
                      Live UPI QR
                    </span>
                  </>
                ) : (
                  <span className="text-xs text-slate-400 text-center">Enter UPI ID</span>
                )}
              </div>
            </div>
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold shadow-sm cursor-pointer disabled:opacity-60"
          >
            <Save className="w-4 h-4" /> {saving ? 'Saving...' : 'Save Settings'}
          </button>
        </div>
      </form>
    </div>
  );
};

const SeqField: React.FC<{ label: string; value: string; onChange: (v: string) => void }> = ({
  label,
  value,
  onChange,
}) => (
  <div>
    <label className="block text-xs font-semibold text-slate-700 mb-1">{label}</label>
    <input
      type="text"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
    />
  </div>
);

const NumField: React.FC<{ label: string; value: number; onChange: (v: number) => void }> = ({
  label,
  value,
  onChange,
}) => (
  <div>
    <label className="block text-xs font-semibold text-slate-700 mb-1">{label}</label>
    <input
      type="number"
      min="1"
      value={value || ''}
      onChange={(e) => {
        const raw = e.target.value;
        onChange(raw === '' ? 0 : Math.max(0, Number(raw) || 0));
      }}
      onBlur={() => {
        if (!value || value < 1) onChange(1);
      }}
      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
    />
  </div>
);
