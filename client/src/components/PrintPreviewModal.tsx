import React, { useState } from 'react';
import { buildUpiPaymentUri, formatInr } from '@shared/gst.js';
import type { BillingDocument, Business, PrintCopyType, PrintTemplate } from '@shared/types.js';
import { Check, Copy, FileText, Printer, Receipt, X } from 'lucide-react';
import { DOCUMENT_TYPE_META, formatDateDisplay } from '../lib/formatters.js';
import { useQrCodeDataUrl } from '../lib/upi-qr.js';

interface PrintPreviewModalProps {
  business: Business;
  document: BillingDocument;
  onClose: () => void;
}

const TEMPLATE_OPTIONS: Array<{ key: PrintTemplate; label: string; isThermal: boolean }> = [
  { key: 'A4_CLASSIC', label: 'Classic GST', isThermal: false },
  { key: 'A4_TALLY', label: 'Tally', isThermal: false },
  { key: 'A4_MODERN', label: 'Modern', isThermal: false },
  { key: 'A4_FRENCH_ELITE', label: 'French Elite', isThermal: false },
  { key: 'A5_HALF', label: 'A5 Half-Page', isThermal: false },
  { key: 'THERMAL_80MM', label: 'Thermal 3"', isThermal: true },
  { key: 'THERMAL_58MM', label: 'Thermal 2"', isThermal: true },
];

