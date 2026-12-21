import * as XLSX from 'xlsx';
import { ExtendedPaymentPrices, Tire, TireSegment, VehicleCategory } from '../types';
import { calculateInstallments } from './formatters';
import { canonicalizeBrand, findBestTireMatch, parseDimension } from './tireMatcher';
import { inferTireSegment } from './tireSegment';
import { applyBNACuotasToTire } from './bnaCalculator';
import { getCommercialConfig } from './commercialConfig';
import {
  appendCompatibleSheet,
  applySheetCompatibility,
  buildCompatibleSheetFromAoa,
  buildCompatibleSheetFromJson,
  createCompatibleWorkbook,
  downloadCompatibleWorkbook,
} from './excelExport';

let importIdSeq = 0;

export type ImportMode = 'replace' | 'merge' | 'sum_stock';
export type CuotasPolicy = 'use_detected' | 'calculate' | 'custom';
export type SheetArchetype =
  | 'camion_pirelli_michelin_list'
  | 'camion_matriz'
  | 'calle_alt_pampa'
  | 'calle_alt_nacion'
  | 'calle_michelin_pampa'
  | 'calle_michelin_nacion'
  | 'camion_alt_mixto'
  | 'generic';

export interface ColumnMappingResult {
  marcaCol?: string;
  modeloCol?: string;
  dimensionesCol?: string;
  rodadoCol?: string;
  categoriaCol?: string;
  indiceCol?: string;
  precioContadoCol?: string;
  precioMayoristaCol?: string;
  precioCuota4Col?: string;
  precioCuota20Col?: string;
  precioMenonitaCol?: string;
  precioCuotaBNA3Col?: string;
  precioCuotaBNA6Col?: string;
  precioCuotaBNA12Col?: string;
  precioCheque30Col?: string;
  precioCheque60Col?: string;
  precioCheque90Col?: string;
  precioCheque120Col?: string;
  stockCol?: string;
  stockLocalCol?: string;
  stockSantaRosaCol?: string;
  stockAmericaCol?: string;
  codigoCol?: string;
  descripcionCol?: string;
}

export interface SheetParsedData {
  sheetName: string;
  archetype?: SheetArchetype;
  segmento?: TireSegment;
  detectedBrand?: string;
  targetBranch?: 'all' | 'local' | 'santaRosa' | 'america';
  headerRowIndex: number;
  availableHeaders: string[];
  mapping: ColumnMappingResult;
  rawRows: any[][];
  parsedTires: Tire[];
  validRowsCount: number;
  columnsDetected: {
    field: string;
    label: string;
    excelHeader: string;
    isAutoDerived: boolean;
  }[];
  missingEssentialFields: string[];
  selected: boolean;
  detectedInstallmentHeaders?: Array<{
    header: string;
    installmentCount: number;
    label: string;
    suggestedFor?: 'precioCuota4' | 'precioCuota20' | null;
  }>;
  compoundColumn?: string | null;
  notes?: string;
}

export interface ReconciliationSummary {
  pairsMatched: number;
  exactMatches: number;
  aiSemanticMatches: number;
  addedFromPampaOnly: number;
  addedFromNacionOnly: number;
  pampaHigherContadoCount: number;
  nacionHigherContadoCount: number;
  truckDistinctVariantsCount: number;
  segmentCounts: {
    calle: number;
    camion: number;
  };
}

export interface VerificationReport {
  fileName: string;
  sheetName: string;
  sheetNames: string[];
  sheets: SheetParsedData[];
  selectedSheetView: number | 'all';
  totalRowsFound: number;
  validRowsCount: number;
  availableHeaders: string[];
  currentMapping: ColumnMappingResult;
  rawRows: any[][];
  headerRowIndex: number;
  columnsDetected: {
    field: string;
    label: string;
    excelHeader: string;
    isAutoDerived: boolean;
  }[];
  missingEssentialFields: string[];
  sampleTires: Tire[];
  allParsedTires: Tire[];
  cuotasPolicy: CuotasPolicy;
  reconciliationSummary?: ReconciliationSummary;
  aiAnalysis?: {
    source: 'gemini' | 'heuristic' | 'fallback';
    insights?: string;
    confidence?: string;
    detectedInstallmentHeaders?: Array<{
      header: string;
      installmentCount: number;
      label: string;
      suggestedFor?: 'precioCuota4' | 'precioCuota20' | null;
    }>;
    compoundColumn?: string | null;
    brandGroupsSummary?: Record<string, number>;
    reconciliationSummary?: ReconciliationSummary;
  };
}

// Clean string for header matching
export const normalizeHeader = (header: any): string => {
  if (header == null) return '';
  return String(header)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '')
    .trim();
};

