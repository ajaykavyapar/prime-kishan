import type {
  BankAccount,
  BillingDocument,
  Business,
  CashAdjustment,
  ChequeRecord,
  ChequeStatus,
  DashboardSummary,
  DocumentType,
  ExpenseRecord,
  Item,
  LoanAccount,
  OtherIncomeRecord,
  Party,
  PartyPaymentVoucher,
  User,
  VoucherType,
} from '@shared/types.js';
import { getLocalTodayIso } from './formatters.js';

const TOKEN_STORAGE_KEY = 'vyaparcloud_auth_token';
const API_BASE_STORAGE_KEY = 'vyaparcloud_api_base_url';

function safeStorageGet(key: string): string {
  try {
    return window.localStorage.getItem(key) || '';
  } catch {
    return '';
  }
}

function safeStorageSet(key: string, value: string): void {
  try {
    if (value) {
      window.localStorage.setItem(key, value);
    } else {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage quota or restricted WebView errors
  }
}

export function isNativeMobileApp(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  return Boolean(cap?.isNativePlatform?.() || window.location.protocol === 'capacitor:');
}

export function getApiBaseUrl(): string {
  const stored = safeStorageGet(API_BASE_STORAGE_KEY).trim();
  const envUrl = String(import.meta.env.VITE_API_BASE_URL || '').trim();
  const raw = stored || envUrl;
  return raw.replace(/\/+$/, '');
}

export function setApiBaseUrl(url: string): void {
  let cleaned = url.trim().replace(/\/+$/, '');
  if (cleaned && !/^https?:\/\//i.test(cleaned)) {
    const isLocalOrIp = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/i.test(cleaned);
    cleaned = `${isLocalOrIp ? 'http://' : 'https://'}${cleaned}`;
  }
  safeStorageSet(API_BASE_STORAGE_KEY, cleaned);
}

export function resolveApiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  const base = getApiBaseUrl();
  return base ? `${base}${path.startsWith('/') ? path : `/${path}`}` : path;
}

export function getStoredToken(): string {
  return safeStorageGet(TOKEN_STORAGE_KEY);
}

