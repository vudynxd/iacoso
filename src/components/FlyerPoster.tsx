import React from 'react';
import { MapPin, Phone } from 'lucide-react';
import { Tire } from '../types';
import { formatCurrency, getBrandBadgeStyle } from '../utils/formatters';
import { COMPANY_INFO } from '../data/companyInfo';
import { CottaLogo, CottaBrandStrip } from './CottaLogo';
import { formatBNACuotasLabel } from '../utils/bnaCalculator';
import { resolveTirePricing } from '../utils/tirePricing';

interface FlyerPosterProps {
  tires: Tire[];
  chunkIndex?: number;
  totalChunks?: number;
  totalSelectedCount?: number;
  showContado: boolean;
  showCuotasPampa?: boolean;
  showCuotasBNA?: boolean;
  selectedBNACuotas?: number[];
  showCheques?: boolean;
  showMenonita?: boolean;
  isMayorista?: boolean;
  estimateMissing?: boolean;
  customPrices?: Record<string, number>;
  isCompact: boolean;
  id?: string;
  forwardedRef?: React.Ref<HTMLDivElement>;
  scale?: number;
}

export const FlyerPoster: React.FC<FlyerPosterProps> = ({
  tires,
  chunkIndex = 0,
  totalChunks = 1,
  showContado,
  showCuotasPampa = true,
  showCuotasBNA = false,
  selectedBNACuotas = [3, 6, 12],
  showCheques = false,
  showMenonita = false,
  isMayorista = false,
  estimateMissing = false,
  customPrices = {},
  isCompact,
  id,
  forwardedRef,
}: FlyerPosterProps) => {
  const activeBNACuotas = selectedBNACuotas.length > 0 ? selectedBNACuotas : [3, 6, 12];

  const resolvedList = tires.map((tire) => {
    const custom = customPrices[tire.id];
    const base = resolveTirePricing(tire, { estimateMissing });
    const unitContado =
      custom !== undefined && custom > 0
        ? custom
        : isMayorista
        ? (base.mayorista?.total || tire.precioContado)
        : tire.precioContado;

    const pricing = resolveTirePricing(tire, {
      customContado: unitContado !== tire.precioContado ? unitContado : undefined,
      estimateMissing,
    });

    return { tire, pricing, unitContado };
  });

  const hasAnyPampa = resolvedList.some(({ pricing }) => Boolean(pricing.pampa4 || pricing.pampa20));
  const hasAnyCamion = resolvedList.some(({ pricing }) => pricing.segment === 'camion');
  const hasAnyCamionInstallments = resolvedList.some(({ pricing }) => Boolean(pricing.cheque10 || pricing.cheque12));

  return (
    <div
      ref={forwardedRef}
      id={id}
      data-keep-light="true"
      className={`w-[420px] max-w-full bg-white text-[#111111] ${
        isCompact ? 'p-4' : 'p-5'
      } flex flex-col justify-between font-sans select-none border-4 border-[#111111] shadow-xl`}
      style={{ boxSizing: 'border-box' }}
    >
      {/* Header - Authentic Cotta Neumáticos Business Card */}
      <div
        className={`${
          isCompact ? 'space-y-2 pb-2.5' : 'space-y-3 pb-3'
        } border-b-2 border-[#111111]`}
      >
        <div className="flex items-center justify-between">
          <CottaLogo size="md" variant="dark" showSubtitle={true} />
          <div className="text-right">
            <div className="flex items-center gap-1 justify-end">
              {totalChunks > 1 && (
                <span className="bg-[#b91c1c] text-white px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider">
                  Parte {chunkIndex + 1}/{totalChunks}
                </span>
              )}
              <span className="bg-[#111111] text-white px-2 py-0.5 text-[9px] font-black uppercase tracking-wider block">
                Stock Disponible
              </span>
            </div>
            <span className="text-[10px] text-[#14532d] font-black mt-0.5 block">
              {hasAnyCamion ? 'Calle y Línea Pesada' : 'Exclusivo Banco Pampa'}
            </span>
          </div>
        </div>

        {/* Partner Brands Strip from Business Card */}
        <CottaBrandStrip theme="light" />

        {/* Banco Pampa Exclusivity Banner */}
        {showCuotasPampa && !isMayorista && hasAnyPampa && (
          <div className="bg-[#14532d] text-white px-2.5 py-1.5 flex items-center justify-between">
            <span className="font-black text-[10px] uppercase tracking-wider">
              4 y 20 Cuotas Fijas Exclusivas
            </span>
            <span className="font-black text-[10px] bg-[#22c55e] text-[#052e16] px-1.5 py-0.5 uppercase tracking-wide">
              Banco Pampa
            </span>
          </div>
        )}

        {/* BNA Banner */}
        {showCuotasBNA && !isMayorista && (
          <div className="bg-[#065f46] text-white px-2.5 py-1 flex items-center justify-between mt-1">
            <span className="font-black text-[10px] uppercase tracking-wider">
              {formatBNACuotasLabel(activeBNACuotas)} Banco Nación
            </span>
            <span className="font-black text-[10px] bg-[#34d399] text-[#064e3b] px-1.5 py-0.5 uppercase tracking-wide">
              BNA
            </span>
          </div>
        )}

        {/* Cheques Banner */}
        {showCheques && (
          <div className="bg-[#0369a1] text-white px-2.5 py-1 flex items-center justify-between mt-1">
            <span className="font-black text-[10px] uppercase tracking-wider">
              {hasAnyCamionInstallments
                ? 'Cheques a Plazo, 10 Pagos y 12 Valores'
                : 'Valores y Cheques a Plazo Vigentes'}
            </span>
            <span className="font-black text-[10px] bg-[#7dd3fc] text-[#0c4a6e] px-1.5 py-0.5 uppercase tracking-wide">
              Cheques
            </span>
          </div>
        )}

        {/* Menonita Banner */}
        {showMenonita && (
          <div className="bg-[#92400e] text-white px-2.5 py-1 flex items-center justify-between mt-1">
            <span className="font-black text-[10px] uppercase tracking-wider">
              Condición Especial Pago Menonita
            </span>
            <span className="font-black text-[10px] bg-[#fde047] text-[#713f12] px-1.5 py-0.5 uppercase tracking-wide">
              Menonita
            </span>
          </div>
        )}

        {/* Mayorista Banner if active */}
        {isMayorista && (
          <div className="bg-[#b45309] text-white px-2.5 py-1.5 flex items-center justify-between mt-1">
            <span className="font-black text-[10px] uppercase tracking-wider">
              LISTA DE PRECIOS MAYORISTA
            </span>
            <span className="font-black text-[10px] bg-[#f59e0b] text-[#ffffff] px-1.5 py-0.5 uppercase tracking-wide">
              Mayorista
            </span>
          </div>
        )}
      </div>

      {/* Tires List */}
      <div className={`${isCompact ? 'py-2.5 space-y-1.5' : 'py-3.5 space-y-2.5'} flex-1`}>
        {resolvedList.map(({ tire, pricing, unitContado }) => {
          const brandStyle = getBrandBadgeStyle(tire.marca);
          const isCamion = pricing.segment === 'camion';
          const availableBnaTerms = activeBNACuotas.filter((term) => Boolean(pricing.bna[term]));

          // COMPACT LAYOUT: Used when image has > 3 tires to occupy half the vertical space
          if (isCompact) {
            return (
              <div
                key={tire.id}
                className="p-2 bg-[#fdfdfd] border-2 border-[#222222] rounded-none shadow-2xs"
              >
                {/* Row 1: Brand badge + Model + Dimensions + Contado (inline) */}
                <div className="flex items-center justify-between gap-1.5 mb-1.5">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className={`px-1.5 py-0.2 text-[9px] font-black uppercase border shrink-0 ${brandStyle.bg}`}
                    >
                      {tire.marca}
                    </span>
                    {isCamion && (
                      <span className="px-1 py-0.2 text-[8px] font-black uppercase bg-[#142316] text-white shrink-0">
                        Camión
                      </span>
                    )}
                    <span className="text-[11px] font-black text-[#111111] uppercase tracking-wide truncate">
                      {tire.modelo}
                    </span>
                    <span className="text-[10px] font-mono font-bold text-[#444444] shrink-0">
                      {tire.dimensiones}
                    </span>
                  </div>
                  {showContado && (
                    <div className="shrink-0 bg-[#f4f3ef] border border-[#d8d4cb] px-1.5 py-0.5 text-right">
                      <span className="text-[8px] uppercase text-[#666666] font-bold mr-1">
                        {isMayorista ? 'Mayorista:' : 'Contado:'}
                      </span>
                      <span className="font-mono tabular-nums font-black text-[11px] text-[#111111]">
                        {formatCurrency(unitContado)}
                      </span>
                    </div>
                  )}
                </div>

                {showMenonita && pricing.menonita1 && (
                  <div className="flex items-center justify-between bg-[#fffbeb] border border-[#fde68a] px-2 py-0.5 text-[9.5px] mb-1">
                    <span className="uppercase text-[#92400e] font-bold">
                      Menonita{pricing.menonita2 ? ' L1 / L2' : ''}:
                    </span>
                    <span className="font-mono tabular-nums font-black text-[#b45309]">
                      {formatCurrency(pricing.menonita1.total)}
                      {pricing.menonita2 ? ` / ${formatCurrency(pricing.menonita2.total)}` : ''}
                    </span>
                  </div>
                )}

                {/* Row 2: Compact cuotas Banco Pampa */}
                {showCuotasPampa && !isMayorista && (pricing.pampa4 || pricing.pampa20) && (
                  <div className="grid grid-cols-2 gap-1.5 mb-1.5">
                    {pricing.pampa4 && (
                      <div className="bg-white border border-[#cfcbc2] px-2 py-1 flex items-center justify-between">
                        <span className="text-[8px] uppercase text-[#555555] font-bold tracking-wider">
                          4 Cuotas
                        </span>
                        <div className="text-right">
                          <span className="text-[10.5px] font-black text-[#111111] font-mono tabular-nums block leading-tight">
                            4x {formatCurrency(pricing.pampa4.cuota)}
                          </span>
                          <span className="text-[8px] font-bold text-[#14532d] font-mono tabular-nums block leading-tight">
                            Final: {formatCurrency(pricing.pampa4.total)}
                          </span>
                        </div>
                      </div>
                    )}

                    {pricing.pampa20 && (
                      <div className="bg-[#111111] border border-[#111111] px-2 py-1 flex items-center justify-between text-white">
                        <span className="text-[8px] uppercase text-[#86efac] font-bold tracking-wider">
                          20 Cuotas
                        </span>
                        <div className="text-right">
                          <span className="text-[10.5px] font-black text-[#86efac] font-mono tabular-nums block leading-tight">
                            20x {formatCurrency(pricing.pampa20.cuota)}
                          </span>
                          <span className="text-[8px] font-bold text-[#ffffff] font-mono tabular-nums block leading-tight">
                            Final: {formatCurrency(pricing.pampa20.total)}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Compact BNA Cuotas */}
                {showCuotasBNA && !isMayorista && availableBnaTerms.length > 0 && (() => {
                  const gridColsClass =
                    availableBnaTerms.length === 1
                      ? 'grid-cols-1'
                      : availableBnaTerms.length === 2
                      ? 'grid-cols-2'
                      : availableBnaTerms.length === 3
                      ? 'grid-cols-3'
                      : 'grid-cols-2';

                  return (
                    <div className={`grid ${gridColsClass} gap-1 mb-1.5`}>
                      {availableBnaTerms.map((term) => {
                        const item = pricing.bna[term]!;
                        return (
                          <div
                            key={term}
                            className="bg-[#f0fdf4] border border-[#86efac] px-2 py-1 flex items-center justify-between"
                          >
                            <span className="text-[7.5px] uppercase text-[#166534] font-bold tracking-wider">
                              {term}c BNA
                            </span>
                            <div className="text-right">
                              <span className="text-[10px] font-black text-[#14532d] font-mono tabular-nums block leading-tight">
                                {term}x {formatCurrency(item.cuota)}
                              </span>
                              <span className="text-[7.5px] font-bold text-[#15803d] font-mono tabular-nums block leading-tight">
                                Final: {formatCurrency(item.total)}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}

                {/* Compact Cheques & Camión */}
                {showCheques && (pricing.cheques.length > 0 || pricing.cheque10 || pricing.cheque12) && (
                  <div className="space-y-1">
                    {pricing.cheques.length > 0 && (
                      <div className="grid grid-cols-3 gap-1 bg-[#f0f9ff] border border-[#bae6fd] p-1 text-center font-mono tabular-nums">
                        {pricing.cheques.slice(0, 6).map((ch) => (
                          <div key={ch.key}>
                            <span className="block text-[7.5px] text-[#0369a1] font-bold">Ch. {ch.shortLabel}</span>
                            <strong className="text-[9.5px] text-[#0284c7]">{formatCurrency(ch.amount)}</strong>
                          </div>
                        ))}
                      </div>
                    )}
                    {(pricing.cheque10 || pricing.cheque12) && (
                      <div className="grid grid-cols-2 gap-1 bg-[#e0f2fe] border border-[#7dd3fc] p-1 text-center font-mono tabular-nums">
                        {pricing.cheque10 && (
                          <div>
                            <span className="block text-[7.5px] text-[#0c4a6e] font-bold">10 Pagos (0/300)</span>
                            <strong className="text-[9.5px] text-[#0369a1]">10x {formatCurrency(pricing.cheque10.cuota)}</strong>
                          </div>
                        )}
                        {pricing.cheque12 && (
                          <div>
                            <span className="block text-[7.5px] text-[#0c4a6e] font-bold">12 Valores</span>
                            <strong className="text-[9.5px] text-[#0369a1]">12x {formatCurrency(pricing.cheque12.cuota)}</strong>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          }

          // STANDARD SPACIOUS LAYOUT: Used when image has <= 3 tires
          return (
            <div
              key={tire.id}
              className="p-3 bg-[#fdfdfd] border-2 border-[#222222] rounded-none shadow-xs"
            >
              <div className="flex items-center justify-between mb-1.5 gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span
                    className={`px-2 py-0.5 text-[10px] font-black uppercase border shrink-0 ${brandStyle.bg}`}
                  >
                    {tire.marca}
                  </span>
                  {isCamion && (
                    <span className="px-1.5 py-0.5 text-[9px] font-black uppercase bg-[#142316] text-white shrink-0">
                      Camión
                    </span>
                  )}
                  <span className="text-xs font-black text-[#111111] uppercase tracking-wide truncate">
                    {tire.modelo}
                  </span>
                </div>
                <span className="text-xs font-mono font-black text-[#111111] shrink-0">
                  {tire.dimensiones}
                </span>
              </div>

              {(tire.extendedPrices?.traccion || tire.extendedPrices?.tecno) && (
                <div className="flex items-center gap-1.5 mb-1.5 text-[9px] font-bold text-[#555555]">
                  {tire.extendedPrices?.traccion && (
                    <span className="px-1.5 py-0.2 bg-[#f5f3ef] border border-[#cfcbc2] uppercase">
                      {tire.extendedPrices.traccion}
                    </span>
                  )}
                  {tire.extendedPrices?.tecno && (
                    <span className="px-1.5 py-0.2 bg-[#f5f3ef] border border-[#cfcbc2] font-mono">
                      {tire.extendedPrices.tecno}
                    </span>
                  )}
                </div>
              )}

              {showContado && (
                <div className="flex items-center justify-between text-xs py-1 px-2 bg-[#f4f3ef] border border-[#e5e2da] text-[#222222] font-semibold mb-2">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] uppercase tracking-wider text-[#555555]">
                      {isMayorista ? 'Precio Mayorista:' : 'Precio Contado:'}
                    </span>
                    <span className="text-[8.5px] font-bold px-1.5 py-0.5 bg-[#e4e1d8] text-[#333333] uppercase tracking-wider">
                      Por unidad
                    </span>
                  </div>
                  <span className="font-mono tabular-nums font-bold text-sm text-[#111111]">
                    {formatCurrency(unitContado)}
                  </span>
                </div>
              )}

              {showMenonita && pricing.menonita1 && (
                <div className="flex items-center justify-between text-xs py-1 px-2 bg-[#fffbeb] border border-[#fde68a] text-[#92400e] font-semibold mb-2">
                  <span className="text-[11px] uppercase tracking-wider text-[#92400e]">
                    Menonita{pricing.menonita2 ? ' (L1 / L2)' : ''}:
                  </span>
                  <span className="font-mono tabular-nums font-bold text-sm text-[#b45309]">
                    {formatCurrency(pricing.menonita1.total)}
                    {pricing.menonita2 ? ` / ${formatCurrency(pricing.menonita2.total)}` : ''}
                  </span>
                </div>
              )}

              {showCuotasPampa && !isMayorista && (pricing.pampa4 || pricing.pampa20) && (
                <div className="grid grid-cols-2 gap-2 pt-1 border-t border-[#e5e2da] mb-2">
                  {pricing.pampa4 && (
                    <div className="bg-[#ffffff] border-2 border-[#cfcbc2] p-2 text-center">
                      <span className="text-[8.5px] uppercase text-[#555555] block font-bold tracking-wider">
                        4 Cuotas Banco Pampa
                      </span>
                      <span className="text-xs font-black text-[#111111] font-mono tabular-nums block mt-0.5">
                        4x {formatCurrency(pricing.pampa4.cuota)}
                      </span>
                      <span className="text-[9.5px] font-bold text-[#14532d] font-mono tabular-nums block mt-0.5">
                        Final: {formatCurrency(pricing.pampa4.total)}
                      </span>
                    </div>
                  )}
                  {pricing.pampa20 && (
                    <div className="bg-[#111111] border-2 border-[#111111] p-2 text-center">
                      <span className="text-[8.5px] uppercase text-[#86efac] block font-bold tracking-wider">
                        20 Cuotas Banco Pampa
                      </span>
                      <span className="text-xs font-black text-[#86efac] font-mono tabular-nums block mt-0.5">
                        20x {formatCurrency(pricing.pampa20.cuota)}
                      </span>
                      <span className="text-[9.5px] font-bold text-[#ffffff] font-mono tabular-nums block mt-0.5">
                        Final: {formatCurrency(pricing.pampa20.total)}
                      </span>
                    </div>
                  )}
                </div>
              )}

              {/* BNA Cuotas in standard view */}
              {showCuotasBNA && !isMayorista && availableBnaTerms.length > 0 && (() => {
                const gridColsClass =
                  availableBnaTerms.length === 1
                    ? 'grid-cols-1'
                    : availableBnaTerms.length === 2
                    ? 'grid-cols-2'
                    : availableBnaTerms.length === 3
                    ? 'grid-cols-3'
                    : 'grid-cols-2 sm:grid-cols-3';

                return (
                  <div className={`grid ${gridColsClass} gap-2 mb-2`}>
                    {availableBnaTerms.map((term) => {
                      const item = pricing.bna[term]!;
                      return (
                        <div
                          key={term}
                          className="bg-[#f0fdf4] border-2 border-[#86efac] p-2 text-center"
                        >
                          <span className="text-[8.5px] uppercase text-[#166534] block font-bold tracking-wider">
                            {term} Cuotas Banco Nación
                          </span>
                          <span className="text-xs font-black text-[#14532d] font-mono tabular-nums block mt-0.5">
                            {term}x {formatCurrency(item.cuota)}
                          </span>
                          <span className="text-[9.5px] font-bold text-[#15803d] font-mono tabular-nums block mt-0.5">
                            Final: {formatCurrency(item.total)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                );
              })()}

              {/* Cheques & Camión in standard view */}
              {showCheques && (pricing.cheques.length > 0 || pricing.cheque10 || pricing.cheque12) && (
                <div className="space-y-1.5">
                  {pricing.cheques.length > 0 && (
                    <div className="grid grid-cols-3 gap-1.5 bg-[#f0f9ff] border-2 border-[#bae6fd] p-2 text-center font-mono tabular-nums">
                      {pricing.cheques.slice(0, 6).map((ch) => (
                        <div key={ch.key}>
                          <span className="block text-[9px] text-[#0369a1] font-bold uppercase">Cheque {ch.shortLabel}</span>
                          <strong className="text-xs text-[#0284c7] block mt-0.5">{formatCurrency(ch.amount)}</strong>
                        </div>
                      ))}
                    </div>
                  )}
                  {(pricing.cheque10 || pricing.cheque12) && (
                    <div className="grid grid-cols-2 gap-1.5 bg-[#e0f2fe] border-2 border-[#7dd3fc] p-2 text-center font-mono tabular-nums">
                      {pricing.cheque10 && (
                        <div>
                          <span className="block text-[9px] text-[#0c4a6e] font-bold uppercase">10 Pagos (0/300)</span>
                          <strong className="text-xs text-[#0369a1] block mt-0.5">10x {formatCurrency(pricing.cheque10.cuota)}</strong>
                          <span className="text-[8.5px] text-[#0369a1] block">Final: {formatCurrency(pricing.cheque10.total)}</span>
                        </div>
                      )}
                      {pricing.cheque12 && (
                        <div>
                          <span className="block text-[9px] text-[#0c4a6e] font-bold uppercase">12 Valores</span>
                          <strong className="text-xs text-[#0369a1] block mt-0.5">12x {formatCurrency(pricing.cheque12.cuota)}</strong>
                          <span className="text-[8.5px] text-[#0369a1] block">Final: {formatCurrency(pricing.cheque12.total)}</span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Footer with Business Card Contact Details */}
      <div
        className={`${
          isCompact ? 'pt-2 space-y-1.5' : 'pt-3 space-y-2'
        } border-t-2 border-[#111111]`}
      >
        {/* Banco Pampa Exclusivity Legend */}
        {showCuotasPampa && !isMayorista && hasAnyPampa && (
          <div className="bg-[#f0fdf4] border border-[#86efac] px-2 py-1 text-center">
            <span className="text-[9px] text-[#14532d] font-bold block">
              * Financiación en 4 y 20 cuotas fijas exclusiva con tarjetas Banco de La Pampa (Paquete Pampa).
            </span>
          </div>
        )}

        {/* Banner Oficial de Servicio: PICOS NUEVOS Y COLOCACION SIN CARGO */}
        <div className="bg-[#142316] text-white py-1.5 px-2 border-2 border-[#18311a] flex items-center justify-center gap-1.5 text-center shadow-xs">
          <span className="text-[#4ade80] text-[10px] font-black">★</span>
          <span className="font-mono font-black text-[10.5px] uppercase tracking-wider text-[#4ade80]">
            PICOS NUEVOS Y COLOCACION SIN CARGO
          </span>
          <span className="text-[#4ade80] text-[10px] font-black">★</span>
        </div>

        {/* Branches row */}
        <div className="grid grid-cols-2 gap-2 bg-[#f8f7f4] p-1.5 border border-[#cfcbc2]">
          <div className="space-y-0.5">
            <div className="flex items-center gap-1">
              <Phone className="w-3 h-3 text-[#15803d] shrink-0" />
              <span className="font-mono text-[11px] font-black tracking-tight text-[#111111]">
                {COMPANY_INFO.branches.santaRosa.phoneDisplay}
              </span>
            </div>
            <div className="flex items-center gap-1 text-[8.5px] font-black uppercase text-[#dc2626]">
              <MapPin className="w-2.5 h-2.5 text-[#dc2626]" />
              <span>
                {COMPANY_INFO.branches.santaRosa.city} {COMPANY_INFO.branches.santaRosa.province}
              </span>
            </div>
          </div>

          <div className="space-y-0.5">
            <div className="flex items-center gap-1">
              <Phone className="w-3 h-3 text-[#15803d] shrink-0" />
              <span className="font-mono text-[11px] font-black tracking-tight text-[#111111]">
                {COMPANY_INFO.branches.america.phoneDisplay}
              </span>
            </div>
            <div className="flex items-center gap-1 text-[8.5px] font-black uppercase text-[#dc2626]">
              <MapPin className="w-2.5 h-2.5 text-[#dc2626]" />
              <span>
                {COMPANY_INFO.branches.america.city} {COMPANY_INFO.branches.america.province}
              </span>
            </div>
          </div>
        </div>

        {/* Social handle & Centered Disclaimer row */}
        <div className="flex items-center justify-between text-[9px] px-1 text-[#444444] pt-0.5">
          <div className="flex items-center gap-1.5 font-bold text-[#111111]">
            <span className="px-1 py-0.2 bg-gradient-to-r from-[#f09433] via-[#dc2743] to-[#bc1888] text-white text-[8px] font-bold">
              IG
            </span>
            <span className="px-1 py-0.2 bg-[#1877f2] text-white text-[8px] font-bold">
              FB
            </span>
            <span>{COMPANY_INFO.socialHandle}</span>
          </div>
          <span className="text-[8.5px] text-[#666666] font-medium text-right">
            {totalChunks > 1 ? `Parte ${chunkIndex + 1} de ${totalChunks} • ` : ''}*Precios de contado por unidad. Sujetos a stock.
          </span>
        </div>
      </div>
    </div>
  );
};

