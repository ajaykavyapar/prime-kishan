import { z } from 'zod';
import { getStateByCode, validateGstin } from './indian-states.js';

const gstinSchema = z
  .string()
  .trim()
  .max(15)
  .default('')
  .refine((val) => !val || validateGstin(val).valid, {
    message: 'Invalid 15-character GSTIN format or checksum',
  });

const validStateCodeSchema = z
  .string()
  .trim()
  .length(2, 'State code must be 2 digits')
  .refine((code) => Boolean(getStateByCode(code)), {
    message: 'Invalid Indian state code',
  });

function isSafeDataUrl(val: string, allowedPrefixes: string[]): boolean {
  if (!val) return true;
  const lower = val.toLowerCase();
  return allowedPrefixes.some((prefix) => lower.startsWith(prefix));
}

const IMAGE_DATA_URL_PREFIXES = ['data:image/'];
const ATTACHMENT_DATA_URL_PREFIXES = [
  'data:image/',
  'data:application/pdf',
  'data:application/json',
  'data:text/',
];

export const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80),
  email: z.string().trim().email('Valid email is required').max(120),
  password: z.string().min(6, 'Password must be at least 6 characters').max(128),
  businessName: z.string().trim().min(2).max(120).optional(),
  stateCode: validStateCodeSchema.optional(),
});

export const loginSchema = z.object({
  email: z.string().trim().email('Valid email is required'),
  password: z.string().min(1, 'Password is required'),
});

export const businessInputSchema = z.object({
  name: z.string().trim().min(2, 'Business name is required').max(120),
  legalName: z.string().trim().max(150).default(''),
  gstin: gstinSchema,
  pan: z.string().trim().max(10).default(''),
  registrationType: z.enum(['REGULAR', 'COMPOSITION', 'UNREGISTERED']).default('REGULAR'),
  stateCode: validStateCodeSchema.default('27'),
  address: z.string().trim().max(300).default(''),
  city: z.string().trim().max(80).default(''),
  pincode: z.string().trim().max(10).default(''),
  phone: z.string().trim().max(20).default(''),
  email: z.string().trim().max(120).default(''),
  website: z.string().trim().max(150).default(''),
  bankName: z.string().trim().max(100).default(''),
  bankAccountNo: z.string().trim().max(40).default(''),
  bankIfsc: z.string().trim().max(15).default(''),
  bankBranch: z.string().trim().max(100).default(''),
  upiId: z.string().trim().max(100).default(''),
  invoicePrefix: z.string().trim().min(1).max(16).default('INV-'),
  nextInvoiceNumber: z.number().int().min(1).default(1),
  estimatePrefix: z.string().trim().min(1).max(16).default('EST-'),
  nextEstimateNumber: z.number().int().min(1).default(1),
  saleOrderPrefix: z.string().trim().min(1).max(16).default('SO-'),
  nextSaleOrderNumber: z.number().int().min(1).default(1),
  challanPrefix: z.string().trim().min(1).max(16).default('DC-'),
  nextChallanNumber: z.number().int().min(1).default(1),
  creditNotePrefix: z.string().trim().min(1).max(16).default('CN-'),
  nextCreditNoteNumber: z.number().int().min(1).default(1),
  debitNotePrefix: z.string().trim().min(1).max(16).default('DN-'),
  nextDebitNoteNumber: z.number().int().min(1).default(1),
  purchasePrefix: z.string().trim().min(1).max(16).default('PUR-'),
  nextPurchaseNumber: z.number().int().min(1).default(1),
  defaultPrintTemplate: z
    .enum([
      'A4_CLASSIC',
      'A4_TALLY',
      'A4_MODERN',
      'A4_FRENCH_ELITE',
      'A5_HALF',
      'THERMAL_80MM',
      'THERMAL_58MM',
    ])
    .default('A4_CLASSIC'),
  brandColor: z.string().trim().max(20).default('#1e40af'),
  logoDataUrl: z
    .string()
    .max(400000)
    .default('')
    .refine((val) => isSafeDataUrl(val, IMAGE_DATA_URL_PREFIXES), {
      message: 'Logo must be a valid image data URL',
    }),
  signatureDataUrl: z
    .string()
    .max(400000)
    .default('')
    .refine((val) => isSafeDataUrl(val, IMAGE_DATA_URL_PREFIXES), {
      message: 'Signature must be a valid image data URL',
    }),
  termsAndConditions: z
    .string()
    .trim()
    .max(1000)
    .default('1. Goods once sold will not be taken back.\n2. Subject to local jurisdiction.'),
  signatoryLabel: z.string().trim().max(80).default('Authorized Signatory'),
  enableBatchExpiry: z.boolean().default(false),
  enableMrpColumn: z.boolean().default(false),
  showPartyBalanceOnPrint: z.boolean().default(true),
});

