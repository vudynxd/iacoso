import React, { useState, useMemo, useRef, useCallback, useEffect, useDeferredValue, memo } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  ArrowLeft,
  X,
  Download,
  CheckSquare,
  Square,
  ArrowUp,
  ArrowDown,
  FileText,
  Share2,
  ShoppingBag,
  Layers,
  Tag,
  SlidersHorizontal,
} from 'lucide-react';
import { Tire, TireSegment, ColumnFilterState } from '../types';
import { formatCurrency, getBrandBadgeClass } from '../utils/formatters';
import { contextualTireMatch } from '../utils/searchUtils';
import { canonicalizeDimensionString } from '../utils/dimensionUtils';
import { parseSearchQueryToFilters, extractActiveFilterItems } from '../utils/filterSyncUtils';
import { exportCatalogToXlsx } from '../utils/excelParser';
import { inferTireSegment } from '../utils/tireSegment';
import { resolveTirePricing, getColumnRawValue, BNA_TERMS } from '../utils/tirePricing';
import { SmartSearchBar } from './SmartSearchBar';
import { ExcelColumnFilter } from './ExcelColumnFilter';

interface PaymentMethodsModuleProps {
  tires: Tire[];
  onBackToProducts: () => void;
  onOpenExcelManager?: () => void;
  onOpenPresupuestoModal?: (selectedIds?: string[]) => void;
  onOpenFlyerModal?: (selectedIds?: string[]) => void;
  onOpenVentaModal?: () => void;
  activeSegment?: TireSegment;
  onSegmentChange?: (segment: TireSegment) => void;
  segmentCounts?: { calle: number; camion: number };
  onOpenFullQuote?: (tire: Tire) => void;
}

type SortKey =
  | 'marca'
  | 'modelo'
  | 'dimensiones'
  | 'stock'
  | 'precioContado'
  | 'precioCuota4'
  | 'precioCuota20'
  | 'precioCuotaBNA3'
  | 'precioCuotaBNA6'
  | 'precioCuotaBNA12'
  | 'precioCheque30'
  | 'precioCheque60'
  | 'precioCheque90'
  | 'precioCheque120'
  | 'precioMayorista'
  | 'precioMenonita';

const DEFAULT_COL_VISIBILITY: Record<string, boolean> = {
  marca: true,
  modelo: true,
  dimensiones: true,
  stock: true,
  precioContado: true,
  precioCuota4: true,
  precioCuota20: true,
  precioCuotaBNA3: false, // Oculto por defecto (no establecidas)
  precioCuotaBNA6: false, // Oculto por defecto (no establecidas)
  precioCuotaBNA12: false, // Oculto por defecto (no establecidas)
  precioCheque30: true,
  precioCheque60: true,
  precioCheque90: true,
  precioCheque120: true,
  precioMayorista: false,
  precioMenonita: false,
};

interface PaymentTableRowProps {
  tire: Tire;
  isSelected: boolean;
  index: number;
  measureElement: (node: Element | null) => void;
  planMode: 'pampa' | 'bna' | 'cheques' | 'reventa';
  visMarca: boolean;
  visModelo: boolean;
  visDimensiones: boolean;
  visStock: boolean;
  visPrecioContado: boolean;
  visPrecioCuota4: boolean;
  visPrecioCuota20: boolean;
  visPrecioMayorista: boolean;
  visPrecioMenonita: boolean;
  onToggleSelect: (id: string) => void;
  onOpenFullQuote?: (tire: Tire) => void;
}

