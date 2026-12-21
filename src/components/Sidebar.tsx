import React, { useMemo } from 'react';
import {
  X,
  ShoppingBag,
  FileText,
  Settings,
  ShieldCheck,
  ChevronRight,
  Package,
  Banknote,
  Share2,
  Home,
  Landmark,
  PanelLeftClose,
  PanelLeftOpen,
  History,
  Moon,
  Sun,
  Bell,
  Clock,
} from 'lucide-react';
import type { Sale } from '../types';
import { CottaLogo } from './CottaLogo';
import { MobileAppInstallBanner } from './MobileAppInstallBanner';

export type SidebarCategory =
  | 'home'
  | 'productos'
  | 'precios'
  | 'compartir'
  | 'ventas'
  | 'presupuestos'
  | 'stock'
  | 'config'
  | 'monitor-bcra';

interface SidebarProps {
  activeCategory: SidebarCategory;
  onSelectCategory: (category: SidebarCategory) => void;
  onOpenVentaModal?: () => void;
  isExpanded: boolean;
  onToggleExpanded: () => void;
  isMobileOpen: boolean;
  onCloseMobile: () => void;
  onOpenMobile: () => void;
  productCount: number;
  userRole?: string;
  onOpenHistoryModal?: () => void;
  revisionsCount?: number;
  isDarkMode?: boolean;
  onToggleDarkMode?: () => void;
  salesHistory?: Sale[];
  onOpenPendingPickups?: () => void;
  onOpenSaleInVentas?: (sale: Sale) => void;
  pwaInstall?: {
    isInstalled: boolean;
    isInstallable: boolean;
    isIOS: boolean;
    isInIframe: boolean;
    install: () => Promise<boolean>;
  };
}

interface CategoryItem {
  id: SidebarCategory;
  name: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  activeClass: string;
  iconTint: string;
  mobileIconBg: string;
}

const MAIN_CATEGORIES: CategoryItem[] = [
  {
    id: 'home',
    name: 'Inicio',
    description: 'Menú principal',
    icon: Home,
    activeClass: 'bg-slate-700 text-white shadow-xs',
    iconTint: 'text-slate-300',
    mobileIconBg: 'bg-slate-700 text-white',
  },
  {
    id: 'productos',
    name: 'Stock y Precios',
    description: 'Buscar y ver cubiertas',
    icon: Package,
    activeClass: 'bg-sky-600 text-white shadow-xs',
    iconTint: 'text-sky-400',
    mobileIconBg: 'bg-sky-500/20 text-sky-300',
  },
  {
    id: 'precios',
    name: 'Cuotas y Pagos',
    description: 'Contado, BNA, Pampa',
    icon: Banknote,
    activeClass: 'bg-amber-600 text-white shadow-xs',
    iconTint: 'text-amber-400',
    mobileIconBg: 'bg-amber-500/20 text-amber-300',
  },
  {
    id: 'compartir',
    name: 'WhatsApp y Flyers',
    description: 'Armar placas para enviar',
    icon: Share2,
    activeClass: 'bg-green-600 text-white shadow-xs',
    iconTint: 'text-green-400',
    mobileIconBg: 'bg-green-500/20 text-green-300',
  },
  {
    id: 'presupuestos',
    name: 'Presupuestos',
    description: 'Cotizaciones en PDF',
    icon: FileText,
    activeClass: 'bg-indigo-600 text-white shadow-xs',
    iconTint: 'text-indigo-400',
    mobileIconBg: 'bg-indigo-500/20 text-indigo-300',
  },
  {
    id: 'ventas',
    name: 'Vender y Caja',
    description: 'Cobrar, historial y arqueo',
    icon: ShoppingBag,
    activeClass: 'bg-emerald-600 text-white shadow-xs',
    iconTint: 'text-emerald-400',
    mobileIconBg: 'bg-emerald-500/20 text-emerald-300',
  },
];

