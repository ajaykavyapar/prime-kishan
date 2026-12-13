import React, { useEffect, useMemo, useState } from 'react';
import { calculateDocumentTotals, formatInr, round2 } from '@shared/gst.js';
import { GST_RATES, INDIAN_STATES, UNIT_OPTIONS, validateGstin } from '@shared/indian-states.js';
import type {
  BillingDocument,
  Business,
  DocumentLineInput,
  DocumentType,
  Item,
  Party,
  PaymentMode,
  SaleMode,
} from '@shared/types.js';
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Paperclip,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Trash2,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';
import { apiClient } from '../lib/api.js';
import { DOCUMENT_TYPE_META, getLocalTodayIso } from '../lib/formatters.js';
import { ItemFormModal } from './ItemsView.js';
import { PartyFormModal, PartyWithStats } from './PartiesView.js';
import { BillPreviewFrame, readAndOptimizeBillFile } from './UploadPurchaseBillModal.js';

interface DocumentEditorProps {
  business: Business;
  parties: PartyWithStats[];
  items: Item[];
  existingInvoices: BillingDocument[];
  initialType: DocumentType;
  editingDocument: BillingDocument | null;
  duplicateFromDocument?: BillingDocument | null;
  prefillDocument?: Partial<BillingDocument> | null;
  onCancel: () => void;
  onSaved: (doc: BillingDocument, mode: 'close' | 'print' | 'new') => void;
  onQuickCreateParty: (payload: Partial<Party>) => Promise<Party>;
  onQuickCreateItem: (payload: Partial<Item>) => Promise<Item>;
}

function emptyLine(defaultGstRate = 18): DocumentLineInput {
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
    taxIncluded: false,
    discountPercent: 0,
    discountAmount: 0,
    gstRate: defaultGstRate,
    cessRate: 0,
  };
}

const NO_PAYMENT_TYPES = new Set<DocumentType>(['ESTIMATE', 'SALE_ORDER', 'DELIVERY_CHALLAN']);

