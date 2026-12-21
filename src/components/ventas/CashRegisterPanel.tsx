import React, { useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Lock,
  Unlock,
  Wallet,
} from 'lucide-react';
import type { CashRegisterShift } from '../../types';
import { formatCurrency } from '../../utils/formatters';

interface CashRegisterPanelProps {
  shifts: CashRegisterShift[];
  activeShift: CashRegisterShift | null;
  suggestedInitialCash: number;
  operatorUsername: string;
  onOpenShift: (params: {
    initialCash: number;
    branch: 'local' | 'santaRosa' | 'america' | 'all';
    notes?: string;
  }) => Promise<void>;
  onCloseShift: (params: {
    shiftId: string;
    actualCash: number;
    notes?: string;
  }) => Promise<void>;
}

export const CashRegisterPanel: React.FC<CashRegisterPanelProps> = ({
  shifts,
  activeShift,
  suggestedInitialCash,
  operatorUsername,
  onOpenShift,
  onCloseShift,
}) => {
  const [initialCashInput, setInitialCashInput] = useState<string>(
    String(suggestedInitialCash || 50000)
  );
  const [shiftBranch, setShiftBranch] = useState<'all' | 'santaRosa' | 'america' | 'local'>('all');
  const [openNotes, setOpenNotes] = useState('');
  const [actualCashInput, setActualCashInput] = useState<string>('');
  const [closeNotes, setCloseNotes] = useState('');
  const [confirmingClose, setConfirmingClose] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const parsedActual = parseFloat(actualCashInput);
  const liveDiff =
    activeShift && Number.isFinite(parsedActual)
      ? Math.round(parsedActual - activeShift.expectedCash)
      : null;

  const handleOpen = async (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Math.max(0, parseFloat(initialCashInput) || 0);
    setIsSubmitting(true);
    try {
      await onOpenShift({
        initialCash: amount,
        branch: shiftBranch,
        notes: openNotes.trim() || undefined,
      });
      setOpenNotes('');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleClose = async () => {
    if (!activeShift) return;
    const actual = Number.isFinite(parsedActual) && parsedActual >= 0 ? parsedActual : activeShift.expectedCash;
    setIsSubmitting(true);
    try {
      await onCloseShift({
        shiftId: activeShift.id,
        actualCash: actual,
        notes: closeNotes.trim() || undefined,
      });
      setConfirmingClose(false);
      setActualCashInput('');
      setCloseNotes('');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="grid grid-cols-1 @3xl:grid-cols-12 gap-3 @2xl:gap-4 items-start">
      {/* Left: Active Shift State & Arqueo */}
      <div className="@3xl:col-span-5 bg-white border border-slate-200 rounded-2xl shadow-xs p-4 space-y-4">
        <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <Wallet className="w-4 h-4 text-indigo-600" />
            <h3 className="text-sm font-bold text-slate-900">
              Turno de Caja Actual
            </h3>
          </div>
          <span
            className={`px-2.5 py-0.5 rounded-lg text-xs font-bold border ${
              activeShift
                ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                : 'bg-slate-100 border-slate-200 text-slate-600'
            }`}
          >
            {activeShift ? 'Caja abierta' : 'Caja cerrada'}
          </span>
        </div>

        {!activeShift ? (
          <form onSubmit={handleOpen} className="space-y-3">
            <p className="text-xs text-slate-600 leading-relaxed">
              Abrí una jornada para agrupar las ventas en efectivo y realizar el arqueo físico al cierre del día.
            </p>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Fondo inicial de efectivo ($)
              </label>
              <input
                type="number"
                min={0}
                step={500}
                inputMode="decimal"
                value={initialCashInput}
                onChange={(e) => setInitialCashInput(e.target.value)}
                className="w-full min-h-[44px] @2xl:min-h-[40px] bg-slate-50 focus:bg-white border border-slate-200 focus:border-sky-500 rounded-xl px-3 font-mono font-black text-base @2xl:text-sm tabular-nums outline-hidden"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Sucursal / Caja
              </label>
              <select
                value={shiftBranch}
                onChange={(e) => setShiftBranch(e.target.value as any)}
                className="w-full min-h-[44px] @2xl:min-h-[40px] bg-slate-50 border border-slate-200 rounded-xl px-3 text-base @2xl:text-xs font-semibold outline-hidden cursor-pointer"
              >
                <option value="all">Caja General (Todas las Sucursales)</option>
                <option value="santaRosa">Santa Rosa (La Pampa)</option>
                <option value="america">América (Buenos Aires)</option>
                <option value="local">Casa Central / Local</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Nota de apertura (opcional)
              </label>
              <input
                type="text"
                value={openNotes}
                onChange={(e) => setOpenNotes(e.target.value)}
                placeholder="Ej: Cambio chico preparado..."
                className="w-full min-h-[44px] @2xl:min-h-[38px] bg-slate-50 focus:bg-white border border-slate-200 focus:border-sky-500 rounded-xl px-3 text-base @2xl:text-xs outline-hidden"
              />
            </div>

            <div className="flex items-center justify-between text-xs text-slate-500 pt-1">
              <span>Responsable de apertura:</span>
              <strong className="text-slate-900">{operatorUsername}</strong>
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full min-h-[46px] bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-sm rounded-xl flex items-center justify-center gap-2 cursor-pointer transition-colors shadow-xs"
            >
              <Unlock className="w-4 h-4" />
              <span>{isSubmitting ? 'Abriendo...' : 'Abrir turno de caja'}</span>
            </button>
          </form>
        ) : (
          <div className="space-y-4">
            {/* Active Shift Summary */}
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-slate-500">Turno N°:</span>
                <strong className="font-mono text-slate-900">{activeShift.id}</strong>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-slate-500">Apertura:</span>
                <span className="font-mono tabular-nums text-right">
                  {new Date(activeShift.openedAt).toLocaleString('es-AR')} ({activeShift.openedBy})
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500">Fondo Inicial:</span>
                <strong className="font-mono tabular-nums">
                  {formatCurrency(activeShift.initialCash)}
                </strong>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200">
                <span className="font-bold text-slate-900">Efectivo Esperado:</span>
                <strong className="font-mono text-base font-black text-emerald-700 tabular-nums">
                  {formatCurrency(activeShift.expectedCash)}
                </strong>
              </div>
            </div>

            {/* Payment Breakdown during Active Shift */}
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="border border-emerald-200 bg-emerald-50/50 rounded-xl p-2.5">
                <span className="text-[11px] font-semibold text-emerald-700 block">
                  Ventas Efectivo
                </span>
                <strong className="font-mono font-black text-sm text-emerald-800 tabular-nums">
                  {formatCurrency(activeShift.totalCashSales)}
                </strong>
              </div>
              <div className="border border-slate-200 bg-slate-50/60 rounded-xl p-2.5">
                <span className="text-[11px] font-semibold text-slate-500 block">
                  Tarjetas y Cuotas
                </span>
                <strong className="font-mono font-black text-sm text-slate-900 tabular-nums">
                  {formatCurrency(activeShift.totalCardSales)}
                </strong>
              </div>
              <div className="border border-slate-200 bg-slate-50/60 rounded-xl p-2.5">
                <span className="text-[11px] font-semibold text-slate-500 block">
                  Transferencias / MP
                </span>
                <strong className="font-mono font-black text-sm text-slate-900 tabular-nums">
                  {formatCurrency(activeShift.totalTransferSales)}
                </strong>
              </div>
              <div className="border border-slate-200 bg-slate-50/60 rounded-xl p-2.5">
                <span className="text-[11px] font-semibold text-slate-500 block">
                  Cheques ({activeShift.totalSalesCount} vtas.)
                </span>
                <strong className="font-mono font-black text-sm text-slate-900 tabular-nums">
                  {formatCurrency(activeShift.totalChequeSales + activeShift.totalOtherSales)}
                </strong>
              </div>
            </div>

            {/* Arqueo & Closing Form */}
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5 space-y-2.5">
              <span className="text-xs font-bold text-slate-900 block">
                Arqueo físico y cierre
              </span>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label className="text-xs font-semibold text-slate-600">
                    Efectivo real contado ($)
                  </label>
                  <button
                    type="button"
                    onClick={() => setActualCashInput(String(activeShift.expectedCash))}
                    className="min-h-[32px] px-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-700 hover:bg-emerald-100 cursor-pointer whitespace-nowrap"
                  >
                    Igualar esperado
                  </button>
                </div>
                <input
                  type="number"
                  min={0}
                  step={100}
                  inputMode="decimal"
                  value={actualCashInput}
                  onChange={(e) => setActualCashInput(e.target.value)}
                  placeholder={`Esperado: ${formatCurrency(activeShift.expectedCash)}`}
                  className="w-full min-h-[44px] @2xl:min-h-[40px] bg-white border border-slate-200 focus:border-sky-500 rounded-xl px-3 font-mono font-black text-base @2xl:text-sm tabular-nums outline-hidden"
                />
              </div>

              {liveDiff !== null && (
                <div
                  className={`px-3 py-2 rounded-xl border text-xs font-mono font-bold flex items-center justify-between tabular-nums ${
                    liveDiff === 0
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                      : liveDiff > 0
                      ? 'bg-sky-50 border-sky-200 text-sky-800'
                      : 'bg-rose-50 border-rose-200 text-rose-800'
                  }`}
                >
                  <span>
                    {liveDiff === 0
                      ? 'Cuadra exacto'
                      : liveDiff > 0
                      ? 'Sobrante de caja'
                      : 'Faltante de caja'}
                  </span>
                  <span>{liveDiff > 0 ? `+${formatCurrency(liveDiff)}` : formatCurrency(liveDiff)}</span>
                </div>
              )}

              <input
                type="text"
                value={closeNotes}
                onChange={(e) => setCloseNotes(e.target.value)}
                placeholder="Observaciones de cierre (opcional)..."
                className="w-full min-h-[44px] @2xl:min-h-[38px] bg-white border border-slate-200 rounded-xl px-3 text-base @2xl:text-xs outline-hidden"
              />

              {confirmingClose ? (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl space-y-2">
                  <div className="text-xs font-bold text-rose-900">
                    ¿Confirmás el cierre definitivo del turno {activeShift.id}?
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmingClose(false)}
                      className="flex-1 min-h-[44px] bg-white border border-slate-200 rounded-xl text-xs font-bold cursor-pointer"
                    >
                      Volver
                    </button>
                    <button
                      type="button"
                      disabled={isSubmitting}
                      onClick={handleClose}
                      className="flex-1 min-h-[44px] bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      {isSubmitting ? 'Cerrando...' : 'Cerrar turno'}
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmingClose(true)}
                  className="w-full min-h-[46px] bg-rose-600 hover:bg-rose-700 text-white font-bold text-sm rounded-xl flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Lock className="w-4 h-4" />
                  <span>Cerrar turno y guardar arqueo</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Right: Shifts Ledger */}
      <div className="@3xl:col-span-7 bg-white border border-slate-200 rounded-2xl shadow-xs p-4 space-y-3">
        <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-slate-600" />
            <h3 className="text-sm font-bold text-slate-900">
              Historial de Turnos y Arqueos ({shifts.length})
            </h3>
          </div>
        </div>

        {shifts.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-500">
            Todavía no hay turnos registrados. Abrí un turno para comenzar a llevar la caja.
          </div>
        ) : (
          <div className="space-y-2.5">
            {shifts.map((sh) => (
              <div
                key={sh.id}
                className="border border-slate-200 bg-slate-50 rounded-2xl p-3.5 space-y-2 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-black text-slate-900">{sh.id}</span>
                    <span className="text-xs text-slate-500">{sh.branchName || 'General'}</span>
                  </div>
                  <span
                    className={`px-2.5 py-0.5 rounded-lg text-xs font-bold border flex items-center gap-1 ${
                      sh.isClosed
                        ? 'bg-slate-100 border-slate-200 text-slate-600'
                        : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                    }`}
                  >
                    {!sh.isClosed && <CheckCircle2 className="w-3 h-3" />}
                    <span>{sh.isClosed ? 'Cerrado' : 'Activo'}</span>
                  </span>
                </div>

                <div className="grid grid-cols-2 @md:grid-cols-5 gap-2 text-[11px] font-mono tabular-nums pt-1 border-t border-slate-200">
                  <div>
                    <span className="font-sans text-[#666666] block">Apertura</span>
                    <strong>{sh.date}</strong>
                    <span className="block text-[10px] text-[#666666]">{sh.openedBy}</span>
                  </div>
                  <div>
                    <span className="font-sans text-[#666666] block">Fondo Inicial</span>
                    <strong>{formatCurrency(sh.initialCash)}</strong>
                  </div>
                  <div>
                    <span className="font-sans text-[#666666] block">Esperado Efectivo</span>
                    <strong className="text-emerald-700">{formatCurrency(sh.expectedCash)}</strong>
                  </div>
                  <div>
                    <span className="font-sans text-[#666666] block">Contado Real</span>
                    <strong>
                      {sh.actualCash !== undefined ? formatCurrency(sh.actualCash) : '—'}
                    </strong>
                  </div>
                  <div>
                    <span className="font-sans text-[#666666] block">Diferencia</span>
                    <strong
                      className={
                        (sh.difference || 0) < 0
                          ? 'text-red-700'
                          : (sh.difference || 0) > 0
                          ? 'text-blue-700'
                          : 'text-emerald-700'
                      }
                    >
                      {sh.difference !== undefined ? formatCurrency(sh.difference) : '—'}
                    </strong>
                  </div>
                </div>

                {sh.notes && (
                  <div className="text-[11px] text-[#555555] pt-1 border-t border-slate-200">
                    Notas: {sh.notes}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
