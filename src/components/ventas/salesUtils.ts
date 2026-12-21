import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
  CommercialConfig,
  PaymentMethodType,
  PaymentSplitItem,
  Sale,
  SaleItem,
  SinglePaymentMethod,
  Tire,
} from '../../types';
import { formatCurrency } from '../../utils/formatters';
import { getChequeAmount, resolveTirePricing } from '../../utils/tirePricing';
import { inferTireSegment } from '../../utils/tireSegment';
import {
  appendCompatibleSheet,
  buildCompatibleSheetFromJson,
  createCompatibleWorkbook,
  downloadCompatibleWorkbook,
} from '../../utils/excelExport';
import { COMPANY_INFO } from '../../data/companyInfo';
import {
  drawCottaBrandStripOnCanvas,
  drawCottaVectorLogoOnCanvas,
  drawInstagramIconOnCanvas,
  drawQrCodeOnCanvas,
  ensurePartnerLogosLoaded,
  getCottaBrandStripBwPngDataUrl,
  getCottaBrandStripPngDataUrl,
  getCottaLogoBwPngDataUrl,
  getCottaLogoPngDataUrl,
  getQrCodeMatrix,
} from './cottaLogoVectors';

export type ConcreteBranch = 'santaRosa' | 'america' | 'local';
export type AnySaleBranch = ConcreteBranch | 'total';

export interface SaleItemDraft {
  lineId: string;
  tire: Tire;
  quantity: number;
  unitPrice: number;
  customPrice?: number;
  priceType: NonNullable<SaleItem['priceType']>;
  priceSource: 'excel' | 'estimate' | 'manual' | 'fallback';
  branch: ConcreteBranch;
}

export type PaymentCategoryGroup = 'contado' | 'pampa' | 'bna' | 'cheques' | 'especial';

export interface PaymentMethodMeta {
  id: SinglePaymentMethod;
  label: string;
  shortLabel: string;
  group: PaymentCategoryGroup;
  installments?: number;
}

export const PAYMENT_METHOD_META: PaymentMethodMeta[] = [
  // Contado & Digital
  { id: 'efectivo', label: 'Efectivo Contado', shortLabel: 'Efectivo', group: 'contado' },
  { id: 'transferencia', label: 'Transferencia Bancaria', shortLabel: 'Transferencia', group: 'contado' },
  { id: 'debito', label: 'Tarjeta de Débito', shortLabel: 'Débito', group: 'contado' },
  { id: 'mayorista', label: 'Precio Mayorista', shortLabel: 'Mayorista', group: 'contado' },
  { id: 'mp_qr', label: 'Mercado Pago QR', shortLabel: 'MP QR', group: 'contado' },
  { id: 'mp_tarjeta', label: 'Mercado Pago Point', shortLabel: 'MP Point', group: 'contado' },

  // Banco Pampa
  { id: 'credito_1_pago', label: 'Banco Pampa (1 Pago)', shortLabel: 'Pampa 1 Pago', group: 'pampa', installments: 1 },
  { id: 'credito_4_pagos', label: 'Banco Pampa (4 Cuotas)', shortLabel: 'Pampa 4c', group: 'pampa', installments: 4 },
  { id: 'credito_20_pagos', label: 'Banco Pampa (20 Cuotas)', shortLabel: 'Pampa 20c', group: 'pampa', installments: 20 },

  // Banco Nación BNA
  { id: 'bna_3_pagos', label: 'BNA 3 Cuotas', shortLabel: 'BNA 3c', group: 'bna', installments: 3 },
  { id: 'bna_6_pagos', label: 'BNA 6 Cuotas', shortLabel: 'BNA 6c', group: 'bna', installments: 6 },
  { id: 'bna_9_pagos', label: 'BNA 9 Cuotas', shortLabel: 'BNA 9c', group: 'bna', installments: 9 },
  { id: 'bna_12_pagos', label: 'BNA 12 Cuotas', shortLabel: 'BNA 12c', group: 'bna', installments: 12 },
  { id: 'bna_15_pagos', label: 'BNA 15 Cuotas', shortLabel: 'BNA 15c', group: 'bna', installments: 15 },
  { id: 'bna_18_pagos', label: 'BNA 18 Cuotas', shortLabel: 'BNA 18c', group: 'bna', installments: 18 },
  { id: 'bna_20_pagos', label: 'BNA 20 Cuotas', shortLabel: 'BNA 20c', group: 'bna', installments: 20 },

  // Cheques
  { id: 'cheque', label: 'Cheque (Plazo Libre)', shortLabel: 'Cheque', group: 'cheques' },
  { id: 'cheque_15_30', label: 'Cheque 15/30 días', shortLabel: 'Ch. 15/30', group: 'cheques' },
  { id: 'cheque_30', label: 'Cheque 30 días', shortLabel: 'Ch. 30d', group: 'cheques' },
  { id: 'cheque_60', label: 'Cheque 60 días', shortLabel: 'Ch. 60d', group: 'cheques' },
  { id: 'cheque_90', label: 'Cheque 90 días', shortLabel: 'Ch. 90d', group: 'cheques' },
  { id: 'cheque_120', label: 'Cheque 120 días', shortLabel: 'Ch. 120d', group: 'cheques' },
  { id: 'cheque_150', label: 'Cheque 150 días', shortLabel: 'Ch. 150d', group: 'cheques' },
  { id: 'cheque_180', label: 'Cheque 180 días', shortLabel: 'Ch. 180d', group: 'cheques' },
  { id: 'cheque_210', label: 'Cheque 210 días', shortLabel: 'Ch. 210d', group: 'cheques' },
  { id: 'cheque_240', label: 'Cheque 240 días', shortLabel: 'Ch. 240d', group: 'cheques' },
  { id: 'cheque_270', label: 'Cheque 270 días', shortLabel: 'Ch. 270d', group: 'cheques' },
  { id: 'cheque_300', label: 'Cheque 300 días', shortLabel: 'Ch. 300d', group: 'cheques' },
  { id: 'cheque_10_pagos', label: 'Cheque 10 Pagos', shortLabel: 'Ch. 10p', group: 'cheques', installments: 10 },
  { id: 'cheque_12_valores', label: 'Cheque 12 Valores', shortLabel: 'Ch. 12v', group: 'cheques', installments: 12 },

  // Especiales
  { id: 'menonita', label: 'Lista Menonita 1', shortLabel: 'Menonita 1', group: 'especial' },
  { id: 'menonita_2', label: 'Lista Menonita 2', shortLabel: 'Menonita 2', group: 'especial' },
];

export const PAYMENT_LABEL_MAP: Record<PaymentMethodType, string> = {
  ...Object.fromEntries(PAYMENT_METHOD_META.map((m) => [m.id, m.label])),
  dividido: 'Pago Dividido',
} as Record<PaymentMethodType, string>;

export const PAYMENT_GROUP_LABELS: Record<PaymentCategoryGroup, string> = {
  contado: 'Contado & Digital',
  pampa: 'Banco Pampa',
  bna: 'Banco Nación',
  cheques: 'Cheques',
  especial: 'Menonita / Lista',
};

export const BRANCH_OPTIONS: Array<{ id: ConcreteBranch; label: string; shortLabel: string }> = [
  { id: 'santaRosa', label: 'Santa Rosa (La Pampa)', shortLabel: 'Santa Rosa' },
  { id: 'america', label: 'América (Buenos Aires)', shortLabel: 'América' },
  { id: 'local', label: 'Casa Central / Local', shortLabel: 'Casa Central' },
];

export const BRANCH_LABEL_MAP: Record<string, string> = {
  santaRosa: 'Santa Rosa (La Pampa)',
  america: 'América (Buenos Aires)',
  local: 'Casa Central / Local',
  total: 'Multi-Depósito',
  pendiente: 'Pendiente de retiro',
};

export const BRANCH_SHORT_MAP: Record<string, string> = {
  santaRosa: 'Santa Rosa',
  america: 'América',
  local: 'Local',
  total: 'Multi',
  pendiente: 'Pend.',
};

export function getBranchStockForTire(tire: Tire, branch: AnySaleBranch): number {
  if (branch === 'santaRosa') return Number(tire.stockSantaRosa ?? 0);
  if (branch === 'america') return Number(tire.stockAmerica ?? 0);
  if (branch === 'local') return Number(tire.stockLocal ?? 0);
  return (
    Number(tire.stockSantaRosa ?? 0) +
    Number(tire.stockAmerica ?? 0) +
    Number(tire.stockLocal ?? 0)
  );
}

export function pickBestBranchForTire(
  tire: Tire,
  preferred: ConcreteBranch
): ConcreteBranch {
  if (getBranchStockForTire(tire, preferred) > 0) return preferred;
  const order: ConcreteBranch[] = ['santaRosa', 'america', 'local'];
  for (const b of order) {
    if (getBranchStockForTire(tire, b) > 0) return b;
  }
  return preferred;
}

export function pickBestAlternativeBranch(
  tire: Tire,
  excludeBranch: ConcreteBranch
): ConcreteBranch {
  const others: ConcreteBranch[] = (['santaRosa', 'america', 'local'] as ConcreteBranch[]).filter(
    (b) => b !== excludeBranch
  );
  // Pick the other depot with the most stock
  const sorted = [...others].sort(
    (a, b) => getBranchStockForTire(tire, b) - getBranchStockForTire(tire, a)
  );
  if (getBranchStockForTire(tire, sorted[0]) > 0) {
    return sorted[0];
  }
  return others[0] || excludeBranch;
}

export function computeMultiDepotSplitPlan(
  tire: Tire,
  totalQty: number,
  preferredBranch: ConcreteBranch
): Array<{ branch: ConcreteBranch; quantity: number }> {
  if (totalQty <= 0) return [];
  const allBranches: ConcreteBranch[] = ['santaRosa', 'america', 'local'];
  const otherBranches = allBranches
    .filter((b) => b !== preferredBranch)
    .sort((a, b) => getBranchStockForTire(tire, b) - getBranchStockForTire(tire, a));

  const orderedBranches = [preferredBranch, ...otherBranches];
  const allocations: Array<{ branch: ConcreteBranch; quantity: number }> = [];
  let remaining = totalQty;

  for (const b of orderedBranches) {
    if (remaining <= 0) break;
    const avail = getBranchStockForTire(tire, b);
    if (avail <= 0) continue;
    const take = Math.min(remaining, avail);
    allocations.push({ branch: b, quantity: take });
    remaining -= take;
  }

  if (remaining > 0) {
    if (allocations.length > 0) {
      allocations[0].quantity += remaining;
    } else {
      allocations.push({ branch: preferredBranch, quantity: totalQty });
    }
  }

  return allocations;
}

export function mapMethodToPriceType(method: PaymentMethodType): NonNullable<SaleItem['priceType']> {
  switch (method) {
    case 'credito_1_pago':
      return 'cuota1';
    case 'credito_4_pagos':
      return 'cuota4';
    case 'credito_20_pagos':
      return 'cuota20';
    case 'bna_3_pagos':
      return 'bna3';
    case 'bna_6_pagos':
      return 'bna6';
    case 'bna_9_pagos':
      return 'bna9';
    case 'bna_12_pagos':
      return 'bna12';
    case 'bna_15_pagos':
      return 'bna15';
    case 'bna_18_pagos':
      return 'bna18';
    case 'bna_20_pagos':
      return 'bna20';
    case 'cheque_15_30':
      return 'cheque15_30';
    case 'cheque_30':
    case 'cheque':
      return 'cheque30';
    case 'cheque_60':
      return 'cheque60';
    case 'cheque_90':
      return 'cheque90';
    case 'cheque_120':
      return 'cheque120';
    case 'cheque_150':
      return 'cheque150';
    case 'cheque_180':
      return 'cheque180';
    case 'cheque_210':
      return 'cheque210';
    case 'cheque_240':
      return 'cheque240';
    case 'cheque_270':
      return 'cheque270';
    case 'cheque_300':
      return 'cheque300';
    case 'cheque_10_pagos':
      return 'cheque10';
    case 'cheque_12_valores':
      return 'cheque12';
    case 'menonita':
      return 'menonita';
    case 'menonita_2':
      return 'menonita2';
    case 'mayorista':
      return 'mayorista';
    default:
      return 'contado';
  }
}

