import {
  ComputedDocumentLine,
  DocumentCalculationInput,
  DocumentCalculationResult,
  DocumentStatus,
  DocumentType,
  HsnSummaryRow,
  SupplyType,
} from './types.js';

export function round2(value: number): number {
  if (!Number.isFinite(value)) return 0;
  if (value === 0) return 0;
  return (Math.sign(value) * Math.round(Math.abs(value) * 100 + 1e-9)) / 100;
}

export function determineSupplyType(
  supplierStateCode: string,
  placeOfSupplyCode: string,
): SupplyType {
  const s = (supplierStateCode || '').trim().padStart(2, '0');
  const p = (placeOfSupplyCode || '').trim().padStart(2, '0');
  if (!s || !p || s === p) {
    return 'INTRA_STATE';
  }
  return 'INTER_STATE';
}

export function calculateDocumentTotals(
  input: DocumentCalculationInput,
): DocumentCalculationResult {
  const isGstApplicable = input.supplierRegistrationType === 'REGULAR';
  const supplyType = determineSupplyType(
    input.supplierStateCode,
    input.placeOfSupplyCode || input.supplierStateCode,
  );

  let subTotalTaxable = 0;
  let totalLineDiscount = 0;
  let totalCgst = 0;
  let totalSgst = 0;
  let totalIgst = 0;
  let totalCess = 0;

  const hsnMap = new Map<string, HsnSummaryRow>();

  const computedLines: ComputedDocumentLine[] = input.lines.map((line, index) => {
    const qty = Math.max(0, Number(line.quantity) || 0);
    const unitPrice = Math.max(0, Number(line.unitPrice) || 0);
    const effectiveGstRate = isGstApplicable ? Math.max(0, Number(line.gstRate) || 0) : 0;
    const effectiveCessRate = isGstApplicable ? Math.max(0, Number(line.cessRate) || 0) : 0;
    const grossAmount = round2(qty * unitPrice);

    const rawDiscount =
      line.discountPercent > 0
        ? round2((grossAmount * Math.min(100, Math.max(0, line.discountPercent))) / 100)
        : round2(Math.max(0, line.discountAmount || 0));
    const discountTotal = Math.min(grossAmount, rawDiscount);
    const afterDiscount = round2(grossAmount - discountTotal);

    let taxableAmount = 0;
    let cgstRate = 0;
    let cgstAmount = 0;
    let sgstRate = 0;
    let sgstAmount = 0;
    let igstRate = 0;
    let igstAmount = 0;
    let cessAmount = 0;
    let lineTotal = 0;

    if (line.taxIncluded && (effectiveGstRate > 0 || effectiveCessRate > 0)) {
      const divisor = 1 + (effectiveGstRate + effectiveCessRate) / 100;
      taxableAmount = round2(afterDiscount / divisor);
      const totalTaxTarget = round2(afterDiscount - taxableAmount);

      if (effectiveCessRate > 0) {
        cessAmount = round2((taxableAmount * effectiveCessRate) / 100);
        if (cessAmount > totalTaxTarget) cessAmount = totalTaxTarget;
      }
      const gstTotalTarget = round2(totalTaxTarget - cessAmount);

      if (supplyType === 'INTRA_STATE') {
        cgstRate = round2(effectiveGstRate / 2);
        sgstRate = round2(effectiveGstRate / 2);
        cgstAmount = round2(gstTotalTarget / 2);
        sgstAmount = round2(gstTotalTarget - cgstAmount);
      } else {
        igstRate = effectiveGstRate;
        igstAmount = gstTotalTarget;
      }
      lineTotal = afterDiscount;
    } else {
      taxableAmount = afterDiscount;
      if (effectiveGstRate > 0) {
        if (supplyType === 'INTRA_STATE') {
          cgstRate = round2(effectiveGstRate / 2);
          sgstRate = round2(effectiveGstRate / 2);
          cgstAmount = round2((taxableAmount * cgstRate) / 100);
          sgstAmount = round2((taxableAmount * sgstRate) / 100);
        } else {
          igstRate = effectiveGstRate;
          igstAmount = round2((taxableAmount * igstRate) / 100);
        }
      }
      if (effectiveCessRate > 0) {
        cessAmount = round2((taxableAmount * effectiveCessRate) / 100);
      }
      lineTotal = round2(taxableAmount + cgstAmount + sgstAmount + igstAmount + cessAmount);
    }

    const totalTaxAmount = round2(cgstAmount + sgstAmount + igstAmount + cessAmount);

    subTotalTaxable = round2(subTotalTaxable + taxableAmount);
    totalLineDiscount = round2(totalLineDiscount + discountTotal);
    totalCgst = round2(totalCgst + cgstAmount);
    totalSgst = round2(totalSgst + sgstAmount);
    totalIgst = round2(totalIgst + igstAmount);
    totalCess = round2(totalCess + cessAmount);

    const hsnKey = `${(line.hsnSac || '').trim() || 'N/A'}|${effectiveGstRate}|${effectiveCessRate}`;
    const existingHsn = hsnMap.get(hsnKey);
    if (existingHsn) {
      existingHsn.quantity = round2(existingHsn.quantity + qty);
      existingHsn.taxableAmount = round2(existingHsn.taxableAmount + taxableAmount);
      existingHsn.cgstAmount = round2(existingHsn.cgstAmount + cgstAmount);
      existingHsn.sgstAmount = round2(existingHsn.sgstAmount + sgstAmount);
      existingHsn.igstAmount = round2(existingHsn.igstAmount + igstAmount);
      existingHsn.cessAmount = round2(existingHsn.cessAmount + cessAmount);
      existingHsn.totalTaxAmount = round2(existingHsn.totalTaxAmount + totalTaxAmount);
    } else {
      hsnMap.set(hsnKey, {
        hsnSac: (line.hsnSac || '').trim() || 'N/A',
        gstRate: effectiveGstRate,
        cessRate: effectiveCessRate,
        quantity: round2(qty),
        taxableAmount,
        cgstAmount,
        sgstAmount,
        igstAmount,
        cessAmount,
        totalTaxAmount,
      });
    }

    return {
      ...line,
      sortOrder: index,
      quantity: qty,
      unitPrice,
      grossAmount,
      discountTotal,
      taxableAmount,
      effectiveGstRate,
      cgstRate,
      cgstAmount,
      sgstRate,
      sgstAmount,
      igstRate,
      igstAmount,
      cessAmount,
      totalTaxAmount,
      lineTotal,
    };
  });

  const additionalChargesTaxable = round2(Math.max(0, input.additionalChargesAmount || 0));
  const effectiveAddlGstRate = isGstApplicable
    ? Math.max(0, input.additionalChargesGstRate || 0)
    : 0;

  let addlCgst = 0;
  let addlSgst = 0;
  let addlIgst = 0;

  if (additionalChargesTaxable > 0 && effectiveAddlGstRate > 0) {
    if (supplyType === 'INTRA_STATE') {
      const halfRate = effectiveAddlGstRate / 2;
      addlCgst = round2((additionalChargesTaxable * halfRate) / 100);
      addlSgst = round2((additionalChargesTaxable * halfRate) / 100);
    } else {
      addlIgst = round2((additionalChargesTaxable * effectiveAddlGstRate) / 100);
    }
  }

  const additionalChargesTax = round2(addlCgst + addlSgst + addlIgst);
  const additionalChargesTotal = round2(additionalChargesTaxable + additionalChargesTax);

  totalCgst = round2(totalCgst + addlCgst);
  totalSgst = round2(totalSgst + addlSgst);
  totalIgst = round2(totalIgst + addlIgst);

  const totalTaxableAmount = round2(subTotalTaxable + additionalChargesTaxable);
  const totalTaxAmount = round2(totalCgst + totalSgst + totalIgst + totalCess);
  const grossInvoiceBeforeDiscount = round2(totalTaxableAmount + totalTaxAmount);

  const rawInvoiceDiscount =
    input.invoiceDiscountPercent > 0
      ? round2(
          (grossInvoiceBeforeDiscount *
            Math.min(100, Math.max(0, input.invoiceDiscountPercent))) /
            100,
        )
      : round2(Math.max(0, input.invoiceDiscountAmount || 0));
  const invoiceDiscountTotal = Math.min(grossInvoiceBeforeDiscount, rawInvoiceDiscount);

  const preRoundGrandTotal = round2(grossInvoiceBeforeDiscount - invoiceDiscountTotal);
  const roundedTotal = Math.round(preRoundGrandTotal);
  const roundOff = input.autoRoundOff ? round2(roundedTotal - preRoundGrandTotal) : 0;
  const grandTotal = round2(preRoundGrandTotal + roundOff);

  const receivedAmount = round2(Math.min(grandTotal, Math.max(0, input.receivedAmount || 0)));
  const balanceDue = round2(Math.max(0, grandTotal - receivedAmount));

  return {
    supplyType,
    isGstApplicable,
    lines: computedLines,
    hsnSummary: Array.from(hsnMap.values()),
    subTotalTaxable,
    totalLineDiscount,
    invoiceDiscountTotal,
    additionalChargesTaxable,
    additionalChargesTax,
    additionalChargesTotal,
    totalTaxableAmount,
    totalCgst,
    totalSgst,
    totalIgst,
    totalCess,
    totalTaxAmount,
    preRoundGrandTotal,
    roundOff,
    grandTotal,
    receivedAmount,
    balanceDue,
    amountInWords: amountToIndianWords(grandTotal),
  };
}

