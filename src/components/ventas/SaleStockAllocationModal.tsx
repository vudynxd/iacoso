import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Car,
  Check,
  CheckCircle2,
  Clock,
  FileDown,
  Image as ImageIcon,
  Minus,
  PackageCheck,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Truck,
  Warehouse,
  X,
} from 'lucide-react';
import type { CommercialConfig, Sale, SaleItem } from '../../types';
import { formatCurrency } from '../../utils/formatters';
import { inferTireSegment } from '../../utils/tireSegment';
import { SaleReceiptView } from './SaleReceiptView';
import {
  AnySaleBranch,
  BRANCH_LABEL_MAP,
  BRANCH_OPTIONS,
  BRANCH_SHORT_MAP,
  ConcreteBranch,
  SaleItemDraft,
  computeMultiDepotSplitPlan,
  exportSaleVectorPdf,
  exportSaleVectorPng,
  getBranchStockForTire,
} from './salesUtils';

interface SaleStockAllocationModalProps {
  isOpen: boolean;
  items: SaleItemDraft[];
  draftSale: Sale;
  businessInfo?: CommercialConfig['businessInfo'];
  receiptNumber: string;
  defaultBranch: ConcreteBranch;
  allowNegativeStock: boolean;
  isSubmitting: boolean;
  isDelivered?: boolean;
  onChangeDelivered?: (delivered: boolean) => void;
  hasDownloadedPdf?: boolean;
  hasDownloadedPng?: boolean;
  onPdfDownloaded?: () => void;
  onPngDownloaded?: () => void;
  onError?: (msg: string) => void;
  onClose: () => void;
  onConfirm: (
    allocatedItems: SaleItem[],
    allowStockShortage: boolean,
    delivered: boolean
  ) => Promise<void>;
}

type LineAllocations = Record<ConcreteBranch, number>;
type PickupChoice = 'yes' | 'no' | null;

const BRANCH_BUTTON_STYLE: Record<ConcreteBranch, string> = {
  local:
    'border-sky-200 bg-sky-50 text-sky-800 hover:bg-sky-600 hover:text-white hover:border-sky-600',
  santaRosa:
    'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-600 hover:text-white hover:border-emerald-600',
  america:
    'border-indigo-200 bg-indigo-50 text-indigo-800 hover:bg-indigo-600 hover:text-white hover:border-indigo-600',
};

function pickPreferredSingleBranch(
  item: SaleItemDraft,
  defaultBranch: ConcreteBranch
): ConcreteBranch {
  if (getBranchStockForTire(item.tire, defaultBranch) >= item.quantity) {
    return defaultBranch;
  }
  const order: ConcreteBranch[] = ['santaRosa', 'america', 'local'];
  for (const b of order) {
    if (getBranchStockForTire(item.tire, b) >= item.quantity) return b;
  }
  return defaultBranch;
}

function buildInitialLineAllocation(
  item: SaleItemDraft,
  defaultBranch: ConcreteBranch
): LineAllocations {
  const base: LineAllocations = { local: 0, santaRosa: 0, america: 0 };
  const preferredSingle = pickPreferredSingleBranch(item, defaultBranch);
  if (getBranchStockForTire(item.tire, preferredSingle) >= item.quantity) {
    base[preferredSingle] = item.quantity;
    return base;
  }

  const plan = computeMultiDepotSplitPlan(item.tire, item.quantity, preferredSingle);
  for (const entry of plan) {
    base[entry.branch] = (base[entry.branch] || 0) + entry.quantity;
  }
  return base;
}

function buildZeroAllocations(items: SaleItemDraft[]): Record<string, LineAllocations> {
  const next: Record<string, LineAllocations> = {};
  for (const item of items) {
    next[item.lineId] = { local: 0, santaRosa: 0, america: 0 };
  }
  return next;
}

