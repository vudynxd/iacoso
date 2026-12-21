import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  CreditCard,
  Percent,
  Plus,
  Split,
  Trash2,
} from 'lucide-react';
import type { PaymentSplitItem, SinglePaymentMethod } from '../../types';
import { formatCurrency } from '../../utils/formatters';
import {
  PAYMENT_GROUP_LABELS,
  PAYMENT_LABEL_MAP,
  PAYMENT_METHOD_META,
  PaymentCategoryGroup,
  SplitPaymentEvaluation,
  getInstallmentSummary,
} from './salesUtils';

interface SalePaymentPanelProps {
  subtotalAmount: number;
  discountAmount: number;
  surchargeAmount: number;
  totalAmount: number;
  onChangeDiscount: (val: number) => void;
  onChangeSurcharge: (val: number) => void;
  isSplitPayment: boolean;
  onToggleSplitPayment: (isSplit: boolean) => void;
  singleMethod: SinglePaymentMethod;
  onSelectSingleMethod: (method: SinglePaymentMethod) => void;
  paymentMeta: {
    chequePlazos: string;
    chequeBanco: string;
    chequeNumero: string;
    transferRef: string;
    mpOperationId: string;
    cardBrand: string;
    cardCoupon: string;
    observaciones: string;
  };
  onChangePaymentMeta: (patch: Partial<SalePaymentPanelProps['paymentMeta']>) => void;
  splits: PaymentSplitItem[];
  onChangeSplits: (next: PaymentSplitItem[]) => void;
  splitEvaluation: SplitPaymentEvaluation;
  getMethodRefTotal: (method: SinglePaymentMethod) => number;
}

const GROUPS_ORDER: PaymentCategoryGroup[] = ['contado', 'pampa', 'bna', 'cheques', 'especial'];

const GROUP_THEME: Record<
  PaymentCategoryGroup,
  { tabActive: string; tabIdle: string; methodActive: string; checkColor: string; accentText: string }
> = {
  contado: {
    tabActive: 'bg-emerald-600 text-white shadow-2xs',
    tabIdle: 'text-emerald-800 hover:bg-emerald-50',
    methodActive: 'bg-emerald-50 border-emerald-500 text-emerald-950 ring-1 ring-emerald-500/20',
    checkColor: 'text-emerald-600',
    accentText: 'text-emerald-700',
  },
  pampa: {
    tabActive: 'bg-amber-600 text-white shadow-2xs',
    tabIdle: 'text-amber-800 hover:bg-amber-50',
    methodActive: 'bg-amber-50 border-amber-500 text-amber-950 ring-1 ring-amber-500/20',
    checkColor: 'text-amber-600',
    accentText: 'text-amber-700',
  },
  bna: {
    tabActive: 'bg-sky-600 text-white shadow-2xs',
    tabIdle: 'text-sky-800 hover:bg-sky-50',
    methodActive: 'bg-sky-50 border-sky-500 text-sky-950 ring-1 ring-sky-500/20',
    checkColor: 'text-sky-600',
    accentText: 'text-sky-700',
  },
  cheques: {
    tabActive: 'bg-indigo-600 text-white shadow-2xs',
    tabIdle: 'text-indigo-800 hover:bg-indigo-50',
    methodActive: 'bg-indigo-50 border-indigo-500 text-indigo-950 ring-1 ring-indigo-500/20',
    checkColor: 'text-indigo-600',
    accentText: 'text-indigo-700',
  },
  especial: {
    tabActive: 'bg-slate-800 text-white shadow-2xs',
    tabIdle: 'text-slate-700 hover:bg-slate-100',
    methodActive: 'bg-slate-100 border-slate-700 text-slate-950 ring-1 ring-slate-700/15',
    checkColor: 'text-slate-700',
    accentText: 'text-slate-700',
  },
};

function needsChequeFields(m: SinglePaymentMethod): boolean {
  return m === 'cheque' || m.startsWith('cheque_');
}

function needsCardFields(m: SinglePaymentMethod): boolean {
  return m === 'debito' || m.startsWith('credito_') || m.startsWith('bna_');
}

