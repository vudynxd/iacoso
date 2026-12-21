import React, { useState, useMemo, useEffect, useRef, useCallback, memo } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  CheckSquare,
  Square,
  ArrowUp,
  ArrowDown,
  SlidersHorizontal,
  X,
  Download,
  Plus,
  Minus,
  Edit,
  Trash2,
  Banknote,
} from 'lucide-react';
import { Tire, ColumnKey, SortState } from '../types';
import { formatCurrency, getBrandBadgeClass } from '../utils/formatters';
import { ExcelColumnFilter } from './ExcelColumnFilter';

export interface TireTableProps {
  tires: Tire[];
  allTires?: Tire[];
  selectedTireIds: string[];
  onToggleSelectTire: (id: string) => void;
  onSelectAllVisible: (ids: string[]) => void;
  onDeselectAll: () => void;
  filters?: Record<string, any>;
  onApplyFilter?: (column: any, filter: any) => void;
  sortState: SortState;
  onApplySort: (columnKey: ColumnKey, direction: 'asc' | 'desc') => void;
  onClearSort: () => void;
  onUpdateStock: (id: string, delta: number) => void;
  onSetDirectStock: (id: string, newStock: number) => void;
  onUpdateBranchStock?: (id: string, branch: 'local' | 'santaRosa' | 'america' | 'total', delta: number) => void;
  onSetDirectBranchStock?: (id: string, branch: 'local' | 'santaRosa' | 'america' | 'total', newStock: number) => void;
  onReorderTires?: (newTires: Tire[]) => void;
  onAddTire?: () => void;
  onEditTire: (tire: Tire) => void;
  onDeleteTire: (id: string) => void;
  onOpenFlyerModal: () => void;
  onOpenPresupuestoModal?: () => void;
  onOpenVentaModal?: () => void;
  onExportExcel?: () => void;
  onOpenMediosDePago?: () => void;
  onOpenExcelManager?: () => void;
  onOpenStockManager?: () => void;
  onClearAllFilters?: () => void;
  hasActiveFilters?: boolean;
  showMayoristaPrices?: boolean;
  isPaymentViewMode?: boolean;
  tableDensity?: 'compact' | 'expanded';
  onOpenFullQuote?: (tire: Tire) => void;
}

type DesktopPaymentPlanMode = 'pampa' | 'bna' | 'cheques' | 'reventa';

const DEFAULT_COL_VISIBILITY: Record<string, boolean> = {
  stock: true,
  marca: true,
  modelo: true,
  dimensiones: true,
  precioContado: true,
  precioCuota4: true,
  precioCuota20: true,
  stockLocal: true,
  stockSantaRosa: true,
  stockAmerica: true,
  precioMayorista: false,
  precioMenonita: false,
  acciones: true,
};

interface TireTableRowProps {
  tire: Tire;
  isSelected: boolean;
  index: number;
  measureElement: (node: Element | null) => void;
  isPaymentViewMode: boolean;
  paymentPlanMode: DesktopPaymentPlanMode;
  showMayoristaPrices: boolean;
  visStock: boolean;
  visMarca: boolean;
  visModelo: boolean;
  visDimensiones: boolean;
  visPrecioContado: boolean;
  visPrecioCuota4: boolean;
  visPrecioCuota20: boolean;
  visStockLocal: boolean;
  visStockSantaRosa: boolean;
  visStockAmerica: boolean;
  visAcciones: boolean;
  editingBranch: 'local' | 'santaRosa' | 'america' | 'total' | null;
  tempStockValue: string;
  onTempStockValueChange: (val: string) => void;
  onCancelEditStock: () => void;
  onCommitEditStock: (tireId: string, branch: 'local' | 'santaRosa' | 'america' | 'total') => void;
  onStartEditStock: (tire: Tire, branch: 'local' | 'santaRosa' | 'america' | 'total') => void;
  onStockDelta: (tireId: string, branch: 'local' | 'santaRosa' | 'america' | 'total', delta: number) => void;
  onToggleSelectTire: (id: string) => void;
  onEditTire: (tire: Tire) => void;
  onDeleteTire: (id: string) => void;
  onOpenFullQuote?: (tire: Tire) => void;
}

