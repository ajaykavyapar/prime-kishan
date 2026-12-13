import fs from 'node:fs';
import { createRequire } from 'node:module';
import { PDFParse } from 'pdf-parse';
import { createWorker, type Worker } from 'tesseract.js';
import { GST_RATES, validateGstin } from '../../shared/src/indian-states.js';
import { round2 } from '../../shared/src/gst.js';
import type { Item, Party } from '../../shared/src/types.js';

const require = createRequire(import.meta.url);
const engLangData = require('@tesseract.js-data/eng') as {
  code: string;
  gzip: boolean;
  langPath: string;
};

let sharedWorkerPromise: Promise<Worker> | null = null;
let ocrQueue: Promise<unknown> = Promise.resolve();

async function getOcrWorker(): Promise<Worker> {
  if (!sharedWorkerPromise) {
    let resolvedLangPath = engLangData.langPath;
    if (resolvedLangPath.includes('app.asar') && !resolvedLangPath.includes('app.asar.unpacked')) {
      const unpacked = resolvedLangPath.replace('app.asar', 'app.asar.unpacked');
      if (fs.existsSync(unpacked)) {
        resolvedLangPath = unpacked;
      }
    }
    sharedWorkerPromise = createWorker(engLangData.code, 1, {
      langPath: resolvedLangPath,
      gzip: engLangData.gzip,
      cacheMethod: 'none',
    }).catch((err) => {
      sharedWorkerPromise = null;
      throw err;
    });
  }
  return sharedWorkerPromise;
}

