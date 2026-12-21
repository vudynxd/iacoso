import * as XLSX from 'xlsx';

export interface CompatibleWorkbookOptions {
  title?: string;
  subject?: string;
  author?: string;
  company?: string;
  bookType?: 'xlsx' | 'biff8';
}

export interface SheetFormatOptions {
  headers?: string[];
  minColWidth?: number;
  maxColWidth?: number;
  /** 0-based row index that contains column headers (defaults to 0). Pass null to skip autofilter. */
  headerRowIndex?: number | null;
  /** Optional explicit width overrides aligned by 0-based column index. */
  colWidths?: number[];
  /** Optional set of column names (case-insensitive) that should always be stored as text ('@'). */
  forceTextColumns?: string[];
  /** Optional set of column names (case-insensitive) that are integer counts ('#,##0'). */
  integerColumns?: string[];
  /** Optional set of column names (case-insensitive) that are currency/decimal amounts. */
  currencyColumns?: string[];
  /** Enable sheet AutoFilter when a header row is present (defaults to true). */
  autoFilter?: boolean;
}

const XLSX_MIME =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const XLS_MIME = 'application/vnd.ms-excel';

const EXCEL_MAX_CELL_TEXT = 32767;
const EXCEL_MAX_SHEET_NAME = 31;

// Strip characters forbidden in XML 1.0 (which trigger "unreadable content" errors in Excel/LibreOffice)
// eslint-disable-next-line no-control-regex
const ILLEGAL_XML_CHARS_RE = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g;

// Forbidden characters in Excel worksheet tab names: \ / ? * [ ] :
const FORBIDDEN_SHEET_CHARS_RE = /[\\/?*[\]:]/g;

