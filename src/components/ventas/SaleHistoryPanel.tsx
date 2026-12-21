import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CopyPlus,
  Eye,
  FileSpreadsheet,
  Filter,
  PackageCheck,
  Plus,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import type { Sale } from '../../types';
import { formatCurrency } from '../../utils/formatters';
import {
  BRANCH_SHORT_MAP,
  describeSalePayment,
  exportSalesToXlsx,
  getMethodBucket,
} from './salesUtils';

interface SaleHistoryPanelProps {
  sales: Sale[];
  onViewSale: (sale: Sale) => void;
  onDuplicateSale: (sale: Sale) => void;
  onCancelSale: (saleId: string, reason?: string) => Promise<void>;
  onToggleSaleDelivery?: (saleId: string, delivered: boolean) => Promise<unknown>;
  onStartNewSale: () => void;
  forcedStatusFilterRequest?: {
    status: 'all' | 'completada' | 'pendiente' | 'anulada';
    nonce: number;
  } | null;
}

export const SaleHistoryPanel: React.FC<SaleHistoryPanelProps> = ({
  sales,
  onViewSale,
  onDuplicateSale,
  onCancelSale,
  onToggleSaleDelivery,
  onStartNewSale,
  forcedStatusFilterRequest,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [dateFilter, setDateFilter] = useState<'all' | 'today' | 'week' | 'month'>('all');
  const [branchFilter, setBranchFilter] = useState<'all' | 'santaRosa' | 'america' | 'local' | 'total'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'completada' | 'pendiente' | 'anulada'>(
    forcedStatusFilterRequest?.status || 'all'
  );
  const [paymentBucketFilter, setPaymentBucketFilter] = useState<'all' | 'efectivo' | 'tarjeta' | 'transferencia' | 'cheque'>('all');
  const [pendingCancelId, setPendingCancelId] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [isCancelling, setIsCancelling] = useState(false);
  const [togglingDeliveryId, setTogglingDeliveryId] = useState<string | null>(null);
  const [showFiltersMobile, setShowFiltersMobile] = useState(false);

  const lastForcedNonceRef = useRef<number | null>(forcedStatusFilterRequest?.nonce ?? null);
  useEffect(() => {
    if (!forcedStatusFilterRequest) return;
    if (lastForcedNonceRef.current === forcedStatusFilterRequest.nonce) return;
    lastForcedNonceRef.current = forcedStatusFilterRequest.nonce;
    setStatusFilter(forcedStatusFilterRequest.status);
    setSearchQuery('');
    setDateFilter('all');
    setBranchFilter('all');
    setPaymentBucketFilter('all');
  }, [forcedStatusFilterRequest]);

  const activeFiltersCount =
    (dateFilter !== 'all' ? 1 : 0) +
    (branchFilter !== 'all' ? 1 : 0) +
    (statusFilter !== 'all' ? 1 : 0);

  const filteredSales = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const now = new Date();
    const todayStr = now.toISOString().slice(0, 10);
    const weekAgoMs = now.getTime() - 7 * 24 * 60 * 60 * 1000;
    const monthPrefix = todayStr.slice(0, 7);

    return sales.filter((s) => {
      if (statusFilter === 'pendiente') {
        if (s.status !== 'completada' || s.delivered) return false;
      } else if (statusFilter !== 'all' && s.status !== statusFilter) {
        return false;
      }
      if (branchFilter !== 'all' && s.branch !== branchFilter) return false;

      if (dateFilter !== 'all') {
        const createdIso = String(s.createdAt || '').slice(0, 10);
        const createdMs = new Date(s.createdAt).getTime();
        if (dateFilter === 'today' && createdIso !== todayStr) return false;
        if (dateFilter === 'week' && (!Number.isFinite(createdMs) || createdMs < weekAgoMs)) return false;
        if (dateFilter === 'month' && !createdIso.startsWith(monthPrefix)) return false;
      }

      if (paymentBucketFilter !== 'all') {
        if (s.paymentDetails.isSplit && s.paymentDetails.splits?.length) {
          const matchesSplit = s.paymentDetails.splits.some(
            (sp) => getMethodBucket(sp.method) === paymentBucketFilter
          );
          if (!matchesSplit) return false;
        } else if (getMethodBucket(s.paymentDetails.method) !== paymentBucketFilter) {
          return false;
        }
      }

      if (q) {
        const itemsText = s.items
          .map((it) => `${it.marca} ${it.modelo} ${it.dimensiones}`)
          .join(' ');
        const haystack = `${s.receiptNumber} ${s.clientName} ${s.clientDoc || ''} ${s.clientVehicle || ''} ${s.operatorUsername} ${itemsText}`.toLowerCase();
        if (!q.split(/\s+/).every((tok) => haystack.includes(tok))) return false;
      }

      return true;
    });
  }, [sales, searchQuery, dateFilter, branchFilter, statusFilter, paymentBucketFilter]);

  const stats = useMemo(() => {
    const completed = filteredSales.filter((s) => s.status === 'completada');
    const cancelledCount = filteredSales.filter((s) => s.status === 'anulada').length;
    const revenue = completed.reduce((acc, s) => acc + Number(s.totalAmount || 0), 0);
    const units = completed.reduce((acc, s) => acc + Number(s.totalUnits || 0), 0);
    const avgTicket = completed.length > 0 ? Math.round(revenue / completed.length) : 0;
    return {
      completedCount: completed.length,
      cancelledCount,
      revenue,
      units,
      avgTicket,
    };
  }, [filteredSales]);

  const handleConfirmCancel = async (saleId: string) => {
    setIsCancelling(true);
    try {
      await onCancelSale(saleId, cancelReason.trim() || undefined);
      setPendingCancelId(null);
      setCancelReason('');
    } finally {
      setIsCancelling(false);
    }
  };

  const handleToggleDelivery = async (sale: Sale) => {
    if (!onToggleSaleDelivery) return;
    setTogglingDeliveryId(sale.id);
    try {
      await onToggleSaleDelivery(sale.id, !sale.delivered);
    } finally {
      setTogglingDeliveryId((curr) => (curr === sale.id ? null : curr));
    }
  };

  return (
    <div className="space-y-3 @2xl:space-y-4">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 @4xl:grid-cols-4 gap-2 @2xl:gap-2.5">
        <div className="bg-white border border-slate-200 rounded-2xl p-3 shadow-xs">
          <span className="text-[11px] font-semibold text-slate-500 block truncate">
            Facturación Neta
          </span>
          <strong className="text-base @sm:text-xl font-mono font-black text-emerald-700 tabular-nums block mt-0.5 truncate">
            {formatCurrency(stats.revenue)}
          </strong>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-3 shadow-xs">
          <span className="text-[11px] font-semibold text-slate-500 block truncate">
            Neumáticos
          </span>
          <strong className="text-base @sm:text-xl font-mono font-black text-slate-900 tabular-nums block mt-0.5">
            {stats.units} un.
          </strong>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-3 shadow-xs">
          <span className="text-[11px] font-semibold text-slate-500 block truncate">
            Ventas / Promedio
          </span>
          <strong className="text-base @sm:text-xl font-mono font-black text-slate-900 tabular-nums block mt-0.5 truncate">
            {stats.completedCount}{' '}
            <span className="text-[11px] @sm:text-xs font-semibold text-slate-500">
              · {formatCurrency(stats.avgTicket)}
            </span>
          </strong>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-3 shadow-xs flex flex-col justify-between gap-1.5">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Anuladas:</span>
            <strong className="font-mono text-slate-900 tabular-nums">{stats.cancelledCount}</strong>
          </div>
          <button
            type="button"
            onClick={onStartNewSale}
            className="w-full min-h-[42px] @2xl:min-h-[36px] bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors shadow-xs"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Nueva Venta</span>
          </button>
        </div>
      </div>

      {/* Filters & Excel Export */}
      <div className="bg-white border border-slate-200 rounded-2xl p-3 shadow-xs space-y-2.5">
        <div className="flex flex-col @3xl:grid @3xl:grid-cols-12 gap-2">
          <div className="@3xl:col-span-5 flex items-center gap-1.5">
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar comprobante, cliente, patente..."
                className="w-full min-h-[44px] @2xl:min-h-[38px] bg-slate-50 focus:bg-white border border-slate-200 focus:border-sky-500 rounded-xl pl-9 pr-9 text-base @2xl:text-xs outline-hidden transition-colors"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-0.5 top-1/2 -translate-y-1/2 min-w-[38px] min-h-[38px] flex items-center justify-center text-slate-400 hover:text-slate-800 rounded-lg cursor-pointer"
                  aria-label="Limpiar búsqueda"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* Mobile Filters Drawer Toggle (< @3xl) */}
            <button
              type="button"
              onClick={() => setShowFiltersMobile((v) => !v)}
              className={`@3xl:hidden min-h-[44px] px-3 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap ${
                showFiltersMobile || activeFiltersCount > 0
                  ? 'bg-slate-900 border-slate-900 text-emerald-300'
                  : 'bg-slate-100 border-slate-200 text-slate-700'
              }`}
            >
              <Filter className="w-3.5 h-3.5" />
              <span>Filtros</span>
              {activeFiltersCount > 0 && (
                <span className="font-mono text-[10px] bg-emerald-500 text-slate-950 rounded-md px-1.5">
                  {activeFiltersCount}
                </span>
              )}
            </button>
          </div>

          <div
            className={`${
              showFiltersMobile ? 'grid' : 'hidden @3xl:contents'
            } grid-cols-1 @sm:grid-cols-3 gap-2`}
          >
            <select
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value as any)}
              className="@3xl:col-span-2 min-h-[44px] @2xl:min-h-[38px] bg-slate-50 border border-slate-200 rounded-xl px-2.5 text-base @2xl:text-xs font-semibold outline-hidden cursor-pointer"
            >
              <option value="all">Todas las fechas</option>
              <option value="today">Hoy</option>
              <option value="week">Últimos 7 días</option>
              <option value="month">Mes actual</option>
            </select>

            <select
              value={branchFilter}
              onChange={(e) => setBranchFilter(e.target.value as any)}
              className="@3xl:col-span-2 min-h-[44px] @2xl:min-h-[38px] bg-slate-50 border border-slate-200 rounded-xl px-2.5 text-base @2xl:text-xs font-semibold outline-hidden cursor-pointer"
            >
              <option value="all">Todas sucursales</option>
              <option value="santaRosa">Santa Rosa</option>
              <option value="america">América</option>
              <option value="local">Casa Central</option>
              <option value="total">Multi-Depósito</option>
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              className="@3xl:col-span-1 min-h-[44px] @2xl:min-h-[38px] bg-slate-50 border border-slate-200 rounded-xl px-2.5 text-base @2xl:text-xs font-semibold outline-hidden cursor-pointer"
            >
              <option value="all">Estado</option>
              <option value="completada">Activas</option>
              <option value="pendiente">Pend. retiro</option>
              <option value="anulada">Anuladas</option>
            </select>
          </div>

          <button
            type="button"
            onClick={() => exportSalesToXlsx(filteredSales)}
            disabled={filteredSales.length === 0}
            className="@3xl:col-span-2 min-h-[44px] @2xl:min-h-[38px] px-3 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>Excel (.xlsx)</span>
          </button>
        </div>

        {/* Payment method filter rail (horizontal scroll on mobile) */}
        <div className="flex items-center gap-1.5 pt-2 border-t border-slate-100 overflow-x-auto no-scrollbar">
          <span className="text-[11px] font-semibold text-slate-500 mr-0.5 shrink-0">Medio:</span>
          {(
            [
              ['all', 'Todos'],
              ['efectivo', 'Efectivo'],
              ['tarjeta', 'Tarjetas / Cuotas'],
              ['transferencia', 'Transf. / MP QR'],
              ['cheque', 'Cheques'],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => setPaymentBucketFilter(val)}
              className={`min-h-[38px] @2xl:min-h-[32px] px-3 text-xs font-bold rounded-xl border cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                paymentBucketFilter === val
                  ? 'bg-slate-900 border-slate-900 text-emerald-300'
                  : 'bg-slate-50 border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Results: Empty */}
      {filteredSales.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl py-12 px-4 text-center text-sm text-slate-500">
          No hay ventas registradas que coincidan con los filtros seleccionados.
        </div>
      ) : (
        <>
          {/* Mobile Card List (< md) */}
          <div className="grid grid-cols-1 gap-2.5 md:hidden">
            {filteredSales.map((s) => {
              const isCancelled = s.status === 'anulada';
              const isPendingCancel = pendingCancelId === s.id;
              return (
                <div
                  key={`card-${s.id}`}
                  className={`bg-white border border-slate-200 rounded-2xl p-3.5 shadow-xs space-y-2.5 ${
                    isCancelled ? 'opacity-70 bg-rose-50/30' : ''
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-mono font-black text-xs text-slate-900">
                          {s.receiptNumber}
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-[11px] font-semibold text-slate-700">
                          {BRANCH_SHORT_MAP[s.branch] || s.branch}
                        </span>
                        {!isCancelled && s.delivered && (
                          <span className="px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-bold flex items-center gap-1">
                            <PackageCheck className="w-3 h-3" />
                            <span>Entregados</span>
                          </span>
                        )}
                        {isCancelled && (
                          <span className="px-2 py-0.5 rounded-md bg-rose-600 text-white text-[10px] font-bold">
                            Anulada
                          </span>
                        )}
                      </div>
                      <strong className="text-sm text-slate-900 block mt-1">{s.clientName}</strong>
                      <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                        {s.dateDisplay} · {s.timeDisplay} · {s.operatorUsername}
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="font-mono font-black text-base text-emerald-700 tabular-nums">
                        {formatCurrency(s.totalAmount)}
                      </div>
                      <div className="text-[11px] font-mono font-bold text-slate-500">
                        {s.totalUnits} un.
                      </div>
                    </div>
                  </div>

                  <div className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-xl p-2.5 space-y-1">
                    {s.items.map((it, idx) => (
                      <div key={idx} className="truncate">
                        <strong>{it.quantity}×</strong> {it.marca} {it.modelo} ({it.dimensiones})
                      </div>
                    ))}
                    <div className="text-[11px] font-semibold text-emerald-700 pt-1 border-t border-slate-200">
                      {describeSalePayment(s)}
                    </div>
                    {s.notes && (() => {
                      const isDiffNote = /pago dividido|excede|falta|diferencia/i.test(s.notes);
                      return (
                        <div
                          className={`text-[11px] rounded-lg px-2 py-1.5 flex items-start gap-1.5 mt-1 ${
                            isDiffNote
                              ? 'bg-amber-50 border border-amber-200 text-amber-900 font-semibold'
                              : 'bg-white border border-slate-200 text-slate-600'
                          }`}
                        >
                          {isDiffNote && (
                            <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                          )}
                          <span className="leading-snug break-words">{s.notes}</span>
                        </div>
                      );
                    })()}
                  </div>

                  {isPendingCancel ? (
                    <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl space-y-2">
                      <div className="text-xs font-bold text-rose-900">
                        ¿Anular {s.receiptNumber} y reintegrar {s.totalUnits} un. al stock?
                      </div>
                      <input
                        type="text"
                        value={cancelReason}
                        onChange={(e) => setCancelReason(e.target.value)}
                        placeholder="Motivo de anulación (opcional)..."
                        className="w-full min-h-[40px] bg-white border border-rose-300 rounded-xl px-3 text-base sm:text-xs outline-hidden"
                      />
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setPendingCancelId(null);
                            setCancelReason('');
                          }}
                          className="min-h-[40px] px-3 bg-white border border-slate-200 rounded-xl text-xs font-bold cursor-pointer"
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          disabled={isCancelling}
                          onClick={() => handleConfirmCancel(s.id)}
                          className="min-h-[40px] px-3 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50"
                        >
                          {isCancelling ? 'Anulando...' : 'Confirmar'}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => onViewSale(s)}
                        className="flex-1 min-h-[44px] px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-emerald-300 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Eye className="w-4 h-4" />
                        <span>Ver Comprobante</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onDuplicateSale(s)}
                        className="min-h-[44px] px-3 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-800 font-bold text-xs flex items-center justify-center gap-1 cursor-pointer"
                        title="Copiar ítems a una nueva venta"
                      >
                        <CopyPlus className="w-4 h-4" />
                        <span>Duplicar</span>
                      </button>

                      {!isCancelled && onToggleSaleDelivery && (
                        <button
                          type="button"
                          disabled={togglingDeliveryId === s.id}
                          onClick={() => handleToggleDelivery(s)}
                          aria-pressed={Boolean(s.delivered)}
                          className={`min-h-[44px] px-3 rounded-xl border font-bold text-xs flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50 ${
                            s.delivered
                              ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                              : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          <PackageCheck className="w-4 h-4" />
                          <span>{s.delivered ? 'Entregados' : 'Marcar entrega'}</span>
                        </button>
                      )}

                      {!isCancelled && (
                        <button
                          type="button"
                          onClick={() => {
                            setPendingCancelId(s.id);
                            setCancelReason('');
                          }}
                          className="min-h-[44px] px-3 rounded-xl bg-white hover:bg-rose-50 border border-rose-200 text-rose-700 font-bold text-xs flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <RotateCcw className="w-4 h-4" />
                          <span>Anular</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Desktop / Tablet List Table (>= md) */}
          <div className="hidden md:block bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-slate-900 text-white text-[11px] font-semibold">
                <tr>
                  <th className="p-2 lg:p-2.5 border-r border-slate-700">Comprobante</th>
                  <th className="p-2 lg:p-2.5 border-r border-slate-700">Fecha</th>
                  <th className="p-2 lg:p-2.5 border-r border-slate-700">Cliente</th>
                  <th className="p-2 lg:p-2.5 border-r border-slate-700">Detalle</th>
                  <th className="p-2 lg:p-2.5 border-r border-slate-700">Medio de Pago</th>
                  <th className="p-2 lg:p-2.5 border-r border-slate-700 text-right">Total</th>
                  <th className="p-2 lg:p-2.5 text-center">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredSales.map((s) => {
                  const isCancelled = s.status === 'anulada';
                  const isPendingCancel = pendingCancelId === s.id;
                  return (
                    <React.Fragment key={`row-${s.id}`}>
                      <tr className={`hover:bg-slate-50 ${isCancelled ? 'opacity-60 bg-red-50/30' : ''}`}>
                        <td className="p-2.5 border-r border-slate-200 font-mono font-bold whitespace-nowrap">
                          <div className={isCancelled ? 'line-through' : ''}>{s.receiptNumber}</div>
                          {!isCancelled && s.delivered && (
                            <span className="inline-flex items-center gap-1 mt-0.5 px-1.5 py-0.5 bg-[#dcfce7] border border-emerald-600 text-emerald-900 text-[9px] font-sans font-bold uppercase">
                              <PackageCheck className="w-2.5 h-2.5" />
                              <span>Entregados</span>
                            </span>
                          )}
                          {isCancelled && (
                            <span className="inline-block mt-0.5 px-1.5 py-0.5 bg-red-700 text-white text-[9px] font-black uppercase">
                              Anulada
                            </span>
                          )}
                        </td>
                        <td className="p-2.5 border-r border-slate-200 font-mono text-[11px] whitespace-nowrap tabular-nums">
                          <div>{s.dateDisplay}</div>
                          <div className="text-[#666666]">{s.timeDisplay}</div>
                        </td>
                        <td className="p-2.5 border-r border-slate-200">
                          <strong className="text-slate-900 block">{s.clientName}</strong>
                          <span className="text-[11px] text-[#666666]">
                            {[s.clientVehicle, s.clientDoc, BRANCH_SHORT_MAP[s.branch] || s.branch]
                              .filter(Boolean)
                              .join(' · ')}
                          </span>
                        </td>
                        <td className="p-2.5 border-r border-slate-200 max-w-xs">
                          <div className="space-y-0.5 text-[11px]">
                            {s.items.slice(0, 3).map((it, i) => (
                              <div key={i} className="truncate">
                                <strong>{it.quantity}×</strong> {it.marca} {it.modelo} ({it.dimensiones})
                              </div>
                            ))}
                            {s.items.length > 3 && (
                              <div className="text-[10px] text-[#666666]">
                                +{s.items.length - 3} ítems más
                              </div>
                            )}
                          </div>
                        </td>
                        <td className="p-2.5 border-r border-slate-200 max-w-[240px]">
                          <div className="text-[11px] font-semibold text-emerald-700 line-clamp-2">
                            {describeSalePayment(s)}
                          </div>
                          {s.notes && (() => {
                            const isDiffNote = /pago dividido|excede|falta|diferencia/i.test(s.notes);
                            return (
                              <div
                                className={`mt-1 text-[10.5px] rounded-md px-1.5 py-1 flex items-start gap-1 leading-snug ${
                                  isDiffNote
                                    ? 'bg-amber-50 border border-amber-200 text-amber-900 font-semibold'
                                    : 'bg-slate-50 border border-slate-200 text-slate-600'
                                }`}
                                title={s.notes}
                              >
                                {isDiffNote && (
                                  <AlertTriangle className="w-3 h-3 text-amber-600 shrink-0 mt-0.5" />
                                )}
                                <span className="break-words">{s.notes}</span>
                              </div>
                            );
                          })()}
                        </td>
                        <td className="p-2.5 border-r border-slate-200 text-right font-mono font-black tabular-nums whitespace-nowrap">
                          <div className={isCancelled ? 'line-through text-red-700' : 'text-slate-900'}>
                            {formatCurrency(s.totalAmount)}
                          </div>
                          <div className="text-[10px] font-semibold text-[#666666]">
                            {s.totalUnits} un.
                          </div>
                        </td>
                        <td className="p-2.5 text-center whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => onViewSale(s)}
                              className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-emerald-300 font-bold text-[11px] flex items-center gap-1 cursor-pointer transition-colors"
                              title="Ver / Imprimir comprobante"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>Ver</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => onDuplicateSale(s)}
                              className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-700 cursor-pointer transition-colors"
                              title="Duplicar venta como borrador"
                            >
                              <CopyPlus className="w-3.5 h-3.5" />
                            </button>

                            {!isCancelled && onToggleSaleDelivery && (
                              <button
                                type="button"
                                disabled={togglingDeliveryId === s.id}
                                onClick={() => handleToggleDelivery(s)}
                                aria-pressed={Boolean(s.delivered)}
                                className={`px-2 py-1.5 rounded-lg border text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50 transition-colors ${
                                  s.delivered
                                    ? 'bg-emerald-50 hover:bg-emerald-100 border-emerald-300 text-emerald-800'
                                    : 'bg-white hover:bg-slate-100 border-slate-200 text-slate-600'
                                }`}
                                title={
                                  s.delivered
                                    ? 'Quitar marca de entregados'
                                    : 'Marcar neumáticos como entregados'
                                }
                              >
                                <PackageCheck className="w-3.5 h-3.5" />
                                <span>{s.delivered ? 'Entregados' : 'Entregar'}</span>
                              </button>
                            )}

                            {!isCancelled && (
                              <button
                                type="button"
                                onClick={() => {
                                  setPendingCancelId(isPendingCancel ? null : s.id);
                                  setCancelReason('');
                                }}
                                className="p-1.5 rounded-lg bg-white hover:bg-rose-50 border border-slate-200 hover:border-rose-300 text-slate-500 hover:text-rose-700 cursor-pointer transition-colors"
                                title="Anular venta y reintegrar stock"
                                aria-label="Anular venta y reintegrar stock"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>

                      {isPendingCancel && (
                        <tr className="bg-rose-50/70">
                          <td colSpan={7} className="p-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-xs font-bold text-rose-900">
                                Anular {s.receiptNumber} (reintegra {s.totalUnits} un. a sus depósitos):
                              </span>
                              <div className="flex items-center gap-2 flex-1 max-w-md">
                                <input
                                  type="text"
                                  value={cancelReason}
                                  onChange={(e) => setCancelReason(e.target.value)}
                                  placeholder="Motivo de anulación (opcional)..."
                                  className="flex-1 min-h-[34px] bg-white border border-rose-300 rounded-xl px-2.5 text-xs outline-hidden"
                                />
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPendingCancelId(null);
                                    setCancelReason('');
                                  }}
                                  className="min-h-[34px] px-3 bg-white border border-slate-200 rounded-xl text-xs font-bold cursor-pointer"
                                >
                                  Cancelar
                                </button>
                                <button
                                  type="button"
                                  disabled={isCancelling}
                                  onClick={() => handleConfirmCancel(s.id)}
                                  className="min-h-[34px] px-3 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50"
                                >
                                  {isCancelling ? 'Anulando...' : 'Confirmar'}
                                </button>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
};
