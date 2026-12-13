import React, { useEffect, useMemo, useState } from 'react';
import { calculateDocumentTotals, formatInr, round2 } from '@shared/gst.js';
import { GST_RATES, UNIT_OPTIONS, validateGstin } from '@shared/indian-states.js';
import type {
  BillingDocument,
  Business,
  DocumentLineInput,
  Item,
  Party,
  PaymentMode,
  SaleMode,
} from '@shared/types.js';
import {
  CheckCircle2,
  Download,
  FileImage,
  FileText,
  Loader2,
  PackagePlus,
  Paperclip,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { apiClient, isNativeMobileApp } from '../lib/api.js';
import { getLocalTodayIso } from '../lib/formatters.js';

const MAX_RAW_FILE_BYTES = 2 * 1024 * 1024;

function compressImageToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.onload = () => {
      const rawUrl = String(reader.result || '');
      if (file.size <= 350000) {
        resolve(rawUrl);
        return;
      }
      const img = new Image();
      img.onerror = () => resolve(rawUrl);
      img.onload = () => {
        const maxDim = 1500;
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(rawUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.84));
      };
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
  });
}

export async function readAndOptimizeBillFile(file: File): Promise<{
  fileName: string;
  dataUrl: string;
}> {
  const lower = file.name.toLowerCase();
  const isImage = file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp)$/i.test(lower);

  if (isImage) {
    const dataUrl = await compressImageToDataUrl(file);
    if (dataUrl.length > 2900000) {
      throw new Error('Compressed image is still too large. Please upload a file under 2 MB.');
    }
    return { fileName: file.name.slice(0, 180), dataUrl };
  }

  if (file.size > MAX_RAW_FILE_BYTES) {
    throw new Error('PDF / document size must be under 2 MB.');
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read bill file'));
    reader.onload = () => resolve(String(reader.result || ''));
    reader.readAsDataURL(file);
  });

  return { fileName: file.name.slice(0, 180), dataUrl };
}

interface BillPreviewFrameProps {
  fileName: string;
  dataUrl: string;
  heightClass?: string;
}

export const BillPreviewFrame: React.FC<BillPreviewFrameProps> = ({
  fileName,
  dataUrl,
  heightClass = 'h-72',
}) => {
  const isImage = dataUrl.startsWith('data:image/');
  const isPdf = dataUrl.startsWith('data:application/pdf') || fileName.toLowerCase().endsWith('.pdf');

  if (isImage) {
    return (
      <div
        className={`bg-slate-900/5 rounded-xl border border-slate-200 overflow-auto ${heightClass} flex items-center justify-center p-2`}
      >
        <img
          src={dataUrl}
          alt={fileName || 'Uploaded supplier bill'}
          className="max-h-full max-w-full object-contain rounded"
        />
      </div>
    );
  }

  if (isPdf && !isNativeMobileApp()) {
    return (
      <iframe
        title={fileName || 'Supplier Bill PDF'}
        src={dataUrl}
        className={`w-full ${heightClass} rounded-xl border border-slate-200 bg-white`}
      />
    );
  }

  return (
    <div
      className={`bg-slate-50 rounded-xl border border-slate-200 ${heightClass} flex flex-col items-center justify-center p-4 text-center`}
    >
      <FileText className="w-10 h-10 text-blue-600 mb-2" />
      <p className="text-sm font-semibold text-slate-800">{fileName || 'Attached Supplier Bill'}</p>
      <a
        href={dataUrl}
        download={fileName || 'supplier-bill'}
        className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold"
      >
        <Download className="w-3.5 h-3.5" /> Download Bill File
      </a>
    </div>
  );
};

interface BillAttachmentViewerModalProps {
  doc: BillingDocument;
  onClose: () => void;
}

