import React, { useState, useEffect } from 'react';
import {
  X,
  Trash2,
  AlertTriangle,
  RotateCcw,
  Building2,
  Store,
  MapPin,
  Boxes,
  Check,
} from 'lucide-react';

interface DeleteStockModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialBranch?: 'all' | 'stockLocal' | 'stockSantaRosa' | 'stockAmerica';
  onConfirm: (branch: 'all' | 'stockLocal' | 'stockSantaRosa' | 'stockAmerica') => void;
}

export const DeleteStockModal: React.FC<DeleteStockModalProps> = ({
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
      title: 'Todas las Sucursales (General)',
      desc: 'Pone en 0 el stock de Casa Central, Santa Rosa y América.',
      icon: Boxes,
      color: 'text-red-700',
    },
    {
      id: 'stockLocal' as const,
      title: 'Solo Casa Central (Local)',
      desc: 'Pone en 0 únicamente el stock del local central.',
      icon: Store,
      color: 'text-emerald-700',
    },
    {
      id: 'stockSantaRosa' as const,
      title: 'Solo Sucursal Santa Rosa',
      desc: 'Pone en 0 únicamente el stock en depósito Santa Rosa.',
      icon: Building2,
      color: 'text-[#0284c7]',
    },
    {
      id: 'stockAmerica' as const,
      title: 'Solo Sucursal América',
      desc: 'Pone en 0 únicamente el stock en depósito América.',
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
        <div className="bg-[#b91c1c] px-4 sm:px-5 py-3.5 flex items-center justify-between text-white border-b-2 border-red-900 flex-shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 bg-white/20 border border-white/40 flex items-center justify-center shadow-xs">
              <RotateCcw className="w-4 h-4 text-white" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-black uppercase tracking-wider text-white">
                Borrar Stock de Neumáticos
              </h2>
              <p className="text-[11px] text-red-100 font-medium">
                Poner existencias en 0 sin eliminar los modelos del catálogo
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
          {/* Warning Banner */}
          <div className="bg-amber-50 border-2 border-amber-300 text-amber-950 p-3.5 flex gap-3 shadow-2xs">
            <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 text-amber-700" />
            <div className="text-xs leading-relaxed">
              <strong className="block font-black text-amber-900 uppercase text-[11px] tracking-wide mb-0.5">
                Advertencia de Inventario
              </strong>
              Esta acción establecerá en <strong>cero (0)</strong> las cantidades de stock de los neumáticos para el lugar seleccionado. Los artículos, marcas, precios y códigos se conservan intactos.
            </div>
          </div>

          <div>
            <label className="block text-xs font-black uppercase tracking-wider text-[#333333] mb-2 flex items-center justify-between">
              <span>Seleccionar Sucursal o Todo</span>
              <span className="text-[10px] font-normal text-gray-500 font-mono">
                Elegí dónde reiniciar el stock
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
                        ? 'bg-white border-[#b91c1c] shadow-xs ring-1 ring-[#b91c1c]/40'
                        : 'bg-[#faf8f5] hover:bg-white border-slate-200'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                          isSelected
                            ? 'border-[#b91c1c] bg-[#b91c1c] text-white'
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
                          ? 'bg-red-50 text-red-800 border-red-200'
                          : 'bg-slate-100 text-gray-600 border-slate-200'
                      }`}
                    >
                      {opt.id === 'all' ? 'Todos' : 'Sucursal'}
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
            className="px-4 py-2 font-black text-xs uppercase tracking-wider bg-[#b91c1c] hover:bg-[#991b1b] active:scale-95 text-white shadow-xs transition-all flex items-center gap-2 cursor-pointer border border-red-900"
          >
            <Trash2 className="w-4 h-4" />
            <span>Confirmar Borrado de Stock</span>
          </button>
        </div>
      </div>
    </div>
  );
};