function needsMpFields(m: SinglePaymentMethod): boolean {
  return m === 'mp_qr' || m === 'mp_tarjeta';
}

function needsTransferFields(m: SinglePaymentMethod): boolean {
  return m === 'transferencia';
}

export const SalePaymentPanel: React.FC<SalePaymentPanelProps> = ({
  subtotalAmount,
  discountAmount,
  surchargeAmount,
  totalAmount,
  onChangeDiscount,
  onChangeSurcharge,
  isSplitPayment,
  onToggleSplitPayment,
  singleMethod,
  onSelectSingleMethod,
  paymentMeta,
  onChangePaymentMeta,
  splits,
  onChangeSplits,
  splitEvaluation,
  getMethodRefTotal,
}) => {
  const activeMetaGroup =
    PAYMENT_METHOD_META.find((m) => m.id === singleMethod)?.group || 'contado';
  const [selectedGroup, setSelectedGroup] = useState<PaymentCategoryGroup>(activeMetaGroup);
  const [showAdjustment, setShowAdjustment] = useState(discountAmount > 0 || surchargeAmount > 0);
  const [showPaymentRef, setShowPaymentRef] = useState(false);
  const [expandedSplitId, setExpandedSplitId] = useState<string | null>(null);

  const visibleMethods = PAYMENT_METHOD_META.filter((m) => m.group === selectedGroup);
  const activeTheme = GROUP_THEME[selectedGroup];

  const { splitsSum, totalCoveredPct, remainingPct, referenceTotal, diffAmount, isBalanced } =
    splitEvaluation;
  const singleInstallment = getInstallmentSummary(singleMethod, totalAmount);

  const formatPct = (val: number) => {
    const rounded = Math.round(val * 10) / 10;
    return Number.isInteger(rounded) ? `${rounded}` : rounded.toFixed(1).replace('.', ',');
  };

  const hasOptionalMeta =
    needsTransferFields(singleMethod) ||
    needsMpFields(singleMethod) ||
    needsCardFields(singleMethod);
  const hasAnyMetaValue = Boolean(
    paymentMeta.transferRef ||
      paymentMeta.mpOperationId ||
      paymentMeta.cardBrand ||
      paymentMeta.cardCoupon
  );

  const handleAddSplit = () => {
    const newId = `sp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const defaultMethod: SinglePaymentMethod =
      splits.length > 0 ? splits[splits.length - 1].method : singleMethod;
    const methodRef = getMethodRefTotal(defaultMethod);
    const nextAmount =
      remainingPct > 0.1 && methodRef > 0
        ? Math.max(0, Math.round((remainingPct / 100) * methodRef))
        : 0;
    onChangeSplits([
      ...splits,
      {
        id: newId,
        method: defaultMethod,
        amount: nextAmount,
      },
    ]);
  };

  const handleUpdateSplit = (id: string, patch: Partial<PaymentSplitItem>) => {
    onChangeSplits(splits.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  };

  const handleChangeSplitMethod = (id: string, nextMethod: SinglePaymentMethod) => {
    const rowEval = splitEvaluation.rows.find((r) => r.id === id);
    const nextRef = getMethodRefTotal(nextMethod);
    if (rowEval && rowEval.amount > 0 && rowEval.methodRefTotal > 0 && nextRef > 0) {
      // Preserve this row's share % relative to the newly selected payment method's full price
      const scaledAmount = Math.round((rowEval.sharePct / 100) * nextRef);
      handleUpdateSplit(id, { method: nextMethod, amount: scaledAmount });
      return;
    }
    handleUpdateSplit(id, { method: nextMethod });
  };

  const handleChangeSplitPercent = (id: string, nextPct: number, methodRefTotal: number) => {
    const clampedPct = Math.max(0, nextPct);
    const amount = methodRefTotal > 0 ? Math.round((clampedPct / 100) * methodRefTotal) : 0;
    handleUpdateSplit(id, { amount });
  };

  const handleRemoveSplit = (id: string) => {
    if (splits.length <= 1) return;
    onChangeSplits(splits.filter((s) => s.id !== id));
  };

  const handleSplit5050 = () => {
    const firstMethod: SinglePaymentMethod = splits[0]?.method || singleMethod;
    const secondMethod: SinglePaymentMethod =
      splits[1]?.method ||
      (singleMethod !== 'efectivo' && singleMethod !== 'transferencia'
        ? singleMethod
        : 'transferencia');
    const firstRef = getMethodRefTotal(firstMethod);
    const secondRef = getMethodRefTotal(secondMethod);
    if (firstRef <= 0 && secondRef <= 0) return;

    const firstAmt = Math.round(firstRef * 0.5);
    const secondAmt =
      firstMethod === secondMethod ? firstRef - firstAmt : Math.round(secondRef * 0.5);

    const first = splits[0] || {
      id: 'sp_1',
      method: firstMethod,
      amount: firstAmt,
    };
    const second = splits[1] || {
      id: 'sp_2',
      method: secondMethod,
      amount: secondAmt,
    };
    onChangeSplits([
      { ...first, method: firstMethod, amount: firstAmt },
      { ...second, method: secondMethod, amount: secondAmt },
      ...splits.slice(2).map((s) => ({ ...s, amount: 0 })),
    ]);
  };

  const handleApplyDiscountPct = (pct: number) => {
    const val = Math.round((subtotalAmount * pct) / 100);
    onChangeDiscount(val);
    onChangeSurcharge(0);
  };

  return (
    <section className="bg-white border border-slate-200 rounded-xl p-3.5 sm:p-5 space-y-3.5 shadow-2xs">
      {/* Header + Minimal Mode Switch */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
            <CreditCard className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-slate-900 tracking-tight truncate">
              Forma de Pago
            </h3>
            <p className={`text-xs font-semibold truncate ${activeTheme.accentText}`}>
              {isSplitPayment
                ? `Dividido (${splits.length} medios)`
                : PAYMENT_LABEL_MAP[singleMethod]}
              {!isSplitPayment && singleInstallment ? ` · ${singleInstallment}` : ''}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onToggleSplitPayment(!isSplitPayment)}
          className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors shrink-0 whitespace-nowrap ${
            isSplitPayment
              ? 'bg-indigo-600 text-white hover:bg-indigo-700'
              : 'bg-slate-100 hover:bg-slate-200/80 text-slate-700'
          }`}
        >
          <Split className="w-3.5 h-3.5" />
          <span>{isSplitPayment ? 'Volver a único' : 'Dividir pago'}</span>
        </button>
      </div>

      {/* SINGLE PAYMENT MODE */}
      {!isSplitPayment ? (
        <div className="space-y-3">
          {/* Color-coded Category Tabs */}
          <div className="flex overflow-x-auto no-scrollbar @md:grid @md:grid-cols-5 gap-1 bg-slate-100 p-1 rounded-xl">
            {GROUPS_ORDER.map((grp) => {
              const theme = GROUP_THEME[grp];
              const isSelected = selectedGroup === grp;
              return (
                <button
                  key={grp}
                  type="button"
                  onClick={() => setSelectedGroup(grp)}
                  className={`min-h-[38px] sm:min-h-[34px] px-3 @md:px-2 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-all ${
                    isSelected ? theme.tabActive : theme.tabIdle
                  }`}
                >
                  {PAYMENT_GROUP_LABELS[grp]}
                </button>
              );
            })}
          </div>

          {/* Methods Grid */}
          <div className="grid grid-cols-2 @md:grid-cols-3 gap-2">
            {visibleMethods.map((m) => {
              const active = singleMethod === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onSelectSingleMethod(m.id)}
                  className={`min-h-[44px] sm:min-h-[40px] px-3 py-2 text-left rounded-lg border text-xs font-semibold cursor-pointer transition-all flex items-center justify-between gap-1.5 ${
                    active
                      ? activeTheme.methodActive
                      : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <span className="leading-snug line-clamp-2">{m.shortLabel}</span>
                  {active && (
                    <CheckCircle2 className={`w-4 h-4 shrink-0 ${activeTheme.checkColor}`} />
                  )}
                </button>
              );
            })}
          </div>

          {/* Cheque fields (shown directly since cheque data is usually required) */}
          {needsChequeFields(singleMethod) && (
            <div className="grid grid-cols-1 @sm:grid-cols-3 gap-2 p-3 rounded-lg bg-indigo-50/50 border border-indigo-100">
              <input
                type="text"
                value={paymentMeta.chequePlazos}
                onChange={(e) => onChangePaymentMeta({ chequePlazos: e.target.value })}
                placeholder="Plazos (ej. 30/60/90 días)"
                className="w-full min-h-[38px] bg-white border border-indigo-200 rounded-lg px-2.5 text-xs outline-hidden focus:border-indigo-500"
              />
              <input
                type="text"
                value={paymentMeta.chequeBanco}
                onChange={(e) => onChangePaymentMeta({ chequeBanco: e.target.value })}
                placeholder="Banco emisor"
                className="w-full min-h-[38px] bg-white border border-indigo-200 rounded-lg px-2.5 text-xs outline-hidden focus:border-indigo-500"
              />
              <input
                type="text"
                value={paymentMeta.chequeNumero}
                onChange={(e) => onChangePaymentMeta({ chequeNumero: e.target.value })}
                placeholder="N° de cheque / E-Cheq"
                className="w-full min-h-[38px] bg-white border border-indigo-200 rounded-lg px-2.5 text-xs font-mono outline-hidden focus:border-indigo-500"
              />
            </div>
          )}

          {/* Optional Reference Submenu Toggle for Transfer / MP / Card */}
          {hasOptionalMeta && (
            <div>
              <button
                type="button"
                onClick={() => setShowPaymentRef((v) => !v)}
                className="text-xs font-semibold text-slate-500 hover:text-slate-800 flex items-center gap-1 cursor-pointer"
              >
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform ${
                    showPaymentRef || hasAnyMetaValue ? 'rotate-180' : ''
                  }`}
                />
                <span>
                  {showPaymentRef || hasAnyMetaValue
                    ? 'Ocultar datos del comprobante'
                    : 'Agregar n° de referencia / cupón (opcional)'}
                </span>
              </button>

              {(showPaymentRef || hasAnyMetaValue) && (
                <div className="mt-2 p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                  {needsTransferFields(singleMethod) && (
                    <input
                      type="text"
                      value={paymentMeta.transferRef}
                      onChange={(e) => onChangePaymentMeta({ transferRef: e.target.value })}
                      placeholder="N° referencia / CBU / titular..."
                      className="w-full min-h-[36px] bg-white border border-slate-200 rounded-lg px-2.5 text-xs font-mono outline-hidden focus:border-sky-500"
                    />
                  )}
                  {needsMpFields(singleMethod) && (
                    <input
                      type="text"
                      value={paymentMeta.mpOperationId}
                      onChange={(e) => onChangePaymentMeta({ mpOperationId: e.target.value })}
                      placeholder="N° operación Mercado Pago..."
                      className="w-full min-h-[36px] bg-white border border-slate-200 rounded-lg px-2.5 text-xs font-mono outline-hidden focus:border-sky-500"
                    />
                  )}
                  {needsCardFields(singleMethod) && (
                    <div className="grid grid-cols-1 @sm:grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={paymentMeta.cardBrand}
                        onChange={(e) => onChangePaymentMeta({ cardBrand: e.target.value })}
                        placeholder="Tarjeta / banco"
                        className="w-full min-h-[36px] bg-white border border-slate-200 rounded-lg px-2.5 text-xs outline-hidden focus:border-sky-500"
                      />
                      <input
                        type="text"
                        value={paymentMeta.cardCoupon}
                        onChange={(e) => onChangePaymentMeta({ cardCoupon: e.target.value })}
                        placeholder="N° cupón / lote"
                        className="w-full min-h-[36px] bg-white border border-slate-200 rounded-lg px-2.5 text-xs font-mono outline-hidden focus:border-sky-500"
                      />
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        /* SPLIT PAYMENT MODE */
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <div className="min-w-0">
              <span>
                Ref. según medios:{' '}
                <strong className="font-mono text-slate-900 tabular-nums">
                  {formatCurrency(referenceTotal)}
                </strong>
              </span>
              <span className="hidden @sm:inline text-[11px] text-slate-400 ml-1.5">
                · Cada medio toma su propio precio (ej. recargo de cuotas)
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleSplit5050}
                className="min-h-[34px] px-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                50 / 50
              </button>
              <button
                type="button"
                onClick={handleAddSplit}
                className="min-h-[34px] px-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Sumar medio</span>
              </button>
            </div>
          </div>

          <div className="space-y-2">
            {splits.map((sp, idx) => {
              const rowEval = splitEvaluation.rows.find((r) => r.id === sp.id);
              const methodRefTotal = rowEval?.methodRefTotal ?? 0;
              const sharePct = rowEval?.sharePct ?? 0;
              const fillRest = rowEval?.remainingForRow ?? 0;
              const inst = rowEval?.installmentSummary ?? getInstallmentSummary(sp.method, Number(sp.amount || 0));
              const isExpanded = expandedSplitId === sp.id;
              const pctDisplayValue =
                sp.amount > 0 && methodRefTotal > 0 ? Math.round(sharePct * 10) / 10 : '';

              return (
                <div
                  key={sp.id}
                  className="border border-slate-200 rounded-xl bg-slate-50/70 p-2.5 space-y-2"
                >
                  <div className="grid grid-cols-1 @md:grid-cols-12 gap-2 items-center">
                    <div className="@md:col-span-5">
                      <select
                        value={sp.method}
                        onChange={(e) =>
                          handleChangeSplitMethod(sp.id, e.target.value as SinglePaymentMethod)
                        }
                        aria-label={`Medio de pago ${idx + 1}`}
                        className="w-full min-h-[40px] bg-white border border-slate-200 rounded-lg px-2.5 text-xs font-semibold text-slate-900 outline-hidden cursor-pointer focus:border-indigo-500"
                      >
                        {GROUPS_ORDER.map((grp) => (
                          <optgroup key={grp} label={PAYMENT_GROUP_LABELS[grp]}>
                            {PAYMENT_METHOD_META.filter((m) => m.group === grp).map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.label}
                              </option>
                            ))}
                          </optgroup>
                        ))}
                      </select>
                    </div>

                    <div className="@md:col-span-3">
                      <div className="flex items-center rounded-lg border border-slate-200 bg-white px-2.5 focus-within:border-indigo-500">
                        <span className="font-mono text-xs text-slate-400 mr-1">$</span>
                        <input
                          type="number"
                          min={0}
                          step={100}
                          inputMode="decimal"
                          value={sp.amount || ''}
                          onChange={(e) =>
                            handleUpdateSplit(sp.id, {
                              amount: Math.max(0, parseFloat(e.target.value) || 0),
                            })
                          }
                          placeholder="0"
                          aria-label={`Monto medio de pago ${idx + 1}`}
                          className="w-full min-h-[40px] font-mono font-bold text-xs tabular-nums outline-hidden bg-transparent"
                        />
                        {fillRest !== Math.round(sp.amount || 0) && fillRest > 0 && (
                          <button
                            type="button"
                            onClick={() => handleUpdateSplit(sp.id, { amount: fillRest })}
                            className="text-[11px] font-semibold text-indigo-600 hover:underline cursor-pointer shrink-0 pl-1"
                            title="Completar el porcentaje restante según este medio"
                          >
                            Resto
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="@md:col-span-2">
                      <div className="flex items-center rounded-lg border border-slate-200 bg-white px-2 focus-within:border-indigo-500">
                        <input
                          type="number"
                          min={0}
                          max={200}
                          step={5}
                          inputMode="decimal"
                          value={pctDisplayValue}
                          onChange={(e) =>
                            handleChangeSplitPercent(
                              sp.id,
                              parseFloat(e.target.value) || 0,
                              methodRefTotal
                            )
                          }
                          placeholder="0"
                          aria-label={`Porcentaje medio de pago ${idx + 1}`}
                          className="w-full min-h-[40px] font-mono font-bold text-xs text-right tabular-nums outline-hidden bg-transparent"
                        />
                        <span className="font-mono text-xs text-slate-400 ml-1">%</span>
                      </div>
                    </div>

                    <div className="flex @md:col-span-2 items-center justify-end gap-1">
                      <button
                        type="button"
                        onClick={() => setExpandedSplitId(isExpanded ? null : sp.id)}
                        className="min-h-[36px] px-2 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-[11px] font-semibold text-slate-600 cursor-pointer"
                      >
                        {isExpanded ? 'Menos' : 'Ref.'}
                      </button>
                      {splits.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveSplit(sp.id)}
                          className="min-w-[36px] min-h-[36px] rounded-lg flex items-center justify-center bg-white border border-slate-200 hover:bg-rose-50 hover:border-rose-200 text-slate-400 hover:text-rose-600 cursor-pointer"
                          aria-label="Eliminar medio de pago"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-[11px] font-mono tabular-nums">
                    <span className="text-slate-500">
                      Ref. 100% ({PAYMENT_LABEL_MAP[sp.method] || sp.method}):{' '}
                      <strong className="text-slate-800">{formatCurrency(methodRefTotal)}</strong>
                    </span>
                    {inst && <span className="font-semibold text-emerald-700">{inst}</span>}
                  </div>

                  {(isExpanded || needsChequeFields(sp.method)) && (
                    <div className="grid grid-cols-1 @sm:grid-cols-3 gap-2 pt-2 border-t border-slate-200">
                      {needsChequeFields(sp.method) ? (
                        <>
                          <input
                            type="text"
                            placeholder="Plazos (30/60 días)"
                            value={sp.chequePlazos || ''}
                            onChange={(e) =>
                              handleUpdateSplit(sp.id, { chequePlazos: e.target.value })
                            }
                            className="min-h-[34px] bg-white border border-slate-200 rounded-lg px-2 text-xs outline-hidden"
                          />
                          <input
                            type="text"
                            placeholder="Banco emisor"
                            value={sp.chequeBanco || ''}
                            onChange={(e) =>
                              handleUpdateSplit(sp.id, { chequeBanco: e.target.value })
                            }
                            className="min-h-[34px] bg-white border border-slate-200 rounded-lg px-2 text-xs outline-hidden"
                          />
                          <input
                            type="text"
                            placeholder="N° Cheque"
                            value={sp.chequeNumero || ''}
                            onChange={(e) =>
                              handleUpdateSplit(sp.id, { chequeNumero: e.target.value })
                            }
                            className="min-h-[34px] bg-white border border-slate-200 rounded-lg px-2 text-xs font-mono outline-hidden"
                          />
                        </>
                      ) : needsMpFields(sp.method) ? (
                        <input
                          type="text"
                          placeholder="N° Operación Mercado Pago"
                          value={sp.mpOperationId || ''}
                          onChange={(e) =>
                            handleUpdateSplit(sp.id, { mpOperationId: e.target.value })
                          }
                          className="@sm:col-span-3 min-h-[34px] bg-white border border-slate-200 rounded-lg px-2 text-xs font-mono outline-hidden"
                        />
                      ) : needsCardFields(sp.method) ? (
                        <>
                          <input
                            type="text"
                            placeholder="Tarjeta / Banco"
                            value={sp.cardBrand || ''}
                            onChange={(e) =>
                              handleUpdateSplit(sp.id, { cardBrand: e.target.value })
                            }
                            className="min-h-[34px] bg-white border border-slate-200 rounded-lg px-2 text-xs outline-hidden"
                          />
                          <input
                            type="text"
                            placeholder="N° Cupón / Lote"
                            value={sp.cardCoupon || ''}
                            onChange={(e) =>
                              handleUpdateSplit(sp.id, { cardCoupon: e.target.value })
                            }
                            className="@sm:col-span-2 min-h-[34px] bg-white border border-slate-200 rounded-lg px-2 text-xs font-mono outline-hidden"
                          />
                        </>
                      ) : (
                        <input
                          type="text"
                          placeholder="Referencia o comprobante..."
                          value={sp.transferRef || ''}
                          onChange={(e) =>
                            handleUpdateSplit(sp.id, { transferRef: e.target.value })
                          }
                          className="@sm:col-span-3 min-h-[34px] bg-white border border-slate-200 rounded-lg px-2 text-xs outline-hidden"
                        />
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div
            className={`px-3 py-2.5 rounded-xl border space-y-1 text-xs font-mono tabular-nums ${
              isBalanced
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-amber-50 border-amber-300 text-amber-950'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-sans font-bold">
                {isBalanced ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                )}
                <span>
                  {isBalanced
                    ? `Pagos balanceados · ${formatPct(totalCoveredPct)}%`
                    : diffAmount < 0
                    ? `Falta ${formatCurrency(Math.abs(diffAmount))} (${formatPct(Math.abs(remainingPct))}%)`
                    : `Excede por ${formatCurrency(Math.abs(diffAmount))} (${formatPct(Math.abs(remainingPct))}%)`}
                </span>
              </div>
              <div className="font-bold">
                {formatCurrency(splitsSum)} / Ref. {formatCurrency(referenceTotal)}
              </div>
            </div>
            {!isBalanced && (
              <p className="font-sans text-[11px] font-medium text-amber-800">
                Podés continuar igual; esta diferencia quedará guardada como nota en el historial.
              </p>
            )}
          </div>
        </div>
      )}

      {/* Subtle Discount / Surcharge Submenu */}
      <div className="pt-2.5 border-t border-slate-100 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setShowAdjustment((v) => !v)}
            className="text-xs font-semibold text-slate-600 hover:text-slate-900 flex items-center gap-1.5 cursor-pointer"
          >
            <Percent className="w-3.5 h-3.5 text-emerald-600" />
            <span>{showAdjustment ? 'Ocultar ajuste' : 'Descuento o recargo'}</span>
            <ChevronDown
              className={`w-3.5 h-3.5 transition-transform ${showAdjustment ? 'rotate-180' : ''}`}
            />
          </button>

          {(discountAmount > 0 || surchargeAmount > 0) && (
            <span className="font-mono text-xs font-bold tabular-nums shrink-0">
              {discountAmount > 0 && (
                <span className="text-emerald-700">-{formatCurrency(discountAmount)}</span>
              )}
              {surchargeAmount > 0 && (
                <span className="text-amber-700 ml-1.5">+{formatCurrency(surchargeAmount)}</span>
              )}
            </span>
          )}
        </div>

        {showAdjustment && (
          <div className="grid grid-cols-1 @sm:grid-cols-2 gap-2.5 p-3 rounded-lg bg-slate-50 border border-slate-200">
            <div>
              <div className="flex items-center justify-between mb-1.5 gap-2">
                <label className="text-[11px] font-semibold text-slate-600">Descuento ($)</label>
                <div className="flex gap-1">
                  {[5, 10, 15].map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => handleApplyDiscountPct(pct)}
                      className="min-h-[26px] px-2 rounded bg-white border border-slate-200 hover:border-emerald-400 hover:text-emerald-700 text-[11px] font-mono font-bold cursor-pointer"
                    >
                      -{pct}%
                    </button>
                  ))}
                </div>
              </div>
              <input
                type="number"
                min={0}
                step={500}
                inputMode="decimal"
                value={discountAmount || ''}
                onChange={(e) => onChangeDiscount(Math.max(0, parseFloat(e.target.value) || 0))}
                placeholder="0"
                className="w-full min-h-[36px] bg-white border border-slate-200 rounded-lg px-2.5 font-mono font-bold text-xs tabular-nums outline-hidden focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1.5">
                Recargo ($)
              </label>
              <input
                type="number"
                min={0}
                step={500}
                inputMode="decimal"
                value={surchargeAmount || ''}
                onChange={(e) => onChangeSurcharge(Math.max(0, parseFloat(e.target.value) || 0))}
                placeholder="0"
                className="w-full min-h-[36px] bg-white border border-slate-200 rounded-lg px-2.5 font-mono font-bold text-xs tabular-nums outline-hidden focus:border-amber-500"
              />
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
