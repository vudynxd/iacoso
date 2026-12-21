import React, { useState } from 'react';
import {
  Building2,
  Percent,
  CheckCircle2,
  RotateCcw,
  Save,
  Store,
} from 'lucide-react';
import { CommercialConfig } from '../types';
import { useCommercialConfig, DEFAULT_COMMERCIAL_CONFIG } from '../utils/commercialConfig';
import {
  DEFAULT_BNA_RATES,
  BNA_AVAILABLE_CUOTAS,
  calculateBNACuota,
  BNACuotaNumber,
} from '../utils/bnaCalculator';
import { formatCurrency } from '../utils/formatters';
import { A5CalibrationConfigSection } from './A5CalibrationConfigSection';

export const CommercialConfigTab: React.FC = () => {
  const [config, updateConfig] = useCommercialConfig();
  const [formState, setFormState] = useState<CommercialConfig>(config);
  const [saveNotification, setSaveNotification] = useState<string | null>(null);
  const [pendingResetConfirm, setPendingResetConfirm] = useState(false);

  const handleBnaRateChange = (cuotas: number, val: string) => {
    const num = parseFloat(val) || 0;
    setFormState((prev) => ({
      ...prev,
      rates: {
        ...prev.rates,
        bnaRates: {
          ...(prev.rates.bnaRates || DEFAULT_BNA_RATES),
          [cuotas]: num,
        },
      },
    }));
  };

  const handleRateChange = (field: keyof CommercialConfig['rates'], val: string) => {
    const num = parseFloat(val) || 0;
    setFormState((prev) => ({
      ...prev,
      rates: {
        ...prev.rates,
        [field]: num,
      },
    }));
  };

  const handleBusinessChange = (field: keyof CommercialConfig['businessInfo'], val: string) => {
    setFormState((prev) => ({
      ...prev,
      businessInfo: {
        ...prev.businessInfo,
        [field]: val,
      },
    }));
  };

  const handleSalesChange = (field: keyof CommercialConfig['salesSettings'], val: any) => {
    setFormState((prev) => ({
      ...prev,
      salesSettings: {
        ...prev.salesSettings,
        [field]: val,
      },
    }));
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    updateConfig(formState);
    setSaveNotification('¡Configuración guardada exitosamente! Las nuevas tasas y parámetros ya están activos en toda la aplicación.');
    setTimeout(() => {
      setSaveNotification(null);
    }, 4500);
  };

  const handleConfirmReset = () => {
    setFormState(DEFAULT_COMMERCIAL_CONFIG);
    updateConfig(DEFAULT_COMMERCIAL_CONFIG);
    setPendingResetConfirm(false);
    setSaveNotification('Se restauraron las tasas a los valores de fábrica (+10% en 4c Pampa, +20% s/4c en 20c, etc.).');
    setTimeout(() => {
      setSaveNotification(null);
    }, 4500);
  };

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* Banner de Notificación */}
      {saveNotification && (
        <div className="p-3 bg-[#e8f3e9] border-2 border-slate-300 text-slate-900 font-bold text-xs flex items-center justify-between shadow-xs">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-[#2e7d32]" />
            <span>{saveNotification}</span>
          </div>
        </div>
      )}

      <form onSubmit={handleSave} className="space-y-6">
        
        {/* SECCIÓN 1: FINANCIACIÓN Y TASAS */}
        <div className="bg-white border-2 border-slate-200 p-5 space-y-4 shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
            <div className="flex items-center gap-2">
              <Percent className="w-5 h-5 text-slate-900" />
              <div>
                <h3 className="font-mono font-black text-sm uppercase text-[#111111]">
                  Tasas de Referencia para Cálculo Rápido Temporal
                </h3>
                <p className="text-[11px] text-[#555555]">
                  Nunca reemplazan ni inventan precios del Excel por defecto. Solo se aplican al activar «Estimar / Cálculo rápido temporal» en planes faltantes.
                </p>
              </div>
            </div>
            <span className="text-[10px] font-mono bg-slate-100 text-slate-900 font-bold px-2 py-0.5 border border-slate-200 whitespace-nowrap">
              Opt-in Temporal
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            
            {/* Banco Pampa 4 Cuotas */}
            <div className="p-3 bg-[#eff6ff] border border-[#93c5fd] space-y-1">
              <label className="text-[11px] font-black uppercase text-[#1e40af] block">
                Banco Pampa · 4 Cuotas (+%)
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  max="150"
                  value={formState.rates.pampa4RecargoPercent}
                  onChange={(e) => handleRateChange('pampa4RecargoPercent', e.target.value)}
                  className="w-full text-base sm:text-sm font-mono font-bold p-2 sm:p-1.5 bg-white border border-[#93c5fd] focus:border-[#1e40af] outline-hidden"
                />
                <span className="font-mono font-bold text-xs text-[#1e40af]">%</span>
              </div>
              <span className="text-[10px] text-[#3b82f6] block">
                Recargo sobre precio contado (actual: {formState.rates.pampa4RecargoPercent}%)
              </span>
            </div>

            {/* Banco Pampa 20 Cuotas */}
            <div className="p-3 bg-[#ecfdf5] border border-[#6ee7b7] space-y-1">
              <label className="text-[11px] font-black uppercase text-[#065f46] block">
                Banco Pampa · 20 Cuotas (% s/4c)
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  max="150"
                  value={formState.rates.pampa20Sobre4Percent}
                  onChange={(e) => handleRateChange('pampa20Sobre4Percent', e.target.value)}
                  className="w-full text-base sm:text-sm font-mono font-bold p-2 sm:p-1.5 bg-white border border-[#6ee7b7] focus:border-[#065f46] outline-hidden"
                />
                <span className="font-mono font-bold text-xs text-[#065f46]">%</span>
              </div>
              <span className="text-[10px] text-[#059669] block">
                Porcentaje sobre el valor total de 4 cuotas (actual: {formState.rates.pampa20Sobre4Percent}%)
              </span>
            </div>

            {/* Condición Menonita */}
            <div className="p-3 bg-[#fffbeb] border border-[#fde68a] space-y-1">
              <label className="text-[11px] font-black uppercase text-[#92400e] block">
                Condición Menonita (+%)
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  max="50"
                  value={formState.rates.menonitaPercent}
                  onChange={(e) => handleRateChange('menonitaPercent', e.target.value)}
                  className="w-full text-base sm:text-sm font-mono font-bold p-2 sm:p-1.5 bg-white border border-[#fde68a] focus:border-[#92400e] outline-hidden"
                />
                <span className="font-mono font-bold text-xs text-[#92400e]">%</span>
              </div>
              <span className="text-[10px] text-[#b45309] block">
                Recargo agropecuario/colonia (actual: +{formState.rates.menonitaPercent}%)
              </span>
            </div>

            {/* BNA Complete Rates Section */}
            <div className="col-span-full mt-2 p-4 bg-[#f0fdf4] border-2 border-[#86efac] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#bbf7d0] pb-2">
                <div>
                  <h4 className="text-xs font-black uppercase tracking-wider text-slate-900">
                    Convenio Banco de la Nación Argentina (BNA) · Tasas de Referencia
                  </h4>
                  <p className="text-[11px] text-emerald-700 mt-0.5">
                    Fórmula oficial para cálculo temporal: Retención = Tasa × 1.21 (IVA 21%) · Recargo = [1 / (1 - Retención)] - 1.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setFormState((prev) => ({
                      ...prev,
                      rates: {
                        ...prev.rates,
                        bnaRates: { ...DEFAULT_BNA_RATES },
                      },
                    }));
                  }}
                  className="text-[10px] font-bold text-[#166534] hover:text-[#14532d] underline hover:no-underline"
                >
                  Restablecer tasas oficiales BNA
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-2.5">
                {BNA_AVAILABLE_CUOTAS.map((c) => {
                  const currentRate = formState.rates.bnaRates?.[c] ?? DEFAULT_BNA_RATES[c as BNACuotaNumber] ?? 0;
                  const sampleCalc = calculateBNACuota(100000, c, formState.rates.bnaRates);
                  return (
                    <div
                      key={c}
                      className="p-2.5 bg-white border border-[#bbf7d0] rounded shadow-xs flex flex-col justify-between"
                    >
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-[11px] font-black uppercase text-[#166534]">
                            {c} Cuotas
                          </span>
                          <span className="text-[9.5px] font-mono font-bold px-1 py-0.5 bg-[#dcfce7] text-emerald-700 rounded">
                            +{sampleCalc.recargoPercent.toFixed(2)}%
                          </span>
                        </div>
                        <label className="text-[9px] uppercase font-bold text-[#4b5563] block mb-0.5">
                          Tasa Directa (%)
                        </label>
                        <div className="flex items-center gap-1">
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            max="100"
                            value={currentRate}
                            onChange={(e) => handleBnaRateChange(c, e.target.value)}
                            className="w-full text-base sm:text-xs font-mono font-bold p-1.5 sm:p-1 bg-[#f9fafb] border border-[#d1d5db] outline-hidden focus:border-[#16a34a] focus:bg-white"
                          />
                          <span className="font-mono text-[10px] text-[#374151] font-bold">%</span>
                        </div>
                      </div>

                      <div className="mt-2 pt-1.5 border-t border-[#f3f4f6] text-[9.5px] text-[#4b5563] space-y-0.5 font-mono tabular-nums">
                        <div className="text-[8.5px] text-[#6b7280] font-sans">Ej. $100.000:</div>
                        <div className="font-bold text-[#111827]">
                          {c}x {formatCurrency(sampleCalc.valorCuota)}
                        </div>
                        <div className="text-[9px] text-emerald-700 font-semibold">
                          Final: {formatCurrency(sampleCalc.precioConRecargo)}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Cheques 30d */}
            <div className="p-3 bg-[#f8fafc] border border-[#cbd5e1] space-y-1">
              <label className="text-[11px] font-black uppercase text-[#334155] block">
                Cheque 30 días (+%)
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.5"
                  min="0"
                  max="50"
                  value={formState.rates.cheque30Percent}
                  onChange={(e) => handleRateChange('cheque30Percent', e.target.value)}
                  className="w-full text-base sm:text-sm font-mono font-bold p-2 sm:p-1.5 bg-white border border-[#cbd5e1] outline-hidden"
                />
                <span className="font-mono font-bold text-xs text-[#334155]">%</span>
              </div>
            </div>

            {/* Cheques 60d */}
            <div className="p-3 bg-[#f8fafc] border border-[#cbd5e1] space-y-1">
              <label className="text-[11px] font-black uppercase text-[#334155] block">
                Cheque 60 días (+%)
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.5"
                  min="0"
                  max="60"
                  value={formState.rates.cheque60Percent}
                  onChange={(e) => handleRateChange('cheque60Percent', e.target.value)}
                  className="w-full text-base sm:text-sm font-mono font-bold p-2 sm:p-1.5 bg-white border border-[#cbd5e1] outline-hidden"
                />
                <span className="font-mono font-bold text-xs text-[#334155]">%</span>
              </div>
            </div>

            {/* Cheques 90d */}
            <div className="p-3 bg-[#f8fafc] border border-[#cbd5e1] space-y-1">
              <label className="text-[11px] font-black uppercase text-[#334155] block">
                Cheque 90 días (+%)
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.5"
                  min="0"
                  max="80"
                  value={formState.rates.cheque90Percent}
                  onChange={(e) => handleRateChange('cheque90Percent', e.target.value)}
                  className="w-full text-base sm:text-sm font-mono font-bold p-2 sm:p-1.5 bg-white border border-[#cbd5e1] outline-hidden"
                />
                <span className="font-mono font-bold text-xs text-[#334155]">%</span>
              </div>
            </div>

            {/* Cheques 120d */}
            <div className="p-3 bg-[#f8fafc] border border-[#cbd5e1] space-y-1">
              <label className="text-[11px] font-black uppercase text-[#334155] block">
                Cheque 120 días (+%)
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.5"
                  min="0"
                  max="100"
                  value={formState.rates.cheque120Percent}
                  onChange={(e) => handleRateChange('cheque120Percent', e.target.value)}
                  className="w-full text-base sm:text-sm font-mono font-bold p-2 sm:p-1.5 bg-white border border-[#cbd5e1] outline-hidden"
                />
                <span className="font-mono font-bold text-xs text-[#334155]">%</span>
              </div>
            </div>

            {/* Descuento Mayorista */}
            <div className="p-3 bg-[#fef2f2] border border-[#fecaca] space-y-1">
              <label className="text-[11px] font-black uppercase text-[#991b1b] block">
                Descuento Mayorista Default (-%)
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.5"
                  min="0"
                  max="50"
                  value={formState.rates.mayoristaDiscountPercent}
                  onChange={(e) => handleRateChange('mayoristaDiscountPercent', e.target.value)}
                  className="w-full text-base sm:text-sm font-mono font-bold p-2 sm:p-1.5 bg-white border border-[#fecaca] outline-hidden"
                />
                <span className="font-mono font-bold text-xs text-[#991b1b]">%</span>
              </div>
              <span className="text-[10px] text-[#dc2626] block">
                Solo al activar estimación temporal si falta precio mayorista en Excel (-{formState.rates.mayoristaDiscountPercent}%)
              </span>
            </div>

          </div>
        </div>

        {/* SECCIÓN 2: DATOS DEL NEGOCIO Y COMPROBANTES */}
        <div className="bg-white border-2 border-slate-200 p-5 space-y-4 shadow-2xs">
          <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
            <Building2 className="w-5 h-5 text-slate-900" />
            <div>
              <h3 className="font-mono font-black text-sm uppercase text-[#111111]">
                Datos de la Empresa para Comprobantes y Remitos
              </h3>
              <p className="text-[11px] text-[#666666]">
                Estos datos aparecen en el encabezado y pie de página de los comprobantes impresos o enviados por WhatsApp.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-bold text-[#111111] block mb-1">
                Nombre de la Empresa / Razón Social:
              </label>
              <input
                type="text"
                value={formState.businessInfo.companyName}
                onChange={(e) => handleBusinessChange('companyName', e.target.value)}
                className="w-full text-base sm:text-xs p-2 bg-slate-50 border border-slate-200 rounded-2xl focus:border-slate-300 font-bold"
              />
            </div>

            <div>
              <label className="text-xs font-bold text-[#111111] block mb-1">
                CUIT:
              </label>
              <input
                type="text"
                value={formState.businessInfo.cuit}
                onChange={(e) => handleBusinessChange('cuit', e.target.value)}
                className="w-full text-base sm:text-xs p-2 bg-slate-50 border border-slate-200 rounded-2xl focus:border-slate-300 font-mono"
              />
            </div>

            <div>
              <label className="text-xs font-bold text-[#111111] block mb-1">
                Dirección Comercial:
              </label>
              <input
                type="text"
                value={formState.businessInfo.address}
                onChange={(e) => handleBusinessChange('address', e.target.value)}
                className="w-full text-base sm:text-xs p-2 bg-slate-50 border border-slate-200 rounded-2xl focus:border-slate-300"
              />
            </div>

            <div>
              <label className="text-xs font-bold text-[#111111] block mb-1">
                Teléfono de Línea:
              </label>
              <input
                type="text"
                value={formState.businessInfo.phone}
                onChange={(e) => handleBusinessChange('phone', e.target.value)}
                className="w-full text-base sm:text-xs p-2 bg-slate-50 border border-slate-200 rounded-2xl focus:border-slate-300"
              />
            </div>

            <div>
              <label className="text-xs font-bold text-[#111111] block mb-1">
                WhatsApp Comercial:
              </label>
              <input
                type="text"
                value={formState.businessInfo.whatsapp}
                onChange={(e) => handleBusinessChange('whatsapp', e.target.value)}
                className="w-full text-base sm:text-xs p-2 bg-slate-50 border border-slate-200 rounded-2xl focus:border-slate-300"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="text-xs font-bold text-[#111111] block mb-1">
                Leyenda de Calidad / Pie de Remito:
              </label>
              <textarea
                rows={2}
                value={formState.businessInfo.receiptFooterNote}
                onChange={(e) => handleBusinessChange('receiptFooterNote', e.target.value)}
                className="w-full text-base sm:text-xs p-2 bg-slate-50 border border-slate-200 rounded-2xl focus:border-slate-300"
              />
            </div>
          </div>
        </div>

        {/* SECCIÓN 3: PARÁMETROS DEL PUNTO DE VENTA (POS) Y CAJA */}
        <div className="bg-white border-2 border-slate-200 p-5 space-y-4 shadow-2xs">
          <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
            <Store className="w-5 h-5 text-slate-900" />
            <div>
              <h3 className="font-mono font-black text-sm uppercase text-[#111111]">
                Parámetros de Ventas y Control de Stock
              </h3>
              <p className="text-[11px] text-[#666666]">
                Configurá el prefijo de tickets, políticas de stock y sucursal predeterminada para el mostrador.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="text-xs font-bold text-[#111111] block mb-1">
                Prefijo de Comprobantes:
              </label>
              <input
                type="text"
                value={formState.salesSettings.invoicePrefix}
                onChange={(e) => handleSalesChange('invoicePrefix', e.target.value)}
                className="w-full text-base sm:text-xs p-2 bg-slate-50 border border-slate-200 rounded-2xl font-mono font-bold"
                placeholder="VTA-"
              />
            </div>

            <div>
              <label className="text-xs font-bold text-[#111111] block mb-1">
                Sucursal Predeterminada:
              </label>
              <select
                value={formState.salesSettings.defaultBranch}
                onChange={(e) => handleSalesChange('defaultBranch', e.target.value)}
                className="w-full text-base sm:text-xs p-2 bg-slate-50 border border-slate-200 rounded-2xl font-bold"
              >
                <option value="local">Local (Casa Central)</option>
                <option value="santaRosa">Santa Rosa</option>
                <option value="america">América</option>
              </select>
            </div>

            <div>
              <label className="text-xs font-bold text-[#111111] block mb-1">
                Fondo Sugerido Apertura de Caja:
              </label>
              <div className="flex items-center gap-1.5">
                <span className="font-mono font-bold text-xs text-[#555]">$</span>
                <input
                  type="number"
                  inputMode="decimal"
                  step="1000"
                  min="0"
                  value={formState.salesSettings.suggestedInitialCash}
                  onChange={(e) => handleSalesChange('suggestedInitialCash', parseFloat(e.target.value) || 0)}
                  className="w-full text-base sm:text-xs p-2 bg-slate-50 border border-slate-200 rounded-2xl font-mono font-bold"
                />
              </div>
            </div>
          </div>
        </div>

        {/* BOTONES DE ACCIÓN */}
        <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-between gap-3 bg-slate-200 p-3 sm:p-4 border border-slate-200">
          {pendingResetConfirm ? (
            <div className="flex flex-wrap items-center gap-2 bg-red-50 border border-red-300 px-3 py-2">
              <span className="text-xs font-bold text-red-900">¿Restaurar tasas de fábrica?</span>
              <button
                type="button"
                onClick={() => setPendingResetConfirm(false)}
                className="min-h-[40px] px-3 bg-white border border-gray-300 text-xs font-bold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmReset}
                className="min-h-[40px] px-3 bg-red-700 text-white text-xs font-black uppercase cursor-pointer"
              >
                Sí, restaurar
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setPendingResetConfirm(true)}
              className="min-h-[44px] px-4 py-2 bg-white hover:bg-slate-50 border border-slate-200 text-[#991b1b] font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Restaurar Valores de Fábrica</span>
            </button>
          )}

          <button
            type="submit"
            className="min-h-[48px] px-6 py-2.5 bg-slate-900 hover:bg-slate-800 active:bg-slate-950 text-emerald-300 font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer shadow-md transition-colors whitespace-nowrap"
          >
            <Save className="w-4 h-4 shrink-0" />
            <span>Guardar Configuración Comercial</span>
          </button>
        </div>

      </form>

      {/* SECCIÓN DEDICADA: CALIBRACIÓN Y ARRASTRE DE HOJA A5 PREIMPRESA */}
      <A5CalibrationConfigSection />
    </div>
  );
};
