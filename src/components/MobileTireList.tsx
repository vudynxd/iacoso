import React, { useState, useEffect, useRef, useMemo, useCallback, memo } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  CheckSquare,
  Square,
  Disc,
  X,
  Plus,
  SlidersHorizontal,
  Banknote,
  Layers,
  Edit3,
  ChevronDown,
  ChevronUp,
  RotateCcw,
} from 'lucide-react';
import { Tire, ColumnKey, SortState, StockStatusFilter, StockBranch } from '../types';
import { formatCurrency, getBrandBadgeClass } from '../utils/formatters';
import { resolveTirePricing } from '../utils/tirePricing';
import { calculateBNACuota } from '../utils/bnaCalculator';
import { getCommercialConfig } from '../utils/commercialConfig';

export type MobileStockViewMode = 'all' | 'total' | 'local' | 'santaRosa' | 'america';
export type MobilePaymentPlanMode = 'pampa' | 'bna' | 'cheques' | 'all';

type BranchKey = 'local' | 'santaRosa' | 'america' | 'total';

interface EditingBranchCell {
  id: string;
  branch: BranchKey;
  value: string;
}

interface MobileTireListProps {
  tires: Tire[];
  selectedTireIds: string[];
  onToggleSelectTire: (id: string) => void;
  onSelectAllVisible: (ids: string[]) => void;
  onDeselectAll: () => void;
  onAddTire?: () => void;
  onEditTire?: (tire: Tire) => void;
  onUpdateBranchStock?: (id: string, branch: BranchKey, delta: number) => void;
  onSetDirectBranchStock?: (id: string, branch: BranchKey, newStock: number) => void;
  onOpenFilterModal?: () => void;
  activeFiltersCount?: number;
  activeBranchFilter?: StockBranch;
  onFilterBranch?: (branch: StockBranch) => void;
  stockStatusFilter?: StockStatusFilter;
  onCycleStockStatus?: () => void;
  sortState?: SortState;
  onApplySort?: (column: ColumnKey, direction: 'asc' | 'desc') => void;
  onClearSort?: () => void;
  hasActiveFilters?: boolean;
  onClearAllFilters?: () => void;
  isPaymentViewMode?: boolean;
  onTogglePaymentViewMode?: () => void;
  showMayoristaPrices?: boolean;
  onToggleMayoristaPrices?: () => void;
  resetPageKey?: string;
  onOpenFullQuote?: (tire: Tire) => void;
}

const STOCK_VIEW_OPTIONS: { key: MobileStockViewMode; label: string }[] = [
  { key: 'all', label: 'Todas (3 Suc.)' },
  { key: 'total', label: 'Stock Total' },
  { key: 'local', label: 'Local' },
  { key: 'santaRosa', label: 'S. Rosa' },
  { key: 'america', label: 'América' },
];

const PAYMENT_PLAN_OPTIONS: { key: MobilePaymentPlanMode; label: string }[] = [
  { key: 'pampa', label: 'Pampa (4 y 20c)' },
  { key: 'bna', label: 'BNA (3 a 20 cuotas)' },
  { key: 'cheques', label: 'Cheques / Plazos / Men.' },
  { key: 'all', label: 'Todos los planes' },
];

const BNA_TERMS = [3, 6, 9, 12, 15, 18, 20] as const;

interface MobileTireCardProps {
  tire: Tire;
  isSelected: boolean;
  isPaymentViewMode: boolean;
  stockViewMode: MobileStockViewMode;
  paymentPlanMode: MobilePaymentPlanMode;
  paymentHeaderLabel: string;
  showMayoristaPrices: boolean;
  isPaymentExpanded: boolean;
  editingBranch: EditingBranchCell | null;
  bnaRates: Record<number, number>;
  canEditStock: boolean;
  onToggleSelectTire: (id: string) => void;
  onToggleExpandPayment: (id: string) => void;
  onStartEditBranch: (id: string, branch: BranchKey, value: number) => void;
  onChangeEditBranchValue: (value: string) => void;
  onCommitEditBranch: () => void;
  onCancelEditBranch: () => void;
  onOpenFullQuote?: (tire: Tire) => void;
  onEditTire?: (tire: Tire) => void;
}