export const DocumentEditor: React.FC<DocumentEditorProps> = ({
  business,
  parties,
  items,
  existingInvoices,
  initialType,
  editingDocument,
  duplicateFromDocument,
  prefillDocument,
  onCancel,
  onSaved,
  onQuickCreateParty,
  onQuickCreateItem,
}) => {
  const sourceDoc = editingDocument || duplicateFromDocument || prefillDocument || null;
  const isEditing = Boolean(editingDocument);

  const [documentType, setDocumentType] = useState<DocumentType>(
    editingDocument?.documentType ||
      duplicateFromDocument?.documentType ||
      prefillDocument?.documentType ||
      initialType,
  );
  const [saleMode, setSaleMode] = useState<SaleMode>(sourceDoc?.saleMode || 'CREDIT');
  const [documentNumber, setDocumentNumber] = useState<string>(
    editingDocument?.documentNumber || prefillDocument?.documentNumber || '',
  );
  const [issueDate, setIssueDate] = useState<string>(
    editingDocument?.issueDate || prefillDocument?.issueDate || getLocalTodayIso(),
  );
  const [dueDate, setDueDate] = useState<string>(
    editingDocument?.dueDate || getLocalTodayIso(15),
  );
  const [validUntil, setValidUntil] = useState<string>(
    editingDocument?.validUntil || getLocalTodayIso(15),
  );
  const [newBillNonce, setNewBillNonce] = useState(0);

  const [partyId, setPartyId] = useState<string>(sourceDoc?.partyId || '');
  const [partyName, setPartyName] = useState<string>(sourceDoc?.partyName || '');
  const [partyPhone, setPartyPhone] = useState<string>(sourceDoc?.partyPhone || '');
  const [partyEmail, setPartyEmail] = useState<string>(sourceDoc?.partyEmail || '');
  const [partyGstin, setPartyGstin] = useState<string>(sourceDoc?.partyGstin || '');
  const [partyBillingAddress, setPartyBillingAddress] = useState<string>(
    sourceDoc?.partyBillingAddress || '',
  );
  const [partyShippingAddress, setPartyShippingAddress] = useState<string>(
    sourceDoc?.partyShippingAddress || '',
  );
  const [placeOfSupplyCode, setPlaceOfSupplyCode] = useState<string>(
    sourceDoc?.placeOfSupplyCode || business.stateCode || '27',
  );

  const [reverseCharge, setReverseCharge] = useState<boolean>(sourceDoc?.reverseCharge || false);
  const [poNumber, setPoNumber] = useState<string>(sourceDoc?.poNumber || '');
  const [ewayBillNumber, setEwayBillNumber] = useState<string>(sourceDoc?.ewayBillNumber || '');
  const [vehicleNumber, setVehicleNumber] = useState<string>(sourceDoc?.vehicleNumber || '');

  const [referenceDocumentId, setReferenceDocumentId] = useState<string>(
    sourceDoc?.referenceDocumentId || '',
  );
  const [referenceDocumentNumber, setReferenceDocumentNumber] = useState<string>(
    sourceDoc?.referenceDocumentNumber || '',
  );
  const [referenceDocumentDate, setReferenceDocumentDate] = useState<string>(
    sourceDoc?.referenceDocumentDate || '',
  );
  const [reason, setReason] = useState<string>(sourceDoc?.reason || '');

  const [lines, setLines] = useState<DocumentLineInput[]>(() => {
    if (sourceDoc?.lines?.length) {
      return sourceDoc.lines.map((l) => {
        const matchedItem = l.itemId ? items.find((it) => it.id === l.itemId) : undefined;
        return {
          itemId: l.itemId ?? null,
          name: l.name,
          description: l.description || '',
          hsnSac: l.hsnSac || '',
          batchNo: l.batchNo || '',
          expiryDate: l.expiryDate || '',
          mrp: l.mrp || 0,
          quantity: l.quantity,
          unit: l.unit,
          unitPrice: l.unitPrice,
          salePrice:
            (l as DocumentLineInput).salePrice ??
            matchedItem?.salePrice ??
            round2((Number(l.unitPrice) || 0) * 1.15),
          taxIncluded: l.taxIncluded,
          discountPercent: l.discountPercent,
          discountAmount: l.discountAmount,
          gstRate: l.gstRate,
          cessRate: l.cessRate,
        };
      });
    }
    return [emptyLine(business.registrationType === 'REGULAR' ? 18 : 0)];
  });
  const [purchaseSaleMarginPct, setPurchaseSaleMarginPct] = useState('15');

  const [invoiceDiscountPercent, setInvoiceDiscountPercent] = useState<number>(
    sourceDoc?.invoiceDiscountPercent || 0,
  );
  const [invoiceDiscountAmount, setInvoiceDiscountAmount] = useState<number>(
    sourceDoc?.invoiceDiscountAmount || 0,
  );
  const [additionalChargesLabel, setAdditionalChargesLabel] = useState<string>(
    sourceDoc?.additionalChargesLabel || 'Shipping & Packaging',
  );
  const [additionalChargesAmount, setAdditionalChargesAmount] = useState<number>(
    sourceDoc?.additionalChargesAmount || 0,
  );
  const [additionalChargesGstRate, setAdditionalChargesGstRate] = useState<number>(
    sourceDoc?.additionalChargesGstRate || 0,
  );
  const [autoRoundOff, setAutoRoundOff] = useState<boolean>(sourceDoc?.autoRoundOff ?? true);
  const [paymentMode, setPaymentMode] = useState<PaymentMode>(sourceDoc?.paymentMode || 'UPI');
  const [receivedAmount, setReceivedAmount] = useState<number>(
    editingDocument?.receivedAmount ?? prefillDocument?.receivedAmount ?? 0,
  );
  const [notes, setNotes] = useState<string>(sourceDoc?.notes || '');
  const [termsAndConditions, setTermsAndConditions] = useState<string>(
    sourceDoc?.termsAndConditions || business.termsAndConditions,
  );
  const [attachmentName, setAttachmentName] = useState<string>(sourceDoc?.attachmentName || '');
  const [attachmentDataUrl, setAttachmentDataUrl] = useState<string>(
    sourceDoc?.attachmentDataUrl || '',
  );
  const [showBillSplit, setShowBillSplit] = useState<boolean>(
    Boolean(sourceDoc?.attachmentDataUrl),
  );
  const [autoSyncPurchaseInventory, setAutoSyncPurchaseInventory] = useState<boolean>(true);
  const [uploadingAttachment, setUploadingAttachment] = useState(false);

  const [barcodeInput, setBarcodeInput] = useState('');
  const [showTransportFields, setShowTransportFields] = useState<boolean>(
    Boolean(sourceDoc?.poNumber || sourceDoc?.ewayBillNumber || sourceDoc?.vehicleNumber),
  );
  const [showPartyModal, setShowPartyModal] = useState(false);
  const [showItemModalRow, setShowItemModalRow] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (isEditing || (prefillDocument?.documentNumber && newBillNonce === 0)) return;
    let active = true;
    apiClient
      .getNextDocumentNumber(business.id, documentType)
      .then((res) => {
        if (active) setDocumentNumber(res.formatted);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [business.id, documentType, isEditing, prefillDocument?.documentNumber, newBillNonce]);

  const gstinCheck = validateGstin(partyGstin);
  const hidePaymentSection = NO_PAYMENT_TYPES.has(documentType);
  const selectedPartyObj = parties.find((p) => p.id === partyId) || null;

  const calc = useMemo(() => {
    return calculateDocumentTotals({
      supplierStateCode: business.stateCode,
      supplierRegistrationType:
        documentType === 'PURCHASE_BILL' ? 'REGULAR' : business.registrationType,
      placeOfSupplyCode,
      lines: lines.map((l) => ({ ...l, name: l.name || 'Item' })),
      invoiceDiscountPercent,
      invoiceDiscountAmount,
      additionalChargesLabel,
      additionalChargesAmount,
      additionalChargesGstRate,
      autoRoundOff,
      receivedAmount: hidePaymentSection ? 0 : receivedAmount,
    });
  }, [
    business.stateCode,
    business.registrationType,
    documentType,
    placeOfSupplyCode,
    lines,
    invoiceDiscountPercent,
    invoiceDiscountAmount,
    additionalChargesLabel,
    additionalChargesAmount,
    additionalChargesGstRate,
    autoRoundOff,
    receivedAmount,
    hidePaymentSection,
  ]);

  useEffect(() => {
    if (saleMode === 'CASH' && !hidePaymentSection && receivedAmount !== calc.grandTotal) {
      setReceivedAmount(calc.grandTotal);
    }
  }, [saleMode, hidePaymentSection, calc.grandTotal, receivedAmount]);

  function handleToggleSaleMode(nextMode: SaleMode) {
    setSaleMode(nextMode);
    if (nextMode === 'CASH') {
      setReceivedAmount(calc.grandTotal);
      if (!partyName.trim()) {
        setPartyName('Cash Sale');
      }
      setPaymentMode('CASH');
    } else {
      setReceivedAmount(0);
    }
  }

  function selectParty(selectedId: string) {
    setPartyId(selectedId);
    const p = parties.find((x) => x.id === selectedId);
    if (!p) return;
    setPartyName(p.name);
    setPartyPhone(p.phone);
    setPartyEmail(p.email);
    setPartyGstin(p.gstin);
    setPartyBillingAddress(p.billingAddress);
    setPartyShippingAddress(p.shippingAddress || p.billingAddress);
    setPlaceOfSupplyCode(p.stateCode || business.stateCode);
  }

  function handleBuyerGstinChange(val: string) {
    const upper = val.toUpperCase();
    setPartyGstin(upper);
    const check = validateGstin(upper);
    if (check.stateCode) {
      setPlaceOfSupplyCode(check.stateCode);
    }
  }

  function handleBarcodeScan(e: React.FormEvent) {
    e.preventDefault();
    const q = barcodeInput.trim().toLowerCase();
    if (!q) return;
    const match = items.find(
      (it) => it.sku.toLowerCase() === q || it.name.toLowerCase().includes(q),
    );
    if (!match) {
      setError(`No item found matching "${barcodeInput}"`);
      return;
    }
    setError('');
    const price = documentType === 'PURCHASE_BILL' ? match.purchasePrice : match.salePrice;
    const existingIdx = lines.findIndex((l) => l.itemId === match.id);
    if (existingIdx >= 0) {
      setLines((prev) =>
        prev.map((row, idx) =>
          idx === existingIdx ? { ...row, quantity: row.quantity + 1 } : row,
        ),
      );
    } else {
      const emptyIdx = lines.findIndex((l) => !l.name.trim());
      const newLine: DocumentLineInput = {
        itemId: match.id,
        name: match.name,
        description: match.description || '',
        hsnSac: match.hsnSac,
        batchNo: match.batchNo || '',
        expiryDate: match.expiryDate || '',
        mrp: match.mrp || 0,
        quantity: 1,
        unit: match.unit,
        unitPrice: price,
        salePrice: match.salePrice,
        taxIncluded: match.taxIncluded,
        discountPercent: 0,
        discountAmount: 0,
        gstRate: match.gstRate,
        cessRate: match.cessRate,
      };
      if (emptyIdx >= 0) {
        setLines((prev) => prev.map((row, idx) => (idx === emptyIdx ? newLine : row)));
      } else {
        setLines((prev) => [...prev, newLine]);
      }
    }
    setBarcodeInput('');
  }

  function selectReferenceInvoice(invId: string) {
    setReferenceDocumentId(invId);
    const inv = existingInvoices.find((d) => d.id === invId);
    if (!inv) return;
    setReferenceDocumentNumber(inv.documentNumber);
    setReferenceDocumentDate(inv.issueDate);
    if (inv.partyId) setPartyId(inv.partyId);
    setPartyName(inv.partyName);
    setPartyPhone(inv.partyPhone);
    setPartyEmail(inv.partyEmail);
    setPartyGstin(inv.partyGstin);
    setPartyBillingAddress(inv.partyBillingAddress);
    setPartyShippingAddress(inv.partyShippingAddress);
    setPlaceOfSupplyCode(inv.placeOfSupplyCode);
    if (inv.lines?.length) {
      setLines(
        inv.lines.map((l) => ({
          itemId: l.itemId ?? null,
          name: l.name,
          description: l.description || '',
          hsnSac: l.hsnSac || '',
          batchNo: l.batchNo || '',
          expiryDate: l.expiryDate || '',
          mrp: l.mrp || 0,
          quantity: l.quantity,
          unit: l.unit,
          unitPrice: l.unitPrice,
          taxIncluded: l.taxIncluded,
          discountPercent: l.discountPercent,
          discountAmount: l.discountAmount,
          gstRate: l.gstRate,
          cessRate: l.cessRate,
        })),
      );
    }
  }

  function updateLine(index: number, patch: Partial<DocumentLineInput>) {
    setLines((prev) => prev.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  }

  function applyMasterItemToLine(index: number, itemId: string) {
    const item = items.find((it) => it.id === itemId);
    if (!item) return;
    updateLine(index, {
      itemId: item.id,
      name: item.name,
      description: item.description || '',
      hsnSac: item.hsnSac,
      batchNo: item.batchNo || '',
      expiryDate: item.expiryDate || '',
      mrp: item.mrp || 0,
      unit: item.unit,
      unitPrice: documentType === 'PURCHASE_BILL' ? item.purchasePrice : item.salePrice,
      salePrice: item.salePrice,
      taxIncluded: item.taxIncluded,
      gstRate: item.gstRate,
      cessRate: item.cessRate,
    });
  }

  function resetForNewBill() {
    setDocumentNumber('');
    setIssueDate(getLocalTodayIso());
    setDueDate(getLocalTodayIso(15));
    setValidUntil(getLocalTodayIso(15));
    setPartyId('');
    setPartyName(saleMode === 'CASH' ? 'Cash Sale' : '');
    setPartyPhone('');
    setPartyEmail('');
    setPartyGstin('');
    setPartyBillingAddress('');
    setPartyShippingAddress('');
    setPlaceOfSupplyCode(business.stateCode || '27');
    setReverseCharge(false);
    setPoNumber('');
    setEwayBillNumber('');
    setVehicleNumber('');
    setReferenceDocumentId('');
    setReferenceDocumentNumber('');
    setReferenceDocumentDate('');
    setReason('');
    setLines([
      emptyLine(business.registrationType === 'REGULAR' || documentType === 'PURCHASE_BILL' ? 18 : 0),
    ]);
    setReceivedAmount(0);
    setInvoiceDiscountPercent(0);
    setInvoiceDiscountAmount(0);
    setAdditionalChargesLabel('Shipping & Packaging');
    setAdditionalChargesAmount(0);
    setAdditionalChargesGstRate(0);
    setNotes('');
    setAttachmentName('');
    setAttachmentDataUrl('');
    setShowBillSplit(false);
    setNewBillNonce((n) => n + 1);
  }

  async function handleAttachBillFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    setError('');
    setUploadingAttachment(true);
    try {
      const result = await readAndOptimizeBillFile(f);
      setAttachmentName(result.fileName);
      setAttachmentDataUrl(result.dataUrl);
      setShowBillSplit(true);

      const ocrRes = await apiClient.extractBill(business.id, result.fileName, result.dataUrl);
      const ex = ocrRes.extracted;
      if (ex.matchedPartyId && !partyId) setPartyId(ex.matchedPartyId);
      if (ex.partyName && !partyName.trim()) setPartyName(ex.partyName);
      if (ex.partyGstin && !partyGstin.trim()) setPartyGstin(ex.partyGstin);
      if (ex.partyPhone && !partyPhone.trim()) setPartyPhone(ex.partyPhone);
      if (ex.placeOfSupplyCode && !partyId) setPlaceOfSupplyCode(ex.placeOfSupplyCode);
      if (ex.documentNumber && !isEditing) setDocumentNumber(ex.documentNumber);
      if (ex.issueDate && !isEditing) setIssueDate(ex.issueDate);

      if (ex.additionalChargesLabel) setAdditionalChargesLabel(ex.additionalChargesLabel);
      if (ex.additionalChargesAmount && ex.additionalChargesAmount > 0) {
        setAdditionalChargesAmount(ex.additionalChargesAmount);
      }

      const hasOnlyBlankLine = lines.length === 1 && !lines[0].name.trim();
      if (hasOnlyBlankLine && ex.lines.length > 0) {
        const marginFactor = 1 + Math.max(0, Number(purchaseSaleMarginPct) || 0) / 100;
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
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to attach supplier bill');
    } finally {
      setUploadingAttachment(false);
    }
  }

  async function handleSave(options: { isDraft?: boolean; mode: 'close' | 'print' | 'new' }) {
    setError('');
    if (!partyName.trim()) {
      setError('Please select or enter a Customer / Party name.');
      return;
    }
    if (!gstinCheck.valid) {
      setError(gstinCheck.error || 'Customer GSTIN is invalid.');
      return;
    }
    const zeroQtyNamed = lines.find((l) => l.name.trim() && l.quantity <= 0);
    if (zeroQtyNamed) {
      setError(`Item "${zeroQtyNamed.name}" must have Quantity greater than 0.`);
      return;
    }
    const validLines = lines.filter((l) => l.name.trim() && l.quantity > 0);
    if (validLines.length === 0) {
      setError('Add at least one item line with a name and positive quantity.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        documentType,
        saleMode,
        documentNumber: documentNumber.trim() || undefined,
        issueDate,
        dueDate: hidePaymentSection ? '' : dueDate,
        validUntil: hidePaymentSection ? validUntil : '',
        partyId: partyId || null,
        partyName: partyName.trim(),
        partyPhone,
        partyEmail,
        partyGstin: gstinCheck.normalized,
        partyBillingAddress,
        partyShippingAddress: partyShippingAddress || partyBillingAddress,
        placeOfSupplyCode,
        reverseCharge,
        poNumber,
        ewayBillNumber,
        vehicleNumber,
        referenceDocumentId: referenceDocumentId || null,
        referenceDocumentNumber,
        referenceDocumentDate,
        reason,
        isDraft: Boolean(options.isDraft),
        paymentMode,
        invoiceDiscountPercent,
        invoiceDiscountAmount,
        additionalChargesLabel,
        additionalChargesAmount,
        additionalChargesGstRate,
        autoRoundOff,
        receivedAmount: hidePaymentSection ? 0 : receivedAmount,
        notes,
        termsAndConditions,
        attachmentName,
        attachmentDataUrl,
        autoCreateParty: documentType === 'PURCHASE_BILL',
        autoAddItemsToInventory: documentType === 'PURCHASE_BILL' && autoSyncPurchaseInventory,
        lines: validLines,
      };

      const res = isEditing
        ? await apiClient.updateDocument(business.id, editingDocument!.id, payload)
        : await apiClient.createDocument(business.id, payload);

      if (options.mode === 'new') {
        resetForNewBill();
      }
      onSaved(res.document, options.mode);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save document');
    } finally {
      setSaving(false);
    }
  }

  const taxDocs = existingInvoices.filter((d) => d.documentType === 'TAX_INVOICE');

  return (
    <div className="space-y-4 pb-8">
      {/* Header with Credit/Cash Switch */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="p-2 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <div className="flex items-center gap-3">
              <h2 className="text-base font-bold text-slate-900">
                {isEditing
                  ? `Edit ${DOCUMENT_TYPE_META[documentType].label} (${editingDocument?.documentNumber})`
                  : DOCUMENT_TYPE_META[documentType].label}
              </h2>
              {!hidePaymentSection && (
                <div className="inline-flex items-center bg-slate-100 rounded-full p-0.5 border border-slate-200">
                  <button
                    type="button"
                    onClick={() => handleToggleSaleMode('CREDIT')}
                    className={`px-3 py-1 rounded-full text-xs font-bold transition cursor-pointer ${
                      saleMode === 'CREDIT'
                        ? 'bg-blue-700 text-white shadow-xs'
                        : 'text-slate-600'
                    }`}
                  >
                    Credit
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleSaleMode('CASH')}
                    className={`px-3 py-1 rounded-full text-xs font-bold transition cursor-pointer ${
                      saleMode === 'CASH'
                        ? 'bg-emerald-600 text-white shadow-xs'
                        : 'text-slate-600'
                    }`}
                  >
                    Cash
                  </button>
                </div>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Supplier State: {business.stateCode} - {business.stateName} ({business.registrationType})
            </p>
          </div>
        </div>

        {!isEditing && (
          <div className="flex flex-wrap items-center gap-1 bg-slate-100 p-1 rounded-lg">
            {(
              [
                'TAX_INVOICE',
                'ESTIMATE',
                'SALE_ORDER',
                'DELIVERY_CHALLAN',
                'CREDIT_NOTE',
                'PURCHASE_BILL',
                'DEBIT_NOTE',
              ] as DocumentType[]
            ).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setDocumentType(t)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition cursor-pointer ${
                  documentType === t
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {DOCUMENT_TYPE_META[t].shortLabel}
              </button>
            ))}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          {!isEditing && (
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSave({ mode: 'new' })}
              className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Save &amp; New
            </button>
          )}
          <button
            type="button"
            disabled={saving}
            onClick={() => handleSave({ mode: 'close' })}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" /> {saving ? 'Saving...' : 'Save'}
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => handleSave({ mode: 'print' })}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#ed1c24] hover:bg-red-700 text-white text-xs font-semibold shadow-xs cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" /> Save &amp; Print
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm">
          {error}
        </div>
      )}

      {/* Party & Document Details */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 p-4 shadow-xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              {documentType === 'PURCHASE_BILL' || documentType === 'DEBIT_NOTE'
                ? 'Supplier / Vendor Details'
                : 'Bill To / Customer Details'}
            </h3>
            <div className="flex items-center gap-2">
              {selectedPartyObj &&
                ((documentType === 'PURCHASE_BILL' || documentType === 'DEBIT_NOTE'
                  ? selectedPartyObj.currentPayable
                  : selectedPartyObj.currentReceivable) || 0) > 0 && (
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                    Prev Bal:{' '}
                    {formatInr(
                      (documentType === 'PURCHASE_BILL' || documentType === 'DEBIT_NOTE'
                        ? selectedPartyObj.currentPayable
                        : selectedPartyObj.currentReceivable) || 0,
                    )}
                  </span>
                )}
              <span
                className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${
                  calc.supplyType === 'INTRA_STATE'
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-blue-50 text-blue-700 border-blue-200'
                }`}
              >
                {calc.isGstApplicable
                  ? calc.supplyType === 'INTRA_STATE'
                    ? 'Intra-State: CGST + SGST'
                    : 'Inter-State: IGST'
                  : `${business.registrationType}: 0% GST`}
              </span>
              <button
                type="button"
                onClick={() => setShowPartyModal(true)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-800 cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5" /> Quick Add Party
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Select Saved Party
              </label>
              <select
                value={partyId}
                onChange={(e) => selectParty(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
              >
                <option value="">-- Walk-in / Cash / Custom --</option>
                {parties.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} {p.gstin ? `(${p.gstin})` : ''}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Party Name *
              </label>
              <input
                type="text"
                required
                value={partyName}
                onChange={(e) => setPartyName(e.target.value)}
                placeholder="Enter customer or supplier name"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Party GSTIN (Auto-sets State)
              </label>
              <input
                type="text"
                maxLength={15}
                value={partyGstin}
                onChange={(e) => handleBuyerGstinChange(e.target.value)}
                placeholder="Optional 15-digit GSTIN"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono uppercase"
              />
              {partyGstin && !gstinCheck.valid && (
                <p className="text-[11px] text-rose-600 mt-0.5">{gstinCheck.error}</p>
              )}
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Place of Supply (State) *
              </label>
              <select
                value={placeOfSupplyCode}
                onChange={(e) => setPlaceOfSupplyCode(e.target.value)}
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
                value={partyPhone}
                onChange={(e) => setPartyPhone(e.target.value)}
                placeholder="+91..."
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Billing Address
              </label>
              <input
                type="text"
                value={partyBillingAddress}
                onChange={(e) => setPartyBillingAddress(e.target.value)}
                placeholder="City, State, Pincode"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Document Details
          </h3>
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {DOCUMENT_TYPE_META[documentType].shortLabel} Number
              </label>
              <input
                type="text"
                value={documentNumber}
                onChange={(e) => setDocumentNumber(e.target.value)}
                placeholder="Auto-generated"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono font-semibold"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Date</label>
              <input
                type="date"
                value={issueDate}
                onChange={(e) => setIssueDate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            {hidePaymentSection ? (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Valid / Delivery Date
                </label>
                <input
                  type="date"
                  value={validUntil}
                  onChange={(e) => setValidUntil(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
            ) : (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Due Date</label>
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
            )}
          </div>

          {(documentType === 'CREDIT_NOTE' || documentType === 'DEBIT_NOTE') && (
            <div className="pt-2 border-t border-slate-100 space-y-2.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Link Original Tax Invoice (Optional)
                </label>
                <select
                  value={referenceDocumentId}
                  onChange={(e) => selectReferenceInvoice(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                >
                  <option value="">-- Select Original Invoice --</option>
                  {taxDocs.map((inv) => (
                    <option key={inv.id} value={inv.id}>
                      {inv.documentNumber} — {inv.partyName} ({formatInr(inv.grandTotal)})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={referenceDocumentNumber}
                  onChange={(e) => setReferenceDocumentNumber(e.target.value)}
                  placeholder="Orig. Inv #"
                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                />
                <input
                  type="date"
                  value={referenceDocumentDate}
                  onChange={(e) => setReferenceDocumentDate(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                />
              </div>
              <input
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Reason (e.g. Return / Rate difference)"
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
              />
            </div>
          )}

          <button
            type="button"
            onClick={() => setShowTransportFields((v) => !v)}
            className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-slate-900 pt-1 cursor-pointer"
          >
            {showTransportFields ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
            PO / E-Way Bill / Vehicle / Reverse Charge
          </button>

          {showTransportFields && (
            <div className="pt-2 border-t border-slate-100 space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={poNumber}
                  onChange={(e) => setPoNumber(e.target.value)}
                  placeholder="PO Number"
                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                />
                <input
                  type="text"
                  value={ewayBillNumber}
                  onChange={(e) => setEwayBillNumber(e.target.value)}
                  placeholder="E-Way Bill #"
                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <input
                  type="text"
                  value={vehicleNumber}
                  onChange={(e) => setVehicleNumber(e.target.value.toUpperCase())}
                  placeholder="Vehicle No (MH12AB1234)"
                  className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs uppercase"
                />
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={reverseCharge}
                    onChange={(e) => setReverseCharge(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  RCM
                </label>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Line Items Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-4 py-2.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50">
          <form onSubmit={handleBarcodeScan} className="flex items-center gap-2 flex-1 max-w-md">
            <input
              type="text"
              value={barcodeInput}
              onChange={(e) => setBarcodeInput(e.target.value)}
              placeholder="Scan Barcode / Type SKU or Item name & press Enter..."
              className="flex-1 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs outline-none focus:ring-2 focus:ring-blue-500"
            />
            <button
              type="submit"
              className="px-3 py-1.5 rounded-lg bg-slate-800 text-white text-xs font-semibold cursor-pointer"
            >
              Add
            </button>
          </form>

          <div className="flex flex-wrap items-center gap-2">
            {documentType === 'PURCHASE_BILL' && (
              <div className="flex items-center gap-1.5 bg-white border border-slate-300 rounded-lg px-2.5 py-1 text-xs">
                <span className="text-slate-600 font-semibold">Sale Margin %:</span>
                <input
                  type="number"
                  step="1"
                  min="0"
                  value={purchaseSaleMarginPct}
                  onChange={(e) => setPurchaseSaleMarginPct(e.target.value)}
                  className="w-12 text-right font-bold text-slate-900 focus:outline-none tabular-nums"
                />
                <button
                  type="button"
                  onClick={() => {
                    const factor = 1 + Math.max(0, Number(purchaseSaleMarginPct) || 0) / 100;
                    setLines((prev) =>
                      prev.map((row) => ({
                        ...row,
                        salePrice: round2((Number(row.unitPrice) || 0) * factor),
                      })),
                    );
                  }}
                  className="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold cursor-pointer"
                >
                  Apply All
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={() =>
                setLines((prev) => [
                  ...prev,
                  emptyLine(
                    business.registrationType === 'REGULAR' || documentType === 'PURCHASE_BILL'
                      ? 18
                      : 0,
                  ),
                ])
              }
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Add Row
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-500 uppercase border-b border-slate-200">
              <tr>
                <th className="px-2 py-2.5 text-left w-8">#</th>
                <th className="px-2 py-2.5 text-left min-w-[210px]">Item / Service</th>
                <th className="px-2 py-2.5 text-left min-w-[96px]">HSN/SAC</th>
                {business.enableBatchExpiry && (
                  <>
                    <th className="px-2 py-2.5 text-left min-w-[96px]">Batch</th>
                    <th className="px-2 py-2.5 text-left min-w-[120px]">Expiry</th>
                  </>
                )}
                {business.enableMrpColumn && <th className="px-2 py-2.5 text-right min-w-[84px]">MRP</th>}
                <th className="px-2 py-2.5 text-right min-w-[84px]">Qty</th>
                <th className="px-2 py-2.5 text-left min-w-[84px]">Unit</th>
                <th className="px-2 py-2.5 text-right min-w-[112px]">
                  {documentType === 'PURCHASE_BILL' ? 'Buy Price / Unit' : 'Price / Unit'}
                </th>
                {documentType === 'PURCHASE_BILL' && (
                  <th className="px-2 py-2.5 text-right min-w-[112px] text-emerald-700">Sale Price ₹</th>
                )}
                <th className="px-2 py-2.5 text-center min-w-[76px]">Tax Mode</th>
                <th className="px-2 py-2.5 text-right min-w-[76px]">Disc %</th>
                <th className="px-2 py-2.5 text-center min-w-[88px]">GST %</th>
                <th className="px-2 py-2.5 text-right min-w-[88px]">Tax ₹</th>
                <th className="px-2 py-2.5 text-right min-w-[104px]">Amount ₹</th>
                <th className="px-2 py-2.5 w-8" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {lines.map((line, idx) => {
                const computed = calc.lines[idx];
                return (
                  <tr key={idx} className="align-top hover:bg-slate-50/50">
                    <td className="px-2 py-2.5 text-slate-400 font-semibold">{idx + 1}</td>
                    <td className="px-2 py-2 space-y-1">
                      <select
                        value={line.itemId || ''}
                        onChange={(e) => {
                          if (e.target.value === '__NEW__') {
                            setShowItemModalRow(idx);
                          } else if (e.target.value) {
                            applyMasterItemToLine(idx, e.target.value);
                          } else {
                            updateLine(idx, { itemId: null });
                          }
                        }}
                        className="w-full px-2 py-1.5 rounded border border-slate-300 bg-white text-xs"
                      >
                        <option value="">-- Pick Catalog Item --</option>
                        {items.map((it) => (
                          <option key={it.id} value={it.id}>
                            {it.name} ({formatInr(documentType === 'PURCHASE_BILL' ? it.purchasePrice : it.salePrice)} • {it.itemType === 'PRODUCT' ? `Stk: ${it.stockQty}` : 'SVC'})
                          </option>
                        ))}
                        <option value="__NEW__">+ Create New Catalog Item...</option>
                      </select>
                      <input
                        type="text"
                        value={line.name}
                        onChange={(e) => updateLine(idx, { name: e.target.value })}
                        placeholder="Item or service title *"
                        className="w-full px-2 py-1.5 rounded border border-slate-300 text-xs font-medium"
                      />
                      <input
                        type="text"
                        value={line.description || ''}
                        onChange={(e) => updateLine(idx, { description: e.target.value })}
                        placeholder="Serial No / Line description (optional)"
                        className="w-full px-2 py-1 rounded border border-slate-200 text-[11px] text-slate-600"
                      />
                    </td>
                    <td className="px-2 py-2">
                      <input
                        type="text"
                        value={line.hsnSac || ''}
                        onChange={(e) => updateLine(idx, { hsnSac: e.target.value })}
                        placeholder="HSN"
                        className="w-full px-2 py-1.5 rounded border border-slate-300 font-mono text-xs"
                      />
                    </td>
                    {business.enableBatchExpiry && (
                      <>
                        <td className="px-2 py-2">
                          <input
                            type="text"
                            value={line.batchNo || ''}
                            onChange={(e) => updateLine(idx, { batchNo: e.target.value })}
                            placeholder="Batch"
                            className="w-full px-2 py-1.5 rounded border border-slate-300 text-xs"
                          />
                        </td>
                        <td className="px-2 py-2">
                          <input
                            type="date"
                            value={line.expiryDate || ''}
                            onChange={(e) => updateLine(idx, { expiryDate: e.target.value })}
                            className="w-full px-2 py-1.5 rounded border border-slate-300 text-xs"
                          />
                        </td>
                      </>
                    )}
                    {business.enableMrpColumn && (
                      <td className="px-2 py-2">
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={line.mrp || 0}
                          onChange={(e) =>
                            updateLine(idx, { mrp: Math.max(0, Number(e.target.value) || 0) })
                          }
                          className="w-full px-2 py-1.5 rounded border border-slate-300 text-right tabular-nums"
                        />
                      </td>
                    )}
                    <td className="px-2 py-2">
                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        value={line.quantity}
                        onChange={(e) =>
                          updateLine(idx, { quantity: Math.max(0, Number(e.target.value) || 0) })
                        }
                        className="w-full px-2 py-1.5 rounded border border-slate-300 text-right tabular-nums"
                      />
                    </td>
                    <td className="px-2 py-2">
                      <select
                        value={line.unit}
                        onChange={(e) => updateLine(idx, { unit: e.target.value })}
                        className="w-full px-1.5 py-1.5 rounded border border-slate-300 bg-white"
                      >
                        {UNIT_OPTIONS.map((u) => (
                          <option key={u} value={u}>
                            {u}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-2 py-2">
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={line.unitPrice}
                        onChange={(e) =>
                          updateLine(idx, { unitPrice: Math.max(0, Number(e.target.value) || 0) })
                        }
                        className="w-full px-2 py-1.5 rounded border border-slate-300 text-right tabular-nums"
                      />
                    </td>
                    {documentType === 'PURCHASE_BILL' && (
                      <td className="px-2 py-2">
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
                          className="w-full px-2 py-1.5 rounded border border-emerald-400 bg-emerald-50/40 font-semibold text-emerald-900 text-right tabular-nums"
                        />
                      </td>
                    )}
                    <td className="px-2 py-2">
                      <button
                        type="button"
                        onClick={() => updateLine(idx, { taxIncluded: !line.taxIncluded })}
                        className={`w-full px-2 py-1.5 rounded border text-[11px] font-semibold cursor-pointer ${
                          line.taxIncluded
                            ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
                            : 'bg-slate-50 border-slate-300 text-slate-600'
                        }`}
                      >
                        {line.taxIncluded ? 'Incl' : 'Excl'}
                      </button>
                    </td>
                    <td className="px-2 py-2">
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        max="100"
                        value={line.discountPercent}
                        onChange={(e) =>
                          updateLine(idx, {
                            discountPercent: Math.min(100, Math.max(0, Number(e.target.value) || 0)),
                            discountAmount: 0,
                          })
                        }
                        className="w-full px-2 py-1.5 rounded border border-slate-300 text-right tabular-nums"
                      />
                    </td>
                    <td className="px-2 py-2">
                      <select
                        value={line.gstRate}
                        disabled={!calc.isGstApplicable}
                        onChange={(e) => updateLine(idx, { gstRate: Number(e.target.value) })}
                        className="w-full px-1.5 py-1.5 rounded border border-slate-300 bg-white disabled:bg-slate-100"
                      >
                        {GST_RATES.map((r) => (
                          <option key={r} value={r}>
                            {r}%
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-2 py-2.5 text-right tabular-nums text-slate-600">
                      <div>{formatInr(computed?.totalTaxAmount || 0)}</div>
                      {computed && computed.effectiveGstRate > 0 && (
                        <div className="text-[10px] text-slate-400">
                          {calc.supplyType === 'INTRA_STATE'
                            ? `${computed.cgstRate}+${computed.sgstRate}%`
                            : `${computed.igstRate}%`}
                        </div>
                      )}
                    </td>
                    <td className="px-2 py-2.5 text-right tabular-nums font-bold text-slate-900">
                      {formatInr(computed?.lineTotal || 0)}
                    </td>
                    <td className="px-2 py-2 text-center">
                      <button
                        type="button"
                        disabled={lines.length <= 1}
                        onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                        className="p-1.5 rounded text-slate-400 hover:text-rose-600 disabled:opacity-30 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Bottom Summary & Payment */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Additional Charge Label
              </label>
              <input
                type="text"
                value={additionalChargesLabel}
                onChange={(e) => setAdditionalChargesLabel(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Charge Amount (₹)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={additionalChargesAmount}
                onChange={(e) => setAdditionalChargesAmount(Math.max(0, Number(e.target.value) || 0))}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs text-right"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Charge GST %
              </label>
              <select
                value={additionalChargesGstRate}
                disabled={!calc.isGstApplicable}
                onChange={(e) => setAdditionalChargesGstRate(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white disabled:bg-slate-100"
              >
                {GST_RATES.map((r) => (
                  <option key={r} value={r}>
                    {r}%
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Overall Discount %
              </label>
              <input
                type="number"
                step="0.1"
                min="0"
                max="100"
                value={invoiceDiscountPercent}
                onChange={(e) => {
                  setInvoiceDiscountPercent(Math.min(100, Math.max(0, Number(e.target.value) || 0)));
                  setInvoiceDiscountAmount(0);
                }}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs text-right"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Or Flat Discount (₹)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={invoiceDiscountAmount}
                onChange={(e) => {
                  setInvoiceDiscountAmount(Math.max(0, Number(e.target.value) || 0));
                  setInvoiceDiscountPercent(0);
                }}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs text-right"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Description / Notes
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional delivery or payment remarks..."
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Terms &amp; Conditions
            </label>
            <textarea
              rows={2}
              value={termsAndConditions}
              onChange={(e) => setTermsAndConditions(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
            />
          </div>

          {(documentType === 'PURCHASE_BILL' || Boolean(attachmentDataUrl)) && (
            <div className="pt-2 border-t border-slate-100 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                  <Paperclip className="w-3.5 h-3.5 text-blue-600" />
                  Supplier Bill Attachment (Photo / PDF)
                </span>
                <div className="flex items-center gap-2">
                  {attachmentDataUrl && (
                    <button
                      type="button"
                      onClick={() => setShowBillSplit((v) => !v)}
                      className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
                    >
                      {showBillSplit ? 'Hide Preview' : 'Show Preview'}
                    </button>
                  )}
                  <label className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 text-xs font-semibold cursor-pointer">
                    <Upload className="w-3 h-3" />
                    {uploadingAttachment
                      ? 'Reading...'
                      : attachmentDataUrl
                        ? 'Replace Bill'
                        : 'Upload Bill'}
                    <input
                      type="file"
                      accept="image/*,.pdf,.json,.txt"
                      className="hidden"
                      onChange={handleAttachBillFile}
                    />
                  </label>
                  {attachmentDataUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        setAttachmentName('');
                        setAttachmentDataUrl('');
                        setShowBillSplit(false);
                      }}
                      className="p-1 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                      title="Remove attachment"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
              {attachmentDataUrl && showBillSplit && (
                <div className="space-y-1">
                  <div className="text-[11px] font-medium text-slate-500 truncate">
                    File: {attachmentName}
                  </div>
                  <BillPreviewFrame
                    fileName={attachmentName}
                    dataUrl={attachmentDataUrl}
                    heightClass="h-56"
                  />
                </div>
              )}
              {documentType === 'PURCHASE_BILL' && (
                <label className="flex items-center gap-2 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoSyncPurchaseInventory}
                    onChange={(e) => setAutoSyncPurchaseInventory(e.target.checked)}
                  />
                  Auto-add new materials &amp; increase Stock Qty in Inventory on Save
                </label>
              )}
            </div>
          )}
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-3">
          <div className="space-y-2 text-sm">
            <SummaryRow label="Taxable Value" value={formatInr(calc.totalTaxableAmount)} />
            {calc.totalLineDiscount > 0 && (
              <SummaryRow
                label="Item Discounts"
                value={`-${formatInr(calc.totalLineDiscount)}`}
                muted
              />
            )}
            {calc.supplyType === 'INTRA_STATE' ? (
              <>
                <SummaryRow label="CGST" value={formatInr(calc.totalCgst)} />
                <SummaryRow label="SGST" value={formatInr(calc.totalSgst)} />
              </>
            ) : (
              <SummaryRow label="IGST" value={formatInr(calc.totalIgst)} />
            )}
            {calc.totalCess > 0 && <SummaryRow label="Cess" value={formatInr(calc.totalCess)} />}
            {calc.invoiceDiscountTotal > 0 && (
              <SummaryRow
                label="Invoice Discount"
                value={`-${formatInr(calc.invoiceDiscountTotal)}`}
              />
            )}
            <div className="flex items-center justify-between text-xs text-slate-600 pt-1">
              <label className="inline-flex items-center gap-2 cursor-pointer font-medium">
                <input
                  type="checkbox"
                  checked={autoRoundOff}
                  onChange={(e) => setAutoRoundOff(e.target.checked)}
                />
                Auto Round Off
              </label>
              <span className="tabular-nums">
                {calc.roundOff >= 0 ? `+${calc.roundOff.toFixed(2)}` : calc.roundOff.toFixed(2)}
              </span>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-200 flex items-center justify-between">
            <span className="text-base font-bold text-slate-900">Total</span>
            <span className="text-2xl font-extrabold text-blue-800 tabular-nums">
              {formatInr(calc.grandTotal)}
            </span>
          </div>
          <p className="text-[11px] text-slate-500 italic">{calc.amountInWords}</p>

          {!hidePaymentSection && (
            <div className="pt-3 border-t border-slate-200 space-y-3 bg-slate-50 -mx-5 -mb-5 p-5 rounded-b-xl">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Payment Type
                  </label>
                  <select
                    value={paymentMode}
                    onChange={(e) => setPaymentMode(e.target.value as PaymentMode)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                  >
                    <option value="UPI">UPI / QR</option>
                    <option value="CASH">Cash</option>
                    <option value="BANK_TRANSFER">Bank Transfer / NEFT</option>
                    <option value="CHEQUE">Cheque</option>
                    <option value="CARD">Card</option>
                  </select>
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold text-slate-700">
                      {documentType === 'PURCHASE_BILL' ? 'Paid (₹)' : 'Received (₹)'}
                    </label>
                    <button
                      type="button"
                      onClick={() => setReceivedAmount(calc.grandTotal)}
                      className="text-[11px] font-semibold text-blue-700 hover:underline cursor-pointer"
                    >
                      Full Paid
                    </button>
                  </div>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    max={calc.grandTotal}
                    value={receivedAmount}
                    onChange={(e) => setReceivedAmount(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs text-right bg-white font-semibold"
                  />
                </div>
              </div>
              <div className="flex items-center justify-between text-sm font-bold">
                <span className="text-slate-700">Balance</span>
                <span
                  className={`tabular-nums ${
                    calc.balanceDue > 0 ? 'text-rose-600' : 'text-emerald-600'
                  }`}
                >
                  {formatInr(calc.balanceDue)}
                </span>
              </div>
            </div>
          )}
        </div>
      </div>

      {showPartyModal && (
        <PartyFormModal
          initial={null}
          onClose={() => setShowPartyModal(false)}
          onSave={async (payload) => {
            const created = await onQuickCreateParty(payload);
            setPartyId(created.id);
            setPartyName(created.name);
            setPartyPhone(created.phone);
            setPartyEmail(created.email);
            setPartyGstin(created.gstin);
            setPartyBillingAddress(created.billingAddress);
            setPartyShippingAddress(created.shippingAddress || created.billingAddress);
            setPlaceOfSupplyCode(created.stateCode || business.stateCode);
            setShowPartyModal(false);
          }}
        />
      )}

      {showItemModalRow !== null && (
        <ItemFormModal
          initial={null}
          onClose={() => setShowItemModalRow(null)}
          onSave={async (payload) => {
            const created = await onQuickCreateItem(payload);
            updateLine(showItemModalRow, {
              itemId: created.id,
              name: created.name,
              description: created.description || '',
              hsnSac: created.hsnSac,
              batchNo: created.batchNo || '',
              expiryDate: created.expiryDate || '',
              mrp: created.mrp || 0,
              unit: created.unit,
              unitPrice:
                documentType === 'PURCHASE_BILL' ? created.purchasePrice : created.salePrice,
              salePrice: created.salePrice,
              taxIncluded: created.taxIncluded,
              gstRate: created.gstRate,
              cessRate: created.cessRate,
            });
            setShowItemModalRow(null);
          }}
        />
      )}
    </div>
  );
};

const SummaryRow: React.FC<{ label: string; value: string; muted?: boolean }> = ({
  label,
  value,
  muted,
}) => (
  <div
    className={`flex items-center justify-between ${
      muted ? 'text-slate-400 text-xs' : 'text-slate-700'
    }`}
  >
    <span>{label}</span>
    <span className="tabular-nums font-medium">{value}</span>
  </div>
);