const TireTableRow = memo<TireTableRowProps>(
  ({
    tire,
    isSelected,
    index,
    measureElement,
    isPaymentViewMode,
    paymentPlanMode,
    showMayoristaPrices,
    visStock,
    visMarca,
    visModelo,
    visDimensiones,
    visPrecioContado,
    visPrecioCuota4,
    visPrecioCuota20,
    visStockLocal,
    visStockSantaRosa,
    visStockAmerica,
    visAcciones,
    editingBranch,
    tempStockValue,
    onTempStockValueChange,
    onCancelEditStock,
    onCommitEditStock,
    onStartEditStock,
    onStockDelta,
    onToggleSelectTire,
    onEditTire,
    onDeleteTire,
    onOpenFullQuote,
  }) => {
    const stockLoc = tire.stockLocal ?? 0;
    const stockSR = tire.stockSantaRosa ?? 0;
    const stockAm = tire.stockAmerica ?? 0;
    const totalStock =
      tire.stock !== undefined ? tire.stock : stockLoc + stockSR + stockAm;
    const precioMayorista = tire.precioMayorista || 0;
    const cuota4 = tire.precioCuota4 || 0;
    const cuota20 = tire.precioCuota20 || 0;

    return (
      <tr
        ref={measureElement}
        data-index={index}
        onClick={() => onToggleSelectTire(tire.id)}
        className={`cursor-pointer transition-colors ${
          isSelected
            ? 'bg-emerald-50/80 font-medium'
            : 'bg-white hover:bg-slate-50'
        }`}
      >
        {/* Checkbox */}
        <td
          className="p-2 text-center border-r border-slate-200"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => onToggleSelectTire(tire.id)}
            className="cursor-pointer"
          >
            {isSelected ? (
              <CheckSquare className="w-4 h-4 text-emerald-600" />
            ) : (
              <Square className="w-4 h-4 text-slate-300 hover:text-slate-500" />
            )}
          </button>
        </td>

        {/* Stock General */}
        {visStock && (
          <td
            className="p-1.5 text-center border-r border-slate-200 bg-slate-50/70 w-16 min-w-[58px]"
            onClick={(e) => e.stopPropagation()}
          >
            {editingBranch === 'total' ? (
              <input
                type="number"
                min="0"
                autoFocus
                value={tempStockValue}
                onChange={(e) => onTempStockValueChange(e.target.value)}
                onBlur={() => onCommitEditStock(tire.id, 'total')}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') onCommitEditStock(tire.id, 'total');
                  if (e.key === 'Escape') onCancelEditStock();
                }}
                className="w-12 px-1 py-0.5 bg-white border-2 border-sky-500 rounded-lg text-center text-xs font-mono font-bold text-slate-900 focus:outline-none"
              />
            ) : (
              <button
                type="button"
                onClick={() => onStartEditStock(tire, 'total')}
                title="Clic para editar Stock Total"
                className={`font-mono font-black text-xs px-2 py-1 inline-block rounded-lg min-w-[34px] text-center cursor-pointer transition-colors ${
                  totalStock > 0
                    ? 'bg-slate-900 text-emerald-300 hover:bg-slate-800'
                    : 'bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100'
                }`}
              >
                {totalStock}
              </button>
            )}
          </td>
        )}

        {/* Marca */}
        {visMarca && (
          <td className="p-2 border-r border-slate-200">
            <span
              className={`px-2 py-0.5 font-bold text-[10px] uppercase tracking-wider rounded-md border shadow-2xs inline-block transition-transform ${getBrandBadgeClass(tire.marca)}`}
              title={`Marca: ${tire.marca}`}
            >
              {tire.marca}
            </span>
          </td>
        )}

        {/* Modelo */}
        {visModelo && (
          <td
            className="p-2 border-r border-slate-200 font-bold text-[#111111] uppercase truncate max-w-[170px]"
            title={tire.modelo}
          >
            {tire.modelo}
          </td>
        )}

        {/* Dimensión */}
        {visDimensiones && (
          <td className="p-2 border-r border-slate-200">
            <div className="flex items-baseline gap-1.5 font-mono flex-wrap">
              <span className="font-black text-sm text-[#111111]">
                {tire.dimensiones}
              </span>
              {tire.indice && (
                <span className="text-[10px] text-gray-500">{tire.indice}</span>
              )}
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

        {/* Efectivo / Contado */}
        {visPrecioContado && (
          <td className="p-2 text-right border-r border-slate-200 bg-[#f8fafc]">
            <span className="font-mono font-black text-sm text-[#111111]">
              {formatCurrency(tire.precioContado)}
            </span>
          </td>
        )}

        {/* Mayorista (opcional) */}
        {showMayoristaPrices && !(isPaymentViewMode && paymentPlanMode === 'reventa') && (
          <td className="p-2 text-right border-r border-slate-200 bg-[#fefce8] font-mono font-black text-xs text-[#854d0e] tabular-nums">
            {precioMayorista > 0 ? formatCurrency(precioMayorista) : <span className="text-gray-400 font-normal">—</span>}
          </td>
        )}

        {/* Modo Financiación: Pampa, BNA, Cheques o Reventa */}
        {isPaymentViewMode ? (
          paymentPlanMode === 'pampa' ? (
            <>
              {visPrecioCuota4 && (
                <td className="p-2 text-right border-r border-slate-200 bg-emerald-50">
                  {cuota4 > 0 ? (
                    <div className="font-mono tabular-nums">
                      <div className="font-black text-xs text-emerald-700">
                        4x {formatCurrency(cuota4)}
                      </div>
                      <div className="text-[9px] font-bold text-emerald-800">
                        total {formatCurrency(tire.extendedPrices?.pampaTotals?.c4 || cuota4 * 4)}
                      </div>
                    </div>
                  ) : (
                    <span className="font-mono text-gray-400 text-[11px]">—</span>
                  )}
                </td>
              )}

              {visPrecioCuota20 && (
                <td className="p-2 text-right border-r border-slate-200 bg-emerald-50">
                  {cuota20 > 0 ? (
                    <div className="font-mono tabular-nums">
                      <div className="font-black text-xs text-emerald-700">
                        20x {formatCurrency(cuota20)}
                      </div>
                      <div className="text-[9px] font-bold text-emerald-800">
                        total {formatCurrency(tire.extendedPrices?.pampaTotals?.c20 || cuota20 * 20)}
                      </div>
                    </div>
                  ) : (
                    <span className="font-mono text-gray-400 text-[11px]">—</span>
                  )}
                </td>
              )}
            </>
          ) : paymentPlanMode === 'bna' ? (
            <>
              {[3, 6, 9, 12, 15, 18, 20].map((term) => {
                const extTotal = tire.extendedPrices?.bnaTotals?.[term];
                const extCuota = tire.extendedPrices?.bnaCuotas?.[term];
                const storedCuota =
                  term === 3
                    ? tire.precioCuotaBNA3 || 0
                    : term === 6
                    ? tire.precioCuotaBNA6 || 0
                    : term === 12
                    ? tire.precioCuotaBNA12 || 0
                    : 0;
                const cuotaVal = extCuota || (extTotal ? Math.round(extTotal / term) : storedCuota);
                const totalVal = extTotal || (cuotaVal > 0 ? cuotaVal * term : 0);

                return (
                  <td key={term} className="p-2 text-right border-r border-slate-200 bg-[#f0f9ff]">
                    {cuotaVal > 0 ? (
                      <div className="font-mono tabular-nums">
                        <div className="font-black text-xs text-[#0369a1]">
                          {term}x {formatCurrency(cuotaVal)}
                        </div>
                        <div className="text-[9px] font-bold text-[#0284c7]">
                          tot. {formatCurrency(totalVal)}
                        </div>
                      </div>
                    ) : (
                      <span className="font-mono text-gray-400 text-[11px]">—</span>
                    )}
                  </td>
                );
              })}
            </>
          ) : paymentPlanMode === 'cheques' ? (
            <>
              {(['15/30', '0/60', '0/90', '0/120', '0/180', '0/300'] as const).map((term) => {
                const chMap = tire.extendedPrices?.cheques || {};
                const direct =
                  term === '15/30'
                    ? chMap['15/30'] || chMap['0/30'] || tire.precioCheque30 || 0
                    : term === '0/60'
                    ? chMap['0/60'] || tire.precioCheque60 || 0
                    : term === '0/90'
                    ? chMap['0/90'] || tire.precioCheque90 || 0
                    : term === '0/120'
                    ? chMap['0/120'] || tire.precioCheque120 || 0
                    : chMap[term] || 0;

                return (
                  <td key={term} className="p-2 text-right border-r border-slate-200 bg-[#faf8ff] font-mono tabular-nums">
                    {direct > 0 ? (
                      <span className="font-black text-xs text-[#5b21b6]">
                        {formatCurrency(direct)}
                      </span>
                    ) : (
                      <span className="text-gray-400 text-[11px]">—</span>
                    )}
                  </td>
                );
              })}

              <td className="p-2 text-right border-r border-slate-200 bg-[#f5f3ff] font-mono tabular-nums">
                {tire.extendedPrices?.cheque10Total ? (
                  <div>
                    <div className="font-black text-xs text-[#4c1d95]">
                      {formatCurrency(tire.extendedPrices.cheque10Total)}
                    </div>
                    {tire.extendedPrices.cheque10Cuota && (
                      <div className="text-[9px] font-bold text-[#6d28d9]">
                        10x {formatCurrency(tire.extendedPrices.cheque10Cuota)}
                      </div>
                    )}
                  </div>
                ) : (
                  <span className="text-gray-400 text-[11px]">—</span>
                )}
              </td>

              <td className="p-2 text-right border-r border-slate-200 bg-[#f5f3ff] font-mono tabular-nums">
                {tire.extendedPrices?.cheque12Total || tire.extendedPrices?.cheque12Cuota ? (
                  <div>
                    <div className="font-black text-xs text-[#4c1d95]">
                      12x {formatCurrency(tire.extendedPrices.cheque12Cuota || Math.round((tire.extendedPrices.cheque12Total || 0) / 12))}
                    </div>
                    {tire.extendedPrices.cheque12Total && (
                      <div className="text-[9px] font-bold text-[#6d28d9]">
                        tot. {formatCurrency(tire.extendedPrices.cheque12Total)}
                      </div>
                    )}
                  </div>
                ) : (
                  <span className="text-gray-400 text-[11px]">—</span>
                )}
              </td>
            </>
          ) : (
            <>
              <td className="p-2 text-right border-r border-slate-200 bg-[#fefce8] font-mono font-black text-xs text-[#854d0e] tabular-nums">
                {tire.precioMayorista ? formatCurrency(tire.precioMayorista) : <span className="text-gray-400 font-normal">—</span>}
              </td>
              <td className="p-2 text-right border-r border-slate-200 bg-[#f8fafc] font-mono font-bold text-xs text-[#333333] tabular-nums">
                {tire.precioReferenciaIva || tire.extendedPrices?.referenciaIva
                  ? formatCurrency(tire.precioReferenciaIva || tire.extendedPrices?.referenciaIva || 0)
                  : <span className="text-gray-400 font-normal">—</span>}
              </td>
              <td className="p-2 text-right border-r border-slate-200 bg-[#fff7ed] font-mono font-black text-xs text-[#9a3412] tabular-nums">
                {tire.precioMenonita || tire.extendedPrices?.menonita1
                  ? formatCurrency(tire.precioMenonita || tire.extendedPrices?.menonita1 || 0)
                  : <span className="text-gray-400 font-normal">—</span>}
              </td>
              <td className="p-2 text-right border-r border-slate-200 bg-[#fff7ed] font-mono font-black text-xs text-[#9a3412] tabular-nums">
                {tire.precioMenonita2 || tire.extendedPrices?.menonita2
                  ? formatCurrency(tire.precioMenonita2 || tire.extendedPrices?.menonita2 || 0)
                  : <span className="text-gray-400 font-normal">—</span>}
              </td>
            </>
          )
        ) : (
          /* Modo Stock: Desglose por Sucursales */
          <>
            {visStockLocal && (
              <td
                className="p-1.5 text-center border-r border-slate-200 bg-emerald-50/25"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-center gap-1 font-mono">
                  <button
                    type="button"
                    onClick={() => onStockDelta(tire.id, 'local', -1)}
                    disabled={stockLoc <= 0}
                    title="Restar 1 en Local"
                    className="w-5 h-5 rounded-md bg-white hover:bg-emerald-100 text-emerald-700 border border-emerald-200 flex items-center justify-center disabled:opacity-25 cursor-pointer shrink-0"
                  >
                    <Minus className="w-2.5 h-2.5" />
                  </button>

                  {editingBranch === 'local' ? (
                    <input
                      type="number"
                      min="0"
                      autoFocus
                      value={tempStockValue}
                      onChange={(e) => onTempStockValueChange(e.target.value)}
                      onBlur={() => onCommitEditStock(tire.id, 'local')}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') onCommitEditStock(tire.id, 'local');
                        if (e.key === 'Escape') onCancelEditStock();
                      }}
                      className="w-10 px-1 py-0.5 bg-white border-2 border-emerald-500 rounded-lg text-center text-xs font-mono font-bold text-emerald-800 focus:outline-none"
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => onStartEditStock(tire, 'local')}
                      title="Editar stock en Local"
                      className="px-1.5 py-0.5 rounded-lg font-mono font-bold text-xs bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100 min-w-[28px] text-center cursor-pointer"
                    >
                      {stockLoc}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onStockDelta(tire.id, 'local', 1)}
                    title="Sumar 1 en Local"
                    className="w-5 h-5 rounded-md bg-white hover:bg-emerald-100 text-emerald-700 border border-emerald-200 flex items-center justify-center cursor-pointer shrink-0"
                  >
                    <Plus className="w-2.5 h-2.5" />
                  </button>
                </div>
              </td>
            )}

            {visStockSantaRosa && (
              <td
                className="p-1.5 text-center border-r border-slate-200 bg-sky-50/25"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-center gap-1 font-mono">
                  <button
                    type="button"
                    onClick={() => onStockDelta(tire.id, 'santaRosa', -1)}
                    disabled={stockSR <= 0}
                    title="Restar 1 en Santa Rosa"
                    className="w-5 h-5 rounded-md bg-white hover:bg-sky-100 text-sky-700 border border-sky-200 flex items-center justify-center disabled:opacity-25 cursor-pointer shrink-0"
                  >
                    <Minus className="w-2.5 h-2.5" />
                  </button>

                  {editingBranch === 'santaRosa' ? (
                    <input
                      type="number"
                      min="0"
                      autoFocus
                      value={tempStockValue}
                      onChange={(e) => onTempStockValueChange(e.target.value)}
                      onBlur={() => onCommitEditStock(tire.id, 'santaRosa')}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') onCommitEditStock(tire.id, 'santaRosa');
                        if (e.key === 'Escape') onCancelEditStock();
                      }}
                      className="w-10 px-1 py-0.5 bg-white border-2 border-sky-500 rounded-lg text-center text-xs font-mono font-bold text-sky-800 focus:outline-none"
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => onStartEditStock(tire, 'santaRosa')}
                      title="Editar stock en Santa Rosa"
                      className="px-1.5 py-0.5 rounded-lg font-mono font-bold text-xs bg-sky-50 text-sky-800 border border-sky-200 hover:bg-sky-100 min-w-[28px] text-center cursor-pointer"
                    >
                      {stockSR}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onStockDelta(tire.id, 'santaRosa', 1)}
                    title="Sumar 1 en Santa Rosa"
                    className="w-5 h-5 rounded-md bg-white hover:bg-sky-100 text-sky-700 border border-sky-200 flex items-center justify-center cursor-pointer shrink-0"
                  >
                    <Plus className="w-2.5 h-2.5" />
                  </button>
                </div>
              </td>
            )}

            {visStockAmerica && (
              <td
                className="p-1.5 text-center border-r border-slate-200 bg-amber-50/25"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-center gap-1 font-mono">
                  <button
                    type="button"
                    onClick={() => onStockDelta(tire.id, 'america', -1)}
                    disabled={stockAm <= 0}
                    title="Restar 1 en América"
                    className="w-5 h-5 rounded-md bg-white hover:bg-amber-100 text-amber-700 border border-amber-200 flex items-center justify-center disabled:opacity-25 cursor-pointer shrink-0"
                  >
                    <Minus className="w-2.5 h-2.5" />
                  </button>

                  {editingBranch === 'america' ? (
                    <input
                      type="number"
                      min="0"
                      autoFocus
                      value={tempStockValue}
                      onChange={(e) => onTempStockValueChange(e.target.value)}
                      onBlur={() => onCommitEditStock(tire.id, 'america')}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') onCommitEditStock(tire.id, 'america');
                        if (e.key === 'Escape') onCancelEditStock();
                      }}
                      className="w-10 px-1 py-0.5 bg-white border-2 border-amber-500 rounded-lg text-center text-xs font-mono font-bold text-amber-800 focus:outline-none"
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => onStartEditStock(tire, 'america')}
                      title="Editar stock en América"
                      className="px-1.5 py-0.5 rounded-lg font-mono font-bold text-xs bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100 min-w-[28px] text-center cursor-pointer"
                    >
                      {stockAm}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onStockDelta(tire.id, 'america', 1)}
                    title="Sumar 1 en América"
                    className="w-5 h-5 rounded-md bg-white hover:bg-amber-100 text-amber-700 border border-amber-200 flex items-center justify-center cursor-pointer shrink-0"
                  >
                    <Plus className="w-2.5 h-2.5" />
                  </button>
                </div>
              </td>
            )}
          </>
        )}

        {/* Acciones */}
        {visAcciones && (
          <td
            className="p-1.5 text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-center gap-1">
              {onOpenFullQuote && (
                <button
                  type="button"
                  onClick={() => onOpenFullQuote(tire)}
                  className="px-2 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 rounded-lg text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
                  title="Ver cotización completa y todos los planes"
                >
                  <Banknote className="w-3.5 h-3.5 shrink-0" />
                  <span>Planes</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => onEditTire(tire)}
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
                title="Editar neumático"
              >
                <Edit className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onDeleteTire(tire.id)}
                className="p-1.5 rounded-lg text-rose-400 hover:text-rose-700 hover:bg-rose-50 transition-colors cursor-pointer"
                title="Eliminar neumático"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </td>
        )}
      </tr>
    );
  }
);