export const partyInputSchema = z.object({
  name: z.string().trim().min(1, 'Party name is required').max(120),
  partyType: z.enum(['CUSTOMER', 'SUPPLIER', 'BOTH']).default('CUSTOMER'),
  phone: z.string().trim().max(20).default(''),
  email: z.string().trim().max(120).default(''),
  gstin: gstinSchema,
  pan: z.string().trim().max(10).default(''),
  stateCode: validStateCodeSchema.default('27'),
  billingAddress: z.string().trim().max(300).default(''),
  shippingAddress: z.string().trim().max(300).default(''),
  openingBalance: z.number().default(0),
  creditLimit: z.number().min(0).default(0),
  notes: z.string().trim().max(500).default(''),
});

export const itemInputSchema = z.object({
  name: z.string().trim().min(1, 'Item name is required').max(150),
  itemType: z.enum(['PRODUCT', 'SERVICE']).default('PRODUCT'),
  sku: z.string().trim().max(50).default(''),
  hsnSac: z.string().trim().max(16).default(''),
  unit: z.string().trim().min(1).max(16).default('PCS'),
  salePrice: z.number().min(0).default(0),
  purchasePrice: z.number().min(0).default(0),
  wholesalePrice: z.number().min(0).default(0),
  mrp: z.number().min(0).default(0),
  batchNo: z.string().trim().max(50).default(''),
  expiryDate: z.string().trim().max(20).default(''),
  taxIncluded: z.boolean().default(false),
  gstRate: z.number().min(0).max(100).default(18),
  cessRate: z.number().min(0).max(100).default(0),
  stockQty: z.number().default(0),
  lowStockAlert: z.number().min(0).default(5),
  location: z.string().trim().max(80).default(''),
  description: z.string().trim().max(500).default(''),
});

export const stockAdjustmentInputSchema = z.object({
  adjustmentType: z.enum(['ADD', 'REDUCE']),
  quantity: z.number().positive('Quantity must be greater than zero'),
  unitPrice: z.number().min(0).default(0),
  adjustmentDate: z.string().trim().min(8).max(20),
  reason: z.string().trim().max(200).default('Stock adjustment'),
});

export const cashAdjustmentInputSchema = z.object({
  adjustmentType: z.enum(['ADD', 'REDUCE']),
  amount: z.number().positive('Amount must be greater than zero'),
  adjustmentDate: z.string().trim().min(8).max(20),
  description: z.string().trim().max(200).default('Cash adjustment'),
});

export const bankAccountInputSchema = z.object({
  accountName: z.string().trim().min(1, 'Account display name is required').max(100),
  bankName: z.string().trim().max(100).default(''),
  accountNumber: z.string().trim().max(40).default(''),
  ifscCode: z.string().trim().max(15).default(''),
  upiId: z.string().trim().max(100).default(''),
  openingBalance: z.number().default(0),
  isDefault: z.boolean().default(false),
});

export const chequeInputSchema = z.object({
  direction: z.enum(['RECEIVED', 'ISSUED']).default('RECEIVED'),
  chequeNumber: z.string().trim().min(1, 'Cheque number is required').max(40),
  chequeDate: z.string().trim().min(8).max(20),
  partyName: z.string().trim().min(1, 'Party name is required').max(120),
  bankName: z.string().trim().max(100).default(''),
  amount: z.number().positive('Amount must be positive'),
  status: z.enum(['PENDING', 'DEPOSITED', 'CLEARED', 'BOUNCED']).default('PENDING'),
  notes: z.string().trim().max(300).default(''),
});

export const loanAccountInputSchema = z.object({
  accountName: z.string().trim().min(1, 'Loan name is required').max(120),
  lenderName: z.string().trim().max(120).default(''),
  principalAmount: z.number().positive('Principal must be positive'),
  interestRate: z.number().min(0).max(100).default(0),
  paidAmount: z.number().min(0).default(0),
  startDate: z.string().trim().min(8).max(20),
  notes: z.string().trim().max(300).default(''),
});

export const expenseInputSchema = z.object({
  expenseNumber: z.string().trim().max(40).optional(),
  category: z.string().trim().min(1, 'Category is required').max(80),
  expenseDate: z.string().trim().min(8).max(20),
  partyName: z.string().trim().max(120).default(''),
  paymentMode: z.enum(['CASH', 'UPI', 'BANK_TRANSFER', 'CHEQUE', 'CARD']).default('CASH'),
  amount: z.number().positive('Expense amount must be greater than zero'),
  gstRate: z.number().min(0).max(100).default(0),
  notes: z.string().trim().max(300).default(''),
});

export const otherIncomeInputSchema = z.object({
  incomeNumber: z.string().trim().max(40).optional(),
  category: z.string().trim().min(1, 'Category is required').max(80),
  incomeDate: z.string().trim().min(8).max(20),
  partyName: z.string().trim().max(120).default(''),
  paymentMode: z.enum(['CASH', 'UPI', 'BANK_TRANSFER', 'CHEQUE', 'CARD']).default('UPI'),
  amount: z.number().positive('Amount must be greater than zero'),
  notes: z.string().trim().max(300).default(''),
});

