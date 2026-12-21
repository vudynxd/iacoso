import { Tire } from '../types';
import { getCommercialConfig } from './commercialConfig';

const formatCurrency = (val: number): string => {
  if (isNaN(val)) return '$ 0';
  return new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: 'ARS',
    maximumFractionDigits: 0,
    minimumFractionDigits: 0,
  })
    .format(val)
    .replace('ARS', '$')
    .trim();
};

export type BNACuotaNumber = 3 | 6 | 9 | 12 | 15 | 18 | 20;

export const BNA_AVAILABLE_CUOTAS: BNACuotaNumber[] = [3, 6, 9, 12, 15, 18, 20];

export const DEFAULT_BNA_RATES: Record<BNACuotaNumber, number> = {
  3: 4.85,
  6: 8.40,
  9: 11.76,
  12: 14.95,
  15: 17.01,
  18: 19.77,
  20: 21.53,
};

export interface BNACuotaCalculation {
  cuotas: number;
  tasaDirectaPercent: number;
  retencionTotalRatio: number;
  recargoNecesarioRatio: number;
  recargoNecesarioPercent: number;
  recargoPercent: number; // alias directo para compatibilidad
  precioContado: number;
  precioConRecargo: number;
  valorCuota: number;
  totalFinanciado: number;
  formattedCuota: string;
  formattedTotal: string;
}

/**
 * Aplica la fórmula oficial del convenio BNA:
 * 1. Retención Total % = Tasa Directa * 1.21 (IVA 21% sobre comisión)
 * 2. Recargo Necesario % = (1 / (1 - Retención Total %)) - 1
 * 3. Precio con Recargo ($) = Precio Contado * (1 + Recargo Necesario %)
 * 4. Valor de cada cuota = Precio con Recargo / Cantidad de Cuotas
 */
export const calculateBNACuota = (
  precioContado: number,
  cuotas: number,
  customTasaDirectaOrMap?: number | Record<number, number>
): BNACuotaCalculation => {
  const p = Math.max(0, precioContado);
  const cfg = getCommercialConfig();

  let tasaDirecta: number;
  if (typeof customTasaDirectaOrMap === 'number') {
    tasaDirecta = customTasaDirectaOrMap;
  } else if (customTasaDirectaOrMap && typeof customTasaDirectaOrMap === 'object') {
    tasaDirecta =
      customTasaDirectaOrMap[cuotas] ??
      (cfg.rates.bnaRates && cfg.rates.bnaRates[cuotas]) ??
      DEFAULT_BNA_RATES[cuotas as BNACuotaNumber] ??
      8.40;
  } else {
    tasaDirecta =
      (cfg.rates.bnaRates && cfg.rates.bnaRates[cuotas]) ??
      DEFAULT_BNA_RATES[cuotas as BNACuotaNumber] ??
      8.40;
  }

  const tasaRatio = tasaDirecta / 100;
  // 1. Retención Total % = Tasa Directa * 1.21
  const retencionTotalRatio = tasaRatio * 1.21;

  // 2. Recargo Necesario % = (1 / (1 - Retención Total %)) - 1
  const recargoNecesarioRatio =
    retencionTotalRatio < 1
      ? 1 / (1 - retencionTotalRatio) - 1
      : 0;

  const recargoNecesarioPercent = recargoNecesarioRatio * 100;

  // 3. Precio con Recargo ($) = Precio Contado * (1 + Recargo Necesario %)
  const precioConRecargoExact = p * (1 + recargoNecesarioRatio);

  // 4. Cuota del Usuario (con recargo) = Precio con Recargo / Cantidad de Cuotas
  // Redondeo comercial exacto al peso entero para cada cuota
  const valorCuota = Math.round(precioConRecargoExact / cuotas);
  const totalFinanciado = valorCuota * cuotas;

  return {
    cuotas,
    tasaDirectaPercent: tasaDirecta,
    retencionTotalRatio,
    recargoNecesarioRatio,
    recargoNecesarioPercent,
    recargoPercent: recargoNecesarioPercent,
    precioContado: p,
    precioConRecargo: Math.round(precioConRecargoExact),
    valorCuota,
    totalFinanciado,
    formattedCuota: `${cuotas}x ${formatCurrency(valorCuota)}`,
    formattedTotal: `Final: ${formatCurrency(totalFinanciado)}`,
  };
};

/**
 * Calcula todas las cuotas BNA solicitadas para un precio de contado
 */
export const calculateMultipleBNACuotas = (
  precioContado: number,
  selectedCuotas: number[],
  customRates?: Record<number, number> | number
): BNACuotaCalculation[] => {
  return selectedCuotas
    .slice()
    .sort((a, b) => a - b)
    .map((c) => calculateBNACuota(precioContado, c, customRates));
};

/**
 * Formatea un listado de cuotas en texto legible (ej: "3, 6 y 12 cuotas")
 */