TireTableRow.displayName = 'TireTableRow';

export const TireTable: React.FC<TireTableProps> = ({
  tires,
  allTires,
  selectedTireIds,
  onToggleSelectTire,
  onSelectAllVisible,
  onDeselectAll,
  filters,
  onApplyFilter,
  sortState,
  onApplySort,
  onClearSort,
  onUpdateStock,
  onSetDirectStock,
  onUpdateBranchStock,
  onSetDirectBranchStock,
  onEditTire,
  onAddTire,
  onDeleteTire,
  onExportExcel,
  showMayoristaPrices = false,
  isPaymentViewMode = false,
  onOpenFullQuote,
}) => {
  const scrollParentRef = useRef<HTMLDivElement>(null);
  const [showColumnSettings, setShowColumnSettings] = useState(false);
  const [paymentPlanMode, setPaymentPlanMode] = useState<DesktopPaymentPlanMode>('pampa');

  // Edición directa de stock numérico
  const [editingStockKey, setEditingStockKey] = useState<string | null>(null);
  const [tempStockValue, setTempStockValue] = useState<string>('');

  // Column Visibility State
  const [colVisibility, setColVisibility] = useState<Record<string, boolean>>(() => {
    try {
      const saved = localStorage.getItem('cotta_stock_table_col_vis');
      return saved ? JSON.parse(saved) : DEFAULT_COL_VISIBILITY;
    } catch {
      return DEFAULT_COL_VISIBILITY;
    }
  });

  // O(1) selection lookup
  const selectedIdSet = useMemo(() => new Set(selectedTireIds), [selectedTireIds]);
  const allVisibleSelected = useMemo(
    () => tires.length > 0 && tires.every((t) => selectedIdSet.has(t.id)),
    [tires, selectedIdSet]
  );

  const toggleColumnVisibility = (key: string) => {
    setColVisibility((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      try {
        localStorage.setItem('cotta_stock_table_col_vis', JSON.stringify(next));
      } catch (e) {
        console.error(e);
      }
      return next;
    });
  };

  const isColVisible = (key: string) => {
    if (key === 'precioMayorista') {
      return showMayoristaPrices || colVisibility[key] === true;
    }
    return colVisibility[key] !== false;
  };

  // Virtualizer for smooth scrolling over 2000+ tires
  const rowVirtualizer = useVirtualizer({
    count: tires.length,
    getScrollElement: () => scrollParentRef.current,
    estimateSize: () => 48,
    overscan: 12,
  });

  useEffect(() => {
    if (scrollParentRef.current) {
      scrollParentRef.current.scrollTop = 0;
    }
  }, [tires.length]);

  const virtualRows = rowVirtualizer.getVirtualItems();
  const paddingTop = virtualRows.length > 0 ? virtualRows[0].start : 0;
  const paddingBottom =
    virtualRows.length > 0
      ? rowVirtualizer.getTotalSize() - virtualRows[virtualRows.length - 1].end
      : 0;

  // Sorting
  const handleSort = (key: ColumnKey) => {
    if (sortState.key === key) {
      if (sortState.direction === 'asc') {
        onApplySort(key, 'desc');
      } else {
        onClearSort();
      }
    } else {
      onApplySort(key, 'asc');
    }
  };

  const renderSortIndicator = (key: ColumnKey) => {
    if (sortState.key !== key) return null;
    return sortState.direction === 'asc' ? (
      <ArrowUp className="w-3.5 h-3.5 text-emerald-700 stroke-[2.5] inline-block shrink-0" />
    ) : (
      <ArrowDown className="w-3.5 h-3.5 text-emerald-700 stroke-[2.5] inline-block shrink-0" />
    );
  };

  // Stock edit handlers
  const handleStockDelta = useCallback(
    (
      tireId: string,
      branch: 'local' | 'santaRosa' | 'america' | 'total',
      delta: number
    ) => {
      if (branch === 'total') {
        onUpdateStock(tireId, delta);
      } else if (onUpdateBranchStock) {
        onUpdateBranchStock(tireId, branch, delta);
      } else {
        onUpdateStock(tireId, delta);
      }
    },
    [onUpdateStock, onUpdateBranchStock]
  );

  const startEditBranchStock = useCallback(
    (tire: Tire, branch: 'local' | 'santaRosa' | 'america' | 'total') => {
      setEditingStockKey(`${tire.id}:${branch}`);
      let current = 0;
      if (branch === 'local') current = tire.stockLocal ?? 0;
      else if (branch === 'santaRosa') current = tire.stockSantaRosa ?? 0;
      else if (branch === 'america') current = tire.stockAmerica ?? 0;
      else {
        current =
          tire.stock !== undefined
            ? tire.stock
            : (tire.stockLocal || 0) +
              (tire.stockSantaRosa || 0) +
              (tire.stockAmerica || 0);
      }
      setTempStockValue(String(current));
    },
    []
  );

  const cancelEditBranchStock = useCallback(() => {
    setEditingStockKey(null);
    setTempStockValue('');
  }, []);

  const commitEditBranchStock = useCallback(
    (tireId: string, branch: 'local' | 'santaRosa' | 'america' | 'total') => {
      const val = parseInt(tempStockValue, 10);
      if (!isNaN(val) && val >= 0) {
        if (branch === 'total') {
          onSetDirectStock(tireId, val);
        } else if (onSetDirectBranchStock) {
          onSetDirectBranchStock(tireId, branch, val);
        } else {
          onSetDirectStock(tireId, val);
        }
      }
      setEditingStockKey(null);
      setTempStockValue('');
    },
    [tempStockValue, onSetDirectStock, onSetDirectBranchStock]
  );

  const handleToggleSelectAll = () => {
    if (allVisibleSelected) {
      onDeselectAll();
    } else {
      onSelectAllVisible(tires.map((t) => t.id));
    }
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-white border border-slate-200 rounded-2xl shadow-2xs overflow-hidden select-none animate-fadeIn">
      {/* Selector de plan visible en Modo Precios y Cuotas */}
      {isPaymentViewMode && (
        <div className="bg-slate-50 border-b border-slate-200 px-3 py-2 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-xs font-semibold text-slate-500 mr-1">
              Ver plan:
            </span>
            {(
              [
                { id: 'pampa', label: 'Pampa (4 y 20c)' },
                { id: 'bna', label: 'Banco Nación (3–20c)' },
                { id: 'cheques', label: 'Cheques / Plazos' },
                { id: 'reventa', label: 'Mayorista / Ref. / Men.' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setPaymentPlanMode(tab.id)}
                className={`px-3 py-1.5 text-xs font-bold rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                  paymentPlanMode === tab.id
                    ? 'bg-slate-900 text-white border-slate-900 shadow-2xs'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
          {onOpenFullQuote && (
            <span className="text-xs text-slate-500 hidden xl:inline">
              Tocá «Planes» en cada fila para ver todos los medios juntos
            </span>
          )}
        </div>
      )}

      {/* Tabla virtualizada con scroll continuo fluido */}
      <div ref={scrollParentRef} className="flex-1 min-h-0 overflow-auto">
        <table className="w-full text-left border-collapse select-none">
          {/* Header Sticky */}
          <thead className="sticky top-0 z-20 bg-slate-50 text-slate-800 text-xs font-bold border-b border-slate-200">
            <tr>
              {/* Checkbox de selección */}
              <th className="p-2 text-center border-r border-slate-200 w-10 bg-slate-100">
                <button
                  type="button"
                  onClick={handleToggleSelectAll}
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

              {/* Stock General */}
              {isColVisible('stock') && (
                <th
                  className="p-1.5 text-center border-r border-slate-200 bg-slate-100 hover:bg-slate-200/70 transition-colors select-none w-16 min-w-[58px]"
                  title="Stock Total en todas las sucursales"
                >
                  <div className="flex items-center justify-center gap-0.5">
                    <button
                      type="button"
                      onClick={() => handleSort('stock')}
                      className="font-bold text-xs text-slate-800 hover:text-emerald-700 transition-colors cursor-pointer"
                      title="Ordenar por Stock Total"
                    >
                      <span>Total</span>
                      {renderSortIndicator('stock')}
                    </button>
                    {onApplyFilter && (
                      <ExcelColumnFilter
                        columnKey="stock"
                        label="Stock"
                        allTires={allTires || tires}
                        filterState={filters?.['stock']}
                        isNumeric={true}
                        onApplyFilter={onApplyFilter}
                      />
                    )}
                  </div>
                </th>
              )}

              {/* Marca */}
              {isColVisible('marca') && (
                <th
                  className="p-2.5 border-r border-slate-200 bg-slate-50 hover:bg-slate-100 transition-colors select-none"
                  style={{ minWidth: 105 }}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleSort('marca')}
                      className="flex items-center gap-1 font-bold text-xs text-left text-slate-800 hover:text-sky-700 transition-colors cursor-pointer flex-1 truncate"
                      title="Clic para ordenar por Marca"
                    >
                      <span className="truncate">Marca</span>
                      {renderSortIndicator('marca')}
                    </button>
                    {onApplyFilter && (
                      <ExcelColumnFilter
                        columnKey="marca"
                        label="Marca"
                        allTires={allTires || tires}
                        filterState={filters?.['marca']}
                        onApplyFilter={onApplyFilter}
                      />
                    )}
                  </div>
                </th>
              )}

              {/* Modelo */}
              {isColVisible('modelo') && (
                <th
                  className="p-2.5 border-r border-slate-200 bg-slate-50 hover:bg-slate-100 transition-colors select-none"
                  style={{ minWidth: 135 }}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleSort('modelo')}
                      className="flex items-center gap-1 font-bold text-xs text-left text-slate-800 hover:text-sky-700 transition-colors cursor-pointer flex-1 truncate"
                      title="Clic para ordenar por Modelo"
                    >
                      <span className="truncate">Modelo</span>
                      {renderSortIndicator('modelo')}
                    </button>
                    {onApplyFilter && (
                      <ExcelColumnFilter
                        columnKey="modelo"
                        label="Modelo"
                        allTires={allTires || tires}
                        filterState={filters?.['modelo']}
                        onApplyFilter={onApplyFilter}
                      />
                    )}
                  </div>
                </th>
              )}

              {/* Dimensión */}
              {isColVisible('dimensiones') && (
                <th
                  className="p-2.5 border-r border-slate-200 bg-slate-50 hover:bg-slate-100 transition-colors select-none"
                  style={{ minWidth: 135 }}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleSort('dimensiones')}
                      className="flex items-center gap-1 font-bold text-xs text-left text-slate-800 hover:text-sky-700 transition-colors cursor-pointer flex-1 truncate"
                      title="Clic para ordenar por Dimensión"
                    >
                      <span className="truncate">Dimensión</span>
                      {renderSortIndicator('dimensiones')}
                    </button>
                    {onApplyFilter && (
                      <ExcelColumnFilter
                        columnKey="dimensiones"
                        label="Dimensión"
                        allTires={allTires || tires}
                        filterState={filters?.['dimensiones']}
                        onApplyFilter={onApplyFilter}
                      />
                    )}
                  </div>
                </th>
              )}

              {/* Efectivo / Contado */}
              {isColVisible('precioContado') && (
                <th
                  className="p-2 text-right border-r border-slate-200 bg-[#f8fafc] hover:bg-[#f1f5f9] transition-colors select-none"
                  style={{ minWidth: 120 }}
                >
                  <div className="flex items-center justify-between gap-1.5">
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
                      <span className="text-[8px] font-mono text-gray-500 font-bold normal-case">
                        Contado
                      </span>
                    </button>
                    {onApplyFilter && (
                      <ExcelColumnFilter
                        columnKey="precioContado"
                        label="Efectivo"
                        allTires={allTires || tires}
                        filterState={filters?.['precioContado']}
                        isNumeric={true}
                        onApplyFilter={onApplyFilter}
                      />
                    )}
                  </div>
                </th>
              )}

              {/* Mayorista (opcional: ubicado entre Efectivo y Cuotas, excepto si estamos viendo la vista Reventa completa) */}
              {showMayoristaPrices && !(isPaymentViewMode && paymentPlanMode === 'reventa') && (
                <th
                  className="p-2 text-right border-r border-slate-200 bg-[#fefce8] hover:bg-[#fef08a] transition-colors select-none"
                  style={{ minWidth: 120 }}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleSort('precioMayorista')}
                      className="flex flex-col items-start font-bold text-xs uppercase tracking-wider text-left text-[#854d0e] transition-colors cursor-pointer flex-1 truncate"
                      title="Clic para ordenar por Precio Mayorista"
                    >
                      <div className="flex items-center gap-1">
                        <span>Mayorista</span>
                        {renderSortIndicator('precioMayorista')}
                      </div>
                      <span className="text-[8px] font-mono text-[#a16207] font-bold normal-case">
                        Reventa
                      </span>
                    </button>
                    {onApplyFilter && (
                      <ExcelColumnFilter
                        columnKey="precioMayorista"
                        label="Mayorista"
                        allTires={allTires || tires}
                        filterState={filters?.['precioMayorista']}
                        isNumeric={true}
                        onApplyFilter={onApplyFilter}
                      />
                    )}
                  </div>
                </th>
              )}

              {/* Modo Financiación: Pampa, BNA, Cheques o Reventa */}
              {isPaymentViewMode ? (
                paymentPlanMode === 'pampa' ? (
                  <>
                    {/* Pampa 4 Cuotas */}
                    {isColVisible('precioCuota4') && (
                      <th
                        className="p-2 text-right border-r border-slate-200 bg-emerald-50 hover:bg-[#dcfce7] transition-colors select-none"
                        style={{ minWidth: 120 }}
                      >
                        <div className="flex items-center justify-between gap-1.5">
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
                            <span className="text-[8px] font-mono text-emerald-800 font-bold normal-case">
                              4 pagos
                            </span>
                          </button>
                          {onApplyFilter && (
                            <ExcelColumnFilter
                              columnKey="precioCuota4"
                              label="4 Cuotas"
                              allTires={allTires || tires}
                              filterState={filters?.['precioCuota4']}
                              isNumeric={true}
                              onApplyFilter={onApplyFilter}
                            />
                          )}
                        </div>
                      </th>
                    )}

                    {/* Pampa 20 Cuotas */}
                    {isColVisible('precioCuota20') && (
                      <th
                        className="p-2 text-right border-r border-slate-200 bg-emerald-50 hover:bg-[#dcfce7] transition-colors select-none"
                        style={{ minWidth: 120 }}
                      >
                        <div className="flex items-center justify-between gap-1.5">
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
                            <span className="text-[8px] font-mono text-emerald-800 font-bold normal-case">
                              20 pagos
                            </span>
                          </button>
                          {onApplyFilter && (
                            <ExcelColumnFilter
                              columnKey="precioCuota20"
                              label="20 Cuotas"
                              allTires={allTires || tires}
                              filterState={filters?.['precioCuota20']}
                              isNumeric={true}
                              onApplyFilter={onApplyFilter}
                            />
                          )}
                        </div>
                      </th>
                    )}
                  </>
                ) : paymentPlanMode === 'bna' ? (
                  <>
                    {[3, 6, 9, 12, 15, 18, 20].map((term) => (
                      <th
                        key={term}
                        className="p-2 text-right border-r border-slate-200 bg-[#f0f9ff] select-none"
                        style={{ minWidth: 105 }}
                      >
                        <div className="flex flex-col items-end">
                          <span className="text-[#0369a1] font-bold">BNA {term}c</span>
                          <span className="text-[8px] font-mono text-[#0284c7] font-bold normal-case">
                            cuota y total
                          </span>
                        </div>
                      </th>
                    ))}
                  </>
                ) : paymentPlanMode === 'cheques' ? (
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
                        style={{ minWidth: 100 }}
                      >
                        <div className="flex flex-col items-end">
                          <span className="text-[#5b21b6] font-bold">{col.k === '10P' ? '10 Pagos' : col.k === '12V' ? '12 Valores' : `Ch. ${col.k}`}</span>
                          <span className="text-[8px] font-mono text-[#6d28d9] font-bold normal-case">
                            {col.sub}
                          </span>
                        </div>
                      </th>
                    ))}
                  </>
                ) : (
                  <>
                    <th className="p-2 text-right border-r border-slate-200 bg-[#fefce8] select-none" style={{ minWidth: 112 }}>
                      <div className="flex flex-col items-end">
                        <span className="text-[#854d0e] font-bold">Mayorista</span>
                        <span className="text-[8px] font-mono text-[#a16207] font-bold normal-case">Reventa</span>
                      </div>
                    </th>
                    <th className="p-2 text-right border-r border-slate-200 bg-[#f8fafc] select-none" style={{ minWidth: 112 }}>
                      <div className="flex flex-col items-end">
                        <span className="text-[#333333] font-bold">Ref. c/IVA</span>
                        <span className="text-[8px] font-mono text-gray-500 font-bold normal-case">Base</span>
                      </div>
                    </th>
                    <th className="p-2 text-right border-r border-slate-200 bg-[#fff7ed] select-none" style={{ minWidth: 112 }}>
                      <div className="flex flex-col items-end">
                        <span className="text-[#9a3412] font-bold">Menonita 1</span>
                        <span className="text-[8px] font-mono text-[#c2410c] font-bold normal-case">Lista 1</span>
                      </div>
                    </th>
                    <th className="p-2 text-right border-r border-slate-200 bg-[#fff7ed] select-none" style={{ minWidth: 112 }}>
                      <div className="flex flex-col items-end">
                        <span className="text-[#9a3412] font-bold">Menonita 2</span>
                        <span className="text-[8px] font-mono text-[#c2410c] font-bold normal-case">Lista 2</span>
                      </div>
                    </th>
                  </>
                )
              ) : (
                /* Modo Stock: Desglose por Sucursales */
                <>
                  {/* Stock Local */}
                  {isColVisible('stockLocal') && (
                    <th
                      className="p-2 text-center border-r border-slate-200 bg-emerald-50 hover:bg-emerald-100/70 transition-colors select-none"
                      style={{ minWidth: 92 }}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <button
                          type="button"
                          onClick={() => handleSort('stockLocal')}
                          className="flex flex-col items-start font-bold text-xs text-left text-emerald-800 transition-colors cursor-pointer flex-1 truncate"
                          title="Clic para ordenar por Stock Local"
                        >
                          <div className="flex items-center gap-0.5">
                            <span>Local</span>
                            {renderSortIndicator('stockLocal')}
                          </div>
                        </button>
                        {onApplyFilter && (
                          <ExcelColumnFilter
                            columnKey="stockLocal"
                            label="Stock Local"
                            allTires={allTires || tires}
                            filterState={filters?.['stockLocal']}
                            isNumeric={true}
                            onApplyFilter={onApplyFilter}
                          />
                        )}
                      </div>
                    </th>
                  )}

                  {/* Stock Santa Rosa */}
                  {isColVisible('stockSantaRosa') && (
                    <th
                      className="p-2 text-center border-r border-slate-200 bg-sky-50 hover:bg-sky-100/70 transition-colors select-none"
                      style={{ minWidth: 92 }}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <button
                          type="button"
                          onClick={() => handleSort('stockSantaRosa')}
                          className="flex flex-col items-start font-bold text-xs text-left text-sky-800 transition-colors cursor-pointer flex-1 truncate"
                          title="Clic para ordenar por Stock Santa Rosa"
                        >
                          <div className="flex items-center gap-0.5">
                            <span>S. Rosa</span>
                            {renderSortIndicator('stockSantaRosa')}
                          </div>
                        </button>
                        {onApplyFilter && (
                          <ExcelColumnFilter
                            columnKey="stockSantaRosa"
                            label="Stock Santa Rosa"
                            allTires={allTires || tires}
                            filterState={filters?.['stockSantaRosa']}
                            isNumeric={true}
                            onApplyFilter={onApplyFilter}
                          />
                        )}
                      </div>
                    </th>
                  )}

                  {/* Stock América */}
                  {isColVisible('stockAmerica') && (
                    <th
                      className="p-2 text-center border-r border-slate-200 bg-amber-50 hover:bg-amber-100/70 transition-colors select-none"
                      style={{ minWidth: 92 }}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <button
                          type="button"
                          onClick={() => handleSort('stockAmerica')}
                          className="flex flex-col items-start font-bold text-xs text-left text-amber-800 transition-colors cursor-pointer flex-1 truncate"
                          title="Clic para ordenar por Stock América"
                        >
                          <div className="flex items-center gap-0.5">
                            <span>América</span>
                            {renderSortIndicator('stockAmerica')}
                          </div>
                        </button>
                        {onApplyFilter && (
                          <ExcelColumnFilter
                            columnKey="stockAmerica"
                            label="Stock América"
                            allTires={allTires || tires}
                            filterState={filters?.['stockAmerica']}
                            isNumeric={true}
                            onApplyFilter={onApplyFilter}
                          />
                        )}
                      </div>
                    </th>
                  )}
                </>
              )}

              {/* Acciones */}
              {isColVisible('acciones') && (
                <th className="p-2.5 text-center bg-slate-100 min-w-[116px] text-slate-700 font-bold text-xs">
                  <span>Acciones</span>
                </th>
              )}
            </tr>
          </thead>

          {/* Filas virtualizadas */}
          <tbody className="divide-y divide-slate-200 text-xs">
            {tires.length === 0 ? (
              <tr>
                <td colSpan={16} className="py-12 text-center text-gray-500">
                  <div className="max-w-md mx-auto space-y-2.5">
                    <p className="font-bold text-sm text-gray-700">No se encontraron neumáticos</p>
                    <p className="text-xs">
                      Probá cambiando el término de búsqueda, limpiando los filtros o sumando uno nuevo al inventario.
                    </p>
                    {onAddTire && (
                      <div className="pt-1">
                        <button
                          type="button"
                          onClick={onAddTire}
                          className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl shadow-xs cursor-pointer transition-colors"
                        >
                          <Plus className="w-4 h-4" />
                          <span>Agregar neumático</span>
                        </button>
                      </div>
                    )}
                  </div>
                </td>
              </tr>
            ) : (
              <>
                {paddingTop > 0 && (
                  <tr aria-hidden="true">
                    <td colSpan={16} style={{ height: `${paddingTop}px`, padding: 0, border: 0 }} />
                  </tr>
                )}
                {virtualRows.map((virtualRow) => {
                  const tire = tires[virtualRow.index];
                  if (!tire) return null;
                  const editingPrefix = `${tire.id}:`;
                  const editingBranch =
                    editingStockKey && editingStockKey.startsWith(editingPrefix)
                      ? (editingStockKey.slice(editingPrefix.length) as
                          | 'local'
                          | 'santaRosa'
                          | 'america'
                          | 'total')
                      : null;

                  return (
                    <TireTableRow
                      key={tire.id}
                      tire={tire}
                      index={virtualRow.index}
                      measureElement={rowVirtualizer.measureElement}
                      isSelected={selectedIdSet.has(tire.id)}
                      isPaymentViewMode={isPaymentViewMode}
                      paymentPlanMode={paymentPlanMode}
                      showMayoristaPrices={showMayoristaPrices}
                      visStock={isColVisible('stock')}
                      visMarca={isColVisible('marca')}
                      visModelo={isColVisible('modelo')}
                      visDimensiones={isColVisible('dimensiones')}
                      visPrecioContado={isColVisible('precioContado')}
                      visPrecioCuota4={isColVisible('precioCuota4')}
                      visPrecioCuota20={isColVisible('precioCuota20')}
                      visStockLocal={isColVisible('stockLocal')}
                      visStockSantaRosa={isColVisible('stockSantaRosa')}
                      visStockAmerica={isColVisible('stockAmerica')}
                      visAcciones={isColVisible('acciones')}
                      editingBranch={editingBranch}
                      tempStockValue={editingBranch ? tempStockValue : ''}
                      onTempStockValueChange={setTempStockValue}
                      onCancelEditStock={cancelEditBranchStock}
                      onCommitEditStock={commitEditBranchStock}
                      onStartEditStock={startEditBranchStock}
                      onStockDelta={handleStockDelta}
                      onToggleSelectTire={onToggleSelectTire}
                      onEditTire={onEditTire}
                      onDeleteTire={onDeleteTire}
                      onOpenFullQuote={onOpenFullQuote}
                    />
                  );
                })}
                {paddingBottom > 0 && (
                  <tr aria-hidden="true">
                    <td colSpan={16} style={{ height: `${paddingBottom}px`, padding: 0, border: 0 }} />
                  </tr>
                )}
              </>
            )}
          </tbody>
        </table>
      </div>

      {/* Desktop Table Footer */}
      <div className="bg-slate-50 border-t border-slate-200 px-3 py-2 flex items-center justify-between text-xs select-none flex-shrink-0 flex-nowrap overflow-hidden gap-2 w-full min-h-[44px]">
        <div className="flex items-center gap-2 text-slate-700 shrink-0 flex-nowrap min-w-0">
          <div className="font-medium text-slate-700 whitespace-nowrap text-xs">
            <span className="hidden xl:inline text-slate-500">Total visible: </span>
            <strong className="font-bold text-slate-900 tabular-nums">{tires.length}</strong>
            <span className="text-slate-500 hidden sm:inline ml-1">neumáticos</span>
          </div>
          {selectedTireIds.length > 0 && (
            <span className="bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-lg font-bold text-xs whitespace-nowrap shrink-0 tabular-nums">
              {selectedTireIds.length} sel.
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-nowrap">
          {onAddTire && (
            <button
              type="button"
              onClick={onAddTire}
              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shadow-xs"
              title="Agregar un nuevo neumático al inventario"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span>Sumar neumático</span>
            </button>
          )}

          <div className="relative">
            <button
              type="button"
              onClick={() => setShowColumnSettings(!showColumnSettings)}
              className={`px-2.5 py-1.5 text-xs font-bold rounded-xl flex items-center gap-1.5 border transition-colors cursor-pointer whitespace-nowrap ${
                showColumnSettings
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 hover:bg-slate-100 border-slate-300'
              }`}
              title="Configurar visibilidad de columnas"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden md:inline">Columnas</span>
            </button>

            {showColumnSettings && (
              <div className="absolute right-0 bottom-full mb-2 w-64 bg-white border border-slate-200 rounded-2xl shadow-xl p-3 z-50 animate-fadeIn divide-y divide-slate-100">
                <div className="flex items-center justify-between pb-2 mb-1">
                  <span className="font-bold text-xs text-slate-900">
                    Mostrar columnas
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowColumnSettings(false)}
                    className="text-slate-400 hover:text-slate-900 p-1 rounded-lg hover:bg-slate-100 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="space-y-1 max-h-64 overflow-y-auto py-1 text-xs">
                  {[
                    { key: 'stock', label: 'Stock Total' },
                    { key: 'marca', label: 'Marca' },
                    { key: 'modelo', label: 'Modelo' },
                    { key: 'dimensiones', label: 'Dimensión' },
                    { key: 'precioContado', label: 'Efectivo / Contado' },
                    { key: 'precioMayorista', label: 'Precio Mayorista' },
                    { key: 'precioCuota4', label: '4 Cuotas Pampa' },
                    { key: 'precioCuota20', label: '20 Cuotas Pampa' },
                    { key: 'stockLocal', label: 'Stock Local' },
                    { key: 'stockSantaRosa', label: 'Stock Santa Rosa' },
                    { key: 'stockAmerica', label: 'Stock América' },
                    { key: 'acciones', label: 'Acciones' },
                  ].map(({ key, label }) => {
                    const checked = isColVisible(key);
                    return (
                      <label
                        key={key}
                        className="flex items-center gap-2 p-1.5 rounded-lg hover:bg-slate-50 cursor-pointer select-none font-medium"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleColumnVisibility(key)}
                          className="rounded text-emerald-600 focus:ring-sky-500"
                        />
                        <span className="text-slate-800">{label}</span>
                      </label>
                    );
                  })}
                </div>

                {onExportExcel && (
                  <div className="pt-2 mt-1">
                    <button
                      type="button"
                      onClick={onExportExcel}
                      className="w-full py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Exportar lista a Excel</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