const PaymentTableRow = memo<PaymentTableRowProps>(
  ({
    tire,
    isSelected,
    index,
    measureElement,
    planMode,
    visMarca,
    visModelo,
    visDimensiones,
    visStock,
    visPrecioContado,
    visPrecioCuota4,
    visPrecioCuota20,
    visPrecioMayorista,
    visPrecioMenonita,
    onToggleSelect,
    onOpenFullQuote,
  }) => {
    const totalStock =
      tire.stock !== undefined
        ? tire.stock
        : (tire.stockLocal || 0) + (tire.stockSantaRosa || 0) + (tire.stockAmerica || 0);

    const pricing = resolveTirePricing(tire);
    const cuota4 = pricing.pampa4?.cuota || 0;
    const cuota20 = pricing.pampa20?.cuota || 0;
    const precioMayorista = pricing.mayorista?.total || 0;
    const precioMenonita = pricing.menonita1?.total || 0;
    const precioMenonita2 = pricing.menonita2?.total || 0;

    return (
      <tr
        ref={measureElement}
        data-index={index}
        onClick={() => onToggleSelect(tire.id)}
        className={`cursor-pointer transition-colors ${
          isSelected
            ? 'bg-[#dcfce7] font-medium'
            : 'bg-white hover:bg-slate-50'
        }`}
      >
        <td className="p-2 text-center border-r border-slate-200" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            onClick={() => onToggleSelect(tire.id)}
            className="cursor-pointer"
          >
            {isSelected ? (
              <CheckSquare className="w-4 h-4 text-emerald-700" />
            ) : (
              <Square className="w-4 h-4 text-gray-300 hover:text-gray-500" />
            )}
          </button>
        </td>

        {visMarca && (
          <td className="p-2 border-r border-slate-200">
            <span className={`px-2 py-0.5 font-bold text-[10px] uppercase tracking-wider rounded-md border shadow-2xs inline-block ${getBrandBadgeClass(tire.marca)}`}>
              {tire.marca}
            </span>
          </td>
        )}

        {visModelo && (
          <td className="p-2 border-r border-slate-200 font-bold text-[#111111] uppercase truncate max-w-[170px]" title={tire.modelo}>
            {tire.modelo}
          </td>
        )}

        {visDimensiones && (
          <td className="p-2 border-r border-slate-200">
            <div className="flex items-baseline gap-1.5 font-mono flex-wrap">
              <span className="font-black text-sm text-[#111111]">{tire.dimensiones}</span>
              {tire.indice && <span className="text-[10px] text-gray-500">{tire.indice}</span>}
              {(tire.extendedPrices?.traccion || tire.extendedPrices?.tecno) && (
                <span className="text-[10px] font-sans font-bold uppercase text-slate-900 bg-slate-100 border border-slate-200 px-1 py-0">
                  {[tire.extendedPrices?.traccion, tire.extendedPrices?.tecno]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              )}
            </div>
          </td>
        )}

        {visStock && (
          <td className="p-2 text-center border-r border-slate-200 bg-slate-50/70">
            <span
              className={`font-mono font-black text-xs px-2 py-0.5 inline-block rounded-lg ${
                totalStock > 0
                  ? 'bg-emerald-600 text-white'
                  : 'bg-[#fee2e2] text-[#991b1b]'
              }`}
            >
              {totalStock} un.
            </span>
          </td>
        )}

        {visPrecioContado && (
          <td className="p-2 text-right border-r border-slate-200 bg-[#f8fafc]">
            <span className="font-mono font-black text-sm text-[#111111]">
              {formatCurrency(tire.precioContado)}
            </span>
          </td>
        )}

        {planMode === 'pampa' && (
          <>
            {visPrecioCuota4 && (
              <td className="p-2 text-right border-r border-slate-200 bg-emerald-50 tabular-nums">
                {cuota4 > 0 ? (
                  <div className="font-mono">
                    <div className="font-black text-xs text-emerald-700">
                      4x {formatCurrency(cuota4)}
                    </div>
                    <div className="text-[9px] text-emerald-800/80">
                      Tot: {formatCurrency(pricing.pampa4?.total || cuota4 * 4)}
                    </div>
                  </div>
                ) : (
                  <span className="font-mono text-gray-400 text-[11px]">—</span>
                )}
              </td>
            )}

            {visPrecioCuota20 && (
              <td className="p-2 text-right border-r border-slate-200 bg-emerald-50 tabular-nums">
                {cuota20 > 0 ? (
                  <div className="font-mono">
                    <div className="font-black text-xs text-emerald-700">
                      20x {formatCurrency(cuota20)}
                    </div>
                    <div className="text-[9px] text-emerald-800/80">
                      Tot: {formatCurrency(pricing.pampa20?.total || cuota20 * 20)}
                    </div>
                  </div>
                ) : (
                  <span className="font-mono text-gray-400 text-[11px]">—</span>
                )}
              </td>
            )}
          </>
        )}

        {planMode === 'bna' && (
          <>
            {BNA_TERMS.map((term) => {
              const bnaPlan = pricing.bna[term];
              return (
                <td key={term} className="p-2 text-right border-r border-slate-200 bg-[#f0f9ff] tabular-nums">
                  {bnaPlan ? (
                    <div className="font-mono">
                      <div className="font-black text-xs text-[#0284c7]">
                        {term}x {formatCurrency(bnaPlan.cuota)}
                      </div>
                      <div className="text-[9px] text-[#0369a1]/80">
                        Tot: {formatCurrency(bnaPlan.total)}
                      </div>
                    </div>
                  ) : (
                    <span className="font-mono text-gray-400 text-[11px]">—</span>
                  )}
                </td>
              );
            })}
          </>
        )}

        {planMode === 'cheques' && (
          <>
            {(['15/30', '0/60', '0/90', '0/120', '0/180', '0/300'] as const).map((term) => {
              const val =
                term === '15/30'
                  ? pricing.chequeByKey['15/30']?.amount || pricing.chequeByKey['0/30']?.amount || 0
                  : pricing.chequeByKey[term]?.amount || 0;
              return (
                <td key={term} className="p-2 text-right border-r border-slate-200 bg-[#faf5ff] font-mono tabular-nums">
                  {val > 0 ? (
                    <span className="font-black text-xs text-[#6d28d9]">
                      {formatCurrency(val)}
                    </span>
                  ) : (
                    <span className="text-gray-400 text-[11px]">—</span>
                  )}
                </td>
              );
            })}

            <td className="p-2 text-right border-r border-slate-200 bg-[#f5f3ff] font-mono tabular-nums">
              {pricing.cheque10 ? (
                <div>
                  <div className="font-black text-xs text-[#4c1d95]">
                    {formatCurrency(pricing.cheque10.total)}
                  </div>
                  <div className="text-[9px] text-[#6d28d9]">
                    10x {formatCurrency(pricing.cheque10.cuota)}
                  </div>
                </div>
              ) : (
                <span className="text-gray-400 text-[11px]">—</span>
              )}
            </td>

            <td className="p-2 text-right border-r border-slate-200 bg-[#f5f3ff] font-mono tabular-nums">
              {pricing.cheque12 ? (
                <div>
                  <div className="font-black text-xs text-[#4c1d95]">
                    12x {formatCurrency(pricing.cheque12.cuota)}
                  </div>
                  <div className="text-[9px] text-[#6d28d9]">
                    Tot: {formatCurrency(pricing.cheque12.total)}
                  </div>
                </div>
              ) : (
                <span className="text-gray-400 text-[11px]">—</span>
              )}
            </td>
          </>
        )}

        {planMode === 'reventa' && (
          <>
            <td className="p-2 text-right border-r border-slate-200 bg-[#fefce8] font-mono font-black text-xs text-[#854d0e] tabular-nums">
              {precioMayorista > 0 ? formatCurrency(precioMayorista) : <span className="text-gray-400 font-normal">—</span>}
            </td>
            <td className="p-2 text-right border-r border-slate-200 bg-[#f8fafc] font-mono font-bold text-xs text-[#333333] tabular-nums">
              {pricing.referenciaIva > 0 ? formatCurrency(pricing.referenciaIva) : <span className="text-gray-400 font-normal">—</span>}
            </td>
            <td className="p-2 text-right border-r border-slate-200 bg-[#fff7ed] font-mono font-black text-xs text-[#9a3412] tabular-nums">
              {precioMenonita > 0 ? formatCurrency(precioMenonita) : <span className="text-gray-400 font-normal">—</span>}
            </td>
            <td className="p-2 text-right border-r border-slate-200 bg-[#fff7ed] font-mono font-black text-xs text-[#9a3412] tabular-nums">
              {precioMenonita2 > 0 ? formatCurrency(precioMenonita2) : <span className="text-gray-400 font-normal">—</span>}
            </td>
          </>
        )}

        {planMode !== 'reventa' && visPrecioMayorista && (
          <td className="p-2 text-right border-r border-slate-200 bg-[#fefce8] font-mono font-black text-xs text-[#854d0e] tabular-nums">
            {precioMayorista > 0 ? formatCurrency(precioMayorista) : <span className="text-gray-400 font-normal">—</span>}
          </td>
        )}

        {planMode !== 'reventa' && visPrecioMenonita && (
          <td className="p-2 text-right border-r border-slate-200 bg-[#fff7ed] font-mono font-black text-xs text-[#9a3412] tabular-nums">
            {precioMenonita > 0 ? formatCurrency(precioMenonita) : <span className="text-gray-400 font-normal">—</span>}
          </td>
        )}

        {onOpenFullQuote && (
          <td className="p-1.5 text-center border-r border-slate-200" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => onOpenFullQuote(tire)}
              className="px-2 py-1 bg-emerald-50 hover:bg-[#dcfce7] text-emerald-700 border border-emerald-300 text-[10px] font-black uppercase tracking-wider cursor-pointer whitespace-nowrap"
            >
              Ver planes
            </button>
          </td>
        )}
      </tr>
    );
  }
);

PaymentTableRow.displayName = 'PaymentTableRow';

interface PaymentMobileCardProps {
  tire: Tire;
  isSelected: boolean;
  planMode: 'pampa' | 'bna' | 'cheques' | 'reventa';
  showReventa: boolean;
  onToggleSelect: (id: string) => void;
  onOpenFullQuote?: (tire: Tire) => void;
}

