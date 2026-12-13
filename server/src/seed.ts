import crypto from 'node:crypto';
import {
  calculateDocumentTotals,
  computeGstinCheckDigit,
  deriveDocumentStatus,
  getStateByCode,
} from '../../shared/src/index.js';
import type { DbClient, DbQueryExecutor } from './db.js';

function makeValidGstin(prefix14: string): string {
  return `${prefix14}${computeGstinCheckDigit(prefix14)}`;
}

export const DEMO_EMAIL = 'demo@vyaparcloud.in';
export const DEMO_PASSWORD = 'DemoUser@123';

export async function createDefaultBusinessForUser(
  db: DbQueryExecutor,
  params: {
    userId: string;
    name: string;
    stateCode?: string;
    email?: string;
  },
): Promise<string> {
  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  const stateCode = params.stateCode || '27';
  const stateName = getStateByCode(stateCode)?.name || 'Maharashtra';

  await db.execute(
    `INSERT INTO businesses (
      id, user_id, name, legal_name, gstin, pan, registration_type,
      state_code, state_name, address, city, pincode, phone, email, website,
      bank_name, bank_account_no, bank_ifsc, bank_branch, upi_id,
      invoice_prefix, next_invoice_number, estimate_prefix, next_estimate_number,
      sale_order_prefix, next_sale_order_number, challan_prefix, next_challan_number,
      credit_note_prefix, next_credit_note_number, debit_note_prefix, next_debit_note_number,
      purchase_prefix, next_purchase_number,
      default_print_template, brand_color, logo_data_url, signature_data_url,
      terms_and_conditions, signatory_label, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', '', ?, ?, ?, ?)`,
    [
      id,
      params.userId,
      params.name,
      params.name,
      '',
      '',
      'REGULAR',
      stateCode,
      stateName,
      '',
      '',
      '',
      '',
      params.email || '',
      '',
      '',
      '',
      '',
      '',
      '',
      'INV-',
      1,
      'EST-',
      1,
      'SO-',
      1,
      'DC-',
      1,
      'CN-',
      1,
      'DN-',
      1,
      'PUR-',
      1,
      'A4_CLASSIC',
      '#1e40af',
      '1. Goods once sold will not be taken back.\n2. Interest @ 18% p.a. will be charged if payment is delayed beyond due date.\n3. Subject to local jurisdiction.',
      'Authorized Signatory',
      now,
      now,
    ],
  );
  return id;
}