export const formatBNACuotasLabel = (selectedCuotas: number[]): string => {
  if (!selectedCuotas || selectedCuotas.length === 0) return 'Sin cuotas';
  const sorted = selectedCuotas.slice().sort((a, b) => a - b);
  if (sorted.length === 1) return `${sorted[0]} cuotas`;
  if (sorted.length === 2) return `${sorted[0]} y ${sorted[1]} cuotas`;
  const last = sorted[sorted.length - 1];
  const rest = sorted.slice(0, sorted.length - 1);
  return `${rest.join(', ')} y ${last} cuotas`;
};

/**
 * Verifica si un neumático con precio contado > 0 ya tiene guardadas
 * las 7 cuotas BNA (3, 6, 9, 12, 15, 18 y 20) en extendedPrices.
 */
export const hasCompleteBNACuotas = (tire: Tire): boolean => {
  if (!tire || !(tire.precioContado > 0)) return true;
  const cuotas = tire.extendedPrices?.bnaCuotas;
  const totals = tire.extendedPrices?.bnaTotals;
  if (!cuotas || !totals) return false;
  return BNA_AVAILABLE_CUOTAS.every(
    (term) => (cuotas[term] ?? 0) > 0 && (totals[term] ?? 0) > 0
  );
};

/**
 * Autocalcula y completa las cuotas BNA en 3, 6, 9, 12, 15, 18 y 20 pagos
 * usando la fórmula oficial (Retención = Tasa × 1.21, Recargo = 1 / (1 - Retención) - 1),
 * conservando cualquier valor real importado desde Excel si ya existe (> 0).
 */
export const applyBNACuotasToTire = (
  tire: Tire,
  customRates?: Record<number, number>
): { tire: Tire; changed: boolean } => {
  if (!tire || typeof tire !== 'object') return { tire, changed: false };
  const contado = Number(tire.precioContado) || 0;
  const ext = tire.extendedPrices || {};
  const existingCuotas = ext.bnaCuotas || {};
  const existingTotals = ext.bnaTotals || {};

  let changed = false;
  let bnaCuotas: Record<number, number> | undefined;
  let bnaTotals: Record<number, number> | undefined;

  const ensureMaps = () => {
    if (!bnaCuotas) bnaCuotas = { ...existingCuotas };
    if (!bnaTotals) bnaTotals = { ...existingTotals };
  };

  for (const term of BNA_AVAILABLE_CUOTAS) {
    const extCuota = Number(existingCuotas[term]) || 0;
    const extTotal = Number(existingTotals[term]) || 0;
    const flatCuota =
      term === 3
        ? Number(tire.precioCuotaBNA3) || 0
        : term === 6
        ? Number(tire.precioCuotaBNA6) || 0
        : term === 12
        ? Number(tire.precioCuotaBNA12) || 0
        : 0;

    if (extCuota > 0 && extTotal > 0) {
      continue;
    }

    if (extCuota > 0 || extTotal > 0) {
      ensureMaps();
      const cuota = extCuota > 0 ? Math.round(extCuota) : Math.round(extTotal / term);
      const total = extTotal > 0 ? Math.round(extTotal) : cuota * term;
      if (bnaCuotas![term] !== cuota || bnaTotals![term] !== total) {
        bnaCuotas![term] = cuota;
        bnaTotals![term] = total;
        changed = true;
      }
      continue;
    }

    if (flatCuota > 0) {
      ensureMaps();
      const cuota = Math.round(flatCuota);
      bnaCuotas![term] = cuota;
      bnaTotals![term] = cuota * term;
      changed = true;
      continue;
    }

    if (contado > 0) {
      ensureMaps();
      const calc = calculateBNACuota(contado, term, customRates);
      bnaCuotas![term] = calc.valorCuota;
      bnaTotals![term] = calc.totalFinanciado;
      changed = true;
    }
  }

  const resolvedCuotas = bnaCuotas || existingCuotas;
  const resolvedTotals = bnaTotals || existingTotals;

  const nextBna3 =
    tire.precioCuotaBNA3 && tire.precioCuotaBNA3 > 0
      ? tire.precioCuotaBNA3
      : resolvedCuotas[3] || 0;
  const nextBna6 =
    tire.precioCuotaBNA6 && tire.precioCuotaBNA6 > 0
      ? tire.precioCuotaBNA6
      : resolvedCuotas[6] || 0;
  const nextBna12 =
    tire.precioCuotaBNA12 && tire.precioCuotaBNA12 > 0
      ? tire.precioCuotaBNA12
      : resolvedCuotas[12] || 0;

  if (
    nextBna3 !== (tire.precioCuotaBNA3 || 0) ||
    nextBna6 !== (tire.precioCuotaBNA6 || 0) ||
    nextBna12 !== (tire.precioCuotaBNA12 || 0)
  ) {
    changed = true;
  }

  if (!changed) return { tire, changed: false };

  return {
    changed: true,
    tire: {
      ...tire,
      precioCuotaBNA3: nextBna3,
      precioCuotaBNA6: nextBna6,
      precioCuotaBNA12: nextBna12,
      extendedPrices: {
        ...ext,
        bnaCuotas: resolvedCuotas,
        bnaTotals: resolvedTotals,
      },
    },
  };
};