export function resolveTirePriceForMethod(
  tire: Tire,
  method: PaymentMethodType,
  estimateMissing: boolean
): {
  price: number;
  priceType: NonNullable<SaleItem['priceType']>;
  source: 'excel' | 'estimate' | 'fallback' | 'none';
} {
  const pricing = resolveTirePricing(tire, { estimateMissing });
  const priceType = mapMethodToPriceType(method);

  if (method === 'dividido') {
    const p = Math.round(pricing.contado || 0);
    return { price: p, priceType: 'contado', source: p > 0 ? 'excel' : 'none' };
  }

  const contadoFallback = () => {
    const p = Math.round(pricing.contado || 0);
    return { price: p, priceType: 'contado' as const, source: p > 0 ? ('fallback' as const) : ('none' as const) };
  };

  switch (priceType) {
    case 'cuota1':
      if (pricing.pampa1) return { price: Math.round(pricing.pampa1.total), priceType, source: pricing.pampa1.source };
      return contadoFallback();
    case 'cuota4':
      if (pricing.pampa4) return { price: Math.round(pricing.pampa4.total), priceType, source: pricing.pampa4.source };
      return contadoFallback();
    case 'cuota20':
      if (pricing.pampa20) return { price: Math.round(pricing.pampa20.total), priceType, source: pricing.pampa20.source };
      return contadoFallback();
    case 'bna3':
    case 'bna6':
    case 'bna9':
    case 'bna12':
    case 'bna15':
    case 'bna18':
    case 'bna20': {
      const term = parseInt(priceType.replace('bna', ''), 10);
      const bnaEntry = pricing.bna[term];
      if (bnaEntry) return { price: Math.round(bnaEntry.total), priceType, source: bnaEntry.source };
      return contadoFallback();
    }
    case 'cheque15_30': {
      const val = getChequeAmount(pricing, '15/30');
      if (val > 0) return { price: Math.round(val), priceType, source: pricing.chequeByKey['15/30']?.source || 'excel' };
      return contadoFallback();
    }
    case 'cheque30':
    case 'cheque60':
    case 'cheque90':
    case 'cheque120':
    case 'cheque150':
    case 'cheque180':
    case 'cheque210':
    case 'cheque240':
    case 'cheque270':
    case 'cheque300': {
      const days = priceType.replace('cheque', '');
      const key = `0/${days}`;
      const val = getChequeAmount(pricing, key);
      if (val > 0) return { price: Math.round(val), priceType, source: pricing.chequeByKey[key]?.source || 'excel' };
      return contadoFallback();
    }
    case 'cheque10':
      if (pricing.cheque10) return { price: Math.round(pricing.cheque10.total), priceType, source: pricing.cheque10.source };
      return contadoFallback();
    case 'cheque12':
      if (pricing.cheque12) return { price: Math.round(pricing.cheque12.total), priceType, source: pricing.cheque12.source };
      return contadoFallback();
    case 'menonita':
      if (pricing.menonita1) return { price: Math.round(pricing.menonita1.total), priceType, source: pricing.menonita1.source };
      return contadoFallback();
    case 'menonita2':
      if (pricing.menonita2) return { price: Math.round(pricing.menonita2.total), priceType, source: pricing.menonita2.source };
      return contadoFallback();
    case 'mayorista':
      if (pricing.mayorista) return { price: Math.round(pricing.mayorista.total), priceType, source: pricing.mayorista.source };
      return contadoFallback();
    case 'referenciaIva':
      if (pricing.referenciaIva > 0) return { price: Math.round(pricing.referenciaIva), priceType, source: 'excel' };
      return contadoFallback();
    default: {
      const p = Math.round(pricing.contado || 0);
      return { price: p, priceType: 'contado', source: p > 0 ? 'excel' : 'none' };
    }
  }
}

export function resolveTirePriceForSplit(
  tire: Tire,
  splits: PaymentSplitItem[],
  splitRows: SplitRowEvaluation[],
  estimateMissing: boolean,
  fallbackSingleMethod: SinglePaymentMethod = 'efectivo'
): {
  price: number;
  priceType: NonNullable<SaleItem['priceType']>;
  source: 'excel' | 'estimate' | 'fallback' | 'none';
} {
  const activeSplits = splits.filter((sp) => Number(sp.amount) > 0);
  if (activeSplits.length === 0) {
    const firstMethod = splits[0]?.method || fallbackSingleMethod;
    return resolveTirePriceForMethod(tire, firstMethod, estimateMissing);
  }

  const distinctMethods = Array.from(new Set(activeSplits.map((sp) => sp.method)));
  if (distinctMethods.length === 1) {
    return resolveTirePriceForMethod(tire, distinctMethods[0], estimateMissing);
  }

  const rowById = new Map(splitRows.map((r) => [r.id, r]));
  let totalWeight = 0;
  const entries = activeSplits.map((sp) => {
    const row = rowById.get(sp.id);
    const weight =
      row && row.methodRefTotal > 0
        ? Math.max(0, row.amount / row.methodRefTotal)
        : Math.max(0, Number(sp.amount) || 0);
    totalWeight += weight;
    const resolved = resolveTirePriceForMethod(tire, sp.method, estimateMissing);
    return { weight, resolved };
  });

  if (totalWeight <= 0) {
    return resolveTirePriceForMethod(tire, activeSplits[0].method, estimateMissing);
  }

  let weightedPrice = 0;
  let dominant = entries[0];
  let hasEstimate = false;

  for (const entry of entries) {
    weightedPrice += (entry.weight / totalWeight) * entry.resolved.price;
    if (entry.weight > dominant.weight) dominant = entry;
    if (entry.resolved.source === 'estimate') hasEstimate = true;
  }

  return {
    price: Math.round(weightedPrice),
    priceType: dominant.resolved.priceType,
    source: hasEstimate ? 'estimate' : dominant.resolved.source,
  };
}

export function getInstallmentSummary(method: PaymentMethodType, amount: number): string | null {
  if (!amount || amount <= 0) return null;
  if (method === 'credito_1_pago') return `1 pago de ${formatCurrency(amount)} (+10% Pampa)`;
  if (method === 'credito_4_pagos') return `4 cuotas de ${formatCurrency(Math.round(amount / 4))}`;
  if (method === 'credito_20_pagos') return `20 cuotas de ${formatCurrency(Math.round(amount / 20))}`;
  if (method === 'cheque_10_pagos') return `10 pagos de ${formatCurrency(Math.round(amount / 10))}`;
  if (method === 'cheque_12_valores') return `12 valores de ${formatCurrency(Math.round(amount / 12))}`;
  const bnaMatch = method.match(/^bna_(\d+)_pagos$/);
  if (bnaMatch) {
    const n = parseInt(bnaMatch[1], 10);
    return `${n} cuotas BNA de ${formatCurrency(Math.round(amount / n))}`;
  }
  return null;
}

export interface SplitRowEvaluation {
  id: string;
  method: SinglePaymentMethod;
  amount: number;
  methodRefTotal: number;
  sharePct: number;
  remainingForRow: number;
  installmentSummary: string | null;
}

export interface SplitPaymentEvaluation {
  rows: SplitRowEvaluation[];
  splitsSum: number;
  totalCoveredPct: number;
  remainingPct: number;
  referenceTotal: number;
  diffAmount: number; // > 0 means excede, < 0 means falta
  isBalanced: boolean;
  allSameRefTotal: boolean;
  diffNote: string | null;
}

export function computeCartTotalForMethod(
  items: SaleItemDraft[],
  method: SinglePaymentMethod,
  discountAmount: number,
  surchargeAmount: number,
  estimateMissing: boolean
): number {
  const subtotal = items.reduce((acc, it) => {
    const unit =
      it.customPrice !== undefined
        ? it.customPrice
        : resolveTirePriceForMethod(it.tire, method, estimateMissing).price;
    return acc + Math.max(0, Math.round(it.quantity * unit));
  }, 0);
  return Math.max(0, Math.round(subtotal - discountAmount + surchargeAmount));
}

export function evaluateSplitPayments(
  items: SaleItemDraft[],
  splits: PaymentSplitItem[],
  discountAmount: number,
  surchargeAmount: number,
  estimateMissing: boolean,
  fallbackBaseTotal: number
): SplitPaymentEvaluation {
  const refCache = new Map<SinglePaymentMethod, number>();
  const getMethodRef = (method: SinglePaymentMethod) => {
    const cached = refCache.get(method);
    if (cached !== undefined) return cached;
    const computed = computeCartTotalForMethod(
      items,
      method,
      discountAmount,
      surchargeAmount,
      estimateMissing
    );
    refCache.set(method, computed);
    return computed;
  };

  const baseRows = splits.map((sp) => {
    const methodRefTotal = getMethodRef(sp.method);
    const amount = Math.max(0, Number(sp.amount) || 0);
    const sharePct = methodRefTotal > 0 ? (amount / methodRefTotal) * 100 : 0;
    return {
      id: sp.id,
      method: sp.method,
      amount,
      methodRefTotal,
      sharePct,
      installmentSummary: getInstallmentSummary(sp.method, amount),
    };
  });

  const splitsSum = Math.round(baseRows.reduce((acc, r) => acc + r.amount, 0));
  const totalCoveredPct = baseRows.reduce((acc, r) => acc + r.sharePct, 0);
  const remainingPct = 100 - totalCoveredPct;

  const uniqueRefs = new Set(baseRows.map((r) => r.methodRefTotal).filter((v) => v > 0));
  const allSameRefTotal = uniqueRefs.size === 1;

  let referenceTotal = fallbackBaseTotal;
  if (allSameRefTotal) {
    referenceTotal = Array.from(uniqueRefs)[0];
  } else if (totalCoveredPct > 0.01 && splitsSum > 0) {
    referenceTotal = Math.round(splitsSum / (totalCoveredPct / 100));
  } else if (baseRows.length > 0 && baseRows[0].methodRefTotal > 0) {
    referenceTotal = baseRows[0].methodRefTotal;
  }

  const diffAmount = Math.round(splitsSum - referenceTotal);
  const isBalanced =
    items.length === 0
      ? splitsSum === 0
      : Math.abs(remainingPct) <= 0.15 || Math.abs(diffAmount) <= 10;

  const rows: SplitRowEvaluation[] = baseRows.map((r) => {
    const otherPct = totalCoveredPct - r.sharePct;
    const neededPct = Math.max(0, 100 - otherPct);
    const remainingForRow =
      r.methodRefTotal > 0 ? Math.max(0, Math.round((neededPct / 100) * r.methodRefTotal)) : 0;
    return {
      ...r,
      remainingForRow,
    };
  });

  let diffNote: string | null = null;
  if (!isBalanced && items.length > 0) {
    const absDiff = Math.abs(diffAmount);
    const absPct = Math.abs(remainingPct);
    const pctLabel = absPct.toLocaleString('es-AR', {
      minimumFractionDigits: absPct >= 1 ? 0 : 1,
      maximumFractionDigits: 1,
    });
    const detail =
      diffAmount > 0
        ? `Excede por ${formatCurrency(absDiff)} (${pctLabel}%)`
        : `Falta ${formatCurrency(absDiff)} (${pctLabel}%)`;
    diffNote = `Pago dividido con diferencia: ${detail} — Cobrado: ${formatCurrency(splitsSum)} vs. Ref. según medios: ${formatCurrency(referenceTotal)}`;
  }

  return {
    rows,
    splitsSum,
    totalCoveredPct,
    remainingPct,
    referenceTotal,
    diffAmount,
    isBalanced,
    allSameRefTotal,
    diffNote,
  };
}

export function getMethodBucket(method: PaymentMethodType): 'efectivo' | 'tarjeta' | 'transferencia' | 'cheque' | 'otro' {
  if (method === 'efectivo') return 'efectivo';
  if (method === 'transferencia' || method === 'mp_qr') return 'transferencia';
  if (method === 'cheque' || method.startsWith('cheque_')) return 'cheque';
  if (method === 'debito' || method === 'mp_tarjeta' || method.startsWith('credito_') || method.startsWith('bna_')) return 'tarjeta';
  return 'otro';
}

export function describeSalePayment(sale: Sale): string {
  const pd = sale.paymentDetails;
  if (pd?.isSplit && Array.isArray(pd.splits) && pd.splits.length > 0) {
    return pd.splits
      .map((sp) => `${PAYMENT_LABEL_MAP[sp.method] || sp.method}: ${formatCurrency(sp.amount)}`)
      .join(' + ');
  }
  return PAYMENT_LABEL_MAP[pd?.method || 'efectivo'] || pd?.method || 'Efectivo';
}

export function getSegmentBadgeLabel(tire: Tire): 'Camión' | 'Calle' {
  return inferTireSegment(tire) === 'camion' ? 'Camión' : 'Calle';
}

export function consolidateSaleItemsForReceipt(items: SaleItem[]): SaleItem[] {
  const map = new Map<string, SaleItem>();
  for (const it of items) {
    const key = [
      (it.tireId || '').trim().toLowerCase(),
      (it.marca || '').trim().toLowerCase(),
      (it.modelo || '').trim().toLowerCase(),
      (it.dimensiones || '').trim().toLowerCase(),
      (it.indice || '').trim().toLowerCase(),
      Math.round(it.unitPrice || 0),
    ].join('|');
    const itemPending = it.branch === 'pendiente' ? it.quantity : Math.max(0, it.pendingQty || 0);
    const existing = map.get(key);
    if (existing) {
      const nextBranch =
        existing.branch === 'pendiente'
          ? it.branch
          : it.branch === 'pendiente'
          ? existing.branch
          : existing.branch === it.branch
          ? existing.branch
          : 'total';
      map.set(key, {
        ...existing,
        quantity: existing.quantity + it.quantity,
        subtotal: existing.subtotal + it.subtotal,
        branch: nextBranch,
        pendingQty: (existing.pendingQty || 0) + itemPending,
      });
    } else {
      map.set(key, { ...it, pendingQty: itemPending });
    }
  }
  return Array.from(map.values());
}

