import React, { useState, useEffect } from 'react';
import {
  X,
  Trash2,
  AlertTriangle,
  Building2,
  Store,
  MapPin,
  Check,
  AlertOctagon,
} from 'lucide-react';

interface DeleteExcelModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialBranch?: 'all' | 'stockLocal' | 'stockSantaRosa' | 'stockAmerica';
  onConfirm: (branch: 'all' | 'stockLocal' | 'stockSantaRosa' | 'stockAmerica') => void;
}

export const DeleteExcelModal: React.FC<DeleteExcelModalProps> = ({
  isOpen,
  onClose,
  initialBranch = 'all',
  onConfirm,
}) => {
  const [selectedBranch, setSelectedBranch] = useState<
    'all' | 'stockLocal' | 'stockSantaRosa' | 'stockAmerica'
  >(initialBranch);

  useEffect(() => {
    if (isOpen) {
      setSelectedBranch(initialBranch || 'all');
    }
  }, [isOpen, initialBranch]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const branchOptions = [
    {
      id: 'all' as const,
      title: 'Vaciar Catálogo Completo (Toda la Tabla)',
      desc: 'Elimina absolutamente todos los neumáticos de la base de datos.',
      icon: AlertOctagon,
      color: 'text-red-700',
    },
    {
      id: 'stockLocal' as const,
      title: 'Solo Neumáticos de Casa Central (Local)',
      desc: 'Elimina los artículos que tienen stock registrado en Local.',
      icon: Store,
      color: 'text-emerald-700',
    },
    {
      id: 'stockSantaRosa' as const,
      title: 'Solo Neumáticos de Santa Rosa',
      desc: 'Elimina los artículos que tienen stock registrado en Santa Rosa.',
      icon: Building2,
      color: 'text-[#0284c7]',
    },
    {
      id: 'stockAmerica' as const,
      title: 'Solo Neumáticos de América',
      desc: 'Elimina los artículos que tienen stock registrado en América.',
      icon: MapPin,
      color: 'text-[#b45309]',
    },
  ];

  return (
    <div
      className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center z-[99999] p-3 sm:p-4 animate-fadeIn"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="bg-slate-100 border-2 border-slate-300 shadow-2xl w-full max-w-lg overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="bg-[#991b1b] px-4 sm:px-5 py-3.5 flex items-center justify-between text-white border-b-2 border-red-950 flex-shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 bg-white/20 border border-white/40 flex items-center justify-center shadow-xs">
              <Trash2 className="w-4 h-4 text-white" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-black uppercase tracking-wider text-white">
                Borrar Toda la Tabla / Catálogo
              </h2>
              <p className="text-[11px] text-red-100 font-medium">
                Eliminación permanente de artículos en la base de datos
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 hover:bg-white/20 transition-colors cursor-pointer text-white"
            aria-label="Cerrar modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1 text-[#111111]">
          {/* Critical Warning Banner */}
          <div className="bg-red-50 border-2 border-red-300 text-red-950 p-3.5 flex gap-3 shadow-2xs">
            <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 text-red-700" />
            <div className="text-xs leading-relaxed">
              <strong className="block font-black text-red-900 uppercase text-[11px] tracking-wide mb-0.5">
                ¡Atención! Acción Irreversible
              </strong>
              Esta acción eliminará <strong>permanentemente</strong> los neumáticos seleccionados de la base de datos. Si deseás respaldar los datos actuales, podés exportar el catálogo a Excel antes de continuar.
            </div>
          </div>

          <div>
            <label className="block text-xs font-black uppercase tracking-wider text-[#333333] mb-2 flex items-center justify-between">
              <span>Seleccionar Alcance de Eliminación</span>
              <span className="text-[10px] font-normal text-gray-500 font-mono">
                Elegí qué eliminar
              </span>
            </label>

            {/* Interactive Selectable Cards */}
            <div className="space-y-2">
              {branchOptions.map((opt) => {
                const isSelected = selectedBranch === opt.id;
                const Icon = opt.icon;

                return (
                  <div
                    key={opt.id}
                    onClick={() => setSelectedBranch(opt.id)}
                    className={`p-3 flex items-center justify-between gap-3 border-2 transition-all cursor-pointer select-none ${
                      isSelected
                        ? 'bg-white border-[#991b1b] shadow-xs ring-1 ring-[#991b1b]/40'
                        : 'bg-[#faf8f5] hover:bg-white border-slate-200'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                          isSelected
                            ? 'border-[#991b1b] bg-[#991b1b] text-white'
                            : 'border-gray-400 bg-white'
                        }`}
                      >
                        {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                      </div>

                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <Icon className={`w-3.5 h-3.5 ${opt.color}`} />
                          <span className="font-bold text-xs text-[#111111]">
                            {opt.title}
                          </span>
                        </div>
                        <p className="text-[11px] text-gray-500 font-medium truncate mt-0.5">
                          {opt.desc}
                        </p>
                      </div>
                    </div>

                    <span
                      className={`text-[10px] font-bold uppercase px-2 py-0.5 border shrink-0 ${
                        isSelected
                          ? 'bg-red-50 text-red-900 border-red-300 font-black'
                          : 'bg-slate-100 text-gray-600 border-slate-200'
                      }`}
                    >
                      {opt.id === 'all' ? 'Todo' : 'Sucursal'}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-5 py-3 border-t-2 border-slate-200 bg-[#ebe7df] flex items-center justify-between gap-3 flex-shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 font-bold text-xs uppercase tracking-wider text-[#444444] hover:text-black bg-white hover:bg-gray-100 border border-slate-200 transition-colors cursor-pointer shadow-2xs"
          >
            Cancelar
          </button>

          <button
            type="button"
            onClick={() => {
              onConfirm(selectedBranch);
              onClose();
            }}
            className="px-4 py-2 font-black text-xs uppercase tracking-wider bg-[#991b1b] hover:bg-[#7f1d1d] active:scale-95 text-white shadow-xs transition-all flex items-center gap-2 cursor-pointer border border-red-950"
          >
            <Trash2 className="w-4 h-4" />
            <span>Confirmar y Vaciar</span>
          </button>
        </div>
      </div>
    </div>
  );
};
