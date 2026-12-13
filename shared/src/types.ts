export type GstRegistrationType = 'REGULAR' | 'COMPOSITION' | 'UNREGISTERED';

export type DocumentType =
  | 'TAX_INVOICE'
  | 'ESTIMATE'
  | 'SALE_ORDER'
  | 'DELIVERY_CHALLAN'
  | 'CREDIT_NOTE'
  | 'DEBIT_NOTE'
  | 'PURCHASE_BILL';

export type DocumentStatus = 'DRAFT' | 'UNPAID' | 'PARTIAL' | 'PAID' | 'CONVERTED' | 'CANCELLED';

export type SaleMode = 'CREDIT' | 'CASH';

export type PaymentMode = 'CASH' | 'UPI' | 'BANK_TRANSFER' | 'CHEQUE' | 'CARD';

export type PrintTemplate =
  | 'A4_CLASSIC'
  | 'A4_TALLY'
  | 'A4_MODERN'
  | 'A4_FRENCH_ELITE'
  | 'A5_HALF'
  | 'THERMAL_80MM'
  | 'THERMAL_58MM';

export type PrintCopyType =
  | 'ORIGINAL FOR RECIPIENT'
  | 'DUPLICATE FOR TRANSPORTER'
  | 'TRIPLICATE FOR SUPPLIER';

export type SupplyType = 'INTRA_STATE' | 'INTER_STATE';

export type ItemType = 'PRODUCT' | 'SERVICE';

export type PartyType = 'CUSTOMER' | 'SUPPLIER' | 'BOTH';

export type VoucherType = 'PAYMENT_IN' | 'PAYMENT_OUT';

export type ChequeStatus = 'PENDING' | 'DEPOSITED' | 'CLEARED' | 'BOUNCED';

export interface User {
  id: string;
  email: string;
  name: string;
  createdAt: string;
}