const PaymentMobileCard = memo<PaymentMobileCardProps>(
  ({ tire, isSelected, planMode, showReventa, onToggleSelect, onOpenFullQuote }) => {
    const totalStock =
      tire.stock !== undefined
        ? tire.stock
        : (tire.stockLocal || 0) + (tire.stockSantaRosa || 0) + (tire.stockAmerica || 0);

    const pricing = resolveTirePricing(tire);
    const cuota4 = pricing.pampa4?.cuota || 0;
    const cuota20 = pricing.pampa20?.cuota || 0;
    const bnaTermsLoaded = BNA_TERMS.filter((term) => Boolean(pricing.bna[term]));
    const precioMayorista = pricing.mayorista?.total || 0;
    const precioMenonita = pricing.menonita1?.total || 0;
    const precioMenonita2 = pricing.menonita2?.total || 0;

    return (
      <div
        onClick={() => onToggleSelect(tire.id)}
        className={`p-3.5 space-y-2.5 rounded-2xl border transition-colors cursor-pointer select-none shadow-2xs ${
          isSelected
            ? 'bg-emerald-50/70 border-emerald-400 ring-1 ring-emerald-200'
            : 'bg-white border-slate-200'
        }`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0 flex-1">
            <div className="pt-0.5 shrink-0">
              {isSelected ? (
                <CheckSquare className="w-5 h-5 text-emerald-600" />
              ) : (
                <Square className="w-5 h-5 text-slate-300" />
              )}
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex items-baseline gap-2 flex-wrap font-mono">
                <span className="text-lg font-black text-slate-900 tracking-tight tabular-nums leading-tight">
                  {tire.dimensiones}
                </span>
                {(tire.extendedPrices?.traccion || tire.extendedPrices?.tecno) && (
                  <span className="font-sans text-xs font-medium text-slate-500">
                    · {[tire.extendedPrices?.traccion, tire.extendedPrices?.tecno]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <span className={`px-2 py-0.5 text-[11px] font-bold uppercase rounded-lg border ${getBrandBadgeClass(tire.marca)}`}>
                  {tire.marca}
                </span>
                <span className="font-semibold text-sm text-slate-800 leading-snug break-words">
                  {tire.modelo}
                </span>
              </div>
            </div>
          </div>

          <div className="text-right shrink-0 space-y-1">
            <span
              className={`font-mono font-bold text-xs px-2 py-0.5 inline-block rounded-lg tabular-nums ${
                totalStock > 0 ? 'bg-slate-900 text-emerald-300' : 'bg-rose-50 text-rose-700 border border-rose-200'
              }`}
            >
              Stock: {totalStock}
            </span>
            <div className="font-mono font-black text-base text-emerald-700 tabular-nums leading-tight">
              {formatCurrency(tire.precioContado)}
            </div>
            <span className="text-[11px] text-slate-500 block font-medium leading-none">Contado</span>
          </div>
        </div>

        {planMode === 'pampa' && (
          <div className="grid grid-cols-2 gap-2 pt-1.5 border-t border-slate-100 text-xs font-mono">
            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-2.5">
              <div className="text-[11px] font-sans font-bold text-emerald-700">
                Pampa 4 cuotas
              </div>
              <div className="font-black text-sm text-emerald-800 mt-0.5 tabular-nums">
                {cuota4 > 0 ? `4x ${formatCurrency(cuota4)}` : '—'}
              </div>
            </div>
            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-2.5">
              <div className="text-[11px] font-sans font-bold text-emerald-700">
                Pampa 20 cuotas
              </div>
              <div className="font-black text-sm text-emerald-800 mt-0.5 tabular-nums">
                {cuota20 > 0 ? `20x ${formatCurrency(cuota20)}` : '—'}
              </div>
            </div>
          </div>
        )}

        {planMode === 'bna' && (
          bnaTermsLoaded.length > 0 ? (
            <div className="grid grid-cols-2 gap-1.5 pt-1.5 border-t border-slate-100 text-xs font-mono">
              {bnaTermsLoaded.map((term) => {
                const item = pricing.bna[term]!;
                return (
                  <div key={term} className="bg-sky-50 border border-sky-200 rounded-xl p-2.5">
                    <div className="text-[11px] font-sans font-bold text-sky-700">
                      BNA {term}c
                    </div>
                    <div className="font-black text-sky-900 tabular-nums mt-0.5">
                      {term}x {formatCurrency(item.cuota)}
                    </div>
                    <div className="text-[11px] font-sans text-slate-500 tabular-nums">
                      Total {formatCurrency(item.total)}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs text-slate-600">
              Sin cuotas Banco Nación cargadas. Tocá «Ver cotización completa» para estimar.
            </div>
          )
        )}

        {planMode === 'cheques' && (
          pricing.cheques.length > 0 || pricing.cheque10 || pricing.cheque12 ? (
            <div className="grid grid-cols-2 gap-1.5 pt-1.5 border-t border-slate-100 text-xs font-mono">
              {pricing.cheque10 && (
                <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-2.5">
                  <div className="text-[11px] font-sans font-bold text-indigo-700">10 Pagos (0/300)</div>
                  <div className="font-black text-indigo-900 tabular-nums mt-0.5">{formatCurrency(pricing.cheque10.total)}</div>
                </div>
              )}
              {pricing.cheque12 && (
                <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-2.5">
                  <div className="text-[11px] font-sans font-bold text-indigo-700">12 Valores</div>
                  <div className="font-black text-indigo-900 tabular-nums mt-0.5">12x {formatCurrency(pricing.cheque12.cuota)}</div>
                </div>
              )}
              {pricing.cheques.map((ch) => (
                <div key={ch.key} className="bg-indigo-50 border border-indigo-200 rounded-xl p-2.5">
                  <div className="text-[11px] font-sans font-bold text-indigo-700">Cheque {ch.shortLabel}</div>
                  <div className="font-black text-indigo-900 tabular-nums mt-0.5">{formatCurrency(ch.amount)}</div>
                </div>
              ))}
            </div>
          ) : (
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs text-slate-600">
              Sin cheques cargados en planilla. Tocá «Ver cotización completa» para estimar.
            </div>
          )
        )}

        {(planMode === 'reventa' || showReventa) && (
          <div className="grid grid-cols-2 gap-1.5 pt-1 font-mono text-xs">
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-2 flex justify-between items-center gap-1">
              <span className="text-[11px] font-sans font-bold text-amber-800">Mayorista</span>
              <strong className="text-amber-900 tabular-nums">{precioMayorista > 0 ? formatCurrency(precioMayorista) : '—'}</strong>
            </div>
            <div className="bg-violet-50 border border-violet-200 rounded-xl p-2 flex justify-between items-center gap-1">
              <span className="text-[11px] font-sans font-bold text-violet-800">Menonita 1</span>
              <strong className="text-violet-900 tabular-nums">{precioMenonita > 0 ? formatCurrency(precioMenonita) : '—'}</strong>
            </div>
            {planMode === 'reventa' && pricing.referenciaIva > 0 && (
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-2 flex justify-between items-center gap-1">
                <span className="text-[11px] font-sans font-bold text-slate-600">Ref. IVA</span>
                <strong className="text-slate-900 tabular-nums">{formatCurrency(pricing.referenciaIva)}</strong>
              </div>
            )}
            {planMode === 'reventa' && precioMenonita2 > 0 && (
              <div className="bg-violet-50 border border-violet-200 rounded-xl p-2 flex justify-between items-center gap-1">
                <span className="text-[11px] font-sans font-bold text-violet-800">Menonita 2</span>
                <strong className="text-violet-900 tabular-nums">{formatCurrency(precioMenonita2)}</strong>
              </div>
            )}
          </div>
        )}

        {onOpenFullQuote && (
          <div className="pt-0.5" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => onOpenFullQuote(tire)}
              className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs cursor-pointer transition-colors"
            >
              Ver cotización completa (BNA, cheques y plazos)
            </button>
          </div>
        )}
      </div>
    );
  }
);

PaymentMobileCard.displayName = 'PaymentMobileCard';

export const PaymentMethodsModule: React.FC<PaymentMethodsModuleProps> = ({
  tires,
  onBackToProducts,
  onOpenExcelManager,
  onOpenPresupuestoModal,
  onOpenFlyerModal,
  onOpenVentaModal,
  activeSegment,
  onSegmentChange,
  segmentCounts: externalSegmentCounts,
  onOpenFullQuote,
}) => {
  const segmentTires = tires;
  const desktopScrollRef = useRef<HTMLDivElement>(null);
  const mobileScrollRef = useRef<HTMLDivElement>(null);

  const [searchTerm, setSearchTerm] = useState('');
  const [forcedSearch, setForcedSearch] = useState<string | null>(null);
  const deferredSearchTerm = useDeferredValue(searchTerm);
  const activeSearchTerm = forcedSearch !== null ? forcedSearch : deferredSearchTerm;

  useEffect(() => {
    if (forcedSearch !== null && deferredSearchTerm === forcedSearch) {
      setForcedSearch(null);
    }
  }, [deferredSearchTerm, forcedSearch]);

  const [showReventa, setShowReventa] = useState(false);
  const [planMode, setPlanMode] = useState<'pampa' | 'bna' | 'cheques' | 'reventa'>('pampa');
  const [sortKey, setSortKey] = useState<SortKey | null>(null);
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [colFilters, setColFilters] = useState<Record<string, ColumnFilterState | undefined>>({});
  const [showColumnSettings, setShowColumnSettings] = useState(false);

  // O(1) selection lookup
  const selectedIdSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  // Parse search query into detected column filters
  const { detectedFilters: searchDerivedFilters } = useMemo(() => {
    return parseSearchQueryToFilters(activeSearchTerm, segmentTires);
  }, [activeSearchTerm, segmentTires]);

  // Merge search-derived filters with column filters
  const mergedColFilters = useMemo(() => {
    const merged: Record<string, ColumnFilterState | undefined> = { ...colFilters };
    Object.entries(searchDerivedFilters).forEach(([colKey, filterState]) => {
      if (!colFilters[colKey]) {
        merged[colKey] = filterState;
      }
    });
    return merged;
  }, [colFilters, searchDerivedFilters]);

  // Active filter items for SmartSearchBar reflection
  const activeTableFilterItems = useMemo(() => {
    return extractActiveFilterItems(mergedColFilters, segmentTires);
  }, [mergedColFilters, segmentTires]);

  const handleApplyFilter = (columnKey: any, filter: ColumnFilterState | undefined) => {
    setColFilters((prev) => ({
      ...prev,
      [columnKey]: filter,
    }));
    if (!filter || !filter.selectedValues || filter.selectedValues.length === 0) {
      if (searchDerivedFilters[columnKey]) {
        setSearchTerm('');
        setForcedSearch('');
      }
    }
  };

  const renderSortIndicator = (key: SortKey) => {
    if (sortKey !== key) return null;
    return sortDirection === 'asc' ? (
      <ArrowUp className="w-3.5 h-3.5 text-emerald-700 stroke-[2.5] inline-block shrink-0" />
    ) : (
      <ArrowDown className="w-3.5 h-3.5 text-emerald-700 stroke-[2.5] inline-block shrink-0" />
    );
  };

  // Column Visibility State (Ensuring BNA columns are hidden by default)
  const [colVisibility, setColVisibility] = useState<Record<string, boolean>>(() => {
    try {
      const saved = localStorage.getItem('cotta_precios_col_visibility_v3');
      if (saved) {
        return JSON.parse(saved);
      }
      return DEFAULT_COL_VISIBILITY;
    } catch {
      return DEFAULT_COL_VISIBILITY;
    }
  });

  const toggleColumnVisibility = (key: string) => {
    setColVisibility((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      try {
        localStorage.setItem('cotta_precios_col_visibility_v3', JSON.stringify(next));
      } catch (e) {
        console.error(e);
      }
      return next;
    });
  };

  const handleToggleReventa = () => {
    const nextState = !showReventa;
    setShowReventa(nextState);
    setColVisibility((prev) => ({
      ...prev,
      precioMayorista: nextState,
      precioMenonita: nextState,
    }));
  };

  // Filtered tires (resolución exacta sin inventar valores faltantes)
  const filteredTires = useMemo(() => {
    let result = segmentTires;

    Object.entries(mergedColFilters).forEach(([colKey, filter]) => {
      if (filter && filter.selectedValues && filter.selectedValues.length > 0) {
        const allowed = new Set(filter.selectedValues);
        result = result.filter((t) => {
          const clean = getColumnRawValue(t, colKey);
          if (colKey === 'dimensiones') {
            const canon = canonicalizeDimensionString(t.dimensiones);
            return allowed.has(clean) || allowed.has(canon);
          }
          return allowed.has(clean);
        });
      }
    });

    if (activeSearchTerm.trim() && Object.keys(searchDerivedFilters).length === 0) {
      result = result.filter((t) => contextualTireMatch(t, activeSearchTerm));
    }

    return result;
  }, [segmentTires, activeSearchTerm, mergedColFilters, searchDerivedFilters]);

  // Sorted tires
  const sortedTires = useMemo(() => {
    if (!sortKey) return filteredTires;

    return [...filteredTires].sort((a, b) => {
      let valA: any;
      let valB: any;

      if (sortKey === 'marca') {
        valA = a.marca.toLowerCase();
        valB = b.marca.toLowerCase();
      } else if (sortKey === 'modelo') {
        valA = a.modelo.toLowerCase();
        valB = b.modelo.toLowerCase();
      } else if (sortKey === 'dimensiones') {
        valA = a.dimensiones.toLowerCase();
        valB = b.dimensiones.toLowerCase();
      } else if (sortKey === 'stock') {
        valA = a.stock !== undefined ? a.stock : ((a.stockLocal || 0) + (a.stockSantaRosa || 0) + (a.stockAmerica || 0));
        valB = b.stock !== undefined ? b.stock : ((b.stockLocal || 0) + (b.stockSantaRosa || 0) + (b.stockAmerica || 0));
      } else if (sortKey === 'precioContado') {
        valA = a.precioContado || 0;
        valB = b.precioContado || 0;
      } else if (sortKey === 'precioCuota4') {
        valA = a.precioCuota4 || 0;
        valB = b.precioCuota4 || 0;
      } else if (sortKey === 'precioCuota20') {
        valA = a.precioCuota20 || 0;
        valB = b.precioCuota20 || 0;
      } else if (sortKey === 'precioCuotaBNA3') {
        valA = a.extendedPrices?.bnaCuotas?.[3] || a.precioCuotaBNA3 || 0;
        valB = b.extendedPrices?.bnaCuotas?.[3] || b.precioCuotaBNA3 || 0;
      } else if (sortKey === 'precioCuotaBNA6') {
        valA = a.extendedPrices?.bnaCuotas?.[6] || a.precioCuotaBNA6 || 0;
        valB = b.extendedPrices?.bnaCuotas?.[6] || b.precioCuotaBNA6 || 0;
      } else if (sortKey === 'precioCuotaBNA12') {
        valA = a.extendedPrices?.bnaCuotas?.[12] || a.precioCuotaBNA12 || 0;
        valB = b.extendedPrices?.bnaCuotas?.[12] || b.precioCuotaBNA12 || 0;
      } else if (sortKey === 'precioCheque30') {
        valA = a.extendedPrices?.cheques?.['15/30'] || a.extendedPrices?.cheques?.['0/30'] || a.precioCheque30 || 0;
        valB = b.extendedPrices?.cheques?.['15/30'] || b.extendedPrices?.cheques?.['0/30'] || b.precioCheque30 || 0;
      } else if (sortKey === 'precioCheque60') {
        valA = a.extendedPrices?.cheques?.['0/60'] || a.precioCheque60 || 0;
        valB = b.extendedPrices?.cheques?.['0/60'] || b.precioCheque60 || 0;
      } else if (sortKey === 'precioCheque90') {
        valA = a.extendedPrices?.cheques?.['0/90'] || a.precioCheque90 || 0;
        valB = b.extendedPrices?.cheques?.['0/90'] || b.precioCheque90 || 0;
      } else if (sortKey === 'precioCheque120') {
        valA = a.extendedPrices?.cheques?.['0/120'] || a.precioCheque120 || 0;
        valB = b.extendedPrices?.cheques?.['0/120'] || b.precioCheque120 || 0;
      } else if (sortKey === 'precioMayorista') {
        valA = a.precioMayorista || 0;
        valB = b.precioMayorista || 0;
      } else if (sortKey === 'precioMenonita') {
        valA = a.precioMenonita || a.extendedPrices?.menonita1 || 0;
        valB = b.precioMenonita || b.extendedPrices?.menonita1 || 0;
      } else {
        valA = 0;
        valB = 0;
      }

      if (typeof valA === 'string') {
        return sortDirection === 'asc' ? valA.localeCompare(valB) : valB.localeCompare(valA);
      }
      return sortDirection === 'asc' ? valA - valB : valB - valA;
    });
  }, [filteredTires, sortKey, sortDirection]);

  const allVisibleSelected = useMemo(
    () => sortedTires.length > 0 && sortedTires.every((t) => selectedIdSet.has(t.id)),
    [sortedTires, selectedIdSet]
  );

  // Desktop virtualizer
  const desktopVirtualizer = useVirtualizer({
    count: sortedTires.length,
    getScrollElement: () => desktopScrollRef.current,
    estimateSize: () => 50,
    overscan: 12,
  });

  // Mobile virtualizer
  const mobileVirtualizer = useVirtualizer({
    count: sortedTires.length,
    getScrollElement: () => mobileScrollRef.current,
    estimateSize: () => (planMode === 'bna' ? 280 : planMode === 'cheques' ? 230 : 185),
    overscan: 6,
  });

  useEffect(() => {
    if (desktopScrollRef.current) desktopScrollRef.current.scrollTop = 0;
    if (mobileScrollRef.current) mobileScrollRef.current.scrollTop = 0;
  }, [sortedTires.length, planMode]);

  const desktopVirtualRows = desktopVirtualizer.getVirtualItems();
  const desktopPadTop = desktopVirtualRows.length > 0 ? desktopVirtualRows[0].start : 0;
  const desktopPadBottom =
    desktopVirtualRows.length > 0
      ? desktopVirtualizer.getTotalSize() - desktopVirtualRows[desktopVirtualRows.length - 1].end
      : 0;

  const mobileVirtualRows = mobileVirtualizer.getVirtualItems();

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      if (sortDirection === 'asc') {
        setSortDirection('desc');
      } else {
        setSortKey(null);
        setSortDirection('asc');
      }
    } else {
      setSortKey(key);
      setSortDirection('asc');
    }
  };

  const handleToggleSelect = useCallback((id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]
    );
  }, []);

  const handleSelectAllVisible = () => {
    if (allVisibleSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(sortedTires.map((t) => t.id));
    }
  };

  const handleDeselectAll = () => {
    setSelectedIds([]);
  };

  const handleExport = () => {
    exportCatalogToXlsx(sortedTires);
  };

  const isColVisible = (key: string) => {
    if (key === 'precioMayorista' || key === 'precioMenonita') {
      return showReventa || colVisibility[key] === true;
    }
    return colVisibility[key] !== false;
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col space-y-2 animate-fadeIn">
      {/* 1. Top Bar: Buscador Inteligente exacto al de Stock */}
      <div className="bg-white border border-slate-200 rounded-2xl p-2 sm:p-2.5 shadow-xs flex-shrink-0">
        <SmartSearchBar
          value={searchTerm}
          onChange={setSearchTerm}
          onSubmit={(val) => {
            setSearchTerm(val);
            setForcedSearch(val);
          }}
          allTires={segmentTires}
          activeTableFilters={activeTableFilterItems}
          onRemoveTableFilter={(colKey) => {
            handleApplyFilter(colKey, undefined);
            if (searchDerivedFilters[colKey]) {
              setSearchTerm('');
              setForcedSearch('');
            }
          }}
          onClearAllFilters={() => {
            setSearchTerm('');
            setForcedSearch('');
            setColFilters({});
          }}
          onSelectBrand={(b) => {
            setSearchTerm(b);
            setForcedSearch(b);
          }}
          onSelectDimension={(dim) => {
            setSearchTerm(dim);
            setForcedSearch(dim);
          }}
        />
      </div>

      {/* 2. Barra de Acciones Rápidas en la parte superior (Desktop) */}
      <div className="hidden md:block flex-shrink-0">
        {selectedIds.length > 0 ? (
          <div className="bg-slate-900 text-white p-3 rounded-2xl shadow-md space-y-2.5 animate-fadeIn">
            <div className="flex items-center justify-between border-b border-slate-700 pb-2">
              <div className="flex items-center gap-2.5">
                <div className="w-7 h-7 rounded-lg bg-emerald-500 text-slate-950 flex items-center justify-center font-black text-xs">
                  {selectedIds.length}
                </div>
                <span className="font-bold text-sm text-white">
                  {selectedIds.length === 1 ? '1 neumático seleccionado' : `${selectedIds.length} neumáticos seleccionados`}
                </span>
              </div>
              <button
                type="button"
                onClick={handleDeselectAll}
                className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                title="Limpiar selección"
              >
                <X className="w-3.5 h-3.5 text-rose-400" />
                <span>Limpiar selección</span>
              </button>
            </div>

            <div className="flex items-center gap-2">
              {onOpenFlyerModal && (
                <button
                  type="button"
                  onClick={() => onOpenFlyerModal(selectedIds)}
                  className="flex-1 py-2.5 rounded-xl bg-[#25D366] hover:bg-[#20ba59] text-[#052e16] font-bold text-xs flex items-center justify-center gap-2 transition-colors shadow-xs cursor-pointer"
                  title="Ir al módulo WhatsApp y Flyers con la selección"
                >
                  <Share2 className="w-4 h-4" />
                  <span>Compartir en WhatsApp</span>
                </button>
              )}

              {onOpenPresupuestoModal && (
                <button
                  type="button"
                  onClick={() => onOpenPresupuestoModal(selectedIds)}
                  className="flex-1 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs flex items-center justify-center gap-2 transition-colors shadow-xs cursor-pointer"
                  title="Ir al módulo Presupuestos con la selección"
                >
                  <FileText className="w-4 h-4" />
                  <span>Hacer presupuesto</span>
                </button>
              )}

              {onOpenVentaModal && (
                <button
                  type="button"
                  onClick={onOpenVentaModal}
                  className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-2 transition-colors shadow-xs cursor-pointer"
                  title="Registrar venta de los seleccionados"
                >
                  <ShoppingBag className="w-4 h-4" />
                  <span>Registrar venta</span>
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-2xl p-2 shadow-2xs flex items-center gap-2.5 w-full animate-fadeIn">
            <button
              type="button"
              onClick={onBackToProducts}
              className="px-3 py-2 bg-slate-50 hover:bg-slate-100 text-slate-800 border border-slate-200 rounded-xl flex items-center gap-2 transition-colors cursor-pointer text-left shrink-0"
              title="Ir a Stock de Productos para ver inventarios por sucursal"
            >
              <div className="w-7 h-7 rounded-lg bg-sky-100 text-sky-700 flex items-center justify-center shrink-0">
                <Layers className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="font-bold text-xs text-slate-900 whitespace-nowrap">
                  Ver Stock
                </div>
                <div className="text-[11px] text-slate-500 whitespace-nowrap leading-none">
                  3 depósitos
                </div>
              </div>
            </button>

            <div className="flex-1 grid grid-cols-4 gap-1 bg-slate-100 p-1 rounded-xl">
              {(
                [
                  { id: 'pampa', label: 'Pampa 4 y 20c' },
                  { id: 'bna', label: 'Banco Nación (3–20c)' },
                  { id: 'cheques', label: 'Cheques / Plazos' },
                  { id: 'reventa', label: 'Reventa / Ref. IVA' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setPlanMode(tab.id);
                  }}
                  className={`py-2 px-2.5 text-xs font-bold rounded-lg transition-colors cursor-pointer whitespace-nowrap truncate ${
                    planMode === tab.id
                      ? 'bg-slate-900 text-white shadow-2xs'
                      : 'text-slate-600 hover:bg-white/70 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {planMode !== 'reventa' && (
              <button
                type="button"
                onClick={handleToggleReventa}
                className={`px-3.5 py-2.5 rounded-xl flex items-center gap-2 transition-colors cursor-pointer text-left border shrink-0 whitespace-nowrap ${
                  showReventa
                    ? 'bg-amber-600 text-white border-amber-600 shadow-2xs'
                    : 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-200'
                }`}
                title="Mostrar columnas Mayorista y Menonita junto al plan actual"
              >
                <Tag className="w-4 h-4 shrink-0" />
                <span className="font-bold text-xs">
                  {showReventa ? 'Reventa activa' : 'Ver reventa'}
                </span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* 3. Vista Desktop / PC */}
      <div className="hidden md:flex flex-1 min-h-0 flex-col bg-white border border-slate-200 rounded-2xl shadow-2xs overflow-hidden">
        <div ref={desktopScrollRef} className="flex-1 min-h-0 overflow-auto">
          <table className="w-full text-left border-collapse select-none">
            <thead className="sticky top-0 z-20 bg-slate-50 text-slate-800 text-xs font-bold border-b border-slate-200">
              <tr>
                <th className="p-2 text-center border-r border-slate-200 w-10 bg-slate-100">
                  <button
                    type="button"
                    onClick={handleSelectAllVisible}
                    className="cursor-pointer"
                    title="Seleccionar todos los filtrados"
                  >
                    {allVisibleSelected ? (
                      <CheckSquare className="w-4 h-4 text-emerald-600" />
                    ) : (
                      <Square className="w-4 h-4 text-slate-400" />
                    )}
                  </button>
                </th>

                {/* Marca */}
                {isColVisible('marca') && (
                  <th
                    className="p-2 border-r border-slate-200 bg-slate-50 hover:bg-slate-100 transition-colors select-none"
                    style={{ minWidth: 105 }}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleSort('marca')}
                        className="flex items-center gap-1 font-bold text-xs uppercase tracking-wider text-left text-[#111111] hover:text-emerald-700 transition-colors cursor-pointer flex-1 truncate"
                        title="Clic para ordenar por Marca"
                      >
                        <span className="truncate">Marca</span>
                        {renderSortIndicator('marca')}
                      </button>
                      <ExcelColumnFilter
                        columnKey="marca"
                        label="Marca"
                        allTires={segmentTires}
                        filterState={mergedColFilters['marca']}
                        onApplyFilter={handleApplyFilter}
                      />
                    </div>
                  </th>
                )}

                {/* Modelo */}
                {isColVisible('modelo') && (
                  <th
                    className="p-2 border-r border-slate-200 bg-slate-50 hover:bg-slate-100 transition-colors select-none"
                    style={{ minWidth: 130 }}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleSort('modelo')}
                        className="flex items-center gap-1 font-bold text-xs uppercase tracking-wider text-left text-[#111111] hover:text-emerald-700 transition-colors cursor-pointer flex-1 truncate"
                        title="Clic para ordenar por Modelo"
                      >
                        <span className="truncate">Modelo</span>
                        {renderSortIndicator('modelo')}
                      </button>
                      <ExcelColumnFilter
                        columnKey="modelo"
                        label="Modelo"
                        allTires={segmentTires}
                        filterState={mergedColFilters['modelo']}
                        onApplyFilter={handleApplyFilter}
                      />
                    </div>
                  </th>
                )}

                {/* Dimensión */}
                {isColVisible('dimensiones') && (
                  <th
                    className="p-2 border-r border-slate-200 bg-slate-50 hover:bg-slate-100 transition-colors select-none"
                    style={{ minWidth: 130 }}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleSort('dimensiones')}
                        className="flex items-center gap-1 font-bold text-xs uppercase tracking-wider text-left text-[#111111] hover:text-emerald-700 transition-colors cursor-pointer flex-1 truncate"
                        title="Clic para ordenar por Dimensión"
                      >
                        <span className="truncate">Dimensión</span>
                        {renderSortIndicator('dimensiones')}
                      </button>
                      <ExcelColumnFilter
                        columnKey="dimensiones"
                        label="Dimensión"
                        allTires={segmentTires}
                        filterState={mergedColFilters['dimensiones']}
                        onApplyFilter={handleApplyFilter}
                      />
                    </div>
                  </th>
                )}

                {/* Stock General */}
                {isColVisible('stock') && (
                  <th
                    className="p-2 text-center border-r border-slate-200 bg-slate-100 hover:bg-slate-200/70 transition-colors select-none"
                    style={{ minWidth: 95 }}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <button
                        type="button"
                        onClick={() => handleSort('stock')}
                        className="flex items-center gap-1 font-bold text-xs uppercase tracking-wider text-[#111111] hover:text-emerald-700 transition-colors cursor-pointer flex-1 truncate"
                        title="Clic para ordenar por Stock"
                      >
                        <span>Stock</span>
                        {renderSortIndicator('stock')}
                      </button>
                      <ExcelColumnFilter
                        columnKey="stock"
                        label="Stock"
                        allTires={segmentTires}
                        filterState={mergedColFilters['stock']}
                        isNumeric={true}
                        onApplyFilter={handleApplyFilter}
                      />
                    </div>
                  </th>
                )}

                {/* Efectivo / Contado */}
                {isColVisible('precioContado') && (
                  <th
                    className="p-2 text-right border-r border-slate-200 bg-[#f8fafc] hover:bg-[#f1f5f9] transition-colors select-none"
                    style={{ minWidth: 115 }}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <button
                        type="button"
                        onClick={() => handleSort('precioContado')}
                        className="flex flex-col items-start font-bold text-xs uppercase tracking-wider text-left text-[#111111] hover:text-emerald-700 transition-colors cursor-pointer flex-1 truncate"
                        title="Clic para ordenar por Precio Contado"
                      >
                        <div className="flex items-center gap-1">
                          <span>Efectivo</span>
                          {renderSortIndicator('precioContado')}
                        </div>
                        <span className="text-[8px] font-mono text-gray-500 font-bold normal-case">Contado</span>
                      </button>
                      <ExcelColumnFilter
                        columnKey="precioContado"
                        label="Efectivo"
                        allTires={segmentTires}
                        filterState={mergedColFilters['precioContado']}
                        isNumeric={true}
                        onApplyFilter={handleApplyFilter}
                      />
                    </div>
                  </th>
                )}

                {/* Columnas de Financiación según Plan Activo */}
                {planMode === 'pampa' && (
                  <>
                    {isColVisible('precioCuota4') && (
                      <th
                        className="p-2 text-right border-r border-slate-200 bg-emerald-50 hover:bg-[#dcfce7] transition-colors select-none"
                        style={{ minWidth: 115 }}
                      >
                        <button
                          type="button"
                          onClick={() => handleSort('precioCuota4')}
                          className="w-full flex flex-col items-end cursor-pointer"
                          title="Clic para ordenar por 4 Cuotas Pampa"
                        >
                          <div className="flex items-center gap-1 text-emerald-700">
                            <span>Pampa 4c</span>
                            {renderSortIndicator('precioCuota4')}
                          </div>
                          <span className="text-[8px] font-mono text-emerald-800 font-bold normal-case">4 pagos</span>
                        </button>
                      </th>
                    )}

                    {isColVisible('precioCuota20') && (
                      <th
                        className="p-2 text-right border-r border-slate-200 bg-emerald-50 hover:bg-[#dcfce7] transition-colors select-none"
                        style={{ minWidth: 115 }}
                      >
                        <button
                          type="button"
                          onClick={() => handleSort('precioCuota20')}
                          className="w-full flex flex-col items-end cursor-pointer"
                          title="Clic para ordenar por 20 Cuotas Pampa"
                        >
                          <div className="flex items-center gap-1 text-emerald-700">
                            <span>Pampa 20c</span>
                            {renderSortIndicator('precioCuota20')}
                          </div>
                          <span className="text-[8px] font-mono text-emerald-800 font-bold normal-case">20 pagos</span>
                        </button>
                      </th>
                    )}
                  </>
                )}

                {planMode === 'bna' && (
                  <>
                    {BNA_TERMS.map((term) => (
                      <th
                        key={term}
                        className="p-2 text-right border-r border-slate-200 bg-[#f0f9ff] select-none"
                        style={{ minWidth: 105 }}
                      >
                        <div className="flex flex-col items-end">
                          <span className="text-[#0369a1] font-bold">BNA {term}c</span>
                          <span className="text-[8px] font-mono text-[#0284c7] font-bold normal-case">cuota y total</span>
                        </div>
                      </th>
                    ))}
                  </>
                )}

                {planMode === 'cheques' && (
                  <>
                    {[
                      { k: '15/30', sub: 'Plazo corto' },
                      { k: '0/60', sub: '60 días' },
                      { k: '0/90', sub: '90 días' },
                      { k: '0/120', sub: '120 días' },
                      { k: '0/180', sub: '180 días' },
                      { k: '0/300', sub: '300 días' },
                      { k: '10P', sub: '0/300 10 pagos' },
                      { k: '12V', sub: '12 valores' },
                    ].map((col) => (
                      <th
                        key={col.k}
                        className="p-2 text-right border-r border-slate-200 bg-[#f5f3ff] select-none"
                        style={{ minWidth: 102 }}
                      >
                        <div className="flex flex-col items-end">
                          <span className="text-[#5b21b6] font-bold">
                            {col.k === '10P' ? '10 Pagos' : col.k === '12V' ? '12 Valores' : `Ch. ${col.k}`}
                          </span>
                          <span className="text-[8px] font-mono text-[#6d28d9] font-bold normal-case">{col.sub}</span>
                        </div>
                      </th>
                    ))}
                  </>
                )}

                {planMode === 'reventa' && (
                  <>
                    <th className="p-2 text-right border-r border-slate-200 bg-[#fefce8] select-none" style={{ minWidth: 115 }}>
                      <button
                        type="button"
                        onClick={() => handleSort('precioMayorista')}
                        className="w-full flex flex-col items-end cursor-pointer text-[#854d0e]"
                      >
                        <div className="flex items-center gap-1">
                          <span>Mayorista</span>
                          {renderSortIndicator('precioMayorista')}
                        </div>
                        <span className="text-[8px] font-mono text-[#a16207] font-bold normal-case">Reventa</span>
                      </button>
                    </th>
                    <th className="p-2 text-right border-r border-slate-200 bg-[#f8fafc] select-none" style={{ minWidth: 115 }}>
                      <div className="flex flex-col items-end">
                        <span className="text-[#333333] font-bold">Ref. c/IVA</span>
                        <span className="text-[8px] font-mono text-gray-500 font-bold normal-case">Base</span>
                      </div>
                    </th>
                    <th className="p-2 text-right border-r border-slate-200 bg-[#fff7ed] select-none" style={{ minWidth: 115 }}>
                      <button
                        type="button"
                        onClick={() => handleSort('precioMenonita')}
                        className="w-full flex flex-col items-end cursor-pointer text-[#9a3412]"
                      >
                        <div className="flex items-center gap-1">
                          <span>Menonita 1</span>
                          {renderSortIndicator('precioMenonita')}
                        </div>
                        <span className="text-[8px] font-mono text-[#c2410c] font-bold normal-case">Lista 1</span>
                      </button>
                    </th>
                    <th className="p-2 text-right border-r border-slate-200 bg-[#fff7ed] select-none" style={{ minWidth: 115 }}>
                      <div className="flex flex-col items-end">
                        <span className="text-[#9a3412] font-bold">Menonita 2</span>
                        <span className="text-[8px] font-mono text-[#c2410c] font-bold normal-case">Lista 2</span>
                      </div>
                    </th>
                  </>
                )}

                {/* Columnas Reventa opcionales cuando está activo el toggle fuera del tab Reventa */}
                {planMode !== 'reventa' && isColVisible('precioMayorista') && (
                  <th
                    className="p-2 text-right border-r border-slate-200 bg-[#fefce8] hover:bg-[#fef08a] transition-colors select-none"
                    style={{ minWidth: 120 }}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <button
                        type="button"
                        onClick={() => handleSort('precioMayorista')}
                        className="flex flex-col items-start font-bold text-xs uppercase tracking-wider text-[#854d0e] transition-colors cursor-pointer flex-1 truncate"
                        title="Clic para ordenar por Mayorista"
                      >
                        <div className="flex items-center gap-1">
                          <span>Mayorista</span>
                          {renderSortIndicator('precioMayorista')}
                        </div>
                        <span className="text-[8px] font-mono text-[#a16207] font-bold normal-case">Reventa</span>
                      </button>
                      <ExcelColumnFilter
                        columnKey="precioMayorista"
                        label="Mayorista"
                        allTires={segmentTires}
                        filterState={mergedColFilters['precioMayorista']}
                        isNumeric={true}
                        onApplyFilter={handleApplyFilter}
                      />
                    </div>
                  </th>
                )}

                {planMode !== 'reventa' && isColVisible('precioMenonita') && (
                  <th
                    className="p-2 text-right border-r border-slate-200 bg-[#fff7ed] hover:bg-[#ffedd5] transition-colors select-none"
                    style={{ minWidth: 120 }}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <button
                        type="button"
                        onClick={() => handleSort('precioMenonita')}
                        className="flex flex-col items-start font-bold text-xs uppercase tracking-wider text-[#9a3412] transition-colors cursor-pointer flex-1 truncate"
                        title="Clic para ordenar por Menonita"
                      >
                        <div className="flex items-center gap-1">
                          <span>Menonita</span>
                          {renderSortIndicator('precioMenonita')}
                        </div>
                        <span className="text-[8px] font-mono text-[#c2410c] font-bold normal-case">Lista 1</span>
                      </button>
                      <ExcelColumnFilter
                        columnKey="precioMenonita"
                        label="Menonita"
                        allTires={segmentTires}
                        filterState={mergedColFilters['precioMenonita']}
                        isNumeric={true}
                        onApplyFilter={handleApplyFilter}
                      />
                    </div>
                  </th>
                )}

                {onOpenFullQuote && (
                  <th className="p-2 text-center border-r border-slate-200 bg-slate-100 w-24">
                    <span>Planes</span>
                  </th>
                )}
              </tr>
            </thead>

            {/* Table Rows (Virtualizadas) */}
            <tbody className="divide-y divide-slate-200 text-xs">
              {sortedTires.length === 0 ? (
                <tr>
                  <td colSpan={16} className="py-12 text-center text-gray-500">
                    <div className="max-w-md mx-auto space-y-1">
                      <p className="font-bold text-sm text-gray-700">No se encontraron neumáticos</p>
                      <p className="text-xs">Probá cambiando el término de búsqueda o limpiando el filtro.</p>
                    </div>
                  </td>
                </tr>
              ) : (
                <>
                  {desktopPadTop > 0 && (
                    <tr aria-hidden="true">
                      <td colSpan={16} style={{ height: `${desktopPadTop}px`, padding: 0, border: 0 }} />
                    </tr>
                  )}
                  {desktopVirtualRows.map((virtualRow) => {
                    const tire = sortedTires[virtualRow.index];
                    if (!tire) return null;
                    return (
                      <PaymentTableRow
                        key={tire.id}
                        tire={tire}
                        index={virtualRow.index}
                        measureElement={desktopVirtualizer.measureElement}
                        isSelected={selectedIdSet.has(tire.id)}
                        planMode={planMode}
                        visMarca={isColVisible('marca')}
                        visModelo={isColVisible('modelo')}
                        visDimensiones={isColVisible('dimensiones')}
                        visStock={isColVisible('stock')}
                        visPrecioContado={isColVisible('precioContado')}
                        visPrecioCuota4={isColVisible('precioCuota4')}
                        visPrecioCuota20={isColVisible('precioCuota20')}
                        visPrecioMayorista={isColVisible('precioMayorista')}
                        visPrecioMenonita={isColVisible('precioMenonita')}
                        onToggleSelect={handleToggleSelect}
                        onOpenFullQuote={onOpenFullQuote}
                      />
                    );
                  })}
                  {desktopPadBottom > 0 && (
                    <tr aria-hidden="true">
                      <td colSpan={16} style={{ height: `${desktopPadBottom}px`, padding: 0, border: 0 }} />
                    </tr>
                  )}
                </>
              )}
            </tbody>
          </table>
        </div>

        {/* Desktop Table Footer */}
        <div className="bg-slate-100 border-t border-slate-200 px-3 py-1.5 flex items-center justify-between text-xs select-none flex-shrink-0 flex-nowrap overflow-hidden gap-2 w-full min-h-[36px]">
          <div className="flex items-center gap-2 text-gray-700 shrink-0 flex-nowrap min-w-0">
            <div className="font-medium text-gray-800 whitespace-nowrap text-xs">
              <span className="hidden xl:inline text-gray-600">Total visible: </span>
              <strong className="font-bold text-[#111111] tabular-nums">{sortedTires.length}</strong>
              <span className="text-gray-500 hidden sm:inline ml-1 text-[11px]">neumáticos</span>
            </div>
            {selectedIds.length > 0 && (
              <span className="bg-emerald-500 text-[#052e16] px-1.5 py-0.5 font-black text-[11px] whitespace-nowrap shrink-0 tabular-nums">
                {selectedIds.length} sel.
              </span>
            )}
          </div>

          {/* Lado derecho: Columnas, Filas por página y Paginador */}
          <div className="flex items-center gap-2.5 shrink-0 flex-nowrap">
            {/* Botón de Configuración de Columnas con Popover */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowColumnSettings(!showColumnSettings)}
                className={`px-2 py-1 text-xs font-bold uppercase tracking-wider flex items-center gap-1 border transition-all cursor-pointer whitespace-nowrap ${
                  showColumnSettings
                    ? 'bg-slate-900 text-white border-slate-300'
                    : 'bg-white text-gray-700 hover:bg-gray-50 border-slate-200'
                }`}
                title="Configurar visibilidad de columnas"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden md:inline">Columnas</span>
              </button>

              {showColumnSettings && (
                <div className="absolute right-0 bottom-full mb-1.5 w-64 bg-white border border-slate-200 rounded-2xl shadow-xl p-3 z-50 animate-fadeIn divide-y divide-slate-100">
                  <div className="flex items-center justify-between pb-2 mb-1">
                    <span className="font-black text-xs uppercase tracking-wider text-[#111111]">
                      Configurar Columnas
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowColumnSettings(false)}
                      className="text-gray-400 hover:text-black p-0.5 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="space-y-1.5 max-h-64 overflow-y-auto py-1 text-xs">
                    {[
                      { key: 'marca', label: 'Marca' },
                      { key: 'modelo', label: 'Modelo' },
                      { key: 'dimensiones', label: 'Dimensión' },
                      { key: 'stock', label: 'Stock General' },
                      { key: 'precioContado', label: 'Efectivo / Contado' },
                      ...(planMode === 'pampa'
                        ? [
                            { key: 'precioCuota4', label: 'Pampa 4 Cuotas' },
                            { key: 'precioCuota20', label: 'Pampa 20 Cuotas' },
                          ]
                        : []),
                      { key: 'precioMayorista', label: 'Precio Mayorista' },
                      { key: 'precioMenonita', label: 'Precio Menonita' },
                    ].map(({ key, label }) => {
                      const checked = isColVisible(key);
                      return (
                        <label
                          key={key}
                          className="flex items-center gap-2 p-1 hover:bg-slate-100 cursor-pointer select-none font-medium"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleColumnVisibility(key)}
                            className="rounded-xl text-slate-900 focus:ring-[#22c55e]"
                          />
                          <span className="text-[#111111]">{label}</span>
                        </label>
                      );
                    })}
                  </div>

                  <div className="pt-2 mt-1">
                    <button
                      type="button"
                      onClick={handleExport}
                      className="w-full py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Exportar lista a Excel</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 4. Vista Mobile (Virtualizada) */}
      <div className="flex md:hidden flex-1 min-h-0 flex-col">
        <div ref={mobileScrollRef} className="flex-1 min-h-0 overflow-y-auto space-y-2 pb-3">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onBackToProducts}
              aria-label="Volver a Stock"
              className="min-h-[44px] px-3 bg-white text-slate-800 border border-slate-300 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-4 h-4 shrink-0" />
              <span>Stock</span>
            </button>

            <select
              aria-label="Seleccionar plan de cuotas"
              value={planMode}
              onChange={(e) => {
                setPlanMode(e.target.value as 'pampa' | 'bna' | 'cheques' | 'reventa');
              }}
              className="flex-1 min-w-0 min-h-[44px] px-2.5 bg-white border border-slate-300 rounded-xl text-xs font-semibold text-slate-900 cursor-pointer focus:outline-none focus:border-sky-500"
            >
              <option value="pampa">Plan: Pampa y Contado</option>
              <option value="bna">Plan: Banco Nación (3–20c)</option>
              <option value="cheques">Plan: Cheques y Plazos</option>
              <option value="reventa">Plan: Reventa y Menonita</option>
            </select>

            <button
              type="button"
              onClick={handleToggleReventa}
              aria-label="Alternar precio reventa"
              className={`min-h-[44px] px-3 border rounded-xl text-xs font-bold flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer shrink-0 transition-colors ${
                showReventa
                  ? 'bg-amber-600 text-white border-amber-600'
                  : 'bg-amber-50 text-amber-800 border-amber-200'
              }`}
            >
              <Tag className="w-3.5 h-3.5 shrink-0" />
              <span>{showReventa ? 'Rev. ON' : 'Reventa'}</span>
            </button>
          </div>

          <div className="flex items-center justify-between gap-2 px-1 text-xs text-slate-600">
            <button
              type="button"
              onClick={handleSelectAllVisible}
              className="min-h-[32px] flex items-center gap-1.5 font-semibold text-[#222222] cursor-pointer whitespace-nowrap"
            >
              {allVisibleSelected ? (
                <CheckSquare className="w-4 h-4 text-emerald-700" />
              ) : (
                <Square className="w-4 h-4 text-gray-400" />
              )}
              <span>Sel. todos</span>
            </button>

            <div className="flex items-center gap-2 min-w-0">
              <select
                aria-label="Ordenar precios"
                value={sortKey ? `${sortKey}:${sortDirection}` : ''}
                onChange={(e) => {
                  if (!e.target.value) {
                    setSortKey(null);
                    return;
                  }
                  const [k, d] = e.target.value.split(':') as [SortKey, 'asc' | 'desc'];
                  setSortKey(k);
                  setSortDirection(d);
                }}
                className="bg-transparent border-none text-xs font-semibold text-slate-900 cursor-pointer focus:outline-none max-w-[130px] truncate"
              >
                <option value="">Orden: Defecto</option>
                <option value="precioContado:asc">Menor precio</option>
                <option value="precioContado:desc">Mayor precio</option>
                <option value="stock:desc">Mayor stock</option>
                <option value="marca:asc">Marca A-Z</option>
              </select>

              <span className="font-mono text-[11px] font-semibold text-gray-600 tabular-nums whitespace-nowrap">
                {sortedTires.length} mod.
              </span>
            </div>
          </div>

          {sortedTires.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center text-xs text-slate-500">
              No se encontraron neumáticos con ese filtro.
            </div>
          ) : (
            <div
              className="relative w-full"
              style={{ height: `${mobileVirtualizer.getTotalSize()}px` }}
            >
              {mobileVirtualRows.map((virtualRow) => {
                const tire = sortedTires[virtualRow.index];
                if (!tire) return null;
                return (
                  <div
                    key={tire.id}
                    ref={mobileVirtualizer.measureElement}
                    data-index={virtualRow.index}
                    className="absolute top-0 left-0 w-full pb-2"
                    style={{ transform: `translateY(${virtualRow.start}px)` }}
                  >
                    <PaymentMobileCard
                      tire={tire}
                      isSelected={selectedIdSet.has(tire.id)}
                      planMode={planMode}
                      showReventa={showReventa}
                      onToggleSelect={handleToggleSelect}
                      onOpenFullQuote={onOpenFullQuote}
                    />
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Mobile Docked Contextual Selection Bar */}
        {selectedIds.length > 0 && (
          <div className="shrink-0 w-full z-30 bg-slate-900 text-white rounded-t-2xl px-3 py-2.5 shadow-[0_-4px_16px_rgba(0,0,0,0.2)] animate-slideUp">
            <div className="flex items-center justify-between gap-2 mb-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-6 h-6 rounded-lg bg-emerald-500 text-slate-950 flex items-center justify-center font-black text-xs tabular-nums shrink-0">
                  {selectedIds.length}
                </span>
                <span className="font-bold text-xs text-white truncate">
                  {selectedIds.length === 1 ? '1 seleccionado' : `${selectedIds.length} seleccionados`}
                </span>
              </div>
              <button
                type="button"
                onClick={handleDeselectAll}
                className="min-h-[34px] px-2.5 py-1 rounded-lg bg-slate-800 text-slate-200 text-xs font-bold flex items-center gap-1 cursor-pointer shrink-0 whitespace-nowrap"
              >
                <X className="w-3.5 h-3.5 text-rose-400" />
                <span>Limpiar</span>
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {onOpenFlyerModal && (
                <button
                  type="button"
                  onClick={() => onOpenFlyerModal(selectedIds)}
                  className="min-h-[44px] min-w-0 px-2 rounded-xl bg-[#25D366] text-[#052e16] font-bold text-xs flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <Share2 className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">WhatsApp</span>
                </button>
              )}
              {onOpenPresupuestoModal && (
                <button
                  type="button"
                  onClick={() => onOpenPresupuestoModal(selectedIds)}
                  className="min-h-[44px] min-w-0 px-2 rounded-xl bg-indigo-600 text-white font-bold text-xs flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <FileText className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">Presup.</span>
                </button>
              )}
              {onOpenVentaModal && (
                <button
                  type="button"
                  onClick={onOpenVentaModal}
                  className="min-h-[44px] min-w-0 px-2 rounded-xl bg-emerald-600 text-white font-bold text-xs flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">Vender</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