export function setStoredToken(token: string): void {
  safeStorageSet(TOKEN_STORAGE_KEY, token);
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function request<T>(
  path: string,
  options?: {
    method?: string;
    body?: unknown;
    token?: string;
  },
): Promise<T> {
  const token = options?.token ?? getStoredToken();
  if (isNativeMobileApp() && !getApiBaseUrl()) {
    throw new ApiError(
      'Server URL is not configured. Enter your Cloud or LAN Server URL below and tap Save & Test Connection.',
      0,
    );
  }
  const url = resolveApiUrl(path);
  let res: Response;
  try {
    res = await fetch(url, {
      method: options?.method || 'GET',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    throw new ApiError(
      isNativeMobileApp() && !getApiBaseUrl()
        ? 'Server URL not configured. Set your Cloud / LAN Server URL on the login screen.'
        : 'Unable to reach server. Check your internet / Server URL connection.',
      0,
    );
  }

  const text = await res.text();
  let parsed: Record<string, unknown> = {};
  let isJson = false;
  try {
    parsed = text ? (JSON.parse(text) as Record<string, unknown>) : {};
    isJson = typeof parsed === 'object' && parsed !== null;
  } catch {
    parsed = { error: text || 'Unexpected server response' };
  }

  if (!res.ok) {
    throw new ApiError(
      String(parsed.error || `Request failed with status ${res.status}`),
      res.status,
    );
  }
  if (!isJson) {
    throw new ApiError(
      'Server returned HTML/non-JSON instead of API data. Check your Cloud / LAN Server URL.',
      res.status,
    );
  }
  return parsed as T;
}

export interface AuthResponse {
  token: string;
  user: User;
  businesses: Business[];
}

export interface ExtractedBillLine {
  matchedItemId: string | null;
  isNewItem: boolean;
  name: string;
  hsnSac: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  taxIncluded: boolean;
  gstRate: number;
  lineTotal: number;
}

export interface ExtractedBillResponse {
  rawText: string;
  sourceKind: 'IMAGE_OCR' | 'PDF_TEXT' | 'PDF_OCR' | 'JSON_EINVOICE' | 'TEXT';
  matchedPartyId: string | null;
  isNewParty: boolean;
  partyName: string;
  partyGstin: string;
  partyPhone: string;
  placeOfSupplyCode: string;
  documentNumber: string;
  issueDate: string;
  gstRate: number;
  additionalChargesLabel?: string;
  additionalChargesAmount?: number;
  grandTotal: number;
  lines: ExtractedBillLine[];
  summaryNote: string;
}

export interface ItemTransactionRow {
  id: string;
  source: 'DOCUMENT' | 'ADJUSTMENT';
  type: string;
  referenceNumber: string;
  date: string;
  partyOrReason: string;
  quantity: number;
  unitPrice: number;
  totalAmount: number;
  status: string;
}

export interface VyaparReportsPayload {
  gstr1: {
    b2b: BillingDocument[];
    b2cl: BillingDocument[];
    b2cs: BillingDocument[];
    cdnr: BillingDocument[];
    hsnSummary: Array<{
      hsnSac: string;
      gstRate: number;
      quantity: number;
      taxableAmount: number;
      cgstAmount: number;
      sgstAmount: number;
      igstAmount: number;
      totalTaxAmount: number;
    }>;
  };
  gstr3b: {
    outwardTaxable: number;
    outwardCgst: number;
    outwardSgst: number;
    outwardIgst: number;
    outwardCess: number;
    outwardTotalTax: number;
    itcTaxable: number;
    itcCgst: number;
    itcSgst: number;
    itcIgst: number;
    itcTotalTax: number;
    netPayableCgst: number;
    netPayableSgst: number;
    netPayableIgst: number;
  };
  pnl: {
    totalSalesNet: number;
    totalPurchasesNet: number;
    totalExpensesNet: number;
    totalOtherIncomeNet: number;
    grossProfit: number;
    netProfit: number;
  };
  billWiseProfit: Array<{
    id: string;
    documentNumber: string;
    issueDate: string;
    partyName: string;
    saleAmount: number;
    estimatedCost: number;
    profit: number;
  }>;
  itemWiseSale: Array<{
    name: string;
    hsnSac: string;
    unit: string;
    qtySold: number;
    salesValue: number;
    costValue: number;
    profit: number;
  }>;
  partySummary: Array<{
    id: string;
    name: string;
    partyType: string;
    gstin: string;
    phone: string;
    totalBilled: number;
    receivable: number;
    payable: number;
  }>;
  balanceSheet: {
    assets: {
      bankOpeningAndFlow: number;
      receivables: number;
      stockValue: number;
      totalAssets: number;
    };
    liabilities: {
      payables: number;
      loans: number;
      netTaxPayable: number;
      totalLiabilities: number;
    };
  };
  cashFlow: {
    totalInflow: number;
    totalOutflow: number;
    netCashFlow: number;
  };
  dayBook: Array<{
    id: string;
    date: string;
    type: string;
    refNo: string;
    partyName: string;
    total: number;
    moneyIn: number;
    moneyOut: number;
    status: string;
  }>;
  salesDocs: BillingDocument[];
  purchaseDocs: BillingDocument[];
  expenses: ExpenseRecord[];
  stockItems: Array<Item & { stockValue: number }>;
}

export interface OAuthCallbackParams {
  accessToken: string;
  googleHandoff: string;
  error: string;
}

export function extractOAuthParams(rawUrlOrHash: string): OAuthCallbackParams {
  const result: OAuthCallbackParams = { accessToken: '', googleHandoff: '', error: '' };
  if (!rawUrlOrHash) return result;
  const qIdx = rawUrlOrHash.indexOf('?');
  const hIdx = rawUrlOrHash.indexOf('#');
  const queryStr = qIdx >= 0 ? rawUrlOrHash.slice(qIdx + 1, hIdx >= 0 && hIdx > qIdx ? hIdx : undefined) : '';
  const hashStr = hIdx >= 0 ? rawUrlOrHash.slice(hIdx + 1) : '';
  const qParams = new URLSearchParams(queryStr);
  const hParams = new URLSearchParams(hashStr);
  result.accessToken = hParams.get('access_token') || qParams.get('access_token') || '';
  result.googleHandoff = hParams.get('google_handoff') || qParams.get('google_handoff') || '';
  result.error =
    hParams.get('google_error') ||
    qParams.get('google_error') ||
    hParams.get('error_description') ||
    qParams.get('error_description') ||
    hParams.get('error') ||
    qParams.get('error') ||
    '';
  return result;
}

export const apiClient = {
  health() {
    return request<{ ok: boolean; service: string; dbDialect: string; timestamp: string }>(
      '/api/health',
    );
  },

  authProviders() {
    return request<{
      googleEnabled: boolean;
      googleMode: 'direct' | 'supabase' | 'none';
      supabaseUrl: string;
    }>('/api/auth/providers');
  },

  googleAuthUrl(platform: 'web' | 'android', origin?: string) {
    const qs = new URLSearchParams({ platform });
    if (origin) qs.set('origin', origin);
    return request<{ authUrl: string }>(`/api/auth/google/url?${qs.toString()}`);
  },

  completeGoogleAuth(payload: { supabaseAccessToken?: string; googleHandoff?: string }) {
    return request<AuthResponse>('/api/auth/google', { method: 'POST', body: payload });
  },

  register(payload: {
    name: string;
    email: string;
    password: string;
    businessName?: string;
    stateCode?: string;
  }) {
    return request<AuthResponse>('/api/auth/register', { method: 'POST', body: payload });
  },

  login(payload: { email: string; password: string }) {
    return request<AuthResponse>('/api/auth/login', { method: 'POST', body: payload });
  },

  loginDemo() {
    return request<AuthResponse>('/api/auth/demo', { method: 'POST' });
  },

  me() {
    return request<{ user: User; businesses: Business[] }>('/api/auth/me');
  },

  createBusiness(payload: Partial<Business>) {
    return request<{ business: Business }>('/api/businesses', { method: 'POST', body: payload });
  },

  updateBusiness(businessId: string, payload: Partial<Business>) {
    return request<{ business: Business }>(`/api/businesses/${businessId}`, {
      method: 'PUT',
      body: payload,
    });
  },

  async downloadBackup(businessId: string, businessName: string) {
    const data = await request<Record<string, unknown>>(
      `/api/businesses/${businessId}/export-backup`,
    );
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    triggerDownload(blob, `${businessName.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}-backup.json`);
  },

  restoreBackup(businessId: string, payload: Record<string, unknown>) {
    return request<{ importedParties: number; importedItems: number }>(
      `/api/businesses/${businessId}/restore-backup`,
      { method: 'POST', body: payload },
    );
  },

  listParties(businessId: string, q = '') {
    const qs = q ? `?q=${encodeURIComponent(q)}` : '';
    return request<{
      parties: Array<
        Party & { totalBilled?: number; currentReceivable?: number; currentPayable?: number }
      >;
    }>(`/api/businesses/${businessId}/parties${qs}`);
  },

  importParties(businessId: string, parties: Array<Partial<Party>>) {
    return request<{ importedCount: number }>(`/api/businesses/${businessId}/parties/import`, {
      method: 'POST',
      body: { parties },
    });
  },

  getPartyLedger(businessId: string, partyId: string) {
    return request<{ documents: BillingDocument[]; vouchers: PartyPaymentVoucher[] }>(
      `/api/businesses/${businessId}/parties/${partyId}/ledger`,
    );
  },

  createParty(businessId: string, payload: Partial<Party>) {
    return request<{ party: Party }>(`/api/businesses/${businessId}/parties`, {
      method: 'POST',
      body: payload,
    });
  },

  updateParty(businessId: string, partyId: string, payload: Partial<Party>) {
    return request<{ party: Party }>(`/api/businesses/${businessId}/parties/${partyId}`, {
      method: 'PUT',
      body: payload,
    });
  },

  deleteParty(businessId: string, partyId: string) {
    return request<{ deleted: boolean }>(`/api/businesses/${businessId}/parties/${partyId}`, {
      method: 'DELETE',
    });
  },

  listItems(businessId: string, q = '') {
    const qs = q ? `?q=${encodeURIComponent(q)}` : '';
    return request<{ items: Item[] }>(`/api/businesses/${businessId}/items${qs}`);
  },

  bulkUpdateItems(businessId: string, items: Array<Partial<Item> & { id: string }>) {
    return request<{ updatedCount: number }>(`/api/businesses/${businessId}/items/bulk-update`, {
      method: 'PUT',
      body: { items },
    });
  },

  importItems(businessId: string, items: Array<Partial<Item>>) {
    return request<{ importedCount: number }>(`/api/businesses/${businessId}/items/import`, {
      method: 'POST',
      body: { items },
    });
  },

  listItemTransactions(businessId: string, itemId: string) {
    return request<{ transactions: ItemTransactionRow[] }>(
      `/api/businesses/${businessId}/items/${itemId}/transactions`,
    );
  },

  adjustItemStock(
    businessId: string,
    itemId: string,
    payload: {
      adjustmentType: 'ADD' | 'REDUCE';
      quantity: number;
      unitPrice: number;
      adjustmentDate: string;
      reason: string;
    },
  ) {
    return request<{ item: Item }>(`/api/businesses/${businessId}/items/${itemId}/adjustments`, {
      method: 'POST',
      body: payload,
    });
  },

  createItem(businessId: string, payload: Partial<Item>) {
    return request<{ item: Item }>(`/api/businesses/${businessId}/items`, {
      method: 'POST',
      body: payload,
    });
  },

  updateItem(businessId: string, itemId: string, payload: Partial<Item>) {
    return request<{ item: Item }>(`/api/businesses/${businessId}/items/${itemId}`, {
      method: 'PUT',
      body: payload,
    });
  },

  deleteItem(businessId: string, itemId: string) {
    return request<{ deleted: boolean }>(`/api/businesses/${businessId}/items/${itemId}`, {
      method: 'DELETE',
    });
  },

  getDashboard(businessId: string, from = '', to = '') {
    const params = new URLSearchParams();
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    const qs = params.toString() ? `?${params.toString()}` : '';
    return request<{ summary: DashboardSummary }>(
      `/api/businesses/${businessId}/documents/dashboard${qs}`,
    );
  },

  getNextDocumentNumber(businessId: string, type: DocumentType) {
    return request<{ documentType: DocumentType; nextNumber: number; formatted: string }>(
      `/api/businesses/${businessId}/documents/next-number?type=${type}`,
    );
  },

  listDocuments(
    businessId: string,
    filters?: { type?: string; status?: string; q?: string; from?: string; to?: string },
  ) {
    const params = new URLSearchParams();
    if (filters?.type && filters.type !== 'ALL') params.set('type', filters.type);
    if (filters?.status && filters.status !== 'ALL') params.set('status', filters.status);
    if (filters?.q) params.set('q', filters.q);
    if (filters?.from) params.set('from', filters.from);
    if (filters?.to) params.set('to', filters.to);
    const qs = params.toString() ? `?${params.toString()}` : '';
    return request<{ documents: BillingDocument[] }>(
      `/api/businesses/${businessId}/documents${qs}`,
    );
  },

  getDocument(businessId: string, documentId: string) {
    return request<{ document: BillingDocument }>(
      `/api/businesses/${businessId}/documents/${documentId}`,
    );
  },

  createDocument(businessId: string, payload: Record<string, unknown>) {
    return request<{
      document: BillingDocument;
      autoCreatedParty?: boolean;
      autoAddedItemsCount?: number;
    }>(`/api/businesses/${businessId}/documents`, {
      method: 'POST',
      body: payload,
    });
  },

  extractBill(businessId: string, fileName: string, dataUrl: string) {
    return request<{ extracted: ExtractedBillResponse }>(
      `/api/businesses/${businessId}/documents/extract-bill`,
      {
        method: 'POST',
        body: { fileName, dataUrl },
      },
    );
  },

  updateDocument(businessId: string, documentId: string, payload: Record<string, unknown>) {
    return request<{ document: BillingDocument }>(
      `/api/businesses/${businessId}/documents/${documentId}`,
      { method: 'PUT', body: payload },
    );
  },

  convertEstimateToInvoice(businessId: string, documentId: string) {
    return request<{ document: BillingDocument }>(
      `/api/businesses/${businessId}/documents/${documentId}/convert-to-invoice`,
      { method: 'POST' },
    );
  },

  recordPayment(
    businessId: string,
    documentId: string,
    payload: {
      amount: number;
      paymentDate: string;
      paymentMode: string;
      referenceNo?: string;
      notes?: string;
    },
  ) {
    return request<{ document: BillingDocument }>(
      `/api/businesses/${businessId}/documents/${documentId}/payments`,
      { method: 'POST', body: payload },
    );
  },

  deleteDocument(businessId: string, documentId: string) {
    return request<{ deleted: boolean }>(
      `/api/businesses/${businessId}/documents/${documentId}`,
      { method: 'DELETE' },
    );
  },

  listBankAccounts(businessId: string) {
    return request<{
      cashInHand: number;
      bankAccounts: BankAccount[];
      cashAdjustments: CashAdjustment[];
    }>(`/api/businesses/${businessId}/bank-accounts`);
  },

  adjustCash(
    businessId: string,
    payload: {
      adjustmentType: 'ADD' | 'REDUCE';
      amount: number;
      adjustmentDate: string;
      description: string;
    },
  ) {
    return request<{ cashAdjustment: CashAdjustment }>(
      `/api/businesses/${businessId}/cash-adjustments`,
      { method: 'POST', body: payload },
    );
  },

  createBankAccount(businessId: string, payload: Partial<BankAccount>) {
    return request<{ bankAccount: BankAccount }>(
      `/api/businesses/${businessId}/bank-accounts`,
      { method: 'POST', body: payload },
    );
  },

  deleteBankAccount(businessId: string, accountId: string) {
    return request<{ deleted: boolean }>(
      `/api/businesses/${businessId}/bank-accounts/${accountId}`,
      { method: 'DELETE' },
    );
  },

  listCheques(businessId: string) {
    return request<{ cheques: ChequeRecord[] }>(`/api/businesses/${businessId}/cheques`);
  },

  createCheque(businessId: string, payload: Partial<ChequeRecord>) {
    return request<{ cheque: ChequeRecord }>(`/api/businesses/${businessId}/cheques`, {
      method: 'POST',
      body: payload,
    });
  },

  updateChequeStatus(businessId: string, chequeId: string, status: ChequeStatus) {
    return request<{ cheque: ChequeRecord }>(
      `/api/businesses/${businessId}/cheques/${chequeId}`,
      { method: 'PATCH', body: { status } },
    );
  },

  deleteCheque(businessId: string, chequeId: string) {
    return request<{ deleted: boolean }>(`/api/businesses/${businessId}/cheques/${chequeId}`, {
      method: 'DELETE',
    });
  },

  listLoans(businessId: string) {
    return request<{ loans: LoanAccount[] }>(`/api/businesses/${businessId}/loans`);
  },

  createLoan(businessId: string, payload: Partial<LoanAccount>) {
    return request<{ loan: LoanAccount }>(`/api/businesses/${businessId}/loans`, {
      method: 'POST',
      body: payload,
    });
  },

  repayLoan(businessId: string, loanId: string, amount: number) {
    return request<{ loan: LoanAccount }>(
      `/api/businesses/${businessId}/loans/${loanId}/repay`,
      { method: 'POST', body: { amount } },
    );
  },

  deleteLoan(businessId: string, loanId: string) {
    return request<{ deleted: boolean }>(`/api/businesses/${businessId}/loans/${loanId}`, {
      method: 'DELETE',
    });
  },

  listExpenses(businessId: string) {
    return request<{ expenses: ExpenseRecord[] }>(`/api/businesses/${businessId}/expenses`);
  },

  createExpense(businessId: string, payload: Partial<ExpenseRecord>) {
    return request<{ expense: ExpenseRecord }>(`/api/businesses/${businessId}/expenses`, {
      method: 'POST',
      body: payload,
    });
  },

  deleteExpense(businessId: string, expenseId: string) {
    return request<{ deleted: boolean }>(`/api/businesses/${businessId}/expenses/${expenseId}`, {
      method: 'DELETE',
    });
  },

  listOtherIncomes(businessId: string) {
    return request<{ otherIncomes: OtherIncomeRecord[] }>(
      `/api/businesses/${businessId}/other-incomes`,
    );
  },

  createOtherIncome(businessId: string, payload: Partial<OtherIncomeRecord>) {
    return request<{ otherIncome: OtherIncomeRecord }>(
      `/api/businesses/${businessId}/other-incomes`,
      { method: 'POST', body: payload },
    );
  },

  deleteOtherIncome(businessId: string, incomeId: string) {
    return request<{ deleted: boolean }>(
      `/api/businesses/${businessId}/other-incomes/${incomeId}`,
      { method: 'DELETE' },
    );
  },

  listVouchers(businessId: string, type?: VoucherType) {
    const qs = type ? `?type=${type}` : '';
    return request<{ vouchers: PartyPaymentVoucher[] }>(
      `/api/businesses/${businessId}/vouchers${qs}`,
    );
  },

  createVoucher(businessId: string, payload: Record<string, unknown>) {
    return request<{ voucher: PartyPaymentVoucher }>(`/api/businesses/${businessId}/vouchers`, {
      method: 'POST',
      body: payload,
    });
  },

  deleteVoucher(businessId: string, voucherId: string) {
    return request<{ deleted: boolean }>(`/api/businesses/${businessId}/vouchers/${voucherId}`, {
      method: 'DELETE',
    });
  },

  getReports(businessId: string, from = '', to = '') {
    const params = new URLSearchParams();
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    const qs = params.toString() ? `?${params.toString()}` : '';
    return request<VyaparReportsPayload>(`/api/businesses/${businessId}/reports${qs}`);
  },

  async downloadCsv(businessId: string) {
    const token = getStoredToken();
    const res = await fetch(resolveApiUrl(`/api/businesses/${businessId}/documents/export-csv`), {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) throw new Error('Failed to export CSV');
    const blob = await res.blob();
    triggerDownload(blob, `gst-sales-register-${getLocalTodayIso()}.csv`);
  },
};

export function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 15000);
}
