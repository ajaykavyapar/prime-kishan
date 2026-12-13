import { describe, expect, it } from 'vitest';
import {
  amountToIndianWords,
  buildUpiPaymentUri,
  calculateDocumentTotals,
  computeGstinCheckDigit,
  deriveDocumentStatus,
  getStateByCode,
  round2,
  validateGstin,
} from '../index.js';

describe('Indian GSTIN & State validation', () => {
  it('validates a real GSTIN with Mod-36 checksum and extracts state/PAN', () => {
    const prefix14 = '27AABCU9603R1Z';
    const check = computeGstinCheckDigit(prefix14);
    const validGstin = `${prefix14}${check}`;
    const res = validateGstin(validGstin);
    expect(res.valid).toBe(true);
    expect(res.stateCode).toBe('27');
    expect(res.stateName).toBe('Maharashtra');
    expect(res.pan).toBe('AABCU9603R');
  });

  it('rejects GSTIN with bad checksum or wrong length', () => {
    const prefix14 = '29ABCDE1234F1Z';
    const check = computeGstinCheckDigit(prefix14);
    const wrongCheck = check === 'A' ? 'B' : 'A';
    expect(validateGstin(`${prefix14}${wrongCheck}`).valid).toBe(false);
    expect(validateGstin('27ABC').valid).toBe(false);
    expect(validateGstin('').valid).toBe(true);
  });

  it('resolves GST state codes', () => {
    expect(getStateByCode('07')?.name).toBe('Delhi');
    expect(getStateByCode('29')?.name).toBe('Karnataka');
    expect(getStateByCode('38')?.isUnionTerritory).toBe(true);
  });
});

describe('GST calculation engine', () => {
  it('computes intra-state CGST + SGST for tax-exclusive items', () => {
    const result = calculateDocumentTotals({
      supplierStateCode: '27',
      supplierRegistrationType: 'REGULAR',
      placeOfSupplyCode: '27',
      invoiceDiscountPercent: 0,
      invoiceDiscountAmount: 0,
      additionalChargesAmount: 0,
      additionalChargesGstRate: 0,
      autoRoundOff: true,
      receivedAmount: 500,
      lines: [
        {
          name: 'Wireless Barcode Scanner',
          hsnSac: '8471',
          quantity: 2,
          unit: 'PCS',
          unitPrice: 1000,
          taxIncluded: false,
          discountPercent: 10,
          discountAmount: 0,
          gstRate: 18,
          cessRate: 0,
        },
      ],
    });

    expect(result.supplyType).toBe('INTRA_STATE');
    expect(result.subTotalTaxable).toBe(1800);
    expect(result.totalLineDiscount).toBe(200);
    expect(result.totalCgst).toBe(162);
    expect(result.totalSgst).toBe(162);
    expect(result.totalIgst).toBe(0);
    expect(result.totalTaxAmount).toBe(324);
    expect(result.grandTotal).toBe(2124);
    expect(result.balanceDue).toBe(1624);
    expect(result.hsnSummary).toHaveLength(1);
    expect(result.hsnSummary[0].hsnSac).toBe('8471');
  });

  it('computes inter-state IGST accurately for tax-inclusive items without 1-paisa drift', () => {
    const result = calculateDocumentTotals({
      supplierStateCode: '27',
      supplierRegistrationType: 'REGULAR',
      placeOfSupplyCode: '29',
      invoiceDiscountPercent: 0,
      invoiceDiscountAmount: 0,
      additionalChargesAmount: 100,
      additionalChargesGstRate: 18,
      autoRoundOff: false,
      receivedAmount: 0,
      lines: [
        {
          name: 'Annual Cloud Support',
          hsnSac: '998314',
          quantity: 1,
          unit: 'SVC',
          unitPrice: 1180,
          taxIncluded: true,
          discountPercent: 0,
          discountAmount: 0,
          gstRate: 18,
          cessRate: 0,
        },
      ],
    });

    expect(result.supplyType).toBe('INTER_STATE');
    expect(result.lines[0].taxableAmount).toBe(1000);
    expect(result.lines[0].igstAmount).toBe(180);
    expect(result.lines[0].lineTotal).toBe(1180);
    expect(result.additionalChargesTaxable).toBe(100);
    expect(result.additionalChargesTax).toBe(18);
    expect(result.totalIgst).toBe(198);
    expect(result.grandTotal).toBe(1298);
  });

  it('charges zero GST for COMPOSITION and UNREGISTERED suppliers', () => {
    const result = calculateDocumentTotals({
      supplierStateCode: '07',
      supplierRegistrationType: 'COMPOSITION',
      placeOfSupplyCode: '07',
      invoiceDiscountPercent: 0,
      invoiceDiscountAmount: 0,
      additionalChargesAmount: 0,
      additionalChargesGstRate: 0,
      autoRoundOff: true,
      receivedAmount: 1000,
      lines: [
        {
          name: 'Stationery Pack',
          hsnSac: '4820',
          quantity: 5,
          unit: 'PKT',
          unitPrice: 200,
          taxIncluded: false,
          discountPercent: 0,
          discountAmount: 0,
          gstRate: 12,
          cessRate: 0,
        },
      ],
    });

    expect(result.isGstApplicable).toBe(false);
    expect(result.totalTaxAmount).toBe(0);
    expect(result.grandTotal).toBe(1000);
    expect(result.balanceDue).toBe(0);
  });

  it('aggregates HSN rows and supports auto round-off', () => {
    const result = calculateDocumentTotals({
      supplierStateCode: '24',
      supplierRegistrationType: 'REGULAR',
      placeOfSupplyCode: '24',
      invoiceDiscountPercent: 0,
      invoiceDiscountAmount: 0,
      additionalChargesAmount: 0,
      additionalChargesGstRate: 0,
      autoRoundOff: true,
      receivedAmount: 0,
      lines: [
        {
          name: 'Item A',
          hsnSac: '8517',
          quantity: 1,
          unit: 'PCS',
          unitPrice: 100.3,
          taxIncluded: false,
          discountPercent: 0,
          discountAmount: 0,
          gstRate: 18,
          cessRate: 0,
        },
        {
          name: 'Item B',
          hsnSac: '8517',
          quantity: 2,
          unit: 'PCS',
          unitPrice: 50,
          taxIncluded: false,
          discountPercent: 0,
          discountAmount: 0,
          gstRate: 18,
          cessRate: 0,
        },
      ],
    });

    expect(result.hsnSummary).toHaveLength(1);
    expect(result.hsnSummary[0].quantity).toBe(3);
    expect(result.hsnSummary[0].taxableAmount).toBe(200.3);
    expect(Math.abs(result.roundOff)).toBeLessThanOrEqual(0.5);
    expect(Number.isInteger(result.grandTotal)).toBe(true);
  });
});