export function buildSaleWhatsAppText(
  sale: Sale,
  businessInfo?: CommercialConfig['businessInfo']
): string {
  const company = businessInfo?.companyName || COMPANY_INFO.name;
  const receiptItems = consolidateSaleItemsForReceipt(sale.items);
  const lines: string[] = [
    `*${company.toUpperCase()} — COMPROBANTE DE VENTA*`,
    `Comprobante: *${sale.receiptNumber}*${sale.status === 'anulada' ? ' *(ANULADA)*' : ''}`,
    `Fecha: ${sale.dateDisplay} · ${sale.timeDisplay} hs`,
    `Depósito / Sucursal: ${sale.branchName}`,
    `Cliente: *${sale.clientName || 'Consumidor Final'}*`,
  ];

  if (sale.clientDoc) lines.push(`DNI / CUIT: ${sale.clientDoc}`);
  if (sale.clientVehicle) lines.push(`Vehículo: ${sale.clientVehicle}`);
  lines.push('─────────────────────');
  lines.push('*DETALLE DE NEUMÁTICOS:*');

  receiptItems.forEach((it, idx) => {
    lines.push(
      `${idx + 1}. *${it.marca.toUpperCase()} ${it.modelo}* (${it.dimensiones})`
    );
    lines.push(
      `   ${it.quantity} un. × ${formatCurrency(it.unitPrice)} = *${formatCurrency(it.subtotal)}*`
    );
  });

  lines.push('─────────────────────');
  if (sale.discountAmount && sale.discountAmount > 0) {
    lines.push(`Subtotal: ${formatCurrency(sale.subtotalAmount || sale.totalAmount + sale.discountAmount)}`);
    lines.push(`Descuento: -${formatCurrency(sale.discountAmount)}`);
  }
  if (sale.surchargeAmount && sale.surchargeAmount > 0) {
    lines.push(`Recargo: +${formatCurrency(sale.surchargeAmount)}`);
  }
  lines.push(`*TOTAL (${sale.totalUnits} un.): ${formatCurrency(sale.totalAmount)}*`);
  lines.push('');
  lines.push(`*FORMA DE PAGO:* ${PAYMENT_LABEL_MAP[sale.paymentDetails.method] || sale.paymentDetails.method}`);

  if (sale.paymentDetails.isSplit && sale.paymentDetails.splits) {
    sale.paymentDetails.splits.forEach((sp, i) => {
      const inst = getInstallmentSummary(sp.method, sp.amount);
      const extras = [
        inst,
        sp.chequePlazos ? `Plazo: ${sp.chequePlazos}` : null,
        sp.chequeBanco ? `Banco: ${sp.chequeBanco}` : null,
        sp.chequeNumero ? `Ch. N° ${sp.chequeNumero}` : null,
        sp.transferRef ? `Ref: ${sp.transferRef}` : null,
        sp.mpOperationId ? `Op MP: ${sp.mpOperationId}` : null,
        sp.cardBrand ? `${sp.cardBrand}${sp.cardCoupon ? ` Cupón ${sp.cardCoupon}` : ''}` : null,
      ].filter(Boolean);
      lines.push(
        `  ${i + 1}. ${PAYMENT_LABEL_MAP[sp.method]}: *${formatCurrency(sp.amount)}*${extras.length ? ` (${extras.join(' · ')})` : ''}`
      );
    });
  } else {
    const inst = getInstallmentSummary(sale.paymentDetails.method, sale.totalAmount);
    if (inst) lines.push(`  • ${inst}`);
    if (sale.paymentDetails.chequePlazos) lines.push(`  • Plazos: ${sale.paymentDetails.chequePlazos}`);
    if (sale.paymentDetails.chequeBanco) lines.push(`  • Banco: ${sale.paymentDetails.chequeBanco}`);
    if (sale.paymentDetails.chequeNumero) lines.push(`  • Cheque N°: ${sale.paymentDetails.chequeNumero}`);
    if (sale.paymentDetails.transferRef) lines.push(`  • Ref. Transferencia: ${sale.paymentDetails.transferRef}`);
    if (sale.paymentDetails.mpOperationId) lines.push(`  • Operación MP: ${sale.paymentDetails.mpOperationId}`);
    if (sale.paymentDetails.cardBrand || sale.paymentDetails.cardCoupon) {
      lines.push(`  • Terminal: ${[sale.paymentDetails.cardBrand, sale.paymentDetails.cardCoupon ? `Cupón ${sale.paymentDetails.cardCoupon}` : ''].filter(Boolean).join(' · ')}`);
    }
  }

  lines.push('');
  if (sale.delivered) {
    lines.push('✓ *ENTREGA:* Neumáticos entregados');
  }
  lines.push('✓ *PICOS NUEVOS Y COLOCACIÓN SIN CARGO*');
  if (sale.notes) lines.push(`Notas: ${sale.notes}`);
  lines.push(
    `Santa Rosa: ${COMPANY_INFO.branches.santaRosa.phoneDisplay} | América: ${COMPANY_INFO.branches.america.phoneDisplay}`
  );

  return lines.join('\n');
}

function buildSalePaymentLines(sale: Sale): string[] {
  const paymentLines: string[] = [];
  if (sale.paymentDetails.isSplit && sale.paymentDetails.splits?.length) {
    paymentLines.push('Desglose Pago Dividido:');
    sale.paymentDetails.splits.forEach((sp, i) => {
      const inst = getInstallmentSummary(sp.method, sp.amount);
      const meta = [
        inst,
        sp.chequePlazos ? `Plazo: ${sp.chequePlazos}` : null,
        sp.chequeBanco ? `Banco: ${sp.chequeBanco}` : null,
        sp.chequeNumero ? `Ch. ${sp.chequeNumero}` : null,
        sp.transferRef ? `Ref: ${sp.transferRef}` : null,
        sp.mpOperationId ? `MP: ${sp.mpOperationId}` : null,
        sp.cardBrand ? `${sp.cardBrand}${sp.cardCoupon ? ` (${sp.cardCoupon})` : ''}` : null,
      ]
        .filter(Boolean)
        .join(' · ');
      paymentLines.push(
        `${i + 1}. ${PAYMENT_LABEL_MAP[sp.method] || sp.method}: ${formatCurrency(sp.amount)}${meta ? ` [${meta}]` : ''}`
      );
    });
  } else {
    paymentLines.push(PAYMENT_LABEL_MAP[sale.paymentDetails.method] || sale.paymentDetails.method);
    const inst = getInstallmentSummary(sale.paymentDetails.method, sale.totalAmount);
    if (inst) paymentLines.push(inst);
    if (sale.paymentDetails.chequePlazos) paymentLines.push(`Plazos: ${sale.paymentDetails.chequePlazos}`);
    if (sale.paymentDetails.chequeBanco) paymentLines.push(`Banco: ${sale.paymentDetails.chequeBanco}`);
    if (sale.paymentDetails.chequeNumero) paymentLines.push(`Cheque N°: ${sale.paymentDetails.chequeNumero}`);
    if (sale.paymentDetails.transferRef) paymentLines.push(`Ref. Transferencia: ${sale.paymentDetails.transferRef}`);
    if (sale.paymentDetails.mpOperationId) paymentLines.push(`Operación MP: ${sale.paymentDetails.mpOperationId}`);
    if (sale.paymentDetails.cardBrand || sale.paymentDetails.cardCoupon) {
      paymentLines.push(
        `Tarjeta / Terminal: ${[sale.paymentDetails.cardBrand, sale.paymentDetails.cardCoupon ? `Cupón ${sale.paymentDetails.cardCoupon}` : ''].filter(Boolean).join(' · ')}`
      );
    }
  }
  return paymentLines;
}