// Clean numeric values from strings like "$ 295.000,00", "305825,6697", "84.800", "$ -", etc.
export const parseCleanNumber = (val: any): number => {
  if (typeof val === 'number') return isNaN(val) || !isFinite(val) ? 0 : Math.round(val);
  if (val == null) return 0;
  let str = String(val).trim();
  if (!str) return 0;

  // Empty dash placeholders ("-", "$ -", "--") -> 0
  if (/^[\$\s\-–—]+$/.test(str)) return 0;

  // If text prefixes a $ amount like "12 PAGOS $35.000" or "12 VALORES DE $54.500", extract right after last $
  const dollarIdx = str.lastIndexOf('$');
  if (dollarIdx >= 0) {
    str = str.slice(dollarIdx + 1).trim();
    if (!str || /^[\-\s]+$/.test(str)) return 0;
  }

  // Pure integer string
  if (/^\d+$/.test(str)) {
    return parseInt(str, 10);
  }

  // Remove remaining currency chars, spaces, quotes
  let cleaned = str.replace(/[\$\s"']/g, '').replace(/[^0-9.,\-]/g, '');
  if (!cleaned || /^-+$/.test(cleaned)) return 0;

  // Handle Argentine format: 295.000,00 or 84.800,50
  if (cleaned.includes('.') && cleaned.includes(',')) {
    cleaned = cleaned.replace(/\./g, '').replace(',', '.');
  } else if (cleaned.includes('.')) {
    const parts = cleaned.split('.');
    if (parts.length > 2) {
      cleaned = cleaned.replace(/\./g, '');
    } else if (parts[1]?.length === 3) {
      cleaned = cleaned.replace(/\./g, '');
    }
  } else if (cleaned.includes(',')) {
    const parts = cleaned.split(',');
    // e.g. "35,000" (US thousands) vs "305825,6697" or "219548,46" (AR decimal comma)
    if (parts[1]?.length === 3 && parts[0]?.length <= 3) {
      cleaned = cleaned.replace(/,/g, '');
    } else {
      cleaned = cleaned.replace(',', '.');
    }
  }

  const num = parseFloat(cleaned);
  return isNaN(num) || !isFinite(num) || num < 0 ? 0 : Math.round(num);
};

// Parse compound cheque strings like "12 PAGOS $35.000" or "12 VALORES DE $54.500" or plain totals "$ 490.000"
export const parseChequeInstallmentCell = (
  val: any,
  defaultCount: number = 12
): { count: number; installmentAmount: number; totalAmount: number; rawLabel?: string } => {
  if (val == null) return { count: defaultCount, installmentAmount: 0, totalAmount: 0 };
  const rawStr = String(val).trim();
  if (!rawStr || /^[\$\s\-–—]+$/.test(rawStr)) {
    return { count: defaultCount, installmentAmount: 0, totalAmount: 0 };
  }

  const m = rawStr.match(/(\d{1,2})\s*(?:PAGOS?|VALORES?(?:\s+DE)?|CUOTAS?)\s*[:\-]?\s*\$?\s*([\d.,]+)/i);
  if (m) {
    const count = parseInt(m[1], 10) || defaultCount;
    const installmentAmount = parseCleanNumber(m[2]);
    return {
      count,
      installmentAmount,
      totalAmount: installmentAmount * count,
      rawLabel: rawStr,
    };
  }

  const totalAmount = parseCleanNumber(rawStr);
  return {
    count: defaultCount,
    installmentAmount: totalAmount > 0 ? Math.round(totalAmount / defaultCount) : 0,
    totalAmount,
  };
};

// Comprehensive detector for 4 Installments / Cuotas 4
export const isCuota4Header = (rawHeader: any): boolean => {
  if (rawHeader == null) return false;
  const str = String(rawHeader).trim().toLowerCase();
  const norm = normalizeHeader(str);

  // Exact matches
  const exactNorms = [
    '4',
    '04',
    'c4',
    '4c',
    '4x',
    'x4',
    '4ctas',
    '4cta',
    'ctas4',
    'cta4',
    'cuota4',
    'cuotas4',
    '4cuota',
    '4cuotas',
    'plan4',
    '4fijas',
    '4fija',
    'cuotasfijas4',
    '4cuotasfijas',
    'preciocuota4',
    'precio4cuotas',
    'precio4',
    'precioc4',
    'preciocuotaen4',
    'valor4',
    'valorcuota4',
    'valor4cuotas',
    '4pagos',
    'pagos4',
    'cuotaen4',
    'en4',
    'en4cuotas',
    'en4pagos',
    'ahora4',
    '4tas',
    '4meses',
    'meses4',
    '4cuotasconinteres',
    '4coninteres',
    'cuatrocuotas',
    'cuatro',
  ];
  if (exactNorms.includes(norm)) return true;

  // Verify digit 4 exists and is NOT part of another number like 24, 14, 40
  const hasDigit4 = /(?:^|[^0-9])4(?:[^0-9]|$)/.test(str);
  if (!hasDigit4) return false;

  // Has 4 AND an installment keyword
  const hasInstallmentWord =
    /cuota|cuotas|cta|ctas|pago|pagos|fija|fijas|mes|meses|plan|tarjeta|finan|ahora|x|\bc\b|\bc4\b|\b4c\b/i.test(
      str
    );
  if (hasInstallmentWord) return true;

  // If header is isolated like "4", "(4)", "N° 4", "# 4"
  if (/^[\s(#[N°]*4[\s)#]*$/.test(str)) return true;

  return false;
};

// Comprehensive detector for 20 Installments / Cuotas 20
export const isCuota20Header = (rawHeader: any): boolean => {
  if (rawHeader == null) return false;
  const str = String(rawHeader).trim().toLowerCase();
  const norm = normalizeHeader(str);

  // Exact matches
  const exactNorms = [
    '20',
    'c20',
    '20c',
    '20x',
    'x20',
    '20ctas',
    '20cta',
    'ctas20',
    'cta20',
    'cuota20',
    'cuotas20',
    '20cuota',
    '20cuotas',
    'plan20',
    '20fijas',
    '20fija',
    'cuotasfijas20',
    '20cuotasfijas',
    'preciocuota20',
    'precio20cuotas',
    'precio20',
    'precioc20',
    'preciocuotaen20',
    'valor20',
    'valorcuota20',
    'valor20cuotas',
    '20pagos',
    'pagos20',
    'cuotaen20',
    'en20',
    'en20cuotas',
    'en20pagos',
    'ahora20',
    '20meses',
    'meses20',
    '20cuotasconinteres',
    '20coninteres',
    'veintecuotas',
    'veinte',
  ];
  if (exactNorms.includes(norm)) return true;

  // Verify digit 20 exists and is NOT part of another number
  const hasDigit20 = /(?:^|[^0-9])20(?:[^0-9]|$)/.test(str);
  if (!hasDigit20) return false;

  const hasInstallmentWord =
    /cuota|cuotas|cta|ctas|pago|pagos|fija|fijas|mes|meses|plan|tarjeta|finan|ahora|x|\bc\b|\bc20\b|\b20c\b/i.test(
      str
    );
  if (hasInstallmentWord) return true;

  if (/^[\s(#[N°]*20[\s)#]*$/.test(str)) return true;

  return false;
};

// Detector for Menonita Price
export const isMenonitaHeader = (rawHeader: any): boolean => {
  if (rawHeader == null) return false;
  const str = String(rawHeader).trim().toLowerCase();
  const norm = normalizeHeader(str);
  return (
    norm.includes('menonita') ||
    norm.includes('menon') ||
    str.includes('menonita') ||
    str.includes('menon')
  );
};

// Detectors for Banco Nación (BNA) Installments (3, 6, 12 cuotas)
export const isBNA3Header = (rawHeader: any): boolean => {
  if (rawHeader == null) return false;
  const str = String(rawHeader).trim().toLowerCase();
  const norm = normalizeHeader(str);
  const isBNA = /bna|nacion|nación/.test(str) || norm.includes('bna') || norm.includes('nacion');
  const is3 = /(?:^|[^0-9])3(?:[^0-9]|$)/.test(str) || norm.includes('3c') || norm.includes('3cuota') || norm.includes('3cta');
  return isBNA && is3;
};

export const isBNA6Header = (rawHeader: any): boolean => {
  if (rawHeader == null) return false;
  const str = String(rawHeader).trim().toLowerCase();
  const norm = normalizeHeader(str);
  const isBNA = /bna|nacion|nación/.test(str) || norm.includes('bna') || norm.includes('nacion');
  const is6 = /(?:^|[^0-9])6(?:[^0-9]|$)/.test(str) || norm.includes('6c') || norm.includes('6cuota') || norm.includes('6cta');
  return isBNA && is6;
};

export const isBNA12Header = (rawHeader: any): boolean => {
  if (rawHeader == null) return false;
  const str = String(rawHeader).trim().toLowerCase();
  const norm = normalizeHeader(str);
  const isBNA = /bna|nacion|nación/.test(str) || norm.includes('bna') || norm.includes('nacion');
  const is12 = /(?:^|[^0-9])12(?:[^0-9]|$)/.test(str) || norm.includes('12c') || norm.includes('12cuota') || norm.includes('12cta');
  return isBNA && is12;
};

// Detectors for Cheque Terms (30, 60, 90, 120 días)
export const isCheque30Header = (rawHeader: any): boolean => {
  if (rawHeader == null) return false;
  const str = String(rawHeader).trim().toLowerCase();
  const norm = normalizeHeader(str);
  const isCheque = /cheque|chq|\bch\b|diferido/.test(str) || norm.includes('cheque') || norm.includes('chq');
  const is30 = /(?:^|[^0-9])30(?:[^0-9]|$)/.test(str) || norm.includes('30d');
  return isCheque && is30;
};

export const isCheque60Header = (rawHeader: any): boolean => {
  if (rawHeader == null) return false;
  const str = String(rawHeader).trim().toLowerCase();
  const norm = normalizeHeader(str);
  const isCheque = /cheque|chq|\bch\b|diferido/.test(str) || norm.includes('cheque') || norm.includes('chq');
  const is60 = /(?:^|[^0-9])60(?:[^0-9]|$)/.test(str) || norm.includes('60d');
  return isCheque && is60;
};

export const isCheque90Header = (rawHeader: any): boolean => {
  if (rawHeader == null) return false;
  const str = String(rawHeader).trim().toLowerCase();
  const norm = normalizeHeader(str);
  const isCheque = /cheque|chq|\bch\b|diferido/.test(str) || norm.includes('cheque') || norm.includes('chq');
  const is90 = /(?:^|[^0-9])90(?:[^0-9]|$)/.test(str) || norm.includes('90d');
  return isCheque && is90;
};

export const isCheque120Header = (rawHeader: any): boolean => {
  if (rawHeader == null) return false;
  const str = String(rawHeader).trim().toLowerCase();
  const norm = normalizeHeader(str);
  const isCheque = /cheque|chq|\bch\b|diferido/.test(str) || norm.includes('cheque') || norm.includes('chq');
  const is120 = /(?:^|[^0-9])120(?:[^0-9]|$)/.test(str) || norm.includes('120d');
  return isCheque && is120;
};

// Detector for Wholesale Price (Precio Mayorista)
export const isMayoristaHeader = (rawHeader: any): boolean => {
  if (rawHeader == null) return false;
  const str = String(rawHeader).trim().toLowerCase();
  const norm = normalizeHeader(str);

  if (isCuota4Header(rawHeader) || isCuota20Header(rawHeader) || isMenonitaHeader(rawHeader)) return false;

  const exactMatches = [
    'mayorista',
    'preciomayorista',
    'p.mayorista',
    'pmayorista',
    'may',
    'preciomay',
    'costomayorista',
    'valormayorista',
  ];
  if (exactMatches.includes(norm)) return true;

  if (/mayorista|may\b/i.test(str)) return true;

  return false;
};

// Detector for Cash Price (Precio Contado / Efectivo / Lista / PVP / Venta)
// Strictly rejects installment headers so it won't steal "Precio 4 Cuotas"
export const isPrecioContadoHeader = (rawHeader: any): boolean => {
  if (rawHeader == null) return false;
  const str = String(rawHeader).trim().toLowerCase();
  const norm = normalizeHeader(str);

  // Must NOT be an installment header, menonita, bna, cheque or mayorista
  if (
    isCuota4Header(rawHeader) ||
    isCuota20Header(rawHeader) ||
    isMayoristaHeader(rawHeader) ||
    isMenonitaHeader(rawHeader) ||
    isBNA3Header(rawHeader) ||
    isBNA6Header(rawHeader) ||
    isBNA12Header(rawHeader) ||
    isCheque30Header(rawHeader) ||
    isCheque60Header(rawHeader) ||
    isCheque90Header(rawHeader) ||
    isCheque120Header(rawHeader)
  ) {
    return false;
  }
  if (/cuota|cta|finan|tarjeta|banco|cheque|chq|menon|\b4\b|\b20\b|\b12\b|\b6\b|\b3\b/i.test(str)) {
    if (!/contado|efectivo/i.test(str)) {
      return false;
    }
  }

  const exactMatches = [
    'preciocontado',
    'contado',
    'precioefectivo',
    'efectivo',
    'pcontado',
    'p.contado',
    'pcon',
    'preciolista',
    'lista',
    'precio',
    'costo',
    'valor',
    'pesos',
    'ars',
    'importe',
    'monto',
    'unitario',
    'preciounitario',
    'neto',
    'precioneto',
    'preciofinal',
    'final',
    'precioventa',
    'pventa',
    'venta',
    'pvp',
    'preciopublico',
    'publico',
    'preciodelista',
    'listaprecios',
    'listadeprecios',
    'preciosugerido',
    'valorfinal',
    'costofinal',
    'total',
    'preciototal',
    'precioars',
    'preciopesos',
    'tarifa',
    'contadoefectivo',
    'preciocontadoefectivo',
    'precio1pago',
    '1pago',
  ];
  if (exactMatches.includes(norm)) return true;

  if (
    /^(?:precio|p\.?|valor|costo|tarifa|importe)\s*(?:contado|efectivo|lista|unitario|neto|final|venta|publico|sugerido|\$)?$/i.test(
      str
    )
  ) {
    return true;
  }
  if (/contado|efectivo|pvp|precioventa|preciofinal|preciolista/i.test(norm)) return true;
  if (/^contado|^efectivo/i.test(str)) return true;

  return false;
};

// Extract Rim/Rodado from dimensions string (e.g. "205/55 R16" -> "R16", "265/70/17" -> "R17")
export const extractRodadoFromDimensions = (dim: string): string => {
  if (!dim) return 'R16';
  const matchR = dim.match(/R\s*([0-9]{2}(?:\.[0-9])?)/i);
  if (matchR && matchR[1]) {
    return `R${matchR[1]}`;
  }
  const matchNum = dim.match(/(?:[\/\s-]|^)(1[2-9]|2[0-4])(?:\s|$)/);
  if (matchNum && matchNum[1]) {
    return `R${matchNum[1]}`;
  }
  return 'R16';
};

// Deduce vehicle category if omitted in Excel
export const deduceCategory = (
  modelo: string,
  dimensiones: string,
  rodado: string
): VehicleCategory => {
  const combined = `${modelo} ${dimensiones} ${rodado}`.toUpperCase();

  // Utilitarios / Carga / Commercial
  if (
    combined.includes('CARGO') ||
    combined.includes('AGILIS') ||
    combined.includes('VAN') ||
    combined.includes('8PR') ||
    combined.includes('6PR') ||
    /R\d+C\b/.test(combined) ||
    combined.includes('UTILITARIO')
  ) {
    return 'Utilitario';
  }

  // SUV / 4x4
  if (
    combined.includes('SUV') ||
    combined.includes('4X4') ||
    combined.includes('A/T') ||
    combined.includes('AT') ||
    combined.includes('M/T') ||
    combined.includes('MT') ||
    combined.includes('LTX') ||
    combined.includes('KO2') ||
    combined.includes('TERRAIN') ||
    combined.includes('CROSS') ||
    combined.includes('WRANGLER') ||
    combined.includes('DUELER')
  ) {
    return 'SUV / 4x4';
  }

  return 'Auto';
};

// Known tire brands dictionary with prioritized regex matching
export const KNOWN_TIRE_BRANDS: { canonical: string; pattern: RegExp }[] = [
  // Multi-word and prefix brands first
  { canonical: 'BFGoodrich', pattern: /\b(bf[\s\.\-\/]?goodrich|bf[\s\.\-\/]?goodrcich|goodrcich|bfg|goodrich)\b/i },
  { canonical: 'General Tire', pattern: /\b(general[\s\.-]?tire)\b/i },
  { canonical: 'GT Radial', pattern: /\b(gt[\s\.-]?radial|gtradial)\b/i },
  { canonical: 'Royal Black', pattern: /\b(royal[\s\.-]?black)\b/i },
  { canonical: 'Double King', pattern: /\b(double[\s\.-]?king)\b/i },
  { canonical: 'Double Star', pattern: /\b(double[\s\.-]?star|doublestar)\b/i },
  { canonical: 'Good Year', pattern: /\b(good[\s\.-]?year)\b/i },
  { canonical: 'Goodride', pattern: /\b(good[\s\.-]?ride|goodride)\b/i },
  { canonical: 'Westlake', pattern: /\b(west[\s\.-]?lake|westlake)\b/i },
  { canonical: 'Linglong', pattern: /\b(ling[\s\.-]?long|linglong)\b/i },
  { canonical: 'Sunfull', pattern: /\b(sun[\s\.-]?full|sunfull)\b/i },
  { canonical: 'Hifly', pattern: /\b(hi[\s\.-]?fly|hifly)\b/i },
  { canonical: 'Landsail', pattern: /\b(land[\s\.-]?sail|landsail)\b/i },
  { canonical: 'Chaoyang', pattern: /\b(chao[\s\.-]?yang|chaoyang)\b/i },
  { canonical: 'Three-A', pattern: /\b(three[\s\.-]?a)\b/i },
  // Major brands & Argentine market favorites
  { canonical: 'Michelin', pattern: /\b(michelin|mich)\b/i },
  { canonical: 'Pirelli', pattern: /\b(pirelli|pir)\b/i },
  { canonical: 'Bridgestone', pattern: /\b(bridgestone|bridge)\b/i },
  { canonical: 'Goodyear', pattern: /\b(goodyear)\b/i },
  { canonical: 'Continental', pattern: /\b(continental|conti)\b/i },
  { canonical: 'Firestone', pattern: /\b(firestone)\b/i },
  { canonical: 'Fate', pattern: /\b(fate|fatecargo|sentiva|eximia|prestiva|maxisport|pininfarina)\b/i },
  { canonical: 'Dunlop', pattern: /\b(dunlop)\b/i },
  { canonical: 'Hankook', pattern: /\b(hankook)\b/i },
  { canonical: 'Yokohama', pattern: /\b(yokohama|yoko)\b/i },
  { canonical: 'Kumho', pattern: /\b(kumho)\b/i },
  { canonical: 'Toyo', pattern: /\b(toyo)\b/i },
  { canonical: 'Nexen', pattern: /\b(nexen)\b/i },
  { canonical: 'Cooper', pattern: /\b(cooper)\b/i },
  { canonical: 'Maxxis', pattern: /\b(maxxis)\b/i },
  { canonical: 'Falken', pattern: /\b(falken)\b/i },
  { canonical: 'Zmax', pattern: /\b(zmax|z[\s\-]?max)\b/i },
  { canonical: 'Fortune', pattern: /\b(fortune|fortinr)\b/i },
  { canonical: 'Onyx', pattern: /\b(onyx(?:\s*tbr)?|onyn(?:\s*tbr)?)\b/i },
  { canonical: 'Evergreen', pattern: /\b(evergreen)\b/i },
  { canonical: 'Pace', pattern: /\b(pace)\b/i },
  { canonical: 'Triangle', pattern: /\b(triangle)\b/i },
  { canonical: 'Sailun', pattern: /\b(sailun)\b/i },
  { canonical: 'Giti', pattern: /\b(giti)\b/i },
  { canonical: 'Roadstone', pattern: /\b(roadstone)\b/i },
  { canonical: 'Radar', pattern: /\b(radar)\b/i },
  { canonical: 'Mazzini', pattern: /\b(mazzini)\b/i },
  { canonical: 'Compasal', pattern: /\b(compasal)\b/i },
  { canonical: 'Lanvigator', pattern: /\b(lanvigator)\b/i },
  { canonical: 'Roadmarch', pattern: /\b(roadmarch)\b/i },
  { canonical: 'Haida', pattern: /\b(haida)\b/i },
  { canonical: 'Austone', pattern: /\b(austone)\b/i },
  { canonical: 'Aplus', pattern: /\b(aplus)\b/i },
  { canonical: 'Rovelo', pattern: /\b(rovelo)\b/i },
  { canonical: 'Kenda', pattern: /\b(kenda)\b/i },
  { canonical: 'Nankang', pattern: /\b(nankang)\b/i },
  { canonical: 'Federal', pattern: /\b(federal)\b/i },
  { canonical: 'Delinte', pattern: /\b(delinte)\b/i },
  { canonical: 'Centara', pattern: /\b(centara)\b/i },
  { canonical: 'Mirage', pattern: /\b(mirage)\b/i },
  { canonical: 'Windforce', pattern: /\b(windforce)\b/i },
  { canonical: 'Tracmax', pattern: /\b(tracmax)\b/i },
  { canonical: 'Habilead', pattern: /\b(habilead)\b/i },
  { canonical: 'Kapsen', pattern: /\b(kapsen)\b/i },
  { canonical: 'Tourador', pattern: /\b(tourador)\b/i },
  { canonical: 'Waterfall', pattern: /\b(waterfall)\b/i },
  { canonical: 'Grenlander', pattern: /\b(grenlander|greenlander)\b/i },
  { canonical: 'Firemax', pattern: /\b(firemax)\b/i },
  { canonical: 'Comforser', pattern: /\b(comforser)\b/i },
  { canonical: 'Rapid', pattern: /\b(rapid)\b/i },
  { canonical: 'Aptany', pattern: /\b(aptany)\b/i },
  { canonical: 'Ovation', pattern: /\b(ovation)\b/i },
  { canonical: 'Wanli', pattern: /\b(wanli)\b/i },
  { canonical: 'Rotalla', pattern: /\b(rotalla)\b/i },
  { canonical: 'Petlas', pattern: /\b(petlas)\b/i },
  { canonical: 'Barum', pattern: /\b(barum)\b/i },
  { canonical: 'Semperit', pattern: /\b(semperit)\b/i },
  { canonical: 'Uniroyal', pattern: /\b(uniroyal)\b/i },
  { canonical: 'Viking', pattern: /\b(viking)\b/i },
  { canonical: 'Mitas', pattern: /\b(mitas)\b/i },
  { canonical: 'Trazano', pattern: /\b(trazano)\b/i },
  { canonical: 'Taurus', pattern: /\b(taurus)\b/i },
  { canonical: 'Riken', pattern: /\b(riken)\b/i },
  { canonical: 'Kormoran', pattern: /\b(kormoran)\b/i },
  { canonical: 'Kelly', pattern: /\b(kelly)\b/i },
  { canonical: 'Seiberling', pattern: /\b(seiberling)\b/i },
  { canonical: 'Dayton', pattern: /\b(dayton)\b/i },
  { canonical: 'Formula', pattern: /\b(formula)\b/i },
  { canonical: 'Warrior', pattern: /\b(warrior)\b/i },
  { canonical: 'Jinyu', pattern: /\b(jinyu)\b/i },
  { canonical: 'Altenzo', pattern: /\b(altenzo)\b/i },
  { canonical: 'Annaite', pattern: /\b(annaite)\b/i },
  { canonical: 'Antares', pattern: /\b(antares)\b/i },
  { canonical: 'Aoteli', pattern: /\b(aoteli)\b/i },
  { canonical: 'Armstrong', pattern: /\b(armstrong)\b/i },
  { canonical: 'Atlas', pattern: /\b(atlas)\b/i },
  { canonical: 'Atturo', pattern: /\b(atturo)\b/i },
  { canonical: 'Blacklion', pattern: /\b(blacklion)\b/i },
  { canonical: 'Boto', pattern: /\b(boto)\b/i },
  { canonical: 'Cachland', pattern: /\b(cachland)\b/i },
  { canonical: 'Crosswind', pattern: /\b(crosswind)\b/i },
  { canonical: 'Deestone', pattern: /\b(deestone)\b/i },
  { canonical: 'Duraturn', pattern: /\b(duraturn)\b/i },
  { canonical: 'Farroad', pattern: /\b(farroad)\b/i },
  { canonical: 'Fullrun', pattern: /\b(fullrun)\b/i },
  { canonical: 'Fronway', pattern: /\b(fronway)\b/i },
  { canonical: 'Greentrac', pattern: /\b(greentrac)\b/i },
  { canonical: 'Headway', pattern: /\b(headway)\b/i },
  { canonical: 'Hilo', pattern: /\b(hilo)\b/i },
  { canonical: 'Joyroad', pattern: /\b(joyroad)\b/i },
  { canonical: 'Landgolden', pattern: /\b(landgolden)\b/i },
  { canonical: 'Leao', pattern: /\b(leao)\b/i },
  { canonical: 'Marcher', pattern: /\b(marcher)\b/i },
  { canonical: 'Mileking', pattern: /\b(mileking)\b/i },
  { canonical: 'Nereus', pattern: /\b(nereus)\b/i },
  { canonical: 'OGreen', pattern: /\b(ogreen)\b/i },
  { canonical: 'Otani', pattern: /\b(otani)\b/i },
  { canonical: 'Powertrac', pattern: /\b(powertrac)\b/i },
  { canonical: 'Prinx', pattern: /\b(prinx)\b/i },
  { canonical: 'Roadcruza', pattern: /\b(roadcruza)\b/i },
  { canonical: 'Sunote', pattern: /\b(sunote)\b/i },
  { canonical: 'Terraking', pattern: /\b(terraking)\b/i },
  { canonical: 'Toledo', pattern: /\b(toledo)\b/i },
  { canonical: 'Tomket', pattern: /\b(tomket)\b/i },
  { canonical: 'Transmate', pattern: /\b(transmate)\b/i },
  { canonical: 'Zeetex', pattern: /\b(zeetex)\b/i },
  { canonical: 'Zeta', pattern: /\b(zeta)\b/i },
  { canonical: 'BKT', pattern: /\bbkt\b/i },
  { canonical: 'Advance', pattern: /\badvance\b/i },
  { canonical: 'Armour', pattern: /\barmour\b/i },
  { canonical: 'Carlisle', pattern: /\bcarlisle\b/i },
  { canonical: 'Galaxy', pattern: /\bgalaxy\b/i },
  { canonical: 'Titan', pattern: /\btitan\b/i },
  { canonical: 'Trelleborg', pattern: /\btrelleborg\b/i },
  { canonical: 'General', pattern: /\bgeneral\b/i },
];

// Detect if a text string contains a known tire brand
export const detectBrandInText = (
  text: any
): { brand: string; cleanText: string } | null => {
  if (text == null) return null;
  const str = String(text).trim();
  if (!str) return null;

  for (const b of KNOWN_TIRE_BRANDS) {
    if (b.pattern.test(str)) {
      const clean = str.replace(b.pattern, '').replace(/\s+/g, ' ').trim();
      return {
        brand: b.canonical,
        cleanText: clean,
      };
    }
  }

  return null;
};

// Escape regex metacharacters
const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Detect if a text string contains tire dimensions (e.g. 205/55 R16, 215/55r16xl, 265/70-16, 31X10.50R15, 7.50R16)
export const extractTireDimensionFromText = (
  text: any
): { dimension: string; cleanText: string } | null => {
  if (text == null) return null;
  const str = String(text).trim();
  if (!str) return null;

  const dimSig = parseDimension(str);
  if (dimSig) {
    let clean = str;
    if (dimSig.raw) {
      clean = clean.replace(new RegExp(escapeRegex(dimSig.raw), 'i'), ' ');
    }
    // Strip leftover isolated reinforcement tags left adjacent to removed dimension
    clean = clean.replace(/\b(?:XL|RF|REINF)\b/gi, ' ').replace(/\s+/g, ' ').trim();
    return { dimension: dimSig.canonical, cleanText: clean };
  }
  return null;
};

// ==========================================
// STRICT FIELD CLASSIFIERS & COLUMN VALIDATORS
// Prevent tire dimensions (e.g. "215/55r16xl"), prices, stock counts,
// rodados or load indices from EVER being misclassified as Brand (Marca).
// ==========================================

export const isTireDimensionString = (val: any): boolean => {
  if (val == null) return false;
  const str = String(val).trim();
  if (!str || str.length < 4) return false;

  if (parseDimension(str)) return true;

  // Catch incomplete/unusual tire dimension syntax (e.g. "215/55", "215/55-16XL", "205 55 16", "215/55R")
  if (/(?:^|[^0-9A-Z])(?:LT|ST|P)?\s*[1-3]\d{2}\s*[\/\-]\s*\d{2}(?:\.\d)?(?:\s*(?:Z?R|r|-)?\s*\d{2}(?:\.5)?(?:C|XL|RF)?)?/i.test(str)) {
    return true;
  }
  // Flotation dimensions (e.g. "31x10.50R15", "33X12.5")
  if (/\b[2-4]\d\s*[xX\*]\s*\d{1,2}(?:\.\d{1,2})?(?:\s*R?\s*\d{2})?\b/i.test(str)) {
    return true;
  }
  // Commercial sizes like "7.50R16", "7.50-16", "11R22.5"
  if (/\b\d{1,2}\.\d{2}\s*(?:R|-)?\s*\d{2}(?:\.5)?\b/i.test(str)) {
    return true;
  }
  return false;
};

export const isLoadSpeedIndexString = (val: any): boolean => {
  if (val == null) return false;
  const str = String(val).trim().toUpperCase();
  if (!str) return false;
  if (/^\d{2,3}(?:\/\d{2,3})?\s*[A-HJ-Z]{1,2}$/.test(str)) return true;
  if (/^(?:XL|RF|C|TL|TT|REINF|\d{1,2}\s*PR|PR\s*\d{1,2})$/.test(str)) return true;
  return false;
};

export const isRodadoString = (val: any): boolean => {
  if (val == null) return false;
  const str = String(val).trim().toUpperCase();
  return /^(?:R\s*)?(?:1[2-9]|2[0-6])(?:\.5)?(?:\s*C)?["']?$/.test(str);
};

export const isInvalidBrandCandidate = (val: any): boolean => {
  if (val == null) return true;
  const str = String(val).trim();
  if (!str || str.length < 2) return true;

  // Always allow known tire brands unless the value is ALSO predominantly a dimension without brand separation
  // Note: detectBrandInText matches substrings like "Michelin", so we check if str is ONLY a dimension first
  if (isTireDimensionString(str) && !detectBrandInText(str)) return true;
  if (isLoadSpeedIndexString(str)) return true;
  if (isRodadoString(str)) return true;

  // Currency or numbers (e.g. "$150.000", "125000", "4", "10.5")
  if (/^[\$\€\s]*-?\d[\d.,]*$/.test(str)) return true;

  // Starts with 3 digits + separator (dimension fragment) or has slash with digits
  if (/^\d{2,3}\s*[\/xX\-]\s*\d{2}/.test(str)) return true;
  if (/\d\s*\/\s*\d/.test(str) && !detectBrandInText(str)) return true;

  // Pure alphanumeric SKU / article code with digits and no known brand (e.g. "COD1234", "2055516")
  if (/\d{3,}/.test(str) && !detectBrandInText(str)) return true;

  // Generic headers / placeholders / categories that are never brands
  const norm = normalizeHeader(str);
  const forbiddenNorms = new Set([
    'marca', 'medida', 'medidas', 'dimension', 'dimensiones', 'modelo', 'modelos',
    'precio', 'contado', 'efectivo', 'cuotas', 'stock', 'cantidad', 'rodado',
    'indice', 'categoria', 'codigo', 'sku', 'descripcion', 'producto', 'item',
    'neumatico', 'neumaticos', 'cubierta', 'cubiertas', 'llanta', 'llantas',
    'auto', 'suv', 'camioneta', 'utilitario', 'camion', 'agro', 'sinmarca',
    'generica', 'generico', 'varios', 'na', 'null', 'undefined', 'xl', 'rf',
  ]);
  if (forbiddenNorms.has(norm)) return true;

  return false;
};

export type ColumnValidationRole =
  | 'marca'
  | 'modelo'
  | 'dimensiones'
  | 'rodado'
  | 'categoria'
  | 'indice'
  | 'precio'
  | 'stock'
  | 'codigo'
  | 'descripcion';

export interface ColumnValueStats {
  nonEmptyCount: number;
  dimCount: number;
  knownBrandCount: number;
  invalidBrandCount: number;
  priceCount: number;
  smallIntCount: number;
  indexCount: number;
  rodadoCount: number;
}

export const profileColumnValues = (rows: any[][] | undefined, colIdx: number): ColumnValueStats => {
  const stats: ColumnValueStats = {
    nonEmptyCount: 0,
    dimCount: 0,
    knownBrandCount: 0,
    invalidBrandCount: 0,
    priceCount: 0,
    smallIntCount: 0,
    indexCount: 0,
    rodadoCount: 0,
  };
  if (!rows || rows.length === 0 || colIdx < 0) return stats;

  const limit = Math.min(rows.length, 60);
  for (let r = 0; r < limit; r++) {
    const raw = rows[r]?.[colIdx];
    const str = String(raw ?? '').trim();
    if (!str) continue;

    stats.nonEmptyCount++;
    const hasDim = isTireDimensionString(str);
    const hasBrand = Boolean(detectBrandInText(str));
    if (hasDim) stats.dimCount++;
    if (hasBrand) stats.knownBrandCount++;
    if (hasDim || isInvalidBrandCandidate(str)) stats.invalidBrandCount++;
    if (isLoadSpeedIndexString(str)) stats.indexCount++;
    if (isRodadoString(str)) stats.rodadoCount++;

    const num = parseCleanNumber(str);
    if (!hasDim && num >= 1500 && /^[\$\s\d.,-]+$/.test(str)) {
      stats.priceCount++;
    } else if (!hasDim && num >= 0 && num <= 1000 && /^\d+$/.test(str)) {
      stats.smallIntCount++;
    }
  }
  return stats;
};

export const isColumnCompatibleWithRole = (
  rows: any[][] | undefined,
  colIdx: number,
  role: ColumnValidationRole
): boolean => {
  if (colIdx < 0) return false;
  if (!rows || rows.length === 0) return true;

  const s = profileColumnValues(rows, colIdx);
  if (s.nonEmptyCount === 0) return true;

  const n = s.nonEmptyCount;
  const dimRatio = s.dimCount / n;
  const priceRatio = s.priceCount / n;
  const smallIntRatio = s.smallIntCount / n;
  const indexRatio = s.indexCount / n;
  const rodadoRatio = s.rodadoCount / n;
  const knownBrandRatio = s.knownBrandCount / n;
  const invalidBrandRatio = s.invalidBrandCount / n;

  switch (role) {
    case 'marca':
      // NEVER accept a column that contains tire dimensions, prices, indices, rodados, or pure numbers as Marca!
      if (s.dimCount > 0 && dimRatio >= 0.1) return false;
      if (priceRatio >= 0.25) return false;
      if (smallIntRatio >= 0.4) return false;
      if (indexRatio >= 0.35) return false;
      if (rodadoRatio >= 0.4) return false;
      if (invalidBrandRatio >= 0.5 && knownBrandRatio === 0) return false;
      return true;

    case 'dimensiones':
      if (priceRatio >= 0.5 && dimRatio === 0) return false;
      if (knownBrandRatio >= 0.6 && dimRatio === 0) return false;
      if (smallIntRatio >= 0.8 && dimRatio === 0) return false;
      return true;

    case 'modelo':
      if (priceRatio >= 0.5) return false;
      if (smallIntRatio >= 0.7 && dimRatio === 0) return false;
      // Reject pure dimension-only column from stealing modelo if it has zero non-dim words
      if (dimRatio >= 0.9) return false;
      return true;

    case 'precio':
      if (dimRatio >= 0.15) return false;
      if (knownBrandRatio >= 0.3 && priceRatio === 0) return false;
      return true;

    case 'stock':
      if (dimRatio >= 0.1) return false;
      if (knownBrandRatio >= 0.3 && smallIntRatio === 0) return false;
      return true;

    case 'rodado':
      if (priceRatio >= 0.3) return false;
      return true;

    default:
      return true;
  }
};

export const detectColumnMapping = (
  headers: string[],
  sampleRows?: any[][]
): ColumnMappingResult => {
  const mapping: ColumnMappingResult = {};

  // 1. FIRST PRIORITY: Detect Cuotas 4 and Cuotas 20 to avoid being hijacked by generic "precio"
  for (const rawHeader of headers) {
    if (!mapping.precioCuota4Col && isCuota4Header(rawHeader)) {
      mapping.precioCuota4Col = rawHeader;
    }
    if (!mapping.precioCuota20Col && isCuota20Header(rawHeader)) {
      mapping.precioCuota20Col = rawHeader;
    }
  }

  // 2. SECOND PRIORITY: Detect Precio Contado using intelligent priority scoring
  // A column that specifically states "contado", "efectivo", "pcontado" MUST have higher priority
  // than a generic "precio lista", "precio", or "valor".
  let bestContadoHeader: string | undefined;
  let bestContadoScore = 0;

  for (const rawHeader of headers) {
    if (
      rawHeader === mapping.precioCuota4Col ||
      rawHeader === mapping.precioCuota20Col ||
      isMayoristaHeader(rawHeader) ||
      isMenonitaHeader(rawHeader) ||
      isBNA3Header(rawHeader) ||
      isBNA6Header(rawHeader) ||
      isBNA12Header(rawHeader) ||
      isCheque30Header(rawHeader) ||
      isCheque60Header(rawHeader) ||
      isCheque90Header(rawHeader) ||
      isCheque120Header(rawHeader)
    ) {
      continue;
    }

    if (isPrecioContadoHeader(rawHeader)) {
      const str = String(rawHeader).trim().toLowerCase();
      const norm = normalizeHeader(str);
      let score = 50;

      // Tier 1: Explicit cash / contado indicators (Score 100)
      if (
        /contado|efectivo|pcontado|p\.contado|pcon|efvo|cash/i.test(str) ||
        norm.includes('contado') ||
        norm.includes('efectivo')
      ) {
        score = 100;
      }
      // Tier 2: Final / Sale / Net / Public / PVP (Score 80)
      else if (
        /precio\s*final|precio\s*venta|p\.?venta|p\.?final|unitario|pvp|publico|precio\s*neto|cliente/i.test(str) ||
        norm.includes('preciofinal') ||
        norm.includes('precioventa')
      ) {
        score = 80;
      }
      // Tier 3: Pure "precio", "valor", "importe", "$" (Score 60)
      else if (
        /^(?:precio|valor|importe|costo|\$|ars|pesos)$/i.test(str) ||
        norm === 'precio' ||
        norm === 'valor'
      ) {
        score = 60;
      }
      // Tier 4: "precio lista", "lista", "sugerido" (Score 40)
      else if (/lista|sugerido/i.test(str)) {
        score = 40;
      }

      if (score > bestContadoScore) {
        bestContadoScore = score;
        bestContadoHeader = rawHeader;
      }
    }
  }

  if (bestContadoHeader) {
    mapping.precioContadoCol = bestContadoHeader;
  }

  // If Precio Contado header was not found, check sample rows for currency/price numerical values
  if (!mapping.precioContadoCol && sampleRows && sampleRows.length > 0) {
    const colPriceCounts = new Array(headers.length).fill(0);
    const rowsToInspect = sampleRows.slice(0, 15);

    rowsToInspect.forEach((r) => {
      if (!Array.isArray(r)) return;
      r.forEach((cell, colIdx) => {
        if (colIdx < headers.length) {
          const num = parseCleanNumber(cell);
          // Common Argentine tire price range: $15,000 to $5,000,000
          if (num >= 15000 && num <= 5000000) {
            colPriceCounts[colIdx]++;
          }
        }
      });
    });

    let bestPriceIdx = -1;
    let maxPrices = 0;
    colPriceCounts.forEach((count, idx) => {
      const h = headers[idx];
      if (
        count > maxPrices &&
        h !== mapping.precioCuota4Col &&
        h !== mapping.precioCuota20Col
      ) {
        maxPrices = count;
        bestPriceIdx = idx;
      }
    });

    if (bestPriceIdx >= 0 && maxPrices >= 2) {
      mapping.precioContadoCol = headers[bestPriceIdx];
    }
  }

  // 3. Detect Precio Mayorista
  for (const rawHeader of headers) {
    if (
      !mapping.precioMayoristaCol &&
      rawHeader !== mapping.precioCuota4Col &&
      rawHeader !== mapping.precioCuota20Col &&
      rawHeader !== mapping.precioContadoCol &&
      isMayoristaHeader(rawHeader)
    ) {
      mapping.precioMayoristaCol = rawHeader;
      break;
    }
  }

  // 4. Detect Precio Menonita
  for (const rawHeader of headers) {
    if (!mapping.precioMenonitaCol && isMenonitaHeader(rawHeader)) {
      mapping.precioMenonitaCol = rawHeader;
      break;
    }
  }

  // 5. Detect Banco Nación (BNA) Cuotas
  for (const rawHeader of headers) {
    if (!mapping.precioCuotaBNA3Col && isBNA3Header(rawHeader)) {
      mapping.precioCuotaBNA3Col = rawHeader;
    }
    if (!mapping.precioCuotaBNA6Col && isBNA6Header(rawHeader)) {
      mapping.precioCuotaBNA6Col = rawHeader;
    }
    if (!mapping.precioCuotaBNA12Col && isBNA12Header(rawHeader)) {
      mapping.precioCuotaBNA12Col = rawHeader;
    }
  }

  // 6. Detect Cheques
  for (const rawHeader of headers) {
    if (!mapping.precioCheque30Col && isCheque30Header(rawHeader)) {
      mapping.precioCheque30Col = rawHeader;
    }
    if (!mapping.precioCheque60Col && isCheque60Header(rawHeader)) {
      mapping.precioCheque60Col = rawHeader;
    }
    if (!mapping.precioCheque90Col && isCheque90Header(rawHeader)) {
      mapping.precioCheque90Col = rawHeader;
    }
    if (!mapping.precioCheque120Col && isCheque120Header(rawHeader)) {
      mapping.precioCheque120Col = rawHeader;
    }
  }

  // Helper for other fields:
  // Pass 1: exact normalized header match (safe for 1-2 letter headers like "M" or "R").
  // Pass 2: substring match ONLY when BOTH header and synonym are >= 3 chars (prevents "M" matching "MEDIDA").
  // Always checks column cell compatibility against sampleRows so a dimension column NEVER maps to Marca.
  const findHeader = (
    synonyms: string[],
    exclude: (string | undefined)[],
    role?: ColumnValidationRole
  ): string | undefined => {
    const checkCandidate = (rawHeader: string): boolean => {
      if (exclude.includes(rawHeader)) return false;
      if (!role || !sampleRows || sampleRows.length === 0) return true;
      const colIdx = headers.indexOf(rawHeader);
      return isColumnCompatibleWithRole(sampleRows, colIdx, role);
    };

    // Pass 1: exact match
    for (const rawHeader of headers) {
      if (!checkCandidate(rawHeader)) continue;
      const norm = normalizeHeader(rawHeader);
      if (!norm) continue;
      for (const syn of synonyms) {
        const synNorm = normalizeHeader(syn);
        if (norm === synNorm) {
          return rawHeader;
        }
      }
    }

    // Pass 2: safe substring match (only for >= 3 char tokens, never 1-2 char abbreviations)
    for (const rawHeader of headers) {
      if (!checkCandidate(rawHeader)) continue;
      const norm = normalizeHeader(rawHeader);
      if (!norm || norm.length < 3) continue;
      for (const syn of synonyms) {
        const synNorm = normalizeHeader(syn);
        if (synNorm.length < 3) continue;
        if (norm.includes(synNorm) || (norm.length >= 4 && synNorm.includes(norm))) {
          return rawHeader;
        }
      }
    }
    return undefined;
  };

  const used = () => [
    mapping.precioCuota4Col,
    mapping.precioCuota20Col,
    mapping.precioContadoCol,
    mapping.precioMayoristaCol,
    mapping.precioMenonitaCol,
    mapping.precioCuotaBNA3Col,
    mapping.precioCuotaBNA6Col,
    mapping.precioCuotaBNA12Col,
    mapping.precioCheque30Col,
    mapping.precioCheque60Col,
    mapping.precioCheque90Col,
    mapping.precioCheque120Col,
  ];

  // Validate precioContadoCol wasn't accidentally assigned to a dimension column
  if (mapping.precioContadoCol && sampleRows && sampleRows.length > 0) {
    const pIdx = headers.indexOf(mapping.precioContadoCol);
    if (!isColumnCompatibleWithRole(sampleRows, pIdx, 'precio')) {
      mapping.precioContadoCol = undefined;
    }
  }

  // DIMENSIONES / MEDIDA FIRST (so dimension columns are claimed early and never confused with Marca or Modelo)
  mapping.dimensionesCol = findHeader(
    [
      'dimensiones',
      'dimension',
      'medida',
      'medidas',
      'size',
      'tamano',
      'tamaño',
      'cubierta',
      'neumatico',
      'tire',
      'med',
    ],
    used(),
    'dimensiones'
  );

  // Content-based detection for Dimensiones if header wasn't obvious
  if (!mapping.dimensionesCol && sampleRows && sampleRows.length > 0) {
    const colDimCounts = new Array(headers.length).fill(0);
    const rowsToInspect = sampleRows.slice(0, 25);

    rowsToInspect.forEach((r) => {
      if (!Array.isArray(r)) return;
      r.forEach((cell, colIdx) => {
        if (colIdx < headers.length && isTireDimensionString(cell)) {
          colDimCounts[colIdx]++;
        }
      });
    });

    let bestDimIdx = -1;
    let maxDims = 0;
    colDimCounts.forEach((count, idx) => {
      const h = headers[idx];
      if (count > maxDims && !used().includes(h)) {
        maxDims = count;
        bestDimIdx = idx;
      }
    });

    if (bestDimIdx >= 0 && maxDims >= 2) {
      mapping.dimensionesCol = headers[bestDimIdx];
    }
  }

  // Marca: First by header synonyms (strictly validated against column cell values!)
  mapping.marcaCol = findHeader(
    [
      'marca',
      'brand',
      'fabricante',
      'marcas',
      'lineademarca',
      'fabr',
      'proveedor',
      'm',
      'brd',
    ],
    [...used(), mapping.dimensionesCol],
    'marca'
  );

  // If Marca header was not found, inspect sample rows to see if a column consistently has known tire brands (AND zero dimensions)
  if (!mapping.marcaCol && sampleRows && sampleRows.length > 0) {
    const rowsToInspect = sampleRows.slice(0, 25);
    let bestColIdx = -1;
    let maxBrands = 0;

    headers.forEach((h, idx) => {
      if (used().includes(h) || h === mapping.dimensionesCol) return;
      if (!isColumnCompatibleWithRole(rowsToInspect, idx, 'marca')) return;
      let count = 0;
      rowsToInspect.forEach((r) => {
        if (Array.isArray(r) && detectBrandInText(r[idx])) count++;
      });
      if (count > maxBrands) {
        maxBrands = count;
        bestColIdx = idx;
      }
    });

    if (bestColIdx >= 0 && maxBrands >= 2) {
      mapping.marcaCol = headers[bestColIdx];
    }
  }

  // Modelo
  mapping.modeloCol = findHeader(
    [
      'modelo',
      'model',
      'diseno',
      'diseño',
      'linea',
      'patron',
      'pattern',
      'nombre',
      'descripcionmodelo',
    ],
    [...used(), mapping.marcaCol, mapping.dimensionesCol],
    'modelo'
  );

  // Rodado
  mapping.rodadoCol = findHeader(
    ['rodado', 'aro', 'rim', 'diametro', 'r'],
    [...used(), mapping.marcaCol, mapping.modeloCol, mapping.dimensionesCol],
    'rodado'
  );

  // Categoria
  mapping.categoriaCol = findHeader(
    ['categoria', 'categoría', 'category', 'tipo', 'tipovehiculo', 'segmento', 'uso'],
    [...used(), mapping.dimensionesCol, mapping.marcaCol],
    'categoria'
  );

  // Indice
  mapping.indiceCol = findHeader(
    ['indice', 'índice', 'iciv', 'carga', 'velocidad', 'indicecarga', 'loadindex', 'ic'],
    [...used(), mapping.dimensionesCol, mapping.marcaCol],
    'indice'
  );

  // Stock branch-specific column detection (Local, Santa Rosa, América)
  mapping.stockLocalCol = findHeader(
    ['stockcasacentral', 'stockcentral', 'stk_local', 'stocklocal', 'stklocal'],
    used(),
    'stock'
  );
  mapping.stockSantaRosaCol = findHeader(
    ['stocksantarosa', 'stksantarosa', 'stksr', 'stocklapampa', 'stock_sr', 'stk_santarosa'],
    [...used(), mapping.stockLocalCol],
    'stock'
  );
  mapping.stockAmericaCol = findHeader(
    ['stockamerica', 'stkamerica', 'stk_america', 'stockbuenosaires', 'stock_ba', 'stk_am'],
    [...used(), mapping.stockLocalCol, mapping.stockSantaRosaCol],
    'stock'
  );

  // Stock General / Total
  mapping.stockCol = findHeader(
    ['stocktotal', 'stockgeneral', 'stock', 'cantidad', 'unidades', 'cant', 'disponible', 'saldo', 'inventario', 'existencia', 'disp', 'stk', 'totalstock'],
    [...used(), mapping.stockLocalCol, mapping.stockSantaRosaCol, mapping.stockAmericaCol, mapping.dimensionesCol, mapping.marcaCol],
    'stock'
  );

  // Codigo
  mapping.codigoCol = findHeader(
    ['codigo', 'código', 'sku', 'referencia', 'articulo', 'artículo', 'cod', 'ref', 'id'],
    [...used(), mapping.stockCol, mapping.stockLocalCol, mapping.stockSantaRosaCol, mapping.stockAmericaCol, mapping.dimensionesCol, mapping.marcaCol]
  );

  // Descripcion
  mapping.descripcionCol = findHeader(
    ['descripcion', 'descripción', 'detalle', 'observaciones', 'notas', 'producto', 'item'],
    [...used(), mapping.stockCol, mapping.stockLocalCol, mapping.stockSantaRosaCol, mapping.stockAmericaCol, mapping.marcaCol]
  );

  return mapping;
};

// ============================================================
// DEDICATED ARCHETYPE DETECTION & BRAND INFERENCE HELPERS
// ============================================================

export const deduceBrandFromGamaAndCai = (
  gamaRaw: any,
  caiRaw: any,
  explicitBrandRaw: any,
  fallbackBrand: string
): string => {
  const explicitStr = String(explicitBrandRaw || '').trim();
  if (explicitStr) {
    const m = detectBrandInText(explicitStr);
    if (m) return m.brand;
  }

  const gama = String(gamaRaw || '').toUpperCase().trim();
  const cai = String(caiRaw || '').toUpperCase().trim();
  const combined = `${gama} ${cai}`;

  // BFGoodrich Truck & Calle patterns (even when workbook banner states MICHELIN)
  if (
    /\b(?:ST\s*250|DR\s*550|DH\s*550|ALL[\s\-]*TERRAIN|MUD[\s\-]*TERRAIN|TRAIL[\s\-]*TERRAIN|KO2|KO3|KM3|ADVANTAGE|G[\s\-]*FORCE|RUGGED\s*TRAIL|ROUTE\s*CONTROL)\b/i.test(
      combined
    )
  ) {
    return 'BFGoodrich';
  }

  // Michelin Truck & Calle patterns
  if (
    /\b(?:X\s*MULTI|XZE|XDE|XDY|XZY|X\s*WORKS|AGILIS|PRIMACY|ENERGY\s*XM2|PILOT\s*SPORT|LTX\s*FORCE|LATITUDE|CROSSCLIMATE)\b/i.test(
      combined
    )
  ) {
    return 'Michelin';
  }

  const fallbackMatch = detectBrandInText(fallbackBrand);
  return fallbackMatch ? fallbackMatch.brand : fallbackBrand || '';
};

export const detectSheetArchetype = (
  headers: string[],
  rows: any[][],
  sheetName: string = ''
): SheetArchetype => {
  const norms = headers.map((h) => normalizeHeader(h));
  const joined = norms.join(' ');
  const rawJoined = headers.join(' ').toUpperCase();

  // Hoja 1: Camión list with 15/30, 0/60 ... 0/300 cheques + CAI + GAMA
  if (
    (joined.includes('1530') || rawJoined.includes('15/30') || rawJoined.includes('0/60') || rawJoined.includes('0/90')) &&
    (joined.includes('cai') || joined.includes('gama') || joined.includes('contado'))
  ) {
    return 'camion_pirelli_michelin_list';
  }

  // Hoja 2: Matriz Camión (CONTADO | 0/180 | 0/300 (10 PAGOS))
  if (
    rawJoined.includes('0/180') ||
    (rawJoined.includes('0/300') && (joined.includes('10pagos') || joined.includes('contado')))
  ) {
    return 'camion_matriz';
  }

  // Hoja 7: Camión alternativo (CONTADO | 10 PAGOS | 12 PAGOS, unheaded A..C or col 0 measure+model & col 2 brand)
  const has10And12Pagos =
    (rawJoined.includes('10 PAGOS') || joined.includes('10pagos')) &&
    (rawJoined.includes('12 PAGOS') || joined.includes('12pagos'));
  if (has10And12Pagos) {
    return 'camion_alt_mixto';
  }

  // Detect unheaded Hoja 7 via cell inspection if headers didn't preserve 10/12 PAGOS
  const firstFewRows = rows.slice(0, 10);
  const looksLikeAltMixtoRows = firstFewRows.some((r) =>
    Array.isArray(r) &&
    r.some((c) => /\b\d{1,2}\s*(?:PAGOS?|VALORES?\s+DE)\s*\$?\s*[\d.,]+/i.test(String(c || '')))
  );
  if (looksLikeAltMixtoRows) {
    return 'camion_alt_mixto';
  }

  // Hoja 5 & 6: Michelin + BFGoodrich Calle (CAI + Gama + Ind. Carga / Tecno / Ventas Mayorista)
  if (
    (joined.includes('cai') || joined.includes('llanta')) &&
    (joined.includes('gama') || joined.includes('tecno') || joined.includes('indcarga') || joined.includes('precioreferenciaconiva'))
  ) {
    const hasNacion = joined.includes('3cuotas') || joined.includes('nacion') || joined.includes('6cuotas') || joined.includes('9cuotas');
    return hasNacion ? 'calle_michelin_nacion' : 'calle_michelin_pampa';
  }

  // Hoja 3 & 4: Alternativo Calle (Marca | MEDIDA | DISEÑO | Desc | VENTA POR MAYOR | VENTA CONTADO | Pampa/Nacion)
  if (
    joined.includes('medida') &&
    (joined.includes('diseno') || joined.includes('desc') || joined.includes('ventapormayor') || joined.includes('ventacontado'))
  ) {
    const hasNacion = joined.includes('3cuotas') || joined.includes('nacion') || joined.includes('6cuotas') || joined.includes('9cuotas');
    if (hasNacion) return 'calle_alt_nacion';
    if (joined.includes('menonita') || joined.includes('pampa') || joined.includes('4cuotas') || joined.includes('20cuotas')) {
      return 'calle_alt_pampa';
    }
  }

  // Secondary check by sheet name
  const sn = normalizeHeader(sheetName);
  if (sn.includes('nacion') && joined.includes('3cuotas')) {
    return 'calle_alt_nacion';
  }

  return 'generic';
};

// Generate tires array using a specific mapping, archetype, and cuotas policy
export const parseTiresFromRows = (
  rows: any[][],
  rawHeaders: string[],
  mapping: ColumnMappingResult,
  cuotasPolicy: CuotasPolicy = 'use_detected',
  defaultSheetBrand: string = '',
  sheetName: string = '',
  targetBranch: 'all' | 'local' | 'santaRosa' | 'america' = 'all',
  archetype?: SheetArchetype
): Tire[] => {
  const detectedArchetype = archetype || detectSheetArchetype(rawHeaders, rows, sheetName);

  // =========================================================================
  // SPECIALIZED EXTRACTOR 1: HOJA 1 — Camión Lista Pirelli/Michelin+BFG (15/30 .. 0/300)
  // =========================================================================
  if (detectedArchetype === 'camion_pirelli_michelin_list') {
    const out: Tire[] = [];
    const findCol = (pred: (h: string, norm: string, idx: number) => boolean) => {
      for (let i = 0; i < rawHeaders.length; i++) {
        const h = rawHeaders[i] || '';
        if (pred(h, normalizeHeader(h), i)) return i;
      }
      return -1;
    };

    // In Hoja 1: Col A can be "CAI" (rim divider label), Col C is authoritative numeric "CAI". Pick last CAI col or one with 5-6 digit codes.
    let idxCai = -1;
    for (let i = rawHeaders.length - 1; i >= 0; i--) {
      if (normalizeHeader(rawHeaders[i]).startsWith('cai')) {
        idxCai = i;
        break;
      }
    }
    const idxLlanta = findCol((_, n) => n.startsWith('llanta'));
    const idxDim = findCol((_, n) => n.startsWith('dimension') || n.startsWith('medida'));
    const idxGama = findCol((_, n) => n.startsWith('gama') || n.startsWith('modelo'));
    const idxIndice = findCol((_, n) => n.includes('indice') || n.includes('carga') || n.includes('velocidad'));
    const idxRef = findCol((_, n) => n.includes('referencia') || n.includes('preciobase'));
    const idxContado = findCol((_, n) => n === 'contado' || n.includes('contado'));

    const chequeTermCols: { key: string; idx: number }[] = [];
    const chequeTerms = ['15/30', '0/60', '0/90', '0/120', '0/150', '0/180', '0/210', '0/240', '0/270', '0/300'];
    rawHeaders.forEach((h, i) => {
      const clean = String(h || '').replace(/\s+/g, '');
      const matchedTerm = chequeTerms.find((t) => clean.includes(t) || normalizeHeader(h) === normalizeHeader(t));
      if (matchedTerm) chequeTermCols.push({ key: matchedTerm, idx: i });
    });

    let currentRim = '';
    rows.forEach((row, rowIdx) => {
      if (!Array.isArray(row) || row.every((c) => !String(c || '').trim())) return;

      // Forward-fill rim labels in Col A (e.g. "16\"", "17.5\"", "22.5\"")
      const col0Str = String(row[0] || '').trim();
      const rimMatch = col0Str.match(/^(\d{2}(?:[.,]\d)?)\s*(?:\"|''|pulg)?$/i);
      if (rimMatch) {
        currentRim = rimMatch[1].replace(',', '.');
      }

      const rawGama = idxGama >= 0 ? String(row[idxGama] || '').trim() : '';
      const rawDim = idxDim >= 0 ? String(row[idxDim] || '').trim() : '';
      const rawLlanta = idxLlanta >= 0 ? String(row[idxLlanta] || '').trim() : '';
      const rawCai = idxCai >= 0 ? String(row[idxCai] || '').trim() : '';
      const rawIndice = idxIndice >= 0 ? String(row[idxIndice] || '').trim() : '';

      // Skip header/divider rows or rows with "$ -" everywhere
      if (/^(?:cai|llanta|dimension|gama|camion|referencia)$/i.test(rawGama) || /^(?:dimension|medida)$/i.test(rawDim)) {
        return;
      }

      const precioRef = idxRef >= 0 ? parseCleanNumber(row[idxRef]) : 0;
      const precioContado = idxContado >= 0 ? parseCleanNumber(row[idxContado]) : 0;

      const chequesMap: Record<string, number> = {};
      chequeTermCols.forEach(({ key, idx }) => {
        const val = parseCleanNumber(row[idx]);
        if (val > 0) chequesMap[key] = val;
      });
      const hasAnyCheque = Object.keys(chequesMap).length > 0;

      // User rule: skip rows that have "$ -" / zero prices in contado and cheques
      if (precioContado <= 0 && !hasAnyCheque) return;

      let dimension = '';
      if (rawDim) {
        dimension = extractTireDimensionFromText(rawDim)?.dimension || rawDim;
      } else if (rawLlanta && currentRim) {
        dimension = extractTireDimensionFromText(`${rawLlanta} R${currentRim}`)?.dimension || `${rawLlanta} R${currentRim}`;
      }
      if (!dimension && !rawGama) return;

      const rodado = extractRodadoFromDimensions(dimension) || (currentRim ? `R${currentRim}` : '');
      const marca = deduceBrandFromGamaAndCai(rawGama, rawCai, '', defaultSheetBrand || 'Michelin');
      const finalContado = precioContado > 0 ? precioContado : precioRef;

      const cheque30 = chequesMap['15/30'] || 0;
      const cheque60 = chequesMap['0/60'] || 0;
      const cheque90 = chequesMap['0/90'] || 0;
      const cheque120 = chequesMap['0/120'] || 0;
      const val300 = chequesMap['0/300'] || 0;

      const ext: ExtendedPaymentPrices = {
        ...(precioRef > 0 ? { referenciaIva: precioRef } : {}),
        ...(hasAnyCheque ? { cheques: chequesMap } : {}),
        ...(val300 > 0 ? { cheque10Total: val300, cheque10Cuota: Math.round(val300 / 10) } : {}),
        sourceSheets: sheetName ? [sheetName] : undefined,
      };

      const { precioCuota4, precioCuota20 } = cuotasPolicy === 'calculate'
        ? calculateInstallments(finalContado)
        : { precioCuota4: 0, precioCuota20: 0 };

      out.push({
        id: `import-${Date.now()}-${rowIdx}-${++importIdSeq}-${Math.random().toString(36).slice(2, 6)}`,
        marca,
        modelo: rawGama.toUpperCase(),
        dimensiones: dimension,
        rodado,
        categoria: 'Camión',
        segmento: 'camion',
        indice: rawIndice,
        precioContado: finalContado,
        precioReferenciaIva: precioRef > 0 ? precioRef : undefined,
        precioCuota4,
        precioCuota20,
        precioCheque30: cheque30 || undefined,
        precioCheque60: cheque60 || undefined,
        precioCheque90: cheque90 || undefined,
        precioCheque120: cheque120 || undefined,
        extendedPrices: ext,
        stock: 0,
        stockLocal: 0,
        stockSantaRosa: 0,
        stockAmerica: 0,
        codigo: rawCai,
        descripcion: [rawGama, rawIndice, currentRim ? `Llanta ${currentRim}"` : ''].filter(Boolean).join(' · '),
        origen: sheetName || undefined,
      });
    });

    return out;
  }

  // =========================================================================
  // SPECIALIZED EXTRACTOR 2: HOJA 2 — Matriz Camión (CONTADO | 0/180 | 0/300 10 PAGOS | Tracción)
  // =========================================================================
  if (detectedArchetype === 'camion_matriz') {
    const out: Tire[] = [];
    const idx180 = rawHeaders.findIndex((h) => String(h || '').includes('0/180') || normalizeHeader(h) === '0180');
    const idx300 = rawHeaders.findIndex((h) => String(h || '').includes('0/300') || normalizeHeader(h).includes('10pagos'));
    const idxContado = rawHeaders.findIndex((h) => normalizeHeader(h) === 'contado' || normalizeHeader(h).includes('contado'));

    const dIdx = idxDimFallback(idxContado);
    function idxDimFallback(cIdx: number) {
      return cIdx >= 3 ? 0 : 0;
    }
    void dIdx;

    rows.forEach((row, rowIdx) => {
      if (!Array.isArray(row) || row.every((c) => !String(c || '').trim())) return;

      const c0 = String(row[0] || '').trim();
      const c1 = String(row[1] || '').trim();
      const c2 = String(row[2] || '').trim();
      const c3Raw = idxContado >= 0 ? row[idxContado] : row[3];
      const c4Raw = idx180 >= 0 ? row[idx180] : row[4];
      const c5Raw = idx300 >= 0 ? row[idx300] : row[5];
      const c6 = String(row[6] || '').trim();

      // Skip repeated mid-sheet headers or banner rows
      const fullRowUpper = row.map((cell) => String(cell || '')).join(' ').toUpperCase();
      const normC0 = normalizeHeader(c0);
      if (
        (fullRowUpper.includes('CONTADO') &&
          (fullRowUpper.includes('0/180') ||
            fullRowUpper.includes('0/300') ||
            fullRowUpper.includes('10 PAGOS') ||
            fullRowUpper.includes('MARCA') ||
            fullRowUpper.includes('MEDIDA'))) ||
        normC0 === 'medida' ||
        normC0 === 'matrizcamion' ||
        (/^camion$/i.test(c0) && !parseCleanNumber(c3Raw))
      ) {
        return;
      }

      const precioContado = parseCleanNumber(c3Raw);
      const val180 = parseCleanNumber(c4Raw);
      const val300 = parseCleanNumber(c5Raw);
      if (precioContado <= 0 && val180 <= 0 && val300 <= 0) return;

      let dimension = '';
      const dimParsed = extractTireDimensionFromText(c0);
      if (dimParsed) {
        dimension = dimParsed.dimension;
      } else if (/^295$/i.test(c0)) {
        dimension = '295/80 R22.5';
      } else if (/^275$/i.test(c0)) {
        dimension = '275/80 R22.5';
      } else if (/^315$/i.test(c0)) {
        dimension = '315/80 R22.5';
      } else {
        dimension = c0;
      }

      const rodado = extractRodadoFromDimensions(dimension) || (/22\.5/.test(dimension) ? 'R22.5' : '');
      const brandMatch = detectBrandInText(c1);
      const marca = brandMatch ? brandMatch.brand : canonicalizeBrand(c1 || defaultSheetBrand || 'Michelin');
      const modelo = (c2 || c6 || '').toUpperCase().trim();
      const traccion = c6 ? c6.toUpperCase().trim() : '';

      const chequesMap: Record<string, number> = {};
      if (val180 > 0) chequesMap['0/180'] = val180;
      if (val300 > 0) chequesMap['0/300'] = val300;

      const ext: ExtendedPaymentPrices = {
        ...(Object.keys(chequesMap).length > 0 ? { cheques: chequesMap } : {}),
        ...(val300 > 0 ? { cheque10Total: val300, cheque10Cuota: Math.round(val300 / 10) } : {}),
        ...(traccion ? { traccion } : {}),
        sourceSheets: sheetName ? [sheetName] : undefined,
      };

      const { precioCuota4, precioCuota20 } = cuotasPolicy === 'calculate'
        ? calculateInstallments(precioContado)
        : { precioCuota4: 0, precioCuota20: 0 };

      out.push({
        id: `import-${Date.now()}-${rowIdx}-${++importIdSeq}-${Math.random().toString(36).slice(2, 6)}`,
        marca,
        modelo,
        dimensiones: dimension,
        rodado,
        categoria: 'Camión',
        segmento: 'camion',
        indice: '',
        precioContado,
        precioCuota4,
        precioCuota20,
        extendedPrices: ext,
        stock: 0,
        stockLocal: 0,
        stockSantaRosa: 0,
        stockAmerica: 0,
        codigo: '',
        descripcion: traccion ? `${modelo}${modelo ? ' · ' : ''}${traccion}` : undefined,
        origen: sheetName || undefined,
      });
    });

    return out;
  }

  // =========================================================================
  // SPECIALIZED EXTRACTOR 3: HOJA 7 — Camión Alternativo (Col A: Measure+Model, Col C: Brand, D: Contado, E: 10 Pagos, F: 12 Pagos/Valores)
  // Preserves repeating rows at different prices!
  // =========================================================================
  if (detectedArchetype === 'camion_alt_mixto') {
    const out: Tire[] = [];
    const idxContado = rawHeaders.findIndex((h) => normalizeHeader(h).includes('contado'));
    const idx10 = rawHeaders.findIndex((h) => normalizeHeader(h).includes('10pago'));
    const idx12 = rawHeaders.findIndex((h) => normalizeHeader(h).includes('12pago') || normalizeHeader(h).includes('12valor'));

    rows.forEach((row, rowIdx) => {
      if (!Array.isArray(row) || row.every((c) => !String(c || '').trim())) return;

      const contadoCol = idxContado >= 0 ? idxContado : 3;
      const p10Col = idx10 >= 0 ? idx10 : contadoCol + 1;
      const p12Col = idx12 >= 0 ? idx12 : contadoCol + 2;

      const rawFirst = String(row[0] || '').trim();
      let rawBrandCell = '';
      for (let cIdx = Math.min(contadoCol - 1, row.length - 1); cIdx >= 1; cIdx--) {
        const candidate = String(row[cIdx] || '').trim();
        if (candidate && /[a-zA-Z]/.test(candidate)) {
          rawBrandCell = candidate;
          break;
        }
      }

      // Skip repeating header rows
      if (/contado/i.test(String(row[contadoCol] || ''))) return;

      const precioContado = parseCleanNumber(row[contadoCol]);
      const cheque10Total = parseCleanNumber(row[p10Col]);
      const parsed12 = parseChequeInstallmentCell(row[p12Col], 12);

      if (precioContado <= 0 && cheque10Total <= 0 && parsed12.totalAmount <= 0) return;
      if (!rawFirst && !rawBrandCell) return;

      // Decompose Col A ("7,50 *16", "215/75/22,5", "295 lisa", "295 taco", "275 TACO", "275 lisa")
      let dimension = '';
      let modelo = '';
      const shortLisaTaco = rawFirst.match(/^(275|295|315)\s+(lisa|taco|traccion|mixta|direccion)\b(.*)$/i);
      if (shortLisaTaco) {
        dimension = `${shortLisaTaco[1]}/80 R22.5`;
        modelo = `${shortLisaTaco[2]} ${shortLisaTaco[3] || ''}`.trim().toUpperCase();
      } else {
        const extracted = extractTireDimensionFromText(rawFirst);
        if (extracted) {
          dimension = extracted.dimension;
          modelo = extracted.cleanText.trim().toUpperCase();
        } else {
          const fallbackCtx = extractContextualData(rawFirst);
          dimension = fallbackCtx.dimension || rawFirst;
          modelo = fallbackCtx.model || '';
        }
      }

      const brandFound = detectBrandInText(rawBrandCell);
      const marca = brandFound ? brandFound.brand : canonicalizeBrand(rawBrandCell || defaultSheetBrand || 'Genérica');
      const hasTbrTag = /\bTBR\b/i.test(rawBrandCell);
      if (hasTbrTag && !modelo.includes('TBR')) {
        modelo = modelo ? `${modelo} TBR` : 'TBR';
      }

      const rodado = extractRodadoFromDimensions(dimension) || (/22\.5/.test(dimension) ? 'R22.5' : /16/.test(dimension) ? 'R16' : '');
      const cheque10Cuota = cheque10Total > 0 ? Math.round(cheque10Total / 10) : 0;

      const ext: ExtendedPaymentPrices = {
        ...(cheque10Total > 0 ? { cheque10Total, cheque10Cuota } : {}),
        ...(parsed12.totalAmount > 0 ? {
          cheque12Total: parsed12.totalAmount,
          cheque12Cuota: parsed12.installmentAmount,
          chequeInstallmentInfo: parsed12.rawLabel,
        } : {}),
        sourceSheets: sheetName ? [sheetName] : undefined,
      };

      const { precioCuota4, precioCuota20 } = cuotasPolicy === 'calculate'
        ? calculateInstallments(precioContado)
        : { precioCuota4: 0, precioCuota20: 0 };

      out.push({
        id: `import-${Date.now()}-${rowIdx}-${++importIdSeq}-${Math.random().toString(36).slice(2, 6)}`,
        marca,
        modelo,
        dimensiones: dimension,
        rodado,
        categoria: 'Camión',
        segmento: 'camion',
        indice: '',
        precioContado,
        precioCuota4,
        precioCuota20,
        extendedPrices: ext,
        stock: 0,
        stockLocal: 0,
        stockSantaRosa: 0,
        stockAmerica: 0,
        codigo: '',
        descripcion: `${rawFirst} · ${rawBrandCell}`.trim(),
        origen: sheetName || undefined,
      });
    });

    return out;
  }

  // =========================================================================
  // SPECIALIZED EXTRACTOR 4: HOJAS 3, 4, 5, 6 — Calle Pampa & Nación
  // (Supports both Alternativo and Michelin+BFGoodrich Calle with BNA 3,6,9,12,15,18,20 & 2 Menonita cols)
  // =========================================================================
  if (
    detectedArchetype === 'calle_alt_pampa' ||
    detectedArchetype === 'calle_alt_nacion' ||
    detectedArchetype === 'calle_michelin_pampa' ||
    detectedArchetype === 'calle_michelin_nacion'
  ) {
    const out: Tire[] = [];
    const findCol = (pred: (h: string, norm: string, idx: number) => boolean) => {
      for (let i = 0; i < rawHeaders.length; i++) {
        const h = rawHeaders[i] || '';
        if (pred(h, normalizeHeader(h), i)) return i;
      }
      return -1;
    };

    const isMichelinCalle =
      detectedArchetype === 'calle_michelin_pampa' || detectedArchetype === 'calle_michelin_nacion';

    // Identify columns cleanly despite duplicate headers
    const idxMarca = isMichelinCalle ? -1 : findCol((_, n) => n === 'marca' || n === 'brand');
    const idxMedida = findCol((_, n) => n === 'medida' || n === 'dimension' || n === 'dimensiones');
    const idxDiseno = findCol((_, n) => n === 'diseno' || n === 'gama' || n === 'modelo');
    const idxDesc = findCol((_, n) => n === 'desc' || n.startsWith('descripcion'));
    const idxCai = findCol((_, n) => n.startsWith('cai'));
    const idxIndCarga = findCol((_, n) => n.includes('indcarga') || n === 'carga');
    const idxCodVel = findCol((_, n) => n.includes('codvel') || n.includes('vel'));
    const idxTecno = findCol((_, n) => n === 'tecno');
    const idxRefIva = findCol((_, n) => n.includes('referencia'));
    const idxMayorista = findCol((_, n) => n.includes('mayor') || n.includes('mayorista'));
    const idxContado = findCol((_, n) => n.includes('contado'));
    const isNacionSheet = detectedArchetype.endsWith('_nacion');
    const idxPampa4 = findCol((h, n) => {
      if (n.includes('nacion') || n.includes('bna')) return false;
      if (isNacionSheet && !n.includes('pampa')) return false;
      return isCuota4Header(h) || n.includes('pampa4');
    });
    const idxPampa20 = findCol((h, n) => {
      if (n.includes('nacion') || n.includes('bna')) return false;
      if (isNacionSheet && !n.includes('pampa')) return false;
      return isCuota20Header(h) || n.includes('pampa20');
    });

    // Find all BNA installments (3, 6, 9, 12, 15, 18, 20)
    const bnaTermIndices: Record<number, number> = {};
    [3, 6, 9, 12, 15, 18, 20].forEach((term) => {
      const idx = findCol((h, n, colIdx) => {
        const hasTerm = new RegExp(`(?:^|[^0-9])${term}(?:[^0-9]|$)`).test(h) || n.includes(`${term}cuota`);
        const isNacion = n.includes('nacion') || n.includes('bna') || isNacionSheet;
        const isNotPampa = !n.includes('pampa');
        return hasTerm && isNacion && isNotPampa && colIdx !== idxPampa4 && colIdx !== idxPampa20;
      });
      if (idx >= 0) bnaTermIndices[term] = idx;
    });

    // Find BOTH menonita columns ("lista menonita" #1 and #2)
    const menonitaIndices: number[] = [];
    rawHeaders.forEach((h, i) => {
      if (isMenonitaHeader(h)) menonitaIndices.push(i);
    });

    rows.forEach((row, rowIdx) => {
      if (!Array.isArray(row) || row.every((c) => !String(c || '').trim())) return;

      const rawMedida = idxMedida >= 0 ? String(row[idxMedida] || '').trim() : '';
      const rawDiseno = idxDiseno >= 0 ? String(row[idxDiseno] || '').trim() : '';
      const rawDesc = idxDesc >= 0 ? String(row[idxDesc] || '').trim() : '';
      const rawCai = idxCai >= 0 ? String(row[idxCai] || '').trim() : '';
      const rawMarca = idxMarca >= 0 ? String(row[idxMarca] || '').trim() : '';
      const rawTecno = idxTecno >= 0 ? String(row[idxTecno] || '').trim() : '';
      const rawIndCarga = idxIndCarga >= 0 ? String(row[idxIndCarga] || '').trim() : '';
      const rawCodVel = idxCodVel >= 0 ? String(row[idxCodVel] || '').trim() : '';

      // Skip repeated header lines
      if (/^(?:marca|medida|dimension|seccion)$/i.test(rawMedida) || /^(?:ventacontado|contado)$/i.test(normalizeHeader(row[idxContado]))) {
        return;
      }

      const precioContado = idxContado >= 0 ? parseCleanNumber(row[idxContado]) : 0;
      const precioMayorista = idxMayorista >= 0 ? parseCleanNumber(row[idxMayorista]) : 0;
      const precioRefIva = idxRefIva >= 0 ? parseCleanNumber(row[idxRefIva]) : 0;

      if (precioContado <= 0 && precioMayorista <= 0 && precioRefIva <= 0) return;

      const dimParsed = extractTireDimensionFromText(rawMedida || rawDesc);
      const dimensiones = dimParsed ? dimParsed.dimension : rawMedida;
      const rodado = extractRodadoFromDimensions(dimensiones);

      // Brand deduction (Hoja 5/6 ignores blindly A1="MICHELIN" when Gama belongs to BFGoodrich)
      const marca = isMichelinCalle
        ? deduceBrandFromGamaAndCai(rawDiseno, rawCai, rawMarca, 'Michelin')
        : (detectBrandInText(rawMarca)?.brand || canonicalizeBrand(rawMarca || defaultSheetBrand || 'Genérica'));

      const modelo = rawDiseno.trim();
      let indice = '';
      if (rawIndCarga || rawCodVel) {
        indice = `${rawIndCarga}${rawCodVel}`.trim().toUpperCase();
      } else if (rawDesc) {
        const idxM = rawDesc.match(/\b(\d{2,3}(?:\/\d{2,3})?[A-Z]{1,2})\b/i);
        if (idxM) indice = idxM[1].toUpperCase();
      }

      // Pampa 4 & 20 cuotas (totals in Hoja 3 & Hoja 5 -> divide by 4 and 20 cleanly)
      let pampa4Total = 0;
      let pampa20Total = 0;
      let precioCuota4 = 0;
      let precioCuota20 = 0;

      if (cuotasPolicy === 'calculate') {
        const inst = calculateInstallments(precioContado);
        precioCuota4 = inst.precioCuota4;
        precioCuota20 = inst.precioCuota20;
      } else {
        if (idxPampa4 >= 0) {
          const val4 = parseCleanNumber(row[idxPampa4]);
          if (val4 > 0) {
            if (precioContado > 0 && val4 > precioContado * 0.75) {
              pampa4Total = val4;
              precioCuota4 = Math.round(val4 / 4);
            } else {
              precioCuota4 = val4;
              pampa4Total = val4 * 4;
            }
          }
        }
        if (idxPampa20 >= 0) {
          const val20 = parseCleanNumber(row[idxPampa20]);
          if (val20 > 0) {
            if (precioContado > 0 && val20 > precioContado * 0.5) {
              pampa20Total = val20;
              precioCuota20 = Math.round(val20 / 20);
            } else {
              precioCuota20 = val20;
              pampa20Total = val20 * 20;
            }
          }
        }
      }

      // Nación BNA 3..20 cuotas (totals in Hoja 4 & Hoja 6)
      const bnaTotals: Record<number, number> = {};
      const bnaCuotas: Record<number, number> = {};
      Object.entries(bnaTermIndices).forEach(([termStr, cIdx]) => {
        const term = Number(termStr);
        const rawVal = parseCleanNumber(row[cIdx]);
        if (rawVal > 0) {
          // If value > contado / (term * 0.45), Excel holds financed total
          if (precioContado > 0 && rawVal > precioContado * (1 / Math.max(2, term * 0.45))) {
            bnaTotals[term] = rawVal;
            bnaCuotas[term] = Math.round(rawVal / term);
          } else {
            bnaCuotas[term] = rawVal;
            bnaTotals[term] = rawVal * term;
          }
        }
      });

      const menonita1 = menonitaIndices[0] !== undefined ? parseCleanNumber(row[menonitaIndices[0]]) : 0;
      const menonita2 = menonitaIndices[1] !== undefined ? parseCleanNumber(row[menonitaIndices[1]]) : 0;

      // Save Tecno into Desc when Michelin Calle ("me gusta la idea de guardarlo en desc")
      const descripcion = isMichelinCalle
        ? [dimensiones, indice, modelo, rawTecno ? `Tecno: ${rawTecno}` : ''].filter(Boolean).join(' ')
        : rawDesc || undefined;

      const ext: ExtendedPaymentPrices = {
        ...(precioRefIva > 0 ? { referenciaIva: precioRefIva } : {}),
        ...(menonita1 > 0 ? { menonita1 } : {}),
        ...(menonita2 > 0 ? { menonita2 } : {}),
        ...(pampa4Total > 0 || pampa20Total > 0
          ? { pampaTotals: { ...(pampa4Total > 0 ? { c4: pampa4Total } : {}), ...(pampa20Total > 0 ? { c20: pampa20Total } : {}) } }
          : {}),
        ...(Object.keys(bnaTotals).length > 0 ? { bnaTotals, bnaCuotas } : {}),
        ...(rawTecno ? { tecno: rawTecno } : {}),
        sourceSheets: sheetName ? [sheetName] : undefined,
      };

      const prelimSegment = inferTireSegment({
        dimensiones,
        rodado,
        modelo,
        descripcion,
        origen: sheetName,
        marca,
        extendedPrices: ext,
      });

      out.push({
        id: `import-${Date.now()}-${rowIdx}-${++importIdSeq}-${Math.random().toString(36).slice(2, 6)}`,
        marca,
        modelo,
        dimensiones,
        rodado,
        categoria: prelimSegment === 'camion' ? 'Camión' : deduceCategory(modelo, dimensiones, rodado),
        segmento: prelimSegment,
        indice,
        precioContado,
        precioMayorista: precioMayorista > 0 ? precioMayorista : undefined,
        precioReferenciaIva: precioRefIva > 0 ? precioRefIva : undefined,
        precioMenonita: menonita1 > 0 ? menonita1 : undefined,
        precioMenonita2: menonita2 > 0 ? menonita2 : undefined,
        precioCuota4,
        precioCuota20,
        precioCuotaBNA3: bnaCuotas[3] || undefined,
        precioCuotaBNA6: bnaCuotas[6] || undefined,
        precioCuotaBNA12: bnaCuotas[12] || undefined,
        extendedPrices: ext,
        stock: 0,
        stockLocal: 0,
        stockSantaRosa: 0,
        stockAmerica: 0,
        codigo: rawCai,
        descripcion,
        origen: sheetName || undefined,
      });
    });

    return out;
  }

  const allParsedTires: Tire[] = [];

  const getColIndex = (headerName?: string) => {
    if (!headerName || headerName === '__NONE__' || headerName === '__BLANK__' || headerName === '__AUTO__') {
      return -1;
    }
    return rawHeaders.indexOf(headerName);
  };

  const isExplicitBlank = (headerName?: string) => headerName === '__BLANK__';

  const idxMarca = getColIndex(mapping.marcaCol);
  const idxModelo = getColIndex(mapping.modeloCol);
  const idxDim = getColIndex(mapping.dimensionesCol);
  const idxRodado = getColIndex(mapping.rodadoCol);
  const idxCat = getColIndex(mapping.categoriaCol);
  const idxIndice = getColIndex(mapping.indiceCol);
  const idxPrecioContado = getColIndex(mapping.precioContadoCol);
  const idxPrecioMayorista = getColIndex(mapping.precioMayoristaCol);
  const idxCuota4 = getColIndex(mapping.precioCuota4Col);
  const idxCuota20 = getColIndex(mapping.precioCuota20Col);
  const idxMenonita = getColIndex(mapping.precioMenonitaCol);
  const idxBNA3 = getColIndex(mapping.precioCuotaBNA3Col);
  const idxBNA6 = getColIndex(mapping.precioCuotaBNA6Col);
  const idxBNA12 = getColIndex(mapping.precioCuotaBNA12Col);
  const idxCh30 = getColIndex(mapping.precioCheque30Col);
  const idxCh60 = getColIndex(mapping.precioCheque60Col);
  const idxCh90 = getColIndex(mapping.precioCheque90Col);
  const idxCh120 = getColIndex(mapping.precioCheque120Col);
  const idxStock = getColIndex(mapping.stockCol);
  const idxStockLocal = getColIndex(mapping.stockLocalCol);
  const idxStockSantaRosa = getColIndex(mapping.stockSantaRosaCol);
  const idxStockAmerica = getColIndex(mapping.stockAmericaCol);
  const idxCodigo = getColIndex(mapping.codigoCol);
  const idxDesc = getColIndex(mapping.descripcionCol);

  // Tracks section header brand (e.g. rows like ["MICHELIN", "", ...])
  let currentSectionBrand = '';

  rows.forEach((row, rowIdx) => {
    if (!Array.isArray(row) || row.length === 0) return;

    // Check if row is completely empty
    const nonBlankValues = row.filter((c) => String(c || '').trim().length > 0);
    if (nonBlankValues.length === 0) return;

    // 1. Detect if this is a Section Header row (e.g. single cell stating "MICHELIN" or "MARCA: PIRELLI")
    if (nonBlankValues.length <= 2) {
      const firstText = String(nonBlankValues[0] || '').trim();
      const brandMatch = detectBrandInText(firstText);
      const isPriceRow = nonBlankValues.some((v) => parseCleanNumber(v) > 5000);
      if (brandMatch && !isPriceRow) {
        currentSectionBrand = brandMatch.brand;
        return; // Skip section header row
      }
    }

    // Extract raw text from mapped columns
    const rawMarca = idxMarca >= 0 ? String(row[idxMarca] || '').trim() : '';
    let rawModelo = idxModelo >= 0 ? String(row[idxModelo] || '').trim() : '';
    let rawDim = idxDim >= 0 ? String(row[idxDim] || '').trim() : '';
    const rawDesc = idxDesc >= 0 ? String(row[idxDesc] || '').trim() : '';
    const rawCodigo = idxCodigo >= 0 ? String(row[idxCodigo] || '').trim() : '';
    const rawIndice = idxIndice >= 0 ? String(row[idxIndice] || '').trim() : '';

    // Cash Price & Wholesale Price
    const precioContado = idxPrecioContado >= 0 ? parseCleanNumber(row[idxPrecioContado]) : 0;
    const precioMayorista = idxPrecioMayorista >= 0 ? parseCleanNumber(row[idxPrecioMayorista]) : 0;

    // ==========================================
    // BRAND (MARCA) & MODELO DETECTION & ANALYSIS (Contextual + Strict Anti-Misclassification)
    // ==========================================
    let detectedMarca = '';
    let extractedModelo = '';
    let extractedDimension = '';
    let extractedIndice = '';

    if (!isExplicitBlank(mapping.marcaCol) && rawMarca) {
      const directBrand = detectBrandInText(rawMarca);
      if (directBrand && !isTireDimensionString(rawMarca)) {
        detectedMarca = directBrand.brand;
      } else if (directBrand && isTireDimensionString(rawMarca)) {
        // Compound string mistakenly in marcaCol: extract brand AND rescue dimension
        detectedMarca = directBrand.brand;
        const rescuedDim = extractTireDimensionFromText(rawMarca);
        if (rescuedDim && !extractedDimension) {
          extractedDimension = rescuedDim.dimension;
        }
      } else if (isTireDimensionString(rawMarca)) {
        // NEVER accept a tire dimension (e.g. "215/55r16xl") as Marca! Rescue it as dimension instead.
        const rescuedDim = extractTireDimensionFromText(rawMarca);
        if (rescuedDim && !extractedDimension) {
          extractedDimension = rescuedDim.dimension;
        }
      } else if (!isInvalidBrandCandidate(rawMarca) && /^[a-zA-ZÀ-ÿ][a-zA-ZÀ-ÿ\s.\-&]{1,28}$/.test(rawMarca)) {
        // Only allow custom unknown brand name if it is clean alphabetic brand text (not numbers/codes/dimensions/indices)
        detectedMarca = rawMarca.charAt(0).toUpperCase() + rawMarca.slice(1);
      }
    }

    if (!detectedMarca || !extractedModelo || !extractedDimension) {
      // Single consolidated scan across row cells for brand and contextual tire model/dimension
      for (let col = 0; col < row.length; col++) {
        const cellStr = String(row[col] || '').trim();
        if (!cellStr || cellStr.length < 2) continue;

        if (!detectedMarca && !isExplicitBlank(mapping.marcaCol)) {
          const found = detectBrandInText(cellStr);
          if (found) detectedMarca = found.brand;
        }

        if (isTireDimensionString(cellStr)) {
          const ctx = extractContextualData(cellStr);
          if (!detectedMarca && !isExplicitBlank(mapping.marcaCol) && ctx.brand && !isInvalidBrandCandidate(ctx.brand)) {
            detectedMarca = ctx.brand;
          }
          if (!extractedModelo && ctx.model && !isInvalidBrandCandidate(ctx.model)) {
            extractedModelo = ctx.model;
          }
          if (!extractedDimension && ctx.dimension) {
            extractedDimension = ctx.dimension;
          }
          if (!extractedIndice && ctx.indice) {
            extractedIndice = ctx.indice;
          }
        }

        if (detectedMarca && extractedModelo && extractedDimension) break;
      }

      if (!detectedMarca && !isExplicitBlank(mapping.marcaCol) && rawDesc) {
        const ctx = extractContextualData(rawDesc);
        if (ctx.brand && !isInvalidBrandCandidate(ctx.brand)) {
          detectedMarca = ctx.brand;
          if (!extractedModelo && ctx.model) extractedModelo = ctx.model;
        }
      }
    }

    if (!detectedMarca && !isExplicitBlank(mapping.marcaCol) && currentSectionBrand && !isInvalidBrandCandidate(currentSectionBrand)) {
      detectedMarca = currentSectionBrand;
    }
    if (!detectedMarca && !isExplicitBlank(mapping.marcaCol) && defaultSheetBrand && !isInvalidBrandCandidate(defaultSheetBrand)) {
      detectedMarca = defaultSheetBrand;
    }

    // Final hard invariant: NEVER allow a dimension, price, rodado or load index into Marca
    let marca = detectedMarca ? detectedMarca.charAt(0).toUpperCase() + detectedMarca.slice(1) : '';
    if (marca && isInvalidBrandCandidate(marca)) {
      const known = detectBrandInText(marca);
      marca = known ? known.brand : '';
    }

    // ==========================================
    // DIMENSIONS (MEDIDA) DETECTION
    // ==========================================
    let dimensiones = '';
    if (!isExplicitBlank(mapping.dimensionesCol)) {
      if (rawDim) {
        const parsedDim = extractTireDimensionFromText(rawDim);
        dimensiones = parsedDim ? parsedDim.dimension : (isTireDimensionString(rawDim) ? rawDim : '');
      }
      if (!dimensiones && extractedDimension) {
        dimensiones = extractedDimension;
      }
    }

    // If dimensions empty, search across other row cells for tire dimension format
    if (!dimensiones && !isExplicitBlank(mapping.dimensionesCol)) {
      const fromDesc = extractTireDimensionFromText(rawDesc);
      if (fromDesc) {
        dimensiones = fromDesc.dimension;
      } else {
        const fromModel = extractTireDimensionFromText(rawModelo);
        if (fromModel) {
          dimensiones = fromModel.dimension;
        } else {
          for (let col = 0; col < row.length; col++) {
            const cellStr = String(row[col] || '').trim();
            const foundDim = extractTireDimensionFromText(cellStr);
            if (foundDim) {
              dimensiones = foundDim.dimension;
              break;
            }
          }
        }
      }
    }

    // Row validity check: Must have at least a brand, dimensions, model, or price to be a valid tire row
    if (!marca && !dimensiones && !rawModelo && precioContado <= 0) {
      return;
    }

    // ==========================================
    // MODELO: Extracted contextually or explicit
    // ==========================================
    let modelo = isExplicitBlank(mapping.modeloCol) ? '' : rawModelo;
    if (modelo && isTireDimensionString(modelo)) {
      // Clean dimension out of modelo if a compound cell was mapped to modeloCol
      const cleaned = extractTireDimensionFromText(modelo);
      if (cleaned) {
        modelo = cleaned.cleanText;
      }
    }
    if (!modelo && extractedModelo) {
      modelo = extractedModelo;
    }

    // ==========================================
    // RODADO
    // ==========================================
    let rodado = '';
    if (!isExplicitBlank(mapping.rodadoCol)) {
      if (idxRodado >= 0 && row[idxRodado]) {
        const rStr = String(row[idxRodado]).trim().toUpperCase();
        rodado = rStr.startsWith('R') ? rStr : `R${rStr}`;
      } else if (dimensiones) {
        rodado = extractRodadoFromDimensions(dimensiones);
      }
    }

    // ==========================================
    // CATEGORIA
    // ==========================================
    let categoria: VehicleCategory = 'Auto';
    if (idxCat >= 0 && row[idxCat]) {
      const catStr = String(row[idxCat]).toLowerCase();
      if (catStr.includes('suv') || catStr.includes('4x4') || catStr.includes('camioneta')) {
        categoria = 'SUV / 4x4';
      } else if (catStr.includes('util') || catStr.includes('carga') || catStr.includes('van')) {
        categoria = 'Utilitario';
      } else {
        categoria = 'Auto';
      }
    } else {
      categoria = deduceCategory(modelo, dimensiones, rodado);
    }

    // ==========================================
    // INDICE: Leave blank if unused
    // ==========================================
    let indice = '';
    if (!isExplicitBlank(mapping.indiceCol)) {
      if (rawIndice) {
        indice = rawIndice;
      } else if (dimensiones) {
        const matchIdx = dimensiones.match(/\s+([0-9]{2,3}[A-Z])(?:\s|$)/i);
        if (matchIdx && matchIdx[1]) {
          indice = matchIdx[1].toUpperCase();
        }
      }
    }

    // ==========================================
    // CUOTAS (4 Y 20, BNA), CHEQUES Y PRECIO MENONITA
    // Sin cálculo automático: solo guardar lo que figure realmente en el Excel (0 si no existe)
    // ==========================================
    const { precioCuota4: defaultCuota4, precioCuota20: defaultCuota20 } =
      calculateInstallments(precioContado);

    let precioCuota4 = 0;
    if (isExplicitBlank(mapping.precioCuota4Col)) {
      precioCuota4 = 0;
    } else if (cuotasPolicy === 'calculate') {
      precioCuota4 = defaultCuota4;
    } else if (idxCuota4 >= 0) {
      const cellVal4 = parseCleanNumber(row[idxCuota4]);
      if (cellVal4 > 0) {
        if (precioContado > 0 && cellVal4 > precioContado * 0.75) {
          precioCuota4 = Math.round(cellVal4 / 4);
        } else {
          precioCuota4 = cellVal4;
        }
      }
    }

    let precioCuota20 = 0;
    if (isExplicitBlank(mapping.precioCuota20Col)) {
      precioCuota20 = 0;
    } else if (cuotasPolicy === 'calculate') {
      precioCuota20 = defaultCuota20;
    } else if (idxCuota20 >= 0) {
      const cellVal20 = parseCleanNumber(row[idxCuota20]);
      if (cellVal20 > 0) {
        if (precioContado > 0 && cellVal20 > precioContado * 0.50) {
          precioCuota20 = Math.round(cellVal20 / 20);
        } else {
          precioCuota20 = cellVal20;
        }
      }
    }

    // Precio Menonita (solo si viene en columna)
    let precioMenonita = 0;
    if (idxMenonita >= 0 && !isExplicitBlank(mapping.precioMenonitaCol)) {
      precioMenonita = Math.max(0, parseCleanNumber(row[idxMenonita]));
    }

    // Cuotas Banco Nación (BNA - solo si vienen en columna)
    let precioCuotaBNA3 = 0;
    if (idxBNA3 >= 0 && !isExplicitBlank(mapping.precioCuotaBNA3Col)) {
      const val = parseCleanNumber(row[idxBNA3]);
      precioCuotaBNA3 = val > 0 ? (precioContado > 0 && val > precioContado / 2 ? Math.round(val / 3) : val) : 0;
    }

    let precioCuotaBNA6 = 0;
    if (idxBNA6 >= 0 && !isExplicitBlank(mapping.precioCuotaBNA6Col)) {
      const val = parseCleanNumber(row[idxBNA6]);
      precioCuotaBNA6 = val > 0 ? (precioContado > 0 && val > precioContado / 3 ? Math.round(val / 6) : val) : 0;
    }

    let precioCuotaBNA12 = 0;
    if (idxBNA12 >= 0 && !isExplicitBlank(mapping.precioCuotaBNA12Col)) {
      const val = parseCleanNumber(row[idxBNA12]);
      precioCuotaBNA12 = val > 0 ? (precioContado > 0 && val > precioContado / 6 ? Math.round(val / 12) : val) : 0;
    }

    // Cheques (solo si vienen en columna)
    let precioCheque30 = 0;
    if (idxCh30 >= 0 && !isExplicitBlank(mapping.precioCheque30Col)) {
      precioCheque30 = Math.max(0, parseCleanNumber(row[idxCh30]));
    }

    let precioCheque60 = 0;
    if (idxCh60 >= 0 && !isExplicitBlank(mapping.precioCheque60Col)) {
      precioCheque60 = Math.max(0, parseCleanNumber(row[idxCh60]));
    }

    let precioCheque90 = 0;
    if (idxCh90 >= 0 && !isExplicitBlank(mapping.precioCheque90Col)) {
      precioCheque90 = Math.max(0, parseCleanNumber(row[idxCh90]));
    }

    let precioCheque120 = 0;
    if (idxCh120 >= 0 && !isExplicitBlank(mapping.precioCheque120Col)) {
      precioCheque120 = Math.max(0, parseCleanNumber(row[idxCh120]));
    }

    // ==========================================
    // STOCK (Local, Santa Rosa, América & Total)
    // ==========================================
    let stockLocal = 0;
    let stockSantaRosa = 0;
    let stockAmerica = 0;

    let hasSpecificBranchCols =
      (idxStockLocal >= 0 && !isExplicitBlank(mapping.stockLocalCol)) ||
      (idxStockSantaRosa >= 0 && !isExplicitBlank(mapping.stockSantaRosaCol)) ||
      (idxStockAmerica >= 0 && !isExplicitBlank(mapping.stockAmericaCol));

    // If the user explicitly forces a target branch, ignore specific branch columns
    if (targetBranch !== 'all') {
      hasSpecificBranchCols = false;
    }

    if (hasSpecificBranchCols) {
      if (idxStockLocal >= 0 && !isExplicitBlank(mapping.stockLocalCol)) {
        stockLocal = Math.max(0, parseCleanNumber(row[idxStockLocal]));
      }
      if (idxStockSantaRosa >= 0 && !isExplicitBlank(mapping.stockSantaRosaCol)) {
        stockSantaRosa = Math.max(0, parseCleanNumber(row[idxStockSantaRosa]));
      }
      if (idxStockAmerica >= 0 && !isExplicitBlank(mapping.stockAmericaCol)) {
        stockAmerica = Math.max(0, parseCleanNumber(row[idxStockAmerica]));
      }
    } else if (idxStock >= 0 && !isExplicitBlank(mapping.stockCol)) {
      const generalStock = Math.max(0, parseCleanNumber(row[idxStock]));
      if (targetBranch === 'local') {
        stockLocal = generalStock;
        stockSantaRosa = 0;
        stockAmerica = 0;
      } else if (targetBranch === 'santaRosa') {
        stockLocal = 0;
        stockSantaRosa = generalStock;
        stockAmerica = 0;
      } else if (targetBranch === 'america') {
        stockLocal = 0;
        stockSantaRosa = 0;
        stockAmerica = generalStock;
      } else {
        // Distribute proportionally across the 3 locations
        stockLocal = Math.ceil(generalStock * 0.5);
        stockSantaRosa = Math.floor(generalStock * 0.3);
        stockAmerica = Math.max(0, generalStock - stockLocal - stockSantaRosa);
      }
    } else {
      stockLocal = 0;
      stockSantaRosa = 0;
      stockAmerica = 0;
    }

    const totalStock = stockLocal + stockSantaRosa + stockAmerica;

    // ==========================================
    // CODIGO & DESCRIPCION: Leave blank if unused
    // ==========================================
    const codigo = isExplicitBlank(mapping.codigoCol) ? '' : rawCodigo;
    const descripcion = isExplicitBlank(mapping.descripcionCol) ? '' : (rawDesc || undefined);

    const tireSegment = inferTireSegment({
      categoria,
      dimensiones,
      rodado,
      modelo,
      descripcion,
      origen: sheetName,
      marca,
    });

    const tire: Tire = {
      id: `import-${Date.now()}-${rowIdx}-${++importIdSeq}-${Math.random().toString(36).slice(2, 6)}`,
      marca,
      modelo,
      dimensiones,
      rodado,
      categoria: tireSegment === 'camion' ? 'Camión' : categoria,
      segmento: tireSegment,
      indice,
      precioContado,
      precioMayorista: precioMayorista > 0 ? precioMayorista : undefined,
      precioCuota4,
      precioCuota20,
      precioMenonita,
      precioCuotaBNA3,
      precioCuotaBNA6,
      precioCuotaBNA12,
      precioCheque30,
      precioCheque60,
      precioCheque90,
      precioCheque120,
      stock: totalStock,
      stockLocal,
      stockSantaRosa,
      stockAmerica,
      codigo,
      descripcion,
      origen: sheetName || undefined,
    };

    allParsedTires.push(tire);
  });

  const bnaRates = getCommercialConfig().rates.bnaRates;
  return allParsedTires.map((t) => applyBNACuotasToTire(t, bnaRates).tire);
};

// Build column detected report badges
export const buildColumnsDetectedList = (
  mapping: ColumnMappingResult,
  cuotasPolicy: CuotasPolicy = 'use_detected'
) => {
  const columnsDetected: VerificationReport['columnsDetected'] = [];
  const missingEssentialFields: string[] = [];

  // Marca
  if (mapping.marcaCol && mapping.marcaCol !== '__NONE__' && mapping.marcaCol !== '__AUTO__' && mapping.marcaCol !== '__BLANK__') {
    columnsDetected.push({
      field: 'marca',
      label: 'Marca',
      excelHeader: mapping.marcaCol,
      isAutoDerived: false,
    });
  } else if (mapping.marcaCol === '__BLANK__') {
    columnsDetected.push({
      field: 'marca',
      label: 'Marca',
      excelHeader: '(En blanco / No utilizada)',
      isAutoDerived: true,
    });
  } else {
    columnsDetected.push({
      field: 'marca',
      label: 'Marca',
      excelHeader: 'Auto (Analizar celdas del Excel con IA)',
      isAutoDerived: true,
    });
  }

  // Modelo
  if (mapping.modeloCol && mapping.modeloCol !== '__NONE__' && mapping.modeloCol !== '__BLANK__') {
    columnsDetected.push({
      field: 'modelo',
      label: 'Modelo',
      excelHeader: mapping.modeloCol,
      isAutoDerived: false,
    });
  } else {
    columnsDetected.push({
      field: 'modelo',
      label: 'Modelo',
      excelHeader: '(En blanco si no existe)',
      isAutoDerived: true,
    });
  }

  // Dimensiones
  if (mapping.dimensionesCol && mapping.dimensionesCol !== '__NONE__' && mapping.dimensionesCol !== '__BLANK__') {
    columnsDetected.push({
      field: 'dimensiones',
      label: 'Medida / Dimensiones',
      excelHeader: mapping.dimensionesCol,
      isAutoDerived: false,
    });
  } else if (mapping.dimensionesCol === '__BLANK__') {
    columnsDetected.push({
      field: 'dimensiones',
      label: 'Medida / Dimensiones',
      excelHeader: '(En blanco / No utilizada)',
      isAutoDerived: true,
    });
  } else {
    columnsDetected.push({
      field: 'dimensiones',
      label: 'Medida / Dimensiones',
      excelHeader: 'Auto (Extraer de celdas)',
      isAutoDerived: true,
    });
  }

  // Rodado
  if (mapping.rodadoCol && mapping.rodadoCol !== '__NONE__' && mapping.rodadoCol !== '__BLANK__') {
    columnsDetected.push({
      field: 'rodado',
      label: 'Rodado',
      excelHeader: mapping.rodadoCol,
      isAutoDerived: false,
    });
  } else {
    columnsDetected.push({
      field: 'rodado',
      label: 'Rodado',
      excelHeader: 'Auto (extraído de Medida)',
      isAutoDerived: true,
    });
  }

  // Precio Contado
  if (mapping.precioContadoCol && mapping.precioContadoCol !== '__NONE__' && mapping.precioContadoCol !== '__BLANK__') {
    columnsDetected.push({
      field: 'precioContado',
      label: 'Precio Contado',
      excelHeader: mapping.precioContadoCol,
      isAutoDerived: false,
    });
  } else {
    missingEssentialFields.push('Precio Contado');
  }

  // Precio Mayorista
  if (mapping.precioMayoristaCol && mapping.precioMayoristaCol !== '__NONE__' && mapping.precioMayoristaCol !== '__BLANK__') {
    columnsDetected.push({
      field: 'precioMayorista',
      label: 'Precio Mayorista',
      excelHeader: mapping.precioMayoristaCol,
      isAutoDerived: false,
    });
  }

  // 4 Cuotas
  if (mapping.precioCuota4Col && mapping.precioCuota4Col !== '__NONE__' && mapping.precioCuota4Col !== '__BLANK__') {
    columnsDetected.push({
      field: 'precioCuota4',
      label: '4 Cuotas',
      excelHeader:
        cuotasPolicy === 'calculate'
          ? `${mapping.precioCuota4Col} (Calculando: +10% / 4)`
          : `${mapping.precioCuota4Col} (Precio del Excel)`,
      isAutoDerived: cuotasPolicy === 'calculate',
    });
  } else if (mapping.precioCuota4Col === '__BLANK__') {
    columnsDetected.push({
      field: 'precioCuota4',
      label: '4 Cuotas',
      excelHeader: '(En blanco / 0)',
      isAutoDerived: true,
    });
  } else {
    columnsDetected.push({
      field: 'precioCuota4',
      label: '4 Cuotas',
      excelHeader: cuotasPolicy === 'calculate' ? 'Auto (Calculado: +10% / 4)' : '(No incluido en Excel)',
      isAutoDerived: true,
    });
  }

  // 20 Cuotas
  if (mapping.precioCuota20Col && mapping.precioCuota20Col !== '__NONE__' && mapping.precioCuota20Col !== '__BLANK__') {
    columnsDetected.push({
      field: 'precioCuota20',
      label: '20 Cuotas',
      excelHeader:
        cuotasPolicy === 'calculate'
          ? `${mapping.precioCuota20Col} (Calculando: +20% s/4 cuotas / 20)`
          : `${mapping.precioCuota20Col} (Precio del Excel)`,
      isAutoDerived: cuotasPolicy === 'calculate',
    });
  } else if (mapping.precioCuota20Col === '__BLANK__') {
    columnsDetected.push({
      field: 'precioCuota20',
      label: '20 Cuotas',
      excelHeader: '(En blanco / 0)',
      isAutoDerived: true,
    });
  } else {
    columnsDetected.push({
      field: 'precioCuota20',
      label: '20 Cuotas',
      excelHeader: cuotasPolicy === 'calculate' ? 'Auto (Calculado: +20% s/4 / 20)' : '(No incluido en Excel)',
      isAutoDerived: true,
    });
  }

  // Stock Local
  if (mapping.stockLocalCol && mapping.stockLocalCol !== '__NONE__' && mapping.stockLocalCol !== '__BLANK__') {
    columnsDetected.push({
      field: 'stockLocal',
      label: 'Stock Local',
      excelHeader: mapping.stockLocalCol,
      isAutoDerived: false,
    });
  }

  // Stock Santa Rosa
  if (mapping.stockSantaRosaCol && mapping.stockSantaRosaCol !== '__NONE__' && mapping.stockSantaRosaCol !== '__BLANK__') {
    columnsDetected.push({
      field: 'stockSantaRosa',
      label: 'Stock Santa Rosa',
      excelHeader: mapping.stockSantaRosaCol,
      isAutoDerived: false,
    });
  }

  // Stock América
  if (mapping.stockAmericaCol && mapping.stockAmericaCol !== '__NONE__' && mapping.stockAmericaCol !== '__BLANK__') {
    columnsDetected.push({
      field: 'stockAmerica',
      label: 'Stock América',
      excelHeader: mapping.stockAmericaCol,
      isAutoDerived: false,
    });
  }

  // Stock General / Total
  if (mapping.stockCol && mapping.stockCol !== '__NONE__' && mapping.stockCol !== '__BLANK__') {
    columnsDetected.push({
      field: 'stock',
      label: 'Stock General / Total',
      excelHeader: mapping.stockCol,
      isAutoDerived: false,
    });
  } else if (!mapping.stockLocalCol && !mapping.stockSantaRosaCol && !mapping.stockAmericaCol) {
    columnsDetected.push({
      field: 'stock',
      label: 'Stock / Unidades',
      excelHeader: mapping.stockCol === '__BLANK__' ? '(En blanco / 0)' : 'Auto (Distribución por sucursal / 0)',
      isAutoDerived: true,
    });
  }

  return { columnsDetected, missingEssentialFields };
};

// Change active sheet view ('all' or sheet index)
export const changeActiveSheetView = (
  report: VerificationReport,
  newView: number | 'all'
): VerificationReport => {
  if (newView === 'all' || !report.sheets || !report.sheets[newView]) {
    const firstSheet = report.sheets?.[0];
    return {
      ...report,
      selectedSheetView: 'all',
      sheetName:
        report.sheets && report.sheets.length > 1
          ? `Todas las páginas (${report.sheets.length} hojas)`
          : (firstSheet?.sheetName || report.sheetName),
      availableHeaders: firstSheet?.availableHeaders || report.availableHeaders,
      currentMapping: firstSheet?.mapping || report.currentMapping,
      rawRows: firstSheet?.rawRows || report.rawRows,
      headerRowIndex: firstSheet?.headerRowIndex || report.headerRowIndex,
      columnsDetected: firstSheet?.columnsDetected || report.columnsDetected,
      missingEssentialFields: firstSheet?.missingEssentialFields || report.missingEssentialFields,
      sampleTires: report.allParsedTires.slice(0, 5),
    };
  }

  const sheet = report.sheets[newView];
  return {
    ...report,
    selectedSheetView: newView,
    sheetName: sheet.sheetName,
    availableHeaders: sheet.availableHeaders,
    currentMapping: sheet.mapping,
    rawRows: sheet.rawRows,
    headerRowIndex: sheet.headerRowIndex,
    columnsDetected: sheet.columnsDetected,
    missingEssentialFields: sheet.missingEssentialFields,
    sampleTires: sheet.parsedTires.slice(0, 5),
  };
};

// Toggle inclusion of a sheet in the consolidated catalog
export const toggleSheetSelection = (
  report: VerificationReport,
  sheetIndex: number
): VerificationReport => {
  if (!report.sheets || !report.sheets[sheetIndex]) return report;

  const updatedSheets = report.sheets.map((s, idx) => {
    if (idx === sheetIndex) {
      return { ...s, selected: !s.selected };
    }
    return s;
  });

  const consolidated = reconcileWorkbookSheetsLocal(updatedSheets);
  const consolidatedTires = consolidated.tires;

  const brandGroupsSummary: Record<string, number> = {};
  consolidatedTires.forEach((t) => {
    const b = t.marca || 'Sin marca';
    brandGroupsSummary[b] = (brandGroupsSummary[b] || 0) + 1;
  });

  return {
    ...report,
    sheets: updatedSheets,
    reconciliationSummary: consolidated.summary,
    allParsedTires: consolidatedTires,
    validRowsCount: consolidatedTires.length,
    sampleTires: consolidatedTires.slice(0, 5),
    aiAnalysis: report.aiAnalysis
      ? {
          ...report.aiAnalysis,
          brandGroupsSummary,
          reconciliationSummary: consolidated.summary,
        }
      : undefined,
  };
};

// Update column mapping for a specific sheet
export const updateSheetMapping = (
  report: VerificationReport,
  sheetIndex: number,
  newMapping: ColumnMappingResult,
  cuotasPolicy: CuotasPolicy = report.cuotasPolicy || 'use_detected'
): VerificationReport => {
  if (!report.sheets || !report.sheets[sheetIndex]) {
    return reparseWithCustomMapping(report, newMapping, cuotasPolicy);
  }

  const sheet = report.sheets[sheetIndex];
  const rows = sheet.rawRows.slice(sheet.headerRowIndex + 1);
  const updatedParsedTires = parseTiresFromRows(
    rows,
    sheet.availableHeaders,
    newMapping,
    cuotasPolicy,
    sheet.detectedBrand,
    sheet.sheetName,
    sheet.targetBranch || 'all',
    sheet.archetype
  );
  const { columnsDetected, missingEssentialFields } = buildColumnsDetectedList(newMapping, cuotasPolicy);

  const updatedSheet: SheetParsedData = {
    ...sheet,
    mapping: newMapping,
    parsedTires: updatedParsedTires,
    validRowsCount: updatedParsedTires.length,
    columnsDetected,
    missingEssentialFields,
  };

  const updatedSheets = [...report.sheets];
  updatedSheets[sheetIndex] = updatedSheet;

  const consolidated = reconcileWorkbookSheetsLocal(updatedSheets);
  const consolidatedTires = consolidated.tires;

  const brandGroupsSummary: Record<string, number> = {};
  consolidatedTires.forEach((t) => {
    const b = t.marca || 'Sin marca';
    brandGroupsSummary[b] = (brandGroupsSummary[b] || 0) + 1;
  });

  const isCurrentView = report.selectedSheetView === sheetIndex;

  return {
    ...report,
    sheets: updatedSheets,
    currentMapping: isCurrentView ? newMapping : report.currentMapping,
    columnsDetected: isCurrentView ? columnsDetected : report.columnsDetected,
    missingEssentialFields: isCurrentView ? missingEssentialFields : report.missingEssentialFields,
    cuotasPolicy,
    reconciliationSummary: consolidated.summary,
    validRowsCount: consolidatedTires.length,
    sampleTires: consolidatedTires.slice(0, 5),
    allParsedTires: consolidatedTires,
    aiAnalysis: report.aiAnalysis
      ? {
          ...report.aiAnalysis,
          brandGroupsSummary,
          reconciliationSummary: consolidated.summary,
        }
      : undefined,
  };
};

// Change target branch destination for a sheet ('all' | 'local' | 'santaRosa' | 'america')
export const updateSheetTargetBranch = (
  report: VerificationReport,
  sheetIndex: number,
  targetBranch: 'all' | 'local' | 'santaRosa' | 'america'
): VerificationReport => {
  if (!report.sheets || !report.sheets[sheetIndex]) return report;

  const sheet = report.sheets[sheetIndex];
  const rows = sheet.rawRows.slice(sheet.headerRowIndex + 1);
  const updatedParsedTires = parseTiresFromRows(
    rows,
    sheet.availableHeaders,
    sheet.mapping,
    report.cuotasPolicy || 'use_detected',
    sheet.detectedBrand,
    sheet.sheetName,
    targetBranch,
    sheet.archetype
  );

  const updatedSheet: SheetParsedData = {
    ...sheet,
    targetBranch,
    parsedTires: updatedParsedTires,
    validRowsCount: updatedParsedTires.length,
  };

  const updatedSheets = [...report.sheets];
  updatedSheets[sheetIndex] = updatedSheet;

  const consolidated = reconcileWorkbookSheetsLocal(updatedSheets);
  const consolidatedTires = consolidated.tires;

  const brandGroupsSummary: Record<string, number> = {};
  consolidatedTires.forEach((t) => {
    const b = t.marca || 'Sin marca';
    brandGroupsSummary[b] = (brandGroupsSummary[b] || 0) + 1;
  });

  return {
    ...report,
    sheets: updatedSheets,
    reconciliationSummary: consolidated.summary,
    validRowsCount: consolidatedTires.length,
    sampleTires: consolidatedTires.slice(0, 5),
    allParsedTires: consolidatedTires,
    aiAnalysis: report.aiAnalysis
      ? {
          ...report.aiAnalysis,
          brandGroupsSummary,
          reconciliationSummary: consolidated.summary,
        }
      : undefined,
  };
};

// Re-parse existing report when user customizes mapping or cuotas policy in UI
export const reparseWithCustomMapping = (
  report: VerificationReport,
  newMapping: ColumnMappingResult,
  cuotasPolicy: CuotasPolicy = report.cuotasPolicy || 'use_detected'
): VerificationReport => {
  if (typeof report.selectedSheetView === 'number' && report.sheets && report.sheets[report.selectedSheetView]) {
    return updateSheetMapping(report, report.selectedSheetView, newMapping, cuotasPolicy);
  }

  if (report.sheets && report.sheets.length > 0) {
    const updatedSheets = report.sheets.map((sheet) => {
      const rows = sheet.rawRows.slice(sheet.headerRowIndex + 1);
      const mappingToUse = report.sheets.length === 1 ? newMapping : sheet.mapping;
      const updatedTires = parseTiresFromRows(
        rows,
        sheet.availableHeaders,
        mappingToUse,
        cuotasPolicy,
        sheet.detectedBrand,
        sheet.sheetName,
        sheet.targetBranch || 'all',
        sheet.archetype
      );
      const { columnsDetected, missingEssentialFields } = buildColumnsDetectedList(mappingToUse, cuotasPolicy);
      return {
        ...sheet,
        mapping: mappingToUse,
        parsedTires: updatedTires,
        validRowsCount: updatedTires.length,
        columnsDetected,
        missingEssentialFields,
      };
    });

    const consolidated = reconcileWorkbookSheetsLocal(updatedSheets);
    const consolidatedTires = consolidated.tires;

    const brandGroupsSummary: Record<string, number> = {};
    consolidatedTires.forEach((t) => {
      const b = t.marca || 'Sin marca';
      brandGroupsSummary[b] = (brandGroupsSummary[b] || 0) + 1;
    });

    return {
      ...report,
      sheets: updatedSheets,
      currentMapping: newMapping,
      cuotasPolicy,
      reconciliationSummary: consolidated.summary,
      validRowsCount: consolidatedTires.length,
      columnsDetected: updatedSheets[0]?.columnsDetected || report.columnsDetected,
      missingEssentialFields: updatedSheets[0]?.missingEssentialFields || report.missingEssentialFields,
      sampleTires: consolidatedTires.slice(0, 5),
      allParsedTires: consolidatedTires,
      aiAnalysis: report.aiAnalysis
        ? {
            ...report.aiAnalysis,
            brandGroupsSummary,
            reconciliationSummary: consolidated.summary,
          }
        : undefined,
    };
  }

  const rows = report.rawRows.slice(report.headerRowIndex + 1);
  const parsedTires = parseTiresFromRows(rows, report.availableHeaders, newMapping, cuotasPolicy);
  const { columnsDetected, missingEssentialFields } = buildColumnsDetectedList(newMapping, cuotasPolicy);

  const brandGroupsSummary: Record<string, number> = {};
  parsedTires.forEach((t) => {
    const b = t.marca || 'Sin marca';
    brandGroupsSummary[b] = (brandGroupsSummary[b] || 0) + 1;
  });

  return {
    ...report,
    currentMapping: newMapping,
    cuotasPolicy,
    validRowsCount: parsedTires.length,
    columnsDetected,
    missingEssentialFields,
    sampleTires: parsedTires.slice(0, 5),
    allParsedTires: parsedTires,
    aiAnalysis: report.aiAnalysis
      ? {
          ...report.aiAnalysis,
          brandGroupsSummary,
        }
      : undefined,
  };
};

// =========================================================================
// CROSS-SHEET PAMPA + NACIÓN RECONCILIATION & DEDUP ENGINE
// =========================================================================

const normTokenText = (s: any) =>
  String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const descSimilarityScore = (aDesc: string, bDesc: string): number => {
  const aTokens = normTokenText(aDesc).split(' ').filter((t) => t.length >= 2);
  const bTokens = normTokenText(bDesc).split(' ').filter((t) => t.length >= 2);
  if (aTokens.length === 0 || bTokens.length === 0) return 0;
  const setA = new Set(aTokens);
  const setB = new Set(bTokens);
  let overlap = 0;
  setA.forEach((t) => {
    if (setB.has(t)) overlap++;
  });
  return (2 * overlap) / (setA.size + setB.size);
};

export const mergePampaAndNacionTires = (
  pampa: Tire,
  nacion: Tire
): { merged: Tire; higherContadoSource: 'pampa' | 'nacion' } => {
  const pCont = pampa.precioContado || 0;
  const nCont = nacion.precioContado || 0;
  const pampaWins = pCont >= nCont;
  const winner = pampaWins ? pampa : nacion;
  const loser = pampaWins ? nacion : pampa;

  // User Rule: Take higher Contado AND take Mayorista from the SAME sheet that won the higher Contado!
  const winningMayorista =
    winner.precioMayorista && winner.precioMayorista > 0
      ? winner.precioMayorista
      : loser.precioMayorista;

  const mergedRef =
    (winner.precioReferenciaIva && winner.precioReferenciaIva > 0 ? winner.precioReferenciaIva : loser.precioReferenciaIva) ||
    Math.max(pampa.extendedPrices?.referenciaIva || 0, nacion.extendedPrices?.referenciaIva || 0) ||
    undefined;

  const bnaTotals = {
    ...(pampa.extendedPrices?.bnaTotals || {}),
    ...(nacion.extendedPrices?.bnaTotals || {}),
  };
  const bnaCuotas = {
    ...(pampa.extendedPrices?.bnaCuotas || {}),
    ...(nacion.extendedPrices?.bnaCuotas || {}),
  };
  const pampaTotals = {
    ...(nacion.extendedPrices?.pampaTotals || {}),
    ...(pampa.extendedPrices?.pampaTotals || {}),
  };

  const mergedExt: ExtendedPaymentPrices = {
    ...(winner.extendedPrices || {}),
    ...(loser.extendedPrices || {}),
    ...(mergedRef ? { referenciaIva: mergedRef } : {}),
    ...(Object.keys(pampaTotals).length > 0 ? { pampaTotals } : {}),
    ...(Object.keys(bnaTotals).length > 0 ? { bnaTotals, bnaCuotas } : {}),
    ...(pampa.precioMenonita ? { menonita1: pampa.precioMenonita } : {}),
    ...(pampa.precioMenonita2 ? { menonita2: pampa.precioMenonita2 } : {}),
    sourceSheets: Array.from(
      new Set([
        ...(pampa.extendedPrices?.sourceSheets || (pampa.origen ? [pampa.origen] : [])),
        ...(nacion.extendedPrices?.sourceSheets || (nacion.origen ? [nacion.origen] : [])),
      ])
    ),
    winningContadoSource: winner.origen,
  };

  const merged: Tire = {
    ...winner,
    marca: winner.marca || loser.marca,
    modelo: winner.modelo || loser.modelo,
    dimensiones: winner.dimensiones || loser.dimensiones,
    rodado: winner.rodado || loser.rodado,
    indice: winner.indice || loser.indice,
    codigo: winner.codigo || loser.codigo,
    descripcion: winner.descripcion || loser.descripcion,
    segmento: inferTireSegment(winner),
    precioContado: Math.max(pCont, nCont),
    precioMayorista: winningMayorista,
    precioReferenciaIva: mergedRef,
    precioCuota4: pampa.precioCuota4 > 0 ? pampa.precioCuota4 : nacion.precioCuota4,
    precioCuota20: pampa.precioCuota20 > 0 ? pampa.precioCuota20 : nacion.precioCuota20,
    precioMenonita: pampa.precioMenonita || nacion.precioMenonita,
    precioMenonita2: pampa.precioMenonita2 || nacion.precioMenonita2,
    precioCuotaBNA3: bnaCuotas[3] || nacion.precioCuotaBNA3 || pampa.precioCuotaBNA3,
    precioCuotaBNA6: bnaCuotas[6] || nacion.precioCuotaBNA6 || pampa.precioCuotaBNA6,
    precioCuotaBNA12: bnaCuotas[12] || nacion.precioCuotaBNA12 || pampa.precioCuotaBNA12,
    extendedPrices: mergedExt,
    origen: mergedExt.sourceSheets?.join(' + ') || winner.origen,
  };

  return { merged, higherContadoSource: pampaWins ? 'pampa' : 'nacion' };
};

export const buildReconciliationSummary = (
  tires: Tire[],
  stats: Partial<ReconciliationSummary> = {}
): ReconciliationSummary => {
  let calle = 0;
  let camion = 0;
  tires.forEach((t) => {
    if (inferTireSegment(t) === 'camion') camion++;
    else calle++;
  });
  return {
    pairsMatched: stats.pairsMatched || 0,
    exactMatches: stats.exactMatches || 0,
    aiSemanticMatches: stats.aiSemanticMatches || 0,
    addedFromPampaOnly: stats.addedFromPampaOnly || 0,
    addedFromNacionOnly: stats.addedFromNacionOnly || 0,
    pampaHigherContadoCount: stats.pampaHigherContadoCount || 0,
    nacionHigherContadoCount: stats.nacionHigherContadoCount || 0,
    truckDistinctVariantsCount: stats.truckDistinctVariantsCount || 0,
    segmentCounts: { calle, camion },
  };
};

// Local synchronous reconciliation (used both directly on sheet toggle & as baseline before optional AI refinement)
export const reconcileWorkbookSheetsLocal = (
  sheets: SheetParsedData[],
  aiApprovedPairIds?: Set<string>
): { tires: Tire[]; summary: ReconciliationSummary; candidatePairs: Array<{ pairId: string; pampaIdx: number; nacionIdx: number; pampa: Tire; nacion: Tire }> } => {
  const active = sheets.filter((s) => s.selected);
  if (active.length === 0) {
    return { tires: [], summary: buildReconciliationSummary([]), candidatePairs: [] };
  }

  // Helper to pair Pampa & Nación sheets within a sheet list
  const pairFamily = (
    pampaSheets: SheetParsedData[],
    nacionSheets: SheetParsedData[]
  ): {
    consolidated: Tire[];
    exactMatches: number;
    aiMatches: number;
    pampaOnly: number;
    nacionOnly: number;
    pampaWins: number;
    nacionWins: number;
    candidatePairs: Array<{ pairId: string; pampaIdx: number; nacionIdx: number; pampa: Tire; nacion: Tire }>;
  } => {
    const pampaList = pampaSheets.flatMap((s) => s.parsedTires);
    const nacionList = nacionSheets.flatMap((s) => s.parsedTires);
    const matchedNacionIndices = new Set<number>();
    const consolidated: Tire[] = [];
    const candidatePairs: Array<{ pairId: string; pampaIdx: number; nacionIdx: number; pampa: Tire; nacion: Tire }> = [];

    let exactMatches = 0;
    let aiMatches = 0;
    let pampaOnly = 0;
    let nacionOnly = 0;
    let pampaWins = 0;
    let nacionWins = 0;

    pampaList.forEach((pTire, pIdx) => {
      const pCode = (pTire.codigo || '').trim().toUpperCase();
      const pDimKey = parseDimension(pTire.dimensiones || '')?.key || normalizeHeader(pTire.dimensiones);
      const pModNorm = normalizeHeader(pTire.modelo);
      const pBrand = canonicalizeBrand(pTire.marca).toLowerCase();

      // Pass 1: Definite exact match (same CAI or same brand+dim+model/desc)
      let bestIdx = -1;
      let matchKind: 'exact' | 'ai' | null = null;

      for (let nIdx = 0; nIdx < nacionList.length; nIdx++) {
        if (matchedNacionIndices.has(nIdx)) continue;
        const nTire = nacionList[nIdx];
        const nCode = (nTire.codigo || '').trim().toUpperCase();
        if (pCode && pCode.length >= 4 && nCode && pCode === nCode) {
          bestIdx = nIdx;
          matchKind = 'exact';
          break;
        }
        const nDimKey = parseDimension(nTire.dimensiones || '')?.key || normalizeHeader(nTire.dimensiones);
        const nModNorm = normalizeHeader(nTire.modelo);
        const nBrand = canonicalizeBrand(nTire.marca).toLowerCase();
        if (pDimKey && nDimKey === pDimKey && (!pBrand || !nBrand || pBrand === nBrand)) {
          if ((pModNorm && nModNorm === pModNorm) || descSimilarityScore(pTire.descripcion || pTire.modelo, nTire.descripcion || nTire.modelo) >= 0.86) {
            bestIdx = nIdx;
            matchKind = 'exact';
            break;
          }
        }
      }

      // Pass 2: Flexible semantic/orthographic candidate match on same dimension
      if (bestIdx < 0) {
        let bestFuzzyScore = 0;
        let fuzzyIdx = -1;
        for (let nIdx = 0; nIdx < nacionList.length; nIdx++) {
          if (matchedNacionIndices.has(nIdx)) continue;
          const nTire = nacionList[nIdx];
          const nDimKey = parseDimension(nTire.dimensiones || '')?.key || normalizeHeader(nTire.dimensiones);
          const nBrand = canonicalizeBrand(nTire.marca).toLowerCase();
          if (pDimKey && nDimKey !== pDimKey) continue;
          if (pBrand && nBrand && pBrand !== nBrand) continue;

          const score = descSimilarityScore(
            `${pTire.modelo} ${pTire.descripcion || ''}`,
            `${nTire.modelo} ${nTire.descripcion || ''}`
          );
          const pairId = `${pIdx}__${nIdx}`;
          if (aiApprovedPairIds?.has(pairId) || score >= 0.55) {
            if (score > bestFuzzyScore || aiApprovedPairIds?.has(pairId)) {
              bestFuzzyScore = score;
              fuzzyIdx = nIdx;
            }
          }
        }

        if (fuzzyIdx >= 0) {
          const pairId = `${pIdx}__${fuzzyIdx}`;
          candidatePairs.push({ pairId, pampaIdx: pIdx, nacionIdx: fuzzyIdx, pampa: pTire, nacion: nacionList[fuzzyIdx] });
          if (aiApprovedPairIds ? aiApprovedPairIds.has(pairId) : bestFuzzyScore >= 0.62) {
            bestIdx = fuzzyIdx;
            matchKind = 'ai';
          }
        }
      }

      if (bestIdx >= 0) {
        matchedNacionIndices.add(bestIdx);
        const res = mergePampaAndNacionTires(pTire, nacionList[bestIdx]);
        consolidated.push(res.merged);
        if (matchKind === 'exact') exactMatches++;
        else aiMatches++;
        if (res.higherContadoSource === 'pampa') pampaWins++;
        else nacionWins++;
      } else {
        consolidated.push(pTire);
        pampaOnly++;
      }
    });

    nacionList.forEach((nTire, nIdx) => {
      if (!matchedNacionIndices.has(nIdx)) {
        consolidated.push(nTire);
        nacionOnly++;
      }
    });

    return { consolidated, exactMatches, aiMatches, pampaOnly, nacionOnly, pampaWins, nacionWins, candidatePairs };
  };

  const consumedSheetNames = new Set<string>();
  const finalTires: Tire[] = [];
  const allCandidates: Array<{ pairId: string; pampaIdx: number; nacionIdx: number; pampa: Tire; nacion: Tire }> = [];

  let exactMatches = 0;
  let aiSemanticMatches = 0;
  let addedFromPampaOnly = 0;
  let addedFromNacionOnly = 0;
  let pampaHigherContadoCount = 0;
  let nacionHigherContadoCount = 0;

  // Family 1: Calle Alternativo (Hoja 3 + Hoja 4)
  const altPampa = active.filter((s) => s.archetype === 'calle_alt_pampa');
  const altNacion = active.filter((s) => s.archetype === 'calle_alt_nacion');
  if (altPampa.length > 0 && altNacion.length > 0) {
    altPampa.forEach((s) => consumedSheetNames.add(s.sheetName));
    altNacion.forEach((s) => consumedSheetNames.add(s.sheetName));
    const r = pairFamily(altPampa, altNacion);
    finalTires.push(...r.consolidated);
    exactMatches += r.exactMatches;
    aiSemanticMatches += r.aiMatches;
    addedFromPampaOnly += r.pampaOnly;
    addedFromNacionOnly += r.nacionOnly;
    pampaHigherContadoCount += r.pampaWins;
    nacionHigherContadoCount += r.nacionWins;
    allCandidates.push(...r.candidatePairs);
  }

  // Family 2: Calle Michelin+BFG (Hoja 5 + Hoja 6)
  const michPampa = active.filter((s) => s.archetype === 'calle_michelin_pampa');
  const michNacion = active.filter((s) => s.archetype === 'calle_michelin_nacion');
  if (michPampa.length > 0 && michNacion.length > 0) {
    michPampa.forEach((s) => consumedSheetNames.add(s.sheetName));
    michNacion.forEach((s) => consumedSheetNames.add(s.sheetName));
    const r = pairFamily(michPampa, michNacion);
    finalTires.push(...r.consolidated);
    exactMatches += r.exactMatches;
    aiSemanticMatches += r.aiMatches;
    addedFromPampaOnly += r.pampaOnly;
    addedFromNacionOnly += r.nacionOnly;
    pampaHigherContadoCount += r.pampaWins;
    nacionHigherContadoCount += r.nacionWins;
    allCandidates.push(...r.candidatePairs);
  }

  // All remaining sheets (Camión Hoja 1, Hoja 2, Hoja 7, or standalone Calle/generic sheets):
  // Preserve multi-price truck variants!
  let truckDistinctVariantsCount = 0;
  active.forEach((s) => {
    if (consumedSheetNames.has(s.sheetName)) return;
    if (s.archetype === 'camion_alt_mixto' || s.segmento === 'camion') {
      truckDistinctVariantsCount += s.parsedTires.length;
    }
    finalTires.push(...s.parsedTires);
  });

  const bnaRates = getCommercialConfig().rates.bnaRates;
  const enrichedFinalTires = finalTires.map((t) => applyBNACuotasToTire(t, bnaRates).tire);

  return {
    tires: enrichedFinalTires,
    summary: buildReconciliationSummary(enrichedFinalTires, {
      pairsMatched: exactMatches + aiSemanticMatches,
      exactMatches,
      aiSemanticMatches,
      addedFromPampaOnly,
      addedFromNacionOnly,
      pampaHigherContadoCount,
      nacionHigherContadoCount,
      truckDistinctVariantsCount,
    }),
    candidatePairs: allCandidates,
  };
};

// Parse an ArrayBuffer / File of an Excel or CSV workbook with contextual AI analysis across ALL sheets
export const parseExcelFile = async (
  file: File,
  onProgress?: (status: string) => void
): Promise<VerificationReport> => {
  if (onProgress) onProgress('Leyendo estructura del archivo...');
  await new Promise((r) => setTimeout(r, 0));

  const arrayBuffer = await file.arrayBuffer();
  const workbook = XLSX.read(arrayBuffer, {
    type: 'array',
    cellDates: true,
    raw: true,
    dense: true,
  });

  if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
    throw new Error('El archivo no contiene hojas de cálculo.');
  }

  const rawSheetsData: Array<{
    sheetName: string;
    rawData: any[][];
    bestHeaderRowIndex: number;
    availableHeaders: string[];
    rows: any[][];
    baselineMapping: ColumnMappingResult;
    detectedBrand?: string;
    detectedBranch?: 'all' | 'local' | 'santaRosa' | 'america';
    archetype: SheetArchetype;
    sampleRowsTop: any[][];
    sampleRowsMid: any[][];
    sampleRowsEnd: any[][];
    columnProfiles: Array<{
      colIndex: number;
      headerName: string;
      samples: string[];
      detectedPattern?: string;
    }>;
  }> = [];

  for (let sIdx = 0; sIdx < workbook.SheetNames.length; sIdx++) {
    const sheetName = workbook.SheetNames[sIdx];
    if (onProgress) {
      onProgress(`Analizando página ${sIdx + 1}/${workbook.SheetNames.length}: "${sheetName}"...`);
    }
    await new Promise((r) => setTimeout(r, 0));

    const worksheet = workbook.Sheets[sheetName];
    if (!worksheet) continue;

    // blankrows: false strips human-error empty spacer rows while keeping column alignment
    const rawData: any[][] = XLSX.utils.sheet_to_json(worksheet, {
      header: 1,
      defval: '',
      blankrows: false,
      raw: true,
    });

    if (!rawData || rawData.length === 0) continue;

    // Find best header row (checking rows 0 to 12)
    let bestHeaderRowIndex = 0;
    let maxScore = -1;

    for (let r = 0; r < Math.min(12, rawData.length); r++) {
      const row = rawData[r];
      if (!Array.isArray(row)) continue;

      let score = 0;
      const nonEmpties = row.filter((c) => String(c || '').trim().length > 0);
      let hasPriceValue = false;

      for (const cell of row) {
        if (cell == null) continue;
        const str = String(cell).trim().toLowerCase();
        const norm = normalizeHeader(str);

        if (parseCleanNumber(cell) >= 5000 && !/(?:cuota|cta|pago|valor|180|300)/i.test(str)) {
          hasPriceValue = true;
        }

        if (isCuota4Header(cell)) score += 3;
        if (isCuota20Header(cell)) score += 3;
        if (isPrecioContadoHeader(cell)) score += 3;
        if (/^(?:cai|gama|tecno|llanta)$/.test(norm)) score += 3;
        if (/(?:15\/30|0\/60|0\/180|0\/300|10\s*pagos|12\s*pagos|3\s*cuotas|6\s*cuotas|menonita)/i.test(str)) score += 4;
        if (/marca|brand|fabricante/.test(norm)) score += 3;
        if (/medida|dimension|size|cubierta/.test(norm)) score += 3;
        if (/modelo|diseno|linea/.test(norm)) score += 2;
        if (/stock|cantidad|cant|unid/.test(norm)) score += 2;
        if (/rodado|aro|rim/.test(norm)) score += 2;
        if (/codigo|sku|art/.test(norm)) score += 2;
        if (/descripcion|producto|detalle|desc/.test(norm)) score += 2;
      }

      if (nonEmpties.length >= 3) {
        score += nonEmpties.length;
      }

      // If we already found a strong header row and data rows have begun, stop before repeated mid-sheet headers
      if (maxScore >= 10 && r > bestHeaderRowIndex && hasPriceValue && score < 10) {
        break;
      }

      if (score > maxScore) {
        maxScore = score;
        bestHeaderRowIndex = r;
      }
    }

    let rawHeaders: string[] = (rawData[bestHeaderRowIndex] || []).map((h) =>
      String(h != null ? h : '').trim()
    );

    // Merge multi-level headers (PAMPA / NACION prefixes from previous row)
    if (bestHeaderRowIndex > 0) {
      const prevRow = rawData[bestHeaderRowIndex - 1] || [];
      let carriedGroupPrefix = '';
      rawHeaders = rawHeaders.map((h, colIdx) => {
        const rawPrev = String(prevRow[colIdx] || '').trim();
        if (/^(?:pampa|nacion|nación)$/i.test(rawPrev)) {
          carriedGroupPrefix = rawPrev.toUpperCase();
        } else if (rawPrev) {
          carriedGroupPrefix = '';
        }

        const effectivePrev = rawPrev || (/(?:cuota|cta)/i.test(h) ? carriedGroupPrefix : '');
        if (!h && effectivePrev) return effectivePrev;
        if (effectivePrev && /^(?:pampa|nacion|nación)$/i.test(effectivePrev) && /(?:cuota|cta|\d+)/i.test(h)) {
          return `${effectivePrev} ${h}`;
        }
        if ((h === '4' || h === '20') && /cuota|finan|plan/i.test(effectivePrev)) {
          return `${effectivePrev} ${h}`;
        }
        return h;
      });
    }

    // Deduplicate headers so duplicate column names like "CAI", "Sección", "lista menonita" never collide
    const headerSeenCount: Record<string, number> = {};
    const availableHeaders = rawHeaders.map((h, idx) => {
      const base = h.trim() || `Columna_${idx + 1}`;
      headerSeenCount[base] = (headerSeenCount[base] || 0) + 1;
      return headerSeenCount[base] > 1 ? `${base} (${headerSeenCount[base]})` : base;
    });

    const rows = rawData.slice(bestHeaderRowIndex + 1);
    if (rows.length === 0) continue;

    const archetype = detectSheetArchetype(availableHeaders, rows, sheetName);

    // For sheets that mix Michelin & BFGoodrich under a "MICHELIN" A1 title, never force Michelin blindly on unknown rows unless Gama confirms
    let detectedBrand: string | undefined;
    const brandInSheetName = detectBrandInText(sheetName);
    if (brandInSheetName) {
      detectedBrand = brandInSheetName.brand;
    } else if (
      archetype !== 'calle_alt_pampa' &&
      archetype !== 'calle_alt_nacion' &&
      archetype !== 'camion_alt_mixto'
    ) {
      for (let r = 0; r < bestHeaderRowIndex; r++) {
        const rowStr = (rawData[r] || []).map((c) => String(c || '')).join(' ');
        const found = detectBrandInText(rowStr);
        if (found) {
          detectedBrand = found.brand;
          break;
        }
      }
    }

    let detectedBranch: 'all' | 'local' | 'santaRosa' | 'america' = 'all';
    const normSheet = normalizeHeader(sheetName);
    if (/santarosa|stksr|lapampa|sr\b/.test(normSheet)) {
      detectedBranch = 'santaRosa';
    } else if (/america|stkamerica|bsas|buenosaires/.test(normSheet)) {
      detectedBranch = 'america';
    } else if (/local|mostrador|central|tienda/.test(normSheet)) {
      detectedBranch = 'local';
    }

    const baselineMapping = detectColumnMapping(availableHeaders, rows.slice(0, 20));

    const sampleRowsTop = rows.slice(0, 6);
    const midIdx = Math.max(0, Math.floor(rows.length * 0.5) - 2);
    const sampleRowsMid = rows.slice(midIdx, midIdx + 4);
    const endIdx = Math.max(0, Math.floor(rows.length * 0.85) - 2);
    const sampleRowsEnd = rows.slice(endIdx, endIdx + 4);

    const columnProfiles = availableHeaders.map((headerName, colIdx) => {
      const samples: string[] = [];
      let hasDimension = false;
      let hasPrice = false;
      let hasInstallment = false;
      let hasStock = false;

      for (let r = 0; r < Math.min(rows.length, 60); r++) {
        const val = String(rows[r]?.[colIdx] || '').trim();
        if (val && !samples.includes(val) && samples.length < 5) {
          samples.push(val);
        }
        if (extractTireDimensionFromText(val)) hasDimension = true;
        const num = parseCleanNumber(val);
        if (num > 15000) hasPrice = true;
        if (isCuota4Header(headerName) || isCuota20Header(headerName)) hasInstallment = true;
        if (num >= 0 && num <= 250 && /stock|cant/i.test(headerName)) hasStock = true;
      }

      let detectedPattern = '';
      if (hasDimension) detectedPattern = 'TIRE_DIMENSION';
      else if (hasPrice) detectedPattern = 'PRICE_VALUE';
      else if (hasInstallment) detectedPattern = 'INSTALLMENT';
      else if (hasStock) detectedPattern = 'STOCK_QUANTITY';

      return {
        colIndex: colIdx,
        headerName,
        samples,
        detectedPattern: detectedPattern || undefined,
      };
    });

    rawSheetsData.push({
      sheetName,
      rawData,
      bestHeaderRowIndex,
      availableHeaders,
      rows,
      baselineMapping,
      detectedBrand,
      detectedBranch,
      archetype,
      sampleRowsTop,
      sampleRowsMid,
      sampleRowsEnd,
      columnProfiles,
    });
  }

  if (rawSheetsData.length === 0) {
    throw new Error('No se encontraron hojas con datos válidos en el archivo Excel.');
  }

  const cuotasPolicy: CuotasPolicy = 'use_detected';

  const sheetsPayload = rawSheetsData.map((s) => ({
    sheetName: s.sheetName,
    archetype: s.archetype,
    headers: s.availableHeaders,
    headerRowIndex: s.bestHeaderRowIndex,
    sampleRowsTop: s.sampleRowsTop,
    sampleRowsMid: s.sampleRowsMid,
    sampleRowsEnd: s.sampleRowsEnd,
    columnProfiles: s.columnProfiles,
    totalRows: s.rows.length,
    detectedBrandCandidate: s.detectedBrand,
    detectedBranchCandidate: s.detectedBranch,
  }));

  if (onProgress) {
    onProgress(`Agente Experto en Neumáticos: Auditando ${rawSheetsData.length} página(s) y extrayendo esquemas...`);
  }
  await new Promise((r) => setTimeout(r, 0));

  let aiReportData: any = null;
  const token = typeof window !== 'undefined' ? localStorage.getItem('cotta_admin_token') : null;
  try {
    const response = await fetch('/api/analyze-excel', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({
        fileName: file.name,
        sheetNames: rawSheetsData.map((s) => s.sheetName),
        sheetsData: sheetsPayload,
        headers: rawSheetsData[0].availableHeaders,
        sampleRows: rawSheetsData[0].rows.slice(0, 10),
        totalRows: rawSheetsData.reduce((sum, s) => sum + s.rows.length, 0),
      }),
    });

    if (response.ok) {
      const resJson = await response.json();
      if (resJson.success && resJson.analysis) {
        aiReportData = resJson.analysis;
        aiReportData.source = resJson.source || 'gemini';
      }
    }
  } catch (apiErr) {
    console.warn('Análisis contextual por servidor no disponible, usando motor local:', apiErr);
  }

  if (onProgress) {
    onProgress(`Procesando filas de neumáticos y reconciliando planes...`);
  }
  await new Promise((r) => setTimeout(r, 0));

  const parsedSheets: SheetParsedData[] = rawSheetsData.map((sheetData) => {
    const finalMapping: ColumnMappingResult = { ...sheetData.baselineMapping };
    let sheetBrand = sheetData.detectedBrand;
    let targetBranch: 'all' | 'local' | 'santaRosa' | 'america' = sheetData.detectedBranch || 'all';
    const sheetArchetype = sheetData.archetype;

    const applyValidatedAiMap = (aiMap: Record<string, any>) => {
      const canUseCol = (headerVal: any, role?: ColumnValidationRole): boolean => {
        if (!headerVal || typeof headerVal !== 'string') return false;
        const colIdx = sheetData.availableHeaders.indexOf(headerVal);
        if (colIdx < 0) return false;
        if (!role) return true;
        return isColumnCompatibleWithRole(sheetData.rows, colIdx, role);
      };

      if (canUseCol(aiMap.dimensionesCol, 'dimensiones')) {
        finalMapping.dimensionesCol = aiMap.dimensionesCol;
      }
      if (canUseCol(aiMap.marcaCol, 'marca') && aiMap.marcaCol !== finalMapping.dimensionesCol) {
        finalMapping.marcaCol = aiMap.marcaCol;
      } else if (finalMapping.marcaCol && !isColumnCompatibleWithRole(sheetData.rows, sheetData.availableHeaders.indexOf(finalMapping.marcaCol), 'marca')) {
        finalMapping.marcaCol = undefined;
      }
      if (canUseCol(aiMap.modeloCol, 'modelo') && aiMap.modeloCol !== finalMapping.dimensionesCol && aiMap.modeloCol !== finalMapping.marcaCol) {
        finalMapping.modeloCol = aiMap.modeloCol;
      }
      if (canUseCol(aiMap.rodadoCol, 'rodado')) finalMapping.rodadoCol = aiMap.rodadoCol;
      if (canUseCol(aiMap.categoriaCol, 'categoria')) finalMapping.categoriaCol = aiMap.categoriaCol;
      if (canUseCol(aiMap.indiceCol, 'indice')) finalMapping.indiceCol = aiMap.indiceCol;
      if (canUseCol(aiMap.precioContadoCol, 'precio')) finalMapping.precioContadoCol = aiMap.precioContadoCol;
      if (canUseCol(aiMap.precioMayoristaCol, 'precio')) finalMapping.precioMayoristaCol = aiMap.precioMayoristaCol;
      if (canUseCol(aiMap.precioCuota4Col, 'precio')) finalMapping.precioCuota4Col = aiMap.precioCuota4Col;
      if (canUseCol(aiMap.precioCuota20Col, 'precio')) finalMapping.precioCuota20Col = aiMap.precioCuota20Col;
      if (canUseCol(aiMap.stockCol, 'stock')) finalMapping.stockCol = aiMap.stockCol;
      if (canUseCol(aiMap.codigoCol, 'codigo')) finalMapping.codigoCol = aiMap.codigoCol;
      if (canUseCol(aiMap.descripcionCol, 'descripcion')) finalMapping.descripcionCol = aiMap.descripcionCol;

      if (aiMap.marcaCol && typeof aiMap.marcaCol === 'string' && !finalMapping.dimensionesCol) {
        const idx = sheetData.availableHeaders.indexOf(aiMap.marcaCol);
        if (idx >= 0) {
          const stats = profileColumnValues(sheetData.rows, idx);
          if (stats.dimCount >= 2) {
            finalMapping.dimensionesCol = aiMap.marcaCol;
          }
        }
      }
    };

    const aiSheet = aiReportData?.sheets?.find((sh: any) => sh.sheetName === sheetData.sheetName);
    if (aiSheet) {
      if (aiSheet.detectedBrand && !sheetBrand && !isInvalidBrandCandidate(aiSheet.detectedBrand)) {
        sheetBrand = detectBrandInText(aiSheet.detectedBrand)?.brand || aiSheet.detectedBrand;
      }
      if (aiSheet.detectedBranch && targetBranch === 'all') {
        targetBranch = aiSheet.detectedBranch;
      }
      applyValidatedAiMap(aiSheet.mapping || {});
    } else if (aiReportData?.mapping && rawSheetsData.length === 1) {
      applyValidatedAiMap(aiReportData.mapping || {});
    }

    const parsedTires = parseTiresFromRows(
      sheetData.rows,
      sheetData.availableHeaders,
      finalMapping,
      cuotasPolicy,
      sheetBrand,
      sheetData.sheetName,
      targetBranch,
      sheetArchetype
    );

    const { columnsDetected, missingEssentialFields } = buildColumnsDetectedList(finalMapping, cuotasPolicy);
    const sheetSeg: TireSegment =
      sheetArchetype.startsWith('camion_')
        ? 'camion'
        : sheetArchetype.startsWith('calle_')
        ? 'calle'
        : parsedTires.some((t) => inferTireSegment(t) === 'camion') &&
          parsedTires.filter((t) => inferTireSegment(t) === 'camion').length >= parsedTires.length / 2
        ? 'camion'
        : 'calle';

    return {
      sheetName: sheetData.sheetName,
      archetype: sheetArchetype,
      segmento: sheetSeg,
      detectedBrand: sheetBrand,
      targetBranch,
      headerRowIndex: sheetData.bestHeaderRowIndex,
      availableHeaders: sheetData.availableHeaders,
      mapping: finalMapping,
      rawRows: sheetData.rawData,
      parsedTires,
      validRowsCount: parsedTires.length,
      columnsDetected,
      missingEssentialFields,
      selected: true,
      detectedInstallmentHeaders: aiSheet?.detectedInstallmentHeaders,
      compoundColumn: aiSheet?.compoundColumn,
      notes: aiSheet?.notes,
    };
  });

  // Step 2 of parsing: Cross-sheet Pampa + Nación baseline + AI normalization & flexible Desc reconciliation
  const baselineReconciled = reconcileWorkbookSheetsLocal(parsedSheets);
  let allParsedTires = baselineReconciled.tires;
  let reconciliationSummary = baselineReconciled.summary;

  // Send Michelin/BFGoodrich deductions & fuzzy Desc candidate pairs to Gemini (if online/logged in)
  const brandDeductionCandidates: any[] = [];
  parsedSheets.forEach((s) => {
    if (s.archetype === 'calle_michelin_pampa' || s.archetype === 'calle_michelin_nacion' || s.archetype === 'camion_pirelli_michelin_list') {
      s.parsedTires.forEach((t) => {
        brandDeductionCandidates.push({
          id: t.id,
          cai: t.codigo,
          gama: t.modelo,
          dimensiones: t.dimensiones,
          desc: t.descripcion,
          currentBrand: t.marca,
        });
      });
    }
  });

  const fuzzyReconcilePairs = baselineReconciled.candidatePairs.map((cp) => ({
    pairId: cp.pairId,
    brand: cp.pampa.marca,
    dim: cp.pampa.dimensiones,
    pampaText: `${cp.pampa.modelo} | ${cp.pampa.descripcion || ''}`,
    nacionText: `${cp.nacion.modelo} | ${cp.nacion.descripcion || ''}`,
  }));

  if ((brandDeductionCandidates.length > 0 || fuzzyReconcilePairs.length > 0) && typeof window !== 'undefined') {
    try {
      if (onProgress) {
        onProgress('IA Semántica: Verificando marcas Michelin/BFGoodrich y comparando descripciones cruzadas...');
      }
      const recRes = await fetch('/api/ai-normalize-and-reconcile', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          brandDeductions: brandDeductionCandidates.slice(0, 100),
          reconciliationPairs: fuzzyReconcilePairs.slice(0, 120),
        }),
      });
      if (recRes.ok) {
        const recJson = await recRes.json();
        if (Array.isArray(recJson.brandResults) && recJson.brandResults.length > 0) {
          const brandMap = new Map<string, { marca?: string; segmento?: TireSegment }>();
          recJson.brandResults.forEach((br: any) => {
            if (br?.id) brandMap.set(br.id, br);
          });
          parsedSheets.forEach((s) => {
            s.parsedTires = s.parsedTires.map((t) => {
              const fix = brandMap.get(t.id);
              if (!fix) return t;
              return {
                ...t,
                marca: fix.marca ? canonicalizeBrand(fix.marca) : t.marca,
                segmento: fix.segmento === 'camion' || fix.segmento === 'calle' ? fix.segmento : t.segmento,
              };
            });
          });
        }
        if (Array.isArray(recJson.reconcileResults) && recJson.reconcileResults.length > 0) {
          const approved = new Set<string>();
          recJson.reconcileResults.forEach((rr: any) => {
            if (rr?.pairId && rr.isSameTire && (rr.confidence ?? 0.8) >= 0.7) {
              approved.add(rr.pairId);
            }
          });
          const refined = reconcileWorkbookSheetsLocal(parsedSheets, approved);
          allParsedTires = refined.tires;
          reconciliationSummary = refined.summary;
        }
      }
    } catch {
      // Fallback baseline already computed safely above
    }
  }

  const brandGroupsSummary: Record<string, number> = {};
  allParsedTires.forEach((t) => {
    const b = t.marca || 'Sin marca';
    brandGroupsSummary[b] = (brandGroupsSummary[b] || 0) + 1;
  });

  const firstSheet = parsedSheets[0];
  const isMultiSheet = parsedSheets.length > 1;

  return {
    fileName: file.name,
    sheetName: isMultiSheet ? `Todas las páginas (${parsedSheets.length} hojas)` : firstSheet.sheetName,
    sheetNames: parsedSheets.map((s) => s.sheetName),
    sheets: parsedSheets,
    selectedSheetView: 'all',
    totalRowsFound: rawSheetsData.reduce((sum, s) => sum + s.rows.length, 0),
    validRowsCount: allParsedTires.length,
    availableHeaders: firstSheet.availableHeaders,
    currentMapping: firstSheet.mapping,
    rawRows: firstSheet.rawRows,
    headerRowIndex: firstSheet.headerRowIndex,
    columnsDetected: firstSheet.columnsDetected,
    missingEssentialFields: firstSheet.missingEssentialFields,
    sampleTires: allParsedTires.slice(0, 5),
    allParsedTires,
    cuotasPolicy,
    reconciliationSummary,
    aiAnalysis: aiReportData
      ? {
          source: aiReportData.source || 'gemini',
          insights:
            aiReportData.insights ||
            `El Agente Especialista en Neumáticos auditó ${parsedSheets.length} página(s). Calle: ${reconciliationSummary.segmentCounts.calle}, Camión: ${reconciliationSummary.segmentCounts.camion}.`,
          confidence: aiReportData.confidence || 'high',
          detectedInstallmentHeaders: aiReportData.detectedInstallmentHeaders,
          compoundColumn: aiReportData.compoundColumn,
          brandGroupsSummary,
          reconciliationSummary,
        }
      : {
          source: 'heuristic',
          insights: `Agente Especialista: Se procesaron ${parsedSheets.length} página(s). Calle: ${reconciliationSummary.segmentCounts.calle} un., Camión: ${reconciliationSummary.segmentCounts.camion} un.`,
          confidence: 'high',
          brandGroupsSummary,
          reconciliationSummary,
        },
  };
};

// Generate standard match key for fallback
export const getTireMatchKey = (tire: Tire): string => {
  if (tire.codigo && tire.codigo.trim().length >= 4) {
    return `code:${tire.codigo.trim().toUpperCase()}`;
  }
  const m = tire.marca.trim().toLowerCase();
  const mod = tire.modelo.trim().toLowerCase();
  const d = tire.dimensiones.replace(/[\s\/-]/g, '').toLowerCase();
  return `desc:${m}_${mod}_${d}`;
};

export const extractContextualData = (text: any) => {
  if (text == null) return { brand: '', model: '', dimension: '', indice: '' };
  let str = String(text).trim();
  const stopWords = /\b(neumaticos?|neumáticos?|cubiertas?|llantas?|gomas?|oferta|promo|promoci[oó]n|juego|kit)\b/gi;
  str = str.replace(stopWords, ' ').replace(/\s+/g, ' ').trim();

  const dimMatch = extractTireDimensionFromText(str);
  let dimension = '';
  if (dimMatch) {
    dimension = dimMatch.dimension;
    str = dimMatch.cleanText;
  }

  const indexMatch = str.match(/\b(\d{2,3}(?:\/\d{2,3})?[A-Z]{1,2})\b/i);
  let indice = '';
  if (indexMatch && !/^(?:XL|RF|TL|TT|AT|MT|HT|HP|PC)$/i.test(indexMatch[1])) {
    indice = indexMatch[1].toUpperCase();
    str = str.replace(indexMatch[0], ' ').replace(/\s+/g, ' ').trim();
  }

  str = str.replace(/\b\d+\s*PR\b/gi, ' ').replace(/\b(?:XL|RF|REINF)\b/gi, ' ').replace(/\s+/g, ' ').trim();

  let brand = '';
  const knownMatch = detectBrandInText(str);
  if (knownMatch) {
    brand = knownMatch.brand;
    str = knownMatch.cleanText;
  }

  const model = str.trim().toUpperCase();

  return { brand, model, dimension, indice };
};

// Execute import based on user's chosen mode: 'replace', 'merge', or 'sum_stock'
// Preserves multi-price Truck variants within the same import batch AND preserves existing branch stock on price-only sheets
export const applyImportMode = (
  currentTires: Tire[],
  importedTires: Tire[],
  mode: ImportMode,
  similarDecisions?: Record<string, 'merge' | 'new'>,
  customMatchedTires?: Record<string, Tire>
): {
  updatedTires: Tire[];
  addedCount: number;
  updatedCount: number;
  summedUnits: number;
  unmatchedTires: Tire[];
  matchedDetails?: Array<{
    imported: Tire;
    matchedWith: Tire;
    score: number;
    reason: string;
    stockAdded: number;
  }>;
} => {
  const resultList: Tire[] = currentTires.map((t) => ({ ...t }));
  const preExistingCount = currentTires.length;
  const matchedExistingIndices = new Set<number>();

  const matchedDetails: Array<{
    imported: Tire;
    matchedWith: Tire;
    score: number;
    reason: string;
    stockAdded: number;
  }> = [];

  let addedCount = 0;
  let updatedCount = 0;
  let summedUnits = 0;
  const unmatchedList: Tire[] = [];

  const mergeExt = (ex: Tire, imp: Tire): ExtendedPaymentPrices | undefined => {
    if (!ex.extendedPrices && !imp.extendedPrices) return undefined;
    return {
      ...(ex.extendedPrices || {}),
      ...(imp.extendedPrices || {}),
      pampaTotals: {
        ...(ex.extendedPrices?.pampaTotals || {}),
        ...(imp.extendedPrices?.pampaTotals || {}),
      },
      bnaTotals: {
        ...(ex.extendedPrices?.bnaTotals || {}),
        ...(imp.extendedPrices?.bnaTotals || {}),
      },
      bnaCuotas: {
        ...(ex.extendedPrices?.bnaCuotas || {}),
        ...(imp.extendedPrices?.bnaCuotas || {}),
      },
      cheques: {
        ...(ex.extendedPrices?.cheques || {}),
        ...(imp.extendedPrices?.cheques || {}),
      },
    };
  };

  importedTires.forEach((imp) => {
    const impSeg = inferTireSegment(imp);
    const userDecision = similarDecisions?.[imp.id];
    if (userDecision === 'new') {
      resultList.push({ ...imp, segmento: impSeg });
      addedCount++;
      return;
    }

    // Only match against PRE-EXISTING catalog snapshot so multi-price rows in the same Excel batch NEVER collapse into one another!
    const existingCatalogView = resultList.slice(0, preExistingCount);

    let matchRes;
    const customTire = customMatchedTires?.[imp.id];
    if (customTire) {
      matchRes = {
        matchedTire: customTire,
        score: 1.0,
        matchReason: 'Seleccionado manualmente por el usuario',
        matchType: 'exact_spec' as const,
      };
    } else {
      const candidatePool = existingCatalogView.filter((cat, idx) => {
        if (inferTireSegment(cat) !== impSeg) return false;
        // If an existing truck tire was already updated in this batch and new item has a different Contado price -> keep separate variant!
        if (
          impSeg === 'camion' &&
          matchedExistingIndices.has(idx) &&
          Math.abs((imp.precioContado || 0) - (cat.precioContado || 0)) > 1
        ) {
          return false;
        }
        return true;
      });
      matchRes = findBestTireMatch(imp, candidatePool);
    }

    if (matchRes.matchedTire && matchRes.score >= 0.75) {
      const targetIndex = resultList.findIndex((t) => t.id === matchRes.matchedTire!.id);
      if (targetIndex >= 0 && targetIndex < preExistingCount) {
        const existing = resultList[targetIndex];
        // If truck item in catalog has a clearly different price without matching CAI in 'replace'/'merge', keep distinct if already matched or keep price variants
        if (
          impSeg === 'camion' &&
          matchedExistingIndices.has(targetIndex) &&
          Math.abs((imp.precioContado || 0) - (existing.precioContado || 0)) > 1
        ) {
          resultList.push({ ...imp, segmento: impSeg });
          addedCount++;
          unmatchedList.push({ ...imp, segmento: impSeg });
          return;
        }

        matchedExistingIndices.add(targetIndex);
        updatedCount++;

        const impLocal = imp.stockLocal !== undefined ? imp.stockLocal : 0;
        const impSR = imp.stockSantaRosa !== undefined ? imp.stockSantaRosa : 0;
        const impAm = imp.stockAmerica !== undefined ? imp.stockAmerica : 0;
        const stockDelta = imp.stock !== undefined ? imp.stock : impLocal + impSR + impAm;
        const hasImpStock = impLocal > 0 || impSR > 0 || impAm > 0 || (imp.stock !== undefined && imp.stock > 0);
        const mergedExtended = mergeExt(existing, imp);

        if (mode === 'sum_stock') {
          summedUnits += stockDelta;
          const newLocal = (existing.stockLocal || 0) + impLocal;
          const newSR = (existing.stockSantaRosa || 0) + impSR;
          const newAm = (existing.stockAmerica || 0) + impAm;

          resultList[targetIndex] = {
            ...existing,
            marca: existing.marca || imp.marca,
            modelo: existing.modelo || imp.modelo,
            dimensiones: existing.dimensiones || imp.dimensiones,
            rodado: existing.rodado || imp.rodado,
            categoria: impSeg === 'camion' ? 'Camión' : (existing.categoria || imp.categoria),
            segmento: impSeg,
            indice: imp.indice || existing.indice,
            precioContado: imp.precioContado > 0 ? imp.precioContado : existing.precioContado,
            precioMayorista: imp.precioMayorista && imp.precioMayorista > 0 ? imp.precioMayorista : existing.precioMayorista,
            precioReferenciaIva: imp.precioReferenciaIva || existing.precioReferenciaIva,
            precioCuota4: imp.precioCuota4 > 0 ? imp.precioCuota4 : existing.precioCuota4,
            precioCuota20: imp.precioCuota20 > 0 ? imp.precioCuota20 : existing.precioCuota20,
            precioMenonita: imp.precioMenonita && imp.precioMenonita > 0 ? imp.precioMenonita : existing.precioMenonita,
            precioMenonita2: imp.precioMenonita2 && imp.precioMenonita2 > 0 ? imp.precioMenonita2 : existing.precioMenonita2,
            precioCuotaBNA3: imp.precioCuotaBNA3 && imp.precioCuotaBNA3 > 0 ? imp.precioCuotaBNA3 : existing.precioCuotaBNA3,
            precioCuotaBNA6: imp.precioCuotaBNA6 && imp.precioCuotaBNA6 > 0 ? imp.precioCuotaBNA6 : existing.precioCuotaBNA6,
            precioCuotaBNA12: imp.precioCuotaBNA12 && imp.precioCuotaBNA12 > 0 ? imp.precioCuotaBNA12 : existing.precioCuotaBNA12,
            precioCheque30: imp.precioCheque30 && imp.precioCheque30 > 0 ? imp.precioCheque30 : existing.precioCheque30,
            precioCheque60: imp.precioCheque60 && imp.precioCheque60 > 0 ? imp.precioCheque60 : existing.precioCheque60,
            precioCheque90: imp.precioCheque90 && imp.precioCheque90 > 0 ? imp.precioCheque90 : existing.precioCheque90,
            precioCheque120: imp.precioCheque120 && imp.precioCheque120 > 0 ? imp.precioCheque120 : existing.precioCheque120,
            extendedPrices: mergedExtended,
            stockLocal: newLocal,
            stockSantaRosa: newSR,
            stockAmerica: newAm,
            stock: newLocal + newSR + newAm,
            codigo: existing.codigo || imp.codigo,
            descripcion: imp.descripcion || existing.descripcion,
          };

          matchedDetails.push({
            imported: imp,
            matchedWith: existing,
            score: matchRes.score,
            reason: matchRes.matchReason,
            stockAdded: stockDelta,
          });
        } else if (mode === 'replace') {
          const finalLocal = hasImpStock ? impLocal : (existing.stockLocal || 0);
          const finalSR = hasImpStock ? impSR : (existing.stockSantaRosa || 0);
          const finalAm = hasImpStock ? impAm : (existing.stockAmerica || 0);
          const finalTotal = hasImpStock ? stockDelta : (existing.stock ?? (finalLocal + finalSR + finalAm));

          resultList[targetIndex] = {
            ...existing,
            marca: imp.marca || existing.marca,
            modelo: imp.modelo || existing.modelo,
            dimensiones: imp.dimensiones || existing.dimensiones,
            rodado: imp.rodado || existing.rodado,
            categoria: impSeg === 'camion' ? 'Camión' : (imp.categoria || existing.categoria),
            segmento: impSeg,
            indice: imp.indice || existing.indice,
            codigo: imp.codigo || existing.codigo,
            descripcion: imp.descripcion || existing.descripcion,
            precioContado: imp.precioContado,
            precioMayorista: imp.precioMayorista !== undefined ? imp.precioMayorista : existing.precioMayorista,
            precioReferenciaIva: imp.precioReferenciaIva ?? existing.precioReferenciaIva,
            precioCuota4: imp.precioCuota4,
            precioCuota20: imp.precioCuota20,
            precioMenonita: imp.precioMenonita ?? existing.precioMenonita,
            precioMenonita2: imp.precioMenonita2 ?? existing.precioMenonita2,
            precioCuotaBNA3: imp.precioCuotaBNA3 ?? existing.precioCuotaBNA3,
            precioCuotaBNA6: imp.precioCuotaBNA6 ?? existing.precioCuotaBNA6,
            precioCuotaBNA12: imp.precioCuotaBNA12 ?? existing.precioCuotaBNA12,
            precioCheque30: imp.precioCheque30 ?? existing.precioCheque30,
            precioCheque60: imp.precioCheque60 ?? existing.precioCheque60,
            precioCheque90: imp.precioCheque90 ?? existing.precioCheque90,
            precioCheque120: imp.precioCheque120 ?? existing.precioCheque120,
            extendedPrices: mergedExtended,
            stockLocal: finalLocal,
            stockSantaRosa: finalSR,
            stockAmerica: finalAm,
            stock: finalTotal,
          };

          matchedDetails.push({
            imported: imp,
            matchedWith: existing,
            score: matchRes.score,
            reason: matchRes.matchReason,
            stockAdded: 0,
          });
        } else {
          // mode === 'merge': keep existing branch stock intact if price-only Excel
          const finalLocal = hasImpStock ? impLocal : (existing.stockLocal || 0);
          const finalSR = hasImpStock ? impSR : (existing.stockSantaRosa || 0);
          const finalAm = hasImpStock ? impAm : (existing.stockAmerica || 0);
          const finalTotal = hasImpStock ? stockDelta : (existing.stock ?? (finalLocal + finalSR + finalAm));

          resultList[targetIndex] = {
            ...existing,
            marca: existing.marca || imp.marca,
            modelo: existing.modelo || imp.modelo,
            dimensiones: existing.dimensiones || imp.dimensiones,
            rodado: existing.rodado || imp.rodado,
            categoria: impSeg === 'camion' ? 'Camión' : (existing.categoria || imp.categoria),
            segmento: impSeg,
            indice: imp.indice || existing.indice,
            precioContado: imp.precioContado > 0 ? imp.precioContado : existing.precioContado,
            precioMayorista: imp.precioMayorista && imp.precioMayorista > 0 ? imp.precioMayorista : existing.precioMayorista,
            precioReferenciaIva: imp.precioReferenciaIva || existing.precioReferenciaIva,
            precioCuota4: imp.precioCuota4 > 0 ? imp.precioCuota4 : existing.precioCuota4,
            precioCuota20: imp.precioCuota20 > 0 ? imp.precioCuota20 : existing.precioCuota20,
            precioMenonita: imp.precioMenonita && imp.precioMenonita > 0 ? imp.precioMenonita : existing.precioMenonita,
            precioMenonita2: imp.precioMenonita2 && imp.precioMenonita2 > 0 ? imp.precioMenonita2 : existing.precioMenonita2,
            precioCuotaBNA3: imp.precioCuotaBNA3 && imp.precioCuotaBNA3 > 0 ? imp.precioCuotaBNA3 : existing.precioCuotaBNA3,
            precioCuotaBNA6: imp.precioCuotaBNA6 && imp.precioCuotaBNA6 > 0 ? imp.precioCuotaBNA6 : existing.precioCuotaBNA6,
            precioCuotaBNA12: imp.precioCuotaBNA12 && imp.precioCuotaBNA12 > 0 ? imp.precioCuotaBNA12 : existing.precioCuotaBNA12,
            precioCheque30: imp.precioCheque30 && imp.precioCheque30 > 0 ? imp.precioCheque30 : existing.precioCheque30,
            precioCheque60: imp.precioCheque60 && imp.precioCheque60 > 0 ? imp.precioCheque60 : existing.precioCheque60,
            precioCheque90: imp.precioCheque90 && imp.precioCheque90 > 0 ? imp.precioCheque90 : existing.precioCheque90,
            precioCheque120: imp.precioCheque120 && imp.precioCheque120 > 0 ? imp.precioCheque120 : existing.precioCheque120,
            extendedPrices: mergedExtended,
            stockLocal: finalLocal,
            stockSantaRosa: finalSR,
            stockAmerica: finalAm,
            stock: finalTotal,
            codigo: existing.codigo || imp.codigo,
            descripcion: imp.descripcion || existing.descripcion,
          };

          matchedDetails.push({
            imported: imp,
            matchedWith: existing,
            score: matchRes.score,
            reason: matchRes.matchReason,
            stockAdded: stockDelta,
          });
        }
      }
    } else {
      resultList.push({ ...imp, segmento: impSeg });
      addedCount++;
      unmatchedList.push({ ...imp, segmento: impSeg });
    }
  });

  return {
    updatedTires: resultList,
    addedCount,
    updatedCount,
    summedUnits,
    unmatchedTires: unmatchedList,
    matchedDetails,
  };
};

// Download a formatted sample Excel template that matches the preconfigured cells perfectly
export const downloadSampleExcelTemplate = () => {
  const sampleData = [
    {
      Marca: 'Michelin',
      Modelo: 'Primacy 4+',
      Medida: '205/55 R16',
      Rodado: 'R16',
      Categoria: 'Auto',
      Indice: '91V',
      'Precio Contado': 295000,
      '4 Cuotas': 84800,
      '20 Cuotas': 22100,
      Stock: 24,
      Codigo: 'MICH-PRI4-2055516',
      Observaciones: 'Frenado en mojado y durabilidad',
    },
    {
      Marca: 'BFGoodrich',
      Modelo: 'All-Terrain T/A KO2',
      Medida: '265/70 R16',
      Rodado: 'R16',
      Categoria: 'SUV / 4x4',
      Indice: '121S',
      'Precio Contado': 495000,
      '4 Cuotas': 142300,
      '20 Cuotas': 37125,
      Stock: 16,
      Codigo: 'BFG-KO2-2657016',
      Observaciones: 'Máxima tracción todoterreno',
    },
    {
      Marca: 'Zmax',
      Modelo: 'Landgair A/T',
      Medida: '245/70 R16',
      Rodado: 'R16',
      Categoria: 'SUV / 4x4',
      Indice: '111T',
      'Precio Contado': 249000,
      '4 Cuotas': 71590,
      '20 Cuotas': 18675,
      Stock: 20,
      Codigo: 'ZMAX-LAND-2457016',
      Observaciones: 'Excelente relación precio/rendimiento',
    },
  ];

  const wb = createCompatibleWorkbook({
    title: 'Plantilla Stock Neumáticos',
    subject: 'Plantilla de carga de catálogo y precios',
  });
  const ws = buildCompatibleSheetFromJson(sampleData, {
    colWidths: [14, 22, 16, 10, 14, 10, 16, 14, 14, 10, 20, 30],
  });
  appendCompatibleSheet(wb, ws, 'Stock Neumáticos');
  downloadCompatibleWorkbook(wb, 'Plantilla_Stock_Neumaticos.xlsx');
};

// Export actual current tires catalog to an authentic .xlsx workbook
export const exportCatalogToXlsx = (tires: Tire[], filename?: string) => {
  const mapRow = (t: Tire) => {
    const ext = t.extendedPrices || {};
    const seg = t.segmento || inferTireSegment(t);
    const ch = ext.cheques || {};
    const bnaC = ext.bnaCuotas || {};
    const bnaT = ext.bnaTotals || {};
    return {
      Segmento: seg === 'camion' ? 'Camión' : 'Calle',
      Marca: t.marca,
      Modelo: t.modelo,
      Medida: t.dimensiones,
      Rodado: t.rodado,
      Categoria: t.categoria,
      Indice: t.indice,
      Tecno: ext.tecno || '',
      Traccion: ext.traccion || '',
      'Precio Contado': t.precioContado || 0,
      'Ref. Base c/IVA': t.precioReferenciaIva || ext.referenciaIva || 0,
      'Precio Mayorista': t.precioMayorista || 0,
      'Menonita Lista 1': t.precioMenonita || ext.menonita1 || 0,
      'Menonita Lista 2': t.precioMenonita2 || ext.menonita2 || 0,
      'Pampa 4c (Cuota)': t.precioCuota4 || (ext.pampaTotals?.c4 ? Math.round(ext.pampaTotals.c4 / 4) : 0),
      'Pampa 4c (Total)': ext.pampaTotals?.c4 || (t.precioCuota4 ? t.precioCuota4 * 4 : 0),
      'Pampa 20c (Cuota)': t.precioCuota20 || (ext.pampaTotals?.c20 ? Math.round(ext.pampaTotals.c20 / 20) : 0),
      'Pampa 20c (Total)': ext.pampaTotals?.c20 || (t.precioCuota20 ? t.precioCuota20 * 20 : 0),
      'BNA 3c (Cuota)': t.precioCuotaBNA3 || bnaC[3] || 0,
      'BNA 3c (Total)': bnaT[3] || ((t.precioCuotaBNA3 || bnaC[3]) ? (t.precioCuotaBNA3 || bnaC[3]) * 3 : 0),
      'BNA 6c (Cuota)': t.precioCuotaBNA6 || bnaC[6] || 0,
      'BNA 6c (Total)': bnaT[6] || ((t.precioCuotaBNA6 || bnaC[6]) ? (t.precioCuotaBNA6 || bnaC[6]) * 6 : 0),
      'BNA 9c (Cuota)': bnaC[9] || 0,
      'BNA 9c (Total)': bnaT[9] || 0,
      'BNA 12c (Cuota)': t.precioCuotaBNA12 || bnaC[12] || 0,
      'BNA 12c (Total)': bnaT[12] || ((t.precioCuotaBNA12 || bnaC[12]) ? (t.precioCuotaBNA12 || bnaC[12]) * 12 : 0),
      'BNA 15c (Cuota)': bnaC[15] || 0,
      'BNA 15c (Total)': bnaT[15] || 0,
      'BNA 18c (Cuota)': bnaC[18] || 0,
      'BNA 18c (Total)': bnaT[18] || 0,
      'BNA 20c (Cuota)': bnaC[20] || 0,
      'BNA 20c (Total)': bnaT[20] || 0,
      'Cheque 15/30': ch['15/30'] || 0,
      'Cheque 0/30': t.precioCheque30 || ch['0/30'] || ch['30d'] || 0,
      'Cheque 0/60': t.precioCheque60 || ch['0/60'] || ch['60d'] || 0,
      'Cheque 0/90': t.precioCheque90 || ch['0/90'] || ch['90d'] || 0,
      'Cheque 0/120': t.precioCheque120 || ch['0/120'] || ch['120d'] || 0,
      'Cheque 0/150': ch['0/150'] || 0,
      'Cheque 0/180': ch['0/180'] || 0,
      'Cheque 0/210': ch['0/210'] || 0,
      'Cheque 0/240': ch['0/240'] || 0,
      'Cheque 0/270': ch['0/270'] || 0,
      'Cheque 0/300': ch['0/300'] || 0,
      '10 Pagos 0/300 (Total)': ext.cheque10Total || 0,
      '10 Pagos (Cuota)': ext.cheque10Cuota || 0,
      '12 Valores (Cuota)': ext.cheque12Cuota || 0,
      '12 Valores (Total)': ext.cheque12Total || 0,
      'Stock Local': t.stockLocal ?? 0,
      'Stock Santa Rosa': t.stockSantaRosa ?? 0,
      'Stock América': t.stockAmerica ?? 0,
      'Stock Total': t.stock,
      Codigo: t.codigo || '',
      Origen: t.origen || '',
      Descripcion: t.descripcion || '',
    };
  };

  const calleTires = tires.filter((t) => (t.segmento || inferTireSegment(t)) === 'calle');
  const camionTires = tires.filter((t) => (t.segmento || inferTireSegment(t)) === 'camion');

  const wb = createCompatibleWorkbook({
    title: 'Catálogo Cotta Neumáticos',
    subject: 'Lista completa de precios, financiación y stock',
  });
  const wsAll = buildCompatibleSheetFromJson(tires.map(mapRow));
  appendCompatibleSheet(wb, wsAll, 'Catálogo Completo');

  if (calleTires.length > 0) {
    const wsCalle = buildCompatibleSheetFromJson(calleTires.map(mapRow));
    appendCompatibleSheet(wb, wsCalle, 'Neumáticos Calle');
  }
  if (camionTires.length > 0) {
    const wsCamion = buildCompatibleSheetFromJson(camionTires.map(mapRow));
    appendCompatibleSheet(wb, wsCamion, 'Neumáticos Camión');
  }

  const dateStr = new Date().toISOString().slice(0, 10);
  downloadCompatibleWorkbook(wb, filename || `Catalogo_Cotta_Neumaticos_${dateStr}.xlsx`);
};


// Export ONLY tires that have positive stock (excludes any item where stock <= 0)
export const exportStockToXlsx = (
  tires: Tire[],
  filename?: string,
  targetBranch: 'all' | 'local' | 'santaRosa' | 'america' = 'all'
) => {
  const dateStr = new Date().toLocaleDateString('es-AR');
  const dateFile = new Date().toISOString().slice(0, 10);
  
  const wb = createCompatibleWorkbook({
    title: 'Stock Neumáticos - Cotta',
    subject: 'Reporte de stock disponible por sucursal',
  });

  // Filter 1: Strictly exclude any tire with stock <= 0 overall
  const tiresWithStock = tires.filter((t) => (t.stock || 0) > 0);
  const hasAnyMayorista = tiresWithStock.some((t) => Boolean(t.precioMayorista));

  if (targetBranch === 'all' || targetBranch === 'local') {
    // Sheet for Stock General (All branches with stock > 0)
    const generalHeaders = [
      'Segmento',
      'Marca',
      'Modelo',
      'Medida',
      'Rodado',
      'Stock Local',
      'Stock Santa Rosa',
      'Stock América',
      'Stock Total',
      'Precio Contado',
      ...(hasAnyMayorista ? ['Precio Mayorista'] : []),
      'Codigo',
    ];
    const generalData = tiresWithStock.map((t) => ({
      Segmento: (t.segmento || inferTireSegment(t)) === 'camion' ? 'Camión' : 'Calle',
      Marca: t.marca,
      Modelo: t.modelo,
      Medida: t.dimensiones,
      Rodado: t.rodado,
      'Stock Local': t.stockLocal ?? 0,
      'Stock Santa Rosa': t.stockSantaRosa ?? 0,
      'Stock América': t.stockAmerica ?? 0,
      'Stock Total': t.stock || 0,
      'Precio Contado': t.precioContado || 0,
      ...(hasAnyMayorista ? { 'Precio Mayorista': t.precioMayorista || 0 } : {}),
      Codigo: t.codigo || '',
    }));

    if (generalData.length > 0) {
      const wsGeneral = buildCompatibleSheetFromJson(generalData, {
        headers: generalHeaders,
        colWidths: hasAnyMayorista
          ? [12, 16, 24, 16, 10, 14, 16, 14, 14, 16, 16, 20]
          : [12, 16, 24, 16, 10, 14, 16, 14, 14, 16, 20],
      });
      appendCompatibleSheet(wb, wsGeneral, 'Stock General');
    }
  }

  // Branch breakdown sheets (ONLY includes tires with quantity > 0 in each specific location)
  const locations = [
    { key: 'stockLocal', title: 'STOCK EN LOCAL (CASA CENTRAL)', sheetName: 'Stock Local', branchId: 'local' },
    { key: 'stockSantaRosa', title: 'STOCK EN SANTA ROSA', sheetName: 'Stock Santa Rosa', branchId: 'santaRosa' },
    { key: 'stockAmerica', title: 'STOCK EN AMÉRICA', sheetName: 'Stock América', branchId: 'america' },
  ].filter((loc) => targetBranch === 'all' || targetBranch === loc.branchId);

  locations.forEach((loc) => {
    // Only tires with positive stock in this branch
    const branchTires = tires.filter((t) => {
      const qty = (t[loc.key as keyof Tire] as number) ?? 0;
      return qty > 0;
    });

    if (branchTires.length === 0) {
      // If no tires have stock in this branch, write an informative sheet
      const wsEmpty = buildCompatibleSheetFromAoa(
        [
          [loc.title],
          ['FECHA:', dateStr],
          [],
          ['No hay neumáticos con stock registrado (> 0) en esta sucursal.'],
        ],
        { headerRowIndex: null, autoFilter: false }
      );
      appendCompatibleSheet(wb, wsEmpty, loc.sheetName);
      return;
    }

    // Group branch tires by brand
    const tiresByBrand: Record<string, Tire[]> = {};
    branchTires.forEach((t) => {
      const brand = (t.marca || 'SIN MARCA').toUpperCase().trim();
      if (!tiresByBrand[brand]) tiresByBrand[brand] = [];
      tiresByBrand[brand].push(t);
    });

    const aoa: unknown[][] = [];

    // Header section
    aoa.push([loc.title]); // A1
    aoa.push(['FECHA DE EXPORTACIÓN:', dateStr]); // A2
    aoa.push(['TOTAL UNIDADES CON STOCK:', branchTires.reduce((sum, t) => sum + ((t[loc.key as keyof Tire] as number) ?? 0), 0)]); // A3
    aoa.push([]); // A4
    aoa.push(['MARCA', 'MEDIDA', 'MODELO / GAMA', 'STOCK DISPONIBLE', 'PRECIO CONTADO']); // A5

    // Data section sorted by brand
    const brands = Object.keys(tiresByBrand).sort();
    brands.forEach((brand, index) => {
      const brandList = tiresByBrand[brand];
      brandList.forEach((t) => {
        const qty = (t[loc.key as keyof Tire] as number) ?? 0;
        aoa.push([
          t.marca || '',
          t.dimensiones || '',
          t.modelo || '',
          qty,
          t.precioContado || 0,
        ]);
      });
      // Separator row after brand group
      if (index < brands.length - 1) {
        aoa.push([]);
      }
    });

    const ws = buildCompatibleSheetFromAoa(aoa, {
      headerRowIndex: 4,
      colWidths: [18, 16, 24, 18, 16],
      autoFilter: false,
    });

    appendCompatibleSheet(wb, ws, loc.sheetName);
  });

  const branchSuffix = targetBranch === 'all' ? 'Completo' : targetBranch === 'local' ? 'Local' : targetBranch === 'santaRosa' ? 'SantaRosa' : 'America';
  downloadCompatibleWorkbook(wb, filename || `Stock_Neumaticos_${branchSuffix}_${dateFile}.xlsx`);
};

// Export list of tires with ZERO stock for purchasing / replenishment orders
export const exportZeroStockToXlsx = (tires: Tire[], filename?: string) => {
  const zeroStockTires = tires.filter((t) => {
    const total = t.stock ?? ((t.stockLocal || 0) + (t.stockSantaRosa || 0) + (t.stockAmerica || 0));
    return total <= 0;
  });

  const hasAnyMayorista = zeroStockTires.some((t) => Boolean(t.precioMayorista));
  const data = zeroStockTires.map((t) => ({
    Marca: t.marca || '',
    Medida: t.dimensiones || '',
    Modelo: t.modelo || '',
    Rodado: t.rodado || '',
    'Precio Contado Ref': t.precioContado || 0,
    ...(hasAnyMayorista ? { 'Precio Mayorista Ref': t.precioMayorista || 0 } : {}),
    Codigo: t.codigo || '',
    'Stock Actual': 0,
    'Sugerencia Pedido': '',
  }));

  const wb = createCompatibleWorkbook({
    title: 'Reposición Sin Stock - Cotta',
    subject: 'Listado de neumáticos sin stock para reposición',
  });
  const headers = [
    'Marca',
    'Medida',
    'Modelo',
    'Rodado',
    'Precio Contado Ref',
    ...(hasAnyMayorista ? ['Precio Mayorista Ref'] : []),
    'Codigo',
    'Stock Actual',
    'Sugerencia Pedido',
  ];
  const ws = buildCompatibleSheetFromJson(
    data.length > 0 ? data : [{ Mensaje: 'No hay neumáticos sin stock actualmente.' }],
    {
      headers: data.length > 0 ? headers : ['Mensaje'],
      colWidths: data.length > 0
        ? hasAnyMayorista
          ? [16, 16, 24, 10, 18, 18, 20, 14, 20]
          : [16, 16, 24, 10, 18, 20, 14, 20]
        : [48],
    }
  );
  appendCompatibleSheet(wb, ws, 'Sin Stock (Reposición)');

  const dateFile = new Date().toISOString().slice(0, 10);
  downloadCompatibleWorkbook(wb, filename || `Reposicion_Sin_Stock_${dateFile}.xlsx`);
};

// Export full valuation report (quantity * unit price by branch and overall)
export const exportValuationReportToXlsx = (tires: Tire[], filename?: string) => {
  let grandTotalUnits = 0;
  let grandTotalValuation = 0;

  const data = tires.map((t) => {
    const loc = t.stockLocal || 0;
    const sr = t.stockSantaRosa || 0;
    const am = t.stockAmerica || 0;
    const totalQty = t.stock ?? (loc + sr + am);
    const price = t.precioContado || 0;
    const valTotal = totalQty * price;

    grandTotalUnits += totalQty;
    grandTotalValuation += valTotal;

    return {
      Marca: t.marca || '',
      Medida: t.dimensiones || '',
      Modelo: t.modelo || '',
      'Stock Local': loc,
      'Stock Santa Rosa': sr,
      'Stock América': am,
      'Stock Total': totalQty,
      'Precio Unitario Contado': price,
      'Valuación Total ($)': valTotal,
    };
  });

  const wb = createCompatibleWorkbook({
    title: 'Balance Inventario Valuado',
    subject: 'Valuación total de stock por sucursal',
  });
  const ws = buildCompatibleSheetFromJson(data, {
    colWidths: [16, 16, 24, 14, 16, 14, 14, 22, 22],
    autoFilter: false,
  });

  // Append summary row at the end
  XLSX.utils.sheet_add_aoa(
    ws,
    [
      [],
      [
        'TOTALES GENERALES',
        '',
        '',
        '',
        '',
        '',
        grandTotalUnits,
        'VALUACIÓN TOTAL:',
        grandTotalValuation,
      ],
    ],
    { origin: -1 }
  );

  // Re-apply formatting & column widths so the appended totals row is formatted cleanly
  applySheetCompatibility(ws, {
    headerRowIndex: 0,
    colWidths: [16, 16, 24, 14, 16, 14, 14, 22, 22],
    autoFilter: false,
  });

  appendCompatibleSheet(wb, ws, 'Balance Inventario Valuado');

  const dateFile = new Date().toISOString().slice(0, 10);
  downloadCompatibleWorkbook(wb, filename || `Balance_Inventario_Valuado_${dateFile}.xlsx`);
};

// Download clean stock inventory counting sheet template
export const downloadStockInventoryTemplate = () => {
  const sampleStockRows = [
    {
      Marca: 'Michelin',
      Modelo: 'Primacy 4+',
      Medida: '205/55 R16',
      'Stock Local': 10,
      'Stock Santa Rosa': 8,
      'Stock América': 6,
      'Precio Contado': 295000,
      Codigo: 'MICH-PRI4-2055516',
    },
    {
      Marca: 'Pirelli',
      Modelo: 'Cinturato P7',
      Medida: '205/55 R16',
      'Stock Local': 12,
      'Stock Santa Rosa': 4,
      'Stock América': 8,
      'Precio Contado': 265000,
      Codigo: 'PIR-P7-2055516',
    },
    {
      Marca: 'Bridgestone',
      Modelo: 'Dueler A/T D697',
      Medida: '265/65 R17',
      'Stock Local': 6,
      'Stock Santa Rosa': 4,
      'Stock América': 2,
      'Precio Contado': 420000,
      Codigo: 'BRDG-D697-2656517',
    },
  ];

  const wb = createCompatibleWorkbook({
    title: 'Plantilla Carga de Stock',
    subject: 'Planilla de conteo y actualización de stock',
  });
  const ws = buildCompatibleSheetFromJson(sampleStockRows, {
    colWidths: [16, 24, 16, 14, 16, 14, 18, 22],
  });
  appendCompatibleSheet(wb, ws, 'Carga de Stock');

  downloadCompatibleWorkbook(wb, 'Plantilla_Carga_Stock_Cotta.xlsx');
};

