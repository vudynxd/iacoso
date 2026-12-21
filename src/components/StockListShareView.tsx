import React from 'react';
import { Tire } from '../types';
import { formatCurrency, getBrandBadgeClass } from '../utils/formatters';
import { ResolvedTirePricing } from '../utils/tirePricing';

interface StockListShareViewProps {
  tires: Tire[];
  pricingById?: Record<string, ResolvedTirePricing>;
  isMayorista?: boolean;
  forwardedRef?: React.Ref<HTMLDivElement>;
}

export const StockListShareView: React.FC<StockListShareViewProps> = ({
  tires,
  pricingById,
  isMayorista = false,
  forwardedRef,
}) => {
  return (
    <div
      ref={forwardedRef}
      data-keep-light="true"
      className="w-[420px] bg-slate-100 p-3 space-y-2.5 text-slate-900 font-sans"
    >
      {tires.map((tire) => {
        const stockLoc = tire.stockLocal !== undefined ? tire.stockLocal : 0;
        const stockSR = tire.stockSantaRosa !== undefined ? tire.stockSantaRosa : 0;
        const stockAm = tire.stockAmerica !== undefined ? tire.stockAmerica : 0;
        const totalStock =
          tire.stock !== undefined ? tire.stock : stockLoc + stockSR + stockAm;

        const resolvedContado = pricingById?.[tire.id]?.contado;
        const unitPrice =
          resolvedContado !== undefined && resolvedContado > 0
            ? resolvedContado
            : tire.precioContado;

        const stockBranches = [
          {
            key: 'local',
            label: 'Local',
            value: stockLoc,
            bgClass: 'bg-emerald-50 border-emerald-200 text-emerald-800',
            lblClass: 'text-emerald-700',
          },
          {
            key: 'santaRosa',
            label: 'S. Rosa',
            value: stockSR,
            bgClass: 'bg-sky-50 border-sky-200 text-sky-800',
            lblClass: 'text-sky-700',
          },
          {
            key: 'america',
            label: 'América',
            value: stockAm,
            bgClass: 'bg-amber-50 border-amber-200 text-amber-800',
            lblClass: 'text-amber-700',
          },
          {
            key: 'total',
            label: 'Total',
            value: totalStock,
            bgClass:
              totalStock > 0
                ? 'bg-slate-900 border-slate-900 text-emerald-300'
                : 'bg-rose-50 border-rose-200 text-rose-700',
            lblClass: totalStock > 0 ? 'text-slate-300' : 'text-rose-600',
          },
        ] as const;

        return (
          <div
            key={tire.id}
            className="bg-white border border-slate-200 rounded-2xl p-3.5 shadow-2xs space-y-2.5"
          >
            {/* Fila superior: Medida, marca, modelo + precio contado */}
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-baseline gap-2 flex-wrap">
                  <span className="font-mono text-lg font-black text-slate-900 tracking-tight leading-tight tabular-nums">
                    {tire.dimensiones}
                  </span>
                  {tire.indice && (
                    <span className="font-mono text-xs font-semibold text-slate-500">
                      {tire.indice}
                    </span>
                  )}
                  {(tire.extendedPrices?.traccion || tire.extendedPrices?.tecno) && (
                    <span className="text-xs font-medium text-slate-500">
                      ·{' '}
                      {[tire.extendedPrices?.traccion, tire.extendedPrices?.tecno]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <span
                    className={`px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide rounded-lg flex-shrink-0 border ${getBrandBadgeClass(
                      tire.marca
                    )}`}
                  >
                    {tire.marca}
                  </span>
                  <span className="font-semibold text-sm text-slate-800 leading-snug break-words">
                    {tire.modelo}
                  </span>
                </div>
              </div>

              <div className="text-right shrink-0">
                <span className="text-[11px] text-slate-500 font-semibold leading-none block">
                  {isMayorista ? 'Mayorista' : 'Contado'}
                </span>
                <span className="font-mono font-black text-lg text-emerald-700 tracking-tight leading-tight tabular-nums mt-0.5 block">
                  {formatCurrency(unitPrice)}
                </span>
              </div>
            </div>

            {/* 4 columnas: Local | S. Rosa | América | Total */}
            <div className="grid grid-cols-4 gap-1.5 font-mono">
              {stockBranches.map((b) => (
                <div
                  key={b.key}
                  className={`${b.bgClass} border px-1.5 py-2 flex flex-col items-center justify-center rounded-xl min-h-[58px]`}
                >
                  <span
                    className={`text-[11px] font-sans font-bold leading-none mb-1 whitespace-nowrap ${b.lblClass}`}
                  >
                    {b.label}
                  </span>
                  <span className="w-full h-7 flex items-center justify-center font-black font-mono text-base tabular-nums">
                    {b.value}
                  </span>
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
};