function renderSaleReceiptCopyOnA5(
  doc: jsPDF,
  sale: Sale,
  businessInfo: CommercialConfig['businessInfo'] | undefined,
  offsetX: number,
  logoDataUrl: string | null,
  brandStripUrl: string | null
): void {
  // Exact A4 landscape sheet (297 x 210 mm) split into two A5 portrait halves (148.5 x 210 mm).
  // Scale virtual A4 portrait layout (210 x 297 mm) uniformly into each A5 half.
  const A4_LANDSCAPE_W = 297;
  const HALF_W = 148.5;
  const s = Math.min(HALF_W / 210, 210 / 297); // ≈ 0.70707
  const hPadOffset = (HALF_W - 210 * s) / 2;

  const sx = (x: number) => offsetX + hPadOffset + x * s;
  const sy = (y: number) => y * s;
  const sv = (v: number) => v * s;
  const sp = (pt: number) => pt * s;

  let curPage = 1;
  doc.setPage(1);

  const advanceToNewPage = (): number => {
    curPage += 1;
    if (doc.getNumberOfPages() < curPage) {
      doc.addPage('a4', 'landscape');
    }
    doc.setPage(curPage);
    return 18;
  };

  // 1. Top subtle monochrome hairline accent (ink-saving B&W print)
  doc.setDrawColor(30, 30, 30);
  doc.setLineWidth(sv(0.65));
  doc.line(sx(14), sy(2.2), sx(196), sy(2.2));

  // 2. White Store Header with Monochrome COTTA Vector Logo
  if (logoDataUrl) {
    doc.addImage(logoDataUrl, 'PNG', sx(14), sy(5.0), sv(41), sv(16.8), undefined, 'FAST');
  } else {
    doc.setTextColor(0, 0, 0);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(sp(18));
    doc.text((businessInfo?.companyName || COMPANY_INFO.name).toUpperCase(), sx(14), sy(14));
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(sp(7.5));
  doc.setTextColor(17, 17, 17);
  doc.text('VENTAS POR MAYOR Y MENOR', sx(14), sy(24.4));

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(sp(8.2));
  doc.setTextColor(65, 65, 65);
  doc.text(
    `Santa Rosa: ${COMPANY_INFO.branches.santaRosa.phoneDisplay}  ·  América: ${COMPANY_INFO.branches.america.phoneDisplay}`,
    sx(14),
    sy(28.6)
  );

  // Right Official Store Receipt Box (white fill + crisp black border — max ink saving)
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(25, 25, 25);
  doc.setLineWidth(sv(0.45));
  doc.rect(sx(138), sy(5.2), sv(58), sv(23.4), 'FD');
  doc.setLineWidth(sv(0.65));
  doc.line(sx(138), sy(6.5), sx(196), sy(6.5));

  doc.setTextColor(35, 35, 35);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(sp(7.2));
  doc.text(
    sale.status === 'anulada' ? 'COMPROBANTE ANULADO' : 'COMPROBANTE DE VENTA',
    sx(167),
    sy(12.2),
    { align: 'center' }
  );
  doc.setTextColor(0, 0, 0);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(sp(11.5));
  doc.text(sale.receiptNumber, sx(167), sy(19.4), { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(sp(7));
  doc.setTextColor(70, 70, 70);
  doc.text(`${sale.dateDisplay} · ${sale.timeDisplay} hs`, sx(167), sy(25.0), { align: 'center' });

  // Strong store header divider rule
  doc.setDrawColor(25, 25, 25);
  doc.setLineWidth(sv(0.55));
  doc.line(sx(14), sy(31.8), sx(196), sy(31.8));

  // 3. Client & Operation Metadata Grid (pure white fill, clean crisp hairline frame)
  let y = 35.3;
  doc.setDrawColor(95, 95, 95);
  doc.setLineWidth(sv(0.28));
  doc.setFillColor(255, 255, 255);
  doc.rect(sx(14), sy(y), sv(182), sv(21.5), 'FD');

  // Bilateral hairline divider
  doc.setDrawColor(175, 175, 175);
  doc.line(sx(105), sy(y + 3.2), sx(105), sy(y + 18.3));

  doc.setTextColor(75, 75, 75);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(sp(7));
  doc.text('CLIENTE / RAZÓN SOCIAL', sx(18), sy(y + 5.2));
  doc.text('VEHÍCULO / PATENTE', sx(18), sy(y + 14.2));
  doc.text('FECHA Y HORA', sx(109), sy(y + 5.2));
  doc.text('DEPÓSITO / OPERADOR', sx(109), sy(y + 14.2));

  doc.setTextColor(0, 0, 0);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(sp(9.4));
  doc.text(
    `${sale.clientName || 'Consumidor Final'}${sale.clientDoc ? ` (${sale.clientDoc})` : ''}`,
    sx(18),
    sy(y + 9.4),
    { maxWidth: sv(83) }
  );
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(sp(8.5));
  doc.text(
    [sale.clientVehicle || 'Sin especificar', sale.clientPhone ? `Tel: ${sale.clientPhone}` : '']
      .filter(Boolean)
      .join('  ·  '),
    sx(18),
    sy(y + 18.2),
    { maxWidth: sv(83) }
  );

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(sp(9.4));
  doc.text(`${sale.dateDisplay} · ${sale.timeDisplay} hs`, sx(109), sy(y + 9.4), { maxWidth: sv(83) });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(sp(8.5));
  const fullBranchOp = `${sale.branchName} · Op: ${sale.operatorUsername}`;
  const cleanBranchName = sale.branchName.replace(/\s*\([^)]*\)/, '');
  const branchOpText =
    doc.getTextWidth(fullBranchOp) <= sv(83)
      ? fullBranchOp
      : `${cleanBranchName} · Op: ${sale.operatorUsername}`;
  doc.text(branchOpText, sx(109), sy(y + 18.2), { maxWidth: sv(83) });

  y += 25.5;

  if (sale.status === 'anulada') {
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(sv(0.55));
    doc.rect(sx(14), sy(y), sv(182), sv(9), 'FD');
    doc.setTextColor(0, 0, 0);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(sp(8.5));
    doc.text(
      `[ ANULADO ] COMPROBANTE ANULADO${sale.cancelReason ? ` — Motivo: ${sale.cancelReason}` : ''}`,
      sx(105),
      sy(y + 5.8),
      { align: 'center' }
    );
    y += 12.5;
  }

  // 4. Items Pricing Table (white ink-saving header & rows with crisp dark lines)
  const receiptItems = consolidateSaleItemsForReceipt(sale.items);
  const paymentMethodLabel = sale.paymentDetails.isSplit
    ? 'Pago Dividido'
    : PAYMENT_LABEL_MAP[sale.paymentDetails.method] || sale.paymentDetails.method;

  const tableMarginRight = A4_LANDSCAPE_W - sx(196);

  autoTable(doc, {
    startY: sy(y),
    margin: { left: sx(14), right: tableMarginRight, top: sy(12), bottom: sy(10) },
    head: [['Cant.', 'Neumático', 'Medida', 'Medio de Pago', 'P. Unitario', 'Subtotal']],
    body: receiptItems.map((it) => [
      `${it.quantity} un.`,
      `${it.marca.toUpperCase()} ${it.modelo}${it.indice ? ` (${it.indice})` : ''}`,
      it.dimensiones,
      paymentMethodLabel,
      formatCurrency(it.unitPrice),
      formatCurrency(it.subtotal),
    ]),
    styles: {
      fontSize: sp(10),
      cellPadding: { top: sv(3.2), bottom: sv(3.2), left: sv(2.8), right: sv(2.8) },
      minCellHeight: sv(11.5),
      valign: 'middle',
      fillColor: [255, 255, 255],
      textColor: [0, 0, 0],
      lineColor: [90, 90, 90],
      lineWidth: sv(0.25),
    },
    headStyles: {
      fillColor: [255, 255, 255],
      textColor: [0, 0, 0],
      fontStyle: 'bold',
      fontSize: sp(8.6),
      minCellHeight: sv(10),
      valign: 'middle',
      cellPadding: { top: sv(2.8), bottom: sv(2.8), left: sv(2.6), right: sv(2.6) },
      lineColor: [30, 30, 30],
      lineWidth: sv(0.35),
    },
    columnStyles: {
      0: { halign: 'center', fontStyle: 'bold', cellWidth: sv(16) },
      1: { halign: 'left', fontStyle: 'bold' },
      2: { halign: 'center', fontStyle: 'bold', cellWidth: sv(29) },
      3: { halign: 'center', fontStyle: 'bold', fontSize: sp(8.2), textColor: [0, 0, 0], cellWidth: sv(31) },
      4: { halign: 'right', cellWidth: sv(27) },
      5: { halign: 'right', fontStyle: 'bold', cellWidth: sv(29) },
    },
    alternateRowStyles: {
      fillColor: [255, 255, 255],
    },
    didDrawCell: (data) => {
      if (data.section === 'head') {
        doc.setDrawColor(20, 20, 20);
        doc.setLineWidth(sv(0.55));
        doc.line(
          data.cell.x,
          data.cell.y + data.cell.height,
          data.cell.x + data.cell.width,
          data.cell.y + data.cell.height
        );
      }
    },
  });

  curPage = doc.getCurrentPageInfo().pageNumber;
  let curY = (doc as any).lastAutoTable?.finalY ? (doc as any).lastAutoTable.finalY / s + 5 : y + 36;

  // 5. Payment Breakdown + Totals Box (pure white fill, black totals & sharp borders)
  const paymentLines = buildSalePaymentLines(sale);
  const hasAdjustments =
    Boolean(sale.discountAmount && sale.discountAmount > 0) ||
    Boolean(sale.surchargeAmount && sale.surchargeAmount > 0);
  const boxHeight = Math.max(hasAdjustments ? 32 : 26, 13 + paymentLines.length * 4.8);
  if (curY + boxHeight > 272) {
    curY = advanceToNewPage();
  }

  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(60, 60, 60);
  doc.setLineWidth(sv(0.3));
  doc.rect(sx(14), sy(curY), sv(182), sv(boxHeight), 'FD');

  // Vertical hairline divider inside payment box
  doc.setDrawColor(175, 175, 175);
  doc.line(sx(130), sy(curY + 3.2), sx(130), sy(curY + boxHeight - 3.2));

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(sp(8));
  doc.setTextColor(75, 75, 75);
  doc.text('MEDIO DE PAGO', sx(18), sy(curY + 5.8));

  paymentLines.forEach((line, idx) => {
    doc.setFont('helvetica', idx === 0 ? 'bold' : 'normal');
    doc.setFontSize(sp(idx === 0 ? 10.6 : 8.8));
    doc.setTextColor(0, 0, 0);
    doc.text(line, sx(18), sy(curY + 11.4 + idx * 4.8), { maxWidth: sv(108) });
  });

  // Right Total Summary inside Box
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(sp(8));
  doc.setTextColor(75, 75, 75);
  doc.text(`TOTAL (${sale.totalUnits} UNIDADES)`, sx(192), sy(curY + 5.8), { align: 'right' });

  let totalY = curY + 11.0;
  if (hasAdjustments) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(sp(8.4));
    doc.setTextColor(45, 45, 45);
    doc.text(`Sub: ${formatCurrency(sale.subtotalAmount || sale.totalAmount)}`, sx(192), sy(totalY), { align: 'right' });
    totalY += 4.0;
    if (sale.discountAmount && sale.discountAmount > 0) {
      doc.text(`Desc: -${formatCurrency(sale.discountAmount)}`, sx(192), sy(totalY), { align: 'right' });
      totalY += 4.0;
    }
    if (sale.surchargeAmount && sale.surchargeAmount > 0) {
      doc.text(`Rec: +${formatCurrency(sale.surchargeAmount)}`, sx(192), sy(totalY), { align: 'right' });
      totalY += 4.0;
    }
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(sp(18.5));
  doc.setTextColor(0, 0, 0);
  doc.text(
    formatCurrency(sale.totalAmount),
    sx(192),
    sy(Math.max(totalY + 2.4, curY + boxHeight - 6.2)),
    { align: 'right' }
  );

  curY += boxHeight + 5;

  // 6. Control de Retiro / Checklist (ink-saving white background & sharp black lines)
  const checkHeaderHeight = 7.5;
  if (curY + 32 > 272) {
    curY = advanceToNewPage();
  }

  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(40, 40, 40);
  doc.setLineWidth(sv(0.3));
  doc.rect(sx(14), sy(curY), sv(182), sv(checkHeaderHeight), 'FD');

  doc.setTextColor(0, 0, 0);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(sp(7.8));
  doc.text('CONTROL DE RETIRO', sx(17.5), sy(curY + 5));

  if (sale.delivered) {
    const delBadgeText = 'ENTREGADOS';
    const delBadgeW = 24;
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(sv(0.35));
    doc.rect(sx(196 - delBadgeW - 2.5), sy(curY + 1.3), sv(delBadgeW), sv(4.9), 'FD');
    doc.setTextColor(0, 0, 0);
    doc.setFontSize(sp(6.8));
    doc.text(delBadgeText, sx(196 - 2.5 - delBadgeW / 2), sy(curY + 4.8), { align: 'center' });
  }

  curY += checkHeaderHeight;

  const isDelivered = Boolean(sale.delivered);
  const deliveredDateStr = sale.deliveredAt
    ? new Date(sale.deliveredAt).toLocaleDateString('es-AR')
    : sale.dateDisplay;

  autoTable(doc, {
    startY: sy(curY),
    margin: { left: sx(14), right: tableMarginRight, top: sy(12), bottom: sy(10) },
    head: [['OK', 'Neumático / Medida', 'Compró', 'Retira', 'Pendientes']],
    body: receiptItems.map((it) => [
      '',
      `${it.marca.toUpperCase()} ${it.modelo} · ${it.dimensiones}`,
      `${it.quantity} un.`,
      '',
      '',
    ]),
    styles: {
      fontSize: sp(7.8),
      cellPadding: { top: sv(2.8), bottom: sv(2.8), left: sv(2.4), right: sv(2.4) },
      minCellHeight: sv(8.8),
      valign: 'middle',
      textColor: [0, 0, 0],
      lineColor: [75, 75, 75],
      lineWidth: sv(0.26),
      fillColor: [255, 255, 255],
    },
    headStyles: {
      fillColor: [255, 255, 255],
      textColor: [0, 0, 0],
      fontStyle: 'bold',
      fontSize: sp(7.3),
      minCellHeight: sv(6.4),
      valign: 'middle',
      cellPadding: sv(1.7),
      lineColor: [40, 40, 40],
      lineWidth: sv(0.32),
    },
    columnStyles: {
      0: { halign: 'center', cellWidth: sv(11) },
      1: { halign: 'left' },
      2: { halign: 'center', fontStyle: 'bold', cellWidth: sv(22) },
      3: { halign: 'center', cellWidth: sv(34) },
      4: { halign: 'center', cellWidth: sv(34) },
    },
    didDrawCell: (data) => {
      if (data.section === 'head') {
        doc.setDrawColor(20, 20, 20);
        doc.setLineWidth(sv(0.45));
        doc.line(
          data.cell.x,
          data.cell.y + data.cell.height,
          data.cell.x + data.cell.width,
          data.cell.y + data.cell.height
        );
        return;
      }
      if (data.section !== 'body') return;
      const item = receiptItems[data.row.index];
      if (data.column.index === 0) {
        const boxSize = sv(4);
        const bx = data.cell.x + (data.cell.width - boxSize) / 2;
        const by = data.cell.y + (data.cell.height - boxSize) / 2;
        doc.setFillColor(255, 255, 255);
        doc.setDrawColor(20, 20, 20);
        doc.setLineWidth(sv(0.38));
        doc.rect(bx, by, boxSize, boxSize, 'FD');
        if (isDelivered) {
          doc.setDrawColor(0, 0, 0);
          doc.setLineWidth(sv(0.55));
          doc.line(bx + sv(0.8), by + sv(2.1), bx + sv(1.7), by + sv(3.1));
          doc.line(bx + sv(1.7), by + sv(3.1), bx + sv(3.3), by + sv(1.0));
        }
      } else if (data.column.index === 3 || data.column.index === 4) {
        const lineY = data.cell.y + data.cell.height - sv(2.2);
        doc.setDrawColor(140, 140, 140);
        doc.setLineWidth(sv(0.25));
        doc.line(data.cell.x + sv(3.5), lineY, data.cell.x + data.cell.width - sv(10), lineY);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(sp(7.2));
        doc.setTextColor(90, 90, 90);
        doc.text('un.', data.cell.x + data.cell.width - sv(3.5), lineY, { align: 'right' });

        const hasExplicitPending = receiptItems.some((ri) => (ri.pendingQty || 0) > 0);
        if ((isDelivered || hasExplicitPending) && item) {
          const pend = isDelivered ? 0 : Math.min(item.quantity, Math.max(0, item.pendingQty || 0));
          const retira = Math.max(0, item.quantity - pend);
          const val = data.column.index === 3 ? String(retira) : String(pend);
          doc.setFont(
            'helvetica',
            data.column.index === 3 || (data.column.index === 4 && pend > 0) ? 'bold' : 'normal'
          );
          doc.setFontSize(sp(7.8));
          doc.setTextColor(
            data.column.index === 3 || (data.column.index === 4 && pend > 0) ? 0 : 75,
            data.column.index === 3 || (data.column.index === 4 && pend > 0) ? 0 : 75,
            data.column.index === 3 || (data.column.index === 4 && pend > 0) ? 0 : 75
          );
          doc.text(val, data.cell.x + (data.cell.width - sv(6.5)) / 2, lineY - sv(0.8), {
            align: 'center',
          });
        }
      }
    },
  });

  curPage = doc.getCurrentPageInfo().pageNumber;
  curY = (doc as any).lastAutoTable?.finalY ? (doc as any).lastAutoTable.finalY / s : curY + 18;

  // Full-width Pickup Date Row attached to Checklist (white background, black frame)
  if (curY + 9 > 282) {
    curY = advanceToNewPage();
  }
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(75, 75, 75);
  doc.setLineWidth(sv(0.26));
  doc.rect(sx(14), sy(curY), sv(182), sv(8.5), 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(sp(7.5));
  doc.setTextColor(50, 50, 50);
  doc.text('Fecha retiro:', sx(17.5), sy(curY + 5.6));
  doc.setDrawColor(140, 140, 140);
  doc.line(sx(37.5), sy(curY + 5.9), sx(192.5), sy(curY + 5.9));
  if (isDelivered && deliveredDateStr) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(sp(7.8));
    doc.setTextColor(0, 0, 0);
    doc.text(deliveredDateStr, sx(40), sy(curY + 5.2));
  }

  curY += 12.5;

  // 7. Monochrome Partner Brands Strip + Outlined Service Banner + Notes & Signature
  if (curY + 37 > 284) {
    curY = advanceToNewPage();
  }

  if (brandStripUrl) {
    doc.addImage(brandStripUrl, 'PNG', sx(14), sy(curY), sv(182), sv(13.5), undefined, 'FAST');
    curY += 16;
  }

  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(75, 75, 75);
  doc.setLineWidth(sv(0.28));
  doc.rect(sx(14), sy(curY), sv(182), sv(7.5), 'FD');
  doc.setTextColor(0, 0, 0);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(sp(8.2));
  doc.text('PICOS NUEVOS Y COLOCACIÓN SIN CARGO', sx(105), sy(curY + 5), { align: 'center' });

  const notesY = curY + 12;
  doc.setTextColor(45, 45, 45);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(sp(7.4));
  const rawFooterNote = (businessInfo?.receiptFooterNote || '').trim();
  const footerNoteText =
    rawFooterNote && !/garant[ií]a/i.test(rawFooterNote)
      ? rawFooterNote
      : 'Calidad verificada en neumáticos y colocación. Revisar la presión de inflado cada 15 días.';
  const pdfObsLines: string[] = sale.notes
    ? doc.splitTextToSize(`Observaciones: ${sale.notes}`, sv(125))
    : [];
  const pdfFooterLines: string[] = doc.splitTextToSize(footerNoteText, sv(125));
  let textCursorY = notesY;
  if (pdfObsLines.length > 0) {
    doc.text(pdfObsLines, sx(14), sy(textCursorY));
    textCursorY += pdfObsLines.length * 3.6 + 1.2;
  }
  doc.text(pdfFooterLines, sx(14), sy(textCursorY));
  const leftNotesEnd = textCursorY + pdfFooterLines.length * 3.6;

  doc.setDrawColor(40, 40, 40);
  doc.setLineWidth(sv(0.28));
  doc.line(sx(146), sy(notesY + 4.5), sx(196), sy(notesY + 4.5));
  doc.setTextColor(45, 45, 45);
  doc.setFontSize(sp(7));
  doc.text('Firma / Conformidad', sx(171), sy(notesY + 8.2), { align: 'center' });

  const notesEndMm = Math.max(notesY + 10.5, leftNotesEnd + 2);

  // 8. Reactive Bottom-Anchored Ink-Saving B&W Instagram QR Promo Footer
  const pageBottomTarget = 287;
  const minPromoH = 24;
  const maxPromoH = 74;
  const availablePromoSpace = pageBottomTarget - (notesEndMm + 6);

  let promoH: number;
  let promoY: number;
  if (availablePromoSpace >= minPromoH) {
    promoH = Math.min(maxPromoH, availablePromoSpace);
    promoY = pageBottomTarget - promoH;
  } else {
    advanceToNewPage();
    promoH = 68;
    promoY = pageBottomTarget - promoH;
  }

  const instagramUrl = COMPANY_INFO.instagram;
  const socialHandle = COMPANY_INFO.socialHandle || '@cotta.neumaticos';
  const scale = Math.max(0, Math.min(1, (promoH - minPromoH) / (maxPromoH - minPromoH)));

  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(80, 80, 80);
  doc.setLineWidth(sv(0.3));
  doc.rect(sx(14), sy(promoY), sv(182), sv(promoH), 'FD');

  // Subtle thin monochrome left accent bar
  const stripeW = 0.7 + 0.3 * scale;
  doc.setFillColor(30, 30, 30);
  doc.rect(sx(14), sy(promoY), sv(stripeW), sv(promoH), 'F');

  // Vertically Centered Framed Vector QR Box (pure black on white for crisp scanning)
  const qrPad = 2 + 4.5 * scale;
  const qrBoxSize = Math.min(promoH - qrPad * 2, 20 + 36 * scale);
  const qrBoxX = 14 + stripeW + 3 + scale * 3;
  const qrBoxY = promoY + (promoH - qrBoxSize) / 2;

  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(35, 35, 35);
  doc.setLineWidth(sv(0.3 + 0.1 * scale));
  doc.rect(sx(qrBoxX), sy(qrBoxY), sv(qrBoxSize), sv(qrBoxSize), 'FD');

  const qrData = getQrCodeMatrix(instagramUrl);
  const qrQuiet = 2;
  const qrInnerPad = 1 + scale * 1.2;
  const qrDrawArea = qrBoxSize - qrInnerPad * 2;
  const qrCell = qrDrawArea / (qrData.size + qrQuiet * 2);
  doc.setFillColor(0, 0, 0);
  for (let r = 0; r < qrData.size; r++) {
    for (let c = 0; c < qrData.size; c++) {
      if (qrData.matrix[r][c]) {
        doc.rect(
          sx(qrBoxX + qrInnerPad + (c + qrQuiet) * qrCell),
          sy(qrBoxY + qrInnerPad + (r + qrQuiet) * qrCell),
          sv(qrCell + 0.04),
          sv(qrCell + 0.04),
          'F'
        );
      }
    }
  }

  // Right Marketing Copy Stack
  const promoTextX = qrBoxX + qrBoxSize + 4.5 + scale * 3.5;
  const promoRightPad = 4 + scale * 2.5;
  const textMaxW = 196 - promoRightPad - promoTextX;

  const badgePt = 6.8 + 1.6 * scale;
  const badgeH = 4.4 + 1.8 * scale;
  const titlePt = 10 + 5.5 * scale;
  const subPt = 7.6 + 2.4 * scale;
  const subStep = 3.2 + 1.2 * scale;
  const showPerkLine = promoH >= 42;
  const perkPt = 8 + 1.2 * scale;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(sp(subPt));
  const promoSubLines: string[] = doc.splitTextToSize(
    'Promos relámpago, cuotas sin interés, ingresos semanales y tips para cuidar tus neumáticos.',
    sv(textMaxW)
  );

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(sp(titlePt));
  const promoTitleLines: string[] = doc.splitTextToSize(
    '¡Seguinos en Instagram y enterate primero!',
    sv(textMaxW)
  );
  const titleStep = 4 + 2.1 * scale;

  const gap1 = 2.4 + 2.6 * scale;
  const gap2 = 1.6 + 2.0 * scale;
  const gap3 = showPerkLine ? 2.2 + 1.6 * scale : 0;
  const gap4 = 2.4 + 2.8 * scale;
  const ctaH = promoH >= 40 ? 6.6 + 2.2 * scale : 4;

  const totalStackH =
    badgeH +
    gap1 +
    promoTitleLines.length * titleStep +
    gap2 +
    promoSubLines.length * subStep +
    (showPerkLine ? gap3 + 3.5 : 0) +
    gap4 +
    ctaH;

  let curBlockY = promoY + Math.max(2.2, (promoH - totalStackH) / 2);

  // Outlined ink-saving label (no solid black fill)
  const badgeText = 'ESCANEÁ EL QR · COMUNIDAD COTTA';
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(sp(badgePt));
  const badgeW = Math.min(textMaxW - 1, doc.getTextWidth(badgeText) / s + 4.4);
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(40, 40, 40);
  doc.setLineWidth(sv(0.28));
  doc.rect(sx(promoTextX), sy(curBlockY), sv(badgeW), sv(badgeH), 'FD');
  doc.setTextColor(0, 0, 0);
  doc.text(badgeText, sx(promoTextX + 2.2), sy(curBlockY + badgeH * 0.7));
  curBlockY += badgeH + gap1 + titleStep * 0.65;

  // Headline
  doc.setTextColor(0, 0, 0);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(sp(titlePt));
  promoTitleLines.forEach((line, idx) => {
    doc.text(line, sx(promoTextX), sy(curBlockY + idx * titleStep));
  });
  curBlockY += (promoTitleLines.length - 1) * titleStep + gap2 + subStep * 0.85;

  // Sub-copy
  doc.setTextColor(60, 60, 60);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(sp(subPt));
  promoSubLines.forEach((line, idx) => {
    doc.text(line, sx(promoTextX), sy(curBlockY + idx * subStep));
  });
  curBlockY += (promoSubLines.length - 1) * subStep;

  if (showPerkLine) {
    curBlockY += gap3 + 2.8;
    doc.setTextColor(20, 20, 20);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(sp(perkPt));
    const perkLines: string[] = doc.splitTextToSize(
      'Calidad verificada · Asesoramiento directo · Stock al instante',
      sv(textMaxW - 2)
    );
    doc.text(perkLines[0], sx(promoTextX), sy(curBlockY));
  }

  // Bottom Instagram CTA Row (clean outlined frame instead of solid fill)
  const ctaTopY = curBlockY + gap4;
  if (promoH >= 40) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(sp(9 + 1.5 * scale));
    const pillTextW = doc.getTextWidth(socialHandle) / s;
    const igS = 3.4 + 0.8 * scale;
    const pillW = igS + 7.5 + pillTextW;
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(25, 25, 25);
    doc.setLineWidth(sv(0.35));
    doc.rect(sx(promoTextX), sy(ctaTopY), sv(pillW), sv(ctaH), 'FD');

    const igX = promoTextX + 3;
    const igY = ctaTopY + (ctaH - igS) / 2;
    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(sv(0.4));
    doc.roundedRect(sx(igX), sy(igY), sv(igS), sv(igS), sv(0.7), sv(0.7), 'S');
    doc.circle(sx(igX + igS / 2), sy(igY + igS / 2), sv(igS * 0.24), 'S');
    doc.setFillColor(0, 0, 0);
    doc.circle(sx(igX + igS * 0.75), sy(igY + igS * 0.25), sv(0.24), 'F');

    doc.setTextColor(0, 0, 0);
    doc.text(socialHandle, sx(igX + igS + 2), sy(ctaTopY + ctaH * 0.65));

    doc.setTextColor(75, 75, 75);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(sp(8 + 0.8 * scale));
    doc.text('Santa Rosa · América', sx(promoTextX + pillW + 4), sy(ctaTopY + ctaH * 0.64));
  } else {
    const igX = promoTextX;
    const igS = 3.2;
    const igY = ctaTopY;
    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(sv(0.38));
    doc.roundedRect(sx(igX), sy(igY), sv(igS), sv(igS), sv(0.7), sv(0.7), 'S');
    doc.circle(sx(igX + igS / 2), sy(igY + igS / 2), sv(0.72), 'S');
    doc.setFillColor(0, 0, 0);
    doc.circle(sx(igX + igS * 0.74), sy(igY + igS * 0.26), sv(0.22), 'F');

    doc.setTextColor(0, 0, 0);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(sp(8.8));
    doc.text(socialHandle, sx(promoTextX + 4.4), sy(igY + 2.6));
    const handleW = doc.getTextWidth(socialHandle) / s;

    doc.setTextColor(75, 75, 75);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(sp(7.4));
    doc.text('·  Santa Rosa  ·  América', sx(promoTextX + 4.4 + handleW + 2.5), sy(igY + 2.5));
  }
}

export async function exportSaleVectorPdf(
  sale: Sale,
  businessInfo?: CommercialConfig['businessInfo']
): Promise<void> {
  await ensurePartnerLogosLoaded();
  // A4 Landscape (297 x 210 mm) holding two identical B&W ink-saving A5 portrait copies (148.5 x 210 mm each)
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const logoBwDataUrl = getCottaLogoBwPngDataUrl();
  const brandStripBwUrl = getCottaBrandStripBwPngDataUrl();

  // Copy 1 (Left A5)
  renderSaleReceiptCopyOnA5(doc, sale, businessInfo, 0, logoBwDataUrl, brandStripBwUrl);

  // Copy 2 (Right A5)
  renderSaleReceiptCopyOnA5(doc, sale, businessInfo, 148.5, logoBwDataUrl, brandStripBwUrl);

  // Subtle dashed center cut guide on every page
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(145, 145, 145);
    doc.setLineWidth(0.25);
    doc.setLineDashPattern([2.2, 2.2], 0);
    doc.line(148.5, 3, 148.5, 207);
    doc.setLineDashPattern([], 0);
  }

  const safeReceipt = sale.receiptNumber.replace(/[^a-zA-Z0-9_-]/g, '');
  doc.save(`COTTA_Venta_${safeReceipt || sale.id}.pdf`);
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  if (words.length === 0) return [''];
  const lines: string[] = [];
  let current = words[0];
  for (let i = 1; i < words.length; i++) {
    const test = `${current} ${words[i]}`;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      lines.push(current);
      current = words[i];
    }
  }
  lines.push(current);
  return lines;
}

