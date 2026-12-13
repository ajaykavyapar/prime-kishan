import React, { useCallback, useEffect, useState } from 'react';
import type {
  BankAccount,
  BillingDocument,
  Business,
  CashAdjustment,
  ChequeRecord,
  DashboardSummary,
  DocumentType,
  ExpenseRecord,
  Item,
  LoanAccount,
  OtherIncomeRecord,
  PartyPaymentVoucher,
  User,
} from '@shared/types.js';
import {
  BarChart3,
  Building2,
  Calculator,
  ChevronDown,
  ChevronRight,
  Cloud,
  Download,
  FileText,
  Home,
  Landmark,
  LogOut,
  Menu,
  MonitorSmartphone,
  Package,
  Plus,
  Search,
  Settings,
  ShoppingBag,
  Users,
  Wallet,
  Wrench,
  X,
} from 'lucide-react';
import { AuthView } from './components/AuthView.js';
import { DashboardView, HomeTimeframe } from './components/DashboardView.js';
import { DocumentEditor } from './components/DocumentEditor.js';
import { DocumentsListView } from './components/DocumentsListView.js';
import { ItemsView } from './components/ItemsView.js';
import {
  CashBankView,
  ChequesView,
  ExpensesView,
  LoansView,
  OtherIncomeView,
  VouchersView,
} from './components/OperationsViews.js';
import { PartiesView, PartyWithStats } from './components/PartiesView.js';
import { POSView } from './components/POSView.js';
import { PrintPreviewModal } from './components/PrintPreviewModal.js';
import { ReportsView } from './components/ReportsView.js';
import { SettingsView } from './components/SettingsView.js';
import { UploadPurchaseBillModal } from './components/UploadPurchaseBillModal.js';
import { UtilitiesView } from './components/UtilitiesView.js';
import {
  apiClient,
  extractOAuthParams,
  getStoredToken,
  isNativeMobileApp,
  setStoredToken,
} from './lib/api.js';
import { DOCUMENT_TYPE_META } from './lib/formatters.js';

type NavView =
  | 'home'
  | 'parties'
  | 'items'
  | 'documents'
  | 'pos'
  | 'payment_in'
  | 'payment_out'
  | 'expenses'
  | 'other_income'
  | 'cash_bank'
  | 'cheques'
  | 'loans'
  | 'reports'
  | 'utilities'
  | 'settings';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface EditorTab {
  tabId: string;
  title: string;
  initialType: DocumentType;
  editing: BillingDocument | null;
  duplicateFrom: BillingDocument | null;
  prefill?: Partial<BillingDocument> | null;
}

function getDateRangeForTimeframe(tf: HomeTimeframe): { from: string; to: string } {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const fmt = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

  if (tf === 'THIS_MONTH') {
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    return { from: fmt(start), to: fmt(now) };
  }
  if (tf === 'LAST_MONTH') {
    const start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const end = new Date(now.getFullYear(), now.getMonth(), 0);
    return { from: fmt(start), to: fmt(end) };
  }
  if (tf === 'THIS_FY') {
    const fyStartYear = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
    return { from: `${fyStartYear}-04-01`, to: `${fyStartYear + 1}-03-31` };
  }
  return { from: '', to: '' };
}