export const SaleStockAllocationModal: React.FC<SaleStockAllocationModalProps> = ({
  isOpen,
  items,
  draftSale,
  businessInfo,
  receiptNumber,
  defaultBranch,
  allowNegativeStock,
  isSubmitting,
  isDelivered: _isDelivered,
  onChangeDelivered,
  hasDownloadedPdf = false,
  hasDownloadedPng = false,
  onPdfDownloaded,
  onPngDownloaded,
  onError,
  onClose,
  onConfirm,
}) => {
  const [pickupChoice, setPickupChoice] = useState<PickupChoice>(null);
  const [allocations, setAllocations] = useState<Record<string, LineAllocations>>({});
  const [allowShortage, setAllowShortage] = useState(false);
  const [showPendingConfirm, setShowPendingConfirm] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [isExportingPng, setIsExportingPng] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  // Initialize fresh state each time Step 2 opens
  useEffect(() => {
    if (!isOpen) return;
    const next: Record<string, LineAllocations> = {};
    for (const item of items) {
      next[item.lineId] = buildInitialLineAllocation(item, defaultBranch);
    }
    setAllocations(next);
    setPickupChoice(null);
    setAllowShortage(false);
    setShowPendingConfirm(false);
    setExportError(null);
  }, [isOpen, items, defaultBranch]);

  // Close with Escape when idle
  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) {
        if (showPendingConfirm) {
          setShowPendingConfirm(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, isSubmitting, showPendingConfirm, onClose]);

  const totalUnitsNeeded = useMemo(
    () => items.reduce((acc, it) => acc + Math.max(0, Math.round(it.quantity)), 0),
    [items]
  );

  // Aggregate total units assigned per (tireId, branch) across all lines to catch shared shortages
  const tireBranchDemand = useMemo(() => {
    const map = new Map<
      string,
      { tireName: string; branch: ConcreteBranch; needed: number; available: number }
    >();
    if (pickupChoice !== 'yes') return map;

    for (const it of items) {
      const alloc = allocations[it.lineId] || { local: 0, santaRosa: 0, america: 0 };
      for (const b of BRANCH_OPTIONS) {
        const qty = Math.max(0, Math.round(alloc[b.id] || 0));
        if (qty <= 0) continue;
        const key = `${it.tire.id}::${b.id}`;
        const existing = map.get(key);
        if (existing) {
          existing.needed += qty;
        } else {
          map.set(key, {
            tireName: `${it.tire.marca} ${it.tire.dimensiones}`,
            branch: b.id,
            needed: qty,
            available: getBranchStockForTire(it.tire, b.id),
          });
        }
      }
    }
    return map;
  }, [items, allocations, pickupChoice]);

  const shortages = useMemo(
    () => Array.from(tireBranchDemand.values()).filter((entry) => entry.needed > entry.available),
    [tireBranchDemand]
  );

  // Per-line pickup & pending computation
  const lineStatuses = useMemo(
    () =>
      items.map((it) => {
        const alloc = allocations[it.lineId] || { local: 0, santaRosa: 0, america: 0 };
        const assigned =
          pickupChoice === 'yes'
            ? Math.max(0, Math.round(alloc.local || 0)) +
              Math.max(0, Math.round(alloc.santaRosa || 0)) +
              Math.max(0, Math.round(alloc.america || 0))
            : 0;
        const remaining = it.quantity - assigned;
        const pending = Math.max(0, remaining);
        const excess = Math.max(0, -remaining);
        return {
          lineId: it.lineId,
          item: it,
          needed: it.quantity,
          assigned,
          pending,
          excess,
          isExact: assigned === it.quantity,
        };
      }),
    [items, allocations, pickupChoice]
  );

  const hasExcess = useMemo(
    () => pickupChoice === 'yes' && lineStatuses.some((st) => st.excess > 0),
    [lineStatuses, pickupChoice]
  );

  const pendingLines = useMemo(
    () => (pickupChoice === null ? [] : lineStatuses.filter((st) => st.pending > 0)),
    [lineStatuses, pickupChoice]
  );

  const totalPendingUnits = useMemo(
    () => pendingLines.reduce((acc, st) => acc + st.pending, 0),
    [pendingLines]
  );

  const totalAssignedUnits = useMemo(
    () => (pickupChoice === 'yes' ? lineStatuses.reduce((acc, st) => acc + st.assigned, 0) : 0),
    [lineStatuses, pickupChoice]
  );

  // Keep parent delivered status loosely synchronized with real allocation state
  const isAllDeliveredNow = pickupChoice === 'yes' && totalPendingUnits === 0 && !hasExcess;
  useEffect(() => {
    if (!isOpen || pickupChoice === null) return;
    onChangeDelivered?.(isAllDeliveredNow);
  }, [isOpen, pickupChoice, isAllDeliveredNow, onChangeDelivered]);

  // Build expanded items: concrete depots for picked-up units + 'pendiente' for remaining units
  const expandedAllocatedItems = useMemo<SaleItem[]>(() => {
    const out: SaleItem[] = [];
    for (const st of lineStatuses) {
      const it = st.item;
      if (pickupChoice === 'yes') {
        const alloc = allocations[it.lineId] || { local: 0, santaRosa: 0, america: 0 };
        for (const b of BRANCH_OPTIONS) {
          const qty = Math.max(0, Math.round(alloc[b.id] || 0));
          if (qty <= 0) continue;
          out.push({
            tireId: it.tire.id,
            marca: it.tire.marca,
            modelo: it.tire.modelo,
            dimensiones: it.tire.dimensiones,
            indice: it.tire.indice || undefined,
            quantity: qty,
            unitPrice: it.unitPrice,
            subtotal: Math.round(qty * it.unitPrice),
            branch: b.id,
            priceType: it.priceType,
          });
        }
      }

      if (pickupChoice !== null && st.pending > 0) {
        out.push({
          tireId: it.tire.id,
          marca: it.tire.marca,
          modelo: it.tire.modelo,
          dimensiones: it.tire.dimensiones,
          indice: it.tire.indice || undefined,
          quantity: st.pending,
          unitPrice: it.unitPrice,
          subtotal: Math.round(st.pending * it.unitPrice),
          branch: 'pendiente',
          priceType: it.priceType,
        });
      }
    }
    return out;
  }, [lineStatuses, allocations, pickupChoice]);

  const previewSale: Sale = useMemo(() => {
    const itemsForPreview =
      pickupChoice !== null && expandedAllocatedItems.length > 0
        ? expandedAllocatedItems
        : draftSale.items;
    const concreteBranches = Array.from(
      new Set(itemsForPreview.filter((i) => i.branch !== 'pendiente').map((i) => i.branch))
    );
    const hasPending = itemsForPreview.some((i) => i.branch === 'pendiente');

    let branch: AnySaleBranch = defaultBranch;
    let branchName = 'A definir al confirmar';

    if (pickupChoice === 'no' || (pickupChoice === 'yes' && concreteBranches.length === 0)) {
      branch = defaultBranch;
      branchName = 'Pendiente de retiro';
    } else if (concreteBranches.length === 1) {
      branch = concreteBranches[0] as AnySaleBranch;
      branchName = `${BRANCH_LABEL_MAP[concreteBranches[0]] || 'Sucursal'}${
        hasPending ? ' + Pend.' : ''
      }`;
    } else if (concreteBranches.length > 1) {
      branch = 'total';
      branchName = `Multi-Depósito (${concreteBranches
        .map((b) => BRANCH_SHORT_MAP[b] || b)
        .join(' + ')})${hasPending ? ' + Pend.' : ''}`;
    }

    const deliveredPreview = pickupChoice === 'yes' && !hasPending && !hasExcess;

    return {
      ...draftSale,
      receiptNumber,
      branch,
      branchName,
      items: itemsForPreview,
      delivered: deliveredPreview,
      deliveredAt: deliveredPreview
        ? draftSale.deliveredAt || new Date().toISOString()
        : undefined,
    };
  }, [draftSale, expandedAllocatedItems, defaultBranch, receiptNumber, pickupChoice, hasExcess]);

  const needsShortageAuth =
    pickupChoice === 'yes' && !allowNegativeStock && shortages.length > 0 && !allowShortage;
  const canConfirm = pickupChoice !== null && !hasExcess && !needsShortageAuth && !isSubmitting;

  const setBranchQty = (lineId: string, branch: ConcreteBranch, value: number) => {
    const clean = Math.max(0, Math.round(Number.isFinite(value) ? value : 0));
    setAllowShortage(false);
    setAllocations((prev) => ({
      ...prev,
      [lineId]: {
        ...(prev[lineId] || { local: 0, santaRosa: 0, america: 0 }),
        [branch]: clean,
      },
    }));
  };

  const assignLineToSingleBranch = (item: SaleItemDraft, branch: ConcreteBranch) => {
    setAllowShortage(false);
    setAllocations((prev) => ({
      ...prev,
      [item.lineId]: {
        local: branch === 'local' ? item.quantity : 0,
        santaRosa: branch === 'santaRosa' ? item.quantity : 0,
        america: branch === 'america' ? item.quantity : 0,
      },
    }));
  };

  const clearLineToZero = (lineId: string) => {
    setAllowShortage(false);
    setAllocations((prev) => ({
      ...prev,
      [lineId]: { local: 0, santaRosa: 0, america: 0 },
    }));
  };

  const autoDistributeLine = (item: SaleItemDraft) => {
    setAllowShortage(false);
    const plan = computeMultiDepotSplitPlan(
      item.tire,
      item.quantity,
      pickPreferredSingleBranch(item, defaultBranch)
    );
    const next: LineAllocations = { local: 0, santaRosa: 0, america: 0 };
    for (const entry of plan) {
      next[entry.branch] += entry.quantity;
    }
    setAllocations((prev) => ({
      ...prev,
      [item.lineId]: next,
    }));
  };

  const assignAllLinesToBranch = (branch: ConcreteBranch) => {
    setAllowShortage(false);
    const next: Record<string, LineAllocations> = {};
    for (const item of items) {
      next[item.lineId] = {
        local: branch === 'local' ? item.quantity : 0,
        santaRosa: branch === 'santaRosa' ? item.quantity : 0,
        america: branch === 'america' ? item.quantity : 0,
      };
    }
    setAllocations(next);
  };

  const clearAllLinesToZero = () => {
    setAllowShortage(false);
    setAllocations(buildZeroAllocations(items));
  };

  const handleSelectPickupChoice = (choice: Exclude<PickupChoice, null>) => {
    setPickupChoice(choice);
    setAllowShortage(false);
    setShowPendingConfirm(false);
    if (choice === 'yes') {
      // Ensure default smart allocation if everything was empty on first pick
      const anyAssigned = items.some((it) => {
        const a = allocations[it.lineId];
        return a && a.local + a.santaRosa + a.america > 0;
      });
      if (!anyAssigned) {
        const next: Record<string, LineAllocations> = {};
        for (const item of items) {
          next[item.lineId] = buildInitialLineAllocation(item, defaultBranch);
        }
        setAllocations(next);
      }
    }
  };

  const handleExportPdf = async () => {
    if (previewSale.items.length === 0) return;
    setExportError(null);
    setIsExportingPdf(true);
    try {
      await exportSaleVectorPdf(previewSale, businessInfo);
      onPdfDownloaded?.();
    } catch (err: any) {
      const msg = err?.message || 'No se pudo generar el PDF.';
      setExportError(msg);
      onError?.(msg);
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handleExportPng = async () => {
    if (previewSale.items.length === 0) return;
    setExportError(null);
    setIsExportingPng(true);
    try {
      await exportSaleVectorPng(previewSale, businessInfo);
      onPngDownloaded?.();
    } catch (err: any) {
      const msg = err?.message || 'No se pudo generar la imagen PNG.';
      setExportError(msg);
      onError?.(msg);
    } finally {
      setIsExportingPng(false);
    }
  };

  const commitFinalSale = async () => {
    setShowPendingConfirm(false);
    await onConfirm(expandedAllocatedItems, allowShortage, isAllDeliveredNow);
  };

  const handleConfirmClick = async () => {
    if (!canConfirm) return;
    // Always ask for explicit confirmation when any unit remains pending of pickup
    if (totalPendingUnits > 0) {
      setShowPendingConfirm(true);
      return;
    }
    await commitFinalSale();
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[70] bg-slate-950/75 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-3 lg:p-4 animate-fadeIn"
      role="dialog"
      aria-modal="true"
      aria-label="Retiro, stock y vista previa del comprobante"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSubmitting && !showPendingConfirm) onClose();
      }}
    >
      <div className="w-full sm:max-w-[96vw] xl:max-w-[1440px] h-[96dvh] md:h-[94dvh] bg-slate-100 rounded-t-2xl sm:rounded-2xl shadow-2xl flex flex-col overflow-hidden border border-slate-300 relative">
        {/* Header */}
        <div className="bg-slate-900 text-white px-4 py-2.5 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[11px] font-semibold text-emerald-400">
              <span>Paso 2 de 2</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-slate-300">{receiptNumber}</span>
            </div>
            <h3 className="text-sm sm:text-base font-bold tracking-tight truncate">
              Retiro, Stock y Vista Previa del Comprobante
            </h3>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="hidden sm:block text-right">
              <div className="text-[11px] text-slate-400 tabular-nums">
                {totalUnitsNeeded} un. · {previewSale.clientName}
              </div>
              <div className="font-mono font-bold text-sm text-emerald-400 tabular-nums">
                {formatCurrency(draftSale.totalAmount)}
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="min-w-[38px] min-h-[38px] rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white flex items-center justify-center cursor-pointer disabled:opacity-50"
              aria-label="Volver sin confirmar"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Top Options Bar (sits ABOVE both columns / preview on PC & at the top on mobile) */}
        <div className="bg-white border-b border-slate-200 px-3 sm:px-5 py-2.5 shrink-0 space-y-2">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
            {/* Primary Question: ¿El cliente retira los neumáticos ahora? */}
            <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3 min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-700 flex items-center justify-center shrink-0">
                  <Warehouse className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h4 className="text-sm font-bold text-slate-900 leading-tight">
                    ¿El cliente retira los neumáticos ahora?
                  </h4>
                  <p className="text-[11px] text-slate-500">
                    {pickupChoice === null
                      ? 'Elegí una opción para definir cuántos salen hoy y de qué depósito.'
                      : pickupChoice === 'no'
                      ? `Los ${totalUnitsNeeded} neumáticos quedarán pendientes de retiro.`
                      : totalPendingUnits > 0
                      ? `Retira ${totalAssignedUnits} de ${totalUnitsNeeded} · ${totalPendingUnits} ${
                          totalPendingUnits === 1 ? 'quedará pendiente' : 'quedarán pendientes'
                        }.`
                      : `Retira los ${totalUnitsNeeded} neumáticos ahora (venta completa).`}
                  </p>
                </div>
              </div>

              <div
                className="grid grid-cols-2 sm:flex items-center gap-1.5 shrink-0"
                role="radiogroup"
                aria-label="¿El cliente retira los neumáticos ahora?"
              >
                <button
                  type="button"
                  role="radio"
                  aria-checked={pickupChoice === 'yes'}
                  disabled={isSubmitting}
                  onClick={() => handleSelectPickupChoice('yes')}
                  className={`min-h-[38px] px-3.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap disabled:opacity-50 ${
                    pickupChoice === 'yes'
                      ? 'bg-emerald-600 border-emerald-600 text-white shadow-xs'
                      : 'bg-slate-50 border-slate-300 text-slate-800 hover:bg-emerald-50 hover:border-emerald-400'
                  }`}
                >
                  <PackageCheck className="w-4 h-4 shrink-0" />
                  <span>Sí, retira</span>
                </button>

                <button
                  type="button"
                  role="radio"
                  aria-checked={pickupChoice === 'no'}
                  disabled={isSubmitting}
                  onClick={() => handleSelectPickupChoice('no')}
                  className={`min-h-[38px] px-3.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap disabled:opacity-50 ${
                    pickupChoice === 'no'
                      ? 'bg-amber-600 border-amber-600 text-white shadow-xs'
                      : 'bg-slate-50 border-slate-300 text-slate-800 hover:bg-amber-50 hover:border-amber-400'
                  }`}
                >
                  <Clock className="w-4 h-4 shrink-0" />
                  <span>No, retira después</span>
                </button>
              </div>
            </div>

            {/* Bulk depot assignment controls when picking up now */}
            {pickupChoice === 'yes' && (
              <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                <span className="text-[11px] font-semibold text-slate-500 mr-0.5">Todo a:</span>
                {BRANCH_OPTIONS.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => assignAllLinesToBranch(b.id)}
                    disabled={isSubmitting}
                    className={`min-h-[32px] px-2.5 rounded-lg border text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${BRANCH_BUTTON_STYLE[b.id]}`}
                  >
                    {b.shortLabel}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={clearAllLinesToZero}
                  disabled={isSubmitting}
                  className="min-h-[32px] px-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap"
                  title="Poner todos los depósitos en 0 para elegir solo lo que retira"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>En 0</span>
                </button>
              </div>
            )}
          </div>

          {/* Real-time pending alert banner */}
          {pickupChoice !== null && totalPendingUnits > 0 && (
            <div
              role="status"
              aria-live="polite"
              className="bg-amber-50 border border-amber-300 rounded-xl px-3 py-2 flex items-start sm:items-center gap-2 text-xs text-amber-950"
            >
              <Clock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5 sm:mt-0" />
              <div className="min-w-0">
                <strong className="font-bold">
                  {totalPendingUnits}{' '}
                  {totalPendingUnits === 1
                    ? 'neumático quedará pendiente de retiro'
                    : 'neumáticos quedarán pendientes de retiro'}
                </strong>{' '}
                <span className="text-amber-900">
                  (no se descontarán del stock hasta su entrega y aparecerá un recordatorio en
                  Inicio).
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Body: Side-by-side on PC (options/stock LEFT, reactive preview RIGHT) matching WhatsApp & Presupuesto */}
        <div className="flex-1 min-h-0 overflow-y-auto md:overflow-hidden p-3 sm:p-4 lg:p-5 flex flex-col md:grid md:grid-cols-12 gap-4">
          {/* LEFT COLUMN: Stock Allocation / Pickup Controls */}
          <div className="md:col-span-5 lg:col-span-5 xl:col-span-5 md:h-full md:min-h-0 md:overflow-y-auto space-y-3 md:pr-1">
            {pickupChoice === null ? (
              <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-6 text-center space-y-3 shadow-2xs">
                <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-700 flex items-center justify-center mx-auto">
                  <Warehouse className="w-6 h-6" />
                </div>
                <div className="space-y-1">
                  <h5 className="text-sm font-bold text-slate-900">
                    Primero indicá si el cliente retira ahora
                  </h5>
                  <p className="text-xs text-slate-500 max-w-xs mx-auto">
                    Si retira, vas a poder elegir exactamente cuántas unidades y de qué depósito
                    salen. Las que falten quedarán automáticamente pendientes de retiro.
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-2 max-w-sm mx-auto pt-1">
                  <button
                    type="button"
                    onClick={() => handleSelectPickupChoice('yes')}
                    className="min-h-[42px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <PackageCheck className="w-4 h-4 shrink-0" />
                    <span>Sí, retira</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSelectPickupChoice('no')}
                    className="min-h-[42px] px-3 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Clock className="w-4 h-4 shrink-0" />
                    <span>Retira después</span>
                  </button>
                </div>
              </div>
            ) : pickupChoice === 'no' ? (
              <div className="bg-white border border-amber-300 rounded-2xl p-4 space-y-3 shadow-2xs">
                <div className="flex items-start gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
                    <Clock className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h5 className="text-sm font-bold text-amber-950">
                      Todos los neumáticos quedan pendientes de retiro
                    </h5>
                    <p className="text-xs text-slate-600 mt-0.5">
                      No se descontará stock hoy. Cuando el cliente pase a retirarlos, podrás
                      verlos en el recordatorio de <strong>Inicio</strong>.
                    </p>
                  </div>
                </div>

                <ul className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden bg-slate-50/60">
                  {items.map((it) => (
                    <li
                      key={it.lineId}
                      className="px-3 py-2.5 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <strong className="text-slate-900 font-bold">
                          {it.tire.dimensiones}
                        </strong>{' '}
                        <span className="text-slate-600">
                          {it.tire.marca} {it.tire.modelo}
                        </span>
                      </div>
                      <span className="font-mono font-bold text-amber-800 whitespace-nowrap shrink-0 tabular-nums">
                        {it.quantity} pend.
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <div className="space-y-3">
                {items.map((item, idx) => {
                  const alloc = allocations[item.lineId] || { local: 0, santaRosa: 0, america: 0 };
                  const status = lineStatuses[idx];
                  const seg = inferTireSegment(item.tire);

                  return (
                    <div
                      key={item.lineId}
                      className={`rounded-2xl border p-3.5 space-y-3 transition-colors bg-white shadow-2xs ${
                        status.excess > 0
                          ? 'border-rose-400 bg-rose-50/30'
                          : status.pending > 0
                          ? 'border-amber-300 bg-amber-50/20'
                          : 'border-slate-200'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2 min-w-0">
                          <span
                            className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                              seg === 'camion'
                                ? 'bg-indigo-50 text-indigo-700'
                                : 'bg-sky-50 text-sky-700'
                            }`}
                          >
                            {seg === 'camion' ? (
                              <Truck className="w-4 h-4" />
                            ) : (
                              <Car className="w-4 h-4" />
                            )}
                          </span>
                          <div className="min-w-0">
                            <div className="flex items-baseline gap-2 flex-wrap">
                              <strong className="text-sm font-bold text-slate-900">
                                {item.tire.marca} {item.tire.modelo}
                              </strong>
                              <span className="font-mono font-bold text-xs text-emerald-700 tabular-nums">
                                {item.tire.dimensiones}
                              </span>
                            </div>
                            <div className="text-[11px] font-medium text-slate-500 mt-0.5 tabular-nums">
                              Compró {status.needed} {status.needed === 1 ? 'unidad' : 'unidades'}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => autoDistributeLine(item)}
                            disabled={isSubmitting}
                            className="min-h-[28px] px-2 rounded-lg bg-slate-50 border border-slate-200 hover:border-emerald-400 text-slate-700 hover:text-emerald-700 text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors"
                            title="Repartir automáticamente según stock disponible"
                          >
                            <Sparkles className="w-3 h-3" />
                            <span>Auto</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => clearLineToZero(item.lineId)}
                            disabled={isSubmitting}
                            className="min-h-[28px] px-2 rounded-lg bg-slate-50 border border-slate-200 hover:border-amber-400 text-slate-600 hover:text-amber-800 text-[11px] font-semibold cursor-pointer transition-colors"
                            title="Dejar esta línea en 0 (todo pendiente)"
                          >
                            0
                          </button>
                        </div>
                      </div>

                      {/* Real-time per-line status */}
                      <div
                        className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold flex items-center justify-between gap-2 tabular-nums ${
                          status.excess > 0
                            ? 'bg-rose-100 text-rose-800 border border-rose-200'
                            : status.pending > 0
                            ? 'bg-amber-100/80 text-amber-950 border border-amber-200'
                            : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                        }`}
                      >
                        <span className="flex items-center gap-1.5">
                          {status.excess > 0 ? (
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          ) : status.pending > 0 ? (
                            <Clock className="w-3.5 h-3.5 shrink-0 text-amber-700" />
                          ) : (
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-600" />
                          )}
                          {status.excess > 0
                            ? `Te pasaste por ${status.excess} ${
                                status.excess === 1 ? 'unidad' : 'unidades'
                              }`
                            : status.pending > 0
                            ? `${status.pending} ${
                                status.pending === 1 ? 'quedará pendiente' : 'quedarán pendientes'
                              } de retiro`
                            : 'Retiro completo asignado'}
                        </span>
                        <span className="font-mono font-bold whitespace-nowrap">
                          Retira {status.assigned}/{status.needed}
                        </span>
                      </div>

                      {/* 3 Depot Steppers */}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        {BRANCH_OPTIONS.map((b) => {
                          const avail = getBranchStockForTire(item.tire, b.id);
                          const qty = Math.max(0, Math.round(alloc[b.id] || 0));
                          const totalReqForTireBranch =
                            tireBranchDemand.get(`${item.tire.id}::${b.id}`)?.needed || qty;
                          const isShort = qty > 0 && totalReqForTireBranch > avail;

                          return (
                            <div
                              key={b.id}
                              className={`rounded-xl border p-2 flex sm:flex-col items-center sm:items-stretch justify-between gap-2 transition-colors ${
                                isShort
                                  ? 'bg-amber-50 border-amber-400'
                                  : qty > 0
                                  ? 'bg-emerald-50/70 border-emerald-400'
                                  : 'bg-slate-50/60 border-slate-200'
                              }`}
                            >
                              <div className="min-w-0 sm:flex sm:items-center sm:justify-between sm:gap-1">
                                <button
                                  type="button"
                                  onClick={() => assignLineToSingleBranch(item, b.id)}
                                  disabled={isSubmitting}
                                  className="text-xs font-bold text-slate-900 hover:text-emerald-700 text-left truncate cursor-pointer"
                                  title={`Asignar las ${item.quantity} un. a ${b.shortLabel}`}
                                >
                                  {b.shortLabel}
                                </button>
                                <span
                                  className={`text-[11px] font-mono tabular-nums block ${
                                    isShort
                                      ? 'text-amber-800 font-bold'
                                      : avail > 0
                                      ? 'text-emerald-700 font-semibold'
                                      : 'text-slate-400'
                                  }`}
                                >
                                  {avail} disp.
                                </span>
                              </div>

                              <div className="flex items-stretch rounded-lg border border-slate-200 bg-white overflow-hidden shrink-0">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setBranchQty(item.lineId, b.id, Math.max(0, qty - 1))
                                  }
                                  disabled={qty <= 0 || isSubmitting}
                                  className="min-w-[36px] sm:min-w-[30px] min-h-[36px] sm:min-h-[32px] flex items-center justify-center hover:bg-slate-100 text-slate-700 cursor-pointer disabled:opacity-35"
                                  aria-label={`Quitar 1 de ${b.shortLabel}`}
                                >
                                  <Minus className="w-3.5 h-3.5" />
                                </button>
                                <input
                                  type="number"
                                  min={0}
                                  step={1}
                                  inputMode="numeric"
                                  value={qty}
                                  disabled={isSubmitting}
                                  onChange={(e) => {
                                    const parsed = parseInt(e.target.value, 10);
                                    setBranchQty(
                                      item.lineId,
                                      b.id,
                                      Number.isNaN(parsed) ? 0 : parsed
                                    );
                                  }}
                                  className="w-11 sm:w-full min-w-0 text-center font-mono font-bold text-sm tabular-nums outline-hidden bg-white"
                                />
                                <button
                                  type="button"
                                  onClick={() => setBranchQty(item.lineId, b.id, qty + 1)}
                                  disabled={isSubmitting}
                                  className="min-w-[36px] sm:min-w-[30px] min-h-[36px] sm:min-h-[32px] flex items-center justify-center hover:bg-slate-100 text-slate-700 cursor-pointer disabled:opacity-35"
                                  aria-label={`Sumar 1 de ${b.shortLabel}`}
                                >
                                  +
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}

                {shortages.length > 0 && !allowNegativeStock && (
                  <div className="bg-amber-50 border border-amber-300 rounded-xl p-3 space-y-2">
                    <div className="flex items-start gap-2 text-xs text-amber-900">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                      <div className="space-y-1">
                        <div className="font-bold">Stock insuficiente en algún depósito</div>
                        <ul className="list-disc pl-4 space-y-0.5 text-[11px]">
                          {shortages.map((sh) => (
                            <li key={`${sh.tireName}-${sh.branch}`}>
                              <strong>{sh.tireName}</strong> en{' '}
                              <strong>{BRANCH_LABEL_MAP[sh.branch] || sh.branch}</strong>: elegiste{' '}
                              <span className="font-mono font-bold">{sh.needed}</span>, hay{' '}
                              <span className="font-mono font-bold">{sh.available}</span>.
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>

                    <label className="flex items-center gap-2.5 cursor-pointer text-xs font-semibold text-amber-950">
                      <input
                        type="checkbox"
                        checked={allowShortage}
                        onChange={(e) => setAllowShortage(e.target.checked)}
                        className="w-4 h-4 accent-emerald-700 cursor-pointer shrink-0"
                      />
                      <span>Autorizar igual (deja el depósito en 0)</span>
                    </label>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* RIGHT COLUMN: Full-height Reactive Receipt Preview (same philosophy as WhatsApp & Presupuesto) */}
          <div className="md:col-span-7 lg:col-span-7 xl:col-span-7 md:h-full md:min-h-0 flex flex-col">
            <SaleReceiptView
              sale={previewSale}
              isDraft={true}
              businessInfo={businessInfo}
              hideActionBar={true}
              previewContainerClassName="min-h-[420px] md:min-h-0 md:flex-1"
            />
          </div>
        </div>

        {/* Sticky Footer Actions */}
        <div className="bg-white border-t border-slate-200 px-3 sm:px-5 py-2.5 shrink-0 pb-safe space-y-2">
          {exportError && (
            <div className="bg-rose-50 border border-rose-200 rounded-lg px-3 py-1.5 text-xs font-semibold text-rose-800">
              {exportError}
            </div>
          )}

          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2">
            {/* Downloads Group */}
            <div className="grid grid-cols-2 lg:flex items-center gap-2 lg:order-2">
              <button
                type="button"
                onClick={handleExportPdf}
                disabled={previewSale.items.length === 0 || isExportingPdf}
                className={`min-h-[42px] px-3.5 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-colors disabled:opacity-45 whitespace-nowrap ${
                  hasDownloadedPdf
                    ? 'bg-emerald-50 border border-emerald-300 text-emerald-800 hover:bg-emerald-100'
                    : 'bg-slate-900 hover:bg-slate-800 text-white'
                }`}
                title="Descargar comprobante PDF A4 horizontal (2 copias A5)"
              >
                {isExportingPdf ? (
                  <RefreshCw className="w-4 h-4 animate-spin shrink-0" />
                ) : hasDownloadedPdf ? (
                  <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <FileDown className="w-4 h-4 text-emerald-400 shrink-0" />
                )}
                <span>
                  {isExportingPdf
                    ? 'Generando...'
                    : hasDownloadedPdf
                    ? 'PDF listo'
                    : 'PDF A4 (2× A5)'}
                </span>
              </button>

              <button
                type="button"
                onClick={handleExportPng}
                disabled={previewSale.items.length === 0 || isExportingPng}
                className={`min-h-[42px] px-3.5 rounded-xl border font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-colors disabled:opacity-45 whitespace-nowrap ${
                  hasDownloadedPng
                    ? 'bg-sky-100 border-sky-300 text-sky-900 hover:bg-sky-200/70'
                    : 'bg-sky-50 border-sky-200 text-sky-800 hover:bg-sky-100'
                }`}
                title="Descargar comprobante como imagen PNG (1 copia)"
              >
                {isExportingPng ? (
                  <RefreshCw className="w-4 h-4 animate-spin shrink-0" />
                ) : hasDownloadedPng ? (
                  <Check className="w-4 h-4 text-sky-700 shrink-0" />
                ) : (
                  <ImageIcon className="w-4 h-4 shrink-0" />
                )}
                <span>
                  {isExportingPng ? 'Generando...' : hasDownloadedPng ? 'Imagen lista' : 'Imagen PNG'}
                </span>
              </button>
            </div>

            {/* Volver & Confirmar */}
            <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center gap-2 lg:order-1 lg:flex-1 lg:justify-between">
              <button
                type="button"
                onClick={onClose}
                disabled={isSubmitting}
                className="min-h-[42px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                <ArrowLeft className="w-4 h-4 shrink-0" />
                <span>Volver</span>
              </button>

              <button
                type="button"
                onClick={handleConfirmClick}
                disabled={!canConfirm}
                className="min-h-[44px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors shadow-sm whitespace-nowrap lg:hidden"
              >
                {isSubmitting ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin shrink-0" />
                    <span>Confirmando...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>
                      {totalPendingUnits > 0
                        ? `Confirmar (${totalPendingUnits} pend.)`
                        : 'Confirmar venta'}
                    </span>
                  </>
                )}
              </button>
            </div>

            {/* Confirmar right-most on desktop */}
            <button
              type="button"
              onClick={handleConfirmClick}
              disabled={!canConfirm}
              className="hidden lg:flex min-h-[44px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white font-bold text-sm items-center justify-center gap-2 cursor-pointer transition-colors shadow-sm whitespace-nowrap lg:order-3"
            >
              {isSubmitting ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin shrink-0" />
                  <span>Confirmando...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>
                    {totalPendingUnits > 0
                      ? `Confirmar (${totalPendingUnits} pend.)`
                      : 'Confirmar venta'}
                  </span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* In-app Confirmation Modal when confirming with pending pickups */}
        {showPendingConfirm && pendingLines.length > 0 && (
          <div
            className="fixed inset-0 z-[80] bg-slate-950/70 backdrop-blur-[2px] flex items-center justify-center p-4 animate-fadeIn"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="pending-confirm-title"
          >
            <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-amber-300 overflow-hidden">
              <div className="bg-amber-50 border-b border-amber-200 px-5 py-4 flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-100 border border-amber-300 text-amber-800 flex items-center justify-center shrink-0">
                  <Clock className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h4
                    id="pending-confirm-title"
                    className="text-base font-bold text-amber-950 leading-tight"
                  >
                    Neumáticos pendientes de retiro
                  </h4>
                  <p className="text-xs text-amber-800 mt-0.5 tabular-nums">
                    {totalPendingUnits}{' '}
                    {totalPendingUnits === 1
                      ? 'unidad quedará pendiente'
                      : 'unidades quedarán pendientes'}
                  </p>
                </div>
              </div>

              <div className="p-5 space-y-3.5 text-sm text-slate-700">
                <p className="leading-snug text-xs sm:text-sm">
                  {pickupChoice === 'no' ? (
                    <>
                      Indicaste que el cliente <strong>no retira ahora</strong>. Los siguientes
                      neumáticos no se descontarán del stock hoy y quedarán registrados como{' '}
                      <strong>pendientes de retiro</strong>:
                    </>
                  ) : (
                    <>
                      No seleccionaste depósito de retiro para los siguientes neumáticos, por lo que
                      no se descontarán del stock hoy y quedarán registrados como{' '}
                      <strong>pendientes de retiro</strong>:
                    </>
                  )}
                </p>

                <ul className="bg-amber-50/70 border border-amber-200 rounded-xl divide-y divide-amber-200/70 overflow-hidden">
                  {pendingLines.map((pl) => (
                    <li key={pl.lineId} className="px-3.5 py-2.5 text-xs space-y-0.5">
                      <div className="text-slate-900">
                        <strong className="font-bold text-amber-900 tabular-nums">
                          {pl.pending} {pl.pending === 1 ? 'neumático' : 'neumáticos'}
                        </strong>{' '}
                        de medida{' '}
                        <strong className="font-mono font-bold text-slate-900">
                          {pl.item.tire.dimensiones}
                        </strong>{' '}
                        ({pl.item.tire.marca} {pl.item.tire.modelo})
                      </div>
                      {pickupChoice === 'yes' && (
                        <div className="text-[11px] text-amber-800 tabular-nums">
                          Compró {pl.needed} · retira ahora {pl.assigned} · quedan {pl.pending}{' '}
                          pendientes
                        </div>
                      )}
                    </li>
                  ))}
                </ul>

                <p className="text-xs text-slate-500 leading-snug">
                  Te dejaremos un recordatorio en <strong>Inicio</strong> para marcarlos como
                  entregados cuando el cliente los retire. ¿Querés confirmar la venta?
                </p>
              </div>

              <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => setShowPendingConfirm(false)}
                  className="min-h-[42px] px-4 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 text-xs font-bold cursor-pointer transition-colors"
                >
                  Volver y revisar
                </button>
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={commitFinalSale}
                  className="min-h-[42px] px-4 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  {isSubmitting ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin shrink-0" />
                      <span>Confirmando...</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>Sí, confirmar venta</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