export const BillAttachmentViewerModal: React.FC<BillAttachmentViewerModalProps> = ({
  doc,
  onClose,
}) => {
  if (!doc.attachmentDataUrl) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/75 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-3xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div className="flex items-center gap-2 min-w-0">
            <Paperclip className="w-4 h-4 text-blue-700 shrink-0" />
            <div className="truncate">
              <div className="text-sm font-bold text-slate-900 truncate">
                {doc.attachmentName || 'Supplier Purchase Bill'}
              </div>
              <div className="text-[11px] text-slate-500">
                {doc.documentNumber} • {doc.partyName} • {formatInr(doc.grandTotal)}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <a
              href={doc.attachmentDataUrl}
              download={doc.attachmentName || `${doc.documentNumber}-bill`}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700"
            >
              <Download className="w-3.5 h-3.5" /> Download
            </a>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
        <div className="p-4 flex-1 overflow-auto bg-slate-100">
          <BillPreviewFrame
            fileName={doc.attachmentName || doc.documentNumber}
            dataUrl={doc.attachmentDataUrl}
            heightClass="h-[70vh]"
          />
        </div>
      </div>
    </div>
  );
};

function createEmptyPurchaseLine(defaultGst = 18): DocumentLineInput {
  return {
    itemId: null,
    name: '',
    description: '',
    hsnSac: '',
    batchNo: '',
    expiryDate: '',
    mrp: 0,
    quantity: 1,
    unit: 'PCS',
    unitPrice: 0,
    salePrice: 0,
    taxIncluded: false,
    discountPercent: 0,
    discountAmount: 0,
    gstRate: defaultGst,
    cessRate: 0,
  };
}

interface UploadPurchaseBillModalProps {
  business: Business;
  parties: Party[];
  items: Item[];
  onClose: () => void;
  onSaved: (
    doc: BillingDocument,
    meta?: { autoCreatedParty?: boolean; autoAddedItemsCount?: number },
  ) => Promise<void> | void;
  onOpenFullEditor: (prefill: Partial<BillingDocument>) => void;
}

