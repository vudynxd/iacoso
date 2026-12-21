import { Tire, TireSegment } from '../types';
import { getCommercialConfig } from './commercialConfig';
import { calculateBNACuota } from './bnaCalculator';
import { inferTireSegment } from './tireSegment';

export type PriceSource = 'excel' | 'estimate';

export interface ResolvedPlanAmount {
  total: number;
  cuota: number;
  source: PriceSource;
}

export interface ResolvedChequeEntry {
  key: string;
  label: string;
  shortLabel: string;
  amount: number;
  source: PriceSource;
}

export interface ResolvedTirePricing {
  segment: TireSegment;
  contado: number;
  mayorista: ResolvedPlanAmount | null;
  referenciaIva: number;
  menonita1: ResolvedPlanAmount | null;
  menonita2: ResolvedPlanAmount | null;
  pampa1: ResolvedPlanAmount | null;
  pampa4: ResolvedPlanAmount | null;
  pampa20: ResolvedPlanAmount | null;
  bna: Record<number, ResolvedPlanAmount>;
  cheques: ResolvedChequeEntry[];
  chequeByKey: Record<string, ResolvedChequeEntry>;
  cheque10: ResolvedPlanAmount | null;
  cheque12: ResolvedPlanAmount | null;
}

export const BNA_TERMS = [3, 6, 9, 12, 15, 18, 20] as const;

export const CHEQUE_TERM_ORDER: Record<string, number> = {
  '15/30': 1,
  '0/30': 2,
  '30d': 2,
  '0/60': 3,
  '60d': 3,
  '0/90': 4,
  '90d': 4,
  '0/120': 5,
  '120d': 5,
  '0/150': 6,
  '0/180': 7,
  '0/210': 8,
  '0/240': 9,
  '0/270': 10,
  '0/300': 11,
};

export function normalizeChequeKey(rawKey: string): string {
  const k = rawKey.trim().toLowerCase();
  if (k === '30d' || k === '30') return '0/30';
  if (k === '60d' || k === '60') return '0/60';
  if (k === '90d' || k === '90') return '0/90';
  if (k === '120d' || k === '120') return '0/120';
  if (k === '150d' || k === '150') return '0/150';
  if (k === '180d' || k === '180') return '0/180';
  if (k === '210d' || k === '210') return '0/210';
  if (k === '240d' || k === '240') return '0/240';
  if (k === '270d' || k === '270') return '0/270';
  if (k === '300d' || k === '300') return '0/300';
  return rawKey.trim();
}

export function formatChequeShortLabel(key: string): string {
  if (key === '15/30') return '15/30';
  if (key === '0/30') return '30d';
  if (key === '0/60') return '60d';
  if (key === '0/90') return '90d';
  if (key === '0/120') return '120d';
  return key;
}

export function formatChequeLongLabel(key: string): string {
  if (key === '15/30') return 'Cheque 15/30';
  if (key === '0/30') return 'Cheque 30 días';
  if (key === '0/60') return 'Cheque 60 días';
  if (key === '0/90') return 'Cheque 90 días';
  if (key === '0/120') return 'Cheque 120 días';
  return `Cheque ${key}`;
}

export interface ResolvePricingOptions {
  /** Override contado price (e.g. promo/custom price in quotes/flyers). */
  customContado?: number;
  /**
   * When false (default), returns ONLY real prices saved on the tire / extendedPrices.
   * When true, estimates unloaded fields from Contado using commercial config rates.
   */
  estimateMissing?: boolean;
}

/**
 * Resuelve de manera centralizada todos los precios y planes de un neumático
 * sin inventar cifras automáticamente a menos que `estimateMissing` sea true.
 */
