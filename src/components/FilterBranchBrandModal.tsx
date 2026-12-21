import React from 'react';
import { X, Store, Check, Disc, RotateCcw, Package, ArrowUpDown, Tag } from 'lucide-react';
import { Tire, StockBranch, StockStatusFilter, SortState, ColumnKey } from '../types';
import { getBrandBadgeClass } from '../utils/formatters';

interface FilterBranchBrandModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeBranchFilter: StockBranch;
  onFilterBranch: (branch: StockBranch) => void;
  activeBrandFilter: string | null;
  onFilterBrand: (brand: string | null) => void;
  stockStatusFilter?: StockStatusFilter;
  onFilterStockStatus?: (status: StockStatusFilter) => void;
  sortState?: SortState;
  onApplySort?: (key: ColumnKey, direction: 'asc' | 'desc') => void;
  onClearSort?: () => void;
  isPaymentViewMode?: boolean;
  showMayoristaPrices?: boolean;
  onToggleMayoristaPrices?: () => void;
  existingBrands: string[];
  tires: Tire[];
}

export const FilterBranchBrandModal: React.FC<FilterBranchBrandModalProps> = ({
  isOpen,
  onClose,
  activeBranchFilter,
  onFilterBranch,
  activeBrandFilter,
  onFilterBrand,
  stockStatusFilter = 'all',
  onFilterStockStatus,
  sortState,
  onApplySort,
  onClearSort,
  isPaymentViewMode = false,
  showMayoristaPrices = false,
  onToggleMayoristaPrices,
  existingBrands,
  tires,
}) => {
  if (!isOpen) return null;

  const totalLocal = tires.filter((t) => (t.stockLocal || 0) > 0).length;
  const totalSR = tires.filter((t) => (t.stockSantaRosa || 0) > 0).length;
  const totalAm = tires.filter((t) => (t.stockAmerica || 0) > 0).length;
  const inStockCount = tires.filter((t) => {
    const total = t.stock ?? ((t.stockLocal || 0) + (t.stockSantaRosa || 0) + (t.stockAmerica || 0));
    return total > 0;
  }).length;
  const outOfStockCount = Math.max(0, tires.length - inStockCount);

  const currentSortValue =
    sortState?.key && sortState?.direction ? `${sortState.key}:${sortState.direction}` : '';

  const hasActiveFilters =
    activeBranchFilter !== 'all' ||
    activeBrandFilter !== null ||
    stockStatusFilter !== 'all' ||
    Boolean(currentSortValue);

  const handleReset = () => {
    onFilterBranch('all');
    onFilterBrand(null);
    if (onFilterStockStatus) onFilterStockStatus('all');
    if (onClearSort) onClearSort();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/60 backdrop-blur-xs animate-fadeIn"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-slate-100 border-t-2 sm:border-2 border-slate-300 shadow-2xl flex flex-col max-h-[90dvh] rounded-t-2xl sm:rounded-2xl overflow-hidden animate-slideUp"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between flex-shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <Store className="w-5 h-5 text-emerald-300 shrink-0" />
            <div className="min-w-0">
              <h3 className="font-black text-sm uppercase tracking-wide truncate">
                Filtros de Catálogo
              </h3>
              <p className="text-[11px] text-gray-300 truncate">
                Sucursal, disponibilidad de stock y marca
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar filtros"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center text-gray-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-4 overflow-y-auto space-y-5 flex-1 text-[#111111]">
          {/* Section 0: Stock Status */}
          {onFilterStockStatus && (
            <div className="space-y-2">
              <span className="text-xs font-black uppercase tracking-wider text-[#333333] flex items-center gap-1.5">
                <Package className="w-4 h-4 text-slate-900" />
                <span>1. Disponibilidad</span>
              </span>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => onFilterStockStatus('all')}
                  className={`min-h-[44px] px-2.5 py-2 border text-center transition-all cursor-pointer flex flex-col items-center justify-center ${
                    stockStatusFilter === 'all'
                      ? 'bg-slate-900 text-white border-slate-300 ring-2 ring-emerald-400'
                      : 'bg-white hover:bg-[#eceae3] text-[#222222] border-slate-200'
                  }`}
                >
                  <span className="font-bold text-xs">Todos</span>
                  <span className={`text-[10px] font-mono ${stockStatusFilter === 'all' ? 'text-gray-300' : 'text-gray-500'}`}>
                    {tires.length}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => onFilterStockStatus('in_stock')}
                  className={`min-h-[44px] px-2.5 py-2 border text-center transition-all cursor-pointer flex flex-col items-center justify-center ${
                    stockStatusFilter === 'in_stock'
                      ? 'bg-emerald-600 text-white border-emerald-600 ring-2 ring-[#86efac]'
                      : 'bg-emerald-50 hover:bg-[#dcfce7] text-emerald-700 border-emerald-300'
                  }`}
                >
                  <span className="font-bold text-xs">Con Stock</span>
                  <span className={`text-[10px] font-mono ${stockStatusFilter === 'in_stock' ? 'text-emerald-100' : 'text-emerald-800'}`}>
                    {inStockCount}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => onFilterStockStatus('out_of_stock')}
                  className={`min-h-[44px] px-2.5 py-2 border text-center transition-all cursor-pointer flex flex-col items-center justify-center ${
                    stockStatusFilter === 'out_of_stock'
                      ? 'bg-[#b91c1c] text-white border-[#b91c1c] ring-2 ring-[#fca5a5]'
                      : 'bg-[#fef2f2] hover:bg-[#fee2e2] text-[#991b1b] border-[#fecaca]'
                  }`}
                >
                  <span className="font-bold text-xs">Sin Stock</span>
                  <span className={`text-[10px] font-mono ${stockStatusFilter === 'out_of_stock' ? 'text-red-100' : 'text-[#991b1b]'}`}>
                    {outOfStockCount}
                  </span>
                </button>
              </div>
            </div>
          )}

          {/* Section: Sort & Wholesale Toggle */}
          {(onApplySort || (isPaymentViewMode && onToggleMayoristaPrices)) && (
            <div className="space-y-2">
              <span className="text-xs font-black uppercase tracking-wider text-[#333333] flex items-center gap-1.5">
                <ArrowUpDown className="w-4 h-4 text-slate-900" />
                <span>Orden y Precios</span>
              </span>
              <div className={`grid ${isPaymentViewMode && onToggleMayoristaPrices && onApplySort ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'} gap-2`}>
                {onApplySort && (
                  <select
                    aria-label="Ordenar resultados"
                    value={currentSortValue}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (!val) {
                        onClearSort?.();
                        return;
                      }
                      const [key, dir] = val.split(':') as [ColumnKey, 'asc' | 'desc'];
                      onApplySort(key, dir);
                    }}
                    className="min-h-[44px] w-full px-3 bg-white border border-slate-200 text-base sm:text-xs font-bold text-[#111111] cursor-pointer focus:outline-none focus:border-slate-300"
                  >
                    <option value="">Orden: Defecto del catálogo</option>
                    <option value="precioContado:asc">Menor precio contado</option>
                    <option value="precioContado:desc">Mayor precio contado</option>
                    <option value="stock:desc">Mayor stock disponible</option>
                    <option value="marca:asc">Marca (A - Z)</option>
                    <option value="dimensiones:asc">Medida (A - Z)</option>
                  </select>
                )}

                {isPaymentViewMode && onToggleMayoristaPrices && (
                  <button
                    type="button"
                    onClick={onToggleMayoristaPrices}
                    className={`min-h-[44px] px-3 border text-xs font-black uppercase tracking-wide flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                      showMayoristaPrices
                        ? 'bg-[#ca8a04] text-white border-[#eab308]'
                        : 'bg-[#fefce8] text-[#854d0e] border-[#ca8a04]'
                    }`}
                  >
                    <span className="flex items-center gap-1.5">
                      <Tag className="w-4 h-4 shrink-0" />
                      <span>Precio Mayorista</span>
                    </span>
                    <span className="font-mono text-[11px]">{showMayoristaPrices ? 'ON' : 'OFF'}</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Section 1: Branch */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-black uppercase tracking-wider text-[#333333] flex items-center gap-1.5">
                <Store className="w-4 h-4 text-slate-900" />
                <span>{onFilterStockStatus ? '2.' : '1.'} Sucursal / Depósito</span>
              </span>
              <span className="text-[11px] text-[#666666] truncate">
                {activeBranchFilter === 'all'
                  ? 'Todas'
                  : activeBranchFilter === 'local'
                  ? 'Local'
                  : activeBranchFilter === 'santaRosa'
                  ? 'Santa Rosa'
                  : 'América'}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {/* All */}
              <button
                type="button"
                onClick={() => onFilterBranch('all')}
                className={`min-h-[52px] p-3 text-left border transition-all cursor-pointer flex items-center justify-between gap-1 ${
                  activeBranchFilter === 'all'
                    ? 'bg-slate-900 text-white border-slate-300 ring-2 ring-emerald-400'
                    : 'bg-white hover:bg-[#eceae3] text-[#222222] border-slate-200'
                }`}
              >
                <div className="min-w-0">
                  <div className="font-bold text-xs truncate">Todas</div>
                  <div className={`text-[10px] truncate ${activeBranchFilter === 'all' ? 'text-gray-300' : 'text-[#666666]'}`}>
                    Catálogo completo
                  </div>
                </div>
                <span className={`text-xs font-mono font-bold px-1.5 py-0.5 shrink-0 ${
                  activeBranchFilter === 'all' ? 'bg-white/20' : 'bg-slate-200'
                }`}>
                  {tires.length}
                </span>
              </button>

              {/* Local */}
              <button
                type="button"
                onClick={() => onFilterBranch('local')}
                className={`min-h-[52px] p-3 text-left border transition-all cursor-pointer flex items-center justify-between gap-1 ${
                  activeBranchFilter === 'local'
                    ? 'bg-[#065f46] text-white border-[#065f46] ring-2 ring-[#10b981]'
                    : 'bg-emerald-50 hover:bg-[#d1fae5] text-emerald-800 border-emerald-200'
                }`}
              >
                <div className="min-w-0">
                  <div className="font-bold text-xs flex items-center gap-1">
                    <span className="truncate">Local</span>
                  </div>
                  <div className={`text-[10px] truncate ${activeBranchFilter === 'local' ? 'text-gray-200' : 'text-[#047857]'}`}>
                    Casa Central
                  </div>
                </div>
                <span className={`text-xs font-mono font-bold px-1.5 py-0.5 shrink-0 ${
                  activeBranchFilter === 'local' ? 'bg-white/20' : 'bg-[#d1fae5]'
                }`}>
                  {totalLocal}
                </span>
              </button>

              {/* Santa Rosa */}
              <button
                type="button"
                onClick={() => onFilterBranch('santaRosa')}
                className={`min-h-[52px] p-3 text-left border transition-all cursor-pointer flex items-center justify-between gap-1 ${
                  activeBranchFilter === 'santaRosa'
                    ? 'bg-[#0369a1] text-white border-[#0369a1] ring-2 ring-[#0284c7]'
                    : 'bg-[#f0f9ff] hover:bg-[#e0f2fe] text-[#0369a1] border-[#bae6fd]'
                }`}
              >
                <div className="min-w-0">
                  <div className="font-bold text-xs flex items-center gap-1">
                    <span className="truncate">Santa Rosa</span>
                  </div>
                  <div className={`text-[10px] truncate ${activeBranchFilter === 'santaRosa' ? 'text-gray-200' : 'text-[#0284c7]'}`}>
                    La Pampa
                  </div>
                </div>
                <span className={`text-xs font-mono font-bold px-1.5 py-0.5 shrink-0 ${
                  activeBranchFilter === 'santaRosa' ? 'bg-white/20' : 'bg-[#e0f2fe]'
                }`}>
                  {totalSR}
                </span>
              </button>

              {/* América */}
              <button
                type="button"
                onClick={() => onFilterBranch('america')}
                className={`min-h-[52px] p-3 text-left border transition-all cursor-pointer flex items-center justify-between gap-1 ${
                  activeBranchFilter === 'america'
                    ? 'bg-[#92400e] text-white border-[#92400e] ring-2 ring-[#d97706]'
                    : 'bg-[#fffbeb] hover:bg-[#fef3c7] text-[#92400e] border-[#fde68a]'
                }`}
              >
                <div className="min-w-0">
                  <div className="font-bold text-xs flex items-center gap-1">
                    <span className="truncate">América</span>
                  </div>
                  <div className={`text-[10px] truncate ${activeBranchFilter === 'america' ? 'text-gray-200' : 'text-[#b45309]'}`}>
                    Bs. As.
                  </div>
                </div>
                <span className={`text-xs font-mono font-bold px-1.5 py-0.5 shrink-0 ${
                  activeBranchFilter === 'america' ? 'bg-white/20' : 'bg-[#fef3c7]'
                }`}>
                  {totalAm}
                </span>
              </button>
            </div>
          </div>

          {/* Section 2: Brand */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-black uppercase tracking-wider text-[#333333] flex items-center gap-1.5">
                <Disc className="w-4 h-4 text-slate-900" />
                <span>{onFilterStockStatus ? '3.' : '2.'} Marca de Neumático</span>
              </span>
              <span className="text-[11px] text-[#666666] truncate">
                {activeBrandFilter ? `Marca: ${activeBrandFilter}` : 'Todas las marcas'}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {/* All brands */}
              <button
                type="button"
                onClick={() => onFilterBrand(null)}
                className={`min-h-[44px] p-2.5 text-center border font-bold text-xs transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                  activeBrandFilter === null
                    ? 'bg-slate-900 text-white border-slate-300 ring-2 ring-emerald-400'
                    : 'bg-white hover:bg-[#eceae3] text-[#333333] border-slate-200'
                }`}
              >
                <span>Todas</span>
                <span className={`text-[10px] font-mono px-1 py-0.5 ${
                  activeBrandFilter === null ? 'bg-white/20' : 'bg-slate-200'
                }`}>
                  {tires.length}
                </span>
              </button>

              {/* Brand list */}
              {existingBrands.map((brand) => {
                const count = tires.filter(
                  (t) => t.marca && t.marca.trim().toUpperCase() === brand.trim().toUpperCase()
                ).length;
                const isSelected = activeBrandFilter?.toUpperCase() === brand.toUpperCase();

                return (
                  <button
                    key={brand}
                    type="button"
                    onClick={() => onFilterBrand(isSelected ? null : brand)}
                    className={`min-h-[44px] p-2.5 text-left border font-bold text-xs uppercase transition-all cursor-pointer flex items-center justify-between gap-1.5 ${
                      isSelected
                        ? 'bg-slate-900 text-white border-slate-300 ring-2 ring-emerald-400'
                        : 'bg-white hover:bg-[#eceae3] text-[#333333] border-slate-200'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 min-w-0 truncate">
                      <span className={`w-2.5 h-2.5 shrink-0 border ${getBrandBadgeClass(brand)}`} />
                      <span className="truncate">{brand}</span>
                    </div>
                    <span className={`text-[10px] font-mono px-1 py-0.5 flex-shrink-0 ${
                      isSelected ? 'bg-white/20' : 'bg-slate-200'
                    }`}>
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] bg-slate-200 border-t border-slate-200 flex items-center justify-between gap-2 flex-shrink-0">
          {hasActiveFilters ? (
            <button
              type="button"
              onClick={handleReset}
              className="min-h-[44px] px-3.5 bg-white hover:bg-slate-100 text-[#b91c1c] border border-slate-200 font-bold text-xs flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Limpiar</span>
            </button>
          ) : (
            <div className="text-xs text-[#666666]">Sin filtros activos</div>
          )}

          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-5 bg-slate-900 hover:bg-[#204022] text-white font-bold text-xs uppercase tracking-wider flex items-center gap-1.5 cursor-pointer transition-colors shadow-xs ml-auto whitespace-nowrap"
          >
            <Check className="w-4 h-4 text-emerald-300" />
            <span>Aplicar y Ver</span>
          </button>
        </div>
      </div>
    </div>
  );
};
