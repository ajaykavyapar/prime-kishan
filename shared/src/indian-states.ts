export interface IndianState {
  code: string;
  name: string;
  isUnionTerritory: boolean;
}

export const INDIAN_STATES: readonly IndianState[] = [
  { code: '01', name: 'Jammu and Kashmir', isUnionTerritory: true },
  { code: '02', name: 'Himachal Pradesh', isUnionTerritory: false },
  { code: '03', name: 'Punjab', isUnionTerritory: false },
  { code: '04', name: 'Chandigarh', isUnionTerritory: true },
  { code: '05', name: 'Uttarakhand', isUnionTerritory: false },
  { code: '06', name: 'Haryana', isUnionTerritory: false },
  { code: '07', name: 'Delhi', isUnionTerritory: true },
  { code: '08', name: 'Rajasthan', isUnionTerritory: false },
  { code: '09', name: 'Uttar Pradesh', isUnionTerritory: false },
  { code: '10', name: 'Bihar', isUnionTerritory: false },
  { code: '11', name: 'Sikkim', isUnionTerritory: false },
  { code: '12', name: 'Arunachal Pradesh', isUnionTerritory: false },
  { code: '13', name: 'Nagaland', isUnionTerritory: false },
  { code: '14', name: 'Manipur', isUnionTerritory: false },
  { code: '15', name: 'Mizoram', isUnionTerritory: false },
  { code: '16', name: 'Tripura', isUnionTerritory: false },
  { code: '17', name: 'Meghalaya', isUnionTerritory: false },
  { code: '18', name: 'Assam', isUnionTerritory: false },
  { code: '19', name: 'West Bengal', isUnionTerritory: false },
  { code: '20', name: 'Jharkhand', isUnionTerritory: false },
  { code: '21', name: 'Odisha', isUnionTerritory: false },
  { code: '22', name: 'Chhattisgarh', isUnionTerritory: false },
  { code: '23', name: 'Madhya Pradesh', isUnionTerritory: false },
  { code: '24', name: 'Gujarat', isUnionTerritory: false },
  { code: '26', name: 'Dadra and Nagar Haveli and Daman and Diu', isUnionTerritory: true },
  { code: '27', name: 'Maharashtra', isUnionTerritory: false },
  { code: '28', name: 'Andhra Pradesh (Old)', isUnionTerritory: false },
  { code: '29', name: 'Karnataka', isUnionTerritory: false },
  { code: '30', name: 'Goa', isUnionTerritory: false },
  { code: '31', name: 'Lakshadweep', isUnionTerritory: true },
  { code: '32', name: 'Kerala', isUnionTerritory: false },
  { code: '33', name: 'Tamil Nadu', isUnionTerritory: false },
  { code: '34', name: 'Puducherry', isUnionTerritory: true },
  { code: '35', name: 'Andaman and Nicobar Islands', isUnionTerritory: true },
  { code: '36', name: 'Telangana', isUnionTerritory: false },
  { code: '37', name: 'Andhra Pradesh', isUnionTerritory: false },
  { code: '38', name: 'Ladakh', isUnionTerritory: true },
  { code: '97', name: 'Other Territory', isUnionTerritory: true },
] as const;

export const GST_RATES = [0, 0.25, 3, 5, 12, 18, 28] as const;

export const UNIT_OPTIONS = [
  'PCS',
  'NOS',
  'BOX',
  'KG',
  'GM',
  'LTR',
  'ML',
  'MTR',
  'FT',
  'SQF',
  'SET',
  'BAG',
  'PKT',
  'HRS',
  'DAY',
  'SVC',
] as const;

const STATE_BY_CODE = new Map(INDIAN_STATES.map((s) => [s.code, s]));

export function getStateByCode(code: string | null | undefined): IndianState | undefined {
  if (!code) return undefined;
  return STATE_BY_CODE.get(code.trim().padStart(2, '0'));
}

const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
const GSTIN_CHARSET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';

export interface GstinValidationResult {
  valid: boolean;
  normalized: string;
  stateCode?: string;
  stateName?: string;
  pan?: string;
  error?: string;
}

export function computeGstinCheckDigit(gstin14: string): string {
  let factor = 2;
  let sum = 0;
  const mod = GSTIN_CHARSET.length; // 36
  for (let i = gstin14.length - 1; i >= 0; i--) {
    const codePoint = GSTIN_CHARSET.indexOf(gstin14[i]);
    if (codePoint === -1) return '';
    let addend = factor * codePoint;
    factor = factor === 2 ? 1 : 2;
    addend = Math.floor(addend / mod) + (addend % mod);
    sum += addend;
  }
  const remainder = sum % mod;
  const checkCodePoint = (mod - remainder) % mod;
  return GSTIN_CHARSET[checkCodePoint];
}

export function validateGstin(rawGstin: string): GstinValidationResult {
  const normalized = rawGstin.trim().toUpperCase();
  if (!normalized) {
    return { valid: true, normalized: '' };
  }
  if (normalized.length !== 15) {
    return {
      valid: false,
      normalized,
      error: 'GSTIN must be 15 characters long',
    };
  }
  if (!GSTIN_REGEX.test(normalized)) {
    return {
      valid: false,
      normalized,
      error: 'GSTIN format is invalid (expected e.g. 27AABCU9603R1ZM)',
    };
  }
  const stateCode = normalized.slice(0, 2);
  const state = getStateByCode(stateCode);
  if (!state) {
    return {
      valid: false,
      normalized,
      error: `Unknown GST state code "${stateCode}"`,
    };
  }
  const expectedCheck = computeGstinCheckDigit(normalized.slice(0, 14));
  if (expectedCheck !== normalized[14]) {
    return {
      valid: false,
      normalized,
      stateCode,
      stateName: state.name,
      pan: normalized.slice(2, 12),
      error: `GSTIN checksum mismatch (expected trailing character "${expectedCheck}")`,
    };
  }
  return {
    valid: true,
    normalized,
    stateCode,
    stateName: state.name,
    pan: normalized.slice(2, 12),
  };
}