export const UploadPurchaseBillModal: React.FC<UploadPurchaseBillModalProps> = ({
  business,
  parties,
  items,
  onClose,
  onSaved,
  onOpenFullEditor,
}) => {
  const [attachmentName, setAttachmentName] = useState('');
  const [attachmentDataUrl, setAttachmentDataUrl] = useState('');
  const [ocrSummary, setOcrSummary] = useState('');
  const [rawOcrText, setRawOcrText] = useState('');
  const [showRawOcr, setShowRawOcr] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  const [partyId, setPartyId] = useState('');
  const [partyName, setPartyName] = useState('');
  const [partyGstin, setPartyGstin] = useState('');
  const [partyPhone, setPartyPhone] = useState('');
  const [placeOfSupplyCode, setPlaceOfSupplyCode] = useState(business.stateCode || '27');
  const [documentNumber, setDocumentNumber] = useState('');
  const [issueDate, setIssueDate] = useState(() => getLocalTodayIso());
  const [saleMode, setSaleMode] = useState<SaleMode>('CREDIT');
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('BANK_TRANSFER');
  const [paidAmount, setPaidAmount] = useState('0');
  const [notes, setNotes] = useState('');
  const [additionalChargesLabel, setAdditionalChargesLabel] = useState('Freight & Additional Charges');
  const [additionalChargesAmount, setAdditionalChargesAmount] = useState('0');
  const [defaultBillGst, setDefaultBillGst] = useState(18);
  const [saleMarginPct, setSaleMarginPct] = useState('15');

  const [lines, setLines] = useState<DocumentLineInput[]>([createEmptyPurchaseLine(18)]);
  const [autoCreateParty, setAutoCreateParty] = useState(true);
  const [autoAddItemsToInventory, setAutoAddItemsToInventory] = useState(true);

  const [scanningFile, setScanningFile] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const suppliers = useMemo(
    () => [
      ...parties.filter((p) => p.partyType !== 'CUSTOMER'),
      ...parties.filter((p) => p.partyType === 'CUSTOMER'),
    ],
    [parties],
  );

  const calc = useMemo(() => {
    const usable = lines.filter((l) => l.name.trim() && l.quantity > 0);
    return calculateDocumentTotals({
      supplierStateCode: business.stateCode,
      supplierRegistrationType: 'REGULAR',
      placeOfSupplyCode,
      lines: usable.length ? usable : [{ ...createEmptyPurchaseLine(18), name: 'Item' }],
      invoiceDiscountPercent: 0,
      invoiceDiscountAmount: 0,
      additionalChargesLabel,
      additionalChargesAmount: Math.max(0, Number(additionalChargesAmount || 0)),
      additionalChargesGstRate: 0,
      autoRoundOff: true,
      receivedAmount: Number(paidAmount || 0),
    });
  }, [
    business.stateCode,
    placeOfSupplyCode,
    lines,
    additionalChargesLabel,
    additionalChargesAmount,
    paidAmount,
  ]);

  useEffect(() => {
    if (saleMode === 'CASH') {
      const target = String(calc.grandTotal || 0);
      if (paidAmount !== target) {
        setPaidAmount(target);
      }
    }
  }, [saleMode, calc.grandTotal, paidAmount]);

  const gstinLiveCheck = validateGstin(partyGstin);

  async function processFile(file: File) {
    setError('');
    setScanningFile(true);
    setOcrSummary('');
    try {
      const result = await readAndOptimizeBillFile(file);
      setAttachmentName(result.fileName);
      setAttachmentDataUrl(result.dataUrl);

      const res = await apiClient.extractBill(business.id, result.fileName, result.dataUrl);
      const ex = res.extracted;

      setOcrSummary(ex.summaryNote);
      setRawOcrText(ex.rawText || '');

      if (ex.matchedPartyId) {
        setPartyId(ex.matchedPartyId);
      }
      if (ex.partyName) {
        setPartyName(ex.partyName);
      }
      if (ex.partyGstin) {
        setPartyGstin(ex.partyGstin);
      }
      if (ex.partyPhone) {
        setPartyPhone(ex.partyPhone);
      }
      if (ex.placeOfSupplyCode) {
        setPlaceOfSupplyCode(ex.placeOfSupplyCode);
      }
      if (ex.documentNumber) {
        setDocumentNumber(ex.documentNumber);
      }
      if (ex.issueDate) {
        setIssueDate(ex.issueDate);
      }
      setDefaultBillGst(ex.gstRate ?? 18);
      if (ex.additionalChargesLabel) {
        setAdditionalChargesLabel(ex.additionalChargesLabel);
      }
      setAdditionalChargesAmount(
        ex.additionalChargesAmount && ex.additionalChargesAmount > 0
          ? String(ex.additionalChargesAmount)
          : '0',
      );

      if (ex.lines.length > 0) {
        const marginFactor = 1 + Math.max(0, Number(saleMarginPct) || 0) / 100;
        setLines(
          ex.lines.map((l) => {
            const matchedItem = l.matchedItemId
              ? items.find((it) => it.id === l.matchedItemId)
              : undefined;
            return {
              itemId: l.matchedItemId,
              name: l.name,
              description: result.fileName ? `Ref: ${result.fileName}` : '',
              hsnSac: l.hsnSac,
              batchNo: '',
              expiryDate: '',
              mrp: 0,
              quantity: l.quantity,
              unit: l.unit || 'PCS',
              unitPrice: l.unitPrice,
              salePrice: matchedItem ? matchedItem.salePrice : round2(l.unitPrice * marginFactor),
              taxIncluded: l.taxIncluded,
              discountPercent: 0,
              discountAmount: 0,
              gstRate: l.gstRate,
              cessRate: 0,
            };
          }),
        );
      } else if (ex.grandTotal > 0) {
        setLines([
          {
            ...createEmptyPurchaseLine(ex.gstRate ?? 18),
            name: 'Stock Purchase Goods',
            description: result.fileName ? `Ref: ${result.fileName}` : '',
            unitPrice: ex.grandTotal,
            salePrice: ex.grandTotal,
            taxIncluded: true,
          },
        ]);
      }

      if (saleMode === 'CASH' && ex.grandTotal > 0) {
        setPaidAmount(String(ex.grandTotal));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to process supplier bill');
    } finally {
      setScanningFile(false);
    }
  }

  function handleSelectSupplier(id: string) {
    setPartyId(id);
    const p = parties.find((row) => row.id === id);
    if (p) {
      setPartyName(p.name);
      setPartyGstin(p.gstin);
      setPartyPhone(p.phone);
      setPlaceOfSupplyCode(p.stateCode || business.stateCode || '27');
    }
  }

  function handleSwitchMode(mode: SaleMode) {
    setSaleMode(mode);
    if (mode === 'CASH') {
      if (!partyName.trim()) setPartyName('Cash Purchase Supplier');
      setPaymentMode('CASH');
      setPaidAmount(String(calc.grandTotal || 0));
    } else {
      setPaidAmount('0');
    }
  }

  function updateLine(idx: number, patch: Partial<DocumentLineInput>) {
    setLines((prev) => prev.map((row, i) => (i === idx ? { ...row, ...patch } : row)));
  }

  function applySaleMarginToLines(pctValue: number, onlyNewItems: boolean) {
    const factor = 1 + Math.max(0, pctValue) / 100;
    setLines((prev) =>
      prev.map((row) =>
        onlyNewItems && row.itemId
          ? row
          : { ...row, salePrice: round2((Number(row.unitPrice) || 0) * factor) },
      ),
    );
  }

  function selectExistingItem(idx: number, existingId: string) {
    const it = items.find((row) => row.id === existingId);
    if (!it) {
      updateLine(idx, { itemId: null });
      return;
    }
    updateLine(idx, {
      itemId: it.id,
      name: it.name,
      hsnSac: it.hsnSac,
      unit: it.unit,
      unitPrice: it.purchasePrice || it.salePrice,
      salePrice: it.salePrice,
      taxIncluded: it.taxIncluded,
      gstRate: it.gstRate,
      cessRate: it.cessRate,
    });
  }

  function handleOpenInEditor() {
    if (!attachmentDataUrl) {
      setError('Please upload a Purchase Bill image, PDF, or e-Invoice first.');
      return;
    }
    const validLines = lines.filter((l) => l.name.trim() && l.quantity > 0);
    const computedForTab = calculateDocumentTotals({
      supplierStateCode: business.stateCode,
      supplierRegistrationType: business.registrationType,
      placeOfSupplyCode,
      lines: validLines.length ? validLines : [createEmptyPurchaseLine(18)],
      invoiceDiscountPercent: 0,
      invoiceDiscountAmount: 0,
      additionalChargesLabel,
      additionalChargesAmount: Math.max(0, Number(additionalChargesAmount || 0)),
      additionalChargesGstRate: 0,
      autoRoundOff: true,
      receivedAmount: Number(paidAmount || 0),
    });

    onOpenFullEditor({
      documentType: 'PURCHASE_BILL',
      saleMode,
      documentNumber: documentNumber.trim(),
      issueDate,
      partyId: partyId || null,
      partyName: partyName.trim(),
      partyPhone: partyPhone.trim(),
      partyGstin: partyGstin.trim().toUpperCase(),
      placeOfSupplyCode,
      paymentMode,
      additionalChargesLabel,
      additionalChargesAmount: Math.max(0, Number(additionalChargesAmount || 0)),
      additionalChargesGstRate: 0,
      receivedAmount: saleMode === 'CASH' ? calc.grandTotal : Number(paidAmount || 0),
      notes,
      attachmentName,
      attachmentDataUrl,
      lines: validLines.length ? computedForTab.lines : undefined,
    });
  }

  async function handleQuickSave(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!attachmentDataUrl) {
      setError('Please select or drop a supplier bill file (Image, PDF, or e-Invoice JSON).');
      return;
    }
    if (!partyName.trim()) {
      setError('Supplier / Party name is required.');
      return;
    }
    const gstinCheck = validateGstin(partyGstin);
    if (!gstinCheck.valid) {
      setError(gstinCheck.error || 'Invalid Supplier GSTIN');
      return;
    }
    const zeroQtyNamed = lines.find((l) => l.name.trim() && l.quantity <= 0);
    if (zeroQtyNamed) {
      setError(`Item "${zeroQtyNamed.name}" must have Quantity > 0.`);
      return;
    }
    const validLines = lines.filter((l) => l.name.trim() && l.quantity > 0);
    if (validLines.length === 0) {
      setError('Add at least one material/item row with Name and Quantity > 0.');
      return;
    }

    setSaving(true);
    try {
      const paid = saleMode === 'CASH' ? calc.grandTotal : Number(paidAmount || 0);
      const res = await apiClient.createDocument(business.id, {
        documentType: 'PURCHASE_BILL',
        saleMode,
        documentNumber: documentNumber.trim() || undefined,
        issueDate,
        dueDate: getLocalTodayIso(15),
        partyId: partyId || null,
        partyName: partyName.trim(),
        partyPhone: partyPhone.trim(),
        partyGstin: gstinCheck.normalized,
        placeOfSupplyCode: gstinCheck.stateCode || placeOfSupplyCode || business.stateCode || '27',
        paymentMode,
        receivedAmount: Math.max(0, paid),
        additionalChargesLabel,
        additionalChargesAmount: Math.max(0, Number(additionalChargesAmount || 0)),
        additionalChargesGstRate: 0,
        notes,
        attachmentName,
        attachmentDataUrl,
        autoCreateParty,
        autoAddItemsToInventory,
        lines: validLines,
      });
      await onSaved(res.document, {
        autoCreatedParty: res.autoCreatedParty,
        autoAddedItemsCount: res.autoAddedItemsCount,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save uploaded purchase bill');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/65 flex items-start sm:items-center justify-center p-2 sm:p-3 overflow-y-auto">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-6xl overflow-hidden my-2 sm:my-auto">
        <div className="px-6 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Upload className="w-4 h-4 text-blue-700" /> Upload Purchase Bill (OCR + Auto Inventory)
            </h2>
            <p className="text-xs text-slate-500">
              Upload supplier bill photo/PDF — auto-extracts Supplier, Bill #, Items &amp; adds stock to Inventory
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleQuickSave} className="p-5 space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-medium space-y-1">
              <div>{error}</div>
              {error.toLowerCase().includes('already exists') && (
                <div className="text-[11px] text-red-600">
                  Tip: Is Bill No. ka purana Purchase Bill pehle se saved hai. Naya save karne ke liye
                  Purchase Bills list me purana bill delete karein ya neeche Supplier Bill No. badlein.
                </div>
              )}
            </div>
          )}

          {scanningFile && (
            <div className="p-3 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-800 text-xs flex items-center gap-2 font-medium">
              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              Running OCR scan on your bill image/PDF to extract Supplier, Bill No. &amp; Material Items...
            </div>
          )}

          {ocrSummary && !scanningFile && (
            <div className="p-2.5 rounded-xl bg-blue-50 border border-blue-200 text-blue-800 text-xs flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 shrink-0" />
                <span>{ocrSummary}</span>
              </span>
              {rawOcrText && (
                <button
                  type="button"
                  onClick={() => setShowRawOcr((v) => !v)}
                  className="text-[11px] font-bold underline cursor-pointer"
                >
                  {showRawOcr ? 'Hide Scanned Text' : 'Inspect Scanned Text'}
                </button>
              )}
            </div>
          )}

          {showRawOcr && rawOcrText && (
            <pre className="p-3 rounded-xl bg-slate-900 text-slate-100 text-[11px] max-h-32 overflow-auto whitespace-pre-wrap">
              {rawOcrText}
            </pre>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Left: Bill Upload Dropzone / Preview */}
            <div className="lg:col-span-4 space-y-3">
              {!attachmentDataUrl ? (
                <label
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOver(true);
                  }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragOver(false);
                    const f = e.dataTransfer.files?.[0];
                    if (f) void processFile(f);
                  }}
                  className={`flex flex-col items-center justify-center text-center h-80 rounded-xl border-2 border-dashed p-5 cursor-pointer transition ${
                    dragOver
                      ? 'border-blue-600 bg-blue-50'
                      : 'border-slate-300 bg-slate-50 hover:border-blue-400 hover:bg-blue-50/40'
                  }`}
                >
                  <FileImage className="w-10 h-10 text-blue-600 mb-3" />
                  <p className="text-sm font-bold text-slate-800">
                    {scanningFile ? 'Scanning bill...' : 'Drop Supplier Bill Photo / PDF Here'}
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    Auto-reads Party Name, GSTIN, Bill # &amp; Material rows from JPG, PNG, PDF, or e-Invoice JSON
                  </p>
                  <span className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 text-white text-xs font-semibold">
                    <Upload className="w-3.5 h-3.5" /> Choose Bill File
                  </span>
                  <input
                    type="file"
                    accept="image/*,.pdf,.json,.txt"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (f) void processFile(f);
                    }}
                  />
                </label>
              ) : (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-emerald-700 flex items-center gap-1 truncate">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{attachmentName}</span>
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      <label className="text-blue-700 font-semibold hover:underline cursor-pointer">
                        Replace
                        <input
                          type="file"
                          accept="image/*,.pdf,.json,.txt"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            e.target.value = '';
                            if (f) void processFile(f);
                          }}
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setAttachmentName('');
                          setAttachmentDataUrl('');
                          setOcrSummary('');
                          setRawOcrText('');
                        }}
                        className="text-rose-600 font-semibold hover:underline cursor-pointer"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                  <BillPreviewFrame
                    fileName={attachmentName}
                    dataUrl={attachmentDataUrl}
                    heightClass="h-80"
                  />
                </div>
              )}
            </div>

            {/* Right: Supplier, Bill Details & Auto-Inventory Items Table */}
            <div className="lg:col-span-8 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Supplier &amp; Bill Details
                  </span>
                  {partyName.trim() && !partyId && (
                    <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold">
                      + New Supplier (Auto-adds to Parties)
                    </span>
                  )}
                </div>
                <div className="inline-flex items-center bg-slate-100 rounded-full p-0.5 border border-slate-200">
                  <button
                    type="button"
                    onClick={() => handleSwitchMode('CREDIT')}
                    className={`px-3 py-1 rounded-full text-xs font-bold cursor-pointer ${
                      saleMode === 'CREDIT' ? 'bg-blue-700 text-white' : 'text-slate-600'
                    }`}
                  >
                    Credit
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSwitchMode('CASH')}
                    className={`px-3 py-1 rounded-full text-xs font-bold cursor-pointer ${
                      saleMode === 'CASH' ? 'bg-emerald-600 text-white' : 'text-slate-600'
                    }`}
                  >
                    Cash
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Saved Supplier
                  </label>
                  <select
                    value={partyId}
                    onChange={(e) => handleSelectSupplier(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                  >
                    <option value="">-- Auto-match / New --</option>
                    {suppliers.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} {p.gstin ? `(${p.gstin})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Supplier Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={partyName}
                    onChange={(e) => {
                      setPartyId('');
                      setPartyName(e.target.value);
                    }}
                    placeholder="Supplier / Company Name"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Supplier GSTIN
                  </label>
                  <input
                    type="text"
                    maxLength={15}
                    value={partyGstin}
                    onChange={(e) => {
                      const val = e.target.value.toUpperCase();
                      setPartyGstin(val);
                      const check = validateGstin(val);
                      if (check.stateCode) setPlaceOfSupplyCode(check.stateCode);
                    }}
                    placeholder="27AAAAA0000A1Z5"
                    className={`w-full px-2.5 py-1.5 rounded-lg border text-xs font-mono uppercase ${
                      partyGstin && !gstinLiveCheck.valid
                        ? 'border-red-400 bg-red-50/40'
                        : 'border-slate-300'
                    }`}
                  />
                  {partyGstin && !gstinLiveCheck.valid && (
                    <p className="text-[10px] text-red-600 mt-0.5">{gstinLiveCheck.error}</p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Supplier Bill No.
                  </label>
                  <input
                    type="text"
                    value={documentNumber}
                    onChange={(e) => setDocumentNumber(e.target.value)}
                    placeholder="Auto or Inv #"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Bill Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={issueDate}
                    onChange={(e) => setIssueDate(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Payment Mode
                  </label>
                  <select
                    value={paymentMode}
                    onChange={(e) => setPaymentMode(e.target.value as PaymentMode)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                  >
                    <option value="BANK_TRANSFER">Bank / NEFT</option>
                    <option value="UPI">UPI</option>
                    <option value="CASH">Cash</option>
                    <option value="CHEQUE">Cheque</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Paid Now (₹)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={paidAmount}
                    onChange={(e) => setPaidAmount(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs text-right font-semibold"
                  />
                </div>
              </div>

              {/* Material Items Table */}
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="bg-slate-50 px-3 py-2 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                    <PackagePlus className="w-3.5 h-3.5 text-emerald-700" />
                    Purchased Materials ({lines.length}) — Edit Buy Rate &amp; Sale Price before saving
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex items-center gap-1 bg-white border border-slate-300 rounded-lg px-2 py-0.5 text-[11px]">
                      <span className="text-slate-600 font-semibold">Sale Margin %:</span>
                      <input
                        type="number"
                        step="1"
                        min="0"
                        value={saleMarginPct}
                        onChange={(e) => setSaleMarginPct(e.target.value)}
                        className="w-12 text-right font-bold text-slate-900 focus:outline-none tabular-nums"
                      />
                      <button
                        type="button"
                        onClick={() => applySaleMarginToLines(Number(saleMarginPct) || 0, false)}
                        className="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer"
                        title="Apply this margin % on Buy Rate to set Sale Price for all rows"
                      >
                        Apply All
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => setLines((prev) => [...prev, createEmptyPurchaseLine(defaultBillGst)])}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-700 text-white text-[11px] font-semibold cursor-pointer"
                    >
                      <Plus className="w-3 h-3" /> Add Material Row
                    </button>
                  </div>
                </div>

                <div className="max-h-56 overflow-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 text-[10px] uppercase text-slate-500 border-b border-slate-200">
                      <tr>
                        <th className="px-2 py-1.5 text-left min-w-[180px]">Material / Item Name</th>
                        <th className="px-2 py-1.5 text-left min-w-[80px]">HSN</th>
                        <th className="px-2 py-1.5 text-right min-w-[80px]">Qty</th>
                        <th className="px-2 py-1.5 text-left min-w-[72px]">Unit</th>
                        <th className="px-2 py-1.5 text-right min-w-[92px]">Buy Rate ₹</th>
                        <th className="px-2 py-1.5 text-right min-w-[96px] text-emerald-700">Sale Price ₹</th>
                        <th className="px-2 py-1.5 text-center min-w-[68px]">GST %</th>
                        <th className="px-2 py-1.5 text-center min-w-[44px]">Incl</th>
                        <th className="px-2 py-1.5 text-center min-w-[36px]"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {lines.map((line, idx) => (
                        <tr key={idx}>
                          <td className="p-1.5 space-y-1">
                            <input
                              type="text"
                              value={line.name}
                              onChange={(e) =>
                                updateLine(idx, { name: e.target.value, itemId: null })
                              }
                              placeholder="Material / Product Name"
                              className="w-full px-2 py-1 rounded border border-slate-300 text-xs font-medium"
                            />
                            <div className="flex items-center justify-between gap-1">
                              <select
                                value={line.itemId || ''}
                                onChange={(e) => selectExistingItem(idx, e.target.value)}
                                className="flex-1 px-1.5 py-0.5 rounded border border-slate-200 text-[10px] bg-slate-50 text-slate-600"
                              >
                                <option value="">+ Auto-create new item in Inventory</option>
                                {items.map((it) => (
                                  <option key={it.id} value={it.id}>
                                    Link: {it.name} (Stock: {it.stockQty})
                                  </option>
                                ))}
                              </select>
                              <span
                                className={`text-[9.5px] font-bold px-1.5 py-0.5 rounded ${
                                  line.itemId
                                    ? 'bg-blue-50 text-blue-700'
                                    : 'bg-emerald-50 text-emerald-700'
                                }`}
                              >
                                {line.itemId ? 'Linked' : 'New Stock'}
                              </span>
                            </div>
                          </td>
                          <td className="p-1.5 align-top">
                            <input
                              type="text"
                              value={line.hsnSac}
                              onChange={(e) => updateLine(idx, { hsnSac: e.target.value })}
                              placeholder="HSN"
                              className="w-full px-1.5 py-1 rounded border border-slate-300 text-xs font-mono"
                            />
                          </td>
                          <td className="p-1.5 align-top">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={line.quantity === 0 ? '' : line.quantity}
                              onChange={(e) => {
                                const raw = e.target.value;
                                updateLine(idx, {
                                  quantity: raw === '' ? 0 : Math.max(0, Number(raw) || 0),
                                });
                              }}
                              onBlur={() => {
                                if (!line.quantity || line.quantity <= 0) {
                                  updateLine(idx, { quantity: 1 });
                                }
                              }}
                              className="w-full px-1.5 py-1 rounded border border-slate-300 text-xs text-right tabular-nums"
                            />
                          </td>
                          <td className="p-1.5 align-top">
                            <select
                              value={line.unit}
                              onChange={(e) => updateLine(idx, { unit: e.target.value })}
                              className="w-full px-1 py-1 rounded border border-slate-300 text-xs bg-white"
                            >
                              {UNIT_OPTIONS.map((u) => (
                                <option key={u} value={u}>
                                  {u}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="p-1.5 align-top">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={line.unitPrice}
                              onChange={(e) =>
                                updateLine(idx, { unitPrice: Math.max(0, Number(e.target.value) || 0) })
                              }
                              className="w-full px-1.5 py-1 rounded border border-slate-300 text-xs text-right tabular-nums"
                            />
                          </td>
                          <td className="p-1.5 align-top">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={line.salePrice ?? round2((Number(line.unitPrice) || 0) * 1.15)}
                              onChange={(e) =>
                                updateLine(idx, {
                                  salePrice: Math.max(0, Number(e.target.value) || 0),
                                })
                              }
                              title="Sale Price saved to Inventory for billing customers"
                              className="w-full px-1.5 py-1 rounded border border-emerald-400 bg-emerald-50/40 text-xs font-semibold text-emerald-900 text-right tabular-nums"
                            />
                          </td>
                          <td className="p-1.5 align-top">
                            <select
                              value={line.gstRate}
                              onChange={(e) => updateLine(idx, { gstRate: Number(e.target.value) })}
                              className="w-full px-1 py-1 rounded border border-slate-300 text-xs bg-white"
                            >
                              {GST_RATES.map((r) => (
                                <option key={r} value={r}>
                                  {r}%
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="p-1.5 align-top text-center pt-2">
                            <input
                              type="checkbox"
                              checked={line.taxIncluded}
                              onChange={(e) => updateLine(idx, { taxIncluded: e.target.checked })}
                              title="Rate already includes GST"
                            />
                          </td>
                          <td className="p-1.5 align-top text-center pt-1.5">
                            {lines.length > 1 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setLines((prev) => prev.filter((_, i) => i !== idx))
                                }
                                className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 rounded-xl p-3 border border-slate-200">
                <div className="space-y-1 text-xs">
                  <label className="flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoAddItemsToInventory}
                      onChange={(e) => setAutoAddItemsToInventory(e.target.checked)}
                    />
                    Auto-add new materials &amp; increase Stock Qty in Inventory
                  </label>
                  <label className="flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoCreateParty}
                      onChange={(e) => setAutoCreateParty(e.target.checked)}
                    />
                    Auto-save new Supplier in Parties if not listed
                  </label>
                </div>
                <div className="flex items-center gap-4">
                  <div className="w-32">
                    <label className="block text-[10px] font-semibold text-slate-600 mb-0.5 truncate">
                      {additionalChargesLabel || 'Freight / Charges'} (₹)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={additionalChargesAmount}
                      onChange={(e) => setAdditionalChargesAmount(e.target.value)}
                      className="w-full px-2 py-1 rounded-lg border border-slate-300 text-xs text-right tabular-nums bg-white"
                    />
                  </div>
                  <div className="text-right">
                    <div className="text-[11px] text-slate-500">
                      Items: {formatInr(calc.subTotalTaxable)} • Input GST: {formatInr(calc.totalTaxAmount)}
                      {calc.additionalChargesTotal > 0
                        ? ` • Freight: ${formatInr(calc.additionalChargesTotal)}`
                        : ''}
                    </div>
                    <div className="text-lg font-extrabold text-blue-800 tabular-nums">
                      Bill Total: {formatInr(calc.grandTotal)}
                    </div>
                  </div>
                </div>
              </div>

              <div>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional remarks / vehicle / transporter details..."
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs"
                />
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={handleOpenInEditor}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-blue-300 bg-blue-50 hover:bg-blue-100 text-blue-800 text-xs font-bold cursor-pointer"
            >
              Open in Full Itemized Editor →
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving || scanningFile}
                className="px-5 py-2 rounded-xl bg-[#ed1c24] hover:bg-red-700 text-white text-xs font-bold shadow-xs cursor-pointer disabled:opacity-60"
              >
                {saving ? 'Saving & Updating Stock...' : 'Save Bill & Update Inventory'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
