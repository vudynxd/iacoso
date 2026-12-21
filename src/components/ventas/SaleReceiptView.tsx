import React, { useMemo, useState } from 'react';
import {
  Check,
  FileDown,
  Image as ImageIcon,
  Instagram,
} from 'lucide-react';
import type { CommercialConfig, Sale } from '../../types';
import { formatCurrency } from '../../utils/formatters';
import { COMPANY_INFO } from '../../data/companyInfo';
import { CottaBrandStrip, CottaLogo } from '../CottaLogo';
import { ScaledPreview } from '../ScaledPreview';
import { getQrCodeMatrix } from './cottaLogoVectors';
import {
  PAYMENT_LABEL_MAP,
  consolidateSaleItemsForReceipt,
  exportSaleVectorPdf,
  exportSaleVectorPng,
  getInstallmentSummary,
} from './salesUtils';

interface SaleReceiptViewProps {
  sale: Sale;
  isDraft: boolean;
  businessInfo?: CommercialConfig['businessInfo'];
  hideActionBar?: boolean;
  previewContainerClassName?: string;
  onError?: (msg: string) => void;
  onPdfDownloaded?: () => void;
  onPngDownloaded?: () => void;
}

export const SaleReceiptView: React.FC<SaleReceiptViewProps> = ({
  sale,
  isDraft,
  businessInfo,
  hideActionBar = false,
  previewContainerClassName = 'md:h-[680px]',
  onError,
  onPdfDownloaded,
  onPngDownloaded,
}) => {
  const [isExportingPng, setIsExportingPng] = useState(false);

  const rawFooterNote = (businessInfo?.receiptFooterNote || '').trim();
  const receiptFooterNote =
    rawFooterNote && !/garant[ií]a/i.test(rawFooterNote)
      ? rawFooterNote
      : 'Calidad verificada en neumáticos y colocación. Revisar la presión de inflado cada 15 días.';
  const instagramUrl = COMPANY_INFO.instagram;
  const socialHandle = COMPANY_INFO.socialHandle || '@cotta.neumaticos';
  const qrData = useMemo(() => getQrCodeMatrix(instagramUrl), [instagramUrl]);
  const qrQuiet = 2;
  const qrTotalModules = qrData.size + qrQuiet * 2;
  const receiptItems = useMemo(() => consolidateSaleItemsForReceipt(sale.items), [sale.items]);
  const hasExplicitPending = useMemo(
    () => receiptItems.some((ri) => (ri.pendingQty || 0) > 0),
    [receiptItems]
  );
  const promoDensity: 'hero' | 'medium' | 'compact' =
    receiptItems.length <= 2 ? 'hero' : receiptItems.length <= 4 ? 'medium' : 'compact';

  const handleExportPdf = async () => {
    try {
      await exportSaleVectorPdf(sale, businessInfo);
      onPdfDownloaded?.();
    } catch (err: any) {
      onError?.(err?.message || 'No se pudo generar el PDF.');
    }
  };

  const handleExportPng = async () => {
    setIsExportingPng(true);
    try {
      await exportSaleVectorPng(sale, businessInfo);
      onPngDownloaded?.();
    } catch (err: any) {
      onError?.(err?.message || 'No se pudo generar la imagen PNG.');
    } finally {
      setIsExportingPng(false);
    }
  };

  return (
    <div
      className={`@container ${
        hideActionBar ? 'md:h-full md:min-h-0 md:flex md:flex-col' : 'space-y-3'
      }`}
    >
      {/* Receipt Output Action Bar */}
      {!hideActionBar && (
        <div className="bg-white border border-slate-200 rounded-xl p-2.5 space-y-2 @sm:space-y-0 @sm:flex @sm:flex-wrap @sm:items-center @sm:justify-between gap-2 shadow-2xs">
          <span className="text-xs font-bold text-slate-800 block px-1">
            {isDraft ? 'Vista previa del comprobante' : `Comprobante ${sale.receiptNumber}`}
          </span>

          <div className="grid grid-cols-2 @sm:flex @sm:flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportPdf}
              disabled={sale.items.length === 0}
              className="min-h-[40px] @sm:min-h-[34px] px-3.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-40 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
              title="Descargar PDF A4 con 2 copias equivalentes a A5"
            >
              <FileDown className="w-3.5 h-3.5" />
              <span>PDF A4 (2× A5)</span>
            </button>

            <button
              type="button"
              onClick={handleExportPng}
              disabled={sale.items.length === 0 || isExportingPng}
              className="min-h-[40px] @sm:min-h-[34px] px-3.5 rounded-lg bg-sky-50 hover:bg-sky-100 disabled:opacity-40 border border-sky-200 text-sky-800 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
              title="Descargar 1 comprobante en imagen PNG"
            >
              <ImageIcon className="w-3.5 h-3.5" />
              <span>{isExportingPng ? 'Generando...' : 'Imagen'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Printable & Visual Store Receipt Sheet */}
      <div
        className={`bg-slate-200/70 border border-slate-200 rounded-2xl p-2 md:p-3 flex flex-col md:overflow-hidden shadow-inner ${previewContainerClassName}`}
      >
        <ScaledPreview paddingX={16} paddingY={16} desktopContentWidth="680px" framed={false}>
          <div className="@container w-full">
            <div
              id="sale-print-area"
              data-keep-light="true"
              className="bg-white border-2 border-[#142316] text-[#111111] shadow-xs overflow-hidden flex flex-col @sm:min-h-[920px] print:min-h-[275mm] font-sans"
            >
        {/* Top Dual Brand Accent Bar */}
        <div className="h-1.5 w-full flex shrink-0">
          <div className="w-2/5 bg-[#016bcc]" />
          <div className="w-3/5 bg-[#142316]" />
        </div>

        {/* White Store Header with Official COTTA Logo */}
        <div className="px-3 @sm:px-4 pt-3.5 pb-3 border-b-2 border-[#142316] flex flex-wrap @sm:flex-nowrap items-stretch justify-between gap-3 bg-white shrink-0">
          <div className="min-w-0 flex-1 flex flex-col justify-between">
            <CottaLogo size="sm" variant="dark" showSubtitle={true} className="items-start" />
            <div className="text-[10.5px] text-[#4b5563] mt-1.5 tabular-nums leading-snug">
              Santa Rosa: <strong className="text-[#142316]">{COMPANY_INFO.branches.santaRosa.phoneDisplay}</strong>
              {' · '}
              América: <strong className="text-[#142316]">{COMPANY_INFO.branches.america.phoneDisplay}</strong>
            </div>
          </div>

          <div className="bg-[#142316] text-white px-3.5 py-2 text-center shrink-0 border-t-2 border-[#22c55e] flex flex-col justify-center min-w-[162px]">
            <span
              className={`block text-[9.5px] font-bold tracking-wider uppercase ${
                sale.status === 'anulada' ? 'text-[#fecaca]' : 'text-[#bbf7d0]'
              }`}
            >
              {sale.status === 'anulada'
                ? 'Comprobante Anulado'
                : isDraft
                ? 'Borrador sin confirmar'
                : 'Comprobante de Venta'}
            </span>
            <strong className="text-sm font-extrabold tabular-nums tracking-tight block mt-0.5">
              {sale.receiptNumber}
            </strong>
            <span className="text-[9.5px] text-[#d1d5db] tabular-nums block mt-0.5">
              {sale.dateDisplay} · {sale.timeDisplay} hs
            </span>
          </div>
        </div>

        {/* Cancelled Notice */}
        {sale.status === 'anulada' && (
          <div className="bg-red-50 border-b border-red-300 px-3 @sm:px-4 py-2 text-xs text-red-900 font-bold flex flex-wrap items-center justify-between gap-2 shrink-0">
            <span>
              VENTA ANULADA{sale.cancelledBy ? ` POR ${sale.cancelledBy.toUpperCase()}` : ''}
            </span>
            {sale.cancelReason && (
              <span className="font-normal">Motivo: {sale.cancelReason}</span>
            )}
          </div>
        )}

        <div className="p-3 @sm:p-4 flex-1 flex flex-col gap-3 @sm:gap-3.5">
          {/* Client & Operation Metadata Grid */}
          <div className="grid grid-cols-1 @sm:grid-cols-2 gap-2.5 @sm:gap-0 bg-[#f7f6f2] border border-[#cfcbc2] p-3 text-xs">
            <div className="space-y-1.5 @sm:pr-3 min-w-0">
              <div>
                <span className="text-[10px] uppercase font-bold tracking-wide text-[#666666] block">
                  Cliente / Razón Social
                </span>
                <strong className="text-sm text-[#142316] leading-snug">
                  {sale.clientName || 'Consumidor Final'}
                </strong>
                {sale.clientDoc && (
                  <span className="ml-1.5 tabular-nums text-[11px] text-[#555555]">
                    ({sale.clientDoc})
                  </span>
                )}
              </div>
              <div className="text-[11px] text-[#444444]">
                {[
                  sale.clientVehicle ? `Vehículo: ${sale.clientVehicle}` : 'Vehículo: Sin especificar',
                  sale.clientPhone ? `Tel: ${sale.clientPhone}` : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </div>
            </div>

            <div className="space-y-1.5 pt-2 @sm:pt-0 border-t @sm:border-t-0 @sm:border-l border-[#e0ddd5] @sm:pl-3 min-w-0">
              <div>
                <span className="text-[10px] uppercase font-bold tracking-wide text-[#666666] block">
                  Fecha y Hora
                </span>
                <strong className="text-xs text-[#142316] tabular-nums">
                  {sale.dateDisplay} · {sale.timeDisplay} hs
                </strong>
              </div>
              <div className="text-[11px] text-[#444444]">
                {isDraft ? 'Depósito: A definir al confirmar' : sale.branchName} · Op: <strong>{sale.operatorUsername}</strong>
              </div>
            </div>
          </div>

          {/* Mobile Purchased Items Stacked Cards (< @sm, hidden on desktop & print) */}
          <div className="border-2 border-[#142316] @sm:hidden print:hidden">
            <div className="bg-[#142316] text-white px-2.5 py-2 text-[10px] uppercase font-black tracking-wide flex items-center justify-between">
              <span>Detalle de Compra ({sale.totalUnits} un.)</span>
              <span>Subtotal</span>
            </div>
            {receiptItems.length === 0 ? (
              <div className="p-5 text-center text-xs text-[#777777]">
                Agregá neumáticos al carrito para ver el detalle del comprobante.
              </div>
            ) : (
              <div className="divide-y divide-[#cfcbc2]">
                {receiptItems.map((it, idx) => (
                  <div
                    key={`m-${it.tireId}-${idx}`}
                    className={`p-2.5 space-y-1 ${idx % 2 === 1 ? 'bg-[#faf9f6]' : 'bg-white'}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <span className="font-bold text-sm text-[#142316] leading-tight block">
                          {it.quantity}× {it.marca.toUpperCase()} {it.modelo}
                        </span>
                        <span className="font-semibold text-xs text-[#374151] tabular-nums block mt-0.5">
                          {it.dimensiones}
                          {it.indice ? ` (${it.indice})` : ''}
                        </span>
                      </div>
                      <div className="text-right shrink-0">
                        <strong className="font-extrabold text-sm text-[#142316] tabular-nums block">
                          {formatCurrency(it.subtotal)}
                        </strong>
                        <span className="text-[10.5px] text-[#555555] tabular-nums block">
                          c/u {formatCurrency(it.unitPrice)}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Desktop & Print Items Pricing Table (Larger & High Visibility) */}
          <div className="hidden @sm:block print:block border-2 border-[#142316] overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-[#142316] text-white text-[9.5px] @sm:text-[10px] uppercase font-black tracking-wide">
                <tr>
                  <th className="py-2 px-2 border-r border-[#2b422e] text-center whitespace-nowrap">Cant.</th>
                  <th className="py-2 px-2 border-r border-[#2b422e]">Neumático</th>
                  <th className="py-2 px-2 border-r border-[#2b422e] text-center whitespace-nowrap">Medida</th>
                  <th className="py-2 px-2 border-r border-[#2b422e] text-center whitespace-nowrap">Medio de Pago</th>
                  <th className="py-2 px-2 border-r border-[#2b422e] text-right whitespace-nowrap">P. Unit.</th>
                  <th className="py-2 px-2 text-right whitespace-nowrap">Subtotal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#cfcbc2]">
                {receiptItems.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-6 text-center text-xs text-[#777777]">
                      Agregá neumáticos al carrito para ver el detalle del comprobante.
                    </td>
                  </tr>
                ) : (
                  receiptItems.map((it, idx) => (
                    <tr
                      key={`${it.tireId}-${idx}`}
                      className={idx % 2 === 1 ? 'bg-[#faf9f6]' : 'bg-white'}
                    >
                      <td className="py-3 px-1.5 border-r border-[#e5e2da] text-center font-extrabold text-[13px] @sm:text-sm text-[#142316] tabular-nums whitespace-nowrap">
                        {it.quantity} un.
                      </td>
                      <td className="py-3 px-1.5 border-r border-[#e5e2da] min-w-[95px]">
                        <span className="font-extrabold text-[13px] @sm:text-sm text-[#142316] leading-tight block">
                          {it.marca.toUpperCase()} {it.modelo}
                        </span>
                        {it.indice && (
                          <span className="text-[10.5px] font-medium text-[#555555] block mt-0.5">
                            ({it.indice})
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-1.5 border-r border-[#e5e2da] text-center font-bold text-[12px] @sm:text-[12.5px] text-[#142316] tabular-nums whitespace-nowrap">
                        {it.dimensiones}
                      </td>
                      <td className="py-3 px-1.5 border-r border-[#e5e2da] text-center text-[11px] font-semibold text-[#15803d] leading-tight">
                        {sale.paymentDetails.isSplit
                          ? 'Pago Dividido'
                          : PAYMENT_LABEL_MAP[sale.paymentDetails.method] || sale.paymentDetails.method}
                      </td>
                      <td className="py-3 px-1.5 border-r border-[#e5e2da] text-right font-medium text-[11.5px] @sm:text-xs tabular-nums whitespace-nowrap text-[#222222]">
                        {formatCurrency(it.unitPrice)}
                      </td>
                      <td className="py-3 px-1.5 text-right font-extrabold text-[13px] @sm:text-sm text-[#142316] tabular-nums whitespace-nowrap">
                        {formatCurrency(it.subtotal)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Payment & Totals Box */}
          <div className="bg-[#f7f6f2] border border-[#cfcbc2] p-3.5 grid grid-cols-1 @sm:grid-cols-12 gap-3 @sm:gap-0 items-center">
            <div className="@sm:col-span-7 @sm:pr-3 space-y-1 text-xs min-w-0">
              <span className="text-[10.5px] uppercase font-bold text-[#666666] block">
                Forma de Pago
              </span>
              <strong className="text-sm sm:text-base text-[#15803d] block">
                {PAYMENT_LABEL_MAP[sale.paymentDetails.method] || sale.paymentDetails.method}
              </strong>

              {!sale.paymentDetails.isSplit ? (
                <div className="text-[11.5px] text-[#333333] space-y-0.5">
                  {getInstallmentSummary(sale.paymentDetails.method, sale.totalAmount) && (
                    <div className="font-bold text-[#15803d] tabular-nums text-xs">
                      {getInstallmentSummary(sale.paymentDetails.method, sale.totalAmount)}
                    </div>
                  )}
                  {sale.paymentDetails.chequePlazos && (
                    <div>Plazos: {sale.paymentDetails.chequePlazos}</div>
                  )}
                  {sale.paymentDetails.chequeBanco && (
                    <div>Banco: {sale.paymentDetails.chequeBanco}</div>
                  )}
                  {sale.paymentDetails.chequeNumero && (
                    <div className="tabular-nums">Cheque N°: {sale.paymentDetails.chequeNumero}</div>
                  )}
                  {sale.paymentDetails.transferRef && (
                    <div className="tabular-nums">Ref. Transf.: {sale.paymentDetails.transferRef}</div>
                  )}
                  {sale.paymentDetails.mpOperationId && (
                    <div className="tabular-nums">Op. Mercado Pago: {sale.paymentDetails.mpOperationId}</div>
                  )}
                  {(sale.paymentDetails.cardBrand || sale.paymentDetails.cardCoupon) && (
                    <div>
                      {[
                        sale.paymentDetails.cardBrand,
                        sale.paymentDetails.cardCoupon
                          ? `Cupón ${sale.paymentDetails.cardCoupon}`
                          : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-1 pt-1">
                  {sale.paymentDetails.splits?.map((sp, i) => {
                    const inst = getInstallmentSummary(sp.method, sp.amount);
                    const meta = [
                      inst,
                      sp.chequePlazos,
                      sp.chequeBanco,
                      sp.chequeNumero ? `Ch. ${sp.chequeNumero}` : null,
                      sp.transferRef ? `Ref. ${sp.transferRef}` : null,
                      sp.mpOperationId ? `MP ${sp.mpOperationId}` : null,
                      sp.cardBrand ? `${sp.cardBrand}${sp.cardCoupon ? ` (${sp.cardCoupon})` : ''}` : null,
                    ]
                      .filter(Boolean)
                      .join(' · ');
                    return (
                      <div
                        key={sp.id || i}
                        className="flex items-center justify-between gap-2 text-[11.5px] border-b border-[#e5e2da] pb-0.5"
                      >
                        <span className="truncate">
                          {i + 1}. <strong>{PAYMENT_LABEL_MAP[sp.method] || sp.method}</strong>
                          {meta ? ` (${meta})` : ''}
                        </span>
                        <strong className="tabular-nums shrink-0 font-bold">
                          {formatCurrency(sp.amount)}
                        </strong>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="@sm:col-span-5 @sm:text-right @sm:pl-3 pt-2 @sm:pt-0 border-t @sm:border-t-0 @sm:border-l border-[#e0ddd5] space-y-1">
              <span className="text-[10.5px] uppercase font-bold tracking-wide text-[#666666] block">
                Total Venta ({sale.totalUnits} un.)
              </span>
              {(Boolean(sale.discountAmount && sale.discountAmount > 0) ||
                Boolean(sale.surchargeAmount && sale.surchargeAmount > 0)) && (
                <div className="text-[11.5px] tabular-nums text-[#555555] space-y-0.5">
                  <div>Subtotal: {formatCurrency(sale.subtotalAmount || sale.totalAmount)}</div>
                  {sale.discountAmount ? (
                    <div className="text-[#15803d] font-semibold">
                      Descuento: -{formatCurrency(sale.discountAmount)}
                    </div>
                  ) : null}
                  {sale.surchargeAmount ? (
                    <div className="text-amber-700 font-semibold">
                      Recargo: +{formatCurrency(sale.surchargeAmount)}
                    </div>
                  ) : null}
                </div>
              )}
              <div className="text-3xl font-black text-[#15803d] tabular-nums tracking-tight">
                {formatCurrency(sale.totalAmount)}
              </div>
            </div>
          </div>

          {/* Withdrawal Checklist */}
          <div className="border border-[#142316] bg-white">
            <div className="bg-[#f7f6f2] border-b border-[#142316] px-3 py-1.5 flex items-center justify-between gap-2">
              <span className="text-[10px] font-black uppercase tracking-wider text-[#142316]">
                Control de Retiro
              </span>
              {sale.delivered && (
                <span className="px-2 py-0.5 bg-[#15803d] text-white text-[9.5px] font-black uppercase tracking-wider">
                  ✓ Entregados
                </span>
              )}
            </div>

            {/* Mobile Control de Retiro Cards (< @sm, hidden on desktop & print) */}
            <div className="@sm:hidden print:hidden divide-y divide-[#142316]">
              {receiptItems.length === 0 ? (
                <div className="p-3 text-center text-[11px] text-[#777777]">
                  El detalle para marcar retiros aparecerá al sumar neumáticos.
                </div>
              ) : (
                receiptItems.map((it, idx) => {
                  const pend = sale.delivered
                    ? 0
                    : Math.min(it.quantity, Math.max(0, it.pendingQty || 0));
                  const retira = Math.max(0, it.quantity - pend);
                  const showCounts = Boolean(sale.delivered) || hasExplicitPending;
                  return (
                    <div key={`m-chk-${it.tireId}-${idx}`} className="p-2.5 space-y-2 bg-white">
                      <div className="flex items-start gap-2">
                        <span
                          className={`inline-flex items-center justify-center w-4 h-4 border-[1.5px] border-[#142316] mt-0.5 shrink-0 ${
                            sale.delivered ? 'bg-[#15803d] text-white border-[#15803d]' : 'bg-white'
                          }`}
                          aria-hidden="true"
                        >
                          {sale.delivered && <Check className="w-3 h-3 stroke-[3]" />}
                        </span>
                        <div className="text-[11px] text-[#141414] flex-1 min-w-0">
                          <strong className="font-bold">
                            {it.marca.toUpperCase()} {it.modelo}
                          </strong>{' '}
                          · {it.dimensiones}
                        </div>
                        <span className="font-bold text-xs text-[#142316] tabular-nums whitespace-nowrap shrink-0">
                          Compró: {it.quantity} un.
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-3 text-[10.5px] font-medium text-[#555555] pt-0.5">
                        <div className="flex items-end gap-1">
                          <span className="shrink-0">Retira:</span>
                          <span className="flex-1 border-b border-[#9ca3af] text-center font-bold text-[#142316] tabular-nums leading-none pb-0.5">
                            {showCounts ? retira : ''}
                          </span>
                          <span className="shrink-0">un.</span>
                        </div>
                        <div className="flex items-end gap-1">
                          <span className="shrink-0">Pendientes:</span>
                          <span
                            className={`flex-1 border-b border-[#9ca3af] text-center tabular-nums leading-none pb-0.5 ${
                              showCounts && pend > 0
                                ? 'font-bold text-[#b45309]'
                                : 'font-medium text-[#555555]'
                            }`}
                          >
                            {showCounts ? pend : ''}
                          </span>
                          <span className="shrink-0">un.</span>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Desktop & Print Control de Retiro Table */}
            <div className="hidden @sm:block print:block overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-[#1e3021] text-white text-[9.5px] uppercase font-bold">
                  <tr>
                    <th className="py-1.5 px-2 border-r border-[#142316] text-center w-9">OK</th>
                    <th className="py-1.5 px-2 border-r border-[#142316]">
                      Neumático / Medida
                    </th>
                    <th className="py-1.5 px-2 border-r border-[#142316] text-center w-16">
                      Compró
                    </th>
                    <th className="py-1.5 px-2 border-r border-[#142316] text-center w-24">
                      Retira
                    </th>
                    <th className="py-1.5 px-2 text-center w-24">
                      Pendientes
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#142316]">
                  {receiptItems.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="p-3 text-center text-[11px] text-[#777777]">
                        El detalle para marcar retiros aparecerá al sumar neumáticos.
                      </td>
                    </tr>
                  ) : (
                    receiptItems.map((it, idx) => {
                      const pend = sale.delivered
                        ? 0
                        : Math.min(it.quantity, Math.max(0, it.pendingQty || 0));
                      const retira = Math.max(0, it.quantity - pend);
                      const showCounts = Boolean(sale.delivered) || hasExplicitPending;
                      return (
                        <tr key={`chk-${it.tireId}-${idx}`} className="bg-white">
                          <td className="py-2 px-2 border-r border-[#142316] text-center align-middle">
                            <span
                              className={`inline-flex items-center justify-center w-4 h-4 border-[1.5px] align-middle ${
                                sale.delivered
                                  ? 'bg-[#15803d] border-[#15803d] text-white'
                                  : 'bg-white border-[#142316]'
                              }`}
                              aria-hidden="true"
                            >
                              {sale.delivered && <Check className="w-3 h-3 stroke-[3]" />}
                            </span>
                          </td>
                          <td className="py-2 px-2 border-r border-[#142316] text-[11px] text-[#141414]">
                            {it.marca.toUpperCase()} {it.modelo} · {it.dimensiones}
                          </td>
                          <td className="py-2 px-2 border-r border-[#142316] text-center font-bold text-[#142316] tabular-nums whitespace-nowrap">
                            {it.quantity} un.
                          </td>
                          <td className="pt-3.5 pb-1.5 px-2 border-r border-[#142316] text-right align-bottom">
                            <div className="flex items-end justify-end gap-1">
                              <span className="flex-1 border-b border-[#9ca3af] text-center text-[11px] font-bold text-[#142316] tabular-nums leading-none pb-0.5">
                                {showCounts ? retira : ''}
                              </span>
                              <span className="text-[10px] text-[#787878]">un.</span>
                            </div>
                          </td>
                          <td className="pt-3.5 pb-1.5 px-2 text-right align-bottom">
                            <div className="flex items-end justify-end gap-1">
                              <span
                                className={`flex-1 border-b border-[#9ca3af] text-center text-[11px] tabular-nums leading-none pb-0.5 ${
                                  showCounts && pend > 0
                                    ? 'font-bold text-[#b45309]'
                                    : 'font-medium text-[#555555]'
                                }`}
                              >
                                {showCounts ? pend : ''}
                              </span>
                              <span className="text-[10px] text-[#787878]">un.</span>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            <div className="bg-[#faf9f6] border-t border-[#142316] px-3 py-2 flex items-end gap-2 text-[10.5px] font-bold text-[#4b5563]">
              <span className="whitespace-nowrap">Fecha retiro:</span>
              <span className="flex-1 border-b border-[#9ca3af] text-[11px] font-semibold text-[#142316] tabular-nums leading-none pb-0.5 min-h-[12px]">
                {sale.delivered
                  ? sale.deliveredAt
                    ? new Date(sale.deliveredAt).toLocaleDateString('es-AR')
                    : sale.dateDisplay
                  : ''}
              </span>
            </div>
          </div>

          {/* Partner Brands Strip with Vector Graphic Logos */}
          <CottaBrandStrip theme="light" />

          {/* Service Notice */}
          <div className="bg-[#f0fdf4] border border-[#86efac] px-3 py-1.5 text-center font-bold text-[11px] uppercase tracking-wider text-[#15803d]">
            PICOS NUEVOS Y COLOCACIÓN SIN CARGO
          </div>

          {/* Notes & Signature */}
          <div className="pt-2 border-t border-[#e5e2da] flex flex-col @sm:flex-row @sm:items-end justify-between gap-3 text-[10.5px] text-[#666666]">
            <div className="space-y-0.5 max-w-md">
              {sale.notes && (
                <p className="text-xs font-semibold text-[#111111]">Observaciones: {sale.notes}</p>
              )}
              <p>{receiptFooterNote}</p>
            </div>
            <div className="border-t border-[#333333] pt-1 px-3 text-center whitespace-nowrap self-end shrink-0">
              <span className="uppercase font-bold text-[10px] text-[#444444]">Firma / Conformidad</span>
            </div>
          </div>

          {/* Reactive Bottom-Anchored Instagram Community QR Promo Footer */}
          <a
            href={instagramUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={`mt-auto relative flex items-center bg-[#f7f6f2] border border-[#142316] overflow-hidden group print:no-underline ${
              promoDensity === 'hero'
                ? 'gap-3.5 @sm:gap-5 p-3.5 pl-5 @sm:p-4 @sm:pl-6 @sm:min-h-[175px] print:min-h-[66mm]'
                : promoDensity === 'medium'
                ? 'gap-3 @sm:gap-5 p-3 pl-4.5 @sm:p-4 @sm:pl-6 @sm:min-h-[130px] print:min-h-[44mm]'
                : 'gap-3 @sm:gap-4 p-2.5 pl-4 @sm:p-3 @sm:pl-4.5'
            }`}
          >
            {/* Left Dual Accent Stripe echoing Receipt Header */}
            <div
              className={`absolute left-0 top-0 bottom-0 flex flex-col ${
                promoDensity === 'hero' ? 'w-2 @sm:w-2.5' : 'w-1.5'
              }`}
            >
              <div className="h-2/5 bg-[#016bcc]" />
              <div className="h-3/5 bg-[#22c55e]" />
            </div>

            {/* Scannable Vector QR Box */}
            <div
              className={`bg-white border border-[#142316] shrink-0 shadow-2xs ${
                promoDensity === 'hero' ? 'p-1.5 @sm:p-2' : 'p-1'
              }`}
            >
              <svg
                viewBox={`0 0 ${qrTotalModules} ${qrTotalModules}`}
                className={`block ${
                  promoDensity === 'hero'
                    ? 'w-[84px] h-[84px] @sm:w-[126px] @sm:h-[126px] print:w-[48mm] print:h-[48mm]'
                    : promoDensity === 'medium'
                    ? 'w-[76px] h-[76px] @sm:w-[100px] @sm:h-[100px] print:w-[34mm] print:h-[34mm]'
                    : 'w-[68px] h-[68px] @sm:w-[78px] @sm:h-[78px]'
                }`}
                role="img"
                aria-label={`Código QR Instagram ${socialHandle}`}
                shapeRendering="crispEdges"
              >
                <rect width={qrTotalModules} height={qrTotalModules} fill="#ffffff" />
                {qrData.matrix.map((row, r) =>
                  row.map((dark, c) =>
                    dark ? (
                      <rect
                        key={`${r}-${c}`}
                        x={c + qrQuiet}
                        y={r + qrQuiet}
                        width={1}
                        height={1}
                        fill="#142316"
                      />
                    ) : null
                  )
                )}
              </svg>
            </div>

            {/* Marketing Legend */}
            <div
              className={`min-w-0 flex-1 ${
                promoDensity === 'hero' ? 'space-y-1.5 @sm:space-y-2' : 'space-y-1 @sm:space-y-1.5'
              }`}
            >
              <span
                className={`inline-block bg-[#142316] text-[#86efac] font-bold uppercase tracking-wider px-2 py-0.5 ${
                  promoDensity === 'hero'
                    ? 'text-[9px] @sm:text-[10px]'
                    : 'text-[8.5px] @sm:text-[9.5px]'
                }`}
              >
                Escaneá el QR · Comunidad COTTA
              </span>

              <div
                className={`font-extrabold text-[#142316] leading-tight tracking-tight ${
                  promoDensity === 'hero'
                    ? 'text-[14px] @sm:text-[18px]'
                    : promoDensity === 'medium'
                    ? 'text-[13px] @sm:text-[16px]'
                    : 'text-xs @sm:text-[13.5px]'
                }`}
              >
                ¡Seguinos en Instagram y enterate primero!
              </div>

              <p
                className={`text-[#4b5563] leading-snug ${
                  promoDensity === 'hero'
                    ? 'text-[11px] @sm:text-[12px]'
                    : 'text-[10.5px] @sm:text-[11.5px]'
                }`}
              >
                Promos relámpago, cuotas sin interés, ingresos semanales y tips para cuidar tus neumáticos.
              </p>

              {promoDensity !== 'compact' && (
                <div className="hidden @sm:block text-[10.5px] font-semibold text-[#15803d]">
                  ✓ Calidad verificada · Asesoramiento directo · Stock al instante
                </div>
              )}

              <div
                className={`pt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 ${
                  promoDensity === 'hero' ? '@sm:pt-1' : ''
                }`}
              >
                <span
                  className={`inline-flex items-center gap-1.5 font-extrabold transition-colors ${
                    promoDensity === 'hero'
                      ? 'bg-[#142316] text-white px-3 py-1.5 text-xs @sm:text-[13px] group-hover:bg-[#016bcc]'
                      : 'text-[11px] @sm:text-xs text-[#142316] group-hover:text-[#016bcc]'
                  }`}
                >
                  <Instagram
                    className={`shrink-0 ${
                      promoDensity === 'hero' ? 'w-4 h-4 text-[#4ade80]' : 'w-3.5 h-3.5 text-[#15803d]'
                    }`}
                  />
                  <span>{socialHandle}</span>
                </span>
                <span className="text-[10px] font-medium text-[#6b7280] hidden @sm:inline">
                  Santa Rosa · América
                </span>
              </div>
            </div>
          </a>
        </div>
      </div>
          </div>
        </ScaledPreview>
      </div>
    </div>
  );
};