export const partyPaymentVoucherInputSchema = z.object({
  voucherType: z.enum(['PAYMENT_IN', 'PAYMENT_OUT']),
  receiptNumber: z.string().trim().max(40).optional(),
  partyId: z.string().nullable().optional(),
  partyName: z.string().trim().min(1, 'Party name is required').max(120),
  paymentDate: z.string().trim().min(8).max(20),
  paymentMode: z.enum(['CASH', 'UPI', 'BANK_TRANSFER', 'CHEQUE', 'CARD']).default('CASH'),
  amount: z.number().positive('Payment amount must be greater than zero'),
  referenceNo: z.string().trim().max(80).default(''),
  linkedDocumentId: z.string().nullable().optional(),
  notes: z.string().trim().max(300).default(''),
});

export const documentLineInputSchema = z.object({
  id: z.string().optional(),
  itemId: z.string().nullable().optional(),
  name: z.string().trim().min(1, 'Line item name is required').max(150),
  description: z.string().trim().max(300).default(''),
  hsnSac: z.string().trim().max(16).default(''),
  batchNo: z.string().trim().max(50).default(''),
  expiryDate: z.string().trim().max(20).default(''),
  mrp: z.number().min(0).default(0),
  quantity: z.number().positive('Quantity must be greater than zero'),
  unit: z.string().trim().min(1).max(16).default('PCS'),
  unitPrice: z.number().min(0, 'Unit price cannot be negative'),
  salePrice: z.number().min(0).optional(),
  taxIncluded: z.boolean().default(false),
  discountPercent: z.number().min(0).max(100).default(0),
  discountAmount: z.number().min(0).default(0),
  gstRate: z.number().min(0).max(100).default(18),
  cessRate: z.number().min(0).max(100).default(0),
});

export const documentInputSchema = z.object({
  documentType: z.enum([
    'TAX_INVOICE',
    'ESTIMATE',
    'SALE_ORDER',
    'DELIVERY_CHALLAN',
    'CREDIT_NOTE',
    'DEBIT_NOTE',
    'PURCHASE_BILL',
  ]),
  saleMode: z.enum(['CREDIT', 'CASH']).default('CREDIT'),
  documentNumber: z.string().trim().max(40).optional(),
  issueDate: z.string().trim().min(8).max(20),
  dueDate: z.string().trim().max(20).default(''),
  validUntil: z.string().trim().max(20).default(''),
  partyId: z.string().nullable().optional(),
  partyName: z.string().trim().min(1, 'Customer / Party name is required').max(120),
  partyPhone: z.string().trim().max(20).default(''),
  partyEmail: z.string().trim().max(120).default(''),
  partyGstin: gstinSchema,
  partyBillingAddress: z.string().trim().max(300).default(''),
  partyShippingAddress: z.string().trim().max(300).default(''),
  placeOfSupplyCode: validStateCodeSchema,
  reverseCharge: z.boolean().default(false),
  poNumber: z.string().trim().max(50).default(''),
  ewayBillNumber: z.string().trim().max(50).default(''),
  vehicleNumber: z.string().trim().max(30).default(''),
  referenceDocumentId: z.string().nullable().optional(),
  referenceDocumentNumber: z.string().trim().max(40).default(''),
  referenceDocumentDate: z.string().trim().max(20).default(''),
  reason: z.string().trim().max(300).default(''),
  isDraft: z.boolean().default(false),
  paymentMode: z.enum(['CASH', 'UPI', 'BANK_TRANSFER', 'CHEQUE', 'CARD']).default('UPI'),
  invoiceDiscountPercent: z.number().min(0).max(100).default(0),
  invoiceDiscountAmount: z.number().min(0).default(0),
  additionalChargesLabel: z.string().trim().max(80).default('Shipping & Handling'),
  additionalChargesAmount: z.number().min(0).default(0),
  additionalChargesGstRate: z.number().min(0).max(100).default(0),
  autoRoundOff: z.boolean().default(true),
  receivedAmount: z.number().min(0).default(0),
  notes: z.string().trim().max(1000).default(''),
  termsAndConditions: z.string().trim().max(1000).default(''),
  attachmentName: z.string().trim().max(180).default(''),
  attachmentDataUrl: z
    .string()
    .max(3200000)
    .default('')
    .refine((val) => isSafeDataUrl(val, ATTACHMENT_DATA_URL_PREFIXES), {
      message: 'Attachment must be a valid image, PDF, JSON, or text data URL',
    }),
  autoCreateParty: z.boolean().default(false),
  autoAddItemsToInventory: z.boolean().default(false),
  lines: z.array(documentLineInputSchema).min(1, 'At least one item line is required'),
});

export const paymentInputSchema = z.object({
  amount: z.number().positive('Payment amount must be greater than zero'),
  paymentDate: z.string().trim().min(8).max(20),
  paymentMode: z.enum(['CASH', 'UPI', 'BANK_TRANSFER', 'CHEQUE', 'CARD']).default('UPI'),
  referenceNo: z.string().trim().max(80).default(''),
  notes: z.string().trim().max(300).default(''),
});
