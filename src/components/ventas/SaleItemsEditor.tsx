import React, { useMemo, useState } from 'react';
import {
  Calculator,
  Car,
  ChevronDown,
  Info,
  Minus,
  Package,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import type { PaymentMethodType, Tire } from '../../types';
import { formatCurrency } from '../../utils/formatters';
import { inferTireSegment } from '../../utils/tireSegment';
import {
  PAYMENT_LABEL_MAP,
  SaleItemDraft,
  getBranchStockForTire,
} from './salesUtils';

interface SaleItemsEditorProps {
  items: SaleItemDraft[];
  allTires: Tire[];
  paymentMethod: PaymentMethodType;
  estimateMissing: boolean;
  onToggleEstimateMissing: () => void;
  onResyncAllPrices: () => void;
  onAddTire: (tire: Tire, quantity?: number) => void;
  onUpdateQuantity: (lineId: string, quantity: number) => void;
  onUpdateUnitPrice: (lineId: string, price: number) => void;
  onResetLinePrice: (lineId: string) => void;
  onRemoveItem: (lineId: string) => void;
}

export const SaleItemsEditor: React.FC<SaleItemsEditorProps> = ({
  items,
  allTires,
  paymentMethod,
  estimateMissing,
  onToggleEstimateMissing,
  onResyncAllPrices,
  onAddTire,
  onUpdateQuantity,
  onUpdateUnitPrice,
  onResetLinePrice,
  onRemoveItem,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [onlyInStock, setOnlyInStock] = useState(false);
  const [showFiltersMenu, setShowFiltersMenu] = useState(false);
  const [showPriceMenu, setShowPriceMenu] = useState(false);
  const [dismissedNoticeKey, setDismissedNoticeKey] = useState<string | null>(null);

  const hasActiveFilters = onlyInStock;
  const hasManualPrice = items.some((it) => it.customPrice !== undefined);

  const catalogMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = allTires.filter((t) => {
      if (onlyInStock && getBranchStockForTire(t, 'total') <= 0) return false;
      if (!q) return false;
      const haystack =
        `${t.marca} ${t.modelo} ${t.dimensiones} ${t.rodado} ${t.categoria} ${t.codigo || ''}`.toLowerCase();
      return q.split(/\s+/).every((token) => haystack.includes(token));
    });
    return filtered.slice(0, 12);
  }, [allTires, searchQuery, onlyInStock]);

  // Track items whose price was auto-calculated or fell back to Contado because Excel lacked the payment plan
  const estimatedItems = useMemo(
    () => items.filter((it) => it.priceSource === 'estimate'),
    [items]
  );
  const fallbackItems = useMemo(
    () => items.filter((it) => it.priceSource === 'fallback'),
    [items]
  );

  const noticeSignature = `${paymentMethod}|${estimateMissing}|e:${estimatedItems.map((i) => i.tire.id).join(',')}|f:${fallbackItems.map((i) => i.tire.id).join(',')}`;
  const showPriceNotice =
    (estimatedItems.length > 0 || fallbackItems.length > 0) &&
    dismissedNoticeKey !== noticeSignature;

  const totalUnits = items.reduce((acc, it) => acc + Math.max(0, it.quantity), 0);

  return (
    <section className="bg-white border border-slate-200 rounded-xl p-3.5 sm:p-5 space-y-3.5 shadow-2xs">
      {/* Minimal Header with collapsible Price Options submenu */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-sky-50 text-sky-700 flex items-center justify-center shrink-0">
            <Package className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-slate-900 tracking-tight truncate">
              Neumáticos
            </h3>
            {items.length > 0 && (
              <p className="text-xs text-slate-500 tabular-nums">
                {items.length} {items.length === 1 ? 'modelo' : 'modelos'} · {totalUnits}{' '}
                {totalUnits === 1 ? 'unidad' : 'unidades'}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {hasManualPrice && (
            <button
              type="button"
              onClick={onResyncAllPrices}
              className="min-h-[34px] px-2.5 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
              title="Restaurar todos los precios según el medio de pago"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span className="hidden @sm:inline">Sincronizar</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowPriceMenu((v) => !v)}
            aria-expanded={showPriceMenu}
            className={`min-h-[34px] px-2.5 rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap ${
              showPriceMenu || !estimateMissing
                ? 'bg-amber-50 text-amber-800 border border-amber-200'
                : 'bg-slate-100 hover:bg-slate-200/70 text-slate-600'
            }`}
            title="Opciones de cálculo de precio"
          >
            <Calculator className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden @sm:inline">Precios</span>
            <ChevronDown
              className={`w-3.5 h-3.5 transition-transform ${showPriceMenu ? 'rotate-180' : ''}`}
            />
          </button>
        </div>
      </div>

      {/* Hidden-by-default Price Options Submenu */}
      {showPriceMenu && (
        <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 flex flex-wrap items-center justify-between gap-2.5 text-xs">
          <div className="min-w-0">
            <div className="font-semibold text-slate-800">
              Cálculo automático si falta en Excel
            </div>
            <div className="text-[11px] text-slate-500">
              {estimateMissing
                ? 'Activo: estima el importe según el plan y te avisa.'
                : 'Desactivado: usa solo valores exactos cargados en Excel.'}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onToggleEstimateMissing}
              className={`min-h-[32px] px-3 rounded-lg font-semibold text-xs cursor-pointer transition-colors whitespace-nowrap ${
                estimateMissing
                  ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                  : 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-100'
              }`}
            >
              {estimateMissing ? 'Activado' : 'Desactivado'}
            </button>

            {items.length > 0 && (
              <button
                type="button"
                onClick={onResyncAllPrices}
                className="min-h-[32px] px-2.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 font-semibold text-xs flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Recalcular</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Non-intrusive notice when requested payment price wasn't in Excel */}
      {showPriceNotice && (
        <div
          role="status"
          className="bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 flex items-start justify-between gap-2 text-xs text-amber-900"
        >
          <div className="flex items-start gap-2 min-w-0">
            <Info className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div className="space-y-0.5 leading-snug">
              {estimatedItems.length > 0 && (
                <p>
                  <strong>Precio calculado:</strong>{' '}
                  {PAYMENT_LABEL_MAP[paymentMethod]} no estaba en el Excel para{' '}
                  <strong>
                    {estimatedItems.length === 1
                      ? `${estimatedItems[0].tire.marca} ${estimatedItems[0].tire.dimensiones}`
                      : `${estimatedItems.length} neumáticos`}
                  </strong>
                  . Podés editarlo si hace falta.
                </p>
              )}
              {fallbackItems.length > 0 && (
                <p>
                  <strong>Sin dato en Excel:</strong>{' '}
                  {fallbackItems.length === 1
                    ? `${fallbackItems[0].tire.marca} ${fallbackItems[0].tire.dimensiones}`
                    : `${fallbackItems.length} neumáticos`}{' '}
                  muestran precio Contado.
                  {!estimateMissing && (
                    <button
                      type="button"
                      onClick={onToggleEstimateMissing}
                      className="ml-1.5 underline font-bold text-amber-800 hover:text-amber-950 cursor-pointer"
                    >
                      Activar cálculo
                    </button>
                  )}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setDismissedNoticeKey(noticeSignature)}
            className="min-w-[28px] min-h-[28px] flex items-center justify-center rounded-md text-amber-700 hover:bg-amber-100 cursor-pointer shrink-0"
            aria-label="Ocultar aviso"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Clean Search Bar + Collapsible Filters Submenu */}
      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar medida, marca o modelo para sumar..."
              className="w-full min-h-[42px] sm:min-h-[38px] bg-slate-50 focus:bg-white border border-slate-200 focus:border-sky-500 rounded-lg pl-9 pr-9 text-sm text-slate-900 placeholder:text-slate-400 outline-hidden transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-1 top-1/2 -translate-y-1/2 min-w-[34px] min-h-[34px] flex items-center justify-center text-slate-400 hover:text-slate-700 cursor-pointer"
                aria-label="Limpiar búsqueda"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setShowFiltersMenu((v) => !v)}
            aria-expanded={showFiltersMenu}
            className={`min-h-[42px] sm:min-h-[38px] px-3 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors shrink-0 whitespace-nowrap ${
              showFiltersMenu || hasActiveFilters
                ? 'bg-sky-50 border-sky-200 text-sky-700'
                : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span className="hidden @sm:inline">Filtros</span>
          </button>
        </div>

        {/* Hidden-by-default Search Filters Submenu */}
        {(showFiltersMenu || hasActiveFilters) && (
          <div className="flex flex-wrap items-center gap-2 bg-slate-50 border border-slate-200 rounded-lg p-2">
            <button
              type="button"
              onClick={() => setOnlyInStock((v) => !v)}
              className={`min-h-[32px] px-3 rounded-md text-xs font-semibold border cursor-pointer transition-colors whitespace-nowrap ${
                onlyInStock
                  ? 'bg-emerald-600 border-emerald-600 text-white'
                  : 'bg-white border-slate-200 text-slate-600 hover:text-slate-900'
              }`}
            >
              Solo con stock
            </button>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => setOnlyInStock(false)}
                className="ml-auto text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer px-1.5"
              >
                Limpiar
              </button>
            )}
          </div>
        )}

        {/* Search Dropdown Results */}
        {searchQuery.trim().length > 0 && (
          <div className="bg-white border border-slate-200 rounded-lg shadow-sm divide-y divide-slate-100 max-h-64 overflow-y-auto">
            {catalogMatches.length === 0 ? (
              <div className="p-4 text-center text-xs text-slate-500">
                Sin resultados para &ldquo;{searchQuery}&rdquo;.
              </div>
            ) : (
              catalogMatches.map((tire) => {
                const seg = inferTireSegment(tire);
                const totalStock = getBranchStockForTire(tire, 'total');

                return (
                  <div
                    key={tire.id}
                    className="p-2.5 flex flex-col @sm:flex-row @sm:items-center justify-between gap-2 hover:bg-sky-50/40 transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={`inline-flex items-center justify-center w-6 h-6 rounded-md shrink-0 ${
                            seg === 'camion'
                              ? 'bg-indigo-50 text-indigo-700'
                              : 'bg-sky-50 text-sky-700'
                          }`}
                          title={seg === 'camion' ? 'Camión' : 'Calle'}
                        >
                          {seg === 'camion' ? (
                            <Truck className="w-3.5 h-3.5" />
                          ) : (
                            <Car className="w-3.5 h-3.5" />
                          )}
                        </span>
                        <strong className="text-sm font-semibold text-slate-900 truncate">
                          {tire.marca} {tire.modelo}
                        </strong>
                        <span className="font-mono font-bold text-xs text-emerald-700 tabular-nums">
                          {tire.dimensiones}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-2.5 mt-0.5 pl-8 text-xs font-mono tabular-nums text-slate-500">
                        <span className="text-slate-700 font-semibold">
                          {formatCurrency(tire.precioContado)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={
                            totalStock > 0
                              ? 'text-emerald-700 font-semibold'
                              : 'text-rose-600 font-semibold'
                          }
                        >
                          {totalStock} disp.
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 @sm:flex items-center gap-1 shrink-0 pl-8 @sm:pl-0">
                      {[1, 2, 4].map((qty) => (
                        <button
                          key={qty}
                          type="button"
                          onClick={() => {
                            onAddTire(tire, qty);
                            setSearchQuery('');
                          }}
                          className={`min-h-[38px] sm:min-h-[32px] px-3 rounded-lg font-bold text-xs cursor-pointer transition-colors whitespace-nowrap ${
                            qty === 2
                              ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                              : 'bg-slate-100 hover:bg-slate-200 text-slate-800'
                          }`}
                        >
                          +{qty}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>

      {/* Cart Items List */}
      {items.length === 0 ? (
        <div className="rounded-xl bg-slate-50 border border-dashed border-slate-300 py-8 px-4 text-center space-y-1.5">
          <Package className="w-7 h-7 text-slate-400 mx-auto" />
          <p className="text-sm font-semibold text-slate-700">Todavía no agregaste neumáticos</p>
          <p className="text-xs text-slate-500">
            Buscá arriba o seleccionalos desde la lista de Stock.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
          {items.map((item) => {
            const totalStock = getBranchStockForTire(item.tire, 'total');
            const seg = inferTireSegment(item.tire);
            const subtotal = Math.round(item.quantity * item.unitPrice);

            const isCalculated =
              item.priceSource === 'estimate' || item.priceSource === 'fallback';
            const isManual = item.priceSource === 'manual';

            return (
              <div
                key={item.lineId}
                className="bg-white p-3.5 space-y-3 hover:bg-slate-50/50 transition-colors"
              >
                {/* Item Header Row */}
                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <div
                      className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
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
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-baseline gap-2 flex-wrap">
                        <span className="font-bold text-sm text-slate-900 leading-tight">
                          {item.tire.marca} {item.tire.modelo}
                        </span>
                        <span className="font-mono font-bold text-xs text-emerald-700 tabular-nums">
                          {item.tire.dimensiones}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500 mt-0.5 tabular-nums">
                        <span
                          className={
                            totalStock >= item.quantity
                              ? 'text-emerald-700 font-semibold'
                              : 'text-amber-700 font-semibold'
                          }
                        >
                          {totalStock} en stock
                        </span>
                        {item.tire.indice && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{item.tire.indice}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onRemoveItem(item.lineId)}
                    className="min-w-[36px] min-h-[36px] rounded-lg flex items-center justify-center text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer shrink-0 transition-colors"
                    title="Quitar neumático"
                    aria-label="Quitar neumático"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                {/* Controls Row: Quantity, Unit Price, Subtotal */}
                <div className="grid grid-cols-2 @md:grid-cols-12 gap-3 items-end">
                  {/* Quantity */}
                  <div className="col-span-1 @md:col-span-4">
                    <span className="block text-[11px] font-medium text-slate-500 mb-1">
                      Cantidad
                    </span>
                    <div className="flex items-stretch rounded-lg border border-slate-200 bg-slate-50 overflow-hidden">
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateQuantity(item.lineId, Math.max(1, item.quantity - 1))
                        }
                        className="min-w-[40px] sm:min-w-[34px] min-h-[40px] sm:min-h-[36px] flex items-center justify-center text-slate-700 hover:bg-slate-200/70 cursor-pointer transition-colors"
                        aria-label="Disminuir cantidad"
                      >
                        <Minus className="w-4 h-4" />
                      </button>
                      <input
                        type="number"
                        min={1}
                        step={1}
                        inputMode="numeric"
                        value={item.quantity}
                        onChange={(e) => {
                          const v = parseInt(e.target.value, 10);
                          if (!isNaN(v) && v >= 1) onUpdateQuantity(item.lineId, v);
                        }}
                        className="w-full min-w-0 text-center font-mono font-bold text-sm text-slate-900 tabular-nums outline-hidden bg-white"
                      />
                      <button
                        type="button"
                        onClick={() => onUpdateQuantity(item.lineId, item.quantity + 1)}
                        className="min-w-[40px] sm:min-w-[34px] min-h-[40px] sm:min-h-[36px] flex items-center justify-center text-slate-700 hover:bg-slate-200/70 cursor-pointer transition-colors"
                        aria-label="Aumentar cantidad"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Mobile Subtotal */}
                  <div className="col-span-1 @md:hidden text-right">
                    <span className="block text-[11px] font-medium text-slate-500 mb-1">
                      Subtotal
                    </span>
                    <div className="min-h-[40px] flex items-center justify-end font-mono font-bold text-base tabular-nums text-emerald-700">
                      {formatCurrency(subtotal)}
                    </div>
                  </div>

                  {/* Unit Price */}
                  <div className="col-span-2 @md:col-span-4">
                    <div className="flex items-center justify-between mb-1 gap-1">
                      <span className="text-[11px] font-medium text-slate-500 truncate">
                        Precio unit.
                        {isCalculated && (
                          <span className="ml-1 text-amber-700 font-semibold">
                            · {item.priceSource === 'estimate' ? 'Calculado' : 'Contado'}
                          </span>
                        )}
                        {isManual && (
                          <span className="ml-1 text-sky-700 font-semibold">· Manual</span>
                        )}
                      </span>
                      {item.customPrice !== undefined && (
                        <button
                          type="button"
                          onClick={() => onResetLinePrice(item.lineId)}
                          className="text-[11px] font-semibold text-sky-700 hover:underline cursor-pointer shrink-0"
                        >
                          Restaurar
                        </button>
                      )}
                    </div>
                    <div
                      className={`flex items-center rounded-lg border px-2.5 bg-white transition-colors ${
                        isCalculated
                          ? 'border-amber-300 bg-amber-50/40'
                          : isManual
                          ? 'border-sky-300 bg-sky-50/30'
                          : 'border-slate-200 focus-within:border-sky-500'
                      }`}
                    >
                      <span className="font-mono text-xs text-slate-400 mr-1">$</span>
                      <input
                        type="number"
                        min={0}
                        step={500}
                        inputMode="decimal"
                        value={item.unitPrice}
                        onChange={(e) => {
                          const v = parseFloat(e.target.value);
                          onUpdateUnitPrice(
                            item.lineId,
                            Number.isFinite(v) && v >= 0 ? v : 0
                          );
                        }}
                        className="w-full min-h-[40px] sm:min-h-[36px] font-mono font-semibold text-sm text-slate-900 tabular-nums outline-hidden bg-transparent"
                      />
                    </div>
                  </div>

                  {/* Desktop Subtotal */}
                  <div className="hidden @md:block @md:col-span-4 text-right">
                    <span className="block text-[11px] font-medium text-slate-500 mb-1">
                      Subtotal
                    </span>
                    <div className="min-h-[36px] flex items-center justify-end font-mono font-bold text-base tabular-nums text-emerald-700">
                      {formatCurrency(subtotal)}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