const MobileTireCard = memo<MobileTireCardProps>(({
  tire,
  isSelected,
  isPaymentViewMode,
  stockViewMode,
  paymentPlanMode,
  paymentHeaderLabel,
  showMayoristaPrices,
  isPaymentExpanded,
  editingBranch,
  bnaRates,
  canEditStock,
  onToggleSelectTire,
  onToggleExpandPayment,
  onStartEditBranch,
  onChangeEditBranchValue,
  onCommitEditBranch,
  onCancelEditBranch,
  onOpenFullQuote,
  onEditTire,
}) => {
  const stockLoc = tire.stockLocal !== undefined ? tire.stockLocal : 0;
  const stockSR = tire.stockSantaRosa !== undefined ? tire.stockSantaRosa : 0;
  const stockAm = tire.stockAmerica !== undefined ? tire.stockAmerica : 0;
  const totalStock = tire.stock !== undefined ? tire.stock : stockLoc + stockSR + stockAm;
  const pricing = resolveTirePricing(tire);
  const precioMayorista = pricing.mayorista?.total || 0;
  const cuota4 = pricing.pampa4?.cuota || 0;
  const cuota20 = pricing.pampa20?.cuota || 0;

  const getBnaPlan = (term: number) => {
    const real = pricing.bna[term];
    if (real && real.cuota > 0) {
      return { term, cuotaVal: real.cuota, totalVal: real.total, isCalculated: false };
    }
    if (tire.precioContado > 0) {
      const calc = calculateBNACuota(tire.precioContado, term, bnaRates);
      return {
        term,
        cuotaVal: calc.valorCuota,
        totalVal: calc.totalFinanciado,
        isCalculated: true,
      };
    }
    return { term, cuotaVal: 0, totalVal: 0, isCalculated: false };
  };

  const bna3Plan = getBnaPlan(3);
  const bna6Plan = getBnaPlan(6);
  const bna12Plan = getBnaPlan(12);
  const bna3 = bna3Plan.cuotaVal;
  const bna6 = bna6Plan.cuotaVal;
  const bna12 = bna12Plan.cuotaVal;
  const cheque30 = pricing.chequeByKey['15/30']?.amount || pricing.chequeByKey['0/30']?.amount || 0;
  const cheque60 = pricing.chequeByKey['0/60']?.amount || 0;
  const cheque90 = pricing.chequeByKey['0/90']?.amount || 0;
  const cheque120 = pricing.chequeByKey['0/120']?.amount || 0;
  const menonita = pricing.menonita1?.total || 0;

  const focusedBranch =
    stockViewMode === 'local'
      ? { key: 'local' as const, label: 'Sucursal Local', value: stockLoc }
      : stockViewMode === 'santaRosa'
      ? { key: 'santaRosa' as const, label: 'Sucursal Santa Rosa', value: stockSR }
      : stockViewMode === 'america'
      ? { key: 'america' as const, label: 'Sucursal América', value: stockAm }
      : null;

  const renderInlineStockCounter = (branchKey: BranchKey, value: number) => {
    const isEditingThis = editingBranch?.branch === branchKey;

    const branchBgMap: Record<BranchKey, string> = {
      local: 'bg-emerald-50 border-emerald-200 text-emerald-800',
      santaRosa: 'bg-sky-50 border-sky-200 text-sky-800',
      america: 'bg-amber-50 border-amber-200 text-amber-800',
      total:
        value > 0
          ? 'bg-slate-900 border-slate-900 text-emerald-300'
          : 'bg-rose-50 border-rose-200 text-rose-700',
    };

    return (
      <div className="flex items-center justify-center">
        {isEditingThis && editingBranch ? (
          <input
            type="number"
            inputMode="numeric"
            min="0"
            autoFocus
            value={editingBranch.value}
            onChange={(e) => onChangeEditBranchValue(e.target.value)}
            onBlur={onCommitEditBranch}
            onKeyDown={(e) => {
              if (e.key === 'Enter') onCommitEditBranch();
              if (e.key === 'Escape') onCancelEditBranch();
            }}
            className="w-24 h-11 text-center text-base font-mono font-black border-2 border-sky-500 bg-white text-slate-900 focus:outline-none rounded-xl"
          />
        ) : (
          <button
            type="button"
            onClick={() => {
              if (canEditStock) {
                onStartEditBranch(tire.id, branchKey, value);
              }
            }}
            className={`w-full h-11 px-3 flex items-center justify-center font-black font-mono text-base tabular-nums cursor-pointer rounded-xl border shadow-2xs ${branchBgMap[branchKey]}`}
            title="Tocar para ingresar cantidad exacta"
          >
            {value} un.
          </button>
        )}
      </div>
    );
  };

  return (
    <div
      onClick={() => onToggleSelectTire(tire.id)}
      className={`p-3.5 flex items-start gap-2.5 rounded-2xl border transition-colors cursor-pointer select-none shadow-2xs ${
        isSelected
          ? 'bg-emerald-50/70 border-emerald-400 ring-1 ring-emerald-200'
          : 'bg-white border-slate-200'
      }`}
    >
      {/* Checkbox de selección */}
      <div className="pt-0.5 flex-shrink-0">
        {isSelected ? (
          <CheckSquare className="w-5 h-5 text-emerald-600" />
        ) : (
          <Square className="w-5 h-5 text-slate-300" />
        )}
      </div>

      {/* Contenido de tarjeta */}
      <div className="flex-1 min-w-0 space-y-2.5">
        {/* Fila superior: texto a ancho completo + precio contado a la derecha */}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-baseline gap-2 flex-wrap">
              <span className="font-mono text-lg sm:text-xl font-black text-slate-900 tracking-tight leading-tight tabular-nums">
                {tire.dimensiones}
              </span>
              {tire.indice && (
                <span className="font-mono text-xs font-semibold text-slate-500">
                  {tire.indice}
                </span>
              )}
              {(tire.extendedPrices?.traccion || tire.extendedPrices?.tecno) && (
                <span className="text-xs font-medium text-slate-500">
                  · {[tire.extendedPrices?.traccion, tire.extendedPrices?.tecno]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <span
                className={`px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide rounded-lg flex-shrink-0 border ${getBrandBadgeClass(tire.marca)}`}
              >
                {tire.marca}
              </span>
              <span
                className="font-semibold text-sm text-slate-800 leading-snug break-words"
                title={tire.modelo}
              >
                {tire.modelo}
              </span>
            </div>
          </div>

          {/* Derecha: Precio Contado limpio */}
          <div className="text-right shrink-0">
            <span className="text-[11px] text-slate-500 font-semibold leading-none block">
              Contado
            </span>
            <span className="font-mono font-black text-lg text-emerald-700 tracking-tight leading-tight tabular-nums mt-0.5 block">
              {formatCurrency(tire.precioContado)}
            </span>
          </div>
        </div>

        {/* Área inferior: Precios y Cuotas vs Control de Stock */}
        {isPaymentViewMode ? (
          <div
            className="bg-emerald-50/60 border border-emerald-200 p-2.5 space-y-2 rounded-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-emerald-200 pb-1.5">
              <span className="text-xs font-bold text-emerald-900">{paymentHeaderLabel}</span>
              <span
                className={`font-mono font-bold text-xs px-2 py-0.5 rounded-lg tabular-nums ${
                  totalStock > 0 ? 'bg-slate-900 text-emerald-300' : 'bg-rose-100 text-rose-700'
                }`}
              >
                Stock: {totalStock}
              </span>
            </div>

            {/* Contado + Mayorista siempre visibles cuando Mayorista ON */}
            <div className={`grid ${showMayoristaPrices ? 'grid-cols-2' : 'grid-cols-1'} gap-1.5 text-xs font-mono`}>
              <div className="bg-white px-2.5 py-2 border border-emerald-200 rounded-lg flex items-center justify-between">
                <span className="text-[11px] font-sans font-bold text-slate-500">Contado</span>
                <span className="font-black text-xs text-slate-900 tabular-nums">
                  {formatCurrency(tire.precioContado)}
                </span>
              </div>

              {showMayoristaPrices && (
                <div className="bg-amber-50 px-2.5 py-2 border border-amber-200 rounded-lg flex items-center justify-between">
                  <span className="text-[11px] font-sans font-bold text-amber-800">Mayorista</span>
                  <span className="font-black text-xs text-amber-900 tabular-nums">
                    {precioMayorista > 0 ? formatCurrency(precioMayorista) : '—'}
                  </span>
                </div>
              )}
            </div>

            {/* Pampa (4c / 20c) */}
            {(paymentPlanMode === 'pampa' || paymentPlanMode === 'all') && (
              <div className="grid grid-cols-2 gap-1.5 text-xs font-mono">
                <div className="bg-white p-2 border border-emerald-200 rounded-lg">
                  <div className="text-[11px] font-sans font-bold text-emerald-700 leading-none">
                    Pampa 4 cuotas
                  </div>
                  {cuota4 > 0 ? (
                    <>
                      <div className="font-black text-sm text-emerald-800 mt-1 tabular-nums">
                        4x {formatCurrency(cuota4)}
                      </div>
                      <div className="text-[11px] font-sans font-medium text-slate-500 tabular-nums">
                        Total {formatCurrency(tire.extendedPrices?.pampaTotals?.c4 || cuota4 * 4)}
                      </div>
                    </>
                  ) : (
                    <div className="font-bold text-xs text-slate-400 mt-1">—</div>
                  )}
                </div>

                <div className="bg-white p-2 border border-emerald-200 rounded-lg">
                  <div className="text-[11px] font-sans font-bold text-emerald-700 leading-none">
                    Pampa 20 cuotas
                  </div>
                  {cuota20 > 0 ? (
                    <>
                      <div className="font-black text-sm text-emerald-800 mt-1 tabular-nums">
                        20x {formatCurrency(cuota20)}
                      </div>
                      <div className="text-[11px] font-sans font-medium text-slate-500 tabular-nums">
                        Total {formatCurrency(tire.extendedPrices?.pampaTotals?.c20 || cuota20 * 20)}
                      </div>
                    </>
                  ) : (
                    <div className="font-bold text-xs text-slate-400 mt-1">—</div>
                  )}
                </div>
              </div>
            )}

            {/* BNA (3, 6, 9, 12, 15, 18, 20c) — automático si no viene en planilla */}
            {(paymentPlanMode === 'bna' || paymentPlanMode === 'all') && (() => {
              const bnaItems = BNA_TERMS
                .map((term) => getBnaPlan(term))
                .filter((item) => item.cuotaVal > 0);

              if (bnaItems.length === 0) {
                return paymentPlanMode === 'bna' ? (
                  <div className="bg-white p-2.5 border border-sky-200 rounded-lg text-xs text-slate-600">
                    Sin precio de contado cargado para calcular cuotas Banco Nación.
                  </div>
                ) : null;
              }

              return (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 text-xs font-mono">
                  {bnaItems.map(({ term, cuotaVal, totalVal, isCalculated }) => (
                    <div key={term} className="bg-white p-2 border border-sky-200 rounded-lg">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[11px] font-sans font-bold text-sky-700 leading-none">
                          BNA {term}c
                        </span>
                        {isCalculated && (
                          <span className="text-[9px] font-sans font-bold uppercase text-sky-600 bg-sky-50 px-1 py-0.5 rounded">
                            Calc.
                          </span>
                        )}
                      </div>
                      <div className="font-black text-sky-900 mt-1 tabular-nums">
                        {term}x {formatCurrency(cuotaVal)}
                      </div>
                      <div className="text-[11px] font-sans text-slate-500 tabular-nums">
                        Total {formatCurrency(totalVal)}
                      </div>
                    </div>
                  ))}
                </div>
              );
            })()}

            {/* Cheques, Plazos Camión, Ref. IVA y Menonita (solo cargados) */}
            {(paymentPlanMode === 'cheques' || paymentPlanMode === 'all') && (() => {
              const menonita2 = pricing.menonita2?.total || 0;
              const refIva = pricing.referenciaIva;
              const hasAnyChequeOrMen =
                menonita > 0 ||
                menonita2 > 0 ||
                refIva > 0 ||
                Boolean(pricing.cheque10) ||
                Boolean(pricing.cheque12) ||
                pricing.cheques.length > 0;

              if (!hasAnyChequeOrMen) {
                return paymentPlanMode === 'cheques' ? (
                  <div className="bg-white p-2.5 border border-indigo-200 rounded-lg text-xs text-slate-600">
                    Sin cheques ni Menonita cargados. Usá «Planes» para cálculo rápido temporal.
                  </div>
                ) : null;
              }

              return (
                <div className="grid grid-cols-2 gap-1.5 text-xs font-mono">
                  {refIva > 0 && (
                    <div className="bg-white p-2 border border-slate-200 rounded-lg col-span-2 flex items-center justify-between gap-2">
                      <span className="text-[11px] font-sans font-bold text-slate-600">
                        Ref. Base c/IVA
                      </span>
                      <span className="font-black text-xs text-slate-900 tabular-nums">
                        {formatCurrency(refIva)}
                      </span>
                    </div>
                  )}

                  {(menonita > 0 || menonita2 > 0) && (
                    <div className="bg-white p-2 border border-violet-200 rounded-lg col-span-2 flex items-center justify-between gap-2">
                      <span className="text-[11px] font-sans font-bold text-violet-800">
                        Menonita {menonita2 > 0 ? 'Lista 1 / 2' : '(Unitario)'}
                      </span>
                      <span className="font-black text-xs text-violet-900 tabular-nums">
                        {menonita > 0 ? formatCurrency(menonita) : '—'}
                        {menonita2 > 0 ? ` / ${formatCurrency(menonita2)}` : ''}
                      </span>
                    </div>
                  )}

                  {pricing.cheque10 && (
                    <div className="bg-white p-2 border border-indigo-200 rounded-lg">
                      <div className="text-[11px] font-sans font-bold text-indigo-700 leading-none">
                        10 Pagos (0/300)
                      </div>
                      <div className="font-black text-indigo-900 mt-1 tabular-nums">
                        {formatCurrency(pricing.cheque10.total)}
                      </div>
                    </div>
                  )}

                  {pricing.cheque12 && (
                    <div className="bg-white p-2 border border-indigo-200 rounded-lg">
                      <div className="text-[11px] font-sans font-bold text-indigo-700 leading-none">
                        12 Valores
                      </div>
                      <div className="font-black text-indigo-900 mt-1 tabular-nums">
                        12x {formatCurrency(pricing.cheque12.cuota)}
                      </div>
                    </div>
                  )}

                  {pricing.cheques.map((ch) => (
                    <div key={ch.key} className="bg-white p-2 border border-amber-200 rounded-lg">
                      <div className="text-[11px] font-sans font-bold text-amber-800 leading-none">
                        Cheque {ch.shortLabel}
                      </div>
                      <div className="font-black text-amber-900 mt-1 tabular-nums">
                        {formatCurrency(ch.amount)}
                      </div>
                    </div>
                  ))}
                </div>
              );
            })()}

            {/* En modo Pampa compacto, desplegable individual y enlace directo a Planes */}
            {paymentPlanMode === 'pampa' && (
              <>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onToggleExpandPayment(tire.id)}
                    className="flex-1 min-h-[40px] px-3 py-1.5 bg-white border border-emerald-200 rounded-xl text-emerald-800 text-xs font-bold flex items-center justify-between cursor-pointer"
                  >
                    <span>Más cuotas y cheques</span>
                    {isPaymentExpanded ? (
                      <ChevronUp className="w-4 h-4" />
                    ) : (
                      <ChevronDown className="w-4 h-4" />
                    )}
                  </button>
                  {onOpenFullQuote && (
                    <button
                      type="button"
                      onClick={() => onOpenFullQuote(tire)}
                      className="min-h-[40px] px-3 py-1.5 bg-slate-900 text-white rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer"
                    >
                      Ver todos
                    </button>
                  )}
                </div>

                {isPaymentExpanded && (
                  <div className="grid grid-cols-2 gap-1.5 text-xs font-mono pt-0.5">
                    <div className="bg-white p-2 border border-sky-200 rounded-lg">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[11px] font-sans font-bold text-sky-700">
                          BNA 3 cuotas
                        </span>
                        {bna3Plan.isCalculated && (
                          <span className="text-[9px] font-sans font-bold uppercase text-sky-600 bg-sky-50 px-1 py-0.5 rounded">
                            Calc.
                          </span>
                        )}
                      </div>
                      <div className="font-black text-sky-900 tabular-nums">
                        {bna3 > 0 ? `3x ${formatCurrency(bna3)}` : '—'}
                      </div>
                    </div>
                    <div className="bg-white p-2 border border-sky-200 rounded-lg">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[11px] font-sans font-bold text-sky-700">
                          BNA 6 cuotas
                        </span>
                        {bna6Plan.isCalculated && (
                          <span className="text-[9px] font-sans font-bold uppercase text-sky-600 bg-sky-50 px-1 py-0.5 rounded">
                            Calc.
                          </span>
                        )}
                      </div>
                      <div className="font-black text-sky-900 tabular-nums">
                        {bna6 > 0 ? `6x ${formatCurrency(bna6)}` : '—'}
                      </div>
                    </div>
                    <div className="bg-white p-2 border border-sky-200 rounded-lg">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[11px] font-sans font-bold text-sky-700">
                          BNA 12 cuotas
                        </span>
                        {bna12Plan.isCalculated && (
                          <span className="text-[9px] font-sans font-bold uppercase text-sky-600 bg-sky-50 px-1 py-0.5 rounded">
                            Calc.
                          </span>
                        )}
                      </div>
                      <div className="font-black text-sky-900 tabular-nums">
                        {bna12 > 0 ? `12x ${formatCurrency(bna12)}` : '—'}
                      </div>
                    </div>
                    <div className="bg-white p-2 border border-violet-200 rounded-lg">
                      <div className="text-[11px] font-sans font-bold text-violet-700">Menonita</div>
                      <div className="font-black text-violet-900 tabular-nums">
                        {menonita > 0 ? formatCurrency(menonita) : '—'}
                      </div>
                    </div>
                    {(cheque30 > 0 || cheque60 > 0 || cheque90 > 0 || cheque120 > 0) && (
                      <>
                        <div className="bg-white p-2 border border-amber-200 rounded-lg">
                          <div className="text-[11px] font-sans font-bold text-amber-800">
                            Cheques 30 / 60
                          </div>
                          <div className="font-bold text-amber-900 tabular-nums">
                            {cheque30 > 0 ? formatCurrency(cheque30) : '—'} /{' '}
                            {cheque60 > 0 ? formatCurrency(cheque60) : '—'}
                          </div>
                        </div>
                        <div className="bg-white p-2 border border-amber-200 rounded-lg">
                          <div className="text-[11px] font-sans font-bold text-amber-800">
                            Cheques 90 / 120
                          </div>
                          <div className="font-bold text-amber-900 tabular-nums">
                            {cheque90 > 0 ? formatCurrency(cheque90) : '—'} /{' '}
                            {cheque120 > 0 ? formatCurrency(cheque120) : '—'}
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        ) : stockViewMode === 'total' ? (
          /* Vista enfocada en Stock Total editable + resumen compacto de sucursales */
          <div
            className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 space-y-2"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0 flex-1">
                <span className="text-xs font-bold text-slate-900 block leading-tight truncate">
                  Stock Total
                </span>
                <span className="text-[11px] text-slate-500 block truncate">
                  Tocar el número para editar
                </span>
              </div>
              <div className="w-32 sm:w-40 shrink-0">
                {renderInlineStockCounter('total', totalStock)}
              </div>
            </div>

            <div className="text-xs font-mono text-slate-600 tabular-nums border-t border-slate-200 pt-1.5">
              Local {stockLoc} · S. Rosa {stockSR} · América {stockAm}
            </div>
          </div>
        ) : focusedBranch ? (
          /* Vista enfocada en una sola sucursal */
          <div
            className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 space-y-2"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0 flex-1">
                <span className="text-xs font-bold text-slate-900 block leading-tight truncate">
                  {focusedBranch.label}
                </span>
                <span className="text-[11px] text-slate-500 block truncate">
                  Tocar el número para editar
                </span>
              </div>
              <div className="w-32 sm:w-40 shrink-0">
                {renderInlineStockCounter(focusedBranch.key, focusedBranch.value)}
              </div>
            </div>

            <div className="text-xs font-mono text-slate-600 tabular-nums border-t border-slate-200 pt-1.5">
              Total {totalStock}
              {focusedBranch.key !== 'local' && ` · Local ${stockLoc}`}
              {focusedBranch.key !== 'santaRosa' && ` · S. Rosa ${stockSR}`}
              {focusedBranch.key !== 'america' && ` · América ${stockAm}`}
            </div>
          </div>
        ) : (
          /* 4 columnas alineadas a la misma altura: Local | S. Rosa | América | Total */
          <div className="grid grid-cols-4 gap-1.5 font-mono" onClick={(e) => e.stopPropagation()}>
            {(
              [
                {
                  key: 'local' as const,
                  label: 'Local',
                  value: stockLoc,
                  bgClass: 'bg-emerald-50 border-emerald-200 text-emerald-800',
                  lblClass: 'text-emerald-700',
                },
                {
                  key: 'santaRosa' as const,
                  label: 'S. Rosa',
                  value: stockSR,
                  bgClass: 'bg-sky-50 border-sky-200 text-sky-800',
                  lblClass: 'text-sky-700',
                },
                {
                  key: 'america' as const,
                  label: 'América',
                  value: stockAm,
                  bgClass: 'bg-amber-50 border-amber-200 text-amber-800',
                  lblClass: 'text-amber-700',
                },
                {
                  key: 'total' as const,
                  label: 'Total',
                  value: totalStock,
                  bgClass:
                    totalStock > 0
                      ? 'bg-slate-900 border-slate-900 text-emerald-300'
                      : 'bg-rose-50 border-rose-200 text-rose-700',
                  lblClass: totalStock > 0 ? 'text-slate-300' : 'text-rose-600',
                },
              ] as const
            ).map((b) => {
              const isEditingThis = editingBranch?.branch === b.key;
              return (
                <div
                  key={b.key}
                  className={`${b.bgClass} border px-1.5 py-2 flex flex-col items-center justify-center rounded-xl min-h-[58px]`}
                >
                  <span
                    className={`text-[11px] font-sans font-bold leading-none mb-1 whitespace-nowrap ${b.lblClass}`}
                  >
                    {b.label}
                  </span>
                  {isEditingThis && editingBranch ? (
                    <input
                      type="number"
                      inputMode="numeric"
                      min="0"
                      autoFocus
                      aria-label={`Editar stock ${b.label}`}
                      value={editingBranch.value}
                      onChange={(e) => onChangeEditBranchValue(e.target.value)}
                      onBlur={onCommitEditBranch}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') onCommitEditBranch();
                        if (e.key === 'Escape') onCancelEditBranch();
                      }}
                      className="w-12 h-7 text-center text-sm font-mono font-black border-2 border-sky-500 rounded-lg bg-white text-slate-900 focus:outline-none"
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        if (canEditStock) {
                          onStartEditBranch(tire.id, b.key, b.value);
                        }
                      }}
                      className="w-full h-7 flex items-center justify-center font-black font-mono text-base tabular-nums cursor-pointer"
                      title={`Tocar para editar ${b.label}`}
                    >
                      {b.value}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Acciones cómodas y amplias sin quitar ancho al nombre del neumático */}
        {(onOpenFullQuote || onEditTire) && (
          <div className="flex items-center gap-2 pt-0.5" onClick={(e) => e.stopPropagation()}>
            {onOpenFullQuote && (
              <button
                type="button"
                onClick={() => onOpenFullQuote(tire)}
                className="flex-1 min-h-[38px] px-3 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                title="Ver todos los planes y cuotas"
                aria-label={`Ver planes ${tire.marca} ${tire.modelo}`}
              >
                <Banknote className="w-3.5 h-3.5 shrink-0" />
                <span>Planes y cuotas</span>
              </button>
            )}

            {onEditTire && (
              <button
                type="button"
                onClick={() => onEditTire(tire)}
                className="flex-1 min-h-[38px] px-3 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                title="Editar neumático"
                aria-label={`Editar ${tire.marca} ${tire.modelo}`}
              >
                <Edit3 className="w-3.5 h-3.5 shrink-0" />
                <span>Editar</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
});

MobileTireCard.displayName = 'MobileTireCard';

export const MobileTireList: React.FC<MobileTireListProps> = ({
  tires,
  selectedTireIds,
  onToggleSelectTire,
  onSelectAllVisible,
  onDeselectAll,
  onAddTire,
  onEditTire,
  onUpdateBranchStock: _onUpdateBranchStock,
  onSetDirectBranchStock,
  onOpenFilterModal,
  activeFiltersCount = 0,
  activeBranchFilter = 'all',
  onFilterBranch,
  stockStatusFilter = 'all',
  onCycleStockStatus: _onCycleStockStatus,
  sortState,
  onApplySort,
  onClearSort,
  hasActiveFilters = false,
  onClearAllFilters,
  isPaymentViewMode = false,
  onTogglePaymentViewMode,
  showMayoristaPrices = false,
  onToggleMayoristaPrices,
  resetPageKey = '',
  onOpenFullQuote,
}) => {
  const listScrollRef = useRef<HTMLDivElement | null>(null);
  const [expandedPaymentIds, setExpandedPaymentIds] = useState<Record<string, boolean>>({});
  const [stockViewMode, setStockViewMode] = useState<MobileStockViewMode>(
    activeBranchFilter !== 'all' ? activeBranchFilter : 'all'
  );
  const [paymentPlanMode, setPaymentPlanMode] = useState<MobilePaymentPlanMode>('pampa');
  const [editingBranchCell, setEditingBranchCell] = useState<EditingBranchCell | null>(null);

  const bnaRates = useMemo(() => getCommercialConfig().rates.bnaRates, []);
  const selectedIdSet = useMemo(() => new Set(selectedTireIds), [selectedTireIds]);

  const allVisibleSelected = useMemo(
    () => tires.length > 0 && tires.every((t) => selectedIdSet.has(t.id)),
    [tires, selectedIdSet]
  );

  useEffect(() => {
    if (listScrollRef.current) {
      listScrollRef.current.scrollTop = 0;
    }
  }, [resetPageKey]);

  // Sincronizar enfoque de sucursal si el usuario eligió una desde el modal de filtros
  useEffect(() => {
    if (activeBranchFilter !== 'all') {
      setStockViewMode(activeBranchFilter);
    }
  }, [activeBranchFilter]);

  const editingBranchCellRef = useRef<EditingBranchCell | null>(null);
  editingBranchCellRef.current = editingBranchCell;

  const commitDirectBranchStock = useCallback(() => {
    const current = editingBranchCellRef.current;
    if (!current || !onSetDirectBranchStock) {
      setEditingBranchCell(null);
      return;
    }
    const parsed = Math.max(0, parseInt(current.value, 10) || 0);
    onSetDirectBranchStock(current.id, current.branch, parsed);
    setEditingBranchCell(null);
  }, [onSetDirectBranchStock]);

  const handleStartEditBranch = useCallback((id: string, branch: BranchKey, value: number) => {
    setEditingBranchCell({ id, branch, value: String(value) });
  }, []);

  const handleChangeEditBranchValue = useCallback((value: string) => {
    setEditingBranchCell((prev) => (prev ? { ...prev, value } : null));
  }, []);

  const handleCancelEditBranch = useCallback(() => {
    setEditingBranchCell(null);
  }, []);

  const handleToggleExpandPayment = useCallback((id: string) => {
    setExpandedPaymentIds((prev) => ({ ...prev, [id]: !prev[id] }));
  }, []);

  const handleSelectStockViewMode = (mode: MobileStockViewMode) => {
    setStockViewMode(mode);
    // Si había un filtro estricto por otra sucursal, al volver a Todas/Total limpiamos el filtro de sucursal
    if ((mode === 'all' || mode === 'total') && activeBranchFilter !== 'all' && onFilterBranch) {
      onFilterBranch('all');
    } else if (
      (mode === 'local' || mode === 'santaRosa' || mode === 'america') &&
      activeBranchFilter !== 'all' &&
      activeBranchFilter !== mode &&
      onFilterBranch
    ) {
      onFilterBranch(mode);
    }
  };

  const isSingleBranchView =
    stockViewMode === 'local' || stockViewMode === 'santaRosa' || stockViewMode === 'america';

  const isFilteredToSingleBranch = isSingleBranchView && activeBranchFilter === stockViewMode;

  const paymentHeaderLabel =
    paymentPlanMode === 'bna'
      ? 'Banco Nación (BNA)'
      : paymentPlanMode === 'cheques'
      ? 'Cheques y Menonita'
      : paymentPlanMode === 'all'
      ? 'Todos los Medios de Pago'
      : 'Banco Pampa y Contado';

  const rowVirtualizer = useVirtualizer({
    count: tires.length,
    getScrollElement: () => listScrollRef.current,
    estimateSize: () =>
      isPaymentViewMode
        ? paymentPlanMode === 'all'
          ? 380
          : paymentPlanMode === 'bna'
          ? 300
          : 260
        : 205,
    overscan: 6,
    getItemKey: (index) => tires[index]?.id ?? index,
  });

  const canEditStock = Boolean(onSetDirectBranchStock);

  return (
    <div className="flex flex-col h-full min-h-0">
      {/* Cabecera fija con controles */}
      <div className="shrink-0 space-y-1.5 pb-1.5">
        {/* Switch claro: Stock <-> Precios y Cuotas */}
        {onTogglePaymentViewMode && (
          <div
            className="grid grid-cols-2 gap-1 bg-white p-1 rounded-xl border border-slate-200 shadow-2xs"
            role="tablist"
            aria-label="Modo de visualización"
          >
            <button
              type="button"
              role="tab"
              aria-selected={!isPaymentViewMode}
              onClick={() => {
                if (isPaymentViewMode) onTogglePaymentViewMode();
              }}
              className={`min-h-[42px] min-w-0 px-3 flex items-center justify-center gap-1.5 text-xs font-bold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                !isPaymentViewMode
                  ? 'bg-sky-600 text-white shadow-xs'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Layers className="w-4 h-4 shrink-0" />
              <span className="truncate">Ver Stock</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={isPaymentViewMode}
              onClick={() => {
                if (!isPaymentViewMode) onTogglePaymentViewMode();
              }}
              className={`min-h-[42px] min-w-0 px-3 flex items-center justify-center gap-1.5 text-xs font-bold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                isPaymentViewMode
                  ? 'bg-amber-600 text-white shadow-xs'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Banknote className="w-4 h-4 shrink-0" />
              <span className="truncate">Ver Cuotas</span>
            </button>
          </div>
        )}

        {/* Barra compacta: Selector de vista/plan + [Mayorista en Cuotas] + Ordenar + Filtros + Nuevo */}
        <div
          className={
            isPaymentViewMode
              ? 'flex flex-wrap items-center gap-1.5'
              : 'grid grid-cols-[1fr_auto_auto_auto] gap-1.5 items-center'
          }
        >
          {!isPaymentViewMode ? (
            <select
              aria-label="Seleccionar vista de stock"
              value={stockViewMode}
              onChange={(e) => handleSelectStockViewMode(e.target.value as MobileStockViewMode)}
              className="min-w-0 min-h-[44px] px-2.5 bg-white border border-slate-300 rounded-xl text-xs font-semibold text-slate-900 cursor-pointer focus:outline-none focus:border-sky-500 truncate"
            >
              {STOCK_VIEW_OPTIONS.map((opt) => (
                <option key={opt.key} value={opt.key}>
                  {opt.key === 'all'
                    ? '3 Depósitos'
                    : opt.key === 'total'
                    ? 'Stock Total'
                    : opt.label}
                </option>
              ))}
            </select>
          ) : (
            <>
              <select
                aria-label="Seleccionar plan de pago"
                value={paymentPlanMode}
                onChange={(e) => setPaymentPlanMode(e.target.value as MobilePaymentPlanMode)}
                className="flex-1 min-w-[125px] min-h-[44px] px-2.5 bg-white border border-slate-300 rounded-xl text-xs font-semibold text-slate-900 cursor-pointer focus:outline-none focus:border-sky-500 truncate"
              >
                {PAYMENT_PLAN_OPTIONS.map((opt) => (
                  <option key={opt.key} value={opt.key}>
                    {opt.key === 'all' ? 'Todos los planes' : opt.label}
                  </option>
                ))}
              </select>

              {onToggleMayoristaPrices && (
                <button
                  type="button"
                  onClick={onToggleMayoristaPrices}
                  aria-pressed={showMayoristaPrices}
                  className={`min-h-[44px] px-2.5 shrink-0 flex items-center justify-center text-xs font-bold border rounded-xl whitespace-nowrap cursor-pointer transition-colors ${
                    showMayoristaPrices
                      ? 'bg-amber-600 text-white border-amber-600 shadow-xs'
                      : 'bg-white text-amber-800 border-amber-300 hover:bg-amber-50'
                  }`}
                >
                  Mayorista
                </button>
              )}
            </>
          )}

          {onApplySort && (
            <select
              aria-label="Ordenar catálogo"
              value={sortState?.key && sortState?.direction ? `${sortState.key}:${sortState.direction}` : ''}
              onChange={(e) => {
                const val = e.target.value;
                if (!val) {
                  onClearSort?.();
                  return;
                }
                const [key, dir] = val.split(':') as [ColumnKey, 'asc' | 'desc'];
                onApplySort(key, dir);
              }}
              className={`min-h-[44px] px-2 bg-white border border-slate-300 rounded-xl text-xs font-semibold text-slate-900 cursor-pointer focus:outline-none focus:border-sky-500 truncate ${
                isPaymentViewMode ? 'max-w-[106px] shrink-0' : 'max-w-[100px]'
              }`}
            >
              <option value="">Ordenar</option>
              <option value="stock:desc">Más stock</option>
              <option value="precioContado:asc">Más barato</option>
              <option value="precioContado:desc">Más caro</option>
              <option value="marca:asc">Marca A-Z</option>
              <option value="dimensiones:asc">Medida A-Z</option>
            </select>
          )}

          {onOpenFilterModal && (
            <button
              type="button"
              onClick={onOpenFilterModal}
              aria-label="Abrir filtros"
              className={`min-h-[44px] px-2.5 shrink-0 flex items-center justify-center gap-1.5 text-xs font-bold border rounded-xl whitespace-nowrap cursor-pointer transition-colors ${
                activeFiltersCount > 0 || stockStatusFilter !== 'all' || activeBranchFilter !== 'all'
                  ? 'bg-sky-600 text-white border-sky-600'
                  : 'bg-white text-slate-800 border-slate-300'
              }`}
            >
              <SlidersHorizontal className="w-4 h-4 shrink-0" />
              <span>Filtros</span>
              {activeFiltersCount > 0 && (
                <span className="bg-white/25 text-white px-1.5 py-0.5 text-[10px] font-bold leading-none tabular-nums rounded-md">
                  {activeFiltersCount}
                </span>
              )}
            </button>
          )}

          {onAddTire && (
            <button
              type="button"
              onClick={onAddTire}
              aria-label="Nuevo neumático"
              className="min-h-[44px] px-3 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center gap-1 rounded-xl shrink-0 whitespace-nowrap cursor-pointer shadow-xs"
            >
              <Plus className="w-4 h-4 stroke-[2.5]" />
              <span>Nuevo</span>
            </button>
          )}
        </div>

        {/* Línea utilitaria ligera (sin caja pesada) para selección masiva y conteo */}
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 px-1 text-xs text-slate-600">
          <button
            type="button"
            onClick={() => {
              if (allVisibleSelected) {
                onDeselectAll();
              } else {
                onSelectAllVisible(tires.map((t) => t.id));
              }
            }}
            className="min-h-[36px] px-1 flex items-center gap-1.5 font-semibold text-slate-800 cursor-pointer whitespace-nowrap"
          >
            {allVisibleSelected ? (
              <CheckSquare className="w-4 h-4 text-emerald-600" />
            ) : (
              <Square className="w-4 h-4 text-slate-400" />
            )}
            <span>{allVisibleSelected ? 'Deseleccionar' : `Sel. (${tires.length})`}</span>
          </button>

          <div className="flex items-center gap-2 flex-wrap justify-end">
            {!isPaymentViewMode && isSingleBranchView && onFilterBranch && (
              <button
                type="button"
                onClick={() => onFilterBranch(isFilteredToSingleBranch ? 'all' : stockViewMode)}
                className={`min-h-[32px] px-2.5 rounded-lg border text-xs font-bold cursor-pointer whitespace-nowrap transition-colors ${
                  isFilteredToSingleBranch
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-white text-slate-700 border-slate-300'
                }`}
              >
                {isFilteredToSingleBranch ? 'Solo con stock' : 'Filtrar con stock'}
              </button>
            )}

            {selectedTireIds.length > 0 && (
              <button
                type="button"
                onClick={onDeselectAll}
                className="min-h-[32px] px-2.5 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 font-bold text-xs flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <X className="w-3.5 h-3.5 text-rose-600" />
                <span>Limpiar ({selectedTireIds.length})</span>
              </button>
            )}

            {hasActiveFilters && onClearAllFilters && (
              <button
                type="button"
                onClick={onClearAllFilters}
                className="min-h-[32px] px-2.5 rounded-lg bg-white text-rose-700 border border-rose-200 font-bold text-xs flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Quitar filtros</span>
              </button>
            )}

            <span className="font-mono text-xs text-slate-600 font-semibold tabular-nums whitespace-nowrap">
              {tires.length} {tires.length === 1 ? 'resultado' : 'resultados'}
            </span>
          </div>
        </div>
      </div>

      {/* Lista Virtualizada de Neumáticos */}
      {tires.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-3 shadow-2xs">
          <Disc className="w-10 h-10 text-slate-300 mx-auto" />
          <div className="font-bold text-base text-slate-800">No encontramos neumáticos</div>
          <div className="text-xs text-slate-500">
            Probá buscando otra medida, limpiando los filtros o agregando uno nuevo.
          </div>
          <div className="flex items-center justify-center gap-2 flex-wrap pt-1">
            {hasActiveFilters && onClearAllFilters && (
              <button
                type="button"
                onClick={onClearAllFilters}
                className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs rounded-xl cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Limpiar filtros</span>
              </button>
            )}
            {onAddTire && (
              <button
                type="button"
                onClick={onAddTire}
                className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl shadow-xs cursor-pointer transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>Agregar neumático</span>
              </button>
            )}
          </div>
        </div>
      ) : (
        <div ref={listScrollRef} className="flex-1 min-h-0 overflow-y-auto pb-4">
          <div
            className="relative w-full"
            style={{ height: `${rowVirtualizer.getTotalSize()}px` }}
          >
            {rowVirtualizer.getVirtualItems().map((virtualRow) => {
              const tire = tires[virtualRow.index];
              if (!tire) return null;
              return (
                <div
                  key={tire.id}
                  data-index={virtualRow.index}
                  ref={rowVirtualizer.measureElement}
                  className="absolute left-0 top-0 w-full pb-2"
                  style={{ transform: `translateY(${virtualRow.start}px)` }}
                >
                  <MobileTireCard
                    tire={tire}
                    isSelected={selectedIdSet.has(tire.id)}
                    isPaymentViewMode={isPaymentViewMode}
                    stockViewMode={stockViewMode}
                    paymentPlanMode={paymentPlanMode}
                    paymentHeaderLabel={paymentHeaderLabel}
                    showMayoristaPrices={showMayoristaPrices}
                    isPaymentExpanded={Boolean(expandedPaymentIds[tire.id])}
                    editingBranch={editingBranchCell?.id === tire.id ? editingBranchCell : null}
                    bnaRates={bnaRates}
                    canEditStock={canEditStock}
                    onToggleSelectTire={onToggleSelectTire}
                    onToggleExpandPayment={handleToggleExpandPayment}
                    onStartEditBranch={handleStartEditBranch}
                    onChangeEditBranchValue={handleChangeEditBranchValue}
                    onCommitEditBranch={commitDirectBranchStock}
                    onCancelEditBranch={handleCancelEditBranch}
                    onOpenFullQuote={onOpenFullQuote}
                    onEditTire={onEditTire}
                  />
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