export function App() {
  const [booting, setBooting] = useState(true);
  const [authError, setAuthError] = useState('');
  const [user, setUser] = useState<User | null>(null);
  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [activeBusinessId, setActiveBusinessId] = useState<string>('');

  const [navView, setNavView] = useState<NavView>('home');
  const [docTypeFilter, setDocTypeFilter] = useState<DocumentType | 'ALL'>('ALL');
  const [homeTimeframe, setHomeTimeframe] = useState<HomeTimeframe>('ALL');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [sidebarSearch, setSidebarSearch] = useState('');
  const [saleMenuOpen, setSaleMenuOpen] = useState(true);
  const [purchaseMenuOpen, setPurchaseMenuOpen] = useState(true);
  const [bankMenuOpen, setBankMenuOpen] = useState(true);
  const [addMoreOpen, setAddMoreOpen] = useState(false);
  const [calcOpen, setCalcOpen] = useState(false);

  const [dashboardSummary, setDashboardSummary] = useState<DashboardSummary | null>(null);
  const [documents, setDocuments] = useState<BillingDocument[]>([]);
  const [parties, setParties] = useState<PartyWithStats[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [expenses, setExpenses] = useState<ExpenseRecord[]>([]);
  const [otherIncomes, setOtherIncomes] = useState<OtherIncomeRecord[]>([]);
  const [vouchers, setVouchers] = useState<PartyPaymentVoucher[]>([]);
  const [cashInHand, setCashInHand] = useState(0);
  const [bankAccounts, setBankAccounts] = useState<BankAccount[]>([]);
  const [cashAdjustments, setCashAdjustments] = useState<CashAdjustment[]>([]);
  const [cheques, setCheques] = useState<ChequeRecord[]>([]);
  const [loans, setLoans] = useState<LoanAccount[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [syncError, setSyncError] = useState('');

  const [openTabs, setOpenTabs] = useState<EditorTab[]>([]);
  const [activeEditorTabId, setActiveEditorTabId] = useState<string | null>(null);

  const [printingDoc, setPrintingDoc] = useState<BillingDocument | null>(null);
  const [showUploadBillModal, setShowUploadBillModal] = useState(false);
  const [createTrigger, setCreateTrigger] = useState<{ view: NavView; nonce: number }>({
    view: 'home',
    nonce: 0,
  });
  const [toastNotice, setToastNotice] = useState('');
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const addMoreRef = React.useRef<HTMLDivElement | null>(null);

  const safeBusinesses = Array.isArray(businesses) ? businesses : [];
  const activeBusiness =
    safeBusinesses.find((b) => b.id === activeBusinessId) || safeBusinesses[0] || null;

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  useEffect(() => {
    if (!addMoreOpen) return;
    const onPointer = (e: MouseEvent) => {
      if (addMoreRef.current && !addMoreRef.current.contains(e.target as Node)) {
        setAddMoreOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAddMoreOpen(false);
    };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [addMoreOpen]);

  const handleOAuthCallbackUrl = useCallback(async (rawUrl: string): Promise<boolean> => {
    const { accessToken, googleHandoff, error } = extractOAuthParams(rawUrl);
    if (error) {
      setAuthError(error);
      if (typeof window !== 'undefined' && (window.location.hash || window.location.search)) {
        window.history.replaceState({}, document.title, window.location.pathname || '/');
      }
      return true;
    }
    if (!accessToken && !googleHandoff) return false;
    setAuthError('');
    setBooting(true);
    try {
      const res = await apiClient.completeGoogleAuth(
        googleHandoff ? { googleHandoff } : { supabaseAccessToken: accessToken },
      );
      const list = Array.isArray(res?.businesses) ? res.businesses : [];
      if (!res?.token || !res?.user || list.length === 0) {
        throw new Error('Could not load workspace after Google login.');
      }
      setStoredToken(res.token);
      setUser(res.user);
      setBusinesses(list);
      setActiveBusinessId(list[0].id);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Google sign-in failed');
    } finally {
      if (typeof window !== 'undefined' && (window.location.hash || window.location.search)) {
        window.history.replaceState({}, document.title, window.location.pathname || '/');
      }
      setBooting(false);
    }
    return true;
  }, []);

  useEffect(() => {
    let active = true;
    let removeUrlListener: (() => void) | undefined;

    (async () => {
      const handledInitial = await handleOAuthCallbackUrl(window.location.href);
      if (handledInitial || !active) return;

      const token = getStoredToken();
      if (!token) {
        setBooting(false);
        return;
      }
      try {
        const res = await apiClient.me();
        const list = Array.isArray(res?.businesses) ? res.businesses : [];
        if (!res?.user || list.length === 0) {
          throw new Error('Invalid session');
        }
        if (active) {
          setUser(res.user);
          setBusinesses(list);
          setActiveBusinessId(list[0].id);
        }
      } catch {
        setStoredToken('');
      } finally {
        if (active) setBooting(false);
      }
    })();

    if (isNativeMobileApp()) {
      Promise.all([import('@capacitor/app'), import('@capacitor/browser')])
        .then(async ([{ App: CapApp }, { Browser }]) => {
          const handle = await CapApp.addListener('appUrlOpen', async ({ url }) => {
            if (url && url.startsWith('ajaykavyapar://auth-callback')) {
              try {
                await Browser.close();
              } catch {
                // Ignore if Custom Tab already closed
              }
              await handleOAuthCallbackUrl(url);
            }
          });
          removeUrlListener = () => {
            handle.remove().catch(() => undefined);
          };
        })
        .catch(() => undefined);
    }

    return () => {
      active = false;
      removeUrlListener?.();
    };
  }, [handleOAuthCallbackUrl]);

  const refreshBusinessData = useCallback(
    async (businessId: string, tf: HomeTimeframe = homeTimeframe) => {
      if (!businessId) return;
      setLoadingData(true);
      setSyncError('');
      try {
        const range = getDateRangeForTimeframe(tf);
        const [
          dashRes,
          docsRes,
          partiesRes,
          itemsRes,
          expRes,
          incRes,
          voucherRes,
          bankRes,
          chequesRes,
          loansRes,
          meRes,
        ] = await Promise.all([
          apiClient.getDashboard(businessId, range.from, range.to),
          apiClient.listDocuments(businessId),
          apiClient.listParties(businessId),
          apiClient.listItems(businessId),
          apiClient.listExpenses(businessId),
          apiClient.listOtherIncomes(businessId),
          apiClient.listVouchers(businessId),
          apiClient.listBankAccounts(businessId),
          apiClient.listCheques(businessId),
          apiClient.listLoans(businessId),
          apiClient.me().catch(() => null),
        ]);
        if (meRes?.businesses?.length) {
          setBusinesses(meRes.businesses);
        }
        setDashboardSummary(dashRes.summary);
        setDocuments(docsRes.documents);
        setParties(partiesRes.parties);
        setItems(itemsRes.items);
        setExpenses(expRes.expenses);
        setOtherIncomes(incRes.otherIncomes);
        setVouchers(voucherRes.vouchers);
        setCashInHand(bankRes.cashInHand);
        setBankAccounts(bankRes.bankAccounts);
        setCashAdjustments(bankRes.cashAdjustments);
        setCheques(chequesRes.cheques);
        setLoans(loansRes.loans);
      } catch (err) {
        setSyncError(err instanceof Error ? err.message : 'Failed to sync cloud data');
      } finally {
        setLoadingData(false);
      }
    },
    [homeTimeframe],
  );

  useEffect(() => {
    if (activeBusiness?.id) {
      refreshBusinessData(activeBusiness.id, homeTimeframe);
    }
  }, [activeBusiness?.id, homeTimeframe, refreshBusinessData]);

  const openEditorTab = useCallback(
    (
      initialType: DocumentType,
      editing: BillingDocument | null = null,
      duplicateFrom: BillingDocument | null = null,
      prefill: Partial<BillingDocument> | null = null,
    ) => {
      const tabId = `tab-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const title = editing
        ? editing.documentNumber
        : prefill?.documentNumber
          ? `Bill ${prefill.documentNumber}`
          : `New ${DOCUMENT_TYPE_META[initialType].shortLabel}`;
      setOpenTabs((prev) => [
        ...prev,
        { tabId, title, initialType, editing, duplicateFrom, prefill },
      ]);
      setActiveEditorTabId(tabId);
      setMobileNavOpen(false);
      setAddMoreOpen(false);
    },
    [],
  );

  function closeEditorTab(tabId: string) {
    setOpenTabs((prev) => {
      const next = prev.filter((t) => t.tabId !== tabId);
      if (activeEditorTabId === tabId) {
        setActiveEditorTabId(next[next.length - 1]?.tabId || null);
      }
      return next;
    });
  }

  useEffect(() => {
    if (!activeBusiness) return;
    const params = new URLSearchParams(window.location.search);
    const action = params.get('action');
    if (action === 'new-invoice') {
      openEditorTab('TAX_INVOICE');
      window.history.replaceState({}, '', '/');
    } else if (action === 'new-estimate') {
      openEditorTab('ESTIMATE');
      window.history.replaceState({}, '', '/');
    }
  }, [activeBusiness, openEditorTab]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        openEditorTab('TAX_INVOICE');
      } else if (e.altKey && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        openEditorTab('PURCHASE_BILL');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [openEditorTab]);

  async function handleOpenPrint(doc: BillingDocument) {
    if (!activeBusiness) return;
    if (doc.lines && doc.lines.length > 0) {
      setPrintingDoc(doc);
      return;
    }
    try {
      const full = await apiClient.getDocument(activeBusiness.id, doc.id);
      setPrintingDoc(full.document);
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'Failed to load document for print');
    }
  }

  async function handleEditDocument(doc: BillingDocument) {
    if (!activeBusiness) return;
    try {
      const full = doc.lines?.length
        ? doc
        : (await apiClient.getDocument(activeBusiness.id, doc.id)).document;
      openEditorTab(full.documentType, full, null);
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'Failed to load document');
    }
  }

  async function handleDuplicateDocument(doc: BillingDocument) {
    if (!activeBusiness) return;
    try {
      const full = doc.lines?.length
        ? doc
        : (await apiClient.getDocument(activeBusiness.id, doc.id)).document;
      openEditorTab(full.documentType, null, full);
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'Failed to duplicate document');
    }
  }

  async function handleConvertEstimate(doc: BillingDocument) {
    if (!activeBusiness) return;
    try {
      const res = await apiClient.convertEstimateToInvoice(activeBusiness.id, doc.id);
      await refreshBusinessData(activeBusiness.id);
      setPrintingDoc(res.document);
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'Failed to convert document to invoice');
    }
  }

  async function handleDeleteDocument(doc: BillingDocument) {
    if (!activeBusiness) return;
    if (!window.confirm(`Delete ${doc.documentNumber} (${doc.partyName})?`)) return;
    try {
      await apiClient.deleteDocument(activeBusiness.id, doc.id);
      await refreshBusinessData(activeBusiness.id);
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'Failed to delete document');
    }
  }

  async function handleInstallPwa() {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === 'accepted') setInstallPrompt(null);
  }

  function handleLogout() {
    setStoredToken('');
    setUser(null);
    setBusinesses([]);
    setActiveBusinessId('');
    setOpenTabs([]);
    setActiveEditorTabId(null);
  }

  if (booting) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#1e2636] text-white text-sm">
        Connecting to Prime Kishan...
      </div>
    );
  }

  if (!user || !activeBusiness) {
    return (
      <AuthView
        externalError={authError}
        onSuccess={({ user: u, businesses: b }) => {
          setAuthError('');
          const list = Array.isArray(b) ? b : [];
          setUser(u);
          setBusinesses(list);
          if (list[0]) setActiveBusinessId(list[0].id);
        }}
      />
    );
  }

  const activeEditorTab = openTabs.find((t) => t.tabId === activeEditorTabId) || null;
  const sideQ = sidebarSearch.trim().toLowerCase();

  function navigateTo(view: NavView, docFilter?: DocumentType | 'ALL') {
    setActiveEditorTabId(null);
    setNavView(view);
    if (docFilter !== undefined) setDocTypeFilter(docFilter);
    setMobileNavOpen(false);
  }

  function navigateAndCreate(view: NavView) {
    navigateTo(view);
    setCreateTrigger((prev) => ({ view, nonce: prev.nonce + 1 }));
  }

  return (
    <div className="min-h-screen flex bg-[#f3f5f8] text-slate-900">
      {mobileNavOpen && (
        <div
          className="no-print fixed inset-0 z-30 bg-slate-900/50 lg:hidden"
          onClick={() => setMobileNavOpen(false)}
          aria-hidden="true"
        />
      )}
      {/* Vyapar Dark Charcoal/Navy Sidebar */}
      <aside
        className={`no-print fixed inset-y-0 left-0 z-40 w-64 bg-[#1e2636] text-slate-200 flex flex-col transform transition-transform lg:static lg:translate-x-0 ${
          mobileNavOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="p-3.5 border-b border-slate-700/70 space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <img src="/icon.svg" alt="Prime Kishan" className="w-8 h-8 rounded-lg" />
              <div>
                <div className="font-extrabold text-sm text-white tracking-tight">Prime Kishan</div>
                <div className="text-[10px] text-emerald-400 flex items-center gap-1">
                  <Cloud className="w-3 h-3" /> Cloud Synced
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              className="lg:hidden p-1 text-slate-400 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <select
              value={activeBusiness.id}
              onChange={(e) => {
                setActiveBusinessId(e.target.value);
                setOpenTabs([]);
                setActiveEditorTabId(null);
              }}
              className="w-full px-2 py-1.5 rounded bg-[#2a3447] border border-slate-600/60 text-xs font-semibold text-white outline-none"
            >
              {businesses.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={sidebarSearch}
              onChange={(e) => setSidebarSearch(e.target.value)}
              placeholder="Open Anything..."
              className="w-full pl-8 pr-2.5 py-1.5 rounded bg-[#141a26] border border-slate-700 text-xs text-slate-200 placeholder-slate-500 outline-none focus:border-blue-500"
            />
          </div>
        </div>

        <nav className="flex-1 px-2 py-2.5 space-y-0.5 overflow-y-auto text-[13px]">
          <SideItem
            active={!activeEditorTab && navView === 'home'}
            icon={<Home className="w-4 h-4" />}
            label="Home"
            onClick={() => navigateTo('home')}
            hidden={Boolean(sideQ && !'home'.includes(sideQ))}
          />

          <SideItem
            active={!activeEditorTab && navView === 'parties'}
            icon={<Users className="w-4 h-4" />}
            label="Parties"
            onClick={() => navigateTo('parties')}
            hidden={Boolean(sideQ && !'parties customers suppliers'.includes(sideQ))}
          />

          <SideItem
            active={!activeEditorTab && navView === 'items'}
            icon={<Package className="w-4 h-4" />}
            label="Items"
            onClick={() => navigateTo('items')}
            hidden={Boolean(sideQ && !'items inventory stock'.includes(sideQ))}
          />

          {/* Sale Group */}
          <div className="pt-1">
            <button
              type="button"
              onClick={() => setSaleMenuOpen((v) => !v)}
              className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-slate-300 hover:bg-slate-800/70 font-semibold text-xs uppercase tracking-wider cursor-pointer"
            >
              <span className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-rose-400" /> Sale
              </span>
              {saleMenuOpen ? (
                <ChevronDown className="w-3.5 h-3.5" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5" />
              )}
            </button>
            {saleMenuOpen && (
              <div className="pl-3 space-y-0.5 mt-0.5">
                <SideSubItem
                  label="Sale Invoices"
                  active={!activeEditorTab && navView === 'documents' && docTypeFilter === 'TAX_INVOICE'}
                  onClick={() => navigateTo('documents', 'TAX_INVOICE')}
                  onPlus={() => openEditorTab('TAX_INVOICE')}
                  hidden={Boolean(sideQ && !'sale invoices'.includes(sideQ))}
                />
                <SideSubItem
                  label="Estimate / Quotation"
                  active={!activeEditorTab && navView === 'documents' && docTypeFilter === 'ESTIMATE'}
                  onClick={() => navigateTo('documents', 'ESTIMATE')}
                  onPlus={() => openEditorTab('ESTIMATE')}
                  hidden={Boolean(sideQ && !'estimate quotation'.includes(sideQ))}
                />
                <SideSubItem
                  label="Payment In"
                  active={!activeEditorTab && navView === 'payment_in'}
                  onClick={() => navigateTo('payment_in')}
                  onPlus={() => navigateAndCreate('payment_in')}
                  hidden={Boolean(sideQ && !'payment in'.includes(sideQ))}
                />
                <SideSubItem
                  label="Sale Order"
                  active={!activeEditorTab && navView === 'documents' && docTypeFilter === 'SALE_ORDER'}
                  onClick={() => navigateTo('documents', 'SALE_ORDER')}
                  onPlus={() => openEditorTab('SALE_ORDER')}
                  hidden={Boolean(sideQ && !'sale order'.includes(sideQ))}
                />
                <SideSubItem
                  label="Delivery Challan"
                  active={!activeEditorTab && navView === 'documents' && docTypeFilter === 'DELIVERY_CHALLAN'}
                  onClick={() => navigateTo('documents', 'DELIVERY_CHALLAN')}
                  onPlus={() => openEditorTab('DELIVERY_CHALLAN')}
                  hidden={Boolean(sideQ && !'delivery challan'.includes(sideQ))}
                />
                <SideSubItem
                  label="Sale Return / Cr. Note"
                  active={!activeEditorTab && navView === 'documents' && docTypeFilter === 'CREDIT_NOTE'}
                  onClick={() => navigateTo('documents', 'CREDIT_NOTE')}
                  onPlus={() => openEditorTab('CREDIT_NOTE')}
                  hidden={Boolean(sideQ && !'sale return credit note'.includes(sideQ))}
                />
                <SideSubItem
                  label="POS Billing"
                  active={!activeEditorTab && navView === 'pos'}
                  onClick={() => navigateTo('pos')}
                  hidden={Boolean(sideQ && !'pos retail billing'.includes(sideQ))}
                />
              </div>
            )}
          </div>

          {/* Purchase & Expense Group */}
          <div className="pt-1">
            <button
              type="button"
              onClick={() => setPurchaseMenuOpen((v) => !v)}
              className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-slate-300 hover:bg-slate-800/70 font-semibold text-xs uppercase tracking-wider cursor-pointer"
            >
              <span className="flex items-center gap-2">
                <ShoppingBag className="w-4 h-4 text-blue-400" /> Purchase &amp; Expense
              </span>
              {purchaseMenuOpen ? (
                <ChevronDown className="w-3.5 h-3.5" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5" />
              )}
            </button>
            {purchaseMenuOpen && (
              <div className="pl-3 space-y-0.5 mt-0.5">
                <SideSubItem
                  label="Purchase Bills"
                  active={!activeEditorTab && navView === 'documents' && docTypeFilter === 'PURCHASE_BILL'}
                  onClick={() => navigateTo('documents', 'PURCHASE_BILL')}
                  onPlus={() => openEditorTab('PURCHASE_BILL')}
                  hidden={Boolean(sideQ && !'purchase bills'.includes(sideQ))}
                />
                <SideSubItem
                  label="Upload Purchase Bill"
                  active={showUploadBillModal}
                  onClick={() => {
                    setShowUploadBillModal(true);
                    setMobileNavOpen(false);
                  }}
                  onPlus={() => {
                    setShowUploadBillModal(true);
                    setMobileNavOpen(false);
                  }}
                  hidden={Boolean(sideQ && !'upload purchase bill scan'.includes(sideQ))}
                />
                <SideSubItem
                  label="Payment Out"
                  active={!activeEditorTab && navView === 'payment_out'}
                  onClick={() => navigateTo('payment_out')}
                  onPlus={() => navigateAndCreate('payment_out')}
                  hidden={Boolean(sideQ && !'payment out'.includes(sideQ))}
                />
                <SideSubItem
                  label="Expenses"
                  active={!activeEditorTab && navView === 'expenses'}
                  onClick={() => navigateTo('expenses')}
                  onPlus={() => navigateAndCreate('expenses')}
                  hidden={Boolean(sideQ && !'expenses'.includes(sideQ))}
                />
                <SideSubItem
                  label="Purchase Return / Dr. Note"
                  active={!activeEditorTab && navView === 'documents' && docTypeFilter === 'DEBIT_NOTE'}
                  onClick={() => navigateTo('documents', 'DEBIT_NOTE')}
                  onPlus={() => openEditorTab('DEBIT_NOTE')}
                  hidden={Boolean(sideQ && !'purchase return debit note'.includes(sideQ))}
                />
                <SideSubItem
                  label="Other Income"
                  active={!activeEditorTab && navView === 'other_income'}
                  onClick={() => navigateTo('other_income')}
                  onPlus={() => navigateAndCreate('other_income')}
                  hidden={Boolean(sideQ && !'other income'.includes(sideQ))}
                />
              </div>
            )}
          </div>

          {/* Cash & Bank Group */}
          <div className="pt-1">
            <button
              type="button"
              onClick={() => setBankMenuOpen((v) => !v)}
              className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-slate-300 hover:bg-slate-800/70 font-semibold text-xs uppercase tracking-wider cursor-pointer"
            >
              <span className="flex items-center gap-2">
                <Landmark className="w-4 h-4 text-emerald-400" /> Cash &amp; Bank
              </span>
              {bankMenuOpen ? (
                <ChevronDown className="w-3.5 h-3.5" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5" />
              )}
            </button>
            {bankMenuOpen && (
              <div className="pl-3 space-y-0.5 mt-0.5">
                <SideSubItem
                  label="Bank & Cash Accounts"
                  active={!activeEditorTab && navView === 'cash_bank'}
                  onClick={() => navigateTo('cash_bank')}
                  hidden={Boolean(sideQ && !'bank cash accounts'.includes(sideQ))}
                />
                <SideSubItem
                  label="Cheques"
                  active={!activeEditorTab && navView === 'cheques'}
                  onClick={() => navigateTo('cheques')}
                  hidden={Boolean(sideQ && !'cheques pdc'.includes(sideQ))}
                />
                <SideSubItem
                  label="Loan Accounts"
                  active={!activeEditorTab && navView === 'loans'}
                  onClick={() => navigateTo('loans')}
                  hidden={Boolean(sideQ && !'loan accounts emi'.includes(sideQ))}
                />
              </div>
            )}
          </div>

          <div className="pt-1 space-y-0.5">
            <SideItem
              active={!activeEditorTab && navView === 'reports'}
              icon={<BarChart3 className="w-4 h-4" />}
              label="Reports"
              onClick={() => navigateTo('reports')}
              hidden={Boolean(
                sideQ &&
                  !'reports gstr1 gstr3b daybook profit loss balance sheet cash flow'.includes(sideQ),
              )}
            />
            <SideItem
              active={!activeEditorTab && navView === 'utilities'}
              icon={<Wrench className="w-4 h-4" />}
              label="Utilities (Import / Barcode)"
              onClick={() => navigateTo('utilities')}
              hidden={Boolean(
                sideQ && !'utilities barcode import csv bulk update restore backup'.includes(sideQ),
              )}
            />
            <SideItem
              active={!activeEditorTab && navView === 'settings'}
              icon={<Settings className="w-4 h-4" />}
              label="Settings & Backup"
              onClick={() => navigateTo('settings')}
              hidden={Boolean(sideQ && !'settings backup print theme'.includes(sideQ))}
            />
          </div>
        </nav>

        <div className="p-3 border-t border-slate-700/70 space-y-2">
          {installPrompt && (
            <button
              type="button"
              onClick={handleInstallPwa}
              className="w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> Install App
            </button>
          )}
          <div className="flex items-center justify-between px-1">
            <div className="truncate">
              <div className="text-xs font-semibold text-white truncate">{user.name}</div>
              <div className="text-[10px] text-slate-400 truncate">{user.email}</div>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              title="Sign Out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Right Workspace */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="no-print sticky top-0 z-30 bg-white border-b border-slate-200 px-4 lg:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-1.5 rounded-lg border border-slate-200 text-slate-700"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div>
              <h1 className="text-sm font-bold text-slate-900 leading-tight">
                {activeBusiness.name}
              </h1>
              <p className="text-[11px] text-slate-500">
                {activeBusiness.gstin
                  ? `GSTIN: ${activeBusiness.gstin}`
                  : `${activeBusiness.stateName} (${activeBusiness.registrationType})`}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 relative">
            <button
              type="button"
              onClick={() => openEditorTab('TAX_INVOICE')}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-[#ed1c24] hover:bg-red-700 text-white text-xs font-bold shadow-xs cursor-pointer"
              title="Shortcut: Alt + S"
            >
              <Plus className="w-3.5 h-3.5" /> Add Sale
            </button>

            <button
              type="button"
              onClick={() => openEditorTab('PURCHASE_BILL')}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-xs cursor-pointer"
              title="Shortcut: Alt + P"
            >
              <Plus className="w-3.5 h-3.5" /> Add Purchase
            </button>

            <div className="relative" ref={addMoreRef}>
              <button
                type="button"
                onClick={() => setAddMoreOpen((v) => !v)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                + Add More <ChevronDown className="w-3.5 h-3.5" />
              </button>
              {addMoreOpen && (
                <div className="absolute left-0 sm:left-auto sm:right-0 mt-1.5 w-52 max-w-[calc(100vw-2rem)] bg-white rounded-xl shadow-xl border border-slate-200 py-1.5 z-40 text-xs">
                  {(
                    [
                      { label: 'Estimate / Quotation', fn: () => openEditorTab('ESTIMATE') },
                      { label: 'Sale Order', fn: () => openEditorTab('SALE_ORDER') },
                      { label: 'Delivery Challan', fn: () => openEditorTab('DELIVERY_CHALLAN') },
                      { label: 'Sale Return / Credit Note', fn: () => openEditorTab('CREDIT_NOTE') },
                      {
                        label: 'Upload Purchase Bill',
                        fn: () => {
                          setAddMoreOpen(false);
                          setShowUploadBillModal(true);
                        },
                      },
                      { label: 'Purchase Return / Debit Note', fn: () => openEditorTab('DEBIT_NOTE') },
                      {
                        label: 'Payment-In Receipt',
                        fn: () => {
                          setAddMoreOpen(false);
                          navigateTo('payment_in');
                        },
                      },
                      {
                        label: 'Payment-Out Voucher',
                        fn: () => {
                          setAddMoreOpen(false);
                          navigateTo('payment_out');
                        },
                      },
                      {
                        label: 'Expense',
                        fn: () => {
                          setAddMoreOpen(false);
                          navigateTo('expenses');
                        },
                      },
                      {
                        label: 'Other Income',
                        fn: () => {
                          setAddMoreOpen(false);
                          navigateTo('other_income');
                        },
                      },
                    ] as Array<{ label: string; fn: () => void }>
                  ).map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      onClick={item.fn}
                      className="w-full text-left px-3.5 py-2 hover:bg-slate-50 font-medium text-slate-700 cursor-pointer"
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => navigateTo('pos')}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
            >
              <MonitorSmartphone className="w-3.5 h-3.5" /> POS
            </button>

            <button
              type="button"
              onClick={() => setCalcOpen((v) => !v)}
              className="p-2 rounded-full border border-slate-200 hover:bg-slate-100 text-slate-700 cursor-pointer"
              title="Quick Calculator"
            >
              <Calculator className="w-4 h-4" />
            </button>
          </div>
        </header>

        {openTabs.length > 0 && (
          <div className="no-print bg-slate-200/80 border-b border-slate-300 px-4 flex items-center gap-1.5 overflow-x-auto pt-1.5">
            <button
              type="button"
              onClick={() => setActiveEditorTabId(null)}
              className={`whitespace-nowrap shrink-0 px-3 py-1.5 rounded-t-lg text-xs font-semibold cursor-pointer ${
                !activeEditorTab
                  ? 'bg-[#f3f5f8] text-slate-900 border-t border-x border-slate-300'
                  : 'text-slate-600 hover:bg-slate-200'
              }`}
            >
              Workspace
            </button>
            {openTabs.map((tab) => {
              const active = activeEditorTabId === tab.tabId;
              return (
                <div
                  key={tab.tabId}
                  className={`whitespace-nowrap shrink-0 inline-flex items-center gap-2 px-3 py-1.5 rounded-t-lg text-xs font-semibold cursor-pointer ${
                    active
                      ? 'bg-[#f3f5f8] text-blue-800 border-t border-x border-slate-300'
                      : 'bg-slate-300/60 text-slate-600 hover:bg-slate-300'
                  }`}
                >
                  <span onClick={() => setActiveEditorTabId(tab.tabId)}>{tab.title}</span>
                  <button
                    type="button"
                    onClick={() => closeEditorTab(tab.tabId)}
                    className="text-slate-400 hover:text-rose-600 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              );
            })}
          </div>
        )}

        <main
          className={`${printingDoc ? 'no-print ' : ''}flex-1 p-3 sm:p-4 lg:p-5 max-w-[1440px] w-full mx-auto`}
        >
          {toastNotice && (
            <div className="no-print mb-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-center justify-between gap-2">
              <span className="font-medium">{toastNotice}</span>
              <button
                type="button"
                onClick={() => setToastNotice('')}
                className="text-emerald-700 hover:text-emerald-900 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}
          {syncError && (
            <div className="no-print mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm flex items-center justify-between gap-2">
              <span>{syncError}</span>
              <button
                type="button"
                onClick={() => setSyncError('')}
                className="text-red-700 hover:text-red-900 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {activeEditorTab ? (
            <DocumentEditor
              key={activeEditorTab.tabId}
              business={activeBusiness}
              parties={parties}
              items={items}
              existingInvoices={documents}
              initialType={activeEditorTab.initialType}
              editingDocument={activeEditorTab.editing}
              duplicateFromDocument={activeEditorTab.duplicateFrom}
              prefillDocument={activeEditorTab.prefill}
              onCancel={() => closeEditorTab(activeEditorTab.tabId)}
              onSaved={async (savedDoc, mode) => {
                await refreshBusinessData(activeBusiness.id);
                if (mode !== 'new') {
                  closeEditorTab(activeEditorTab.tabId);
                  setNavView('documents');
                  setDocTypeFilter(savedDoc.documentType);
                }
                if (savedDoc.documentType === 'PURCHASE_BILL') {
                  setToastNotice(
                    `Purchase Bill ${savedDoc.documentNumber} saved & synced stock (${savedDoc.lines.length} line item${savedDoc.lines.length === 1 ? '' : 's'}).`,
                  );
                }
                if (mode === 'print') setPrintingDoc(savedDoc);
              }}
              onQuickCreateParty={async (payload) => {
                const res = await apiClient.createParty(activeBusiness.id, payload);
                await refreshBusinessData(activeBusiness.id);
                return res.party;
              }}
              onQuickCreateItem={async (payload) => {
                const res = await apiClient.createItem(activeBusiness.id, payload);
                await refreshBusinessData(activeBusiness.id);
                return res.item;
              }}
            />
          ) : navView === 'home' ? (
            <DashboardView
              summary={dashboardSummary}
              loading={loadingData}
              timeframe={homeTimeframe}
              onChangeTimeframe={setHomeTimeframe}
              onCreateDocument={(type) => openEditorTab(type)}
              onPrintDocument={handleOpenPrint}
              onOpenDocuments={(type = 'ALL') => navigateTo('documents', type)}
              onConvertEstimate={handleConvertEstimate}
              onOpenPos={() => navigateTo('pos')}
              onOpenReports={() => navigateTo('reports')}
              onOpenCheques={() => navigateTo('cheques')}
              onOpenLoans={() => navigateTo('loans')}
              onUploadPurchaseBill={() => setShowUploadBillModal(true)}
            />
          ) : navView === 'documents' ? (
            <DocumentsListView
              documents={documents}
              loading={loadingData}
              activeTypeFilter={docTypeFilter}
              onChangeTypeFilter={setDocTypeFilter}
              onCreateNew={(type) => openEditorTab(type)}
              onEdit={handleEditDocument}
              onDuplicate={handleDuplicateDocument}
              onPrint={handleOpenPrint}
              onDelete={handleDeleteDocument}
              onConvertEstimate={handleConvertEstimate}
              onUploadPurchaseBill={() => setShowUploadBillModal(true)}
              onRecordPayment={async (doc, payload) => {
                await apiClient.recordPayment(activeBusiness.id, doc.id, payload);
                await refreshBusinessData(activeBusiness.id);
              }}
              onExportCsv={() => apiClient.downloadCsv(activeBusiness.id)}
            />
          ) : navView === 'parties' ? (
            <PartiesView
              businessId={activeBusiness.id}
              parties={parties}
              onCreateParty={async (payload) => {
                const res = await apiClient.createParty(activeBusiness.id, payload);
                await refreshBusinessData(activeBusiness.id);
                return res.party;
              }}
              onUpdateParty={async (id, payload) => {
                const res = await apiClient.updateParty(activeBusiness.id, id, payload);
                await refreshBusinessData(activeBusiness.id);
                return res.party;
              }}
              onDeleteParty={async (id) => {
                if (!window.confirm('Delete this party?')) return;
                await apiClient.deleteParty(activeBusiness.id, id);
                await refreshBusinessData(activeBusiness.id);
              }}
              onPrintDocument={handleOpenPrint}
              onQuickVoucher={(_party, vType) =>
                navigateTo(vType === 'PAYMENT_IN' ? 'payment_in' : 'payment_out')
              }
            />
          ) : navView === 'items' ? (
            <ItemsView
              businessId={activeBusiness.id}
              items={items}
              onCreateItem={async (payload) => {
                const res = await apiClient.createItem(activeBusiness.id, payload);
                await refreshBusinessData(activeBusiness.id);
                return res.item;
              }}
              onUpdateItem={async (id, payload) => {
                const res = await apiClient.updateItem(activeBusiness.id, id, payload);
                await refreshBusinessData(activeBusiness.id);
                return res.item;
              }}
              onDeleteItem={async (id) => {
                if (!window.confirm('Delete this item?')) return;
                await apiClient.deleteItem(activeBusiness.id, id);
                await refreshBusinessData(activeBusiness.id);
              }}
              onAdjustStock={async (itemId, payload) => {
                await apiClient.adjustItemStock(activeBusiness.id, itemId, payload);
                await refreshBusinessData(activeBusiness.id);
              }}
            />
          ) : navView === 'pos' ? (
            <POSView
              business={activeBusiness}
              items={items}
              parties={parties}
              onCompleted={async (doc, openPrint) => {
                await refreshBusinessData(activeBusiness.id);
                if (openPrint) setPrintingDoc(doc);
              }}
            />
          ) : navView === 'payment_in' || navView === 'payment_out' ? (
            <VouchersView
              voucherType={navView === 'payment_in' ? 'PAYMENT_IN' : 'PAYMENT_OUT'}
              vouchers={vouchers}
              parties={parties}
              documents={documents}
              openCreateTrigger={createTrigger.view === navView ? createTrigger.nonce : 0}
              onCreateVoucher={async (payload) => {
                await apiClient.createVoucher(activeBusiness.id, payload);
                await refreshBusinessData(activeBusiness.id);
              }}
              onDeleteVoucher={async (id) => {
                await apiClient.deleteVoucher(activeBusiness.id, id);
                await refreshBusinessData(activeBusiness.id);
              }}
            />
          ) : navView === 'expenses' ? (
            <ExpensesView
              expenses={expenses}
              openCreateTrigger={createTrigger.view === 'expenses' ? createTrigger.nonce : 0}
              onCreateExpense={async (payload) => {
                await apiClient.createExpense(activeBusiness.id, payload);
                await refreshBusinessData(activeBusiness.id);
              }}
              onDeleteExpense={async (id) => {
                await apiClient.deleteExpense(activeBusiness.id, id);
                await refreshBusinessData(activeBusiness.id);
              }}
            />
          ) : navView === 'other_income' ? (
            <OtherIncomeView
              otherIncomes={otherIncomes}
              openCreateTrigger={createTrigger.view === 'other_income' ? createTrigger.nonce : 0}
              onCreateIncome={async (payload) => {
                await apiClient.createOtherIncome(activeBusiness.id, payload);
                await refreshBusinessData(activeBusiness.id);
              }}
              onDeleteIncome={async (id) => {
                await apiClient.deleteOtherIncome(activeBusiness.id, id);
                await refreshBusinessData(activeBusiness.id);
              }}
            />
          ) : navView === 'cash_bank' ? (
            <CashBankView
              cashInHand={cashInHand}
              bankAccounts={bankAccounts}
              cashAdjustments={cashAdjustments}
              onAdjustCash={async (payload) => {
                await apiClient.adjustCash(activeBusiness.id, payload);
                await refreshBusinessData(activeBusiness.id);
              }}
              onCreateBank={async (payload) => {
                await apiClient.createBankAccount(activeBusiness.id, payload);
                await refreshBusinessData(activeBusiness.id);
              }}
              onDeleteBank={async (id) => {
                await apiClient.deleteBankAccount(activeBusiness.id, id);
                await refreshBusinessData(activeBusiness.id);
              }}
            />
          ) : navView === 'cheques' ? (
            <ChequesView
              cheques={cheques}
              onCreateCheque={async (payload) => {
                await apiClient.createCheque(activeBusiness.id, payload);
                await refreshBusinessData(activeBusiness.id);
              }}
              onUpdateStatus={async (id, status) => {
                await apiClient.updateChequeStatus(activeBusiness.id, id, status);
                await refreshBusinessData(activeBusiness.id);
              }}
              onDeleteCheque={async (id) => {
                await apiClient.deleteCheque(activeBusiness.id, id);
                await refreshBusinessData(activeBusiness.id);
              }}
            />
          ) : navView === 'loans' ? (
            <LoansView
              loans={loans}
              onCreateLoan={async (payload) => {
                await apiClient.createLoan(activeBusiness.id, payload);
                await refreshBusinessData(activeBusiness.id);
              }}
              onRepayLoan={async (id, amount) => {
                await apiClient.repayLoan(activeBusiness.id, id, amount);
                await refreshBusinessData(activeBusiness.id);
              }}
              onDeleteLoan={async (id) => {
                await apiClient.deleteLoan(activeBusiness.id, id);
                await refreshBusinessData(activeBusiness.id);
              }}
            />
          ) : navView === 'reports' ? (
            <ReportsView business={activeBusiness} />
          ) : navView === 'utilities' ? (
            <UtilitiesView
              business={activeBusiness}
              items={items}
              onRefresh={() => refreshBusinessData(activeBusiness.id)}
            />
          ) : (
            <SettingsView
              business={activeBusiness}
              onUpdateBusiness={async (payload) => {
                const res = await apiClient.updateBusiness(activeBusiness.id, payload);
                setBusinesses((prev) =>
                  prev.map((b) => (b.id === res.business.id ? res.business : b)),
                );
              }}
              onCreateBusiness={async (payload) => {
                const res = await apiClient.createBusiness(payload);
                setBusinesses((prev) => [...prev, res.business]);
                setActiveBusinessId(res.business.id);
              }}
              onDownloadBackup={() =>
                apiClient.downloadBackup(activeBusiness.id, activeBusiness.name)
              }
            />
          )}
        </main>
      </div>

      {showUploadBillModal && (
        <UploadPurchaseBillModal
          business={activeBusiness}
          parties={parties}
          items={items}
          onClose={() => setShowUploadBillModal(false)}
          onSaved={async (savedDoc, meta) => {
            await refreshBusinessData(activeBusiness.id);
            navigateTo('documents', 'PURCHASE_BILL');
            const extraParts: string[] = [];
            if (meta?.autoCreatedParty) extraParts.push('added new Supplier to Parties');
            if (meta?.autoAddedItemsCount) {
              extraParts.push(`added ${meta.autoAddedItemsCount} new material(s) to Inventory`);
            }
            extraParts.push(`updated stock qty on ${savedDoc.lines.length} line(s)`);
            setToastNotice(
              `Purchase Bill ${savedDoc.documentNumber} saved — ${extraParts.join(', ')}.`,
            );
          }}
          onOpenFullEditor={(prefill) => {
            setShowUploadBillModal(false);
            openEditorTab('PURCHASE_BILL', null, null, prefill);
          }}
        />
      )}

      {printingDoc && (
        <PrintPreviewModal
          business={activeBusiness}
          document={printingDoc}
          onClose={() => setPrintingDoc(null)}
        />
      )}

      {calcOpen && <QuickCalculatorPopover onClose={() => setCalcOpen(false)} />}
    </div>
  );
}

const SideItem: React.FC<{
  active: boolean;
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
  hidden?: boolean;
}> = ({ active, icon, label, onClick, hidden }) => {
  if (hidden) return null;
  return (
    <button
      type="button"
      onClick={onClick}
      className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg font-medium transition cursor-pointer ${
        active
          ? 'bg-blue-700 text-white shadow-xs'
          : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
      }`}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
};

const SideSubItem: React.FC<{
  label: string;
  active: boolean;
  onClick: () => void;
  onPlus?: () => void;
  hidden?: boolean;
}> = ({ label, active, onClick, onPlus, hidden }) => {
  if (hidden) return null;
  return (
    <div
      className={`flex items-center justify-between rounded-lg pr-1.5 transition ${
        active ? 'bg-blue-700/90 text-white' : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
      }`}
    >
      <button
        type="button"
        onClick={onClick}
        className="flex-1 text-left px-3 py-1.5 text-xs font-medium cursor-pointer"
      >
        {label}
      </button>
      {onPlus && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onPlus();
          }}
          className="p-1 rounded hover:bg-white/15 text-slate-300 hover:text-white cursor-pointer"
          title={`Create ${label}`}
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
};

const QuickCalculatorPopover: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const [expr, setExpr] = useState('');
  const [result, setResult] = useState('0');

  function safeEvalArithmetic(raw: string): number | null {
    const tokens = raw.replace(/\s+/g, '').match(/(\d+(?:\.\d+)?|[+\-*/()])/g);
    if (!tokens || tokens.join('') !== raw.replace(/\s+/g, '')) return null;
    let pos = 0;
    const parseExpr = (): number => {
      let val = parseTerm();
      while (tokens[pos] === '+' || tokens[pos] === '-') {
        const op = tokens[pos++];
        const rhs = parseTerm();
        val = op === '+' ? val + rhs : val - rhs;
      }
      return val;
    };
    const parseTerm = (): number => {
      let val = parseFactor();
      while (tokens[pos] === '*' || tokens[pos] === '/') {
        const op = tokens[pos++];
        const rhs = parseFactor();
        val = op === '*' ? val * rhs : rhs === 0 ? NaN : val / rhs;
      }
      return val;
    };
    const parseFactor = (): number => {
      const tok = tokens[pos];
      if (tok === '(') {
        pos++;
        const inner = parseExpr();
        if (tokens[pos] !== ')') throw new Error('paren');
        pos++;
        return inner;
      }
      if (tok === '-') {
        pos++;
        return -parseFactor();
      }
      pos++;
      return Number(tok);
    };
    const res = parseExpr();
    return pos === tokens.length && Number.isFinite(res) ? res : null;
  }

  function evaluate(nextExpr: string) {
    setExpr(nextExpr);
    if (!nextExpr.trim()) {
      setResult('0');
      return;
    }
    try {
      const val = safeEvalArithmetic(nextExpr);
      if (val !== null) {
        setResult(String(Math.round(val * 100 + 1e-9) / 100));
      } else if (/[\d)]$/.test(nextExpr.trim())) {
        setResult('Error');
      }
    } catch {
      if (/[\d)]$/.test(nextExpr.trim())) {
        setResult('Error');
      }
    }
  }

  const keys = ['7', '8', '9', '/', '4', '5', '6', '*', '1', '2', '3', '-', '0', '.', 'C', '+'];

  return (
    <div className="no-print fixed bottom-5 right-5 z-50 w-64 bg-slate-900 text-white rounded-2xl shadow-2xl border border-slate-700 p-3.5">
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs font-bold text-slate-300 flex items-center gap-1.5">
          <Wallet className="w-3.5 h-3.5 text-blue-400" /> Quick Calculator
        </span>
        <button
          type="button"
          onClick={onClose}
          className="text-slate-400 hover:text-white cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
      <input
        type="text"
        value={expr}
        onChange={(e) => evaluate(e.target.value)}
        placeholder="0"
        className="w-full px-2.5 py-1.5 rounded bg-slate-800 border border-slate-700 text-right font-mono text-sm mb-1 outline-none"
      />
      <div className="text-right text-lg font-extrabold text-emerald-400 font-mono mb-2.5">
        = {result}
      </div>
      <div className="grid grid-cols-4 gap-1.5">
        {keys.map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => {
              if (k === 'C') {
                setExpr('');
                setResult('0');
              } else {
                evaluate(expr + k);
              }
            }}
            className="py-2 rounded-lg bg-slate-800 hover:bg-slate-700 font-mono text-sm font-bold cursor-pointer"
          >
            {k}
          </button>
        ))}
      </div>
    </div>
  );
};

export default App;