export function resolveTirePricing(
  tire: Tire,
  options: ResolvePricingOptions = {}
): ResolvedTirePricing {
  const { customContado, estimateMissing = false } = options;
  const ext = tire.extendedPrices || {};
  const segment = inferTireSegment(tire);
  const contado =
    customContado !== undefined && customContado > 0
      ? Math.round(customContado)
      : tire.precioContado || 0;
  const cfg = getCommercialConfig().rates;

  // Mayorista
  let mayorista: ResolvedPlanAmount | null = null;
  if (tire.precioMayorista && tire.precioMayorista > 0) {
    mayorista = { total: tire.precioMayorista, cuota: tire.precioMayorista, source: 'excel' };
  } else if (estimateMissing && contado > 0) {
    const est = Math.round(contado * (1 - (cfg.mayoristaDiscountPercent ?? 15) / 100));
    mayorista = { total: est, cuota: est, source: 'estimate' };
  }

  // Referencia IVA (no se estima)
  const referenciaIva = tire.precioReferenciaIva || ext.referenciaIva || 0;

  // Menonita Lista 1 y Lista 2
  const realMenonita1 = tire.precioMenonita || ext.menonita1 || 0;
  let menonita1: ResolvedPlanAmount | null = null;
  if (realMenonita1 > 0) {
    menonita1 = { total: realMenonita1, cuota: realMenonita1, source: 'excel' };
  } else if (estimateMissing && contado > 0) {
    const est = Math.round(contado * (1 + (cfg.menonitaPercent ?? 7) / 100));
    menonita1 = { total: est, cuota: est, source: 'estimate' };
  }

  const realMenonita2 = tire.precioMenonita2 || ext.menonita2 || 0;
  const menonita2: ResolvedPlanAmount | null =
    realMenonita2 > 0
      ? { total: realMenonita2, cuota: realMenonita2, source: 'excel' }
      : null;

  // Banco Pampa 4 y 20 cuotas
  const hasRealPampa4 = Boolean((ext.pampaTotals?.c4 && ext.pampaTotals.c4 > 0) || tire.precioCuota4 > 0);
  let pampa4: ResolvedPlanAmount | null = null;
  if (hasRealPampa4) {
    const c4 = tire.precioCuota4 > 0 ? tire.precioCuota4 : Math.round((ext.pampaTotals?.c4 || 0) / 4);
    const t4 = ext.pampaTotals?.c4 && ext.pampaTotals.c4 > 0 ? ext.pampaTotals.c4 : c4 * 4;
    if (c4 > 0) {
      pampa4 = { total: t4, cuota: c4, source: 'excel' };
    }
  } else if (estimateMissing && contado > 0) {
    const t4 = Math.round(contado * (1 + (cfg.pampa4RecargoPercent ?? 10) / 100));
    const c4 = Math.round(t4 / 4);
    pampa4 = { total: t4, cuota: c4, source: 'estimate' };
  }

  // Banco Pampa 1 pago: suma el mismo 10% que en 4 pagos (toma el total real de Pampa 4 si está en Excel)
  let pampa1: ResolvedPlanAmount | null = null;
  if (pampa4 && pampa4.source === 'excel') {
    pampa1 = { total: pampa4.total, cuota: pampa4.total, source: 'excel' };
  } else if (estimateMissing && contado > 0) {
    const t1 = Math.round(contado * (1 + (cfg.pampa4RecargoPercent ?? 10) / 100));
    pampa1 = { total: t1, cuota: t1, source: 'estimate' };
  }

  const hasRealPampa20 = Boolean((ext.pampaTotals?.c20 && ext.pampaTotals.c20 > 0) || tire.precioCuota20 > 0);
  let pampa20: ResolvedPlanAmount | null = null;
  if (hasRealPampa20) {
    const c20 = tire.precioCuota20 > 0 ? tire.precioCuota20 : Math.round((ext.pampaTotals?.c20 || 0) / 20);
    const t20 = ext.pampaTotals?.c20 && ext.pampaTotals.c20 > 0 ? ext.pampaTotals.c20 : c20 * 20;
    if (c20 > 0) {
      pampa20 = { total: t20, cuota: c20, source: 'excel' };
    }
  } else if (estimateMissing && contado > 0) {
    const base4Total = pampa4 ? pampa4.total : Math.round(contado * (1 + (cfg.pampa4RecargoPercent ?? 10) / 100));
    const t20 = Math.round(base4Total * (1 + (cfg.pampa20Sobre4Percent ?? 20) / 100));
    const c20 = Math.round(t20 / 20);
    pampa20 = { total: t20, cuota: c20, source: 'estimate' };
  }

  // Banco Nación (3, 6, 9, 12, 15, 18, 20 cuotas)
  const bna: Record<number, ResolvedPlanAmount> = {};
  for (const term of BNA_TERMS) {
    const extTotal = ext.bnaTotals?.[term];
    const extCuota = ext.bnaCuotas?.[term];
    if (extTotal || extCuota) {
      const cuota = extCuota || Math.round((extTotal || 0) / term);
      const total = extTotal || cuota * term;
      if (cuota > 0) {
        bna[term] = { total, cuota, source: 'excel' };
        continue;
      }
    }

    const flatCuota =
      term === 3
        ? tire.precioCuotaBNA3 || 0
        : term === 6
        ? tire.precioCuotaBNA6 || 0
        : term === 12
        ? tire.precioCuotaBNA12 || 0
        : 0;
    if (flatCuota > 0) {
      bna[term] = { total: flatCuota * term, cuota: flatCuota, source: 'excel' };
      continue;
    }

    if (estimateMissing && contado > 0) {
      const calc = calculateBNACuota(contado, term, cfg.bnaRates);
      bna[term] = {
        total: calc.precioConRecargo,
        cuota: calc.valorCuota,
        source: 'estimate',
      };
    }
  }

  // Cheques por plazo (Excel primero, sino flat guardados, sino estimación si está activada)
  const chequeByKey: Record<string, ResolvedChequeEntry> = {};

  Object.entries(ext.cheques || {}).forEach(([rawKey, rawVal]) => {
    const amount = Number(rawVal);
    if (amount > 0) {
      const key = normalizeChequeKey(rawKey);
      chequeByKey[key] = {
        key,
        label: formatChequeLongLabel(key),
        shortLabel: formatChequeShortLabel(key),
        amount,
        source: 'excel',
      };
    }
  });

  const flatChequeMap: Array<[string, number | undefined]> = [
    ['0/30', tire.precioCheque30],
    ['0/60', tire.precioCheque60],
    ['0/90', tire.precioCheque90],
    ['0/120', tire.precioCheque120],
  ];

  flatChequeMap.forEach(([key, val]) => {
    if (val && val > 0 && !chequeByKey[key]) {
      chequeByKey[key] = {
        key,
        label: formatChequeLongLabel(key),
        shortLabel: formatChequeShortLabel(key),
        amount: val,
        source: 'excel',
      };
    }
  });

  if (estimateMissing && contado > 0) {
    const estChequeMap: Array<[string, number]> = [
      ['0/30', cfg.cheque30Percent ?? 5],
      ['0/60', cfg.cheque60Percent ?? 10],
      ['0/90', cfg.cheque90Percent ?? 18],
      ['0/120', cfg.cheque120Percent ?? 26],
    ];
    estChequeMap.forEach(([key, pct]) => {
      if (!chequeByKey[key]) {
        chequeByKey[key] = {
          key,
          label: formatChequeLongLabel(key),
          shortLabel: formatChequeShortLabel(key),
          amount: Math.round(contado * (1 + pct / 100)),
          source: 'estimate',
        };
      }
    });
  }

  const cheques = Object.values(chequeByKey).sort(
    (a, b) => (CHEQUE_TERM_ORDER[a.key] ?? 99) - (CHEQUE_TERM_ORDER[b.key] ?? 99)
  );

  // Camión 10 Pagos (0/300) y 12 Valores
  let cheque10: ResolvedPlanAmount | null = null;
  if ((ext.cheque10Total && ext.cheque10Total > 0) || (ext.cheque10Cuota && ext.cheque10Cuota > 0)) {
    const c10 = ext.cheque10Cuota || Math.round((ext.cheque10Total || 0) / 10);
    const t10 = ext.cheque10Total || c10 * 10;
    cheque10 = { total: t10, cuota: c10, source: 'excel' };
  }

  let cheque12: ResolvedPlanAmount | null = null;
  if ((ext.cheque12Total && ext.cheque12Total > 0) || (ext.cheque12Cuota && ext.cheque12Cuota > 0)) {
    const c12 = ext.cheque12Cuota || Math.round((ext.cheque12Total || 0) / 12);
    const t12 = ext.cheque12Total || c12 * 12;
    cheque12 = { total: t12, cuota: c12, source: 'excel' };
  }

  return {
    segment,
    contado,
    mayorista,
    referenciaIva,
    menonita1,
    menonita2,
    pampa1,
    pampa4,
    pampa20,
    bna,
    cheques,
    chequeByKey,
    cheque10,
    cheque12,
  };
}

