import React, { useMemo, useState } from 'react';
import {
  Package,
  Banknote,
  Share2,
  FileText,
  ArrowRight,
  Building2,
  Landmark,
  ShoppingBag,
  Settings,
  Clock,
  Eye,
  PackageCheck,
  RefreshCw,
} from 'lucide-react';
import { Sale } from '../types';
import { SidebarCategory } from './Sidebar';
import { CottaLogo } from './CottaLogo';

interface HomeModuleProps {
  onSelectCategory: (category: SidebarCategory) => void;
  totalProductsCount: number;
  salesHistory?: Sale[];
  onToggleSaleDelivery?: (saleId: string, delivered: boolean) => Promise<Sale>;
  onOpenSaleInVentas?: (sale: Sale) => void;
  onOpenPendingPickups?: () => void;
}

interface PrimaryCardConfig {
  id: SidebarCategory;
  name: string;
  shortDesc: string;
  actionText: string;
  icon: React.ComponentType<{ className?: string }>;
  iconWrap: string;
  actionClass: string;
  cardHover: string;
}

const PRIMARY_CARDS: PrimaryCardConfig[] = [
  {
    id: 'productos',
    name: 'Stock y Precios',
    shortDesc: 'Buscar cubiertas, ver cuántas hay en cada depósito y revisar precios.',
    actionText: 'Abrir Stock',
    icon: Package,
    iconWrap: 'bg-sky-100 text-sky-700',
    actionClass: 'text-sky-700 group-hover:text-sky-800',
    cardHover: 'hover:border-sky-300',
  },
  {
    id: 'precios',
    name: 'Cuotas y Medios de Pago',
    shortDesc: 'Ver contado, Banco Nación, Banco Pampa, cheques y mayorista.',
    actionText: 'Ver Cuotas',
    icon: Banknote,
    iconWrap: 'bg-amber-100 text-amber-700',
    actionClass: 'text-amber-700 group-hover:text-amber-800',
    cardHover: 'hover:border-amber-300',
  },
  {
    id: 'ventas',
    name: 'Vender y Caja',
    shortDesc: 'Armar una venta, descontar stock, bajar comprobante y ver el historial.',
    actionText: 'Ir a Ventas',
    icon: ShoppingBag,
    iconWrap: 'bg-emerald-100 text-emerald-700',
    actionClass: 'text-emerald-700 group-hover:text-emerald-800',
    cardHover: 'hover:border-emerald-400',
  },
  {
    id: 'monitor-bcra',
    name: 'Monitor BCRA',
    shortDesc: 'Consultar situación crediticia y deudas antes de financiar.',
    actionText: 'Abrir Monitor',
    icon: Landmark,
    iconWrap: 'bg-violet-100 text-violet-700',
    actionClass: 'text-violet-700 group-hover:text-violet-800',
    cardHover: 'hover:border-violet-300',
  },
];

interface SecondaryShortcutConfig {
  id: SidebarCategory;
  name: string;
  desc: string;
  icon: React.ComponentType<{ className?: string }>;
  iconClass: string;
}

const SECONDARY_TOP_SHORTCUT: SecondaryShortcutConfig = {
  id: 'config',
  name: 'Excel y Ajustes',
  desc: 'Subir o bajar listas de precios, porcentajes y copias',
  icon: Settings,
  iconClass: 'bg-slate-200 text-slate-700',
};

const SECONDARY_BOTTOM_SHORTCUTS: SecondaryShortcutConfig[] = [
  {
    id: 'compartir',
    name: 'WhatsApp y Flyers',
    desc: 'Armar placas listas para mandar',
    icon: Share2,
    iconClass: 'bg-green-100 text-green-700',
  },
  {
    id: 'presupuestos',
    name: 'Presupuestos',
    desc: 'Cotizaciones en PDF o A5',
    icon: FileText,
    iconClass: 'bg-indigo-100 text-indigo-700',
  },
];

function getPendingUnitsForSale(sale: Sale): number {
  const pendingItems = (sale.items || []).filter((it) => it.branch === 'pendiente');
  if (pendingItems.length > 0) {
    return pendingItems.reduce((acc, it) => acc + Number(it.quantity || 0), 0);
  }
  return Number(sale.totalUnits || 0);
}

