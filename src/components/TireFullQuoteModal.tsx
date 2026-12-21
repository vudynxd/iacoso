import React, { useState, useMemo, useEffect } from 'react';
import { X, Copy, Check, Banknote, Building2, CalendarClock, Layers, Calculator, RotateCcw } from 'lucide-react';
import { Tire } from '../types';
import { formatCurrency, calculateAllPaymentPrices, getBrandBadgeClass } from '../utils/formatters';
import { getCommercialConfig } from '../utils/commercialConfig';
import { inferTireSegment, getSegmentLabel } from '../utils/tireSegment';

interface TireFullQuoteModalProps {
  tire: Tire | null;
  isOpen: boolean;
  onClose: () => void;
  onEditTire?: (tire: Tire) => void;
}

const QUANTITIES = [1, 2, 4, 6] as const;

const CHEQUE_TERM_ORDER: Record<string, number> = {
  '15/30': 1,
  '0/30': 2,
  '30d': 2,
  '0/60': 3,
  '60d': 3,
  '0/90': 4,
  '90d': 4,
  '0/120': 5,
  '120d': 5,
  '0/150': 6,
  '0/180': 7,
  '0/210': 8,
  '0/240': 9,
  '0/270': 10,
  '0/300': 11,
};

type PriceSourceTag = 'Excel' | 'Temporal';