const NON_PAYMENT_DOC_TYPES_STATUS = new Set<DocumentType>([
  'ESTIMATE',
  'SALE_ORDER',
  'DELIVERY_CHALLAN',
]);

export function deriveDocumentStatus(
  documentType: DocumentType,
  grandTotal: number,
  receivedAmount: number,
  options?: { isDraft?: boolean; isConverted?: boolean; isCancelled?: boolean },
): DocumentStatus {
  if (options?.isCancelled) return 'CANCELLED';
  if (options?.isConverted && NON_PAYMENT_DOC_TYPES_STATUS.has(documentType)) return 'CONVERTED';
  if (options?.isDraft) return 'DRAFT';
  if (NON_PAYMENT_DOC_TYPES_STATUS.has(documentType)) return 'UNPAID';
  if (grandTotal <= 0) return 'PAID';
  if (receivedAmount >= grandTotal - 0.005) return 'PAID';
  if (receivedAmount > 0.005) return 'PARTIAL';
  return 'UNPAID';
}

const ONES = [
  '',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen',
];

const TENS = [
  '',
  '',
  'Twenty',
  'Thirty',
  'Forty',
  'Fifty',
  'Sixty',
  'Seventy',
  'Eighty',
  'Ninety',
];

function twoDigitsToWords(n: number): string {
  if (n < 20) return ONES[n];
  const ten = Math.floor(n / 10);
  const one = n % 10;
  return one > 0 ? `${TENS[ten]} ${ONES[one]}` : TENS[ten];
}

