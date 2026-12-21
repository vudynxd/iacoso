import React, { useMemo, useState } from 'react';
import {
  FileSpreadsheet,
  Upload,
  Download,
  Trash2,
  RotateCcw,
  Store,
  Building2,
  MapPin,
  Boxes,
  Layers,
  AlertOctagon,
  DollarSign,
  Database,
  CheckCircle2,
  ShieldAlert,
  FileDown,
  CloudUpload,
  Cloud,
  Loader2,
  History,
  SlidersHorizontal,
} from 'lucide-react';
import { AuthUser, Tire } from '../types';
import {
  exportCatalogToXlsx,
  exportStockToXlsx,
  exportZeroStockToXlsx,
  exportValuationReportToXlsx,
  downloadSampleExcelTemplate,
  downloadStockInventoryTemplate,
} from '../utils/excelParser';
import { formatCurrency, formatNumber } from '../utils/formatters';
import { CommercialConfigTab } from './CommercialConfigTab';

interface ExcelManagerModuleProps {
  tires: Tire[];
  onBackToProducts: () => void;
  onOpenImportModal: () => void;
  onOpenStockImportModal: (defaultBranch?: 'all' | 'local' | 'santaRosa' | 'america') => void;
  onOpenDeleteStockModal: (defaultScope?: 'all' | 'stockLocal' | 'stockSantaRosa' | 'stockAmerica') => void;
  onOpenDeleteExcelModal: (defaultScope?: 'all' | 'stockLocal' | 'stockSantaRosa' | 'stockAmerica') => void;
  onSaveToCloud?: () => Promise<void>;
  isSavingCloud?: boolean;
  lastSavedCloudTime?: string | null;
  onOpenHistoryModal?: () => void;
  revisionsCount?: number;
  currentUser?: AuthUser | null;
}