const MONITOR_ITEM: CategoryItem = {
  id: 'monitor-bcra',
  name: 'Monitor BCRA',
  description: 'Consultar deudores',
  icon: Landmark,
  activeClass: 'bg-violet-600 text-white shadow-xs',
  iconTint: 'text-violet-400',
  mobileIconBg: 'bg-violet-500/20 text-violet-300',
};

const EXCEL_ITEM: CategoryItem = {
  id: 'config',
  name: 'Excel y Ajustes',
  description: 'Cargar o bajar listas',
  icon: Settings,
  activeClass: 'bg-slate-600 text-white shadow-xs',
  iconTint: 'text-slate-300',
  mobileIconBg: 'bg-slate-700 text-slate-200',
};

function getPendingUnitsForSale(sale: Sale): number {
  const pendingItems = (sale.items || []).filter((it) => it.branch === 'pendiente');
  if (pendingItems.length > 0) {
    return pendingItems.reduce((acc, it) => acc + Number(it.quantity || 0), 0);
  }
  return Number(sale.totalUnits || 0);
}

function getPendingMeasureSummary(sale: Sale): string {
  const explicitPending = (sale.items || []).filter((it) => it.branch === 'pendiente');
  const src = explicitPending.length > 0 ? explicitPending : sale.items || [];
  if (src.length === 0) return `${getPendingUnitsForSale(sale)} u.`;
  const first = src[0];
  const label = `${first.dimensiones || ''} ${first.marca || ''}`.trim();
  return src.length > 1 ? `${label} +${src.length - 1}` : label;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeCategory,
  onSelectCategory,
  isExpanded,
  onToggleExpanded,
  isMobileOpen,
  onCloseMobile,
  userRole = 'Operador',
  onOpenHistoryModal,
  revisionsCount = 0,
  isDarkMode = false,
  onToggleDarkMode,
  salesHistory = [],
  onOpenPendingPickups,
  onOpenSaleInVentas,
  pwaInstall,
}) => {
  const pendingPickups = useMemo(
    () => salesHistory.filter((s) => s.status === 'completada' && !s.delivered),
    [salesHistory]
  );

  const totalPendingUnits = useMemo(
    () => pendingPickups.reduce((acc, s) => acc + getPendingUnitsForSale(s), 0),
    [pendingPickups]
  );

  return (
    <>
      {/* DESKTOP SIDEBAR */}
      <aside
        className={`hidden md:flex flex-col bg-slate-900 text-slate-100 border-r border-slate-800 transition-[width] duration-200 z-30 select-none flex-shrink-0 overflow-hidden ${
          isExpanded ? 'w-[280px]' : 'w-[72px]'
        }`}
      >
        {/* Top brand + compact operator badge beside logo */}
        <div className="min-h-[68px] py-2 border-b border-slate-800 flex items-center justify-between px-3 bg-slate-950/60 shrink-0">
          {isExpanded ? (
            <div className="flex items-center justify-between w-full gap-1.5 min-w-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={() => onSelectCategory('home')}
                  className="flex items-center cursor-pointer shrink-0 focus-visible:outline-none hover:opacity-95 transition-opacity"
                  title="COTTA Neumáticos — Ir al Inicio"
                >
                  <CottaLogo size="sm" variant="light" showSubtitle={false} />
                </button>

                {/* Operador autorizado — compacto y cómodo al lado del logo */}
                <div
                  className="flex items-center gap-1.5 pl-2 border-l border-slate-700/80 min-w-0"
                  title={`${userRole} · Santa Rosa · América`}
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <div className="min-w-0 leading-tight">
                    <div className="text-[10.5px] font-semibold text-slate-200 truncate max-w-[90px]">
                      {userRole}
                    </div>
                    <div className="text-[9.5px] text-slate-400 truncate">
                      S. Rosa · Amér.
                    </div>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={onToggleExpanded}
                className="min-w-[32px] min-h-[32px] flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition-colors cursor-pointer shrink-0"
                title="Achicar menú"
                aria-label="Achicar menú lateral"
              >
                <PanelLeftClose className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onToggleExpanded}
              className="w-full min-h-[42px] flex items-center justify-center text-slate-300 hover:text-white hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
              title="Mostrar menú completo"
              aria-label="Mostrar menú completo"
            >
              <PanelLeftOpen className="w-5 h-5" />
            </button>
          )}
        </div>

        {/* Navigation links */}
        <nav className="flex-1 py-2.5 px-2.5 space-y-1 overflow-y-auto" aria-label="Menú principal">
          {MAIN_CATEGORIES.map((cat) => {
            const Icon = cat.icon;
            const isActive = activeCategory === cat.id;

            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => onSelectCategory(cat.id)}
                title={!isExpanded ? cat.name : undefined}
                aria-current={isActive ? 'page' : undefined}
                className={`w-full group flex items-center rounded-xl transition-colors cursor-pointer text-left ${
                  isExpanded ? 'px-3 py-2.5 gap-3 min-h-[46px]' : 'p-3 justify-center min-h-[46px]'
                } ${
                  isActive
                    ? cat.activeClass
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <Icon
                  className={`w-5 h-5 flex-shrink-0 ${
                    isActive ? 'text-white' : cat.iconTint
                  }`}
                />

                {isExpanded && (
                  <div className="flex-1 min-w-0">
                    <div className={`text-[13.5px] leading-tight truncate whitespace-nowrap ${isActive ? 'font-bold' : 'font-semibold'}`}>
                      {cat.name}
                    </div>
                    <div className={`text-[11px] truncate mt-0.5 ${isActive ? 'text-white/85' : 'text-slate-400'}`}>
                      {cat.description}
                    </div>
                  </div>
                )}
              </button>
            );
          })}
        </nav>

        {/* Bottom docked tools: Monitor -> Historial y Rollback -> Excel y Ajustes -> Dark mode */}
        <div className="px-2.5 pt-2 pb-2 border-t border-slate-800 space-y-1 bg-slate-900 shrink-0">
          {(() => {
            const MonitorIcon = MONITOR_ITEM.icon;
            const isMonitorActive = activeCategory === MONITOR_ITEM.id;
            return (
              <button
                type="button"
                onClick={() => onSelectCategory(MONITOR_ITEM.id)}
                title={!isExpanded ? MONITOR_ITEM.name : undefined}
                aria-current={isMonitorActive ? 'page' : undefined}
                className={`w-full group flex items-center rounded-xl transition-colors cursor-pointer text-left ${
                  isExpanded ? 'px-3 py-2 gap-3 min-h-[42px]' : 'p-2.5 justify-center min-h-[42px]'
                } ${
                  isMonitorActive
                    ? MONITOR_ITEM.activeClass
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <MonitorIcon
                  className={`w-5 h-5 flex-shrink-0 ${
                    isMonitorActive ? 'text-white' : MONITOR_ITEM.iconTint
                  }`}
                />
                {isExpanded && (
                  <div className="flex-1 min-w-0">
                    <div className={`text-[13px] leading-tight truncate whitespace-nowrap ${isMonitorActive ? 'font-bold' : 'font-semibold'}`}>
                      {MONITOR_ITEM.name}
                    </div>
                    <div className={`text-[11px] truncate ${isMonitorActive ? 'text-white/85' : 'text-slate-400'}`}>
                      {MONITOR_ITEM.description}
                    </div>
                  </div>
                )}
              </button>
            );
          })()}

          {onOpenHistoryModal && (
            <button
              type="button"
              onClick={onOpenHistoryModal}
              title={!isExpanded ? 'Historial y Rollback' : undefined}
              className={`w-full group flex items-center rounded-xl transition-colors cursor-pointer text-left text-slate-300 hover:bg-slate-800 hover:text-white relative ${
                isExpanded ? 'px-3 py-2 gap-3 min-h-[42px]' : 'p-2.5 justify-center min-h-[42px]'
              }`}
            >
              <History className="w-5 h-5 flex-shrink-0 text-sky-400" />
              {isExpanded ? (
                <>
                  <div className="flex-1 min-w-0">
                    <div className="text-[13px] font-semibold leading-tight truncate whitespace-nowrap">
                      Historial y Rollback
                    </div>
                    <div className="text-[11px] text-slate-400 truncate">
                      Copias anteriores
                    </div>
                  </div>
                  {revisionsCount > 0 && (
                    <span className="bg-slate-800 border border-slate-700 text-slate-200 text-[10px] font-mono px-1.5 py-0.5 rounded-md font-bold tabular-nums shrink-0">
                      {revisionsCount}
                    </span>
                  )}
                </>
              ) : (
                revisionsCount > 0 && (
                  <span className="absolute top-1.5 right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-sky-600 text-white text-[9px] font-mono font-bold flex items-center justify-center tabular-nums">
                    {revisionsCount}
                  </span>
                )
              )}
            </button>
          )}

          {(() => {
            const ExcelIcon = EXCEL_ITEM.icon;
            const isExcelActive = activeCategory === EXCEL_ITEM.id;
            return (
              <button
                type="button"
                onClick={() => onSelectCategory(EXCEL_ITEM.id)}
                title={!isExpanded ? EXCEL_ITEM.name : undefined}
                aria-current={isExcelActive ? 'page' : undefined}
                className={`w-full group flex items-center rounded-xl transition-colors cursor-pointer text-left ${
                  isExpanded ? 'px-3 py-2 gap-3 min-h-[42px]' : 'p-2.5 justify-center min-h-[42px]'
                } ${
                  isExcelActive
                    ? EXCEL_ITEM.activeClass
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <ExcelIcon
                  className={`w-5 h-5 flex-shrink-0 ${
                    isExcelActive ? 'text-white' : EXCEL_ITEM.iconTint
                  }`}
                />
                {isExpanded && (
                  <div className="flex-1 min-w-0">
                    <div className={`text-[13px] leading-tight truncate whitespace-nowrap ${isExcelActive ? 'font-bold' : 'font-semibold'}`}>
                      {EXCEL_ITEM.name}
                    </div>
                    <div className={`text-[11px] truncate ${isExcelActive ? 'text-white/85' : 'text-slate-400'}`}>
                      {EXCEL_ITEM.description}
                    </div>
                  </div>
                )}
              </button>
            );
          })()}

          {onToggleDarkMode && (
            <button
              type="button"
              onClick={onToggleDarkMode}
              title={!isExpanded ? (isDarkMode ? 'Modo claro' : 'Modo oscuro') : undefined}
              aria-pressed={isDarkMode}
              className={`w-full group flex items-center rounded-xl transition-colors cursor-pointer text-left text-slate-300 hover:bg-slate-800 hover:text-white ${
                isExpanded ? 'px-3 py-2 gap-3 min-h-[42px]' : 'p-2.5 justify-center min-h-[42px]'
              }`}
            >
              {isDarkMode ? (
                <Sun className="w-5 h-5 flex-shrink-0 text-amber-400" />
              ) : (
                <Moon className="w-5 h-5 flex-shrink-0 text-indigo-300" />
              )}
              {isExpanded && (
                <>
                  <div className="flex-1 min-w-0">
                    <div className="text-[13px] font-semibold leading-tight truncate whitespace-nowrap">
                      {isDarkMode ? 'Modo claro' : 'Modo oscuro'}
                    </div>
                    <div className="text-[11px] text-slate-400 truncate">
                      {isDarkMode ? 'Cambiar a fondo claro' : 'Cambiar a fondo oscuro'}
                    </div>
                  </div>
                  <span
                    aria-hidden="true"
                    className={`w-9 h-5 rounded-full p-0.5 flex items-center transition-colors shrink-0 ${
                      isDarkMode ? 'bg-amber-500 justify-end' : 'bg-slate-700 justify-start'
                    }`}
                  >
                    <span className="w-4 h-4 rounded-full bg-white shadow-xs" />
                  </span>
                </>
              )}
            </button>
          )}
        </div>

        {/* Bottom Notification Center: Recordatorio de Pendientes (replaces Operador Autorizado) */}
        <div className="p-2.5 border-t border-slate-800 bg-slate-950/60 shrink-0">
          {isExpanded ? (
            <div className="space-y-1.5">
              <button
                type="button"
                onClick={onOpenPendingPickups}
                className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl border text-left transition-colors cursor-pointer ${
                  pendingPickups.length > 0
                    ? 'bg-amber-500/15 hover:bg-amber-500/25 border-amber-500/35 text-amber-100'
                    : 'bg-slate-900/90 hover:bg-slate-800 border-slate-800 text-slate-300'
                }`}
                title="Ir a ver todas las ventas pendientes de retiro"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <div
                    className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                      pendingPickups.length > 0
                        ? 'bg-amber-500/25 text-amber-300'
                        : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    <Bell className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold leading-tight truncate">
                      Pendientes de retiro
                    </div>
                    <div className="text-[11px] text-slate-300 tabular-nums truncate">
                      {pendingPickups.length > 0
                        ? `${pendingPickups.length} ${pendingPickups.length === 1 ? 'venta' : 'ventas'} · ${totalPendingUnits} u.`
                        : 'Sin retiros pendientes'}
                    </div>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 shrink-0 text-slate-400" />
              </button>

              {pendingPickups.length > 0 && (
                <div className="max-h-[120px] overflow-y-auto space-y-1 pr-0.5">
                  {pendingPickups.map((sale) => {
                    const units = getPendingUnitsForSale(sale);
                    return (
                      <button
                        key={sale.id}
                        type="button"
                        onClick={() =>
                          onOpenSaleInVentas
                            ? onOpenSaleInVentas(sale)
                            : onOpenPendingPickups?.()
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900/80 hover:bg-slate-800 border border-slate-800/90 text-left transition-colors cursor-pointer block"
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="font-semibold text-slate-100 truncate">
                            {sale.clientName}
                          </span>
                          <span className="font-mono font-bold text-amber-300 tabular-nums shrink-0">
                            {units} u.
                          </span>
                        </div>
                        <div className="text-[10px] text-slate-400 truncate">
                          {sale.receiptNumber} · {getPendingMeasureSummary(sale)}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            <div className="flex justify-center">
              <button
                type="button"
                onClick={onOpenPendingPickups}
                className={`relative w-10 h-10 rounded-xl border flex items-center justify-center transition-colors cursor-pointer ${
                  pendingPickups.length > 0
                    ? 'bg-amber-500/20 hover:bg-amber-500/30 border-amber-400/40 text-amber-300'
                    : 'bg-slate-900 hover:bg-slate-800 border-slate-800 text-slate-400'
                }`}
                title={
                  pendingPickups.length > 0
                    ? `Pendientes de retiro: ${totalPendingUnits} u. (${pendingPickups.length} ventas)`
                    : 'Sin retiros pendientes'
                }
                aria-label="Notificaciones de pendientes de retiro"
              >
                <Bell className="w-4 h-4" />
                {totalPendingUnits > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-amber-500 text-slate-950 text-[10px] font-mono font-black flex items-center justify-center tabular-nums shadow-xs">
                    {totalPendingUnits}
                  </span>
                )}
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* MOBILE DRAWER */}
      {isMobileOpen && (
        <div className="md:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-slate-950/65 backdrop-blur-[2px] transition-opacity"
            onClick={onCloseMobile}
          />

          <div className="relative flex-1 flex flex-col max-w-[85vw] sm:max-w-xs w-full bg-slate-900 text-slate-100 border-r border-slate-800 shadow-2xl animate-slideRight">
            <div className="h-16 border-b border-slate-800 flex items-center justify-between px-3.5 bg-slate-950/60 shrink-0 gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={() => {
                    onSelectCategory('home');
                    onCloseMobile();
                  }}
                  className="cursor-pointer shrink-0"
                >
                  <CottaLogo size="sm" variant="light" showSubtitle={false} />
                </button>
                <div className="flex items-center gap-1 pl-2 border-l border-slate-700/80 min-w-0">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span className="text-[11px] font-semibold text-slate-200 truncate">
                    {userRole}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={onCloseMobile}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-300 hover:text-white hover:bg-slate-800 rounded-xl cursor-pointer shrink-0"
                aria-label="Cerrar menú"
              >
                <X className="w-6 h-6" />
              </button>
            </div>

            <nav className="flex-1 py-3 px-3 space-y-1.5 overflow-y-auto" aria-label="Secciones">
              <div className="text-xs font-semibold text-slate-400 px-2 pb-1">
                Elegí adónde querés ir
              </div>

              {MAIN_CATEGORIES.map((cat) => {
                const Icon = cat.icon;
                const isActive = activeCategory === cat.id;

                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      onSelectCategory(cat.id);
                      onCloseMobile();
                    }}
                    aria-current={isActive ? 'page' : undefined}
                    className={`w-full min-h-[56px] flex items-center justify-between px-3 py-2.5 rounded-xl text-left transition-colors cursor-pointer ${
                      isActive
                        ? cat.activeClass
                        : 'bg-slate-800/70 text-white hover:bg-slate-800'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${
                          isActive ? 'bg-white/20 text-white' : cat.mobileIconBg
                        }`}
                      >
                        <Icon className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-bold leading-tight truncate">
                          {cat.name}
                        </div>
                        <div className={`text-xs truncate mt-0.5 ${isActive ? 'text-white/85' : 'text-slate-400'}`}>
                          {cat.description}
                        </div>
                      </div>
                    </div>

                    <ChevronRight className={`w-5 h-5 flex-shrink-0 ${isActive ? 'text-white' : 'text-slate-500'}`} />
                  </button>
                );
              })}
            </nav>

            {/* Mobile docked tools: Monitor -> Historial y Rollback -> Excel y Ajustes */}
            <div className="px-3 pt-2 pb-2 border-t border-slate-800 space-y-1.5 bg-slate-900 shrink-0">
              {(() => {
                const MonitorIcon = MONITOR_ITEM.icon;
                const isMonitorActive = activeCategory === MONITOR_ITEM.id;
                return (
                  <button
                    type="button"
                    onClick={() => {
                      onSelectCategory(MONITOR_ITEM.id);
                      onCloseMobile();
                    }}
                    aria-current={isMonitorActive ? 'page' : undefined}
                    className={`w-full min-h-[50px] flex items-center justify-between px-3 py-2 rounded-xl text-left transition-colors cursor-pointer ${
                      isMonitorActive
                        ? MONITOR_ITEM.activeClass
                        : 'bg-slate-800/70 text-white hover:bg-slate-800'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                          isMonitorActive ? 'bg-white/20 text-white' : MONITOR_ITEM.mobileIconBg
                        }`}
                      >
                        <MonitorIcon className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-bold leading-tight truncate">{MONITOR_ITEM.name}</div>
                        <div className={`text-xs truncate ${isMonitorActive ? 'text-white/85' : 'text-slate-400'}`}>
                          {MONITOR_ITEM.description}
                        </div>
                      </div>
                    </div>
                    <ChevronRight className={`w-4 h-4 flex-shrink-0 ${isMonitorActive ? 'text-white' : 'text-slate-500'}`} />
                  </button>
                );
              })()}

              {onOpenHistoryModal && (
                <button
                  type="button"
                  onClick={() => {
                    onCloseMobile();
                    onOpenHistoryModal();
                  }}
                  className="w-full min-h-[50px] flex items-center justify-between px-3 py-2 rounded-xl text-left transition-colors cursor-pointer bg-slate-800/70 text-white hover:bg-slate-800"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-lg bg-sky-500/20 text-sky-300 flex items-center justify-center shrink-0">
                      <History className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-bold leading-tight truncate">Historial y Rollback</div>
                      <div className="text-xs text-slate-400 truncate">Copias anteriores</div>
                    </div>
                  </div>
                  {revisionsCount > 0 ? (
                    <span className="bg-slate-700 text-slate-100 text-xs font-mono px-2 py-0.5 rounded-md font-bold tabular-nums shrink-0">
                      {revisionsCount}
                    </span>
                  ) : (
                    <ChevronRight className="w-4 h-4 flex-shrink-0 text-slate-500" />
                  )}
                </button>
              )}

              {(() => {
                const ExcelIcon = EXCEL_ITEM.icon;
                const isExcelActive = activeCategory === EXCEL_ITEM.id;
                return (
                  <button
                    type="button"
                    onClick={() => {
                      onSelectCategory(EXCEL_ITEM.id);
                      onCloseMobile();
                    }}
                    aria-current={isExcelActive ? 'page' : undefined}
                    className={`w-full min-h-[50px] flex items-center justify-between px-3 py-2 rounded-xl text-left transition-colors cursor-pointer ${
                      isExcelActive
                        ? EXCEL_ITEM.activeClass
                        : 'bg-slate-800/70 text-white hover:bg-slate-800'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                          isExcelActive ? 'bg-white/20 text-white' : EXCEL_ITEM.mobileIconBg
                        }`}
                      >
                        <ExcelIcon className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-bold leading-tight truncate">{EXCEL_ITEM.name}</div>
                        <div className={`text-xs truncate ${isExcelActive ? 'text-white/85' : 'text-slate-400'}`}>
                          {EXCEL_ITEM.description}
                        </div>
                      </div>
                    </div>
                    <ChevronRight className={`w-4 h-4 flex-shrink-0 ${isExcelActive ? 'text-white' : 'text-slate-500'}`} />
                  </button>
                );
              })()}

              {onToggleDarkMode && (
                <button
                  type="button"
                  onClick={onToggleDarkMode}
                  aria-pressed={isDarkMode}
                  className="w-full min-h-[50px] flex items-center justify-between px-3 py-2 rounded-xl text-left transition-colors cursor-pointer bg-slate-800/70 text-white hover:bg-slate-800"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                        isDarkMode ? 'bg-amber-500/20 text-amber-300' : 'bg-indigo-500/20 text-indigo-300'
                      }`}
                    >
                      {isDarkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-bold leading-tight truncate">
                        {isDarkMode ? 'Modo claro' : 'Modo oscuro'}
                      </div>
                      <div className="text-xs text-slate-400 truncate">
                        {isDarkMode ? 'Cambiar a fondo claro' : 'Cambiar a fondo oscuro'}
                      </div>
                    </div>
                  </div>
                  <span
                    aria-hidden="true"
                    className={`w-10 h-6 rounded-full p-0.5 flex items-center transition-colors shrink-0 ${
                      isDarkMode ? 'bg-amber-500 justify-end' : 'bg-slate-600 justify-start'
                    }`}
                  >
                    <span className="w-5 h-5 rounded-full bg-white shadow-xs" />
                  </span>
                </button>
              )}
            </div>

            {/* Mobile Pending Pickups Notification Footer */}
            <div className="p-3 pb-safe border-t border-slate-800 bg-slate-950/60 shrink-0">
              <button
                type="button"
                onClick={() => {
                  onCloseMobile();
                  onOpenPendingPickups?.();
                }}
                className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl border text-left cursor-pointer transition-colors ${
                  pendingPickups.length > 0
                    ? 'bg-amber-500/15 border-amber-500/35 text-amber-100'
                    : 'bg-slate-900 border-slate-800 text-slate-300'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Clock className={`w-4 h-4 shrink-0 ${pendingPickups.length > 0 ? 'text-amber-300' : 'text-slate-400'}`} />
                  <div className="min-w-0">
                    <div className="text-xs font-bold truncate">Pendientes de retiro</div>
                    <div className="text-[11px] text-slate-300 tabular-nums truncate">
                      {pendingPickups.length > 0
                        ? `${pendingPickups.length} ventas · ${totalPendingUnits} cubiertas`
                        : 'Sin retiros pendientes'}
                    </div>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 shrink-0 text-slate-400" />
              </button>
            </div>
          </div>

          {pwaInstall && (
            <MobileAppInstallBanner
              isVisible={isMobileOpen}
              isInstalled={pwaInstall.isInstalled}
              isInstallable={pwaInstall.isInstallable}
              isIOS={pwaInstall.isIOS}
              isInIframe={pwaInstall.isInIframe}
              onInstall={pwaInstall.install}
            />
          )}
        </div>
      )}
    </>
  );
};