function integerToIndianWords(num: number): string {
  if (num === 0) return 'Zero';
  const parts: string[] = [];

  const crore = Math.floor(num / 10000000);
  num %= 10000000;
  const lakh = Math.floor(num / 100000);
  num %= 100000;
  const thousand = Math.floor(num / 1000);
  num %= 1000;
  const hundred = Math.floor(num / 100);
  const remainder = num % 100;

  if (crore > 0) parts.push(`${integerToIndianWords(crore)} Crore`);
  if (lakh > 0) parts.push(`${twoDigitsToWords(lakh)} Lakh`);
  if (thousand > 0) parts.push(`${twoDigitsToWords(thousand)} Thousand`);
  if (hundred > 0) parts.push(`${ONES[hundred]} Hundred`);
  if (remainder > 0) parts.push(twoDigitsToWords(remainder));

  return parts.join(' ').trim();
}

export function amountToIndianWords(amount: number): string {
  const safe = round2(Math.max(0, Number.isFinite(amount) ? amount : 0));
  const rupees = Math.floor(safe);
  const paise = Math.round((safe - rupees) * 100);

  const rupeeWords = integerToIndianWords(rupees);
  if (paise > 0) {
    return `Rupees ${rupeeWords} and ${twoDigitsToWords(paise)} Paise Only`;
  }
  return `Rupees ${rupeeWords} Only`;
}

export function formatInr(amount: number): string {
  const safe = round2(Number.isFinite(amount) ? amount : 0);
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safe);
}

export function buildUpiPaymentUri(params: {
  upiId: string;
  payeeName: string;
  amount: number;
  transactionNote: string;
}): string {
  const upiId = params.upiId.trim();
  if (!upiId) return '';
  const query = new URLSearchParams({
    pa: upiId,
    pn: params.payeeName.trim().slice(0, 50) || 'Merchant',
    am: round2(Math.max(0, params.amount)).toFixed(2),
    cu: 'INR',
    tn: params.transactionNote.trim().slice(0, 60) || 'Invoice Payment',
  });
  return `upi://pay?${query.toString()}`;
}