export const ExcelManagerModule: React.FC<ExcelManagerModuleProps> = ({
  tires,
  onBackToProducts: _onBackToProducts,
  onOpenImportModal,
  onOpenStockImportModal,
  onOpenDeleteStockModal,
  onOpenDeleteExcelModal,
  onSaveToCloud,
  isSavingCloud = false,
  lastSavedCloudTime = null,
  onOpenHistoryModal,
  revisionsCount = 0,
  currentUser: _currentUser,
}) => {
  const [activeTab, setActiveTab] = useState<'all' | 'config' | 'cloud' | 'import' | 'export' | 'danger'>('all');
  const [exportingAction, setExportingAction] = useState<string | null>(null);

  const handleSaveToCloud = async () => {
    if (onSaveToCloud) {
      await onSaveToCloud();
    } else {
      window.dispatchEvent(new CustomEvent('manual-cloud-save'));
    }
  };

  // Estadísticas rápidas del inventario
  const {
    totalUnits,
    unitsLocal,
    unitsSantaRosa,
    unitsAmerica,
    inStockCount,
    outOfStockCount,
    totalValuation,
    distinctBrands,
  } = useMemo(() => {
    let loc = 0;
    let sr = 0;
    let am = 0;
    let inStock = 0;
    let outOfStock = 0;
    let val = 0;
    const brands = new Set<string>();

    for (const t of tires) {
      const l = t.stockLocal ?? 0;
      const s = t.stockSantaRosa ?? 0;
      const a = t.stockAmerica ?? 0;
      const tot = t.stock ?? l + s + a;

      loc += l;
      sr += s;
      am += a;

      if (tot > 0) {
        inStock++;
        val += tot * (t.precioContado || 0);
      } else {
        outOfStock++;
      }

      if (t.marca) brands.add(t.marca.trim().toUpperCase());
    }

    return {
      totalUnits: loc + sr + am,
      unitsLocal: loc,
      unitsSantaRosa: sr,
      unitsAmerica: am,
      inStockCount: inStock,
      outOfStockCount: outOfStock,
      totalValuation: val,
      distinctBrands: brands.size,
    };
  }, [tires]);

  const runExport = async (actionKey: string, fn: () => void, successMsg: string) => {
    try {
      setExportingAction(actionKey);
      await new Promise((r) => setTimeout(r, 80));
      fn();
      window.dispatchEvent(
        new CustomEvent('notify-toast', {
          detail: {
            type: 'success',
            message: successMsg,
          },
        })
      );
    } catch (e: any) {
      window.dispatchEvent(
        new CustomEvent('notify-toast', {
          detail: {
            type: 'error',
            message: `Error al exportar: ${e.message || e}`,
          },
        })
      );
    } finally {
      setTimeout(() => setExportingAction(null), 600);
    }
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col space-y-3 overflow-y-auto pr-0 sm:pr-1 pb-24 md:pb-4 select-none animate-fadeIn">
      {/* Slim Contextual Action Bar (no duplicate dark module header) */}
      <div className="bg-white border border-slate-200 rounded-2xl p-3 sm:p-4 shadow-2xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 flex-shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
            <FileSpreadsheet className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-bold text-slate-900 leading-tight">
              Planillas Excel, tasas y respaldo en la nube
            </p>
            <p className="text-xs text-slate-500 mt-0.5">
              {formatNumber(tires.length)} modelos · {formatNumber(totalUnits)} unidades · {distinctBrands} marcas
              {lastSavedCloudTime ? ` · Guardado hoy ${lastSavedCloudTime}` : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          {onOpenHistoryModal && (
            <button
              type="button"
              onClick={onOpenHistoryModal}
              className="min-h-[44px] px-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
              title="Ver historial de cambios y restaurar una versión anterior"
            >
              <History className="w-4 h-4 shrink-0" />
              <span>Historial</span>
              {typeof revisionsCount === 'number' && revisionsCount > 0 && (
                <span className="bg-white text-slate-700 border border-slate-200 font-mono text-[11px] px-1.5 py-0.5 rounded-md">
                  {revisionsCount}
                </span>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={handleSaveToCloud}
            disabled={isSavingCloud}
            className="flex-1 sm:flex-none min-h-[44px] px-4 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold text-xs flex items-center justify-center gap-2 cursor-pointer shadow-xs transition-colors disabled:opacity-50 whitespace-nowrap"
            title="Guardar catálogo y stock en la nube"
          >
            {isSavingCloud ? (
              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
            ) : (
              <CloudUpload className="w-4 h-4 shrink-0" />
            )}
            <span>{isSavingCloud ? 'Guardando...' : 'Guardar en la nube'}</span>
          </button>
        </div>
      </div>

      {/* Quick Metrics Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 flex-shrink-0">
        <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-2xs">
          <span className="text-xs font-medium text-slate-500 block">Total modelos</span>
          <span className="text-lg font-black font-mono text-slate-900 tabular-nums">{formatNumber(tires.length)}</span>
        </div>

        <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-3 shadow-2xs">
          <span className="text-xs font-medium text-emerald-700 block">Unidades totales</span>
          <span className="text-lg font-black font-mono text-emerald-800 tabular-nums">{formatNumber(totalUnits)}</span>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-2xs">
          <span className="text-xs font-medium text-slate-500 flex items-center gap-1">
            <Store className="w-3.5 h-3.5 text-emerald-600" />
            <span>Local</span>
          </span>
          <span className="text-lg font-black font-mono text-slate-900 tabular-nums">{formatNumber(unitsLocal)}</span>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-2xs">
          <span className="text-xs font-medium text-slate-500 flex items-center gap-1">
            <Building2 className="w-3.5 h-3.5 text-sky-600" />
            <span>Santa Rosa</span>
          </span>
          <span className="text-lg font-black font-mono text-sky-700 tabular-nums">{formatNumber(unitsSantaRosa)}</span>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-2xs">
          <span className="text-xs font-medium text-slate-500 flex items-center gap-1">
            <MapPin className="w-3.5 h-3.5 text-amber-600" />
            <span>América</span>
          </span>
          <span className="text-lg font-black font-mono text-amber-700 tabular-nums">{formatNumber(unitsAmerica)}</span>
        </div>

        <div className={`rounded-xl p-3 shadow-2xs border ${outOfStockCount > 0 ? 'bg-amber-50 border-amber-200' : 'bg-white border-slate-200'}`}>
          <span className="text-xs font-medium text-slate-500 flex items-center gap-1">
            <AlertOctagon className="w-3.5 h-3.5 text-amber-600" />
            <span>Sin stock (0)</span>
          </span>
          <span className="text-lg font-black font-mono text-amber-800 tabular-nums">{formatNumber(outOfStockCount)}</span>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="grid grid-cols-3 sm:flex sm:flex-wrap sm:items-center gap-1 p-1 bg-white border border-slate-200 rounded-xl w-full sm:w-fit flex-shrink-0 shadow-2xs">
        <button
          type="button"
          onClick={() => setActiveTab('all')}
          className={`min-h-[42px] px-3 py-1.5 text-xs font-bold rounded-lg transition-colors cursor-pointer flex items-center justify-center whitespace-nowrap ${
            activeTab === 'all'
              ? 'bg-slate-900 text-white shadow-2xs'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          Todo
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('config')}
          className={`min-h-[42px] px-3 py-1.5 text-xs font-bold rounded-lg transition-colors cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap ${
            activeTab === 'config'
              ? 'bg-emerald-600 text-white shadow-2xs'
              : 'text-emerald-700 hover:bg-emerald-50'
          }`}
        >
          <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
          <span>Tasas</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('cloud')}
          className={`min-h-[42px] px-3 py-1.5 text-xs font-bold rounded-lg transition-colors cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap ${
            activeTab === 'cloud'
              ? 'bg-sky-600 text-white shadow-2xs'
              : 'text-sky-700 hover:bg-sky-50'
          }`}
        >
          <Cloud className="w-3.5 h-3.5 shrink-0" />
          <span>Nube</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('import')}
          className={`min-h-[42px] px-3 py-1.5 text-xs font-bold rounded-lg transition-colors cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap ${
            activeTab === 'import'
              ? 'bg-slate-900 text-white shadow-2xs'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Upload className="w-3.5 h-3.5 shrink-0" />
          <span>Importar</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('export')}
          className={`min-h-[42px] px-3 py-1.5 text-xs font-bold rounded-lg transition-colors cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap ${
            activeTab === 'export'
              ? 'bg-slate-900 text-white shadow-2xs'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span>Exportar</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('danger')}
          className={`min-h-[42px] px-3 py-1.5 text-xs font-bold rounded-lg transition-colors cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap ${
            activeTab === 'danger'
              ? 'bg-rose-600 text-white shadow-2xs'
              : 'text-rose-700 hover:bg-rose-50'
          }`}
        >
          <Trash2 className="w-3.5 h-3.5 shrink-0" />
          <span>Limpiar</span>
        </button>
      </div>

      {/* Configuración Comercial */}
      {activeTab === 'config' && (
        <div className="animate-fadeIn">
          <CommercialConfigTab />
        </div>
      )}

      {/* Nube y Respaldo */}
      {(activeTab === 'all' || activeTab === 'cloud') && (
        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-2xs space-y-4 animate-fadeIn">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-sky-100 text-sky-700 flex items-center justify-center shrink-0">
                <CloudUpload className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Respaldo en la nube
                </h2>
                <p className="text-xs text-slate-500">
                  Sincronizá precios y stock entre sucursales y dispositivos.
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto">
              {onOpenHistoryModal && (
                <button
                  type="button"
                  onClick={onOpenHistoryModal}
                  className="min-h-[44px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs flex items-center justify-center gap-2 cursor-pointer transition-colors"
                  title="Ver historial de cambios y revertir a cualquier versión anterior"
                >
                  <History className="w-4 h-4" />
                  <span>Historial y restaurar</span>
                  {typeof revisionsCount === 'number' && revisionsCount > 0 && (
                    <span className="bg-white border border-slate-200 text-slate-700 font-mono text-xs px-1.5 py-0.5 rounded-md">
                      {revisionsCount}
                    </span>
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={handleSaveToCloud}
                disabled={isSavingCloud}
                className="min-h-[44px] px-5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-xs cursor-pointer transition-colors disabled:opacity-50"
              >
                {isSavingCloud ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Guardando...</span>
                  </>
                ) : (
                  <>
                    <CloudUpload className="w-4 h-4" />
                    <span>Guardar en la nube ahora</span>
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-slate-100">
            <div className="bg-sky-50/70 border border-sky-200 rounded-xl p-3">
              <span className="text-xs font-medium text-sky-800 block">Productos a respaldar</span>
              <span className="text-sm font-bold font-mono text-sky-900">{tires.length} modelos · {totalUnits} un.</span>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
              <span className="text-xs font-medium text-slate-500 block">Almacenamiento</span>
              <span className="text-sm font-bold text-emerald-700 block">Conectado y activo</span>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
              <span className="text-xs font-medium text-slate-500 block">Último guardado manual</span>
              <span className="text-sm font-bold text-slate-800">
                {lastSavedCloudTime ? `Hoy a las ${lastSavedCloudTime}` : 'Listo para guardar'}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* MAIN SECTIONS GRID */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* IMPORTAR */}
        {(activeTab === 'all' || activeTab === 'import') && (
          <div className="space-y-4">
            {/* Carga de stock físico */}
            <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-2xs space-y-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                  <Boxes className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Cargar stock físico por sucursal
                  </h2>
                  <p className="text-xs text-slate-500">
                    Importá cantidades desde Excel sin tocar precios ni catálogo.
                  </p>
                </div>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs space-y-2">
                <div className="font-bold text-slate-700 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <span>Podés elegir cómo aplicar los números:</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-slate-600">
                  <div className="bg-white p-2.5 rounded-lg border border-slate-200">
                    <strong className="text-slate-900 block">Sumar unidades</strong>
                    Ideal cuando entra mercadería nueva o un camión.
                  </div>
                  <div className="bg-white p-2.5 rounded-lg border border-slate-200">
                    <strong className="text-slate-900 block">Reemplazar stock</strong>
                    Ideal luego de un recuento físico de depósito.
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => onOpenStockImportModal('all')}
                  className="w-full min-h-[46px] px-4 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl flex items-center justify-between shadow-xs cursor-pointer transition-colors"
                >
                  <div className="flex items-center gap-2">
                    <Upload className="w-4 h-4" />
                    <span>Cargar stock general (3 sucursales)</span>
                  </div>
                  <span className="text-[11px] bg-white/20 px-2 py-0.5 rounded-md">Consolidado</span>
                </button>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenStockImportModal('local')}
                    className="min-h-[42px] px-3 bg-white hover:bg-emerald-50 text-slate-800 border border-slate-200 hover:border-emerald-300 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Store className="w-4 h-4 text-emerald-600" />
                    <span>Solo Local</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onOpenStockImportModal('santaRosa')}
                    className="min-h-[42px] px-3 bg-white hover:bg-sky-50 text-slate-800 border border-slate-200 hover:border-sky-300 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Building2 className="w-4 h-4 text-sky-600" />
                    <span>Santa Rosa</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onOpenStockImportModal('america')}
                    className="min-h-[42px] px-3 bg-white hover:bg-amber-50 text-slate-800 border border-slate-200 hover:border-amber-300 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <MapPin className="w-4 h-4 text-amber-600" />
                    <span>América</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Importador maestro */}
            <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-2xs space-y-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-sky-100 text-sky-700 flex items-center justify-center shrink-0">
                  <Layers className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Importador de catálogo y precios
                  </h2>
                  <p className="text-xs text-slate-500">
                    Actualizá modelos, marcas, precios y cuotas bancarias (.xlsx, .xls o .csv).
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onOpenImportModal}
                className="w-full min-h-[46px] px-4 bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs rounded-xl flex items-center justify-center gap-2 shadow-xs cursor-pointer transition-colors"
              >
                <Upload className="w-4 h-4" />
                <span>Abrir importador de catálogo y precios</span>
              </button>
            </div>

            {/* Plantillas */}
            <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-2xs space-y-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                  <FileDown className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Plantillas Excel listas para llenar
                  </h2>
                  <p className="text-xs text-slate-500">
                    Descargá el formato correcto para cargar sin errores.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    downloadStockInventoryTemplate();
                    window.dispatchEvent(
                      new CustomEvent('notify-toast', {
                        detail: {
                          type: 'success',
                          message: 'Plantilla de toma de stock descargada.',
                        },
                      })
                    );
                  }}
                  className="p-3 bg-slate-50 hover:bg-white border border-slate-200 hover:border-emerald-300 rounded-xl text-left cursor-pointer transition-colors group"
                >
                  <div className="font-bold text-xs text-slate-900 group-hover:text-emerald-700 flex items-center justify-between">
                    <span>Plantilla de stock</span>
                    <Download className="w-4 h-4 text-slate-400 group-hover:text-emerald-600" />
                  </div>
                  <span className="text-xs text-slate-500 block mt-0.5">Marca, Medida, Local, S. Rosa, América</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    downloadSampleExcelTemplate();
                    window.dispatchEvent(
                      new CustomEvent('notify-toast', {
                        detail: {
                          type: 'success',
                          message: 'Plantilla de catálogo maestro descargada.',
                        },
                      })
                    );
                  }}
                  className="p-3 bg-slate-50 hover:bg-white border border-slate-200 hover:border-sky-300 rounded-xl text-left cursor-pointer transition-colors group"
                >
                  <div className="font-bold text-xs text-slate-900 group-hover:text-sky-700 flex items-center justify-between">
                    <span>Plantilla de catálogo</span>
                    <Download className="w-4 h-4 text-slate-400 group-hover:text-sky-600" />
                  </div>
                  <span className="text-xs text-slate-500 block mt-0.5">Precios, cuotas, categoría y medidas</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* EXPORTAR */}
        {(activeTab === 'all' || activeTab === 'export') && (
          <div className="space-y-4">
            <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-2xs space-y-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-sky-100 text-sky-700 flex items-center justify-center shrink-0">
                  <Download className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Exportar stock disponible
                  </h2>
                  <p className="text-xs text-slate-500">
                    Solo productos con stock mayor a cero, agrupados por marca.
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <button
                  type="button"
                  disabled={exportingAction !== null}
                  onClick={() =>
                    runExport(
                      'stock-all',
                      () => exportStockToXlsx(tires, undefined, 'all'),
                      'Stock general descargado con todas las sucursales.'
                    )
                  }
                  className="w-full min-h-[46px] px-4 bg-sky-600 hover:bg-sky-700 text-white font-bold text-xs rounded-xl flex items-center justify-between shadow-xs cursor-pointer transition-colors disabled:opacity-50"
                >
                  <div className="flex items-center gap-2">
                    <FileSpreadsheet className="w-4 h-4" />
                    <span>
                      {exportingAction === 'stock-all'
                        ? 'Generando Excel...'
                        : 'Exportar stock general (3 sucursales)'}
                    </span>
                  </div>
                  <span className="text-[11px] bg-white/20 px-2 py-0.5 rounded-md">
                    {inStockCount} modelos
                  </span>
                </button>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <button
                    type="button"
                    disabled={exportingAction !== null}
                    onClick={() =>
                      runExport(
                        'stock-local',
                        () => exportStockToXlsx(tires, undefined, 'local'),
                        'Stock de Local exportado correctamente.'
                      )
                    }
                    className="min-h-[42px] px-3 bg-white hover:bg-emerald-50 text-slate-800 border border-slate-200 hover:border-emerald-300 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50"
                  >
                    <Store className="w-4 h-4 text-emerald-600" />
                    <span>Local ({unitsLocal})</span>
                  </button>

                  <button
                    type="button"
                    disabled={exportingAction !== null}
                    onClick={() =>
                      runExport(
                        'stock-santaRosa',
                        () => exportStockToXlsx(tires, undefined, 'santaRosa'),
                        'Stock de Santa Rosa exportado correctamente.'
                      )
                    }
                    className="min-h-[42px] px-3 bg-white hover:bg-sky-50 text-slate-800 border border-slate-200 hover:border-sky-300 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50"
                  >
                    <Building2 className="w-4 h-4 text-sky-600" />
                    <span>S. Rosa ({unitsSantaRosa})</span>
                  </button>

                  <button
                    type="button"
                    disabled={exportingAction !== null}
                    onClick={() =>
                      runExport(
                        'stock-america',
                        () => exportStockToXlsx(tires, undefined, 'america'),
                        'Stock de América exportado correctamente.'
                      )
                    }
                    className="min-h-[42px] px-3 bg-white hover:bg-amber-50 text-slate-800 border border-slate-200 hover:border-amber-300 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50"
                  >
                    <MapPin className="w-4 h-4 text-amber-600" />
                    <span>América ({unitsAmerica})</span>
                  </button>
                </div>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-2xs space-y-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                  <DollarSign className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Reportes y balances
                  </h2>
                  <p className="text-xs text-slate-500">
                    Listados para compras, reposición y valorización total.
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <button
                  type="button"
                  disabled={exportingAction !== null}
                  onClick={() =>
                    runExport(
                      'zero-stock',
                      () => exportZeroStockToXlsx(tires),
                      `Reporte de reposición generado (${outOfStockCount} modelos sin stock).`
                    )
                  }
                  className="w-full min-h-[46px] px-4 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 rounded-xl font-bold text-xs flex items-center justify-between cursor-pointer transition-colors disabled:opacity-50"
                >
                  <div className="flex items-center gap-2">
                    <AlertOctagon className="w-4 h-4 text-amber-600" />
                    <span>Sin stock / Reposición ({outOfStockCount})</span>
                  </div>
                  <Download className="w-4 h-4 text-amber-600" />
                </button>

                <button
                  type="button"
                  disabled={exportingAction !== null}
                  onClick={() =>
                    runExport(
                      'valuation',
                      () => exportValuationReportToXlsx(tires),
                      'Balance e inventario valuado descargado.'
                    )
                  }
                  className="w-full min-h-[46px] px-4 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-200 rounded-xl font-bold text-xs flex items-center justify-between cursor-pointer transition-colors disabled:opacity-50"
                >
                  <div className="flex items-center gap-2">
                    <DollarSign className="w-4 h-4 text-emerald-600" />
                    <span>Inventario valuado ({formatCurrency(totalValuation)})</span>
                  </div>
                  <Download className="w-4 h-4 text-emerald-600" />
                </button>

                <button
                  type="button"
                  disabled={exportingAction !== null}
                  onClick={() =>
                    runExport(
                      'catalog-full',
                      () => exportCatalogToXlsx(tires),
                      `Catálogo completo exportado (${tires.length} filas).`
                    )
                  }
                  className="w-full min-h-[46px] px-4 bg-slate-50 hover:bg-slate-100 text-slate-800 border border-slate-200 rounded-xl font-bold text-xs flex items-center justify-between cursor-pointer transition-colors disabled:opacity-50"
                >
                  <div className="flex items-center gap-2">
                    <FileSpreadsheet className="w-4 h-4 text-slate-500" />
                    <span>Catálogo maestro completo ({tires.length} filas)</span>
                  </div>
                  <Download className="w-4 h-4 text-slate-500" />
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* LIMPIAR / MANTENIMIENTO */}
      {(activeTab === 'all' || activeTab === 'danger') && (
        <div className="bg-white border border-rose-200 rounded-2xl p-4 sm:p-5 shadow-2xs space-y-4">
          <div className="flex items-center gap-3 border-b border-rose-100 pb-3">
            <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-rose-950">
                Mantenimiento y borrado
              </h2>
              <p className="text-xs text-slate-500">
                Cada acción pide confirmación antes de aplicarse.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Poner stock en 0 */}
            <div className="bg-amber-50/50 border border-amber-200 rounded-2xl p-4 flex flex-col justify-between space-y-3">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2">
                  <RotateCcw className="w-4 h-4 text-amber-700" />
                  <h3 className="font-bold text-sm text-amber-950">
                    Poner stock en cero (0)
                  </h3>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Reinicia las cantidades físicas pero <strong>mantiene</strong> todos los modelos, marcas y precios.
                </p>
              </div>

              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => onOpenDeleteStockModal('all')}
                  className="w-full min-h-[44px] px-4 bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs rounded-xl flex items-center justify-center gap-2 shadow-xs cursor-pointer transition-colors"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Elegir qué stock poner en 0</span>
                </button>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  <button
                    type="button"
                    onClick={() => onOpenDeleteStockModal('all')}
                    className="min-h-[38px] px-2 bg-white hover:bg-amber-100 text-amber-900 border border-amber-200 rounded-lg font-bold text-xs cursor-pointer transition-colors"
                  >
                    Todos
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenDeleteStockModal('stockLocal')}
                    className="min-h-[38px] px-2 bg-white hover:bg-amber-100 text-amber-900 border border-amber-200 rounded-lg font-bold text-xs cursor-pointer transition-colors"
                  >
                    Local ({unitsLocal})
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenDeleteStockModal('stockSantaRosa')}
                    className="min-h-[38px] px-2 bg-white hover:bg-amber-100 text-amber-900 border border-amber-200 rounded-lg font-bold text-xs cursor-pointer transition-colors"
                  >
                    S. Rosa ({unitsSantaRosa})
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenDeleteStockModal('stockAmerica')}
                    className="min-h-[38px] px-2 bg-white hover:bg-amber-100 text-amber-900 border border-amber-200 rounded-lg font-bold text-xs cursor-pointer transition-colors"
                  >
                    América ({unitsAmerica})
                  </button>
                </div>
              </div>
            </div>

            {/* Borrar catálogo */}
            <div className="bg-rose-50/50 border border-rose-200 rounded-2xl p-4 flex flex-col justify-between space-y-3">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2">
                  <Trash2 className="w-4 h-4 text-rose-700" />
                  <h3 className="font-bold text-sm text-rose-950">
                    Vaciar catálogo de neumáticos
                  </h3>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Elimina <strong>permanentemente</strong> los productos elegidos de la base de datos.
                </p>
              </div>

              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => onOpenDeleteExcelModal('all')}
                  className="w-full min-h-[44px] px-4 bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs rounded-xl flex items-center justify-center gap-2 shadow-xs cursor-pointer transition-colors"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>Borrar catálogo o sucursal</span>
                </button>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  <button
                    type="button"
                    onClick={() => onOpenDeleteExcelModal('all')}
                    className="min-h-[38px] px-2 bg-white hover:bg-rose-100 text-rose-900 border border-rose-200 rounded-lg font-bold text-xs cursor-pointer transition-colors"
                  >
                    Todo ({tires.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenDeleteExcelModal('stockLocal')}
                    className="min-h-[38px] px-2 bg-white hover:bg-rose-100 text-rose-900 border border-rose-200 rounded-lg font-bold text-xs cursor-pointer transition-colors"
                  >
                    Local
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenDeleteExcelModal('stockSantaRosa')}
                    className="min-h-[38px] px-2 bg-white hover:bg-rose-100 text-rose-900 border border-rose-200 rounded-lg font-bold text-xs cursor-pointer transition-colors"
                  >
                    S. Rosa
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenDeleteExcelModal('stockAmerica')}
                    className="min-h-[38px] px-2 bg-white hover:bg-rose-100 text-rose-900 border border-rose-200 rounded-lg font-bold text-xs cursor-pointer transition-colors"
                  >
                    América
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Footer Summary */}
      <footer className="bg-white border border-slate-200 rounded-2xl px-4 py-3 shadow-2xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs flex-shrink-0">
        <div className="flex items-center gap-2 text-slate-600">
          <Database className="w-4 h-4 text-emerald-600" />
          <span>
            <strong>{tires.length}</strong> neumáticos cargados · <strong>{distinctBrands}</strong> marcas activas
          </span>
        </div>
        <div className="text-slate-400 font-medium">
          COTTA Neumáticos · Santa Rosa & América
        </div>
      </footer>
    </div>
  );
};
