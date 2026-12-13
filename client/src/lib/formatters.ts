import type { DocumentStatus, DocumentType } from '@shared/types.js';

export const DOCUMENT_TYPE_META: Record<
  DocumentType,
  {
    label: string;
    shortLabel: string;
    printTitle: string;
    badgeClass: string;
  }
> = {
  TAX_INVOICE: {
    label: 'Sale Invoice',
    shortLabel: 'Sale',
    printTitle: 'TAX INVOICE',
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
  },
  ESTIMATE: {
    label: 'Estimate / Quotation',
    shortLabel: 'Estimate',
    printTitle: 'ESTIMATE / QUOTATION',
    badgeClass: 'bg-violet-50 text-violet-700 border-violet-200',
  },
  SALE_ORDER: {
    label: 'Sale Order',
    shortLabel: 'Sale Order',
    printTitle: 'SALE ORDER',
    badgeClass: 'bg-cyan-50 text-cyan-700 border-cyan-200',
  },
  DELIVERY_CHALLAN: {
    label: 'Delivery Challan',
    shortLabel: 'Challan',
    printTitle: 'DELIVERY CHALLAN',
    badgeClass: 'bg-teal-50 text-teal-700 border-teal-200',
  },
  CREDIT_NOTE: {
    label: 'Sale Return / Credit Note',
    shortLabel: 'Credit Note',
    printTitle: 'CREDIT NOTE',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  DEBIT_NOTE: {
    label: 'Purchase Return / Debit Note',
    shortLabel: 'Debit Note',
    printTitle: 'DEBIT NOTE',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
  },
  PURCHASE_BILL: {
    label: 'Purchase Bill',
    shortLabel: 'Purchase',
    printTitle: 'PURCHASE BILL',
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  },
};

export const STATUS_BADGE_MAP: Record<DocumentStatus, { label: string; className: string }> = {
  PAID: { label: 'Paid', className: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  PARTIAL: { label: 'Partial', className: 'bg-amber-50 text-amber-700 border-amber-200' },
  UNPAID: { label: 'Unpaid', className: 'bg-red-50 text-red-700 border-red-200' },
  CONVERTED: { label: 'Converted', className: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  DRAFT: { label: 'Draft', className: 'bg-slate-100 text-slate-600 border-slate-300' },
  CANCELLED: { label: 'Cancelled', className: 'bg-slate-100 text-slate-500 border-slate-300' },
};

export function formatDateDisplay(isoDate: string): string {
  if (!isoDate) return '-';
  const [y, m, d] = isoDate.split('-');
  if (!y || !m || !d) return isoDate;
  return `${d}/${m}/${y}`;
}

export function getLocalTodayIso(offsetDays = 0): string {
  const d = new Date(Date.now() + offsetDays * 86400000);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