// Forbidden characters in cross-platform download filenames
// eslint-disable-next-line no-control-regex
const FORBIDDEN_FILENAME_CHARS_RE = /[<>:"/\\|?*\x00-\x1F]/g;

const DEFAULT_TEXT_COLUMN_PATTERNS = [
  'cuit',
  'cuil',
  'dni',
  'teléfono',
  'telefono',
  'celular',
  'codigo',
  'código',
  'sku',
  'comprobante',
  'medida',
  'dimensiones',
  'rodado',
  'indice',
  'índice',
  'fecha',
  'hora',
  'período',
  'periodo',
  'nro. cheque',
  'nro cheque',
  'numero cheque',
  'número cheque',
  'cheque n°',
  'cheque nro',
  'patente',
  'tecno',
  'traccion',
  'tracción',
];

const DEFAULT_INTEGER_COLUMN_PATTERNS = [
  'stock',
  'unidades',
  'cant.',
  'cantidad',
  'días',
  'dias',
  'situación',
  'situacion',
  'atraso',
  'pedido',
  'disponible',
];

const DEFAULT_CURRENCY_COLUMN_PATTERNS = [
  'precio',
  'subtotal',
  'descuento',
  'recargo',
  'total',
  'valuación',
  'valuacion',
  'monto',
  'cuota',
  'pampa',
  'bna',
  'cheque 0/',
  'cheque 15/',
  'menonita',
  'ref.',
  'pagos',
  'valores',
  '($)',
  'miles $',
];

export function sanitizeExcelText(value: string): string {
  const cleaned = value.replace(ILLEGAL_XML_CHARS_RE, '');
  if (cleaned.length > EXCEL_MAX_CELL_TEXT) {
    return cleaned.slice(0, EXCEL_MAX_CELL_TEXT);
  }
  return cleaned;
}

export function sanitizeSheetName(rawName: string, existingNames: Set<string>): string {
  let name = sanitizeExcelText(rawName || 'Hoja')
    .replace(FORBIDDEN_SHEET_CHARS_RE, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Excel forbids leading or trailing single quotes in sheet names
  name = name.replace(/^'+|'+$/g, '').trim();
  if (!name) name = 'Hoja';

  if (name.length > EXCEL_MAX_SHEET_NAME) {
    name = name.slice(0, EXCEL_MAX_SHEET_NAME).replace(/'+$/g, '').trim() || 'Hoja';
  }

  let candidate = name;
  let counter = 2;
  while (existingNames.has(candidate.toLowerCase())) {
    const suffix = ` (${counter})`;
    const maxBase = Math.max(1, EXCEL_MAX_SHEET_NAME - suffix.length);
    candidate = `${name.slice(0, maxBase).trim()}${suffix}`;
    counter++;
  }

  existingNames.add(candidate.toLowerCase());
  return candidate;
}

export function sanitizeDownloadFilename(
  rawFilename: string,
  ext: 'xlsx' | 'xls' = 'xlsx'
): string {
  let name = (rawFilename || `Exportacion.${ext}`)
    .replace(FORBIDDEN_FILENAME_CHARS_RE, '_')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .trim();

  const lower = name.toLowerCase();
  if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) {
    name = name.slice(0, name.lastIndexOf('.'));
  }
  if (!name) name = 'Exportacion';
  return `${name}.${ext}`;
}

function matchesAnyPattern(header: string, patterns: string[]): boolean {
  const h = header.toLowerCase().trim();
  return patterns.some((p) => h.includes(p.toLowerCase()));
}

function normalizeCellValue(val: unknown, forceText: boolean): string | number | boolean {
  if (val === null || val === undefined) return '';
  if (typeof val === 'number') {
    if (!Number.isFinite(val)) return '';
    return forceText ? String(val) : val;
  }
  if (typeof val === 'boolean') return val;
  if (val instanceof Date) {
    if (Number.isNaN(val.getTime())) return '';
    const dd = String(val.getDate()).padStart(2, '0');
    const mm = String(val.getMonth() + 1).padStart(2, '0');
    const yyyy = val.getFullYear();
    return `${dd}/${mm}/${yyyy}`;
  }
  return sanitizeExcelText(String(val));
}

function getHeaderRowValues(ws: XLSX.WorkSheet, headerRowIndex: number): Map<number, string> {
  const headers = new Map<number, string>();
  const ref = ws['!ref'];
  if (!ref) return headers;
  const range = XLSX.utils.decode_range(ref);
  if (headerRowIndex < range.s.r || headerRowIndex > range.e.r) return headers;
  for (let c = range.s.c; c <= range.e.c; c++) {
    const addr = XLSX.utils.encode_cell({ r: headerRowIndex, c });
    const cell = ws[addr];
    if (cell && cell.v !== undefined && cell.v !== null) {
      headers.set(c, String(cell.v));
    }
  }
  return headers;
}

/**
 * Normalizes a worksheet for maximum compatibility across Excel 2007-365,
 * Excel 97-2003 (BIFF8), LibreOffice Calc, Google Sheets, Apple Numbers, and WPS Office:
 * - Strips XML-illegal control characters and clamps text length to 32,767 chars
 * - Replaces NaN / Infinity / undefined with empty cells
 * - Forces text format ('@') on identifier columns (CUIT, DNI, phone, codes, dimensions)
 * - Applies invariant standard Excel number formats ('#,##0' / '#,##0.00') to numeric columns
 * - Computes safe column widths so older Excel never displays '###'
 * - Optionally adds standard ECMA-376 AutoFilter on the header row
 */
export function applySheetCompatibility(
  ws: XLSX.WorkSheet,
  options: SheetFormatOptions = {}
): XLSX.WorkSheet {
  const ref = ws['!ref'];
  if (!ref) return ws;

  const range = XLSX.utils.decode_range(ref);
  const headerRowIndex =
    options.headerRowIndex === undefined ? 0 : options.headerRowIndex;
  const minW = options.minColWidth ?? 10;
  const maxW = options.maxColWidth ?? 56;
  const headers =
    headerRowIndex !== null ? getHeaderRowValues(ws, headerRowIndex) : new Map<number, string>();

  const textCols = new Set<number>();
  const integerCols = new Set<number>();
  const currencyCols = new Set<number>();

  headers.forEach((h, c) => {
    const explicitText =
      options.forceTextColumns && matchesAnyPattern(h, options.forceTextColumns);
    const explicitInt =
      options.integerColumns && matchesAnyPattern(h, options.integerColumns);
    const explicitCurr =
      options.currencyColumns && matchesAnyPattern(h, options.currencyColumns);

    if (explicitText) {
      textCols.add(c);
    } else if (explicitCurr) {
      currencyCols.add(c);
    } else if (explicitInt) {
      integerCols.add(c);
    } else if (matchesAnyPattern(h, DEFAULT_TEXT_COLUMN_PATTERNS)) {
      textCols.add(c);
    } else if (matchesAnyPattern(h, DEFAULT_CURRENCY_COLUMN_PATTERNS)) {
      currencyCols.add(c);
    } else if (matchesAnyPattern(h, DEFAULT_INTEGER_COLUMN_PATTERNS)) {
      integerCols.add(c);
    }
  });

  // Check if each currency/numeric column has fractional values
  const colHasDecimals = new Map<number, boolean>();
  const colMaxLen = new Map<number, number>();

  for (let r = range.s.r; r <= range.e.r; r++) {
    const isHeaderRow = headerRowIndex !== null && r === headerRowIndex;
    for (let c = range.s.c; c <= range.e.c; c++) {
      const addr = XLSX.utils.encode_cell({ r, c });
      const cell = ws[addr];
      if (!cell) continue;

      if (typeof cell.v === 'number' && !Number.isFinite(cell.v)) {
        cell.t = 's';
        cell.v = '';
        delete cell.w;
        delete cell.z;
        continue;
      }

      if (typeof cell.v === 'string') {
        const cleaned = sanitizeExcelText(cell.v);
        if (cleaned !== cell.v) {
          cell.v = cleaned;
          delete cell.w;
        }
      }

      if (!isHeaderRow && (headerRowIndex === null || r > headerRowIndex)) {
        if (textCols.has(c) && cell.v !== undefined && cell.v !== null && cell.v !== '') {
          cell.t = 's';
          cell.v = sanitizeExcelText(String(cell.v));
          cell.z = '@';
          delete cell.w;
        } else if (typeof cell.v === 'number' && !cell.f) {
          if (Math.abs(cell.v - Math.round(cell.v)) > 1e-9) {
            colHasDecimals.set(c, true);
          }
        }
      }

      // Track display width estimate
      let estLen = 0;
      if (cell.v !== undefined && cell.v !== null) {
        if (typeof cell.v === 'number') {
          estLen = Math.round(Math.abs(cell.v)).toString().length + 4;
          if (cell.v < 0) estLen += 1;
        } else {
          const s = String(cell.v);
          const longestLine = s.split(/\r?\n/).reduce((m, line) => Math.max(m, line.length), 0);
          estLen = longestLine;
        }
      }
      if (isHeaderRow) {
        estLen += 4; // room for bold label + AutoFilter dropdown arrow
      }
      if (estLen > (colMaxLen.get(c) ?? 0)) {
        colMaxLen.set(c, estLen);
      }
    }
  }

  // Second pass: apply consistent standard number formats to numeric data cells
  for (let r = range.s.r; r <= range.e.r; r++) {
    if (headerRowIndex !== null && r <= headerRowIndex) continue;
    for (let c = range.s.c; c <= range.e.c; c++) {
      const addr = XLSX.utils.encode_cell({ r, c });
      const cell = ws[addr];
      if (!cell || typeof cell.v !== 'number' || cell.z) continue;

      const hasDec = colHasDecimals.get(c) === true;
      if (currencyCols.has(c)) {
        cell.z = hasDec ? '#,##0.00' : '#,##0';
      } else if (integerCols.has(c)) {
        cell.z = hasDec ? '#,##0.00' : '#,##0';
      } else if (hasDec) {
        cell.z = '#,##0.00';
      }
    }
  }

  // Set safe column widths (never collapses numbers into ###)
  const cols: XLSX.ColInfo[] = [];
  for (let c = range.s.c; c <= range.e.c; c++) {
    const computed = Math.min(maxW, Math.max(minW, (colMaxLen.get(c) ?? minW) + 2));
    const override = options.colWidths?.[c - range.s.c];
    cols.push({
      wch: override !== undefined ? Math.max(override, Math.min(maxW, computed)) : computed,
    });
  }
  ws['!cols'] = cols;

  // Enable standard ECMA-376 AutoFilter on clean data tables (supported by Excel 2007+, Calc, Sheets, WPS)
  if (
    options.autoFilter !== false &&
    headerRowIndex !== null &&
    range.e.r > headerRowIndex &&
    range.e.c >= range.s.c
  ) {
    ws['!autofilter'] = {
      ref: XLSX.utils.encode_range({
        s: { r: headerRowIndex, c: range.s.c },
        e: { r: range.e.r, c: range.e.c },
      }),
    };
  }

  // Standard print margins supported cleanly across Excel, Calc, Sheets, Numbers
  ws['!margins'] = {
    left: 0.4,
    right: 0.4,
    top: 0.5,
    bottom: 0.5,
    header: 0.25,
    footer: 0.25,
  };

  return ws;
}

/**
 * Builds a worksheet from an array of objects while guaranteeing:
 * - Uniform column keys and consistent order across all rows (no shifted/jagged columns)
 * - Clean XML-safe values
 * - Text-locked identifier columns & universal number formats
 * - Auto-sized columns & AutoFilter
 */
export function buildCompatibleSheetFromJson(
  rows: Array<Record<string, unknown>>,
  options: SheetFormatOptions = {}
): XLSX.WorkSheet {
  const headerSet = new Set<string>();
  const headers: string[] = [];

  if (options.headers && options.headers.length > 0) {
    for (const h of options.headers) {
      if (!headerSet.has(h)) {
        headerSet.add(h);
        headers.push(h);
      }
    }
  }
  for (const row of rows) {
    for (const key of Object.keys(row)) {
      if (!headerSet.has(key)) {
        headerSet.add(key);
        headers.push(key);
      }
    }
  }

  const textFlags = headers.map((h) => {
    const explicit =
      options.forceTextColumns && matchesAnyPattern(h, options.forceTextColumns);
    return Boolean(explicit || matchesAnyPattern(h, DEFAULT_TEXT_COLUMN_PATTERNS));
  });

  const normalizedRows = rows.map((row) => {
    const clean: Record<string, string | number | boolean> = {};
    headers.forEach((h, i) => {
      clean[h] = normalizeCellValue(row[h], textFlags[i]);
    });
    return clean;
  });

  const ws = XLSX.utils.json_to_sheet(normalizedRows, {
    header: headers,
    skipHeader: false,
  });

  return applySheetCompatibility(ws, {
    ...options,
    headerRowIndex: 0,
  });
}

/**
 * Builds a worksheet from a 2D array (AOA) with full compatibility sanitization.
 */
export function buildCompatibleSheetFromAoa(
  aoa: unknown[][],
  options: SheetFormatOptions = {}
): XLSX.WorkSheet {
  const cleanedAoa = aoa.map((row) =>
    row.map((val) => normalizeCellValue(val, false))
  );
  const ws = XLSX.utils.aoa_to_sheet(cleanedAoa);
  return applySheetCompatibility(ws, options);
}

/**
 * Creates a new workbook pre-configured with standard metadata and view defaults.
 */
export function createCompatibleWorkbook(
  options: CompatibleWorkbookOptions = {}
): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();
  wb.Props = {
    Title: sanitizeExcelText(options.title || 'Cotta Neumáticos'),
    Subject: sanitizeExcelText(options.subject || 'Reporte exportado'),
    Author: sanitizeExcelText(options.author || 'Cotta Neumáticos'),
    Company: sanitizeExcelText(options.company || 'Cotta Neumáticos'),
    CreatedDate: new Date(),
  };
  wb.Workbook = {
    Views: [{ RTL: false }],
  };
  return wb;
}

/**
 * Appends a worksheet with a guaranteed valid, unique Excel sheet name (<= 31 chars, no forbidden chars).
 */
export function appendCompatibleSheet(
  wb: XLSX.WorkBook,
  ws: XLSX.WorkSheet,
  rawSheetName: string
): string {
  const existing = new Set((wb.SheetNames || []).map((n) => n.toLowerCase()));
  const safeName = sanitizeSheetName(rawSheetName, existing);
  XLSX.utils.book_append_sheet(wb, ws, safeName);
  return safeName;
}

/**
 * Serializes a workbook into an ArrayBuffer with maximum cross-program & cross-version compatibility:
 * - bookType: 'xlsx' uses standard ECMA-376 OOXML
 * - bookSST: true writes a Shared String Table (xl/sharedStrings.xml), expected natively by
 *   older Microsoft Excel versions (2007-2019), LibreOffice Calc, Google Sheets, Apple Numbers,
 *   WPS Office, and enterprise BI/ERP importers
 * - compression: true uses standard DEFLATE compression
 */
export function writeCompatibleWorkbookBuffer(
  wb: XLSX.WorkBook,
  bookType: 'xlsx' | 'biff8' = 'xlsx'
): ArrayBuffer {
  if (!wb.Props) {
    wb.Props = {
      Title: 'Cotta Neumáticos',
      Author: 'Cotta Neumáticos',
      Company: 'Cotta Neumáticos',
      CreatedDate: new Date(),
    };
  }
  if (!wb.Workbook) {
    wb.Workbook = { Views: [{ RTL: false }] };
  }

  return XLSX.write(wb, {
    bookType,
    type: 'array',
    compression: true,
    bookSST: bookType === 'xlsx',
  }) as ArrayBuffer;
}

/**
 * Generates and downloads a maximally compatible Excel file via Blob with official MIME type.
 */
export function downloadCompatibleWorkbook(
  wb: XLSX.WorkBook,
  filename: string,
  bookType: 'xlsx' | 'biff8' = 'xlsx'
): void {
  const ext = bookType === 'biff8' ? 'xls' : 'xlsx';
  const safeFilename = sanitizeDownloadFilename(filename, ext);
  const buffer = writeCompatibleWorkbookBuffer(wb, bookType);
  const mime = bookType === 'biff8' ? XLS_MIME : XLSX_MIME;
  const blob = new Blob([buffer], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = safeFilename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}