function summarizeSaleItems(sale: Sale): string {
  const explicitPending = (sale.items || []).filter((it) => it.branch === 'pendiente');
  const sourceItems = explicitPending.length > 0 ? explicitPending : sale.items || [];
  const grouped = new Map<string, { label: string; qty: number }>();
  for (const it of sourceItems) {
    const key = `${it.tireId}::${it.dimensiones}::${it.marca}::${it.modelo}`;
    const existing = grouped.get(key);
    if (existing) {
      existing.qty += it.quantity;
    } else {
      grouped.set(key, {
        label: `${it.dimensiones} ${it.marca}`.trim(),
        qty: it.quantity,
      });
    }
  }
  const list = Array.from(grouped.values());
  if (list.length === 0) return `${sale.totalUnits || 0} un.`;
  if (list.length === 1) return `${list[0].qty}× ${list[0].label}`;
  return `${list[0].qty}× ${list[0].label} +${list.length - 1}`;
}

function getAgeLabel(createdAt: string): string | null {
  const created = new Date(createdAt);
  if (Number.isNaN(created.getTime())) return null;
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfSaleDay = new Date(
    created.getFullYear(),
    created.getMonth(),
    created.getDate()
  ).getTime();
  const diffDays = Math.floor((startOfToday - startOfSaleDay) / (24 * 60 * 60 * 1000));
  if (diffDays <= 0) return 'Hoy';
  if (diffDays === 1) return 'Ayer';
  return `Hace ${diffDays}d`;
}