describe('Indian Words, Status, and UPI helpers', () => {
  it('formats Indian Rupees in Lakhs and Crores with Paise', () => {
    expect(amountToIndianWords(0)).toBe('Rupees Zero Only');
    expect(amountToIndianWords(125430.5)).toBe(
      'Rupees One Lakh Twenty Five Thousand Four Hundred Thirty and Fifty Paise Only',
    );
    expect(amountToIndianWords(20500000)).toBe('Rupees Two Crore Five Lakh Only');
  });

  it('derives invoice and estimate status accurately', () => {
    expect(deriveDocumentStatus('TAX_INVOICE', 1000, 0)).toBe('UNPAID');
    expect(deriveDocumentStatus('TAX_INVOICE', 1000, 400)).toBe('PARTIAL');
    expect(deriveDocumentStatus('TAX_INVOICE', 1000, 1000)).toBe('PAID');
    expect(deriveDocumentStatus('ESTIMATE', 1000, 0, { isConverted: true })).toBe('CONVERTED');
    expect(deriveDocumentStatus('ESTIMATE', 1000, 0)).toBe('UNPAID');
    expect(deriveDocumentStatus('SALE_ORDER', 1000, 200)).toBe('UNPAID');
    expect(deriveDocumentStatus('DELIVERY_CHALLAN', 1000, 1000)).toBe('UNPAID');
  });

  it('rounds half-up without floating point drift', () => {
    expect(round2(1000.005)).toBe(1000.01);
    expect(round2(-1000.005)).toBe(-1000.01);
    expect(round2(12.344)).toBe(12.34);
  });

  it('builds valid UPI URI', () => {
    const uri = buildUpiPaymentUri({
      upiId: 'merchant@upi',
      payeeName: 'Shree Ganesh Traders',
      amount: 1499.5,
      transactionNote: 'INV-001',
    });
    expect(uri).toContain('upi://pay?');
    expect(uri).toContain('pa=merchant%40upi');
    expect(uri).toContain('am=1499.50');
    expect(uri).toContain('cu=INR');
  });
});