export const TireFullQuoteModal: React.FC<TireFullQuoteModalProps> = ({
  tire,
  isOpen,
  onClose,
  onEditTire,
}) => {
  const [quantity, setQuantity] = useState<number>(1);
  const [copied, setCopied] = useState(false);
  const [showTempCalc, setShowTempCalc] = useState(false);

  // Siempre arranca sin cálculo temporal al abrir otro neumático o reabrir el modal
  useEffect(() => {
    setShowTempCalc(false);
  }, [isOpen, tire?.id]);

  const quoteData = useMemo(() => {
    if (!tire) return null;

    const segment = inferTireSegment(tire);
    const ext = tire.extendedPrices || {};
    const contado = tire.precioContado || 0;
    const cfg = getCommercialConfig().rates;
    const calc = showTempCalc && contado > 0 ? calculateAllPaymentPrices(contado) : null;

    const stockLoc = tire.stockLocal ?? 0;
    const stockSR = tire.stockSantaRosa ?? 0;
    const stockAm = tire.stockAmerica ?? 0;
    const stockTotal = tire.stock ?? stockLoc + stockSR + stockAm;

    // Mayorista (solo guardado o temporal si usuario lo activa)
    const hasRealMayorista = Boolean(tire.precioMayorista && tire.precioMayorista > 0);
    const tempMayorista =
      !hasRealMayorista && showTempCalc && contado > 0
        ? Math.round(contado * (1 - (cfg.mayoristaDiscountPercent ?? 15) / 100))
        : 0;
    const mayorista = hasRealMayorista ? tire.precioMayorista! : tempMayorista;
    const mayoristaSource: PriceSourceTag | null = hasRealMayorista
      ? 'Excel'
      : tempMayorista > 0
      ? 'Temporal'
      : null;

    // Pampa 4 y 20 cuotas (sin cálculo salvo temporal explícito)
    const hasRealPampa4 = Boolean((ext.pampaTotals?.c4 && ext.pampaTotals.c4 > 0) || tire.precioCuota4 > 0);
    const pampa4Cuota = hasRealPampa4
      ? tire.precioCuota4 > 0
        ? tire.precioCuota4
        : Math.round((ext.pampaTotals?.c4 || 0) / 4)
      : calc
      ? calc.precioCuota4
      : 0;
    const pampa4Total = hasRealPampa4
      ? ext.pampaTotals?.c4 || pampa4Cuota * 4
      : pampa4Cuota > 0
      ? pampa4Cuota * 4
      : 0;

    const hasRealPampa20 = Boolean((ext.pampaTotals?.c20 && ext.pampaTotals.c20 > 0) || tire.precioCuota20 > 0);
    const pampa20Cuota = hasRealPampa20
      ? tire.precioCuota20 > 0
        ? tire.precioCuota20
        : Math.round((ext.pampaTotals?.c20 || 0) / 20)
      : calc
      ? calc.precioCuota20
      : 0;
    const pampa20Total = hasRealPampa20
      ? ext.pampaTotals?.c20 || pampa20Cuota * 20
      : pampa20Cuota > 0
      ? pampa20Cuota * 20
      : 0;

    // BNA terms (3, 6, 9, 12, 15, 18, 20)
    const bnaTermsList = [3, 6, 9, 12, 15, 18, 20];
    const bnaRows = bnaTermsList
      .map((term) => {
        const extTotal = ext.bnaTotals?.[term];
        const extCuota = ext.bnaCuotas?.[term];
        if (extTotal || extCuota) {
          const cuota = extCuota || Math.round((extTotal || 0) / term);
          const total = extTotal || cuota * term;
          return { term, cuota, total, source: 'Excel' as PriceSourceTag };
        }
        const savedFlatCuota =
          term === 3
            ? tire.precioCuotaBNA3 || 0
            : term === 6
            ? tire.precioCuotaBNA6 || 0
            : term === 12
            ? tire.precioCuotaBNA12 || 0
            : 0;
        if (savedFlatCuota > 0) {
          return {
            term,
            cuota: savedFlatCuota,
            total: savedFlatCuota * term,
            source: 'Excel' as PriceSourceTag,
          };
        }
        if (calc && contado > 0) {
          if (term === 3) {
            return { term, cuota: calc.precioCuotaBNA3, total: calc.precioCuotaBNA3 * 3, source: 'Temporal' as PriceSourceTag };
          }
          if (term === 6) {
            return { term, cuota: calc.precioCuotaBNA6, total: calc.precioCuotaBNA6 * 6, source: 'Temporal' as PriceSourceTag };
          }
          if (term === 12) {
            return { term, cuota: calc.precioCuotaBNA12, total: calc.precioCuotaBNA12 * 12, source: 'Temporal' as PriceSourceTag };
          }
          const bnaRecargo = cfg.bnaRates?.[term];
          if (bnaRecargo !== undefined) {
            const total = Math.round(contado * (1 + bnaRecargo / 100));
            return {
              term,
              cuota: Math.round(total / term),
              total,
              source: 'Temporal' as PriceSourceTag,
            };
          }
        }
        return null;
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x && x.cuota > 0));

    // Cheques schedule — solo cargados salvo cálculo temporal activo
    const extChequesEntries = Object.entries(ext.cheques || {})
      .filter(([, val]) => Number(val) > 0)
      .sort(([a], [b]) => (CHEQUE_TERM_ORDER[a] ?? 99) - (CHEQUE_TERM_ORDER[b] ?? 99))
      .map(([term, amount]) => ({
        label: term.includes('/') ? `Cheque ${term}` : term,
        amount: Number(amount),
        source: 'Excel' as PriceSourceTag,
      }));

    const storedFlatCheques = [
      tire.precioCheque30 ? { label: 'Cheque 30 días', amount: tire.precioCheque30, source: 'Excel' as PriceSourceTag } : null,
      tire.precioCheque60 ? { label: 'Cheque 60 días', amount: tire.precioCheque60, source: 'Excel' as PriceSourceTag } : null,
      tire.precioCheque90 ? { label: 'Cheque 90 días', amount: tire.precioCheque90, source: 'Excel' as PriceSourceTag } : null,
      tire.precioCheque120 ? { label: 'Cheque 120 días', amount: tire.precioCheque120, source: 'Excel' as PriceSourceTag } : null,
    ].filter((c): c is NonNullable<typeof c> => Boolean(c && c.amount > 0));

    const tempChequeRows =
      extChequesEntries.length === 0 && storedFlatCheques.length === 0 && calc
        ? [
            { label: 'Cheque 30 días', amount: calc.precioCheque30, source: 'Temporal' as PriceSourceTag },
            { label: 'Cheque 60 días', amount: calc.precioCheque60, source: 'Temporal' as PriceSourceTag },
            { label: 'Cheque 90 días', amount: calc.precioCheque90, source: 'Temporal' as PriceSourceTag },
            { label: 'Cheque 120 días', amount: calc.precioCheque120, source: 'Temporal' as PriceSourceTag },
          ]
        : [];

    const chequeRows =
      extChequesEntries.length > 0
        ? extChequesEntries
        : storedFlatCheques.length > 0
        ? storedFlatCheques
        : tempChequeRows;

    const realMenonita1 = tire.precioMenonita || ext.menonita1 || 0;
    const menonita1 = realMenonita1 > 0 ? realMenonita1 : calc ? calc.precioMenonita : 0;
    const menonita1Source: PriceSourceTag | null =
      realMenonita1 > 0 ? 'Excel' : menonita1 > 0 ? 'Temporal' : null;
    const menonita2 = tire.precioMenonita2 || ext.menonita2 || 0;
    const referenciaIva = tire.precioReferenciaIva || ext.referenciaIva || 0;

    return {
      segment,
      ext,
      contado,
      mayorista,
      mayoristaSource,
      referenciaIva,
      menonita1,
      menonita1Source,
      menonita2,
      stockLoc,
      stockSR,
      stockAm,
      stockTotal,
      pampa4Cuota,
      pampa4Total,
      pampa4Source: (hasRealPampa4 ? 'Excel' : pampa4Cuota > 0 ? 'Temporal' : null) as PriceSourceTag | null,
      pampa20Cuota,
      pampa20Total,
      pampa20Source: (hasRealPampa20 ? 'Excel' : pampa20Cuota > 0 ? 'Temporal' : null) as PriceSourceTag | null,
      bnaRows,
      chequeRows,
      cheque10Total: ext.cheque10Total || 0,
      cheque10Cuota: ext.cheque10Cuota || (ext.cheque10Total ? Math.round(ext.cheque10Total / 10) : 0),
      cheque12Total: ext.cheque12Total || 0,
      cheque12Cuota: ext.cheque12Cuota || (ext.cheque12Total ? Math.round(ext.cheque12Total / 12) : 0),
    };
  }, [tire, showTempCalc]);

  if (!isOpen || !tire || !quoteData) return null;

  const hasChequesOrPlazos =
    quoteData.cheque10Total > 0 || quoteData.cheque12Total > 0 || quoteData.chequeRows.length > 0;

  const handleCopyWhatsApp = async () => {
    const qtyLabel = quantity === 1 ? '1 unidad' : `${quantity} unidades`;
    const lines: string[] = [
      `*COTTA NEUMÁTICOS — Cotización (${qtyLabel})*`,
      `${tire.marca.toUpperCase()} ${tire.modelo} · *${tire.dimensiones}*${tire.indice ? ` (${tire.indice})` : ''}`,
      quoteData.contado > 0
        ? `• Contado / Efectivo: *${formatCurrency(quoteData.contado * quantity)}*${quantity > 1 ? ` (${formatCurrency(quoteData.contado)} c/u)` : ''}`
        : '',
      quoteData.pampa4Cuota > 0
        ? `• Banco Pampa 4 cuotas: *4 x ${formatCurrency(quoteData.pampa4Cuota * quantity)}* (Total ${formatCurrency(quoteData.pampa4Total * quantity)})`
        : '',
      quoteData.pampa20Cuota > 0
        ? `• Banco Pampa 20 cuotas: *20 x ${formatCurrency(quoteData.pampa20Cuota * quantity)}* (Total ${formatCurrency(quoteData.pampa20Total * quantity)})`
        : '',
    ];

    if (quoteData.bnaRows.length > 0) {
      const bnaLine = quoteData.bnaRows
        .map((r) => `${r.term}c de ${formatCurrency(r.cuota * quantity)}`)
        .join(' | ');
      lines.push(`• Banco Nación (BNA): ${bnaLine}`);
    }

    if (quoteData.cheque10Total > 0) {
      lines.push(
        `• Cheques 10 Pagos (0/300): *10 x ${formatCurrency(quoteData.cheque10Cuota * quantity)}* (Total ${formatCurrency(quoteData.cheque10Total * quantity)})`
      );
    }
    if (quoteData.cheque12Cuota > 0) {
      lines.push(
        `• Cheques 12 Valores: *12 x ${formatCurrency(quoteData.cheque12Cuota * quantity)}* (Total ${formatCurrency(quoteData.cheque12Total * quantity)})`
      );
    }
    if (quoteData.chequeRows.length > 0 && (quoteData.segment === 'camion' || showTempCalc)) {
      const chPreview = quoteData.chequeRows
        .slice(0, 6)
        .map((c) => `${c.label.replace('Cheque ', '')}: ${formatCurrency(c.amount * quantity)}`)
        .join(' · ');
      lines.push(`• Cheques plazo: ${chPreview}`);
    }

    const msg = lines.filter(Boolean).join('\n');
    try {
      await navigator.clipboard.writeText(msg);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      // Fallback ignored in headless environments
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/55 backdrop-blur-xs animate-fadeIn"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Cotización completa ${tire.marca} ${tire.modelo}`}
    >
      <div
        className="bg-slate-100 border-t-2 sm:border-2 border-slate-800 rounded-t-2xl sm:rounded-xl shadow-2xl w-full max-w-3xl max-h-[92dvh] flex flex-col overflow-hidden text-[#111111]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile grab handle */}
        <div className="sm:hidden flex justify-center pt-2 pb-1 bg-slate-900">
          <span className="w-10 h-1 rounded-full bg-white/30" />
        </div>

        {/* Sticky Dark Forest Header */}
        <div className="px-4 py-3 bg-slate-900 text-white flex items-start justify-between gap-3 shrink-0 border-b border-slate-700">
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className={`px-2 py-0.5 text-[10px] font-black uppercase tracking-wider border ${getBrandBadgeClass(tire.marca)}`}>
                {tire.marca}
              </span>
              <span className="font-black text-sm sm:text-base uppercase tracking-wide truncate">
                {tire.modelo || 'Sin modelo'}
              </span>
              <span className="text-[11px] font-mono text-[#86efac]">
                · {getSegmentLabel(quoteData.segment)}
              </span>
            </div>

            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 text-xs">
              <span className="font-mono text-lg sm:text-xl font-black text-white tabular-nums tracking-tight">
                {tire.dimensiones}
              </span>
              {tire.indice && (
                <span className="font-mono text-xs text-gray-300">{tire.indice}</span>
              )}
              <span className="text-[11px] text-gray-300 font-mono tabular-nums">
                {tire.codigo ? `Cód. ${tire.codigo} · ` : ''}
                {quoteData.ext.tecno ? `Tecno ${quoteData.ext.tecno} · ` : ''}
                {quoteData.ext.traccion ? `${quoteData.ext.traccion} · ` : ''}
                Stock: <b className={quoteData.stockTotal > 0 ? 'text-emerald-300' : 'text-red-300'}>{quoteData.stockTotal} un.</b>
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar cotización"
            className="min-w-[44px] min-h-[44px] -mr-2 -mt-1 flex items-center justify-center text-gray-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Quantity Selector + Cálculo Rápido Temporal Toggle Bar */}
        <div className="px-4 py-2.5 bg-slate-200 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[11px] font-black uppercase tracking-wider text-[#262626]">
              Cantidad:
            </span>
            <div className="inline-flex border border-slate-200 bg-white">
              {QUANTITIES.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => setQuantity(q)}
                  className={`min-h-[36px] px-3 text-xs font-mono font-black transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    quantity === q
                      ? 'bg-slate-900 text-emerald-300'
                      : 'text-[#333333] hover:bg-slate-100'
                  }`}
                >
                  x{q}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            <span className="text-[11px] font-mono text-[#444444] tabular-nums hidden md:inline">
              Local <b>{quoteData.stockLoc}</b> · S. Rosa <b>{quoteData.stockSR}</b> · América <b>{quoteData.stockAm}</b>
            </span>

            <button
              type="button"
              disabled={quoteData.contado <= 0}
              onClick={() => setShowTempCalc((prev) => !prev)}
              className={`min-h-[38px] px-3 py-1.5 text-xs font-bold flex items-center gap-1.5 border transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                showTempCalc
                  ? 'bg-slate-900 text-emerald-300 border-slate-800'
                  : 'bg-white hover:bg-[#faf8f4] text-[#111111] border-[#b7b2a6]'
              }`}
              title="Estimar cuotas y cheques faltantes sobre Contado de forma temporal sin guardar"
            >
              {showTempCalc ? (
                <>
                  <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                  <span>Quitar cálculo temporal</span>
                </>
              ) : (
                <>
                  <Calculator className="w-3.5 h-3.5 shrink-0" />
                  <span>Cálculo rápido temporal</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Temporal Calculation Notice */}
        {showTempCalc && (
          <div className="px-4 py-2 bg-[#fefce8] border-b border-[#fde047] flex items-center justify-between gap-2 text-xs text-[#854d0e] shrink-0">
            <span className="font-medium">
              Cálculo temporal activo sobre Contado — los valores marcados como «Temporal» no se guardan en el catálogo.
            </span>
          </div>
        )}

        {/* Scrollable Content Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* 1. Contado, Mayorista, Referencia c/IVA, Menonita */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            <div className="bg-white border border-slate-200 p-3">
              <div className="flex items-center justify-between gap-1 text-[10px] font-black uppercase tracking-wider text-[#555555]">
                <span>Contado / Efectivo</span>
                <span className="font-mono text-emerald-700">Excel</span>
              </div>
              <div className="font-mono font-black text-lg text-[#111111] mt-1 tabular-nums">
                {quoteData.contado > 0 ? formatCurrency(quoteData.contado * quantity) : '—'}
              </div>
              {quantity > 1 && quoteData.contado > 0 && (
                <div className="text-[10px] font-mono text-gray-500 tabular-nums">
                  {formatCurrency(quoteData.contado)} c/u
                </div>
              )}
            </div>

            {quoteData.mayorista > 0 && (
              <div className="bg-[#fefce8] border border-[#fde047] p-3">
                <div className="flex items-center justify-between gap-1 text-[10px] font-black uppercase tracking-wider text-[#854d0e]">
                  <span>Mayorista</span>
                  <span className="font-mono">{quoteData.mayoristaSource}</span>
                </div>
                <div className="font-mono font-black text-lg text-[#854d0e] mt-1 tabular-nums">
                  {formatCurrency(quoteData.mayorista * quantity)}
                </div>
                {quantity > 1 && (
                  <div className="text-[10px] font-mono text-[#a16207] tabular-nums">
                    {formatCurrency(quoteData.mayorista)} c/u
                  </div>
                )}
              </div>
            )}

            {quoteData.referenciaIva > 0 && (
              <div className="bg-white border border-slate-200 p-3">
                <div className="flex items-center justify-between gap-1 text-[10px] font-black uppercase tracking-wider text-[#555555]">
                  <span>Ref. Base c/IVA</span>
                  <span className="font-mono">Excel</span>
                </div>
                <div className="font-mono font-black text-lg text-[#333333] mt-1 tabular-nums">
                  {formatCurrency(quoteData.referenciaIva * quantity)}
                </div>
                {quantity > 1 && (
                  <div className="text-[10px] font-mono text-gray-500 tabular-nums">
                    {formatCurrency(quoteData.referenciaIva)} c/u
                  </div>
                )}
              </div>
            )}

            {quoteData.menonita1 > 0 && (
              <div className="bg-[#fff7ed] border border-[#fdba74] p-3">
                <div className="flex items-center justify-between gap-1 text-[10px] font-black uppercase tracking-wider text-[#9a3412]">
                  <span>Menonita {quoteData.menonita2 > 0 ? 'Lista 1' : ''}</span>
                  <span className="font-mono">{quoteData.menonita1Source}</span>
                </div>
                <div className="font-mono font-black text-base text-[#9a3412] mt-1 tabular-nums">
                  {formatCurrency(quoteData.menonita1 * quantity)}
                </div>
                {quantity > 1 && (
                  <div className="text-[10px] font-mono text-[#c2410c] tabular-nums">
                    {formatCurrency(quoteData.menonita1)} c/u
                  </div>
                )}
              </div>
            )}

            {quoteData.menonita2 > 0 && (
              <div className="bg-[#fff7ed] border border-[#fdba74] p-3">
                <div className="flex items-center justify-between gap-1 text-[10px] font-black uppercase tracking-wider text-[#9a3412]">
                  <span>Menonita Lista 2</span>
                  <span className="font-mono">Excel</span>
                </div>
                <div className="font-mono font-black text-base text-[#9a3412] mt-1 tabular-nums">
                  {formatCurrency(quoteData.menonita2 * quantity)}
                </div>
                {quantity > 1 && (
                  <div className="text-[10px] font-mono text-[#c2410c] tabular-nums">
                    {formatCurrency(quoteData.menonita2)} c/u
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 2. Financiación Bancaria: Banco Pampa + Banco Nación */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {/* Banco Pampa */}
            <div className="bg-white border border-slate-200 p-3 space-y-2.5">
              <div className="flex items-center justify-between border-b border-slate-200 pb-1.5">
                <span className="text-xs font-black uppercase tracking-wider text-emerald-700 flex items-center gap-1.5">
                  <Banknote className="w-4 h-4 shrink-0" />
                  <span>Banco Pampa</span>
                </span>
                {quoteData.pampa4Source && (
                  <span className="text-[10px] font-mono text-gray-500">
                    {quoteData.pampa4Source}
                  </span>
                )}
              </div>

              {quoteData.pampa4Cuota > 0 || quoteData.pampa20Cuota > 0 ? (
                <div className="grid grid-cols-2 gap-2 font-mono">
                  <div className="bg-emerald-50 border border-emerald-200 p-2.5">
                    <div className="flex items-center justify-between text-[10px] font-sans font-bold uppercase text-emerald-800">
                      <span>4 Cuotas</span>
                      {quoteData.pampa4Source === 'Temporal' && <span className="font-mono font-normal text-gray-500">Temp.</span>}
                    </div>
                    {quoteData.pampa4Cuota > 0 ? (
                      <>
                        <div className="font-black text-sm text-emerald-700 mt-0.5 tabular-nums">
                          4x {formatCurrency(quoteData.pampa4Cuota * quantity)}
                        </div>
                        <div className="text-[10px] text-emerald-800 tabular-nums mt-0.5">
                          Total {formatCurrency(quoteData.pampa4Total * quantity)}
                        </div>
                      </>
                    ) : (
                      <div className="font-bold text-xs text-gray-400 mt-1">—</div>
                    )}
                  </div>

                  <div className="bg-emerald-50 border border-emerald-200 p-2.5">
                    <div className="flex items-center justify-between text-[10px] font-sans font-bold uppercase text-emerald-800">
                      <span>20 Cuotas</span>
                      {quoteData.pampa20Source === 'Temporal' && <span className="font-mono font-normal text-gray-500">Temp.</span>}
                    </div>
                    {quoteData.pampa20Cuota > 0 ? (
                      <>
                        <div className="font-black text-sm text-emerald-700 mt-0.5 tabular-nums">
                          20x {formatCurrency(quoteData.pampa20Cuota * quantity)}
                        </div>
                        <div className="text-[10px] text-emerald-800 tabular-nums mt-0.5">
                          Total {formatCurrency(quoteData.pampa20Total * quantity)}
                        </div>
                      </>
                    ) : (
                      <div className="font-bold text-xs text-gray-400 mt-1">—</div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="py-3 text-xs text-gray-500 flex items-center justify-between gap-2">
                  <span>Sin cuotas Banco Pampa cargadas.</span>
                  {quoteData.contado > 0 && !showTempCalc && (
                    <button
                      type="button"
                      onClick={() => setShowTempCalc(true)}
                      className="text-xs font-bold text-emerald-700 underline hover:no-underline cursor-pointer whitespace-nowrap"
                    >
                      Calcular
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Banco Nación */}
            <div className="bg-white border border-slate-200 p-3 space-y-2.5">
              <div className="flex items-center justify-between border-b border-slate-200 pb-1.5">
                <span className="text-xs font-black uppercase tracking-wider text-[#0369a1] flex items-center gap-1.5">
                  <Building2 className="w-4 h-4 shrink-0" />
                  <span>Banco Nación (BNA)</span>
                </span>
                {quoteData.bnaRows.length > 0 && (
                  <span className="text-[10px] font-mono text-gray-500">
                    {quoteData.bnaRows.some((r) => r.source === 'Excel') ? 'Excel' : 'Temporal'}
                  </span>
                )}
              </div>

              {quoteData.bnaRows.length > 0 ? (
                <div className="divide-y divide-[#eef2f6] font-mono text-xs">
                  {quoteData.bnaRows.map((row) => (
                    <div key={row.term} className="py-1.5 flex items-center justify-between gap-2 tabular-nums">
                      <span className="font-sans font-bold text-[#0369a1]">
                        {row.term} Cuotas
                        <span className="ml-1.5 font-mono font-normal text-[10px] text-gray-500">
                          {row.source}
                        </span>
                      </span>
                      <div className="text-right">
                        <span className="font-black text-[#1e3a8a]">{row.term}x {formatCurrency(row.cuota * quantity)}</span>
                        <span className="text-[10px] text-gray-500 ml-2">
                          (tot. {formatCurrency(row.total * quantity)})
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="py-3 text-xs text-gray-500 flex items-center justify-between gap-2">
                  <span>Sin cuotas Banco Nación cargadas.</span>
                  {quoteData.contado > 0 && !showTempCalc && (
                    <button
                      type="button"
                      onClick={() => setShowTempCalc(true)}
                      className="text-xs font-bold text-[#0369a1] underline hover:no-underline cursor-pointer whitespace-nowrap"
                    >
                      Calcular
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* 3. Cheques y Planes por Plazo */}
          <div className="bg-white border border-slate-200 p-3 space-y-2.5">
            <div className="flex items-center justify-between border-b border-slate-200 pb-1.5">
              <span className="text-xs font-black uppercase tracking-wider text-[#5b21b6] flex items-center gap-1.5">
                <CalendarClock className="w-4 h-4 shrink-0" />
                <span>Cheques Diferidos y Planes Especiales</span>
              </span>
              {quoteData.ext.sourceSheets && quoteData.ext.sourceSheets.length > 0 && (
                <span className="text-[10px] font-mono text-gray-500 truncate max-w-[220px]">
                  Orig: {quoteData.ext.sourceSheets.join(' + ')}
                </span>
              )}
            </div>

            {hasChequesOrPlazos ? (
              <>
                {(quoteData.cheque10Total > 0 || quoteData.cheque12Total > 0) && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 font-mono">
                    {quoteData.cheque10Total > 0 && (
                      <div className="bg-[#f5f3ff] border border-[#ddd6fe] p-2.5 flex items-center justify-between gap-2">
                        <div>
                          <div className="text-[10px] font-sans font-bold uppercase text-[#5b21b6]">10 Pagos (0/300)</div>
                          <div className="text-[10px] text-[#6d28d9] tabular-nums">
                            10x {formatCurrency(quoteData.cheque10Cuota * quantity)}
                          </div>
                        </div>
                        <div className="font-black text-sm text-[#4c1d95] tabular-nums">
                          {formatCurrency(quoteData.cheque10Total * quantity)}
                        </div>
                      </div>
                    )}

                    {quoteData.cheque12Total > 0 && (
                      <div className="bg-[#f5f3ff] border border-[#ddd6fe] p-2.5 flex items-center justify-between gap-2">
                        <div>
                          <div className="text-[10px] font-sans font-bold uppercase text-[#5b21b6]">12 Valores / Pagos</div>
                          <div className="text-[10px] text-[#6d28d9] tabular-nums">
                            12x {formatCurrency(quoteData.cheque12Cuota * quantity)}
                          </div>
                        </div>
                        <div className="font-black text-sm text-[#4c1d95] tabular-nums">
                          {formatCurrency(quoteData.cheque12Total * quantity)}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {quoteData.chequeRows.length > 0 && (
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 font-mono">
                    {quoteData.chequeRows.map((c) => (
                      <div key={c.label} className="bg-[#faf8ff] border border-[#e9d5ff] p-2">
                        <div className="flex items-center justify-between gap-1 text-[10px] font-sans font-bold text-[#6d28d9]">
                          <span className="truncate">{c.label.replace('Cheque ', '')}</span>
                          <span className="font-mono font-normal text-[9px] text-gray-500">
                            {c.source === 'Excel' ? 'Excel' : 'Temp.'}
                          </span>
                        </div>
                        <div className="font-black text-xs text-[#4c1d95] mt-0.5 tabular-nums">
                          {formatCurrency(c.amount * quantity)}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            ) : (
              <div className="py-3 text-xs text-gray-500 flex items-center justify-between gap-2">
                <span>Este neumático no tiene precios con cheques cargados.</span>
                {quoteData.contado > 0 && !showTempCalc && (
                  <button
                    type="button"
                    onClick={() => setShowTempCalc(true)}
                    className="text-xs font-bold text-[#5b21b6] underline hover:no-underline cursor-pointer whitespace-nowrap"
                  >
                    Calcular cheques temporal
                  </button>
                )}
              </div>
            )}

            {tire.descripcion && (
              <div className="pt-2 border-t border-slate-200 text-[11px] text-[#555555]">
                <span className="font-bold text-[#262626] uppercase text-[10px] tracking-wider mr-1.5">Detalle Excel:</span>
                <span>{tire.descripcion}</span>
              </div>
            )}
          </div>
        </div>

        {/* Sticky Footer CTA */}
        <div className="px-4 py-3 pb-safe bg-slate-200 border-t border-slate-200 flex items-center justify-between gap-2 shrink-0">
          {onEditTire ? (
            <button
              type="button"
              onClick={() => {
                onClose();
                onEditTire(tire);
              }}
              className="min-h-[44px] px-3 bg-white hover:bg-slate-100 text-[#262626] border border-slate-200 font-bold text-xs uppercase tracking-wider cursor-pointer whitespace-nowrap"
            >
              Editar ficha
            </button>
          ) : (
            <span className="text-[11px] text-[#555555] font-mono hidden sm:inline">
              <Layers className="w-3.5 h-3.5 inline mr-1" />
              {tire.origen || 'Catálogo COTTA'}
            </span>
          )}

          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={handleCopyWhatsApp}
              className="min-h-[44px] px-4 bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs uppercase tracking-wider flex items-center gap-1.5 border border-[#14532d] cursor-pointer whitespace-nowrap transition-colors"
            >
              {copied ? <Check className="w-4 h-4 text-[#86efac]" /> : <Copy className="w-4 h-4 text-[#86efac]" />}
              <span>{copied ? '¡Copiado!' : 'Copiar para WhatsApp'}</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 bg-[#262626] hover:bg-[#111111] text-white font-bold text-xs uppercase tracking-wider cursor-pointer whitespace-nowrap"
            >
              Cerrar
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