export const PrintPreviewModal: React.FC<PrintPreviewModalProps> = ({
  business,
  document: doc,
  onClose,
}) => {
  const [template, setTemplate] = useState<PrintTemplate>(
    business.defaultPrintTemplate || 'A4_CLASSIC',
  );
  const [copyType, setCopyType] = useState<PrintCopyType>('ORIGINAL FOR RECIPIENT');
  const [copiedText, setCopiedText] = useState(false);

  const payableAmount =
    doc.documentType === 'ESTIMATE' ||
    doc.documentType === 'SALE_ORDER' ||
    doc.documentType === 'DELIVERY_CHALLAN'
      ? doc.grandTotal
      : doc.balanceDue > 0
        ? doc.balanceDue
        : doc.grandTotal;

  const upiUri = buildUpiPaymentUri({
    upiId: business.upiId,
    payeeName: business.name,
    amount: payableAmount,
    transactionNote: `${doc.documentNumber} ${doc.partyName}`,
  });

  const qrDataUrl = useQrCodeDataUrl(upiUri, template.startsWith('THERMAL') ? 104 : 112);

  const docTitle =
    doc.documentType === 'TAX_INVOICE' && business.registrationType !== 'REGULAR'
      ? 'BILL OF SUPPLY'
      : DOCUMENT_TYPE_META[doc.documentType].printTitle;

  function copyWhatsAppSummary() {
    const linesText = [
      `*${business.name}*`,
      `${docTitle}: *${doc.documentNumber}*`,
      `Date: ${formatDateDisplay(doc.issueDate)}`,
      `Party: ${doc.partyName}`,
      `Taxable: ${formatInr(doc.subTotalTaxable)} | GST: ${formatInr(doc.totalTaxAmount)}`,
      `*Grand Total: ${formatInr(doc.grandTotal)}*`,
      doc.documentType !== 'ESTIMATE' &&
      doc.documentType !== 'SALE_ORDER' &&
      doc.documentType !== 'DELIVERY_CHALLAN'
        ? `Received: ${formatInr(doc.receivedAmount)} | Balance Due: ${formatInr(doc.balanceDue)}`
        : '',
      business.upiId ? `Pay via UPI: ${business.upiId}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard
        .writeText(linesText)
        .then(() => {
          setCopiedText(true);
          setTimeout(() => setCopiedText(false), 2000);
        })
        .catch(() => {
          window.alert('Unable to copy to clipboard on this browser.');
        });
    } else {
      window.alert(linesText);
    }
  }

  const sheetClass =
    template === 'THERMAL_80MM'
      ? 'print-sheet-thermal-80 w-[310px]'
      : template === 'THERMAL_58MM'
        ? 'print-sheet-thermal-58 w-[228px]'
        : template === 'A5_HALF'
          ? 'print-sheet-a4 w-full max-w-[600px]'
          : 'print-sheet-a4 w-full max-w-[820px]';

  return (
    <div className="print-overlay fixed inset-0 z-50 bg-slate-900/75 flex flex-col overflow-y-auto">
      <div className="no-print sticky top-0 z-10 bg-slate-900 text-white px-4 py-3 border-b border-slate-700 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-sm font-bold mr-1">{doc.documentNumber}</span>
          {TEMPLATE_OPTIONS.map((opt) => (
            <button
              key={opt.key}
              type="button"
              onClick={() => setTemplate(opt.key)}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                template === opt.key
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              {opt.isThermal ? (
                <Receipt className="w-3.5 h-3.5" />
              ) : (
                <FileText className="w-3.5 h-3.5" />
              )}
              {opt.label}
            </button>
          ))}
          {!template.startsWith('THERMAL') && (
            <select
              value={copyType}
              onChange={(e) => setCopyType(e.target.value as PrintCopyType)}
              className="px-2 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-xs text-slate-200"
            >
              <option value="ORIGINAL FOR RECIPIENT">Original</option>
              <option value="DUPLICATE FOR TRANSPORTER">Duplicate</option>
              <option value="TRIPLICATE FOR SUPPLIER">Triplicate</option>
            </select>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={copyWhatsAppSummary}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold cursor-pointer"
          >
            {copiedText ? (
              <Check className="w-3.5 h-3.5 text-emerald-400" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
            {copiedText ? 'Copied' : 'WhatsApp'}
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[#ed1c24] hover:bg-red-700 text-white text-xs font-semibold shadow-sm cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" /> Print / PDF
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="print-sheet-wrapper flex-1 overflow-x-auto p-2 sm:p-6">
        <div className={`${sheetClass} mx-auto bg-white text-slate-900 shadow-2xl`}>
          {(template === 'A4_CLASSIC' ||
            template === 'A4_TALLY' ||
            template === 'A4_FRENCH_ELITE' ||
            template === 'A5_HALF') && (
            <A4ClassicOrTallySheet
              business={business}
              doc={doc}
              docTitle={docTitle}
              qrDataUrl={qrDataUrl}
              copyType={copyType}
              isTally={template === 'A4_TALLY'}
              isFrenchElite={template === 'A4_FRENCH_ELITE'}
              isCompactA5={template === 'A5_HALF'}
            />
          )}
          {template === 'A4_MODERN' && (
            <A4ModernSheet
              business={business}
              doc={doc}
              docTitle={docTitle}
              qrDataUrl={qrDataUrl}
              copyType={copyType}
            />
          )}
          {(template === 'THERMAL_80MM' || template === 'THERMAL_58MM') && (
            <ThermalSheet
              business={business}
              doc={doc}
              docTitle={docTitle}
              qrDataUrl={qrDataUrl}
              narrow={template === 'THERMAL_58MM'}
            />
          )}
        </div>
      </div>
    </div>
  );
};

interface SheetProps {
  business: Business;
  doc: BillingDocument;
  docTitle: string;
  qrDataUrl: string;
  copyType?: PrintCopyType;
  isTally?: boolean;
  isFrenchElite?: boolean;
  isCompactA5?: boolean;
}

const A4ClassicOrTallySheet: React.FC<SheetProps> = ({
  business,
  doc,
  docTitle,
  qrDataUrl,
  copyType = 'ORIGINAL FOR RECIPIENT',
  isTally,
  isFrenchElite,
  isCompactA5,
}) => {
  const isIntra = doc.supplyType === 'INTRA_STATE';
  return (
    <div
      className={`${isCompactA5 ? 'p-4 text-[10px]' : isTally ? 'p-6 text-[10.5px]' : 'p-6 text-[11px]'} leading-snug text-slate-900`}
    >
      <div
        className={`${
          isFrenchElite
            ? 'border-4 border-double border-amber-600'
            : 'border border-slate-800'
        }`}
      >
        <div
          className={`flex items-center justify-between px-3 py-1.5 border-b ${
            isFrenchElite
              ? 'bg-slate-900 text-amber-300 border-amber-600'
              : isTally
                ? 'bg-white border-slate-800'
                : 'bg-slate-100 border-slate-800'
          }`}
        >
          <span className="font-bold tracking-wider text-xs">{docTitle}</span>
          <span className="text-[10px] font-semibold uppercase opacity-80">{copyType}</span>
        </div>

        <div className="grid grid-cols-12 border-b border-slate-800">
          <div className="col-span-7 p-3 border-r border-slate-800 flex items-start gap-3">
            {business.logoDataUrl && (
              <img
                src={business.logoDataUrl}
                alt="Logo"
                className="w-14 h-14 object-contain shrink-0"
              />
            )}
            <div>
              <h1
                className={`text-base font-extrabold uppercase ${
                  isFrenchElite ? 'text-amber-800' : 'text-slate-900'
                }`}
              >
                {business.legalName || business.name}
              </h1>
              {business.address && (
                <p className="mt-0.5 text-slate-700">
                  {business.address}
                  {business.city ? `, ${business.city}` : ''}
                  {business.pincode ? ` - ${business.pincode}` : ''}
                </p>
              )}
              <div className="mt-1 space-y-0.5">
                {business.gstin && (
                  <p>
                    <strong>GSTIN:</strong> <span className="font-mono">{business.gstin}</span>
                  </p>
                )}
                <p>
                  <strong>State:</strong> {business.stateName} ({business.stateCode})
                  {business.phone ? ` | Ph: ${business.phone}` : ''}
                </p>
                {business.email && <p>Email: {business.email}</p>}
              </div>
            </div>
          </div>

          <div className="col-span-5 grid grid-cols-2 text-[10.5px]">
            <MetaCell
              label={`${DOCUMENT_TYPE_META[doc.documentType].shortLabel} No.`}
              value={doc.documentNumber}
              bold
            />
            <MetaCell label="Date" value={formatDateDisplay(doc.issueDate)} />
            <MetaCell
              label={doc.documentType === 'ESTIMATE' ? 'Valid Until' : 'Due Date'}
              value={formatDateDisplay(doc.documentType === 'ESTIMATE' ? doc.validUntil : doc.dueDate)}
            />
            <MetaCell
              label="Place of Supply"
              value={`${doc.placeOfSupplyCode}-${doc.placeOfSupplyName}`}
            />
            {doc.poNumber && <MetaCell label="PO Number" value={doc.poNumber} />}
            {doc.ewayBillNumber && <MetaCell label="E-Way Bill #" value={doc.ewayBillNumber} />}
            {doc.vehicleNumber && <MetaCell label="Vehicle No." value={doc.vehicleNumber} />}
            {doc.referenceDocumentNumber && (
              <MetaCell
                label="Orig. Invoice Ref"
                value={`${doc.referenceDocumentNumber} (${formatDateDisplay(doc.referenceDocumentDate)})`}
              />
            )}
          </div>
        </div>

        <div className="grid grid-cols-12 border-b border-slate-800">
          <div className="col-span-6 p-2.5 border-r border-slate-800">
            <div className="text-[10px] font-bold uppercase text-slate-500 mb-0.5">
              {doc.documentType === 'PURCHASE_BILL' ? 'Supplier' : 'Bill To'}
            </div>
            <div className="font-bold text-xs">{doc.partyName}</div>
            {doc.partyBillingAddress && <p className="text-slate-700">{doc.partyBillingAddress}</p>}
            {doc.partyPhone && <p>Ph: {doc.partyPhone}</p>}
            {doc.partyGstin && (
              <p>
                <strong>GSTIN:</strong> <span className="font-mono">{doc.partyGstin}</span>
              </p>
            )}
            <p>
              State: {doc.placeOfSupplyName} ({doc.placeOfSupplyCode})
            </p>
          </div>
          <div className="col-span-6 p-2.5">
            <div className="text-[10px] font-bold uppercase text-slate-500 mb-0.5">Ship To</div>
            <div className="font-bold text-xs">{doc.partyName}</div>
            <p className="text-slate-700">
              {doc.partyShippingAddress || doc.partyBillingAddress || doc.placeOfSupplyName}
            </p>
            {doc.reverseCharge && (
              <p className="mt-1 font-semibold text-[10px]">Tax Payable on Reverse Charge: Yes</p>
            )}
            {doc.reason && (
              <p className="mt-1 text-[10px]">
                <strong>Reason:</strong> {doc.reason}
              </p>
            )}
          </div>
        </div>

        <table className="w-full border-collapse border-b border-slate-800">
          <thead>
            <tr
              className={`${
                isFrenchElite ? 'bg-amber-50' : isTally ? 'bg-slate-50' : 'bg-slate-100'
              } border-b border-slate-800 text-[10px] uppercase`}
            >
              <th className="p-1.5 border-r border-slate-400 text-center w-7">#</th>
              <th className="p-1.5 border-r border-slate-400 text-left">Item Name</th>
              <th className="p-1.5 border-r border-slate-400 text-center w-16">HSN/SAC</th>
              <th className="p-1.5 border-r border-slate-400 text-right w-14">Qty</th>
              <th className="p-1.5 border-r border-slate-400 text-right w-20">Rate</th>
              <th className="p-1.5 border-r border-slate-400 text-right w-14">Disc</th>
              <th className="p-1.5 border-r border-slate-400 text-right w-20">Taxable</th>
              {isIntra ? (
                <>
                  <th className="p-1.5 border-r border-slate-400 text-right w-20">CGST</th>
                  <th className="p-1.5 border-r border-slate-400 text-right w-20">SGST</th>
                </>
              ) : (
                <th className="p-1.5 border-r border-slate-400 text-right w-24">IGST</th>
              )}
              <th className="p-1.5 text-right w-24">Amount</th>
            </tr>
          </thead>
          <tbody>
            {doc.lines.map((line, i) => (
              <tr key={line.id || i} className="border-b border-slate-200">
                <td className="p-1.5 border-r border-slate-300 text-center">{i + 1}</td>
                <td className="p-1.5 border-r border-slate-300 font-medium">
                  <div>{line.name}</div>
                  {(Boolean(line.description) ||
                    Boolean(line.batchNo) ||
                    Boolean(line.expiryDate) ||
                    Number(line.mrp) > 0) && (
                    <div className="text-[9px] text-slate-500">
                      {line.description ? `${line.description} ` : ''}
                      {line.batchNo ? `Batch: ${line.batchNo} ` : ''}
                      {line.expiryDate ? `Exp: ${line.expiryDate} ` : ''}
                      {Number(line.mrp) > 0 ? `MRP: ₹${line.mrp}` : ''}
                    </div>
                  )}
                </td>
                <td className="p-1.5 border-r border-slate-300 text-center font-mono">
                  {line.hsnSac || '-'}
                </td>
                <td className="p-1.5 border-r border-slate-300 text-right tabular-nums">
                  {line.quantity} {line.unit}
                </td>
                <td className="p-1.5 border-r border-slate-300 text-right tabular-nums">
                  {line.unitPrice.toFixed(2)}
                </td>
                <td className="p-1.5 border-r border-slate-300 text-right tabular-nums">
                  {line.discountTotal.toFixed(2)}
                </td>
                <td className="p-1.5 border-r border-slate-300 text-right tabular-nums">
                  {line.taxableAmount.toFixed(2)}
                </td>
                {isIntra ? (
                  <>
                    <td className="p-1.5 border-r border-slate-300 text-right tabular-nums">
                      <div>{line.cgstAmount.toFixed(2)}</div>
                      <div className="text-[9px] text-slate-500">({line.cgstRate}%)</div>
                    </td>
                    <td className="p-1.5 border-r border-slate-300 text-right tabular-nums">
                      <div>{line.sgstAmount.toFixed(2)}</div>
                      <div className="text-[9px] text-slate-500">({line.sgstRate}%)</div>
                    </td>
                  </>
                ) : (
                  <td className="p-1.5 border-r border-slate-300 text-right tabular-nums">
                    <div>{line.igstAmount.toFixed(2)}</div>
                    <div className="text-[9px] text-slate-500">({line.igstRate}%)</div>
                  </td>
                )}
                <td className="p-1.5 text-right tabular-nums font-semibold">
                  {line.lineTotal.toFixed(2)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {doc.hsnSummary.length > 0 && !isCompactA5 && (
          <table className="w-full border-collapse border-b border-slate-800 text-[10px]">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-400">
                <th className="p-1.5 border-r border-slate-300 text-left">HSN / SAC Summary</th>
                <th className="p-1.5 border-r border-slate-300 text-right">Taxable Value</th>
                {isIntra ? (
                  <>
                    <th className="p-1.5 border-r border-slate-300 text-right">CGST</th>
                    <th className="p-1.5 border-r border-slate-300 text-right">SGST</th>
                  </>
                ) : (
                  <th className="p-1.5 border-r border-slate-300 text-right">IGST</th>
                )}
                <th className="p-1.5 text-right">Total Tax</th>
              </tr>
            </thead>
            <tbody>
              {doc.hsnSummary.map((h, i) => (
                <tr key={i} className="border-b border-slate-200">
                  <td className="p-1.5 border-r border-slate-300 font-mono">
                    {h.hsnSac} ({h.gstRate}%)
                  </td>
                  <td className="p-1.5 border-r border-slate-300 text-right tabular-nums">
                    {h.taxableAmount.toFixed(2)}
                  </td>
                  {isIntra ? (
                    <>
                      <td className="p-1.5 border-r border-slate-300 text-right tabular-nums">
                        {h.cgstAmount.toFixed(2)}
                      </td>
                      <td className="p-1.5 border-r border-slate-300 text-right tabular-nums">
                        {h.sgstAmount.toFixed(2)}
                      </td>
                    </>
                  ) : (
                    <td className="p-1.5 border-r border-slate-300 text-right tabular-nums">
                      {h.igstAmount.toFixed(2)}
                    </td>
                  )}
                  <td className="p-1.5 text-right tabular-nums font-semibold">
                    {h.totalTaxAmount.toFixed(2)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        <div className="grid grid-cols-12">
          <div className="col-span-7 p-3 border-r border-slate-800 space-y-2.5">
            <div>
              <div className="text-[10px] font-bold uppercase text-slate-500">
                Invoice Amount in Words
              </div>
              <div className="font-semibold text-slate-900">{doc.amountInWords}</div>
            </div>

            <div className="flex items-start justify-between gap-3 pt-1 border-t border-slate-200">
              <div className="space-y-0.5 text-[10.5px]">
                <div className="font-bold uppercase text-[10px] text-slate-500">
                  Bank &amp; UPI Details
                </div>
                {business.bankName && <p>Bank: {business.bankName}</p>}
                {business.bankAccountNo && (
                  <p>
                    A/C No: <span className="font-mono">{business.bankAccountNo}</span>
                  </p>
                )}
                {business.bankIfsc && (
                  <p>
                    IFSC: <span className="font-mono">{business.bankIfsc}</span>
                    {business.bankBranch ? ` (${business.bankBranch})` : ''}
                  </p>
                )}
                {business.upiId && <p>UPI ID: {business.upiId}</p>}
              </div>

              {qrDataUrl && (
                <div className="text-center shrink-0">
                  <img src={qrDataUrl} alt="UPI QR" className="w-20 h-20 border border-slate-200" />
                  <div className="text-[9px] font-semibold text-slate-600 mt-0.5">
                    Scan to Pay UPI
                  </div>
                </div>
              )}
            </div>

            {doc.termsAndConditions && (
              <div className="pt-1 border-t border-slate-200">
                <div className="text-[10px] font-bold uppercase text-slate-500">
                  Terms &amp; Conditions
                </div>
                <p className="whitespace-pre-line text-[10px] text-slate-700">
                  {doc.termsAndConditions}
                </p>
              </div>
            )}
          </div>

          <div className="col-span-5 flex flex-col justify-between">
            <div className="p-3 space-y-1 text-[11px]">
              <AmountRow label="Sub Total (Taxable)" value={formatInr(doc.subTotalTaxable)} />
              {doc.totalDiscount > 0 && (
                <AmountRow label="Discount" value={`-${formatInr(doc.totalDiscount)}`} />
              )}
              {doc.additionalChargesAmount > 0 && (
                <AmountRow
                  label={doc.additionalChargesLabel || 'Additional Charges'}
                  value={formatInr(doc.additionalChargesAmount)}
                />
              )}
              {isIntra ? (
                <>
                  <AmountRow label="CGST" value={formatInr(doc.totalCgst)} />
                  <AmountRow label="SGST" value={formatInr(doc.totalSgst)} />
                </>
              ) : (
                <AmountRow label="IGST" value={formatInr(doc.totalIgst)} />
              )}
              {doc.totalCess > 0 && <AmountRow label="Cess" value={formatInr(doc.totalCess)} />}
              {doc.roundOff !== 0 && (
                <AmountRow
                  label="Round Off"
                  value={doc.roundOff >= 0 ? `+${doc.roundOff.toFixed(2)}` : doc.roundOff.toFixed(2)}
                />
              )}
              <div className="flex justify-between pt-1.5 mt-1 border-t border-slate-800 text-sm font-extrabold">
                <span>Grand Total</span>
                <span className="tabular-nums">{formatInr(doc.grandTotal)}</span>
              </div>
              {business.showPartyBalanceOnPrint &&
                doc.documentType !== 'ESTIMATE' &&
                doc.documentType !== 'SALE_ORDER' &&
                doc.documentType !== 'DELIVERY_CHALLAN' && (
                  <>
                    <AmountRow label="Received" value={formatInr(doc.receivedAmount)} />
                    <AmountRow label="Balance Due" value={formatInr(doc.balanceDue)} bold />
                  </>
                )}
            </div>

            <div className="p-3 pt-4 border-t border-slate-300 text-right">
              {business.signatureDataUrl && (
                <img
                  src={business.signatureDataUrl}
                  alt="Signature"
                  className="h-10 ml-auto mb-1 object-contain"
                />
              )}
              <div className="text-[10px] font-bold text-slate-700">
                {business.signatoryLabel || `For ${business.name}`}
              </div>
              <div className="text-[9px] text-slate-400 mt-0.5">Authorised Signatory</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

const A4ModernSheet: React.FC<SheetProps> = ({
  business,
  doc,
  docTitle,
  qrDataUrl,
  copyType = 'ORIGINAL FOR RECIPIENT',
}) => {
  const accent = business.brandColor || '#1e40af';
  const isIntra = doc.supplyType === 'INTRA_STATE';

  return (
    <div className="p-7 text-[11.5px] leading-snug text-slate-800 space-y-5">
      <div
        className="rounded-xl p-5 text-white flex justify-between items-start gap-4"
        style={{ backgroundColor: accent }}
      >
        <div className="flex items-start gap-3">
          {business.logoDataUrl && (
            <img
              src={business.logoDataUrl}
              alt="Logo"
              className="w-12 h-12 object-contain rounded bg-white p-1 shrink-0"
            />
          )}
          <div>
            <h1 className="text-xl font-extrabold tracking-tight">
              {business.legalName || business.name}
            </h1>
            <p className="text-white/85 text-xs mt-0.5">
              {business.address} {business.city} {business.pincode}
            </p>
            <p className="text-white/85 text-xs">
              {business.gstin ? `GSTIN: ${business.gstin} • ` : ''}
              State: {business.stateName} ({business.stateCode})
            </p>
          </div>
        </div>
        <div className="text-right">
          <div className="text-[10px] uppercase tracking-wider text-white/75">{copyType}</div>
          <div className="text-xs font-bold uppercase tracking-widest text-white/90">{docTitle}</div>
          <div className="text-lg font-extrabold font-mono mt-0.5">{doc.documentNumber}</div>
          <div className="text-xs text-white/90">Date: {formatDateDisplay(doc.issueDate)}</div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 bg-slate-50 rounded-xl p-4 border border-slate-200">
        <div>
          <div className="text-[10px] uppercase font-bold text-slate-400 mb-1">Billed To</div>
          <div className="text-sm font-bold text-slate-900">{doc.partyName}</div>
          {doc.partyBillingAddress && (
            <p className="text-xs text-slate-600">{doc.partyBillingAddress}</p>
          )}
          {doc.partyGstin && <p className="text-xs font-mono mt-0.5">GSTIN: {doc.partyGstin}</p>}
          {doc.partyPhone && <p className="text-xs text-slate-600">Ph: {doc.partyPhone}</p>}
        </div>
        <div className="text-right space-y-1 text-xs">
          <div>
            <span className="text-slate-500">Place of Supply:</span>{' '}
            <strong>
              {doc.placeOfSupplyCode} - {doc.placeOfSupplyName}
            </strong>
          </div>
          <div>
            <span className="text-slate-500">Tax Type:</span>{' '}
            <strong>{isIntra ? 'Intra-State (CGST + SGST)' : 'Inter-State (IGST)'}</strong>
          </div>
          {doc.dueDate &&
            doc.documentType !== 'ESTIMATE' &&
            doc.documentType !== 'SALE_ORDER' &&
            doc.documentType !== 'DELIVERY_CHALLAN' && (
              <div>
                <span className="text-slate-500">Due Date:</span>{' '}
                <strong>{formatDateDisplay(doc.dueDate)}</strong>
              </div>
            )}
          {doc.poNumber && (
            <div>
              <span className="text-slate-500">PO No:</span> <strong>{doc.poNumber}</strong>
            </div>
          )}
          {doc.ewayBillNumber && (
            <div>
              <span className="text-slate-500">E-Way Bill:</span>{' '}
              <strong>{doc.ewayBillNumber}</strong>
            </div>
          )}
          {doc.vehicleNumber && (
            <div>
              <span className="text-slate-500">Vehicle:</span>{' '}
              <strong>{doc.vehicleNumber}</strong>
            </div>
          )}
          {doc.reverseCharge && (
            <div className="text-rose-700 font-semibold">Reverse Charge: Yes</div>
          )}
          {doc.referenceDocumentNumber && (
            <div>
              <span className="text-slate-500">Ref Doc:</span>{' '}
              <strong>{doc.referenceDocumentNumber}</strong>
            </div>
          )}
          {doc.reason && (
            <div>
              <span className="text-slate-500">Reason:</span> <strong>{doc.reason}</strong>
            </div>
          )}
        </div>
      </div>

      <table className="w-full border-collapse">
        <thead>
          <tr className="border-b-2 border-slate-300 text-[10.5px] uppercase text-slate-500">
            <th className="py-2 text-left">#</th>
            <th className="py-2 text-left">Item &amp; HSN</th>
            <th className="py-2 text-right">Qty</th>
            <th className="py-2 text-right">Rate</th>
            <th className="py-2 text-right">Taxable</th>
            <th className="py-2 text-right">GST</th>
            <th className="py-2 text-right">Total</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200">
          {doc.lines.map((line, i) => (
            <tr key={line.id || i}>
              <td className="py-2.5 text-slate-400">{i + 1}</td>
              <td className="py-2.5">
                <div className="font-semibold text-slate-900">{line.name}</div>
                <div className="text-[10px] text-slate-500">
                  {line.hsnSac ? `HSN/SAC: ${line.hsnSac} • ` : ''}
                  {line.effectiveGstRate}% GST
                  {line.description ? ` • ${line.description}` : ''}
                </div>
              </td>
              <td className="py-2.5 text-right tabular-nums">
                {line.quantity} {line.unit}
              </td>
              <td className="py-2.5 text-right tabular-nums">{formatInr(line.unitPrice)}</td>
              <td className="py-2.5 text-right tabular-nums">{formatInr(line.taxableAmount)}</td>
              <td className="py-2.5 text-right tabular-nums">{formatInr(line.totalTaxAmount)}</td>
              <td className="py-2.5 text-right tabular-nums font-bold text-slate-900">
                {formatInr(line.lineTotal)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="grid grid-cols-12 gap-5 pt-2 border-t border-slate-200">
        <div className="col-span-7 space-y-3">
          <div>
            <div className="text-[10px] uppercase font-bold text-slate-400">Amount in Words</div>
            <div className="font-semibold text-slate-900">{doc.amountInWords}</div>
          </div>
          <div className="flex items-center gap-4 bg-slate-50 p-3 rounded-xl border border-slate-200">
            {qrDataUrl && <img src={qrDataUrl} alt="UPI QR" className="w-20 h-20 rounded" />}
            <div className="text-[10.5px] space-y-0.5">
              <div className="font-bold text-slate-700">Payment &amp; Bank Information</div>
              {business.bankName && (
                <p>
                  {business.bankName} — A/C {business.bankAccountNo}
                </p>
              )}
              {business.bankIfsc && <p>IFSC: {business.bankIfsc}</p>}
              {business.upiId && <p className="font-semibold">UPI: {business.upiId}</p>}
            </div>
          </div>
          {doc.termsAndConditions && (
            <p className="text-[10px] text-slate-500 whitespace-pre-line">
              {doc.termsAndConditions}
            </p>
          )}
        </div>

        <div className="col-span-5 bg-slate-50 rounded-xl p-4 border border-slate-200 space-y-1.5">
          <AmountRow label="Taxable Amount" value={formatInr(doc.subTotalTaxable)} />
          {doc.totalDiscount > 0 && (
            <AmountRow label="Discount" value={`-${formatInr(doc.totalDiscount)}`} />
          )}
          {doc.additionalChargesAmount > 0 && (
            <AmountRow
              label={doc.additionalChargesLabel || 'Additional Charges'}
              value={formatInr(doc.additionalChargesAmount)}
            />
          )}
          {isIntra ? (
            <>
              <AmountRow label="CGST" value={formatInr(doc.totalCgst)} />
              <AmountRow label="SGST" value={formatInr(doc.totalSgst)} />
            </>
          ) : (
            <AmountRow label="IGST" value={formatInr(doc.totalIgst)} />
          )}
          {doc.totalCess > 0 && <AmountRow label="Cess" value={formatInr(doc.totalCess)} />}
          {doc.roundOff !== 0 && <AmountRow label="Round Off" value={doc.roundOff.toFixed(2)} />}
          <div
            className="flex justify-between pt-2 mt-2 border-t border-slate-300 text-base font-extrabold"
            style={{ color: accent }}
          >
            <span>Total</span>
            <span className="tabular-nums">{formatInr(doc.grandTotal)}</span>
          </div>
          {business.showPartyBalanceOnPrint &&
            doc.documentType !== 'ESTIMATE' &&
            doc.documentType !== 'SALE_ORDER' &&
            doc.documentType !== 'DELIVERY_CHALLAN' && (
              <>
                <AmountRow label="Received" value={formatInr(doc.receivedAmount)} />
                <AmountRow label="Balance Due" value={formatInr(doc.balanceDue)} bold />
              </>
            )}
          <div className="pt-4 text-right text-[10px] font-semibold text-slate-600">
            {business.signatureDataUrl && (
              <img
                src={business.signatureDataUrl}
                alt="Signature"
                className="h-9 ml-auto mb-1 object-contain"
              />
            )}
            {business.signatoryLabel || `For ${business.name}`}
          </div>
        </div>
      </div>
    </div>
  );
};

const ThermalSheet: React.FC<SheetProps & { narrow: boolean }> = ({
  business,
  doc,
  docTitle,
  qrDataUrl,
  narrow,
}) => {
  const isIntra = doc.supplyType === 'INTRA_STATE';
  return (
    <div
      className={`font-mono text-slate-900 ${
        narrow ? 'p-2.5 text-[10px]' : 'p-3.5 text-[11px]'
      } leading-tight space-y-2`}
    >
      <div className="text-center space-y-0.5">
        {business.logoDataUrl && (
          <img
            src={business.logoDataUrl}
            alt="Logo"
            className="w-10 h-10 object-contain mx-auto mb-1"
          />
        )}
        <div className="font-bold text-xs uppercase">{business.name}</div>
        {business.address && <div>{business.address}</div>}
        {(business.city || business.pincode) && (
          <div>
            {business.city} {business.pincode}
          </div>
        )}
        {business.phone && <div>Ph: {business.phone}</div>}
        {business.gstin && <div>GSTIN: {business.gstin}</div>}
      </div>

      <div className="border-t border-b border-dashed border-slate-600 py-1 text-center font-bold">
        {docTitle}
      </div>

      <div className="space-y-0.5">
        <div className="flex justify-between">
          <span>No: {doc.documentNumber}</span>
          <span>{formatDateDisplay(doc.issueDate)}</span>
        </div>
        <div>To: {doc.partyName}</div>
        {doc.partyGstin && <div>Party GSTIN: {doc.partyGstin}</div>}
      </div>

      <div className="border-t border-dashed border-slate-600 pt-1">
        <div className="flex justify-between font-bold border-b border-dashed border-slate-400 pb-1">
          <span>Item</span>
          <span>Amt</span>
        </div>
        <div className="divide-y divide-dotted divide-slate-300">
          {doc.lines.map((line, i) => (
            <div key={line.id || i} className="py-1">
              <div className="font-semibold">{line.name}</div>
              <div className="flex justify-between text-[10px]">
                <span>
                  {line.quantity} {line.unit} x {line.unitPrice.toFixed(2)} (GST{' '}
                  {line.effectiveGstRate}%)
                </span>
                <span className="tabular-nums font-semibold">{line.lineTotal.toFixed(2)}</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="border-t border-dashed border-slate-600 pt-1 space-y-0.5">
        <div className="flex justify-between">
          <span>Taxable:</span>
          <span className="tabular-nums">{doc.subTotalTaxable.toFixed(2)}</span>
        </div>
        {doc.totalDiscount > 0 && (
          <div className="flex justify-between">
            <span>Discount:</span>
            <span className="tabular-nums">-{doc.totalDiscount.toFixed(2)}</span>
          </div>
        )}
        {doc.additionalChargesAmount > 0 && (
          <div className="flex justify-between">
            <span>{doc.additionalChargesLabel || 'Charges'}:</span>
            <span className="tabular-nums">{doc.additionalChargesAmount.toFixed(2)}</span>
          </div>
        )}
        {isIntra ? (
          <>
            <div className="flex justify-between">
              <span>CGST:</span>
              <span className="tabular-nums">{doc.totalCgst.toFixed(2)}</span>
            </div>
            <div className="flex justify-between">
              <span>SGST:</span>
              <span className="tabular-nums">{doc.totalSgst.toFixed(2)}</span>
            </div>
          </>
        ) : (
          <div className="flex justify-between">
            <span>IGST:</span>
            <span className="tabular-nums">{doc.totalIgst.toFixed(2)}</span>
          </div>
        )}
        {doc.totalCess > 0 && (
          <div className="flex justify-between">
            <span>Cess:</span>
            <span className="tabular-nums">{doc.totalCess.toFixed(2)}</span>
          </div>
        )}
        {doc.roundOff !== 0 && (
          <div className="flex justify-between">
            <span>Round Off:</span>
            <span className="tabular-nums">{doc.roundOff.toFixed(2)}</span>
          </div>
        )}
        <div className="flex justify-between font-bold text-xs border-t border-b border-dashed border-slate-700 py-1 mt-1">
          <span>NET TOTAL:</span>
          <span className="tabular-nums">{formatInr(doc.grandTotal)}</span>
        </div>
        {doc.documentType !== 'ESTIMATE' &&
          doc.documentType !== 'SALE_ORDER' &&
          doc.documentType !== 'DELIVERY_CHALLAN' && (
            <>
              <div className="flex justify-between">
                <span>Received ({doc.paymentMode}):</span>
                <span className="tabular-nums">{doc.receivedAmount.toFixed(2)}</span>
              </div>
              <div className="flex justify-between font-bold">
                <span>Balance:</span>
                <span className="tabular-nums">{doc.balanceDue.toFixed(2)}</span>
              </div>
            </>
          )}
      </div>

      {qrDataUrl && (
        <div className="text-center pt-1.5 border-t border-dashed border-slate-400">
          <img src={qrDataUrl} alt="UPI QR" className="w-20 h-20 mx-auto" />
          <div className="text-[9px] mt-0.5">Scan to Pay via UPI</div>
        </div>
      )}

      <div className="text-center pt-1 text-[9.5px] border-t border-dashed border-slate-400">
        Thank you for your business!
      </div>
    </div>
  );
};

const MetaCell: React.FC<{ label: string; value: string; bold?: boolean }> = ({
  label,
  value,
  bold,
}) => (
  <div className="p-2 border-b border-r border-slate-300 last:border-r-0">
    <div className="text-[9px] uppercase text-slate-500">{label}</div>
    <div className={`text-[10.5px] ${bold ? 'font-bold text-slate-900' : 'font-medium'}`}>
      {value || '-'}
    </div>
  </div>
);

const AmountRow: React.FC<{ label: string; value: string; bold?: boolean }> = ({
  label,
  value,
  bold,
}) => (
  <div className={`flex justify-between ${bold ? 'font-bold text-slate-900' : 'text-slate-700'}`}>
    <span>{label}</span>
    <span className="tabular-nums">{value}</span>
  </div>
);