function runSerializedOcr<T>(task: (worker: Worker) => Promise<T>): Promise<T> {
  const run = ocrQueue.then(async () => {
    const worker = await getOcrWorker();
    return task(worker);
  });
  ocrQueue = run.catch(() => undefined);
  return run;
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

export interface ExtractedBillResult {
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
  additionalChargesLabel: string;
  additionalChargesAmount: number;
  grandTotal: number;
  lines: ExtractedBillLine[];
  summaryNote: string;
}

const GSTIN_SCAN_REGEX = /\b([0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z])[A-Z0-9]?\b/g;

const SKIP_HEADER_REGEX =
  /^(?:tax\s*invoice|retail\s*invoice|invoice|bill\s*of\s*supply|gst\s*invoice|original\s*(?:for|copy)|duplicate\s*(?:for|copy)|triplicate\s*(?:for|copy)|extra\s*copy|office\s*copy|recipient\s*copy|buyer'?s?\s*copy|seller'?s?\s*copy|supplier'?s?\s*copy|page\s*\d|gstin|bill\s*to|ship\s*to|buyer|consignee|date|phone|mob|email|www\.|http)/i;

const SKIP_ITEM_LINE_REGEX =
  /(?:grand\s*total|sub\s*total|totals?\s*(?:b\/d|c\/f|c\/o)|brought\s*forward|carried\s*forward|taxable\s*(?:value|amount)|total\s*(?:tax|amount|gst|qty)|net\s*(?:payable|amount)|round\s*off|amount\s*in\s*words|freight\s*(?:&|and)?\s*forwarding|add\s*:\s*freight|no\s+of\s+parcel|transport\s*:|cgst|sgst|igst|gstin|invoice\s*no|bill\s*no|bill\s*to|ship\s*to|bank\s*name|a\/c\s*no|ifsc|upi\s*id|authorised\s*signatory|terms\s*&|thank\s*you|description\s+(?:of\s+goods|hsn))/i;

const UNIT_KEYWORDS = new Set([
  'PCS',
  'PC',
  'NOS',
  'NO',
  'UNIT',
  'UNITS',
  'KG',
  'KGS',
  'GMS',
  'GM',
  'LTR',
  'LTRS',
  'L',
  'ML',
  'BOX',
  'BOXES',
  'PKT',
  'PKTS',
  'PACK',
  'SET',
  'SETS',
  'MTR',
  'MTRS',
  'METRE',
  'METRES',
  'METER',
  'METERS',
  'BAG',
  'BAGS',
  'PAIR',
  'PAIRS',
  'CTN',
  'CARTON',
]);

function normalizeUnitToken(raw?: string): string {
  if (!raw) return 'PCS';
  const u = raw.toUpperCase().replace(/[^A-Z]/g, '');
  if (u === 'PC') return 'PCS';
  if (u === 'NO') return 'NOS';
  if (u === 'KGS') return 'KG';
  if (u === 'UNITS' || u === 'UNIT') return 'PCS';
  if (u === 'BOXES') return 'BOX';
  if (u === 'SETS') return 'SET';
  if (u === 'PACK' || u === 'PKTS') return 'PKT';
  if (u === 'PAIRS') return 'PAIR';
  if (u === 'BAGS') return 'BAG';
  if (u === 'CARTON') return 'CTN';
  if (u === 'LTRS') return 'LTR';
  if (u === 'MTRS' || u === 'METRE' || u === 'METRES' || u === 'METER' || u === 'METERS') return 'MTR';
  return UNIT_KEYWORDS.has(u) ? u : 'PCS';
}

function snapGstRate(val: number): number {
  if (!Number.isFinite(val) || val < 0) return 18;
  let best = 18;
  let diff = Infinity;
  for (const r of GST_RATES) {
    const d = Math.abs(r - val);
    if (d < diff) {
      diff = d;
      best = r;
    }
  }
  return diff <= 2 ? best : round2(val);
}

function normalizeDateString(raw: string): string {
  const iso = raw.match(/\b(20\d{2})[\/\-](\d{1,2})[\/\-](\d{1,2})\b/);
  if (iso) {
    return `${iso[1]}-${iso[2].padStart(2, '0')}-${iso[3].padStart(2, '0')}`;
  }
  const dmy = raw.match(/\b(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](20\d{2})\b/);
  if (dmy) {
    const day = Number(dmy[1]);
    const mon = Number(dmy[2]);
    if (mon >= 1 && mon <= 12 && day >= 1 && day <= 31) {
      return `${dmy[3]}-${String(mon).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }
  const monthNames = [
    'jan',
    'feb',
    'mar',
    'apr',
    'may',
    'jun',
    'jul',
    'aug',
    'sep',
    'oct',
    'nov',
    'dec',
  ];
  const dMonY = raw.match(
    /\b(\d{1,2})[\s\-](jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[\s,\-]*(20\d{2})\b/i,
  );
  if (dMonY) {
    const mIdx = monthNames.indexOf(dMonY[2].toLowerCase().slice(0, 3)) + 1;
    if (mIdx > 0) {
      return `${dMonY[3]}-${String(mIdx).padStart(2, '0')}-${dMonY[1].padStart(2, '0')}`;
    }
  }
  return '';
}

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchExistingItem(name: string, _hsn: string, items: Item[]): Item | null {
  const norm = name.trim().toLowerCase();
  if (!norm) return null;
  const exact = items.find(
    (it) => it.name.trim().toLowerCase() === norm || (it.sku && it.sku.trim().toLowerCase() === norm),
  );
  if (exact) return exact;

  if (norm.length >= 4) {
    const fuzzy = items.find((it) => {
      const itName = it.name.trim().toLowerCase();
      if (itName.length < 4) return false;
      if (/\s+\d+(?:\.\d+)?\s+(?:pcs|pc|nos|no|kgs?|gms?|ltrs?|mtrs?|units?)\.?$/i.test(itName)) {
        return false;
      }
      if (itName.includes(norm)) {
        return new RegExp(`(?:^|\\b)${escapeRegex(norm)}(?:$|\\b)`, 'i').test(itName);
      }
      if (norm.includes(itName)) {
        return new RegExp(`(?:^|\\b)${escapeRegex(itName)}(?:$|\\b)`, 'i').test(norm);
      }
      return false;
    });
    if (fuzzy) return fuzzy;
  }

  return null;
}

function extractGstinCandidates(text: string, ownGstin: string): string[] {
  const upper = text.toUpperCase();
  const seen = new Set<string>();
  const out: string[] = [];
  for (const m of upper.matchAll(GSTIN_SCAN_REGEX)) {
    const candidate = m[1];
    if (!candidate || candidate === ownGstin.toUpperCase()) continue;
    const chk = validateGstin(candidate);
    if (chk.valid && !seen.has(candidate)) {
      seen.add(candidate);
      out.push(candidate);
    }
  }
  return out;
}

function parseItemRow(
  rawLine: string,
  defaultGstRate: number,
  existingItems: Item[],
): ExtractedBillLine | null {
  const line = rawLine.replace(/[|]/g, ' ').replace(/\s+/g, ' ').trim();
  if (line.length < 6 || SKIP_ITEM_LINE_REGEX.test(line)) return null;
  if (!/[a-zA-Z]{2,}/.test(line)) return null;

  // Pattern A: explicit "Qty <n> ... Rate <p> ... [GST <g>%] ... [<total>]"
  const qtyLabelMatch = line.match(
    /\bQty[:\s\-]*([0-9]+(?:\.[0-9]+)?)\s*([A-Za-z]{2,6})?\b/i,
  );
  const rateLabelMatch = line.match(
    /\b(?:Rate|Price|MRP)[:\s\-₹Rs.]*([0-9,]+\.?[0-9]{0,2})\b/i,
  );

  if (qtyLabelMatch && rateLabelMatch) {
    const qty = Math.max(0.01, Number(qtyLabelMatch[1]));
    const unitCandidate = qtyLabelMatch[2] && UNIT_KEYWORDS.has(qtyLabelMatch[2].toUpperCase())
      ? normalizeUnitToken(qtyLabelMatch[2])
      : 'PCS';
    const rate = Number(rateLabelMatch[1].replace(/,/g, ''));
    const gstMatch = line.match(/\b(?:GST|Tax)?\s*([0-9]{1,2})\s*%/i);
    const gstRate = gstMatch ? snapGstRate(Number(gstMatch[1])) : defaultGstRate;

    const beforeQty = line.slice(0, qtyLabelMatch.index ?? line.length).trim();
    const hsnMatch = beforeQty.match(/\b(\d{4,8})\b\s*$/);
    const hsnSac = hsnMatch ? hsnMatch[1] : '';
    const rawName = (hsnMatch ? beforeQty.slice(0, hsnMatch.index) : beforeQty)
      .replace(/^\d+[\.\)]\s*/, '')
      .trim();

    if (rawName.length >= 2 && Number.isFinite(rate) && rate >= 0) {
      const trailingNums = Array.from(line.matchAll(/([0-9,]+\.\d{2}|[0-9,]+)\s*$/g));
      const lastAmt = trailingNums[0] ? Number(trailingNums[0][1].replace(/,/g, '')) : 0;
      const exclTotal = round2(qty * rate);
      const inclTotal = round2(exclTotal * (1 + gstRate / 100));
      const taxIncluded =
        gstRate > 0 &&
        lastAmt > 0 &&
        Math.abs(lastAmt - exclTotal) <= Math.max(2, exclTotal * 0.02) &&
        Math.abs(lastAmt - inclTotal) > Math.max(2, inclTotal * 0.02);
      const lineTotal =
        lastAmt > 0 && lastAmt !== rate ? round2(lastAmt) : exclTotal;
      const unitPrice =
        lastAmt > 0 && Math.abs(lastAmt - exclTotal) <= 2
          ? round2(rate)
          : rate > 0
            ? round2(rate)
            : round2(lineTotal / qty);

      const matched = matchExistingItem(rawName, hsnSac, existingItems);
      const resolvedGstRate = gstMatch
        ? gstRate
        : defaultGstRate === 0
          ? 0
          : (matched?.gstRate ?? gstRate);
      return {
        matchedItemId: matched?.id || null,
        isNewItem: !matched,
        name: matched?.name || rawName,
        hsnSac: hsnSac || matched?.hsnSac || '',
        quantity: qty,
        unit: matched?.unit || unitCandidate,
        unitPrice,
        taxIncluded,
        gstRate: resolvedGstRate,
        lineTotal,
      };
    }
  }

  // Pattern C (Unit-anchored): Multi-column Busy/Tally/Marg rows anchored by the LAST "<qty> <unit>" before 2..7 numeric columns
  // e.g. "27. Dhaga Agritech- 300 Gm 50.00 Pcs. 53.00 53.00 2,650.00"
  const unitAnchored = line.match(
    /^(.+)\s+([0-9,]+(?:\.\d{1,3})?)\s+(Pcs|Pc|Nos|No|Units?|Kgs?|Gms?|Ltrs?|Box(?:es)?|Pkts?|Pack|Sets?|Mtrs?|Metres?|Meters?|Bags?|Pairs?|Ctn|Carton)\.?\s+((?:[₹`]?\s*[0-9,]+(?:\.\d{1,2})?|\d{1,2}(?:\.\d+)?%)(?:\s+(?:[₹`]?\s*[0-9,]+(?:\.\d{1,2})?|\d{1,2}(?:\.\d+)?%)){1,6})$/i,
  );
  if (unitAnchored) {
    let prefix = unitAnchored[1].replace(/^\d+[\.\)]\s*/, '').trim();
    const qty = Number(unitAnchored[2].replace(/,/g, ''));
    const unit = normalizeUnitToken(unitAnchored[3]);
    const tail = unitAnchored[4].trim();

    let hsnSac = '';
    const trailingHsn = prefix.match(/\s+(\d{4,8})$/);
    if (trailingHsn) {
      const beforeHsn = prefix.slice(0, trailingHsn.index).trim();
      if (beforeHsn.length >= 2) {
        hsnSac = trailingHsn[1];
        prefix = beforeHsn;
      }
    }

    const tailTokens = tail.split(/\s+/);
    const tailNums: number[] = [];
    let gstFromTail: number | null = null;
    let validTail = tailTokens.length >= 2 && tailTokens.length <= 7;
    for (const tok of tailTokens) {
      const pct = tok.match(/^(\d{1,2}(?:\.\d+)?)%$/);
      if (pct) {
        gstFromTail = snapGstRate(Number(pct[1]));
        continue;
      }
      const cleaned = tok.replace(/^[₹`]/, '').replace(/,/g, '');
      if (/^\d+(?:\.\d{1,2})?$/.test(cleaned)) {
        tailNums.push(Number(cleaned));
      } else {
        validTail = false;
        break;
      }
    }

    if (validTail && tailNums.length >= 2 && prefix.length >= 2 && qty > 0 && qty <= 100000) {
      const lineTotal = round2(tailNums[tailNums.length - 1]);
      const gstRate = gstFromTail ?? defaultGstRate;
      const rateCandidates = tailNums.slice(0, -1);
      // Pick the candidate rate that best matches qty * rate ~= lineTotal (falling back to last price before total)
      let bestRate = rateCandidates[rateCandidates.length - 1];
      let bestDiff = Infinity;
      for (const cand of rateCandidates) {
        const diff = Math.abs(qty * cand - lineTotal);
        if (diff < bestDiff) {
          bestDiff = diff;
          bestRate = cand;
        }
      }
      const matched = matchExistingItem(prefix, hsnSac, existingItems);
      const resolvedGstRate =
        gstFromTail !== null
          ? gstFromTail
          : defaultGstRate === 0
            ? 0
            : (matched?.gstRate ?? gstRate);
      return {
        matchedItemId: matched?.id || null,
        isNewItem: !matched,
        name: matched?.name || prefix,
        hsnSac: hsnSac || matched?.hsnSac || '',
        quantity: qty,
        unit: matched?.unit || unit,
        unitPrice: round2(bestRate),
        taxIncluded: false,
        gstRate: resolvedGstRate,
        lineTotal,
      };
    }
  }

  // Pattern B: "Item Name   [HSN]   <qty> [unit]   x / @   <rate>   [= total]"
  const multMatch = line.match(
    /^(?:\d+[\.\)]\s*)?(.+?)\s+(\d{1,6}(?:\.\d+)?)\s*(?:([A-Za-z]{2,6})\s+)?[xX×@]\s*(?:Rs\.?|₹)?\s*([0-9,]+\.?\d{0,2})(?:\s*[=:\-]\s*(?:Rs\.?|₹)?\s*([0-9,]+\.?\d{0,2}))?\s*$/,
  );
  if (multMatch) {
    const rawName = multMatch[1].replace(/\b\d{4,8}\b\s*$/, '').trim();
    const hsnInName = multMatch[1].match(/\b(\d{4,8})\b\s*$/)?.[1] || '';
    const qty = Math.max(0.01, Number(multMatch[2]));
    const rate = Number(multMatch[4].replace(/,/g, ''));
    const total = multMatch[5] ? Number(multMatch[5].replace(/,/g, '')) : round2(qty * rate);
    if (rawName.length >= 2 && Number.isFinite(rate) && rate >= 0) {
      const matched = matchExistingItem(rawName, hsnInName, existingItems);
      return {
        matchedItemId: matched?.id || null,
        isNewItem: !matched,
        name: matched?.name || rawName,
        hsnSac: hsnInName || matched?.hsnSac || '',
        quantity: qty,
        unit: matched?.unit || normalizeUnitToken(multMatch[3]),
        unitPrice: round2(rate),
        taxIncluded: false,
        gstRate: defaultGstRate === 0 ? 0 : (matched?.gstRate ?? defaultGstRate),
        lineTotal: round2(total),
      };
    }
  }

  // Pattern D: Generic Tabular row "<serial?> <name> [hsn] <qty> [unit] <rate> [<gst%>] <amount>"
  const tabularMatch = line.match(
    /^(?:\d+[\.\)]\s*)?([A-Za-z0-9][A-Za-z0-9\s\-\/\(\)\.&,+"'*]{2,80}?)\s+(?:(\d{4,8})\s+)?([0-9,]+\.\d{1,3}|[0-9,]+)\s*(?:([A-Za-z]{2,8})\.?\s+)?([0-9,]+\.\d{2}|[0-9,]{2,})\s+(?:([0-9]{1,2})\s*%\s+)?([0-9,]+\.\d{2}|[0-9,]{2,})$/,
  );
  if (tabularMatch) {
    const rawName = tabularMatch[1].trim();
    const hsnSac = tabularMatch[2] || '';
    const qty = Number(tabularMatch[3].replace(/,/g, ''));
    const unitToken = tabularMatch[4] && UNIT_KEYWORDS.has(tabularMatch[4].toUpperCase())
      ? normalizeUnitToken(tabularMatch[4])
      : 'PCS';
    const rate = Number(tabularMatch[5].replace(/,/g, ''));
    const gstRate = tabularMatch[6] ? snapGstRate(Number(tabularMatch[6])) : defaultGstRate;
    const total = Number(tabularMatch[7].replace(/,/g, ''));

    if (
      qty > 0 &&
      qty <= 100000 &&
      rate > 0 &&
      total >= rate * qty * 0.5 &&
      total <= rate * qty * 1.4
    ) {
      const excl = round2(qty * rate);
      const incl = round2(excl * (1 + gstRate / 100));
      const isTaxIncl =
        gstRate > 0 &&
        Math.abs(total - excl) <= Math.max(2, excl * 0.02) &&
        Math.abs(total - incl) > Math.max(2, incl * 0.02);
      const matched = matchExistingItem(rawName, hsnSac, existingItems);
      const resolvedGstRate = tabularMatch[6]
        ? gstRate
        : defaultGstRate === 0
          ? 0
          : (matched?.gstRate ?? gstRate);
      return {
        matchedItemId: matched?.id || null,
        isNewItem: !matched,
        name: matched?.name || rawName,
        hsnSac: hsnSac || matched?.hsnSac || '',
        quantity: qty,
        unit: matched?.unit || unitToken,
        unitPrice: round2(rate),
        taxIncluded: isTaxIncl,
        gstRate: resolvedGstRate,
        lineTotal: round2(total),
      };
    }
  }

  return null;
}

export function parseGstBillText(
  rawText: string,
  opts: {
    fileName?: string;
    businessName?: string;
    businessGstin?: string;
    businessStateCode?: string;
    existingParties: Party[];
    existingItems: Item[];
  },
  sourceKind: ExtractedBillResult['sourceKind'],
): ExtractedBillResult {
  const combined = `${rawText}\n${opts.fileName || ''}`;
  const textLines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  // 1. GSTIN detection (ignoring own business GSTIN)
  const gstins = extractGstinCandidates(combined, opts.businessGstin || '');
  const partyGstin = gstins[0] || '';
  const gstCheck = validateGstin(partyGstin);

  // 2. Match existing supplier party by GSTIN or name appearance in top half
  let matchedParty =
    (partyGstin &&
      opts.existingParties.find((p) => p.gstin.toUpperCase() === partyGstin.toUpperCase())) ||
    null;

  if (!matchedParty) {
    const headerRegion = textLines.slice(0, 14).join(' ');
    const sortedCandidates = [...opts.existingParties]
      .filter((p) => p.partyType !== 'CUSTOMER')
      .sort((a, b) => b.name.length - a.name.length);
    for (const p of sortedCandidates) {
      const nm = p.name.trim();
      const nmLower = nm.toLowerCase();
      if (
        nmLower.length >= 4 &&
        nmLower !== 'cash sale' &&
        !SKIP_HEADER_REGEX.test(nm) &&
        nmLower !== (opts.businessName || '').trim().toLowerCase() &&
        new RegExp(`(?:^|\\b)${escapeRegex(nm)}(?:$|\\b)`, 'i').test(headerRegion)
      ) {
        matchedParty = p;
        break;
      }
    }
  }

  // 3. Extract Supplier Name if not matched yet
  let partyName = matchedParty?.name || '';
  if (!partyName) {
    const labelMatch = rawText.match(
      /(?:Supplier|Vendor|Seller|Billed\s*By|Sold\s*By|From|Party\s*Name|M\/s\.?)\s*[:\-]\s*([^\r\n]{3,80})/i,
    );
    if (labelMatch?.[1]) {
      const cleaned = labelMatch[1]
        .replace(/\b(?:GSTIN|Invoice|Date|Phone).*$/i, '')
        .trim();
      if (cleaned.length >= 3 && cleaned.toLowerCase() !== (opts.businessName || '').toLowerCase()) {
        partyName = cleaned;
      }
    }
  }

  if (!partyName) {
    const ownNameLower = (opts.businessName || '').trim().toLowerCase();
    for (const topLine of textLines.slice(0, 8)) {
      const cleaned = topLine
        .replace(/\b(?:GSTIN|Invoice\s*No|Bill\s*No|Ph:|Phone).*$/i, '')
        .trim();
      if (
        cleaned.length >= 3 &&
        cleaned.length <= 80 &&
        /[A-Za-z]{3,}/.test(cleaned) &&
        !SKIP_HEADER_REGEX.test(cleaned) &&
        (!ownNameLower || !cleaned.toLowerCase().includes(ownNameLower)) &&
        !/^\d[\d\s\-\/.,:]+$/.test(cleaned)
      ) {
        partyName = cleaned;
        break;
      }
    }
  }

  // 4. Phone
  const phoneMatch = rawText.match(/(?:Ph|Phone|Mob|Mobile|Tel)?[:.\s]*(?:\+?91[\s\-]?)?([6-9]\d{9})\b/i);
  const partyPhone = matchedParty?.phone || phoneMatch?.[1] || '';

  // 5. Document Number
  const docNoMatch = rawText.match(
    /(?:Tax\s*Invoice|Invoice|Bill|Inv|Voucher|Challan)\s*(?:No\.?|Number|#)\s*[:\-]?\s*([A-Z0-9][A-Z0-9\-\/]{1,28})/i,
  );
  const documentNumber = docNoMatch?.[1]?.trim() || '';

  // 6. Date
  const dateLabelMatch = rawText.match(
    /(?:Invoice\s*Date|Bill\s*Date|Dated|Date)\s*[:\-]?\s*([^\r\n]{6,25})/i,
  );
  const issueDate =
    (dateLabelMatch ? normalizeDateString(dateLabelMatch[1]) : '') || normalizeDateString(rawText);

  // 7. GST rate hint (only default to 18% when bill mentions GST/CGST/SGST/IGST/Tax Invoice)
  const hasGstIndicators =
    /\b(?:GSTIN|CGST|SGST|IGST|GST\s*@|TAX\s*INVOICE)\b/i.test(rawText) || Boolean(partyGstin);
  let inferredGstRate = hasGstIndicators ? 18 : 0;
  const igstPct = rawText.match(/\b(?:IGST|GST)\s*@?\s*(\d{1,2})\s*%/i);
  const cgstPct = rawText.match(/\b(?:CGST|SGST)\s*@?\s*(\d{1,2}(?:\.\d+)?)\s*%/i);
  if (igstPct?.[1]) {
    inferredGstRate = snapGstRate(Number(igstPct[1]));
  } else if (cgstPct?.[1]) {
    inferredGstRate = snapGstRate(Number(cgstPct[1]) * 2);
  }

  // 8. Grand Total (take the last currency amount on a Grand Total / Net Payable line)
  let grandTotal = 0;
  for (const line of textLines) {
    if (/(?:Grand\s*Total|Total\s*Amount|Net\s*Payable|Invoice\s*Value|Amount\s*Payable)/i.test(line)) {
      const nums = Array.from(line.matchAll(/([0-9,]+\.\d{2}|[0-9,]{2,})/g));
      if (nums.length > 0) {
        const val = Number(nums[nums.length - 1][1].replace(/,/g, ''));
        if (Number.isFinite(val) && val > 0) {
          grandTotal = round2(val);
        }
      }
    }
  }
  if (grandTotal === 0) {
    const totalMatches = Array.from(
      rawText.matchAll(
        /(?:Grand\s*Total|Total\s*Amount|Net\s*Payable|Invoice\s*Value|Amount\s*Payable|Total)\s*[:\-₹`Rs.]*\s*([0-9,]+\.?\d{0,2})/gi,
      ),
    );
    for (const m of totalMatches) {
      const val = Number((m[1] || '').replace(/,/g, ''));
      if (Number.isFinite(val) && val > 0) {
        grandTotal = round2(val);
      }
    }
  }

  // 8b. Additional charges (Freight, Packing, Shipping, Transport, Delivery)
  let additionalChargesLabel = '';
  let additionalChargesAmount = 0;
  for (const line of textLines) {
    const chgMatch = line.match(
      /^(?:Add\s*:\s*)?(Freight(?:\s*(?:&|and)\s*Forwarding)?(?:\s*Charges?)?|Packing(?:\s*(?:&|and)\s*Forwarding)?(?:\s*Charges?)?|Shipping(?:\s*Charges?)?|Delivery(?:\s*Charges?)?|Transport(?:\s*Charges?)?|Loading(?:\s*Charges?)?|Courier(?:\s*Charges?)?|Other\s*Charges?)\s*[:\-₹`Rs.]*\s*([0-9,]+\.\d{2}|[0-9,]+)\s*$/i,
    );
    if (chgMatch) {
      const val = Number(chgMatch[2].replace(/,/g, ''));
      if (Number.isFinite(val) && val > 0) {
        if (!additionalChargesLabel) additionalChargesLabel = chgMatch[1].trim();
        additionalChargesAmount = round2(additionalChargesAmount + val);
      }
    }
  }

  // 9. Line items
  const extractedLines: ExtractedBillLine[] = [];
  for (const rawLine of textLines) {
    const parsedLine = parseItemRow(rawLine, inferredGstRate, opts.existingItems);
    if (parsedLine) {
      extractedLines.push(parsedLine);
    }
  }

  if (grandTotal === 0 && extractedLines.length > 0) {
    grandTotal = round2(
      extractedLines.reduce((acc, l) => acc + l.lineTotal, 0) + additionalChargesAmount,
    );
  }

  const detectedParts: string[] = [];
  if (partyName) detectedParts.push(`Supplier "${partyName}"`);
  if (partyGstin) detectedParts.push(`GSTIN ${partyGstin}`);
  if (documentNumber) detectedParts.push(`Bill #${documentNumber}`);
  if (extractedLines.length > 0) detectedParts.push(`${extractedLines.length} item(s)`);
  if (additionalChargesAmount > 0) detectedParts.push(`Freight ₹${additionalChargesAmount}`);
  if (grandTotal > 0) detectedParts.push(`Total ₹${grandTotal}`);

  return {
    rawText: rawText.slice(0, 8000),
    sourceKind,
    matchedPartyId: matchedParty?.id || null,
    isNewParty: Boolean(partyName && !matchedParty),
    partyName,
    partyGstin: partyGstin || matchedParty?.gstin || '',
    partyPhone,
    placeOfSupplyCode:
      gstCheck.stateCode || matchedParty?.stateCode || opts.businessStateCode || '27',
    documentNumber,
    issueDate,
    gstRate: inferredGstRate,
    additionalChargesLabel,
    additionalChargesAmount,
    grandTotal,
    lines: extractedLines,
    summaryNote:
      detectedParts.length > 0
        ? `Extracted (${sourceKind.replace('_', ' ')}): ${detectedParts.join(', ')}`
        : 'Bill attached cleanly — no readable text detected in scan; fill Supplier & Items below.',
  };
}

function expandClippedPdfMediaBox(pdfBuffer: Buffer): Buffer {
  const latin = pdfBuffer.toString('latin1');
  if (!/\/MediaBox\s*\[\s*0\s+0\s+/i.test(latin)) return pdfBuffer;
  const patched = latin.replace(
    /\/MediaBox\s*\[\s*0\s+0\s+([0-9.]+)\s+([0-9.]+)\s*\]/g,
    (match, w, h) => {
      const replacement = `/MediaBox[0 -90 ${w} ${h}]`;
      // Preserve exact byte length so PDF xref byte offsets remain valid
      return replacement.length <= match.length ? replacement.padEnd(match.length, ' ') : match;
    },
  );
  return Buffer.from(patched, 'latin1');
}

export async function extractAndParseBill(params: {
  fileName: string;
  dataUrl: string;
  businessName?: string;
  businessGstin?: string;
  businessStateCode?: string;
  existingParties: Party[];
  existingItems: Item[];
}): Promise<ExtractedBillResult> {
  const match = params.dataUrl.match(/^data:([^;]+);base64,(.+)$/s);
  if (!match) {
    return parseGstBillText(params.fileName, params, 'TEXT');
  }
  const mimeType = match[1].toLowerCase();
  const buffer = Buffer.from(match[2], 'base64');
  const lowerName = params.fileName.toLowerCase();

  // JSON e-Invoice
  if (mimeType.includes('json') || lowerName.endsWith('.json')) {
    try {
      const jsonStr = buffer.toString('utf8');
      const obj = JSON.parse(jsonStr) as Record<string, unknown>;
      const seller = (obj.SellerDtls || obj.seller || {}) as Record<string, unknown>;
      const docDtls = (obj.DocDtls || obj.document || {}) as Record<string, unknown>;
      const valDtls = (obj.ValDtls || obj.totals || {}) as Record<string, unknown>;
      const itemList = Array.isArray(obj.ItemList || obj.items)
        ? ((obj.ItemList || obj.items) as Array<Record<string, unknown>>)
        : [];

      const gstin = String(seller.Gstin || seller.gstin || obj.gstin || '').toUpperCase();
      const sellerName = String(
        seller.LglNm || seller.TrdNm || seller.name || obj.partyName || '',
      ).trim();
      const matchedParty =
        optsFindParty(sellerName, gstin, params.existingParties) || null;
      const lines: ExtractedBillLine[] = itemList
        .map((it) => {
          const name = String(it.PrdDesc || it.name || '').trim();
          if (!name) return null;
          const hsn = String(it.HsnCd || it.hsnSac || '').trim();
          const rawQty = Number(it.Qty ?? it.quantity ?? 1);
          const qty = Math.max(0.01, Number.isFinite(rawQty) ? rawQty : 1);
          const rawPrice = Number(it.UnitPrice ?? it.unitPrice ?? it.rate ?? 0);
          const unitPrice = Math.max(0, Number.isFinite(rawPrice) ? rawPrice : 0);
          const rawGst = Number(it.GstRt ?? it.gstRate ?? 18);
          const gstRate = snapGstRate(Number.isFinite(rawGst) ? rawGst : 18);
          const rawTot = Number(it.TotItemVal ?? it.lineTotal ?? qty * unitPrice);
          const tot = round2(Number.isFinite(rawTot) ? rawTot : qty * unitPrice);
          const matched = matchExistingItem(name, hsn, params.existingItems);
          return {
            matchedItemId: matched?.id || null,
            isNewItem: !matched,
            name: matched?.name || name,
            hsnSac: hsn || matched?.hsnSac || '',
            quantity: qty,
            unit: matched?.unit || normalizeUnitToken(String(it.Unit || it.unit || 'PCS')),
            unitPrice,
            taxIncluded: false,
            gstRate: matched?.gstRate ?? gstRate,
            lineTotal: tot,
          };
        })
        .filter((x): x is ExtractedBillLine => Boolean(x));

      const billNo = String(docDtls.No || docDtls.no || obj.invoiceNumber || '').trim();
      const dt = normalizeDateString(String(docDtls.Dt || docDtls.date || obj.issueDate || ''));
      const totalVal = round2(Number(valDtls.TotInvVal || valDtls.grandTotal || obj.total || 0));
      const posCode =
        validateGstin(gstin).stateCode || matchedParty?.stateCode || params.businessStateCode || '27';

      return {
        rawText: jsonStr.slice(0, 4000),
        sourceKind: 'JSON_EINVOICE',
        matchedPartyId: matchedParty?.id || null,
        isNewParty: Boolean(sellerName && !matchedParty),
        partyName: matchedParty?.name || sellerName,
        partyGstin: gstin || matchedParty?.gstin || '',
        partyPhone: matchedParty?.phone || '',
        placeOfSupplyCode: posCode,
        documentNumber: billNo,
        issueDate: dt,
        gstRate: lines[0]?.gstRate ?? 18,
        additionalChargesLabel: '',
        additionalChargesAmount: 0,
        grandTotal: totalVal,
        lines,
        summaryNote: `Parsed e-Invoice JSON (${lines.length} item${lines.length === 1 ? '' : 's'})`,
      };
    } catch {
      // Fall through to text parsing
    }
  }

  // Plain Text / CSV
  if (mimeType.startsWith('text/') || /\.(txt|csv)$/i.test(lowerName)) {
    return parseGstBillText(buffer.toString('utf8'), params, 'TEXT');
  }

  // PDF (text layer first, expanding clipped negative-Y MediaBox if present; fallback to page raster OCR if scanned)
  if (mimeType.includes('pdf') || lowerName.endsWith('.pdf')) {
    const expandedBuffer = expandClippedPdfMediaBox(buffer);
    const parser = new PDFParse({ data: expandedBuffer });
    try {
      const textResult = await parser.getText();
      const extractedText = (textResult?.text || '').trim();
      if (extractedText.replace(/\s+/g, '').length >= 25) {
        return parseGstBillText(extractedText, params, 'PDF_TEXT');
      }
      const shotResult = await parser.getScreenshot({ first: 1, last: 5, imageBuffer: true });
      const ocrChunks: string[] = [];
      for (const page of shotResult?.pages || []) {
        if (page?.data && page.data.length > 0) {
          const ocrRes = await runSerializedOcr((worker) =>
            worker.recognize(Buffer.from(page.data)),
          );
          if (ocrRes?.data?.text) ocrChunks.push(ocrRes.data.text);
        }
      }
      return parseGstBillText(ocrChunks.join('\n'), params, 'PDF_OCR');
    } catch {
      return parseGstBillText(params.fileName, params, 'PDF_OCR');
    } finally {
      await parser.destroy().catch(() => undefined);
    }
  }

  // Image (PNG, JPG, WebP, BMP) -> Tesseract OCR
  if (mimeType.startsWith('image/')) {
    try {
      const ocrRes = await runSerializedOcr((worker) => worker.recognize(buffer));
      const ocrText = (ocrRes?.data?.text || '').trim();
      return parseGstBillText(ocrText || params.fileName, params, 'IMAGE_OCR');
    } catch {
      return parseGstBillText(params.fileName, params, 'IMAGE_OCR');
    }
  }

  return parseGstBillText(params.fileName, params, 'TEXT');
}

function optsFindParty(name: string, gstin: string, parties: Party[]): Party | undefined {
  if (gstin) {
    const byGstin = parties.find((p) => p.gstin.toUpperCase() === gstin.toUpperCase());
    if (byGstin) return byGstin;
  }
  const norm = name.trim().toLowerCase();
  if (!norm) return undefined;
  return parties.find((p) => p.name.trim().toLowerCase() === norm);
}