export interface Business {
  id: string;
  userId: string;
  name: string;
  legalName: string;
  gstin: string;
  pan: string;
  registrationType: GstRegistrationType;
  stateCode: string;
  stateName: string;
  address: string;
  city: string;
  pincode: string;
  phone: string;
  email: string;
  website: string;
  bankName: string;
  bankAccountNo: string;
  bankIfsc: string;
  bankBranch: string;
  upiId: string;
  invoicePrefix: string;
  nextInvoiceNumber: number;
  estimatePrefix: string;
  nextEstimateNumber: number;
  saleOrderPrefix: string;
  nextSaleOrderNumber: number;
  challanPrefix: string;
  nextChallanNumber: number;
  creditNotePrefix: string;
  nextCreditNoteNumber: number;
  debitNotePrefix: string;
  nextDebitNoteNumber: number;
  purchasePrefix: string;
  nextPurchaseNumber: number;
  defaultPrintTemplate: PrintTemplate;
  brandColor: string;
  logoDataUrl: string;
  signatureDataUrl: string;
  termsAndConditions: string;
  signatoryLabel: string;
  enableBatchExpiry: boolean;
  enableMrpColumn: boolean;
  showPartyBalanceOnPrint: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Party {
  id: string;
  businessId: string;
  name: string;
  partyType: PartyType;
  phone: string;
  email: string;
  gstin: string;
  pan: string;
  stateCode: string;
  stateName: string;
  billingAddress: string;
  shippingAddress: string;
  openingBalance: number;
  creditLimit: number;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface Item {
  id: string;
  businessId: string;
  name: string;
  itemType: ItemType;
  sku: string;
  hsnSac: string;
  unit: string;
  salePrice: number;
  purchasePrice: number;
  wholesalePrice: number;
  mrp: number;
  batchNo: string;
  expiryDate: string;
  taxIncluded: boolean;
  gstRate: number;
  cessRate: number;
  stockQty: number;
  lowStockAlert: number;
  location: string;
  description: string;
  createdAt: string;
  updatedAt: string;
}

export interface StockAdjustment {
  id: string;
  businessId: string;
  itemId: string;
  adjustmentType: 'ADD' | 'REDUCE';
  quantity: number;
  unitPrice: number;
  adjustmentDate: string;
  reason: string;
  createdAt: string;
}

export interface CashAdjustment {
  id: string;
  businessId: string;
  adjustmentType: 'ADD' | 'REDUCE';
  amount: number;
  adjustmentDate: string;
  description: string;
  createdAt: string;
}

export interface BankAccount {
  id: string;
  businessId: string;
  accountName: string;
  bankName: string;
  accountNumber: string;
  ifscCode: string;
  upiId: string;
  openingBalance: number;
  currentBalance: number;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ChequeRecord {
  id: string;
  businessId: string;
  direction: 'RECEIVED' | 'ISSUED';
  chequeNumber: string;
  chequeDate: string;
  partyName: string;
  bankName: string;
  amount: number;
  status: ChequeStatus;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface LoanAccount {
  id: string;
  businessId: string;
  accountName: string;
  lenderName: string;
  principalAmount: number;
  interestRate: number;
  paidAmount: number;
  currentBalance: number;
  startDate: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface ExpenseRecord {
  id: string;
  businessId: string;
  expenseNumber: string;
  category: string;
  expenseDate: string;
  partyName: string;
  paymentMode: PaymentMode;
  amount: number;
  gstRate: number;
  gstAmount: number;
  totalAmount: number;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface OtherIncomeRecord {
  id: string;
  businessId: string;
  incomeNumber: string;
  category: string;
  incomeDate: string;
  partyName: string;
  paymentMode: PaymentMode;
  amount: number;
  notes: string;
  createdAt: string;
}

export interface PartyPaymentVoucher {
  id: string;
  businessId: string;
  voucherType: VoucherType;
  receiptNumber: string;
  partyId: string | null;
  partyName: string;
  paymentDate: string;
  paymentMode: PaymentMode;
  amount: number;
  referenceNo: string;
  linkedDocumentId: string | null;
  linkedDocumentNumber: string;
  notes: string;
  createdAt: string;
}

export interface DocumentLineInput {
  id?: string;
  itemId?: string | null;
  name: string;
  description?: string;
  hsnSac?: string;
  batchNo?: string;
  expiryDate?: string;
  mrp?: number;
  quantity: number;
  unit: string;
  unitPrice: number;
  salePrice?: number;
  taxIncluded: boolean;
  discountPercent: number;
  discountAmount: number;
  gstRate: number;
  cessRate: number;
}

export interface ComputedDocumentLine extends DocumentLineInput {
  sortOrder: number;
  grossAmount: number;
  discountTotal: number;
  taxableAmount: number;
  effectiveGstRate: number;
  cgstRate: number;
  cgstAmount: number;
  sgstRate: number;
  sgstAmount: number;
  igstRate: number;
  igstAmount: number;
  cessAmount: number;
  totalTaxAmount: number;
  lineTotal: number;
}

export interface HsnSummaryRow {
  hsnSac: string;
  gstRate: number;
  cessRate: number;
  quantity: number;
  taxableAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  cessAmount: number;
  totalTaxAmount: number;
}

export interface DocumentCalculationInput {
  supplierStateCode: string;
  supplierRegistrationType: GstRegistrationType;
  placeOfSupplyCode: string;
  lines: DocumentLineInput[];
  invoiceDiscountPercent: number;
  invoiceDiscountAmount: number;
  additionalChargesLabel?: string;
  additionalChargesAmount: number;
  additionalChargesGstRate: number;
  autoRoundOff: boolean;
  receivedAmount: number;
}

export interface DocumentCalculationResult {
  supplyType: SupplyType;
  isGstApplicable: boolean;
  lines: ComputedDocumentLine[];
  hsnSummary: HsnSummaryRow[];
  subTotalTaxable: number;
  totalLineDiscount: number;
  invoiceDiscountTotal: number;
  additionalChargesTaxable: number;
  additionalChargesTax: number;
  additionalChargesTotal: number;
  totalTaxableAmount: number;
  totalCgst: number;
  totalSgst: number;
  totalIgst: number;
  totalCess: number;
  totalTaxAmount: number;
  preRoundGrandTotal: number;
  roundOff: number;
  grandTotal: number;
  receivedAmount: number;
  balanceDue: number;
  amountInWords: string;
}

export interface PaymentRecord {
  id: string;
  businessId: string;
  documentId: string;
  amount: number;
  paymentDate: string;
  paymentMode: PaymentMode;
  referenceNo: string;
  notes: string;
  createdAt: string;
}

export interface BillingDocument {
  id: string;
  businessId: string;
  documentType: DocumentType;
  saleMode: SaleMode;
  documentNumber: string;
  issueDate: string;
  dueDate: string;
  validUntil: string;
  partyId: string | null;
  partyName: string;
  partyPhone: string;
  partyEmail: string;
  partyGstin: string;
  partyBillingAddress: string;
  partyShippingAddress: string;
  placeOfSupplyCode: string;
  placeOfSupplyName: string;
  supplyType: SupplyType;
  reverseCharge: boolean;
  poNumber: string;
  ewayBillNumber: string;
  vehicleNumber: string;
  referenceDocumentId: string | null;
  referenceDocumentNumber: string;
  referenceDocumentDate: string;
  reason: string;
  convertedToDocumentId: string | null;
  convertedToDocumentNumber: string;
  status: DocumentStatus;
  paymentMode: PaymentMode;
  invoiceDiscountPercent: number;
  invoiceDiscountAmount: number;
  additionalChargesLabel: string;
  additionalChargesAmount: number;
  additionalChargesGstRate: number;
  autoRoundOff: boolean;
  subTotalTaxable: number;
  totalDiscount: number;
  totalCgst: number;
  totalSgst: number;
  totalIgst: number;
  totalCess: number;
  totalTaxAmount: number;
  roundOff: number;
  grandTotal: number;
  receivedAmount: number;
  balanceDue: number;
  amountInWords: string;
  notes: string;
  termsAndConditions: string;
  attachmentName?: string;
  attachmentDataUrl?: string;
  lines: ComputedDocumentLine[];
  hsnSummary: HsnSummaryRow[];
  payments?: PaymentRecord[];
  createdAt: string;
  updatedAt: string;
}

export interface DashboardSummary {
  totalTaxInvoices: number;
  totalEstimates: number;
  totalSaleOrders: number;
  totalChallans: number;
  totalCreditNotes: number;
  totalDebitNotes: number;
  totalPurchases: number;
  grossSalesAmount: number;
  netSalesAmount: number;
  totalPurchasesAmount: number;
  totalExpensesAmount: number;
  totalOtherIncomeAmount: number;
  totalGstCollected: number;
  totalInputGst: number;
  totalCgstCollected: number;
  totalSgstCollected: number;
  totalIgstCollected: number;
  totalReceivedAmount: number;
  totalReceivableBalance: number;
  totalPayableBalance: number;
  cashInHand: number;
  totalBankBalance: number;
  totalLoanBalance: number;
  pendingChequesCount: number;
  totalStockValue: number;
  lowStockCount: number;
  openEstimatesValue: number;
  monthlySales: Array<{
    month: string;
    sales: number;
    purchases: number;
    tax: number;
    count: number;
  }>;
  recentDocuments: BillingDocument[];
}