/**
 * Obtiene un cheque específico buscando alias equivalentes (e.g. '0/30' o '30d').
 */
export function getChequeAmount(pricing: ResolvedTirePricing, key: string): number {
  const norm = normalizeChequeKey(key);
  return pricing.chequeByKey[norm]?.amount || 0;
}

/**
 * Resuelve el valor exacto (sin cálculos inventados) de una columna para filtrado/ordenamiento
 * compatible entre ExcelColumnFilter, App.tsx y PaymentMethodsModule.
 */
export function getColumnRawValue(tire: Tire, columnKey: string): string {
  const ext = tire.extendedPrices;
  const isPriceCol = columnKey.toLowerCase().includes('precio') || columnKey.toLowerCase().includes('cuota');

  if (columnKey === 'stock') {
    return String(tire.stock ?? (tire.stockLocal || 0) + (tire.stockSantaRosa || 0) + (tire.stockAmerica || 0));
  }
  if (columnKey === 'segmento') {
    return inferTireSegment(tire) === 'camion' ? 'Camión' : 'Calle';
  }
  if (columnKey === 'precioMayorista') {
    return String(tire.precioMayorista || 0);
  }
  if (columnKey === 'precioReferenciaIva') {
    return String(tire.precioReferenciaIva || ext?.referenciaIva || 0);
  }
  if (columnKey === 'precioMenonita') {
    return String(tire.precioMenonita || ext?.menonita1 || 0);
  }
  if (columnKey === 'precioMenonita2') {
    return String(tire.precioMenonita2 || ext?.menonita2 || 0);
  }
  if (columnKey === 'precioCuota4') {
    return String(tire.precioCuota4 || (ext?.pampaTotals?.c4 ? Math.round(ext.pampaTotals.c4 / 4) : 0));
  }
  if (columnKey === 'precioCuota20') {
    return String(tire.precioCuota20 || (ext?.pampaTotals?.c20 ? Math.round(ext.pampaTotals.c20 / 20) : 0));
  }
  if (columnKey === 'precioCuotaBNA3') {
    return String(tire.precioCuotaBNA3 || ext?.bnaCuotas?.[3] || (ext?.bnaTotals?.[3] ? Math.round(ext.bnaTotals[3] / 3) : 0));
  }
  if (columnKey === 'precioCuotaBNA6') {
    return String(tire.precioCuotaBNA6 || ext?.bnaCuotas?.[6] || (ext?.bnaTotals?.[6] ? Math.round(ext.bnaTotals[6] / 6) : 0));
  }
  if (columnKey === 'precioCuotaBNA12') {
    return String(tire.precioCuotaBNA12 || ext?.bnaCuotas?.[12] || (ext?.bnaTotals?.[12] ? Math.round(ext.bnaTotals[12] / 12) : 0));
  }
  if (columnKey === 'precioCheque30') {
    return String(tire.precioCheque30 || ext?.cheques?.['0/30'] || ext?.cheques?.['30d'] || 0);
  }
  if (columnKey === 'precioCheque60') {
    return String(tire.precioCheque60 || ext?.cheques?.['0/60'] || ext?.cheques?.['60d'] || 0);
  }
  if (columnKey === 'precioCheque90') {
    return String(tire.precioCheque90 || ext?.cheques?.['0/90'] || ext?.cheques?.['90d'] || 0);
  }
  if (columnKey === 'precioCheque120') {
    return String(tire.precioCheque120 || ext?.cheques?.['0/120'] || ext?.cheques?.['120d'] || 0);
  }

  const raw = (tire as any)[columnKey];
  if (isPriceCol) {
    return String(Number(raw) || 0);
  }
  return raw !== undefined && raw !== null && String(raw).trim() !== '' ? String(raw).trim() : '(Vacío)';
}