export async function seedDemoWorkspaceIfMissing(
  db: DbClient,
  hashPasswordFn: (pwd: string) => string,
): Promise<{ id: string; email: string; name: string }> {
  const existing = await db.queryOne<{ id: string; email: string; name: string }>(
    'SELECT id, email, name FROM users WHERE email = ?',
    [DEMO_EMAIL],
  );
  if (existing) return existing;

  const userId = crypto.randomUUID();
  const now = new Date().toISOString();
  const bizId = crypto.randomUUID();

  const bizGstin = makeValidGstin('27AABCB4829K1Z');
  const mhCustomerGstin = makeValidGstin('27AADCS9123P1Z');
  const kaCustomerGstin = makeValidGstin('29AAACH7409R1Z');
  const dlCustomerGstin = makeValidGstin('07AAACP8821L1Z');
  const supplierGstin = makeValidGstin('27AABCR7712M1Z');

  try {
    await db.transaction(async (tx) => {
      const again = await tx.queryOne<{ id: string; email: string; name: string }>(
        'SELECT id, email, name FROM users WHERE email = ?',
        [DEMO_EMAIL],
      );
      if (again) return;
      await tx.execute(
        'INSERT INTO users (id, email, name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)',
        [userId, DEMO_EMAIL, 'Rajesh Sharma', hashPasswordFn(DEMO_PASSWORD), now],
      );

    await tx.execute(
      `INSERT INTO businesses (
        id, user_id, name, legal_name, gstin, pan, registration_type,
        state_code, state_name, address, city, pincode, phone, email, website,
        bank_name, bank_account_no, bank_ifsc, bank_branch, upi_id,
        invoice_prefix, next_invoice_number, estimate_prefix, next_estimate_number,
        sale_order_prefix, next_sale_order_number, challan_prefix, next_challan_number,
        credit_note_prefix, next_credit_note_number, debit_note_prefix, next_debit_note_number,
        purchase_prefix, next_purchase_number,
        default_print_template, brand_color, logo_data_url, signature_data_url,
        terms_and_conditions, signatory_label, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', '', ?, ?, ?, ?)`,
      [
        bizId,
        userId,
        'Bharat Digital & POS Systems',
        'Bharat Digital & POS Systems Pvt. Ltd.',
        bizGstin,
        'AABCB4829K',
        'REGULAR',
        '27',
        'Maharashtra',
        '402, Trade Arcade, Andheri East',
        'Mumbai',
        '400069',
        '+91 98204 55110',
        'billing@bharatpos.in',
        'https://bharatpos.in',
        'HDFC Bank',
        '50200048192014',
        'HDFC0000143',
        'Andheri East, Mumbai',
        'bharatpos@hdfcbank',
        'INV-26-',
        3,
        'EST-26-',
        2,
        'SO-26-',
        1,
        'DC-26-',
        1,
        'CN-26-',
        2,
        'DN-26-',
        2,
        'PUR-26-',
        2,
        'A4_CLASSIC',
        '#1e40af',
        '1. Goods once sold will not be taken back.\n2. Warranty as per manufacturer terms.\n3. Subject to Mumbai jurisdiction.',
        'For Bharat Digital & POS Systems',
        now,
        now,
      ],
    );

    // Bank Account
    await tx.execute(
      `INSERT INTO bank_accounts (
        id, business_id, account_name, bank_name, account_number, ifsc_code, upi_id,
        opening_balance, is_default, created_at, updated_at
      ) VALUES (?, ?, 'HDFC Current Account', 'HDFC Bank', '50200048192014', 'HDFC0000143', 'bharatpos@hdfcbank', 125000, 1, ?, ?)`,
      [crypto.randomUUID(), bizId, now, now],
    );

    const parties = [
      {
        id: crypto.randomUUID(),
        name: 'Shree Sai Supermart',
        partyType: 'CUSTOMER',
        phone: '+91 98221 10945',
        email: 'accounts@shreesaimart.in',
        gstin: mhCustomerGstin,
        pan: 'AADCS9123P',
        stateCode: '27',
        stateName: 'Maharashtra',
        billing: 'Shop 14, Shivaji Market, Pune 411001',
        shipping: 'Shop 14, Shivaji Market, Pune 411001',
      },
      {
        id: crypto.randomUUID(),
        name: 'Deccan Tech Retail LLP',
        partyType: 'CUSTOMER',
        phone: '+91 99001 77230',
        email: 'finance@deccantech.in',
        gstin: kaCustomerGstin,
        pan: 'AAACH7409R',
        stateCode: '29',
        stateName: 'Karnataka',
        billing: '88, 100 Feet Road, Indiranagar, Bengaluru 560038',
        shipping: 'Warehouse 3, Peenya Industrial Area, Bengaluru 560058',
      },
      {
        id: crypto.randomUUID(),
        name: 'Capital Medicos & Pharmacy',
        partyType: 'CUSTOMER',
        phone: '+91 98110 66214',
        email: 'orders@capitalmedicos.in',
        gstin: dlCustomerGstin,
        pan: 'AAACP8821L',
        stateCode: '07',
        stateName: 'Delhi',
        billing: 'B-24, Connaught Place, New Delhi 110001',
        shipping: 'B-24, Connaught Place, New Delhi 110001',
      },
      {
        id: crypto.randomUUID(),
        name: 'Reliable Hardware Distributors',
        partyType: 'SUPPLIER',
        phone: '+91 98200 11882',
        email: 'supply@reliablehw.in',
        gstin: supplierGstin,
        pan: 'AABCR7712M',
        stateCode: '27',
        stateName: 'Maharashtra',
        billing: '12, Lamington Road, Grant Road, Mumbai 400007',
        shipping: '12, Lamington Road, Grant Road, Mumbai 400007',
      },
      {
        id: crypto.randomUUID(),
        name: 'Cash Sale',
        partyType: 'CUSTOMER',
        phone: '+91 90000 00001',
        email: '',
        gstin: '',
        pan: '',
        stateCode: '27',
        stateName: 'Maharashtra',
        billing: 'Counter Walk-in, Mumbai',
        shipping: 'Counter Walk-in, Mumbai',
      },
    ];

    for (const p of parties) {
      await tx.execute(
        `INSERT INTO parties (
          id, business_id, name, party_type, phone, email, gstin, pan,
          state_code, state_name, billing_address, shipping_address,
          opening_balance, credit_limit, notes, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 100000, '', ?, ?)`,
        [
          p.id,
          bizId,
          p.name,
          p.partyType,
          p.phone,
          p.email,
          p.gstin,
          p.pan,
          p.stateCode,
          p.stateName,
          p.billing,
          p.shipping,
          now,
          now,
        ],
      );
    }

    const items = [
      {
        id: crypto.randomUUID(),
        name: 'Thermal Receipt Printer 80mm USB+LAN',
        type: 'PRODUCT',
        sku: 'POS-PRT-80',
        hsn: '844332',
        unit: 'PCS',
        salePrice: 4850,
        purchasePrice: 3600,
        wholesalePrice: 4400,
        taxIncluded: 0,
        gstRate: 18,
        stock: 24,
        location: 'Rack A1',
      },
      {
        id: crypto.randomUUID(),
        name: '2D Wireless Barcode Scanner',
        type: 'PRODUCT',
        sku: 'POS-SCN-2D',
        hsn: '847160',
        unit: 'PCS',
        salePrice: 2400,
        purchasePrice: 1750,
        wholesalePrice: 2150,
        taxIncluded: 0,
        gstRate: 18,
        stock: 40,
        location: 'Rack A2',
      },
      {
        id: crypto.randomUUID(),
        name: '80mm Thermal Paper Roll (Pack of 10)',
        type: 'PRODUCT',
        sku: 'POS-ROLL-10',
        hsn: '480255',
        unit: 'PKT',
        salePrice: 550,
        purchasePrice: 390,
        wholesalePrice: 490,
        taxIncluded: 1,
        gstRate: 12,
        stock: 85,
        location: 'Rack B1',
      },
      {
        id: crypto.randomUUID(),
        name: 'Electronic Cash Drawer 5-Bill 8-Coin',
        type: 'PRODUCT',
        sku: 'POS-DRW-58',
        hsn: '830300',
        unit: 'PCS',
        salePrice: 3200,
        purchasePrice: 2400,
        wholesalePrice: 2900,
        taxIncluded: 0,
        gstRate: 18,
        stock: 4,
        location: 'Rack C2',
      },
      {
        id: crypto.randomUUID(),
        name: 'Annual Cloud Billing & POS AMC',
        type: 'SERVICE',
        sku: 'SVC-AMC-1Y',
        hsn: '998314',
        unit: 'SVC',
        salePrice: 3500,
        purchasePrice: 0,
        wholesalePrice: 3000,
        taxIncluded: 0,
        gstRate: 18,
        stock: 0,
        location: '',
      },
    ];

    for (const it of items) {
      await tx.execute(
        `INSERT INTO items (
          id, business_id, name, item_type, sku, hsn_sac, unit,
          sale_price, purchase_price, wholesale_price, tax_included, gst_rate, cess_rate,
          stock_qty, low_stock_alert, location, description, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 5, ?, '', ?, ?)`,
        [
          it.id,
          bizId,
          it.name,
          it.type,
          it.sku,
          it.hsn,
          it.unit,
          it.salePrice,
          it.purchasePrice,
          it.wholesalePrice,
          it.taxIncluded,
          it.gstRate,
          it.stock,
          it.location,
          now,
          now,
        ],
      );
    }

    const today = new Date().toISOString().slice(0, 10);
    const yesterdayDate = new Date(Date.now() - 86400000 * 3).toISOString().slice(0, 10);
    const dueNextWeek = new Date(Date.now() + 86400000 * 15).toISOString().slice(0, 10);

    // Invoice 1 (Intra-state Paid)
    const inv1Id = crypto.randomUUID();
    const inv1Calc = calculateDocumentTotals({
      supplierStateCode: '27',
      supplierRegistrationType: 'REGULAR',
      placeOfSupplyCode: '27',
      invoiceDiscountPercent: 0,
      invoiceDiscountAmount: 0,
      additionalChargesAmount: 0,
      additionalChargesGstRate: 0,
      autoRoundOff: true,
      receivedAmount: 13624,
      lines: [
        {
          itemId: items[0].id,
          name: items[0].name,
          hsnSac: items[0].hsn,
          quantity: 2,
          unit: items[0].unit,
          unitPrice: items[0].salePrice,
          taxIncluded: false,
          discountPercent: 5,
          discountAmount: 0,
          gstRate: 18,
          cessRate: 0,
        },
        {
          itemId: items[2].id,
          name: items[2].name,
          hsnSac: items[2].hsn,
          quantity: 5,
          unit: items[2].unit,
          unitPrice: items[2].salePrice,
          taxIncluded: true,
          discountPercent: 0,
          discountAmount: 0,
          gstRate: 12,
          cessRate: 0,
        },
      ],
    });

    await tx.execute(
      `INSERT INTO documents (
        id, business_id, document_type, sale_mode, document_number, issue_date, due_date, valid_until,
        party_id, party_name, party_phone, party_email, party_gstin,
        party_billing_address, party_shipping_address, place_of_supply_code, place_of_supply_name,
        supply_type, reverse_charge, po_number, eway_bill_number, vehicle_number,
        reference_document_id, reference_document_number, reference_document_date, reason,
        converted_to_document_id, converted_to_document_number, status, payment_mode,
        invoice_discount_percent, invoice_discount_amount, additional_charges_label,
        additional_charges_amount, additional_charges_gst_rate, auto_round_off,
        sub_total_taxable, total_discount, total_cgst, total_sgst, total_igst, total_cess,
        total_tax_amount, round_off, grand_total, received_amount, balance_due,
        amount_in_words, notes, terms_and_conditions, hsn_summary_json, created_at, updated_at
      ) VALUES (?, ?, 'TAX_INVOICE', 'CREDIT', 'INV-26-0001', ?, ?, '', ?, ?, ?, ?, ?, ?, ?, '27', 'Maharashtra', ?, 0, 'PO-441', '', '', NULL, '', '', '', NULL, '', ?, 'UPI', 0, 0, '', 0, 0, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        inv1Id,
        bizId,
        yesterdayDate,
        dueNextWeek,
        parties[0].id,
        parties[0].name,
        parties[0].phone,
        parties[0].email,
        parties[0].gstin,
        parties[0].billing,
        parties[0].shipping,
        inv1Calc.supplyType,
        deriveDocumentStatus('TAX_INVOICE', inv1Calc.grandTotal, inv1Calc.grandTotal),
        inv1Calc.subTotalTaxable,
        inv1Calc.totalLineDiscount,
        inv1Calc.totalCgst,
        inv1Calc.totalSgst,
        inv1Calc.totalIgst,
        inv1Calc.totalCess,
        inv1Calc.totalTaxAmount,
        inv1Calc.roundOff,
        inv1Calc.grandTotal,
        inv1Calc.grandTotal,
        0,
        inv1Calc.amountInWords,
        'Delivered at Pune counter',
        '1. Goods once sold will not be taken back.',
        JSON.stringify(inv1Calc.hsnSummary),
        now,
        now,
      ],
    );

    for (const line of inv1Calc.lines) {
      await tx.execute(
        `INSERT INTO document_lines (
          id, document_id, sort_order, item_id, name, description, hsn_sac,
          quantity, unit, unit_price, tax_included, discount_percent, discount_amount,
          gst_rate, cess_rate, gross_amount, discount_total, taxable_amount,
          effective_gst_rate, cgst_rate, cgst_amount, sgst_rate, sgst_amount,
          igst_rate, igst_amount, cess_amount, total_tax_amount, line_total
        ) VALUES (?, ?, ?, ?, ?, '', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          crypto.randomUUID(),
          inv1Id,
          line.sortOrder,
          line.itemId ?? null,
          line.name,
          line.hsnSac ?? '',
          line.quantity,
          line.unit,
          line.unitPrice,
          line.taxIncluded ? 1 : 0,
          line.discountPercent,
          line.discountAmount,
          line.gstRate,
          line.cessRate,
          line.grossAmount,
          line.discountTotal,
          line.taxableAmount,
          line.effectiveGstRate,
          line.cgstRate,
          line.cgstAmount,
          line.sgstRate,
          line.sgstAmount,
          line.igstRate,
          line.igstAmount,
          line.cessAmount,
          line.totalTaxAmount,
          line.lineTotal,
        ],
      );
    }

    await tx.execute(
      `INSERT INTO document_payments (
        id, business_id, document_id, amount, payment_date, payment_mode, reference_no, notes, created_at
      ) VALUES (?, ?, ?, ?, ?, 'UPI', 'UTR624910283', 'Full settlement via UPI', ?)`,
      [crypto.randomUUID(), bizId, inv1Id, inv1Calc.grandTotal, yesterdayDate, now],
    );

    // Invoice 2 (Inter-state Partial)
    const inv2Id = crypto.randomUUID();
    const inv2Calc = calculateDocumentTotals({
      supplierStateCode: '27',
      supplierRegistrationType: 'REGULAR',
      placeOfSupplyCode: '29',
      invoiceDiscountPercent: 0,
      invoiceDiscountAmount: 0,
      additionalChargesAmount: 250,
      additionalChargesGstRate: 18,
      autoRoundOff: true,
      receivedAmount: 5000,
      lines: [
        {
          itemId: items[1].id,
          name: items[1].name,
          hsnSac: items[1].hsn,
          quantity: 3,
          unit: items[1].unit,
          unitPrice: items[1].salePrice,
          taxIncluded: false,
          discountPercent: 0,
          discountAmount: 0,
          gstRate: 18,
          cessRate: 0,
        },
        {
          itemId: items[3].id,
          name: items[3].name,
          hsnSac: items[3].hsn,
          quantity: 1,
          unit: items[3].unit,
          unitPrice: items[3].salePrice,
          taxIncluded: false,
          discountPercent: 0,
          discountAmount: 0,
          gstRate: 18,
          cessRate: 0,
        },
      ],
    });

    await tx.execute(
      `INSERT INTO documents (
        id, business_id, document_type, sale_mode, document_number, issue_date, due_date, valid_until,
        party_id, party_name, party_phone, party_email, party_gstin,
        party_billing_address, party_shipping_address, place_of_supply_code, place_of_supply_name,
        supply_type, reverse_charge, po_number, eway_bill_number, vehicle_number,
        reference_document_id, reference_document_number, reference_document_date, reason,
        converted_to_document_id, converted_to_document_number, status, payment_mode,
        invoice_discount_percent, invoice_discount_amount, additional_charges_label,
        additional_charges_amount, additional_charges_gst_rate, auto_round_off,
        sub_total_taxable, total_discount, total_cgst, total_sgst, total_igst, total_cess,
        total_tax_amount, round_off, grand_total, received_amount, balance_due,
        amount_in_words, notes, terms_and_conditions, hsn_summary_json, created_at, updated_at
      ) VALUES (?, ?, 'TAX_INVOICE', 'CREDIT', 'INV-26-0002', ?, ?, '', ?, ?, ?, ?, ?, ?, ?, '29', 'Karnataka', ?, 0, 'PO-DEC-09', '', '', NULL, '', '', '', NULL, '', ?, 'BANK_TRANSFER', 0, 0, 'Courier & Packaging', 250, 18, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        inv2Id,
        bizId,
        today,
        dueNextWeek,
        parties[1].id,
        parties[1].name,
        parties[1].phone,
        parties[1].email,
        parties[1].gstin,
        parties[1].billing,
        parties[1].shipping,
        inv2Calc.supplyType,
        deriveDocumentStatus('TAX_INVOICE', inv2Calc.grandTotal, inv2Calc.receivedAmount),
        inv2Calc.subTotalTaxable,
        inv2Calc.totalLineDiscount,
        inv2Calc.totalCgst,
        inv2Calc.totalSgst,
        inv2Calc.totalIgst,
        inv2Calc.totalCess,
        inv2Calc.totalTaxAmount,
        inv2Calc.roundOff,
        inv2Calc.grandTotal,
        inv2Calc.receivedAmount,
        inv2Calc.balanceDue,
        inv2Calc.amountInWords,
        'Dispatched via BlueDart Air',
        '1. Balance payable within 15 days.',
        JSON.stringify(inv2Calc.hsnSummary),
        now,
        now,
      ],
    );

    for (const line of inv2Calc.lines) {
      await tx.execute(
        `INSERT INTO document_lines (
          id, document_id, sort_order, item_id, name, description, hsn_sac,
          quantity, unit, unit_price, tax_included, discount_percent, discount_amount,
          gst_rate, cess_rate, gross_amount, discount_total, taxable_amount,
          effective_gst_rate, cgst_rate, cgst_amount, sgst_rate, sgst_amount,
          igst_rate, igst_amount, cess_amount, total_tax_amount, line_total
        ) VALUES (?, ?, ?, ?, ?, '', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          crypto.randomUUID(),
          inv2Id,
          line.sortOrder,
          line.itemId ?? null,
          line.name,
          line.hsnSac ?? '',
          line.quantity,
          line.unit,
          line.unitPrice,
          line.taxIncluded ? 1 : 0,
          line.discountPercent,
          line.discountAmount,
          line.gstRate,
          line.cessRate,
          line.grossAmount,
          line.discountTotal,
          line.taxableAmount,
          line.effectiveGstRate,
          line.cgstRate,
          line.cgstAmount,
          line.sgstRate,
          line.sgstAmount,
          line.igstRate,
          line.igstAmount,
          line.cessAmount,
          line.totalTaxAmount,
          line.lineTotal,
        ],
      );
    }

    await tx.execute(
      `INSERT INTO document_payments (
        id, business_id, document_id, amount, payment_date, payment_mode, reference_no, notes, created_at
      ) VALUES (?, ?, ?, 5000, ?, 'BANK_TRANSFER', 'NEFT-90812', 'Advance received', ?)`,
      [crypto.randomUUID(), bizId, inv2Id, today, now],
    );

    // Sample Estimate
    const estId = crypto.randomUUID();
    const estCalc = calculateDocumentTotals({
      supplierStateCode: '27',
      supplierRegistrationType: 'REGULAR',
      placeOfSupplyCode: '07',
      invoiceDiscountPercent: 0,
      invoiceDiscountAmount: 0,
      additionalChargesAmount: 0,
      additionalChargesGstRate: 0,
      autoRoundOff: true,
      receivedAmount: 0,
      lines: [
        {
          itemId: items[0].id,
          name: items[0].name,
          hsnSac: items[0].hsn,
          quantity: 4,
          unit: items[0].unit,
          unitPrice: items[0].salePrice,
          taxIncluded: false,
          discountPercent: 0,
          discountAmount: 0,
          gstRate: 18,
          cessRate: 0,
        },
        {
          itemId: items[4].id,
          name: items[4].name,
          hsnSac: items[4].hsn,
          quantity: 2,
          unit: items[4].unit,
          unitPrice: items[4].salePrice,
          taxIncluded: false,
          discountPercent: 0,
          discountAmount: 0,
          gstRate: 18,
          cessRate: 0,
        },
      ],
    });

    await tx.execute(
      `INSERT INTO documents (
        id, business_id, document_type, sale_mode, document_number, issue_date, due_date, valid_until,
        party_id, party_name, party_phone, party_email, party_gstin,
        party_billing_address, party_shipping_address, place_of_supply_code, place_of_supply_name,
        supply_type, reverse_charge, po_number, eway_bill_number, vehicle_number,
        reference_document_id, reference_document_number, reference_document_date, reason,
        converted_to_document_id, converted_to_document_number, status, payment_mode,
        invoice_discount_percent, invoice_discount_amount, additional_charges_label,
        additional_charges_amount, additional_charges_gst_rate, auto_round_off,
        sub_total_taxable, total_discount, total_cgst, total_sgst, total_igst, total_cess,
        total_tax_amount, round_off, grand_total, received_amount, balance_due,
        amount_in_words, notes, terms_and_conditions, hsn_summary_json, created_at, updated_at
      ) VALUES (?, ?, 'ESTIMATE', 'CREDIT', 'EST-26-0001', ?, '', ?, ?, ?, ?, ?, ?, ?, ?, '07', 'Delhi', ?, 0, '', '', '', NULL, '', '', '', NULL, '', 'UNPAID', 'UPI', 0, 0, '', 0, 0, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?)`,
      [
        estId,
        bizId,
        today,
        dueNextWeek,
        parties[2].id,
        parties[2].name,
        parties[2].phone,
        parties[2].email,
        parties[2].gstin,
        parties[2].billing,
        parties[2].shipping,
        estCalc.supplyType,
        estCalc.subTotalTaxable,
        estCalc.totalLineDiscount,
        estCalc.totalCgst,
        estCalc.totalSgst,
        estCalc.totalIgst,
        estCalc.totalCess,
        estCalc.totalTaxAmount,
        estCalc.roundOff,
        estCalc.grandTotal,
        estCalc.grandTotal,
        estCalc.amountInWords,
        'Quotation for Connaught Place branch rollout',
        'Quotation valid for 15 days from issue date.',
        JSON.stringify(estCalc.hsnSummary),
        now,
        now,
      ],
    );

    for (const line of estCalc.lines) {
      await tx.execute(
        `INSERT INTO document_lines (
          id, document_id, sort_order, item_id, name, description, hsn_sac,
          quantity, unit, unit_price, tax_included, discount_percent, discount_amount,
          gst_rate, cess_rate, gross_amount, discount_total, taxable_amount,
          effective_gst_rate, cgst_rate, cgst_amount, sgst_rate, sgst_amount,
          igst_rate, igst_amount, cess_amount, total_tax_amount, line_total
        ) VALUES (?, ?, ?, ?, ?, '', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          crypto.randomUUID(),
          estId,
          line.sortOrder,
          line.itemId ?? null,
          line.name,
          line.hsnSac ?? '',
          line.quantity,
          line.unit,
          line.unitPrice,
          line.taxIncluded ? 1 : 0,
          line.discountPercent,
          line.discountAmount,
          line.gstRate,
          line.cessRate,
          line.grossAmount,
          line.discountTotal,
          line.taxableAmount,
          line.effectiveGstRate,
          line.cgstRate,
          line.cgstAmount,
          line.sgstRate,
          line.sgstAmount,
          line.igstRate,
          line.igstAmount,
          line.cessAmount,
          line.totalTaxAmount,
          line.lineTotal,
        ],
      );
    }

    // Sample Purchase Bill (for ITC & Payable tracking)
    const purId = crypto.randomUUID();
    const purCalc = calculateDocumentTotals({
      supplierStateCode: '27',
      supplierRegistrationType: 'REGULAR',
      placeOfSupplyCode: '27',
      invoiceDiscountPercent: 0,
      invoiceDiscountAmount: 0,
      additionalChargesAmount: 0,
      additionalChargesGstRate: 0,
      autoRoundOff: true,
      receivedAmount: 10000,
      lines: [
        {
          itemId: items[0].id,
          name: items[0].name,
          hsnSac: items[0].hsn,
          quantity: 5,
          unit: items[0].unit,
          unitPrice: items[0].purchasePrice,
          taxIncluded: false,
          discountPercent: 0,
          discountAmount: 0,
          gstRate: 18,
          cessRate: 0,
        },
      ],
    });

    await tx.execute(
      `INSERT INTO documents (
        id, business_id, document_type, sale_mode, document_number, issue_date, due_date, valid_until,
        party_id, party_name, party_phone, party_email, party_gstin,
        party_billing_address, party_shipping_address, place_of_supply_code, place_of_supply_name,
        supply_type, reverse_charge, po_number, eway_bill_number, vehicle_number,
        reference_document_id, reference_document_number, reference_document_date, reason,
        converted_to_document_id, converted_to_document_number, status, payment_mode,
        invoice_discount_percent, invoice_discount_amount, additional_charges_label,
        additional_charges_amount, additional_charges_gst_rate, auto_round_off,
        sub_total_taxable, total_discount, total_cgst, total_sgst, total_igst, total_cess,
        total_tax_amount, round_off, grand_total, received_amount, balance_due,
        amount_in_words, notes, terms_and_conditions, hsn_summary_json, created_at, updated_at
      ) VALUES (?, ?, 'PURCHASE_BILL', 'CREDIT', 'PUR-26-0001', ?, ?, '', ?, ?, ?, ?, ?, ?, ?, '27', 'Maharashtra', ?, 0, '', '', '', NULL, 'SUP-8841', ?, '', NULL, '', ?, 'BANK_TRANSFER', 0, 0, '', 0, 0, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Stock replenishment', '', ?, ?, ?)`,
      [
        purId,
        bizId,
        yesterdayDate,
        dueNextWeek,
        parties[3].id,
        parties[3].name,
        parties[3].phone,
        parties[3].email,
        parties[3].gstin,
        parties[3].billing,
        parties[3].shipping,
        purCalc.supplyType,
        yesterdayDate,
        deriveDocumentStatus('PURCHASE_BILL', purCalc.grandTotal, purCalc.receivedAmount),
        purCalc.subTotalTaxable,
        purCalc.totalLineDiscount,
        purCalc.totalCgst,
        purCalc.totalSgst,
        purCalc.totalIgst,
        purCalc.totalCess,
        purCalc.totalTaxAmount,
        purCalc.roundOff,
        purCalc.grandTotal,
        purCalc.receivedAmount,
        purCalc.balanceDue,
        purCalc.amountInWords,
        JSON.stringify(purCalc.hsnSummary),
        now,
        now,
      ],
    );

    for (const line of purCalc.lines) {
      await tx.execute(
        `INSERT INTO document_lines (
          id, document_id, sort_order, item_id, name, description, hsn_sac,
          quantity, unit, unit_price, tax_included, discount_percent, discount_amount,
          gst_rate, cess_rate, gross_amount, discount_total, taxable_amount,
          effective_gst_rate, cgst_rate, cgst_amount, sgst_rate, sgst_amount,
          igst_rate, igst_amount, cess_amount, total_tax_amount, line_total
        ) VALUES (?, ?, ?, ?, ?, '', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          crypto.randomUUID(),
          purId,
          line.sortOrder,
          line.itemId ?? null,
          line.name,
          line.hsnSac ?? '',
          line.quantity,
          line.unit,
          line.unitPrice,
          line.taxIncluded ? 1 : 0,
          line.discountPercent,
          line.discountAmount,
          line.gstRate,
          line.cessRate,
          line.grossAmount,
          line.discountTotal,
          line.taxableAmount,
          line.effectiveGstRate,
          line.cgstRate,
          line.cgstAmount,
          line.sgstRate,
          line.sgstAmount,
          line.igstRate,
          line.igstAmount,
          line.cessAmount,
          line.totalTaxAmount,
          line.lineTotal,
        ],
      );
    }

    // Sample Purchase Bill payment record matching receivedAmount: 10000
    await tx.execute(
      `INSERT INTO document_payments (
        id, business_id, document_id, amount, payment_date, payment_mode, reference_no, notes, created_at
      ) VALUES (?, ?, ?, 10000, ?, 'BANK_TRANSFER', 'NEFT-PUR-01', 'Advance paid against purchase bill', ?)`,
      [crypto.randomUUID(), bizId, purId, yesterdayDate, now],
    );

    // Sample Expense
    await tx.execute(
      `INSERT INTO expenses (
        id, business_id, expense_number, category, expense_date, party_name,
        payment_mode, amount, gst_rate, gst_amount, total_amount, notes, created_at, updated_at
      ) VALUES (?, ?, 'EXP-0001', 'Office Rent & Utilities', ?, 'Andheri Trade Estate', 'BANK_TRANSFER', 12000, 18, 2160, 14160, 'Monthly office maintenance', ?, ?)`,
      [crypto.randomUUID(), bizId, yesterdayDate, now, now],
    );

    // Sample Other Income
    await tx.execute(
      `INSERT INTO other_incomes (
        id, business_id, income_number, category, income_date, party_name,
        payment_mode, amount, notes, created_at
      ) VALUES (?, ?, 'INC-0001', 'Hardware Installation Fee', ?, 'Shree Sai Supermart', 'UPI', 1500, 'On-site POS setup charges', ?)`,
      [crypto.randomUUID(), bizId, today, now],
    );

    // Sample Cheque
    await tx.execute(
      `INSERT INTO cheques (
        id, business_id, direction, cheque_number, cheque_date, party_name,
        bank_name, amount, status, notes, created_at, updated_at
      ) VALUES (?, ?, 'RECEIVED', 'CHQ-882410', ?, 'Deccan Tech Retail LLP', 'ICICI Bank', 7567, 'PENDING', 'Balance settlement PDC', ?, ?)`,
      [crypto.randomUUID(), bizId, dueNextWeek, now, now],
    );

    // Sample Loan Account
    await tx.execute(
      `INSERT INTO loan_accounts (
        id, business_id, account_name, lender_name, principal_amount,
        interest_rate, paid_amount, start_date, notes, created_at, updated_at
      ) VALUES (?, ?, 'Working Capital OD', 'HDFC Business Loan', 200000, 10.5, 40000, ?, 'Monthly EMI 18,500', ?, ?)`,
      [crypto.randomUUID(), bizId, yesterdayDate, now, now],
    );
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message.toLowerCase() : '';
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code)
        : '';
    if (code === '23505' || msg.includes('unique') || msg.includes('duplicate')) {
      const concurrent = await db.queryOne<{ id: string; email: string; name: string }>(
        'SELECT id, email, name FROM users WHERE email = ?',
        [DEMO_EMAIL],
      );
      if (concurrent) return concurrent;
    }
    throw err;
  }

  return { id: userId, email: DEMO_EMAIL, name: 'Rajesh Sharma' };
}
