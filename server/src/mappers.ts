import type {
  BankAccount,
  BillingDocument,
  Business,
  CashAdjustment,
  ChequeRecord,
  ChequeStatus,
  ComputedDocumentLine,
  DocumentStatus,
  DocumentType,
  ExpenseRecord,
  GstRegistrationType,
  HsnSummaryRow,
  Item,
  ItemType,
  LoanAccount,
  OtherIncomeRecord,
  Party,
  PartyPaymentVoucher,
  PartyType,
  PaymentMode,
  PaymentRecord,
  PrintTemplate,
  SaleMode,
  StockAdjustment,
  SupplyType,
  VoucherType,
} from '../../shared/src/index.js';

type Row = Record<string, unknown>;

export function mapBusinessRow(r: Row): Business {
  return {
    id: String(r.id),
    userId: String(r.user_id),
    name: String(r.name),
    legalName: String(r.legal_name ?? ''),
    gstin: String(r.gstin ?? ''),
    pan: String(r.pan ?? ''),
    registrationType: String(r.registration_type ?? 'REGULAR') as GstRegistrationType,
    stateCode: String(r.state_code ?? '27'),
    stateName: String(r.state_name ?? 'Maharashtra'),
    address: String(r.address ?? ''),
    city: String(r.city ?? ''),
    pincode: String(r.pincode ?? ''),
    phone: String(r.phone ?? ''),
    email: String(r.email ?? ''),
    website: String(r.website ?? ''),
    bankName: String(r.bank_name ?? ''),
    bankAccountNo: String(r.bank_account_no ?? ''),
    bankIfsc: String(r.bank_ifsc ?? ''),
    bankBranch: String(r.bank_branch ?? ''),
    upiId: String(r.upi_id ?? ''),
    invoicePrefix: String(r.invoice_prefix ?? 'INV-'),
    nextInvoiceNumber: Number(r.next_invoice_number ?? 1),
    estimatePrefix: String(r.estimate_prefix ?? 'EST-'),
    nextEstimateNumber: Number(r.next_estimate_number ?? 1),
    saleOrderPrefix: String(r.sale_order_prefix ?? 'SO-'),
    nextSaleOrderNumber: Number(r.next_sale_order_number ?? 1),
    challanPrefix: String(r.challan_prefix ?? 'DC-'),
    nextChallanNumber: Number(r.next_challan_number ?? 1),
    creditNotePrefix: String(r.credit_note_prefix ?? 'CN-'),
    nextCreditNoteNumber: Number(r.next_credit_note_number ?? 1),
    debitNotePrefix: String(r.debit_note_prefix ?? 'DN-'),
    nextDebitNoteNumber: Number(r.next_debit_note_number ?? 1),
    purchasePrefix: String(r.purchase_prefix ?? 'PUR-'),
    nextPurchaseNumber: Number(r.next_purchase_number ?? 1),
    defaultPrintTemplate: String(r.default_print_template ?? 'A4_CLASSIC') as PrintTemplate,
    brandColor: String(r.brand_color ?? '#1e40af'),
    logoDataUrl: String(r.logo_data_url ?? ''),
    signatureDataUrl: String(r.signature_data_url ?? ''),
    termsAndConditions: String(r.terms_and_conditions ?? ''),
    signatoryLabel: String(r.signatory_label ?? 'Authorized Signatory'),
    enableBatchExpiry: Boolean(Number(r.enable_batch_expiry ?? 0)),
    enableMrpColumn: Boolean(Number(r.enable_mrp_column ?? 0)),
    showPartyBalanceOnPrint: Boolean(Number(r.show_party_balance_on_print ?? 1)),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

export function mapPartyRow(r: Row): Party {
  return {
    id: String(r.id),
    businessId: String(r.business_id),
    name: String(r.name),
    partyType: String(r.party_type ?? 'CUSTOMER') as PartyType,
    phone: String(r.phone ?? ''),
    email: String(r.email ?? ''),
    gstin: String(r.gstin ?? ''),
    pan: String(r.pan ?? ''),
    stateCode: String(r.state_code ?? '27'),
    stateName: String(r.state_name ?? 'Maharashtra'),
    billingAddress: String(r.billing_address ?? ''),
    shippingAddress: String(r.shipping_address ?? ''),
    openingBalance: Number(r.opening_balance ?? 0),
    creditLimit: Number(r.credit_limit ?? 0),
    notes: String(r.notes ?? ''),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

export function mapItemRow(r: Row): Item {
  return {
    id: String(r.id),
    businessId: String(r.business_id),
    name: String(r.name),
    itemType: String(r.item_type ?? 'PRODUCT') as ItemType,
    sku: String(r.sku ?? ''),
    hsnSac: String(r.hsn_sac ?? ''),
    unit: String(r.unit ?? 'PCS'),
    salePrice: Number(r.sale_price ?? 0),
    purchasePrice: Number(r.purchase_price ?? 0),
    wholesalePrice: Number(r.wholesale_price ?? 0),
    mrp: Number(r.mrp ?? 0),
    batchNo: String(r.batch_no ?? ''),
    expiryDate: String(r.expiry_date ?? ''),
    taxIncluded: Boolean(Number(r.tax_included ?? 0)),
    gstRate: Number(r.gst_rate ?? 18),
    cessRate: Number(r.cess_rate ?? 0),
    stockQty: Number(r.stock_qty ?? 0),
    lowStockAlert: Number(r.low_stock_alert ?? 5),
    location: String(r.location ?? ''),
    description: String(r.description ?? ''),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

export function mapStockAdjustmentRow(r: Row): StockAdjustment {
  return {
    id: String(r.id),
    businessId: String(r.business_id),
    itemId: String(r.item_id),
    adjustmentType: String(r.adjustment_type) as 'ADD' | 'REDUCE',
    quantity: Number(r.quantity ?? 0),
    unitPrice: Number(r.unit_price ?? 0),
    adjustmentDate: String(r.adjustment_date),
    reason: String(r.reason ?? ''),
    createdAt: String(r.created_at),
  };
}

export function mapCashAdjustmentRow(r: Row): CashAdjustment {
  return {
    id: String(r.id),
    businessId: String(r.business_id),
    adjustmentType: String(r.adjustment_type) as 'ADD' | 'REDUCE',
    amount: Number(r.amount ?? 0),
    adjustmentDate: String(r.adjustment_date),
    description: String(r.description ?? ''),
    createdAt: String(r.created_at),
  };
}

export function mapBankAccountRow(r: Row, currentBalance?: number): BankAccount {
  const openingBalance = Number(r.opening_balance ?? 0);
  return {
    id: String(r.id),
    businessId: String(r.business_id),
    accountName: String(r.account_name),
    bankName: String(r.bank_name ?? ''),
    accountNumber: String(r.account_number ?? ''),
    ifscCode: String(r.ifsc_code ?? ''),
    upiId: String(r.upi_id ?? ''),
    openingBalance,
    currentBalance: currentBalance ?? openingBalance,
    isDefault: Boolean(Number(r.is_default ?? 0)),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

export function mapChequeRow(r: Row): ChequeRecord {
  return {
    id: String(r.id),
    businessId: String(r.business_id),
    direction: String(r.direction ?? 'RECEIVED') as 'RECEIVED' | 'ISSUED',
    chequeNumber: String(r.cheque_number),
    chequeDate: String(r.cheque_date),
    partyName: String(r.party_name),
    bankName: String(r.bank_name ?? ''),
    amount: Number(r.amount ?? 0),
    status: String(r.status ?? 'PENDING') as ChequeStatus,
    notes: String(r.notes ?? ''),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

export function mapLoanAccountRow(r: Row): LoanAccount {
  const principal = Number(r.principal_amount ?? 0);
  const paid = Number(r.paid_amount ?? 0);
  return {
    id: String(r.id),
    businessId: String(r.business_id),
    accountName: String(r.account_name),
    lenderName: String(r.lender_name ?? ''),
    principalAmount: principal,
    interestRate: Number(r.interest_rate ?? 0),
    paidAmount: paid,
    currentBalance: Math.max(0, principal - paid),
    startDate: String(r.start_date),
    notes: String(r.notes ?? ''),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

export function mapExpenseRow(r: Row): ExpenseRecord {
  return {
    id: String(r.id),
    businessId: String(r.business_id),
    expenseNumber: String(r.expense_number),
    category: String(r.category),
    expenseDate: String(r.expense_date),
    partyName: String(r.party_name ?? ''),
    paymentMode: String(r.payment_mode ?? 'CASH') as PaymentMode,
    amount: Number(r.amount ?? 0),
    gstRate: Number(r.gst_rate ?? 0),
    gstAmount: Number(r.gst_amount ?? 0),
    totalAmount: Number(r.total_amount ?? 0),
    notes: String(r.notes ?? ''),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

export function mapOtherIncomeRow(r: Row): OtherIncomeRecord {
  return {
    id: String(r.id),
    businessId: String(r.business_id),
    incomeNumber: String(r.income_number),
    category: String(r.category),
    incomeDate: String(r.income_date),
    partyName: String(r.party_name ?? ''),
    paymentMode: String(r.payment_mode ?? 'UPI') as PaymentMode,
    amount: Number(r.amount ?? 0),
    notes: String(r.notes ?? ''),
    createdAt: String(r.created_at),
  };
}

export function mapVoucherRow(r: Row): PartyPaymentVoucher {
  return {
    id: String(r.id),
    businessId: String(r.business_id),
    voucherType: String(r.voucher_type) as VoucherType,
    receiptNumber: String(r.receipt_number),
    partyId: r.party_id ? String(r.party_id) : null,
    partyName: String(r.party_name),
    paymentDate: String(r.payment_date),
    paymentMode: String(r.payment_mode ?? 'CASH') as PaymentMode,
    amount: Number(r.amount ?? 0),
    referenceNo: String(r.reference_no ?? ''),
    linkedDocumentId: r.linked_document_id ? String(r.linked_document_id) : null,
    linkedDocumentNumber: String(r.linked_document_number ?? ''),
    notes: String(r.notes ?? ''),
    createdAt: String(r.created_at),
  };
}

export function mapDocumentLineRow(r: Row): ComputedDocumentLine {
  return {
    id: String(r.id),
    itemId: r.item_id ? String(r.item_id) : null,
    sortOrder: Number(r.sort_order ?? 0),
    name: String(r.name),
    description: String(r.description ?? ''),
    hsnSac: String(r.hsn_sac ?? ''),
    batchNo: String(r.batch_no ?? ''),
    expiryDate: String(r.expiry_date ?? ''),
    mrp: Number(r.mrp ?? 0),
    quantity: Number(r.quantity ?? 0),
    unit: String(r.unit ?? 'PCS'),
    unitPrice: Number(r.unit_price ?? 0),
    taxIncluded: Boolean(Number(r.tax_included ?? 0)),
    discountPercent: Number(r.discount_percent ?? 0),
    discountAmount: Number(r.discount_amount ?? 0),
    gstRate: Number(r.gst_rate ?? 0),
    cessRate: Number(r.cess_rate ?? 0),
    grossAmount: Number(r.gross_amount ?? 0),
    discountTotal: Number(r.discount_total ?? 0),
    taxableAmount: Number(r.taxable_amount ?? 0),
    effectiveGstRate: Number(r.effective_gst_rate ?? 0),
    cgstRate: Number(r.cgst_rate ?? 0),
    cgstAmount: Number(r.cgst_amount ?? 0),
    sgstRate: Number(r.sgst_rate ?? 0),
    sgstAmount: Number(r.sgst_amount ?? 0),
    igstRate: Number(r.igst_rate ?? 0),
    igstAmount: Number(r.igst_amount ?? 0),
    cessAmount: Number(r.cess_amount ?? 0),
    totalTaxAmount: Number(r.total_tax_amount ?? 0),
    lineTotal: Number(r.line_total ?? 0),
  };
}

export function mapPaymentRow(r: Row): PaymentRecord {
  return {
    id: String(r.id),
    businessId: String(r.business_id),
    documentId: String(r.document_id),
    amount: Number(r.amount ?? 0),
    paymentDate: String(r.payment_date),
    paymentMode: String(r.payment_mode ?? 'UPI') as PaymentMode,
    referenceNo: String(r.reference_no ?? ''),
    notes: String(r.notes ?? ''),
    createdAt: String(r.created_at),
  };
}

export function mapDocumentRow(
  r: Row,
  lines: ComputedDocumentLine[] = [],
  payments?: PaymentRecord[],
): BillingDocument {
  let hsnSummary: HsnSummaryRow[] = [];
  try {
    hsnSummary = JSON.parse(String(r.hsn_summary_json ?? '[]')) as HsnSummaryRow[];
  } catch {
    hsnSummary = [];
  }

  return {
    id: String(r.id),
    businessId: String(r.business_id),
    documentType: String(r.document_type) as DocumentType,
    saleMode: String(r.sale_mode ?? 'CREDIT') as SaleMode,
    documentNumber: String(r.document_number),
    issueDate: String(r.issue_date),
    dueDate: String(r.due_date ?? ''),
    validUntil: String(r.valid_until ?? ''),
    partyId: r.party_id ? String(r.party_id) : null,
    partyName: String(r.party_name),
    partyPhone: String(r.party_phone ?? ''),
    partyEmail: String(r.party_email ?? ''),
    partyGstin: String(r.party_gstin ?? ''),
    partyBillingAddress: String(r.party_billing_address ?? ''),
    partyShippingAddress: String(r.party_shipping_address ?? ''),
    placeOfSupplyCode: String(r.place_of_supply_code),
    placeOfSupplyName: String(r.place_of_supply_name),
    supplyType: String(r.supply_type) as SupplyType,
    reverseCharge: Boolean(Number(r.reverse_charge ?? 0)),
    poNumber: String(r.po_number ?? ''),
    ewayBillNumber: String(r.eway_bill_number ?? ''),
    vehicleNumber: String(r.vehicle_number ?? ''),
    referenceDocumentId: r.reference_document_id ? String(r.reference_document_id) : null,
    referenceDocumentNumber: String(r.reference_document_number ?? ''),
    referenceDocumentDate: String(r.reference_document_date ?? ''),
    reason: String(r.reason ?? ''),
    convertedToDocumentId: r.converted_to_document_id ? String(r.converted_to_document_id) : null,
    convertedToDocumentNumber: String(r.converted_to_document_number ?? ''),
    status: String(r.status) as DocumentStatus,
    paymentMode: String(r.payment_mode ?? 'UPI') as PaymentMode,
    invoiceDiscountPercent: Number(r.invoice_discount_percent ?? 0),
    invoiceDiscountAmount: Number(r.invoice_discount_amount ?? 0),
    additionalChargesLabel: String(r.additional_charges_label ?? ''),
    additionalChargesAmount: Number(r.additional_charges_amount ?? 0),
    additionalChargesGstRate: Number(r.additional_charges_gst_rate ?? 0),
    autoRoundOff: Boolean(Number(r.auto_round_off ?? 1)),
    subTotalTaxable: Number(r.sub_total_taxable ?? 0),
    totalDiscount: Number(r.total_discount ?? 0),
    totalCgst: Number(r.total_cgst ?? 0),
    totalSgst: Number(r.total_sgst ?? 0),
    totalIgst: Number(r.total_igst ?? 0),
    totalCess: Number(r.total_cess ?? 0),
    totalTaxAmount: Number(r.total_tax_amount ?? 0),
    roundOff: Number(r.round_off ?? 0),
    grandTotal: Number(r.grand_total ?? 0),
    receivedAmount: Number(r.received_amount ?? 0),
    balanceDue: Number(r.balance_due ?? 0),
    amountInWords: String(r.amount_in_words ?? ''),
    notes: String(r.notes ?? ''),
    termsAndConditions: String(r.terms_and_conditions ?? ''),
    attachmentName: String(r.attachment_name ?? ''),
    attachmentDataUrl: String(r.attachment_data_url ?? ''),
    lines,
    hsnSummary,
    payments,
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}