export const HomeModule: React.FC<HomeModuleProps> = ({
  onSelectCategory,
  totalProductsCount,
  salesHistory = [],
  onToggleSaleDelivery,
  onOpenSaleInVentas,
  onOpenPendingPickups,
}) => {
  const [markingId, setMarkingId] = useState<string | null>(null);

  const pendingPickups = useMemo(
    () => salesHistory.filter((s) => s.status === 'completada' && !s.delivered),
    [salesHistory]
  );

  const totalPendingUnits = useMemo(
    () => pendingPickups.reduce((acc, s) => acc + getPendingUnitsForSale(s), 0),
    [pendingPickups]
  );

  const handleMarkDelivered = async (saleId: string) => {
    if (!onToggleSaleDelivery || markingId) return;
    setMarkingId(saleId);
    try {
      await onToggleSaleDelivery(saleId, true);
    } finally {
      setMarkingId((curr) => (curr === saleId ? null : curr));
    }
  };

  return (
    <div className="flex-1 min-h-0 h-full w-full overflow-y-auto bg-slate-100">
      <div className="max-w-5xl mx-auto px-3.5 sm:px-6 py-3.5 sm:py-5 space-y-4 sm:space-y-5 pb-8">
        {/* Welcoming Header Banner (compact) + Total Neumáticos & Pendientes Totales boxes */}
        <section className="bg-slate-900 text-white rounded-2xl p-3 sm:p-4 lg:p-5 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 sm:gap-3.5">
          <div className="space-y-1 sm:space-y-1.5">
            <div className="hidden sm:block">
              <CottaLogo size="sm" variant="light" showSubtitle={false} />
            </div>
            <div>
              <h1 className="text-base sm:text-xl font-bold tracking-tight text-white leading-tight">
                ¿Qué querés hacer hoy?
              </h1>
              <p className="text-[11px] sm:text-xs text-slate-300 mt-0.5 leading-snug">
                Tocá cualquier botón grande para entrar. Siempre podés volver acá tocando{' '}
                <strong className="text-white">Inicio</strong>.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:flex sm:items-stretch gap-2 shrink-0">
            {/* Box: Pendientes Totales -> click takes user to Pendientes */}
            <button
              type="button"
              onClick={onOpenPendingPickups}
              className={`rounded-xl px-3 py-2 sm:px-3.5 sm:py-2.5 text-left transition-colors cursor-pointer sm:min-w-[136px] border ${
                totalPendingUnits > 0
                  ? 'bg-amber-500/15 hover:bg-amber-500/30 border-amber-400/45'
                  : 'bg-slate-800/80 hover:bg-slate-800 border-slate-700'
              }`}
              title="Ir a ver todas las ventas pendientes de retiro"
            >
              <div
                className={`flex items-center gap-1.5 text-[11px] font-semibold whitespace-nowrap ${
                  totalPendingUnits > 0 ? 'text-amber-300' : 'text-slate-300'
                }`}
              >
                <Clock className="w-3.5 h-3.5 shrink-0" />
                <span>Pendientes totales</span>
              </div>
              <div className="flex items-baseline justify-between gap-2 mt-0.5">
                <span className="font-mono font-bold text-xl sm:text-2xl text-white tabular-nums leading-tight">
                  {totalPendingUnits}
                </span>
                <span
                  className={`text-[11px] font-semibold whitespace-nowrap ${
                    totalPendingUnits > 0 ? 'text-amber-200' : 'text-slate-400'
                  }`}
                >
                  {pendingPickups.length > 0
                    ? `${pendingPickups.length} ${pendingPickups.length === 1 ? 'venta' : 'ventas'}`
                    : 'Al día'}
                </span>
              </div>
            </button>

            {/* Box: Neumáticos en catálogo */}
            <button
              type="button"
              onClick={() => onSelectCategory('productos')}
              className="bg-emerald-600/20 hover:bg-emerald-600/35 border border-emerald-500/40 rounded-xl px-3 py-2 sm:px-3.5 sm:py-2.5 text-left transition-colors cursor-pointer sm:min-w-[136px]"
            >
              <div className="flex items-center gap-1.5 text-emerald-300 text-[11px] font-semibold whitespace-nowrap">
                <Package className="w-3.5 h-3.5 shrink-0" />
                <span>Neumáticos en catálogo</span>
              </div>
              <div className="font-mono font-bold text-xl sm:text-2xl text-white tabular-nums leading-tight mt-0.5">
                {totalProductsCount}
              </div>
            </button>
          </div>
        </section>

        {/* Compact Reminder Strip: Pendientes de Retiro (between Welcome banner and Action Cards) */}
        {pendingPickups.length > 0 && (
          <section
            id="pendientes-retiro"
            className="bg-white border border-amber-300 rounded-xl overflow-hidden shadow-2xs"
            aria-label="Recordatorio rápido de pendientes de retiro"
          >
            <div className="bg-amber-50 border-b border-amber-200 px-3 py-1.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Clock className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                <span className="text-xs font-bold text-amber-950 truncate">
                  Pendientes de retiro
                </span>
                <span className="text-[11px] font-semibold text-amber-800 tabular-nums whitespace-nowrap">
                  · {pendingPickups.length} {pendingPickups.length === 1 ? 'venta' : 'ventas'} ({totalPendingUnits} u.)
                </span>
              </div>

              {onOpenPendingPickups && (
                <button
                  type="button"
                  onClick={onOpenPendingPickups}
                  className="text-[11px] font-bold text-amber-900 hover:text-amber-950 flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <span>Ver todos</span>
                  <ArrowRight className="w-3 h-3" />
                </button>
              )}
            </div>

            <div className="divide-y divide-slate-200 max-h-[126px] overflow-y-auto">
              {pendingPickups.map((sale) => {
                const ageLabel = getAgeLabel(sale.createdAt);
                const pendingUnits = getPendingUnitsForSale(sale);
                const isMarking = markingId === sale.id;
                return (
                  <div
                    key={sale.id}
                    className="px-3 py-1.5 flex items-center justify-between gap-2 hover:bg-amber-50/40 transition-colors"
                  >
                    <div className="min-w-0 flex-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                      <span className="font-mono text-[11px] font-bold text-amber-800 tabular-nums shrink-0">
                        {sale.receiptNumber}
                      </span>
                      <span className="font-bold text-slate-900 truncate max-w-[160px] sm:max-w-none">
                        {sale.clientName}
                      </span>
                      <span className="text-slate-600 truncate hidden sm:inline">
                        · {summarizeSaleItems(sale)}
                      </span>
                      <span className="text-[11px] font-semibold text-amber-800 tabular-nums whitespace-nowrap">
                        · {pendingUnits} pend.
                      </span>
                      {ageLabel && (
                        <span className="text-[11px] text-slate-500 whitespace-nowrap">
                          · {ageLabel}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {onOpenSaleInVentas && (
                        <button
                          type="button"
                          onClick={() => onOpenSaleInVentas(sale)}
                          className="min-h-[28px] px-2 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-800 text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap"
                        >
                          <Eye className="w-3 h-3 shrink-0" />
                          <span>Ver</span>
                        </button>
                      )}

                      {onToggleSaleDelivery && (
                        <button
                          type="button"
                          disabled={isMarking}
                          onClick={() => handleMarkDelivered(sale.id)}
                          className="min-h-[28px] px-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap"
                        >
                          {isMarking ? (
                            <RefreshCw className="w-3 h-3 animate-spin shrink-0" />
                          ) : (
                            <PackageCheck className="w-3 h-3 shrink-0" />
                          )}
                          <span>{isMarking ? '...' : 'Entregado'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Primary Big Action Cards */}
        <section
          className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 sm:gap-4"
          aria-label="Secciones principales"
        >
          {PRIMARY_CARDS.map((card) => {
            const Icon = card.icon;
            return (
              <button
                key={card.id}
                type="button"
                onClick={() => onSelectCategory(card.id)}
                className={`group bg-white border border-slate-200 ${card.cardHover} rounded-2xl p-4 sm:p-5 text-left shadow-2xs hover:shadow-md transition-all cursor-pointer flex flex-col justify-between gap-4 min-h-[146px]`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div
                    className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 ${card.iconWrap}`}
                  >
                    <Icon className="w-6 h-6" />
                  </div>
                  <span
                    className="w-9 h-9 rounded-lg bg-slate-100 group-hover:bg-slate-900 group-hover:text-white text-slate-500 flex items-center justify-center transition-colors shrink-0"
                    aria-hidden="true"
                  >
                    <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
                  </span>
                </div>

                <div>
                  <h2 className="text-lg font-bold text-slate-900 tracking-tight">{card.name}</h2>
                  <p className="text-sm text-slate-600 leading-snug mt-1">{card.shortDesc}</p>
                </div>

                <div className={`text-sm font-bold flex items-center gap-1.5 ${card.actionClass}`}>
                  <span>{card.actionText}</span>
                  <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
                </div>
              </button>
            );
          })}
        </section>

        {/* Secondary Tools */}
        <section className="space-y-2.5" aria-label="Más herramientas">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 px-1">
            Más herramientas
          </h3>
          <div className="space-y-2.5 sm:space-y-3">
            {(() => {
              const TopIcon = SECONDARY_TOP_SHORTCUT.icon;
              return (
                <button
                  type="button"
                  onClick={() => onSelectCategory(SECONDARY_TOP_SHORTCUT.id)}
                  className="w-full bg-white border border-slate-200 hover:border-slate-300 rounded-xl p-3.5 text-left flex items-center gap-3 shadow-2xs hover:shadow-sm transition-all cursor-pointer min-h-[68px]"
                >
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${SECONDARY_TOP_SHORTCUT.iconClass}`}
                  >
                    <TopIcon className="w-5 h-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-bold text-slate-900 truncate">
                      {SECONDARY_TOP_SHORTCUT.name}
                    </div>
                    <div className="text-xs text-slate-500 truncate">
                      {SECONDARY_TOP_SHORTCUT.desc}
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
                </button>
              );
            })()}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
              {SECONDARY_BOTTOM_SHORTCUTS.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectCategory(item.id)}
                    className="bg-white border border-slate-200 hover:border-slate-300 rounded-xl p-3.5 text-left flex items-center gap-3 shadow-2xs hover:shadow-sm transition-all cursor-pointer min-h-[68px]"
                  >
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${item.iconClass}`}
                    >
                      <Icon className="w-5 h-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-bold text-slate-900 truncate">{item.name}</div>
                      <div className="text-xs text-slate-500 truncate">{item.desc}</div>
                    </div>
                    <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* Subtle Footer */}
        <footer className="pt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 px-1">
          <div className="flex items-center gap-1.5">
            <Building2 className="w-4 h-4 text-slate-400 shrink-0" />
            <span>Santa Rosa (La Pampa) · América (Bs. As.)</span>
          </div>
          <span className="font-medium text-slate-400">COTTA Neumáticos</span>
        </footer>
      </div>
    </div>
  );
};
