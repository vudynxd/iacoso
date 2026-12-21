import React, { useState, useMemo } from 'react';
import {
  X,
  History,
  RotateCcw,
  Clock,
  User,
  CheckCircle2,
  AlertTriangle,
  Eye,
  Search,
} from 'lucide-react';
import { CatalogRevision } from '../types';
import { formatCurrency } from '../utils/formatters';

interface VersionHistoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  revisions: CatalogRevision[];
  currentTiresCount: number;
  currentUsername: string;
  onRollback: (revision: CatalogRevision) => Promise<void>;
  onHydrateRevision?: (revision: CatalogRevision) => Promise<CatalogRevision>;
  isLoading?: boolean;
}

export const VersionHistoryModal: React.FC<VersionHistoryModalProps> = ({
  isOpen,
  onClose,
  revisions,
  currentTiresCount,
  currentUsername,
  onRollback,
  onHydrateRevision,
  isLoading = false,
}) => {
  const [selectedRevisionForRollback, setSelectedRevisionForRollback] = useState<CatalogRevision | null>(null);
  const [previewRevision, setPreviewRevision] = useState<CatalogRevision | null>(null);
  const [isHydratingPreview, setIsHydratingPreview] = useState(false);
  const [historySearch, setHistorySearch] = useState('');
  const [previewSearch, setPreviewSearch] = useState('');
  const [isExecutingRollback, setIsExecutingRollback] = useState(false);
  const [rollbackSuccessMsg, setRollbackSuccessMsg] = useState<string | null>(null);
  const [rollbackErrorMsg, setRollbackErrorMsg] = useState<string | null>(null);

  const filteredRevisions = useMemo(() => {
    const q = historySearch.toLowerCase().trim();
    if (!q) return revisions;
    return revisions.filter((rev) => {
      const action = (rev.action || '').toLowerCase();
      const author = (rev.author || '').toLowerCase();
      const date = (rev.dateDisplay || '').toLowerCase();
      const details = (rev.details || '').toLowerCase();
      return action.includes(q) || author.includes(q) || date.includes(q) || details.includes(q);
    });
  }, [revisions, historySearch]);

  const filteredPreviewTires = useMemo(() => {
    if (!previewRevision) return [];
    const list = previewRevision.tires || [];
    if (!previewSearch.trim()) return list;
    const q = previewSearch.toLowerCase().trim();
    return list.filter((t) => {
      const marca = (t.marca || '').toLowerCase();
      const modelo = (t.modelo || '').toLowerCase();
      const dim = (t.dimensiones || '').toLowerCase();
      return marca.includes(q) || modelo.includes(q) || dim.includes(q);
    });
  }, [previewRevision, previewSearch]);

  if (!isOpen) return null;

  const handleOpenPreview = async (rev: CatalogRevision) => {
    setPreviewRevision(rev);
    if ((!rev.tires || rev.tires.length === 0) && rev.tiresCount > 0 && onHydrateRevision) {
      setIsHydratingPreview(true);
      try {
        const hydrated = await onHydrateRevision(rev);
        setPreviewRevision(hydrated);
      } catch (err) {
        console.warn('Error hydrating preview revision:', err);
      } finally {
        setIsHydratingPreview(false);
      }
    }
  };

  const handleConfirmRollback = async () => {
    if (!selectedRevisionForRollback) return;
    setIsExecutingRollback(true);
    setRollbackErrorMsg(null);
    try {
      await onRollback(selectedRevisionForRollback);
      setRollbackSuccessMsg(
        `¡Catálogo restaurado exitosamente a la versión de ${selectedRevisionForRollback.dateDisplay}!`
      );
      setSelectedRevisionForRollback(null);
      setTimeout(() => {
        setRollbackSuccessMsg(null);
      }, 4000);
    } catch (err: any) {
      console.error('Error executing rollback:', err);
      setRollbackErrorMsg(`Error al restaurar versión: ${err.message || err}`);
      setSelectedRevisionForRollback(null);
    } finally {
      setIsExecutingRollback(false);
    }
  };

  const getActionBadgeColor = (action: string) => {
    if (action.toLowerCase().includes('rollback')) {
      return 'bg-purple-100 text-purple-800 border-purple-300';
    }
    if (action.toLowerCase().includes('import')) {
      return 'bg-blue-100 text-blue-800 border-blue-300';
    }
    if (action.toLowerCase().includes('venta')) {
      return 'bg-emerald-100 text-emerald-800 border-emerald-300';
    }
    if (action.toLowerCase().includes('elimin') || action.toLowerCase().includes('borrar')) {
      return 'bg-red-100 text-red-800 border-red-300';
    }
    return 'bg-amber-100 text-amber-800 border-amber-300';
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/70 backdrop-blur-xs select-none">
      <div className="relative w-full max-w-5xl h-[100dvh] sm:h-auto sm:max-h-[90dvh] bg-white border-2 border-slate-300 shadow-2xl flex flex-col overflow-hidden animate-fadeIn">
        
        {/* Modal Top Header */}
        <div className="flex items-center justify-between px-3 sm:px-4 py-2.5 sm:py-3 bg-slate-900 text-white border-b border-slate-700 gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-sm bg-slate-800 text-emerald-300 flex items-center justify-center border border-emerald-400/30 shadow-xs shrink-0">
              <History className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-sm sm:text-base font-black tracking-wide uppercase leading-tight truncate">
                  Historial y Rollback
                </h2>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-lg bg-[#22c55e]/20 text-[#86efac] border border-emerald-400/30 font-bold">
                  100% Nube
                </span>
              </div>
              <p className="text-[11px] text-gray-300 hidden sm:block">
                Puntos de restauración automáticos con recuperación en 1 clic
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center text-gray-300 hover:text-white hover:bg-white/10 rounded-lg transition-colors cursor-pointer shrink-0"
            title="Cerrar historial"
            aria-label="Cerrar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Success / Error toast inside modal */}
        {rollbackSuccessMsg && (
          <div className="bg-[#ecfdf5] border-b border-[#a7f3d0] p-3 text-xs text-[#065f46] font-bold flex items-center gap-2 animate-fadeIn">
            <CheckCircle2 className="w-4 h-4 text-[#059669] shrink-0" />
            <span>{rollbackSuccessMsg}</span>
          </div>
        )}
        {rollbackErrorMsg && (
          <div className="bg-red-50 border-b border-red-200 p-3 text-xs text-red-700 font-bold flex items-center justify-between gap-2 animate-fadeIn">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
              <span>{rollbackErrorMsg}</span>
            </div>
            <button type="button" onClick={() => setRollbackErrorMsg(null)} className="text-red-700 font-black px-2">✕</button>
          </div>
        )}

        {/* Info & Stats Strip + Historical Search */}
        <div className="px-3 sm:px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs shrink-0">
          <div className="flex items-center flex-wrap gap-2 text-gray-700">
            <span className="font-bold text-slate-900">Catálogo:</span>
            <span className="font-mono font-bold bg-white px-2 py-0.5 border border-slate-200">
              {currentTiresCount} modelos
            </span>
            <span className="text-gray-400">·</span>
            <span className="text-gray-600 font-medium">
              <strong className="text-gray-900">{currentUsername}</strong>
            </span>
          </div>

          <div className="flex items-center gap-2.5 w-full sm:w-auto justify-between sm:justify-end">
            <div className="relative flex-1 sm:w-64">
              <Search className="w-3.5 h-3.5 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="Buscar cambio, autor o fecha..."
                className="w-full pl-8 pr-8 py-2 sm:py-1 bg-white border border-slate-200 text-gray-900 placeholder-gray-400 text-base sm:text-xs focus:outline-none focus:border-emerald-600"
              />
              {historySearch && (
                <button
                  type="button"
                  onClick={() => setHistorySearch('')}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-700 p-1.5"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <div className="text-[11px] text-gray-600 font-mono whitespace-nowrap font-bold">
              {filteredRevisions.length} rev.
            </div>
          </div>
        </div>

        {/* Content Area: List of Revisions */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3 bg-[#faf9f6]">
          {isLoading && revisions.length === 0 ? (
            <div className="p-8 text-center text-gray-500 space-y-2">
              <div className="w-6 h-6 border-2 border-emerald-600 border-t-transparent rounded-full animate-spin mx-auto" />
              <p className="text-xs font-mono">Cargando todo el historial de cambios desde PostgreSQL...</p>
            </div>
          ) : revisions.length === 0 ? (
            <div className="p-8 text-center bg-white border border-slate-200 rounded-lg space-y-2 text-gray-500">
              <History className="w-8 h-8 mx-auto text-gray-400" />
              <p className="text-sm font-bold text-gray-700">Aún no hay puntos de restauración registrados.</p>
              <p className="text-xs text-gray-500 max-w-md mx-auto">
                Cada vez que hagas un cambio en el catálogo (stock, precios, importaciones o ventas), se guardará automáticamente un snapshot histórico en PostgreSQL.
              </p>
            </div>
          ) : filteredRevisions.length === 0 ? (
            <div className="p-8 text-center bg-white border border-slate-200 rounded-lg space-y-2 text-gray-500">
              <p className="text-xs font-mono">No se encontraron cambios históricos que coincidan con "{historySearch}".</p>
            </div>
          ) : (
            filteredRevisions.map((rev) => {
              const globalIndex = revisions.findIndex((r) => r.id === rev.id);
              const isCurrent = globalIndex === 0;
              const badgeClass = getActionBadgeColor(rev.action);

              return (
                <div
                  key={rev.id}
                  className={`p-3.5 border transition-all ${
                    isCurrent
                      ? 'bg-white border-emerald-500 shadow-sm'
                      : 'bg-white border-slate-200 hover:border-gray-400'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    
                    {/* Left: Info & metadata */}
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        {isCurrent ? (
                          <span className="px-2 py-0.5 text-[10px] font-black uppercase tracking-wider bg-emerald-600 text-white rounded-lg">
                            ● Versión Actual (Activa)
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 text-[10px] font-mono text-gray-500 bg-gray-100 border border-gray-200 rounded-lg font-bold">
                            #{revisions.length - globalIndex}
                          </span>
                        )}

                        <span className={`px-2 py-0.5 text-[10px] font-bold border rounded-lg ${badgeClass}`}>
                          {rev.action}
                        </span>

                        {rev.pendingSync && (
                          <span className="px-1.5 py-0.5 text-[10px] font-mono bg-amber-100 text-amber-800 border border-amber-300 rounded-lg">
                            Pendiente de nube
                          </span>
                        )}

                        <div className="flex items-center gap-1 text-[11px] font-mono text-gray-500">
                          <Clock className="w-3 h-3 text-gray-400" />
                          <span>{rev.dateDisplay}</span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-3 text-xs text-gray-700">
                        <div className="flex items-center gap-1 font-medium text-gray-600">
                          <User className="w-3.5 h-3.5 text-gray-400" />
                          <span>Autor: <strong className="text-gray-900">{rev.author}</strong></span>
                        </div>
                        <span className="text-gray-300">|</span>
                        <div className="font-mono text-gray-600">
                          <strong className="text-gray-900">{rev.tiresCount}</strong> neumáticos
                        </div>
                        {rev.details && (
                          <>
                            <span className="text-gray-300">|</span>
                            <span className="text-[11px] text-gray-500 truncate max-w-md">{rev.details}</span>
                          </>
                        )}
                      </div>
                    </div>

                    {/* Right: Actions */}
                    <div className="flex items-center gap-2 self-stretch sm:self-center shrink-0">
                      <button
                        type="button"
                        onClick={() => handleOpenPreview(rev)}
                        className="flex-1 sm:flex-initial min-h-[44px] sm:min-h-0 px-3 py-2 sm:py-1.5 bg-slate-100 hover:bg-slate-100 border border-slate-200 text-[#333333] text-xs font-bold flex items-center justify-center gap-1.5 rounded-lg transition-colors cursor-pointer"
                        title="Ver neumáticos en esta versión"
                      >
                        <Eye className="w-3.5 h-3.5 text-gray-600" />
                        <span>Previsualizar</span>
                      </button>

                      {!isCurrent && (
                        <button
                          type="button"
                          onClick={() => setSelectedRevisionForRollback(rev)}
                          className="flex-1 sm:flex-initial min-h-[44px] sm:min-h-0 px-3 py-2 sm:py-1.5 bg-slate-900 hover:bg-slate-800 text-emerald-300 border border-emerald-400/50 text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 rounded-lg shadow-xs transition-all active:scale-95 cursor-pointer"
                          title="Restaurar el catálogo a este estado"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Rollback</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Modal Footer */}
        <div className="px-4 py-3 pb-safe bg-slate-100 border-t border-slate-200 flex items-center justify-between text-xs text-gray-500 shrink-0">
          <div className="flex items-center gap-1.5 text-gray-600">
            <span className="w-2 h-2 rounded-full bg-emerald-600" />
            <span className="truncate">Sincronizado con PostgreSQL</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] sm:min-h-0 px-4 py-2 sm:py-1.5 bg-white border border-slate-200 text-gray-700 font-bold hover:bg-gray-100 rounded-lg cursor-pointer"
          >
            Cerrar
          </button>
        </div>

        {/* Confirm Rollback Sub-Modal */}
        {selectedRevisionForRollback && (
          <div className="absolute inset-0 z-60 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white border-2 border-red-600 shadow-2xl max-w-md w-full p-5 space-y-4 rounded-2xl animate-fadeIn">
              <div className="flex items-center gap-3 text-red-700">
                <div className="w-10 h-10 rounded-full bg-red-100 flex items-center justify-center shrink-0">
                  <RotateCcw className="w-5 h-5 text-red-600" />
                </div>
                <div>
                  <h3 className="font-black text-base text-gray-900 leading-tight">
                    ¿Confirmar Rollback de Catálogo?
                  </h3>
                  <span className="text-xs text-red-700 font-bold">
                    Restauración histórica de datos
                  </span>
                </div>
              </div>

              <div className="p-3 bg-[#fbf9f4] border border-slate-200 text-xs space-y-2 text-gray-700">
                <div>
                  El catálogo en vivo será reemplazado por la versión del:
                  <div className="font-mono font-bold text-gray-900 mt-0.5 text-sm">
                    {selectedRevisionForRollback.dateDisplay}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2 pt-1 border-t border-slate-200 text-[11px]">
                  <div>
                    <span className="text-gray-500 block">Autor:</span>
                    <strong className="text-gray-900">{selectedRevisionForRollback.author}</strong>
                  </div>
                  <div>
                    <span className="text-gray-500 block">Neumáticos:</span>
                    <strong className="text-gray-900">{selectedRevisionForRollback.tiresCount} modelos</strong>
                  </div>
                </div>
                <div className="text-[11px] text-gray-600 bg-amber-50 p-2 border border-amber-200 text-amber-900">
                  🛡️ <strong>Tranquilidad:</strong> El estado actual antes del rollback también quedará guardado como un nuevo punto en el historial. Nunca se borra nada.
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSelectedRevisionForRollback(null)}
                  disabled={isExecutingRollback}
                  className="px-3.5 py-2 border border-gray-300 bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-bold rounded-lg cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleConfirmRollback}
                  disabled={isExecutingRollback}
                  className="px-4 py-2 bg-red-700 hover:bg-red-800 text-white text-xs font-black uppercase tracking-wider rounded-lg flex items-center gap-2 shadow-md cursor-pointer"
                >
                  <RotateCcw className={`w-3.5 h-3.5 ${isExecutingRollback ? 'animate-spin' : ''}`} />
                  <span>{isExecutingRollback ? 'Restaurando...' : 'Sí, Ejecutar Rollback'}</span>
                </button>
              </div>
            </div>
          </div>
        )}

      </div>

      {/* Snapshot Preview Full-Screen Overlay Modal */}
      {previewRevision && (
        <div className="fixed inset-0 z-70 bg-black/85 backdrop-blur-sm flex items-center justify-center p-0 sm:p-4 md:p-6 animate-fadeIn">
          <div className="bg-white border-2 border-slate-800 shadow-2xl max-w-6xl w-full h-[100dvh] sm:h-[92dvh] flex flex-col overflow-hidden animate-scaleUp">
            
            {/* Preview Modal Header */}
            <div className="p-3 sm:p-3.5 bg-slate-900 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-b border-slate-700 shrink-0">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-sm bg-slate-800 text-emerald-300 flex items-center justify-center border border-emerald-400/30 shrink-0">
                    <Eye className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h4 className="text-sm sm:text-base font-black uppercase tracking-wide truncate">
                        Vista Previa Snapshot
                      </h4>
                    </div>
                    <p className="text-[11px] text-gray-300 truncate">
                      <strong className="text-white font-mono">{previewRevision.dateDisplay}</strong> · {previewRevision.tiresCount} modelos
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setPreviewRevision(null);
                    setPreviewSearch('');
                  }}
                  className="sm:hidden min-w-[44px] min-h-[44px] flex items-center justify-center hover:bg-white/10 rounded-lg text-gray-300 hover:text-white cursor-pointer shrink-0 transition-colors"
                  aria-label="Cerrar vista previa"
                >
                  <X className="w-6 h-6" />
                </button>
              </div>

              {/* Quick Search inside preview */}
              <div className="flex items-center gap-2 self-stretch sm:self-auto">
                <div className="relative flex-1 sm:w-64">
                  <Search className="w-3.5 h-3.5 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={previewSearch}
                    onChange={(e) => setPreviewSearch(e.target.value)}
                    placeholder="Buscar marca, modelo, medida..."
                    className="w-full pl-8 pr-8 py-2 sm:py-1.5 bg-slate-800 border border-slate-700 text-white placeholder-gray-400 text-base sm:text-xs focus:outline-none focus:border-emerald-400"
                  />
                  {previewSearch && (
                    <button
                      type="button"
                      onClick={() => setPreviewSearch('')}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-white p-1"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setPreviewRevision(null);
                    setPreviewSearch('');
                  }}
                  className="hidden sm:flex min-w-[40px] min-h-[40px] items-center justify-center hover:bg-white/10 rounded-lg text-gray-300 hover:text-white cursor-pointer shrink-0 transition-colors"
                  title="Cerrar vista previa"
                >
                  <X className="w-6 h-6" />
                </button>
              </div>
            </div>

            {/* Table Area (Desktop) + Card List (Mobile) */}
            <div className="flex-1 min-h-0 overflow-y-auto p-2.5 sm:p-4 bg-[#fbf9f5]">
              {/* Mobile Cards */}
              <div className="block md:hidden space-y-2">
                {isHydratingPreview ? (
                  <div className="p-8 text-center text-gray-500 font-mono text-xs bg-white border border-slate-200">
                    Descargando snapshot desde PostgreSQL...
                  </div>
                ) : filteredPreviewTires.length === 0 ? (
                  <div className="p-8 text-center text-gray-500 font-mono text-xs bg-white border border-slate-200">
                    No se encontraron neumáticos con "{previewSearch}".
                  </div>
                ) : (
                  filteredPreviewTires.map((t, idx) => (
                    <div key={t.id || idx} className="bg-white border border-slate-200 p-3 space-y-1.5 shadow-2xs">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <span className="px-1.5 py-0.5 bg-gray-100 border border-gray-300 text-[10px] font-black uppercase mr-1.5">
                            {t.marca}
                          </span>
                          <span className="font-bold text-xs text-gray-900">{t.modelo}</span>
                          <div className="font-mono font-black text-sm text-[#111111] mt-1">{t.dimensiones}</div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="font-mono font-black text-sm text-emerald-700">{formatCurrency(t.precioContado)}</div>
                          <span className={`font-mono text-[10px] font-bold ${(t.stock || 0) > 0 ? 'text-emerald-800' : 'text-red-500'}`}>
                            Total: {t.stock || 0} un.
                          </span>
                        </div>
                      </div>
                      <div className="grid grid-cols-3 gap-1.5 pt-1 border-t border-gray-100 text-[11px] font-mono text-center">
                        <div className="bg-[#f8faf8] py-1 border border-gray-200">L: <strong>{t.stockLocal || 0}</strong></div>
                        <div className="bg-[#f8faf8] py-1 border border-gray-200">SR: <strong>{t.stockSantaRosa || 0}</strong></div>
                        <div className="bg-[#f8faf8] py-1 border border-gray-200">Am: <strong>{t.stockAmerica || 0}</strong></div>
                      </div>
                    </div>
                  ))
                )}
              </div>

              <div className="hidden md:block bg-white border-2 border-slate-200 shadow-xs overflow-x-auto">
                <table className="w-full min-w-[850px] text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-900 text-white text-[11px] font-black uppercase tracking-wider sticky top-0 z-10 shadow-xs">
                      <th className="p-2.5 border-r border-slate-700">#</th>
                      <th className="p-2.5 border-r border-slate-700">Marca</th>
                      <th className="p-2.5 border-r border-slate-700">Modelo</th>
                      <th className="p-2.5 border-r border-slate-700">Medida</th>
                      <th className="p-2.5 text-right border-r border-slate-700">Precio Contado</th>
                      <th className="p-2.5 text-center border-r border-slate-700 bg-[#1a381e]">Santa Rosa</th>
                      <th className="p-2.5 text-center border-r border-slate-700 bg-[#1a381e]">América</th>
                      <th className="p-2.5 text-center bg-[#152e18]">Stock Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200 font-medium">
                    {isHydratingPreview ? (
                      <tr>
                        <td colSpan={8} className="p-8 text-center text-gray-500 font-mono">
                          Descargando datos completos del snapshot desde PostgreSQL...
                        </td>
                      </tr>
                    ) : filteredPreviewTires.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="p-8 text-center text-gray-500 font-mono">
                          No se encontraron neumáticos en este snapshot que coincidan con "{previewSearch}".
                        </td>
                      </tr>
                    ) : (
                      filteredPreviewTires.map((t, idx) => (
                        <tr key={t.id || idx} className="hover:bg-amber-50/60 transition-colors">
                          <td className="p-2 text-center font-mono text-gray-400 text-[10px] border-r border-gray-100">
                            {idx + 1}
                          </td>
                          <td className="p-2 font-black text-[#111111] uppercase border-r border-gray-100">
                            <span className="px-1.5 py-0.5 bg-gray-100 border border-gray-300 rounded-lg text-[10px]">
                              {t.marca}
                            </span>
                          </td>
                          <td className="p-2 text-gray-900 font-bold border-r border-gray-100">{t.modelo}</td>
                          <td className="p-2 font-mono font-bold text-gray-700 border-r border-gray-100">{t.dimensiones}</td>
                          <td className="p-2 font-mono text-right font-black text-emerald-700 border-r border-gray-100">
                            {formatCurrency(t.precioContado)}
                          </td>
                          <td className="p-2 font-mono text-center border-r border-gray-100 bg-[#f8faf8]">
                            <span className={(t.stockSantaRosa || 0) > 0 ? 'text-gray-900 font-bold' : 'text-gray-400'}>
                              {t.stockSantaRosa || 0}
                            </span>
                          </td>
                          <td className="p-2 font-mono text-center border-r border-gray-100 bg-[#f8faf8]">
                            <span className={(t.stockAmerica || 0) > 0 ? 'text-gray-900 font-bold' : 'text-gray-400'}>
                              {t.stockAmerica || 0}
                            </span>
                          </td>
                          <td className="p-2 font-mono text-center font-black bg-[#f0fdf4]">
                            <span className={(t.stock || 0) > 0 ? 'text-emerald-800 font-bold' : 'text-red-500 font-bold'}>
                              {t.stock || 0}
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Preview Modal Footer */}
            <div className="p-3 pb-safe bg-slate-100 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-2.5 shrink-0">
              <span className="text-xs text-gray-600 font-medium">
                Mostrando <strong className="text-gray-900">{filteredPreviewTires.length}</strong> de <strong className="text-gray-900">{previewRevision.tires.length}</strong> modelos
              </span>
              <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto justify-end">
                <button
                  type="button"
                  onClick={() => {
                    const rev = previewRevision;
                    setPreviewRevision(null);
                    setPreviewSearch('');
                    setSelectedRevisionForRollback(rev);
                  }}
                  className="min-h-[44px] px-3 sm:px-4 py-2 bg-slate-900 hover:bg-slate-800 text-emerald-300 font-black text-xs uppercase tracking-wider border-2 border-emerald-500 flex items-center justify-center gap-1.5 rounded-lg shadow-md cursor-pointer transition-all active:scale-95"
                >
                  <RotateCcw className="w-4 h-4 shrink-0" />
                  <span>Rollback</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPreviewRevision(null);
                    setPreviewSearch('');
                  }}
                  className="min-h-[44px] px-4 py-2 bg-white hover:bg-gray-100 border border-gray-400 text-xs font-bold text-gray-700 rounded-lg cursor-pointer"
                >
                  Cerrar
                </button>
              </div>
            </div>

          </div>
        </div>
      )}
    </div>
  );
};