export async function exportSaleVectorPng(
  sale: Sale,
  businessInfo?: CommercialConfig['businessInfo']
): Promise<string> {
  await ensurePartnerLogosLoaded();
  const PX_PER_MM = 8; // 210mm * 8 = 1680px wide, 297mm * 8 = 2376px tall (A4 crisp)
  const mm = (v: number) => v * PX_PER_MM;
  const ptPx = (pt: number) => pt * 0.352778 * PX_PER_MM;
  const setFont = (
    ctx: CanvasRenderingContext2D,
    _family: 'sans' | 'mono',
    weight: 'normal' | 'bold',
    pt: number
  ) => {
    const fontFamily =
      '"Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
    ctx.font = `${weight} ${ptPx(pt)}px ${fontFamily}`;
  };

  // Offscreen canvas for measurement pass
  const measureCanvas = document.createElement('canvas');
  const mCtx = measureCanvas.getContext('2d');
  if (!mCtx) {
    throw new Error('No se pudo inicializar el lienzo para generar la imagen.');
  }

  const rawPngFooterNote = (businessInfo?.receiptFooterNote || '').trim();
  const footerNote =
    rawPngFooterNote && !/garant[ií]a/i.test(rawPngFooterNote)
      ? rawPngFooterNote
      : 'Calidad verificada en neumáticos y colocación. Revisar la presión de inflado cada 15 días.';

  let tableStartY = 60.8;
  if (sale.status === 'anulada') {
    tableStartY = 73.3;
  }

  // 4. Items Pricing Table measurement (182mm total, larger & higher contrast)
  const colWidths = [16, 50, 29, 31, 27, 29];
  const cellPad = 2.8;
  const lineStepMm = 4.4;
  const paymentMethodLabelPng = sale.paymentDetails.isSplit
    ? 'Pago Dividido'
    : PAYMENT_LABEL_MAP[sale.paymentDetails.method] || sale.paymentDetails.method;
  setFont(mCtx, 'sans', 'bold', 8.2);
  const wrappedPayMethod = wrapCanvasText(
    mCtx,
    paymentMethodLabelPng,
    mm(colWidths[3] - cellPad * 2)
  );
  setFont(mCtx, 'sans', 'bold', 10);
  const receiptItemsPng = consolidateSaleItemsForReceipt(sale.items);
  const measuredRows = receiptItemsPng.map((it) => {
    const tireText = `${it.marca.toUpperCase()} ${it.modelo}${it.indice ? ` (${it.indice})` : ''}`;
    const wrappedTire = wrapCanvasText(mCtx, tireText, mm(colWidths[1] - cellPad * 2));
    const maxLines = Math.max(wrappedTire.length, wrappedPayMethod.length);
    const rowH = Math.max(11.5, cellPad * 2 + maxLines * lineStepMm);
    return {
      qty: `${it.quantity} un.`,
      tireLines: wrappedTire,
      dim: it.dimensiones,
      payLines: wrappedPayMethod,
      unit: formatCurrency(it.unitPrice),
      sub: formatCurrency(it.subtotal),
      heightMm: rowH,
    };
  });

  const headHeightMm = 10;
  const totalTableHeightMm =
    headHeightMm +
    (measuredRows.length > 0
      ? measuredRows.reduce((acc, r) => acc + r.heightMm, 0)
      : 14);
  const paymentBoxY = tableStartY + totalTableHeightMm + 5;

  // 5. Payment lines measurement
  const rawPaymentLines = buildSalePaymentLines(sale);
  const wrappedPaymentEntries: Array<{ text: string; isTitle: boolean }> = [];
  rawPaymentLines.forEach((line, idx) => {
    setFont(mCtx, 'sans', idx === 0 ? 'bold' : 'normal', idx === 0 ? 10.6 : 8.8);
    const wrapped = wrapCanvasText(mCtx, line, mm(106));
    wrapped.forEach((wLine) => {
      wrappedPaymentEntries.push({ text: wLine, isTitle: idx === 0 });
    });
  });

  const hasAdjustments =
    Boolean(sale.discountAmount && sale.discountAmount > 0) ||
    Boolean(sale.surchargeAmount && sale.surchargeAmount > 0);
  const boxHeight = Math.max(
    hasAdjustments ? 32 : 26,
    13 + wrappedPaymentEntries.length * 4.8
  );

  // 6. Checklist Table measurement (182mm total)
  const checkHeaderY = paymentBoxY + boxHeight + 5;
  const checkHeaderBarH = 7.5;
  const checkCols = [11, 81, 22, 34, 34]; // sums to 182mm
  const checkColHeadH = 6.2;
  setFont(mCtx, 'sans', 'normal', 7.8);
  const measuredCheckRows = receiptItemsPng.map((it) => {
    const desc = `${it.marca.toUpperCase()} ${it.modelo} · ${it.dimensiones}`;
    const wrappedDesc = wrapCanvasText(mCtx, desc, mm(checkCols[1] - 4.8));
    const rowH = Math.max(8.8, 5.0 + wrappedDesc.length * 3.6);
    return {
      descLines: wrappedDesc,
      bought: `${it.quantity} un.`,
      heightMm: rowH,
    };
  });

  const checkBodyH =
    measuredCheckRows.length > 0
      ? measuredCheckRows.reduce((acc, r) => acc + r.heightMm, 0)
      : 10;
  const checkReceiverY = checkHeaderY + checkHeaderBarH + checkColHeadH + checkBodyH;
  const checkReceiverH = 8.5;

  const brandStripY = checkReceiverY + checkReceiverH + 4;
  const brandStripH = 13.5;
  const serviceBannerY = brandStripY + brandStripH + 2.5;
  const serviceBannerH = 7.5;
  const notesY = serviceBannerY + serviceBannerH + 4.5;

  setFont(mCtx, 'sans', 'normal', 7.4);
  const obsLines = sale.notes
    ? wrapCanvasText(mCtx, `Observaciones: ${sale.notes}`, mm(125))
    : [];
  const footerNoteLines = wrapCanvasText(mCtx, footerNote, mm(125));
  const leftNotesEnd =
    notesY +
    (obsLines.length > 0 ? obsLines.length * 3.6 + 1.2 : 0) +
    footerNoteLines.length * 3.6;
  const notesEndMm = Math.max(notesY + 10.5, leftNotesEnd + 2);

  // Full A4 proportions (210mm x 297mm minimum) with reactive bottom-anchored QR promo banner (up to 25% of document height)
  const minPageHeight = 297;
  const bottomMarginMm = 10;
  const minPromoH = 24;
  const maxPromoH = 74; // ~25% of 297mm A4 height
  const availableOnA4 = minPageHeight - bottomMarginMm - (notesEndMm + 6);

  let pageHeightMm: number;
  let promoH: number;
  let promoY: number;
  if (availableOnA4 >= minPromoH) {
    pageHeightMm = minPageHeight;
    promoH = Math.min(maxPromoH, availableOnA4);
    promoY = pageHeightMm - bottomMarginMm - promoH;
  } else {
    promoH = 38;
    pageHeightMm = notesEndMm + 6 + promoH + bottomMarginMm;
    promoY = pageHeightMm - bottomMarginMm - promoH;
  }

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(mm(210));
  canvas.height = Math.round(mm(pageHeightMm));
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('No se pudo generar la imagen PNG.');
  }

  // 1. A4 Crisp White Sheet
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Top Store Dual Accent Bar
  ctx.fillStyle = '#016bcc';
  ctx.fillRect(0, 0, mm(84), mm(2.2));
  ctx.fillStyle = '#142316';
  ctx.fillRect(mm(84), 0, mm(126), mm(2.2));

  // 2. White Store Header with Official COTTA Vector Logo
  drawCottaVectorLogoOnCanvas(ctx, mm(14), mm(5.0), mm(41), mm(16.8));

  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#142316';
  setFont(ctx, 'sans', 'bold', 7.5);
  ctx.fillText('VENTAS POR MAYOR Y MENOR', mm(14), mm(24.4));

  ctx.fillStyle = '#4b5563';
  setFont(ctx, 'sans', 'normal', 8.2);
  ctx.fillText(
    `Santa Rosa: ${COMPANY_INFO.branches.santaRosa.phoneDisplay}  ·  América: ${COMPANY_INFO.branches.america.phoneDisplay}`,
    mm(14),
    mm(28.6)
  );

  // Right Official Store Receipt Box (flush bottom aligned at 28.6mm with phone baseline)
  ctx.fillStyle = '#142316';
  ctx.fillRect(mm(138), mm(5.2), mm(58), mm(23.4));
  ctx.fillStyle = '#22c55e';
  ctx.fillRect(mm(138), mm(5.2), mm(58), mm(1.8));

  ctx.textAlign = 'center';
  ctx.fillStyle = sale.status === 'anulada' ? '#fecaca' : '#bbf7d0';
  setFont(ctx, 'sans', 'bold', 7.2);
  ctx.fillText(
    sale.status === 'anulada' ? 'COMPROBANTE ANULADO' : 'COMPROBANTE DE VENTA',
    mm(167),
    mm(12.2)
  );
  ctx.fillStyle = '#ffffff';
  setFont(ctx, 'sans', 'bold', 11.5);
  ctx.fillText(sale.receiptNumber, mm(167), mm(19.4));
  ctx.fillStyle = '#d1d5db';
  setFont(ctx, 'sans', 'normal', 6.8);
  ctx.fillText(`${sale.dateDisplay} · ${sale.timeDisplay} hs`, mm(167), mm(25.0));

  // Header divider rule
  ctx.strokeStyle = '#142316';
  ctx.lineWidth = mm(0.7);
  ctx.beginPath();
  ctx.moveTo(mm(14), mm(31.8));
  ctx.lineTo(mm(196), mm(31.8));
  ctx.stroke();

  // 3. Client & Operation Metadata Box
  const metaY = 35.3;
  ctx.fillStyle = '#f7f6f2';
  ctx.fillRect(mm(14), mm(metaY), mm(182), mm(21.5));
  ctx.strokeStyle = '#cfcbc2';
  ctx.lineWidth = mm(0.25);
  ctx.strokeRect(mm(14), mm(metaY), mm(182), mm(21.5));

  // Bilateral hairline divider
  ctx.strokeStyle = '#e0ddd5';
  ctx.beginPath();
  ctx.moveTo(mm(105), mm(metaY + 3.2));
  ctx.lineTo(mm(105), mm(metaY + 18.3));
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#5a5a5a';
  setFont(ctx, 'sans', 'bold', 7);
  ctx.fillText('CLIENTE / RAZÓN SOCIAL', mm(18), mm(metaY + 5.2));
  ctx.fillText('VEHÍCULO / PATENTE', mm(18), mm(metaY + 14.2));
  ctx.fillText('FECHA Y HORA', mm(109), mm(metaY + 5.2));
  ctx.fillText('DEPÓSITO / OPERADOR', mm(109), mm(metaY + 14.2));

  ctx.fillStyle = '#111111';
  setFont(ctx, 'sans', 'bold', 9.2);
  ctx.fillText(
    `${sale.clientName || 'Consumidor Final'}${sale.clientDoc ? ` (${sale.clientDoc})` : ''}`,
    mm(18),
    mm(metaY + 9.4),
    mm(83)
  );

  setFont(ctx, 'sans', 'normal', 8.5);
  ctx.fillText(
    [sale.clientVehicle || 'Sin especificar', sale.clientPhone ? `Tel: ${sale.clientPhone}` : '']
      .filter(Boolean)
      .join('  ·  '),
    mm(18),
    mm(metaY + 18.2),
    mm(83)
  );

  setFont(ctx, 'sans', 'bold', 9.2);
  ctx.fillText(`${sale.dateDisplay} · ${sale.timeDisplay} hs`, mm(109), mm(metaY + 9.4), mm(83));

  setFont(ctx, 'sans', 'normal', 8.5);
  const fullBranchOpPng = `${sale.branchName} · Op: ${sale.operatorUsername}`;
  const cleanBranchNamePng = sale.branchName.replace(/\s*\([^)]*\)/, '');
  const branchOpTextPng =
    ctx.measureText(fullBranchOpPng).width <= mm(83)
      ? fullBranchOpPng
      : `${cleanBranchNamePng} · Op: ${sale.operatorUsername}`;
  ctx.fillText(branchOpTextPng, mm(109), mm(metaY + 18.2), mm(83));

  // Cancelled Banner
  if (sale.status === 'anulada') {
    const cancelY = 60.8;
    ctx.fillStyle = '#fee2e2';
    ctx.fillRect(mm(14), mm(cancelY), mm(182), mm(9));
    ctx.strokeStyle = '#ef4444';
    ctx.strokeRect(mm(14), mm(cancelY), mm(182), mm(9));
    ctx.fillStyle = '#991b1b';
    ctx.textAlign = 'center';
    setFont(ctx, 'sans', 'bold', 8.5);
    ctx.fillText(
      `COMPROBANTE ANULADO${sale.cancelReason ? ` — Motivo: ${sale.cancelReason}` : ''}`,
      mm(105),
      mm(cancelY + 5.8)
    );
  }

  // 4. Items Pricing Table
  let curY = tableStartY;
  const headers = ['Cant.', 'Neumático', 'Medida', 'Medio de Pago', 'P. Unitario', 'Subtotal'];
  const headerAligns: Array<'center' | 'left' | 'right'> = [
    'center',
    'left',
    'center',
    'center',
    'right',
    'right',
  ];

  ctx.fillStyle = '#142316';
  ctx.fillRect(mm(14), mm(curY), mm(182), mm(headHeightMm));

  let colX = 14;
  ctx.textBaseline = 'middle';
  setFont(ctx, 'sans', 'bold', 8.6);
  headers.forEach((h, i) => {
    const w = colWidths[i];
    if (i > 0) {
      ctx.strokeStyle = '#2b422e';
      ctx.lineWidth = mm(0.28);
      ctx.beginPath();
      ctx.moveTo(mm(colX), mm(curY));
      ctx.lineTo(mm(colX), mm(curY + headHeightMm));
      ctx.stroke();
    }

    ctx.fillStyle = '#ffffff';
    ctx.textAlign = headerAligns[i];
    const tx =
      headerAligns[i] === 'center'
        ? colX + w / 2
        : headerAligns[i] === 'right'
        ? colX + w - cellPad
        : colX + cellPad;
    ctx.fillText(h, mm(tx), mm(curY + headHeightMm / 2));
    colX += w;
  });
  curY += headHeightMm;

  measuredRows.forEach((r, rowIdx) => {
    ctx.fillStyle = rowIdx % 2 === 1 ? '#faf9f6' : '#ffffff';
    ctx.fillRect(mm(14), mm(curY), mm(182), mm(r.heightMm));

    let cx = 14;
    colWidths.forEach((w) => {
      ctx.strokeStyle = '#142316';
      ctx.lineWidth = mm(0.28);
      ctx.strokeRect(mm(cx), mm(curY), mm(w), mm(r.heightMm));
      cx += w;
    });

    const midY = curY + r.heightMm / 2;
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#111111';

    let cX = 14;
    ctx.textAlign = 'center';
    setFont(ctx, 'sans', 'bold', 10);
    ctx.fillText(r.qty, mm(cX + colWidths[0] / 2), mm(midY));
    cX += colWidths[0];

    ctx.textAlign = 'left';
    setFont(ctx, 'sans', 'bold', 10);
    const firstLineMid = curY + (r.heightMm - (r.tireLines.length - 1) * lineStepMm) / 2;
    r.tireLines.forEach((line, li) => {
      ctx.fillText(line, mm(cX + cellPad), mm(firstLineMid + li * lineStepMm));
    });
    cX += colWidths[1];

    ctx.textAlign = 'center';
    setFont(ctx, 'sans', 'bold', 10);
    ctx.fillText(r.dim, mm(cX + colWidths[2] / 2), mm(midY));
    cX += colWidths[2];

    ctx.textAlign = 'center';
    setFont(ctx, 'sans', 'bold', 8.2);
    ctx.fillStyle = '#15803d';
    const firstPayMid = curY + (r.heightMm - (r.payLines.length - 1) * lineStepMm) / 2;
    r.payLines.forEach((line, li) => {
      ctx.fillText(line, mm(cX + colWidths[3] / 2), mm(firstPayMid + li * lineStepMm));
    });
    ctx.fillStyle = '#111111';
    cX += colWidths[3];

    ctx.textAlign = 'right';
    setFont(ctx, 'sans', 'normal', 9.5);
    ctx.fillText(r.unit, mm(cX + colWidths[4] - cellPad), mm(midY));
    cX += colWidths[4];

    ctx.textAlign = 'right';
    setFont(ctx, 'sans', 'bold', 10.2);
    ctx.fillStyle = '#142316';
    ctx.fillText(r.sub, mm(cX + colWidths[5] - cellPad), mm(midY));

    curY += r.heightMm;
  });

  // Outer frame crispness around table
  ctx.strokeStyle = '#142316';
  ctx.lineWidth = mm(0.35);
  ctx.strokeRect(mm(14), mm(tableStartY), mm(182), mm(curY - tableStartY));
  ctx.textBaseline = 'alphabetic';

  // 5. Payment Breakdown + Totals Box
  ctx.fillStyle = '#f7f6f2';
  ctx.fillRect(mm(14), mm(paymentBoxY), mm(182), mm(boxHeight));
  ctx.strokeStyle = '#cfcbc2';
  ctx.lineWidth = mm(0.25);
  ctx.strokeRect(mm(14), mm(paymentBoxY), mm(182), mm(boxHeight));

  ctx.strokeStyle = '#e0ddd5';
  ctx.beginPath();
  ctx.moveTo(mm(130), mm(paymentBoxY + 3.2));
  ctx.lineTo(mm(130), mm(paymentBoxY + boxHeight - 3.2));
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#5a5a5a';
  setFont(ctx, 'sans', 'bold', 8);
  ctx.fillText('MEDIO DE PAGO', mm(18), mm(paymentBoxY + 5.8));

  wrappedPaymentEntries.forEach((entry, idx) => {
    setFont(ctx, 'sans', entry.isTitle ? 'bold' : 'normal', entry.isTitle ? 10.6 : 8.8);
    ctx.fillStyle = entry.isTitle ? '#15803d' : '#222222';
    ctx.fillText(entry.text, mm(18), mm(paymentBoxY + 11.4 + idx * 4.8));
  });

  ctx.textAlign = 'right';
  ctx.fillStyle = '#5a5a5a';
  setFont(ctx, 'sans', 'bold', 8);
  ctx.fillText(`TOTAL (${sale.totalUnits} UNIDADES)`, mm(192), mm(paymentBoxY + 5.8));

  let tY = paymentBoxY + 11.0;
  if (hasAdjustments) {
    setFont(ctx, 'sans', 'normal', 8.4);
    ctx.fillStyle = '#464646';
    ctx.fillText(`Sub: ${formatCurrency(sale.subtotalAmount || sale.totalAmount)}`, mm(192), mm(tY));
    tY += 4.0;
    if (sale.discountAmount && sale.discountAmount > 0) {
      ctx.fillText(`Desc: -${formatCurrency(sale.discountAmount)}`, mm(192), mm(tY));
      tY += 4.0;
    }
    if (sale.surchargeAmount && sale.surchargeAmount > 0) {
      ctx.fillText(`Rec: +${formatCurrency(sale.surchargeAmount)}`, mm(192), mm(tY));
      tY += 4.0;
    }
  }

  setFont(ctx, 'sans', 'bold', 18.5);
  ctx.fillStyle = '#15803d';
  ctx.fillText(
    formatCurrency(sale.totalAmount),
    mm(192),
    mm(Math.max(tY + 2.4, paymentBoxY + boxHeight - 6.2))
  );

  // 6. Control de Retiro / Checklist
  ctx.fillStyle = '#f7f6f2';
  ctx.fillRect(mm(14), mm(checkHeaderY), mm(182), mm(checkHeaderBarH));
  ctx.strokeStyle = '#142316';
  ctx.lineWidth = mm(0.3);
  ctx.strokeRect(mm(14), mm(checkHeaderY), mm(182), mm(checkHeaderBarH));

  ctx.textAlign = 'left';
  ctx.fillStyle = '#142316';
  setFont(ctx, 'sans', 'bold', 7.8);
  ctx.fillText('CONTROL DE RETIRO', mm(17.5), mm(checkHeaderY + 5));

  const isDeliveredPng = Boolean(sale.delivered);
  const deliveredDateStrPng = sale.deliveredAt
    ? new Date(sale.deliveredAt).toLocaleDateString('es-AR')
    : sale.dateDisplay;

  if (isDeliveredPng) {
    const delBadgeW = 24;
    ctx.fillStyle = '#15803d';
    ctx.fillRect(mm(196 - delBadgeW - 2.5), mm(checkHeaderY + 1.3), mm(delBadgeW), mm(4.9));
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    setFont(ctx, 'sans', 'bold', 6.8);
    ctx.fillText('ENTREGADOS', mm(196 - 2.5 - delBadgeW / 2), mm(checkHeaderY + 4.8));
  }

  // Checklist Column Headers
  let chkY = checkHeaderY + checkHeaderBarH;
  const checkHeadLabels = ['OK', 'Neumático / Medida', 'Compró', 'Retira', 'Pendientes'];
  const checkHeadAligns: Array<'center' | 'left'> = ['center', 'left', 'center', 'center', 'center'];

  ctx.fillStyle = '#1e3021';
  ctx.fillRect(mm(14), mm(chkY), mm(182), mm(checkColHeadH));
  let ccX = 14;
  ctx.textBaseline = 'middle';
  setFont(ctx, 'sans', 'bold', 7.3);
  checkHeadLabels.forEach((lbl, i) => {
    const w = checkCols[i];
    ctx.strokeStyle = '#142316';
    ctx.lineWidth = mm(0.28);
    ctx.strokeRect(mm(ccX), mm(chkY), mm(w), mm(checkColHeadH));
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = checkHeadAligns[i];
    const tx = checkHeadAligns[i] === 'center' ? ccX + w / 2 : ccX + 2.4;
    ctx.fillText(lbl, mm(tx), mm(chkY + checkColHeadH / 2));
    ccX += w;
  });
  chkY += checkColHeadH;

  // Checklist Body Rows
  measuredCheckRows.forEach((cr, rIdx) => {
    const saleItem = receiptItemsPng[rIdx];
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(mm(14), mm(chkY), mm(182), mm(cr.heightMm));

    let rx = 14;
    checkCols.forEach((w) => {
      ctx.strokeStyle = '#142316';
      ctx.lineWidth = mm(0.28);
      ctx.strokeRect(mm(rx), mm(chkY), mm(w), mm(cr.heightMm));
      rx += w;
    });

    // Col 0: Checkbox (checked when delivered)
    const boxSize = 4;
    const bx = 14 + (checkCols[0] - boxSize) / 2;
    const by = chkY + (cr.heightMm - boxSize) / 2;
    if (isDeliveredPng) {
      ctx.fillStyle = '#15803d';
      ctx.fillRect(mm(bx), mm(by), mm(boxSize), mm(boxSize));
      ctx.strokeStyle = '#15803d';
      ctx.lineWidth = mm(0.38);
      ctx.strokeRect(mm(bx), mm(by), mm(boxSize), mm(boxSize));
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = mm(0.5);
      ctx.beginPath();
      ctx.moveTo(mm(bx + 0.9), mm(by + 2.1));
      ctx.lineTo(mm(bx + 1.7), mm(by + 3.0));
      ctx.lineTo(mm(bx + 3.2), mm(by + 1.1));
      ctx.stroke();
    } else {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(mm(bx), mm(by), mm(boxSize), mm(boxSize));
      ctx.strokeStyle = '#142316';
      ctx.lineWidth = mm(0.38);
      ctx.strokeRect(mm(bx), mm(by), mm(boxSize), mm(boxSize));
    }

    // Col 1: Tire + dimensions + depot
    let colPos = 14 + checkCols[0];
    ctx.fillStyle = '#141414';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    setFont(ctx, 'sans', 'normal', 7.8);
    const descStart = chkY + (cr.heightMm - (cr.descLines.length - 1) * 3.6) / 2;
    cr.descLines.forEach((line, li) => {
      ctx.fillText(line, mm(colPos + 2.4), mm(descStart + li * 3.6));
    });
    colPos += checkCols[1];

    // Col 2: Compró
    ctx.textAlign = 'center';
    setFont(ctx, 'sans', 'bold', 7.8);
    ctx.fillStyle = '#142316';
    ctx.fillText(cr.bought, mm(colPos + checkCols[2] / 2), mm(chkY + cr.heightMm / 2));
    colPos += checkCols[2];

    // Col 3 & Col 4: Hand-writable blanks or prefilled quantities when delivered
    ctx.textBaseline = 'alphabetic';
    [checkCols[3], checkCols[4]].forEach((w, colOffset) => {
      const lineY = chkY + cr.heightMm - 2.2;
      ctx.strokeStyle = '#9ca3af';
      ctx.lineWidth = mm(0.25);
      ctx.beginPath();
      ctx.moveTo(mm(colPos + 3.5), mm(lineY));
      ctx.lineTo(mm(colPos + w - 10), mm(lineY));
      ctx.stroke();

      ctx.textAlign = 'right';
      setFont(ctx, 'sans', 'normal', 7.2);
      ctx.fillStyle = '#787878';
      ctx.fillText('un.', mm(colPos + w - 3.5), mm(lineY));

      const hasExplicitPendingPng = receiptItemsPng.some((ri) => (ri.pendingQty || 0) > 0);
      if ((isDeliveredPng || hasExplicitPendingPng) && saleItem) {
        const pendPng = isDeliveredPng
          ? 0
          : Math.min(saleItem.quantity, Math.max(0, saleItem.pendingQty || 0));
        const retiraPng = Math.max(0, saleItem.quantity - pendPng);
        const val = colOffset === 0 ? String(retiraPng) : String(pendPng);
        ctx.textAlign = 'center';
        setFont(
          ctx,
          'sans',
          colOffset === 0 || (colOffset === 1 && pendPng > 0) ? 'bold' : 'normal',
          7.8
        );
        ctx.fillStyle =
          colOffset === 1 && pendPng > 0
            ? '#b45309'
            : colOffset === 0
            ? '#142316'
            : '#555555';
        ctx.fillText(val, mm(colPos + (w - 6.5) / 2), mm(lineY - 0.8));
      }

      colPos += w;
    });

    chkY += cr.heightMm;
  });

  // Full-width Pickup Date Row
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#faf9f6';
  ctx.fillRect(mm(14), mm(checkReceiverY), mm(182), mm(checkReceiverH));
  ctx.strokeStyle = '#142316';
  ctx.lineWidth = mm(0.28);
  ctx.strokeRect(mm(14), mm(checkReceiverY), mm(182), mm(checkReceiverH));

  ctx.textAlign = 'left';
  ctx.fillStyle = '#4b5563';
  setFont(ctx, 'sans', 'bold', 7.5);
  ctx.fillText('Fecha retiro:', mm(17.5), mm(checkReceiverY + 5.6));

  ctx.strokeStyle = '#9ca3af';
  ctx.lineWidth = mm(0.25);
  ctx.beginPath();
  ctx.moveTo(mm(37.5), mm(checkReceiverY + 5.9));
  ctx.lineTo(mm(192.5), mm(checkReceiverY + 5.9));
  ctx.stroke();

  if (isDeliveredPng && deliveredDateStrPng) {
    ctx.fillStyle = '#142316';
    setFont(ctx, 'sans', 'bold', 7.8);
    ctx.fillText(deliveredDateStrPng, mm(40), mm(checkReceiverY + 5.2));
  }

  // 7. Partner Brands Strip & Service Banner
  drawCottaBrandStripOnCanvas(ctx, mm(14), mm(brandStripY), mm(182), mm(brandStripH), PX_PER_MM);

  ctx.fillStyle = '#f0fdf4';
  ctx.fillRect(mm(14), mm(serviceBannerY), mm(182), mm(serviceBannerH));
  ctx.strokeStyle = '#86efac';
  ctx.lineWidth = mm(0.25);
  ctx.strokeRect(mm(14), mm(serviceBannerY), mm(182), mm(serviceBannerH));
  ctx.fillStyle = '#15803d';
  ctx.textAlign = 'center';
  setFont(ctx, 'sans', 'bold', 8.2);
  ctx.fillText('PICOS NUEVOS Y COLOCACIÓN SIN CARGO', mm(105), mm(serviceBannerY + 5));

  // 8. Notes & Signature
  ctx.textAlign = 'left';
  ctx.fillStyle = '#505050';
  setFont(ctx, 'sans', 'normal', 7.3);
  let noteLineY = notesY;
  if (obsLines.length > 0) {
    obsLines.forEach((line) => {
      ctx.fillText(line, mm(14), mm(noteLineY));
      noteLineY += 3.6;
    });
    noteLineY += 1.2;
  }
  footerNoteLines.forEach((line, i) => {
    ctx.fillText(line, mm(14), mm(noteLineY + i * 3.6));
  });

  ctx.strokeStyle = '#3c3c3c';
  ctx.lineWidth = mm(0.25);
  ctx.beginPath();
  ctx.moveTo(mm(146), mm(notesY + 4.5));
  ctx.lineTo(mm(196), mm(notesY + 4.5));
  ctx.stroke();

  ctx.textAlign = 'center';
  setFont(ctx, 'sans', 'normal', 7);
  ctx.fillText('Firma / Conformidad', mm(171), mm(notesY + 8.2));

  // 9. Reactive Bottom-Anchored Instagram Community QR Promo Footer (up to 25% of document)
  const instagramUrl = COMPANY_INFO.instagram;
  const socialHandle = COMPANY_INFO.socialHandle || '@cotta.neumaticos';
  const scale = Math.max(0, Math.min(1, (promoH - minPromoH) / (maxPromoH - minPromoH)));

  ctx.fillStyle = '#f7f6f2';
  ctx.fillRect(mm(14), mm(promoY), mm(182), mm(promoH));
  ctx.strokeStyle = '#142316';
  ctx.lineWidth = mm(0.35);
  ctx.strokeRect(mm(14), mm(promoY), mm(182), mm(promoH));

  // Left vertical dual accent stripe
  const stripeW = 1.6 + 1.2 * scale;
  ctx.fillStyle = '#016bcc';
  ctx.fillRect(mm(14), mm(promoY), mm(stripeW), mm(promoH * 0.4));
  ctx.fillStyle = '#22c55e';
  ctx.fillRect(mm(14), mm(promoY + promoH * 0.4), mm(stripeW), mm(promoH * 0.6));

  // Vertically Centered Framed Vector QR Box
  const qrPad = 2 + 4.5 * scale;
  const qrBoxSize = Math.min(promoH - qrPad * 2, 20 + 36 * scale);
  const qrBoxX = 14 + stripeW + 3 + scale * 3;
  const qrBoxY = promoY + (promoH - qrBoxSize) / 2;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(mm(qrBoxX), mm(qrBoxY), mm(qrBoxSize), mm(qrBoxSize));
  ctx.strokeStyle = '#142316';
  ctx.lineWidth = mm(0.3 + 0.1 * scale);
  ctx.strokeRect(mm(qrBoxX), mm(qrBoxY), mm(qrBoxSize), mm(qrBoxSize));

  const qrInnerPad = 1 + scale * 1.2;
  drawQrCodeOnCanvas(
    ctx,
    instagramUrl,
    mm(qrBoxX + qrInnerPad),
    mm(qrBoxY + qrInnerPad),
    mm(qrBoxSize - qrInnerPad * 2),
    '#142316'
  );

  // Right Marketing Copy Stack (dynamically centered vertically inside promoH)
  const promoTextX = qrBoxX + qrBoxSize + 4.5 + scale * 3.5;
  const promoRightPad = 4 + scale * 2.5;
  const textMaxW = 196 - promoRightPad - promoTextX;

  const badgePt = 6.8 + 1.6 * scale;
  const badgeH = 4.4 + 1.8 * scale;
  const titlePt = 10 + 5.5 * scale;
  const subPt = 7.6 + 2.4 * scale;
  const subStep = 3.2 + 1.2 * scale;
  const showPerkLine = promoH >= 42;
  const perkPt = 8 + 1.2 * scale;

  setFont(ctx, 'sans', 'normal', subPt);
  const promoSubLines = wrapCanvasText(
    ctx,
    'Promos relámpago, cuotas sin interés, ingresos semanales y tips para cuidar tus neumáticos.',
    mm(textMaxW)
  );

  setFont(ctx, 'sans', 'bold', titlePt);
  const promoTitleLines = wrapCanvasText(
    ctx,
    '¡Seguinos en Instagram y enterate primero!',
    mm(textMaxW)
  );
  const titleStep = 4 + 2.1 * scale;

  const gap1 = 2.4 + 2.6 * scale;
  const gap2 = 1.6 + 2.0 * scale;
  const gap3 = showPerkLine ? 2.2 + 1.6 * scale : 0;
  const gap4 = 2.4 + 2.8 * scale;
  const ctaH = promoH >= 40 ? 6.6 + 2.2 * scale : 4;

  const totalStackH =
    badgeH +
    gap1 +
    promoTitleLines.length * titleStep +
    gap2 +
    promoSubLines.length * subStep +
    (showPerkLine ? gap3 + 3.5 : 0) +
    gap4 +
    ctaH;

  let curBlockY = promoY + Math.max(2.2, (promoH - totalStackH) / 2);

  // Badge pill
  const badgeText = 'ESCANEÁ EL QR · COMUNIDAD COTTA';
  ctx.textAlign = 'left';
  setFont(ctx, 'sans', 'bold', badgePt);
  const badgeTextMm = ctx.measureText(badgeText).width / PX_PER_MM;
  const badgeW = Math.min(textMaxW, badgeTextMm + 4.4);
  ctx.fillStyle = '#142316';
  ctx.fillRect(mm(promoTextX), mm(curBlockY), mm(badgeW), mm(badgeH));
  ctx.fillStyle = '#86efac';
  ctx.fillText(badgeText, mm(promoTextX + 2.2), mm(curBlockY + badgeH * 0.7));
  curBlockY += badgeH + gap1 + titleStep * 0.65;

  // Headline
  ctx.fillStyle = '#142316';
  setFont(ctx, 'sans', 'bold', titlePt);
  promoTitleLines.forEach((line, idx) => {
    ctx.fillText(line, mm(promoTextX), mm(curBlockY + idx * titleStep));
  });
  curBlockY += (promoTitleLines.length - 1) * titleStep + gap2 + subStep * 0.85;

  // Sub-copy
  ctx.fillStyle = '#4b5563';
  setFont(ctx, 'sans', 'normal', subPt);
  promoSubLines.forEach((line, idx) => {
    ctx.fillText(line, mm(promoTextX), mm(curBlockY + idx * subStep));
  });
  curBlockY += (promoSubLines.length - 1) * subStep;

  // Extra community perks row when vertically expanded
  if (showPerkLine) {
    curBlockY += gap3 + 2.8;
    ctx.fillStyle = '#15803d';
    setFont(ctx, 'sans', 'bold', perkPt);
    const perkLines = wrapCanvasText(
      ctx,
      'Calidad verificada · Asesoramiento directo · Stock al instante',
      mm(textMaxW - 2)
    );
    ctx.fillText(perkLines[0], mm(promoTextX), mm(curBlockY));
  }

  // Bottom Instagram CTA Row
  const ctaTopY = curBlockY + gap4;
  if (promoH >= 40) {
    setFont(ctx, 'sans', 'bold', 9 + 1.5 * scale);
    const pillTextMm = ctx.measureText(socialHandle).width / PX_PER_MM;
    const igS = 3.4 + 0.8 * scale;
    const pillW = igS + 7.5 + pillTextMm;

    ctx.fillStyle = '#142316';
    ctx.fillRect(mm(promoTextX), mm(ctaTopY), mm(pillW), mm(ctaH));

    drawInstagramIconOnCanvas(
      ctx,
      mm(promoTextX + 3),
      mm(ctaTopY + (ctaH - igS) / 2),
      mm(igS),
      '#4ade80'
    );

    ctx.fillStyle = '#ffffff';
    ctx.fillText(socialHandle, mm(promoTextX + 3 + igS + 2), mm(ctaTopY + ctaH * 0.65));

    ctx.fillStyle = '#6b7280';
    setFont(ctx, 'sans', 'normal', 8 + 0.8 * scale);
    ctx.fillText('Santa Rosa · América', mm(promoTextX + pillW + 4), mm(ctaTopY + ctaH * 0.64));
  } else {
    drawInstagramIconOnCanvas(ctx, mm(promoTextX), mm(ctaTopY), mm(3.4), '#15803d');

    ctx.fillStyle = '#142316';
    setFont(ctx, 'sans', 'bold', 8.8);
    ctx.fillText(socialHandle, mm(promoTextX + 4.4), mm(ctaTopY + 2.6));
    const handleMm = ctx.measureText(socialHandle).width / PX_PER_MM;

    ctx.fillStyle = '#6b7280';
    setFont(ctx, 'sans', 'normal', 7.4);
    ctx.fillText('·  Santa Rosa  ·  América', mm(promoTextX + 4.4 + handleMm + 2.5), mm(ctaTopY + 2.5));
  }

  const dataUrl = canvas.toDataURL('image/png');
  const safeReceipt = sale.receiptNumber.replace(/[^a-zA-Z0-9_-]/g, '');
  const link = document.createElement('a');
  link.download = `COTTA_Venta_${safeReceipt || sale.id}.png`;
  link.href = dataUrl;
  link.click();
  return dataUrl;
}

