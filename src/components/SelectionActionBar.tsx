import React from 'react';
import {
  Share2,
  FileText,
  ShoppingBag,
  X,
  Banknote,
  ArrowRight,
  Layers,
  Tag,
} from 'lucide-react';

interface SelectionActionBarProps {
  selectedCount: number;
  onShareWhatsApp: () => void;
  onMakePresupuesto: () => void;
  onRegisterSale: () => void;
  onDeselectAll: () => void;
  onOpenMediosDePago?: () => void;
  onOpenExcelManager?: () => void;
  onOpenStockManager?: () => void;
  isPaymentViewMode?: boolean;
  onTogglePaymentViewMode?: () => void;
  showMayoristaPrices?: boolean;
  onToggleMayoristaPrices?: () => void;
  onAddTire?: () => void;
  variant?: 'desktop-and-mobile' | 'desktop-only' | 'mobile-only';
}

export const SelectionActionBar: React.FC<SelectionActionBarProps> = ({
  selectedCount,
  onShareWhatsApp,
  onMakePresupuesto,
  onRegisterSale,
  onDeselectAll,
  onOpenMediosDePago,
  onOpenExcelManager,
  onOpenStockManager,
  isPaymentViewMode = false,
  onTogglePaymentViewMode,
  showMayoristaPrices = false,
  onToggleMayoristaPrices,
  onAddTire,
  variant = 'desktop-and-mobile',
}) => {
  void onAddTire;
  const showDesktop = variant !== 'mobile-only';
  const showMobile = variant !== 'desktop-only';
  const isFlowMobile = variant === 'mobile-only';

  return (
    <>
      {/* DESKTOP BAR */}
      {showDesktop && (
        <div className="hidden md:block w-full">
          {selectedCount > 0 ? (
            <div className="bg-slate-900 text-white p-2.5 sm:p-3 rounded-xl border border-slate-800 shadow-md space-y-2 animate-fadeIn w-full">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-800">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="min-w-[26px] h-6 px-1.5 rounded-lg bg-emerald-500 text-slate-950 flex items-center justify-center font-bold font-mono text-xs tabular-nums shrink-0">
                    {selectedCount}
                  </span>
                  <span className="font-bold text-sm text-white truncate">
                    {selectedCount === 1 ? '1 neumático elegido' : `${selectedCount} neumáticos elegidos`}
                  </span>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {onTogglePaymentViewMode && (
                    <button
                      type="button"
                      onClick={onTogglePaymentViewMode}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                        isPaymentViewMode
                          ? 'bg-amber-500 text-slate-950'
                          : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                      }`}
                    >
                      <Banknote className="w-3.5 h-3.5 shrink-0" />
                      <span>{isPaymentViewMode ? 'Ver stock' : 'Ver cuotas'}</span>
                    </button>
                  )}

                  {isPaymentViewMode && onToggleMayoristaPrices && (
                    <button
                      type="button"
                      onClick={onToggleMayoristaPrices}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                        showMayoristaPrices
                          ? 'bg-amber-400 text-slate-950'
                          : 'bg-slate-800 text-amber-200 hover:bg-slate-700'
                      }`}
                    >
                      <Tag className="w-3.5 h-3.5 shrink-0" />
                      <span>{showMayoristaPrices ? 'Mayorista ON' : 'Mayorista'}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={onDeselectAll}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-rose-600/90 text-slate-200 hover:text-white text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <X className="w-3.5 h-3.5 shrink-0" />
                    <span>Quitar</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={onShareWhatsApp}
                  className="min-h-[40px] px-3 rounded-xl bg-green-600 hover:bg-green-700 text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Share2 className="w-4 h-4 shrink-0" />
                  <span>WhatsApp</span>
                </button>

                <button
                  type="button"
                  onClick={onMakePresupuesto}
                  className="min-h-[40px] px-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <FileText className="w-4 h-4 shrink-0" />
                  <span>Presupuesto</span>
                </button>

                <button
                  type="button"
                  onClick={onRegisterSale}
                  className="min-h-[40px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <ShoppingBag className="w-4 h-4 shrink-0" />
                  <span>Vender</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-2 w-full animate-fadeIn">
              {/* Toggle Stock / Cuotas */}
              <button
                type="button"
                onClick={onTogglePaymentViewMode || onOpenMediosDePago}
                className={`p-2.5 rounded-xl flex items-center justify-between gap-2 transition-colors cursor-pointer text-left border shadow-2xs ${
                  isPaymentViewMode
                    ? 'bg-amber-50 border-amber-300 text-amber-950'
                    : 'bg-white hover:bg-slate-50 border-slate-200 text-slate-900'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                      isPaymentViewMode ? 'bg-amber-600 text-white' : 'bg-amber-100 text-amber-700'
                    }`}
                  >
                    {isPaymentViewMode ? <Layers className="w-4 h-4" /> : <Banknote className="w-4 h-4" />}
                  </div>
                  <div className="min-w-0">
                    <div className="font-bold text-xs sm:text-sm truncate">
                      {isPaymentViewMode ? 'Volver a Stock' : 'Ver Cuotas'}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">
                      {isPaymentViewMode ? 'Ver depósitos' : 'Contado y planes'}
                    </div>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
              </button>

              {/* Mayorista or Presupuestos */}
              {isPaymentViewMode ? (
                <button
                  type="button"
                  onClick={onToggleMayoristaPrices}
                  className={`p-2.5 rounded-xl flex items-center justify-between gap-2 transition-colors cursor-pointer text-left border shadow-2xs ${
                    showMayoristaPrices
                      ? 'bg-amber-600 border-amber-700 text-white'
                      : 'bg-white hover:bg-slate-50 border-slate-200 text-slate-900'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                        showMayoristaPrices ? 'bg-white/20 text-white' : 'bg-amber-100 text-amber-700'
                      }`}
                    >
                      <Tag className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="font-bold text-xs sm:text-sm truncate">
                        {showMayoristaPrices ? 'Mayorista visible' : 'Mostrar Mayorista'}
                      </div>
                      <div className={`text-[11px] truncate ${showMayoristaPrices ? 'text-amber-100' : 'text-slate-500'}`}>
                        Precios de reventa
                      </div>
                    </div>
                  </div>
                  <span className={`text-[11px] font-bold px-2 py-0.5 rounded-md ${showMayoristaPrices ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'}`}>
                    {showMayoristaPrices ? 'ON' : 'OFF'}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onOpenExcelManager || onMakePresupuesto}
                  className="p-2.5 rounded-xl bg-white hover:bg-indigo-50/60 border border-slate-200 hover:border-indigo-300 text-slate-900 flex items-center justify-between gap-2 transition-colors cursor-pointer text-left shadow-2xs"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-lg bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
                      <FileText className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="font-bold text-xs sm:text-sm truncate">Presupuestos</div>
                      <div className="text-[11px] text-slate-500 truncate">Armar PDF o A5</div>
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-indigo-500 shrink-0" />
                </button>
              )}

              {/* Vender */}
              <button
                type="button"
                onClick={onOpenStockManager || onRegisterSale}
                className="p-2.5 rounded-xl bg-white hover:bg-emerald-50/70 border border-slate-200 hover:border-emerald-300 text-slate-900 flex items-center justify-between gap-2 transition-colors cursor-pointer text-left shadow-2xs"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                    <ShoppingBag className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-bold text-xs sm:text-sm truncate">Vender y Caja</div>
                    <div className="text-[11px] text-slate-500 truncate">Cobrar y descontar</div>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-emerald-600 shrink-0" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* MOBILE SELECTION DOCK */}
      {showMobile && selectedCount > 0 && (
        <div
          className={`md:hidden ${
            isFlowMobile ? 'shrink-0 w-full z-30' : 'fixed bottom-0 inset-x-0 z-40'
          } bg-slate-900 text-white border-t border-slate-800 px-2.5 py-2.5 pb-safe shadow-[0_-6px_20px_rgba(15,23,42,0.2)] animate-slideUp`}
        >
          <div className="flex items-center justify-between gap-2 mb-2 min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <span className="min-w-[26px] h-6 px-1.5 rounded-lg bg-emerald-500 text-slate-950 flex items-center justify-center font-bold text-xs shrink-0 tabular-nums">
                {selectedCount}
              </span>
              <span className="font-bold text-sm text-white truncate">
                {selectedCount === 1 ? '1 elegido' : `${selectedCount} elegidos`}
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {onTogglePaymentViewMode && (
                <button
                  type="button"
                  onClick={onTogglePaymentViewMode}
                  className={`min-h-[38px] px-2.5 rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                    isPaymentViewMode
                      ? 'bg-amber-500 text-slate-950'
                      : 'bg-slate-800 text-slate-200'
                  }`}
                >
                  {isPaymentViewMode ? <Layers className="w-3.5 h-3.5 shrink-0" /> : <Banknote className="w-3.5 h-3.5 shrink-0" />}
                  <span>{isPaymentViewMode ? 'Stock' : 'Cuotas'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={onDeselectAll}
                className="min-h-[38px] px-2.5 rounded-lg bg-slate-800 text-slate-200 text-xs font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <X className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                <span>Quitar</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={onShareWhatsApp}
              className="min-h-[46px] min-w-0 px-2 rounded-xl bg-green-600 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Share2 className="w-4 h-4 shrink-0" />
              <span className="truncate">WhatsApp</span>
            </button>

            <button
              type="button"
              onClick={onMakePresupuesto}
              className="min-h-[46px] min-w-0 px-2 rounded-xl bg-indigo-600 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <FileText className="w-4 h-4 shrink-0" />
              <span className="truncate">Presup.</span>
            </button>

            <button
              type="button"
              onClick={onRegisterSale}
              className="min-h-[46px] min-w-0 px-2 rounded-xl bg-emerald-600 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <ShoppingBag className="w-4 h-4 shrink-0" />
              <span className="truncate">Vender</span>
            </button>
          </div>
        </div>
      )}
    </>
  );
};