export function exportSalesToXlsx(sales: Sale[], filename?: string): void {
  const rows = sales.map((s) => {
    const itemsDesc = s.items
      .map(
        (it) =>
          `${it.quantity}x ${it.marca} ${it.modelo} (${it.dimensiones}) [${BRANCH_SHORT_MAP[it.branch] || it.branch}]`
      )
      .join('; ');

    return {
      Comprobante: s.receiptNumber,
      Fecha: s.dateDisplay,
      Hora: s.timeDisplay,
      Estado: s.status === 'anulada' ? 'ANULADA' : 'COMPLETADA',
      Entrega: s.status === 'anulada' ? 'ANULADA' : s.delivered ? 'ENTREGADO' : 'PENDIENTE',
      Cliente: s.clientName || 'Consumidor Final',
      'DNI / CUIT': s.clientDoc || '',
      Teléfono: s.clientPhone || '',
      Vehículo: s.clientVehicle || '',
      Sucursal: s.branchName,
      Unidades: s.totalUnits,
      'Subtotal ($)': s.subtotalAmount ?? s.totalAmount,
      'Descuento ($)': s.discountAmount ?? 0,
      'Recargo ($)': s.surchargeAmount ?? 0,
      'Total ($)': s.totalAmount,
      'Medio de Pago': describeSalePayment(s),
      'Ítems Vendidos': itemsDesc,
      Vendedor: s.operatorUsername,
      Notas: s.notes || '',
      'Motivo Anulación': s.cancelReason || '',
    };
  });

  const wb = createCompatibleWorkbook({
    title: 'Historial de Ventas - Cotta Neumáticos',
    subject: 'Registro de comprobantes y medios de pago',
  });
  const ws = buildCompatibleSheetFromJson(rows, {
    colWidths: [16, 12, 9, 13, 12, 24, 14, 15, 18, 22, 10, 14, 13, 13, 15, 36, 48, 16, 28, 24],
  });
  appendCompatibleSheet(wb, ws, 'Ventas');

  const dateStr = new Date().toISOString().slice(0, 10);
  downloadCompatibleWorkbook(wb, filename || `COTTA_Ventas_${dateStr}.xlsx`);
}
