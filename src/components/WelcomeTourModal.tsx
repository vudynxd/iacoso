import React, { useState } from 'react';
import { Sparkles, Share2, Flame, Upload, ArrowRight, ArrowLeft, X, CheckCircle2 } from 'lucide-react';

interface WelcomeTourModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const WelcomeTourModal: React.FC<WelcomeTourModalProps> = ({ isOpen, onClose }) => {
  const [currentStep, setCurrentStep] = useState(0);

  if (!isOpen) return null;

  const steps = [
    {
      title: '¡Bienvenido a Cotta Neumáticos!',
      subtitle: 'Sistema Operativo Simplificado',
      description: 'Esta aplicación fue diseñada especialmente para que puedas armar flyers, presupuestos y actualizar precios en segundos, sin necesidad de conocimientos técnicos ni manejo complejo de Excel.',
      icon: Sparkles,
      color: 'bg-slate-900 text-emerald-300',
      badge: 'Paso 1 de 4'
    },
    {
      title: '1. Creación de Flyers para WhatsApp',
      subtitle: 'Comparte ofertas al instante',
      description: 'Primero marcá uno o más neumáticos de la lista (o buscalos por medida). Luego hacé clic en "Crear Flyer WhatsApp" para generar automáticamente la imagen profesional con precios de contado y las exclusivas 4 y 20 cuotas del Banco Pampa.',
      icon: Share2,
      color: 'bg-[#dcfce7] text-emerald-700',
      badge: 'Paso 2 de 4'
    },
    {
      title: '2. Promos Destacadas y Presupuestos',
      subtitle: 'Historias y PDFs oficiales',
      description: 'Usá la "Promo Destacada (45°)" para crear historias animadas para Instagram y estados con fotos de vehículos. También podés generar un "Presupuesto Formal" en PDF para entregar a tus clientes.',
      icon: Flame,
      color: 'bg-[#fef3c7] text-[#d97706]',
      badge: 'Paso 3 de 4'
    },
    {
      title: '3. Actualización de Stock y Precios',
      subtitle: 'Sube tu Excel con 1 clic',
      description: '¿Recibiste una nueva lista de precios? Hacé clic en "Actualizar Stock Excel", arrastra tu archivo y el sistema actualizará automáticamente todos los valores de las sucursales (Santa Rosa y América) sin errores.',
      icon: Upload,
      color: 'bg-[#ede9fe] text-[#7c3aed]',
      badge: 'Paso 4 de 4'
    }
  ];

  const step = steps[currentStep];
  const IconComponent = step.icon;

  const handleNext = () => {
    if (currentStep < steps.length - 1) {
      setCurrentStep(currentStep + 1);
    } else {
      onClose();
    }
  };

  const handlePrev = () => {
    if (currentStep > 0) {
      setCurrentStep(currentStep - 1);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fadeIn">
      <div className="bg-white border border-slate-200 shadow-2xl max-w-lg w-full max-h-[90dvh] rounded-t-lg sm:rounded-xl overflow-hidden flex flex-col">
        
        {/* Header */}
        <div className="bg-slate-200 px-4 sm:px-5 py-2.5 sm:py-3 border-b border-slate-200 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 bg-slate-900 text-emerald-300 text-[10px] font-bold uppercase">
              {step.badge}
            </span>
            <span className="text-xs font-bold text-[#555555]">Guía Interactiva</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar guía"
            className="text-[#666666] hover:text-black min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 flex items-center justify-center p-1 cursor-pointer"
            title="Cerrar guía"
          >
            <X className="w-5 h-5 sm:w-4 sm:h-4" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-5 sm:p-8 text-center space-y-4 overflow-y-auto flex-1">
          <div className={`w-14 h-14 sm:w-16 sm:h-16 mx-auto rounded-xl flex items-center justify-center ${step.color} shadow-sm`}>
            <IconComponent className="w-7 h-7 sm:w-8 sm:h-8" />
          </div>

          <div className="space-y-1">
            <h3 className="text-lg sm:text-xl font-black text-[#111111]">{step.title}</h3>
            <p className="text-xs font-bold uppercase tracking-wider text-[#d97706]">{step.subtitle}</p>
          </div>

          <p className="text-sm text-[#444444] leading-relaxed px-1 sm:px-2">
            {step.description}
          </p>

          {/* Dots Indicator */}
          <div className="flex items-center justify-center gap-2 pt-2">
            {steps.map((_, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => setCurrentStep(idx)}
                className={`h-2.5 sm:h-2 transition-all cursor-pointer ${
                  currentStep === idx ? 'w-6 bg-slate-900' : 'w-2.5 sm:w-2 bg-slate-200'
                }`}
                title={`Ir al paso ${idx + 1}`}
              />
            ))}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="bg-slate-100 px-4 sm:px-6 py-3 sm:py-4 pb-safe border-t border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={handlePrev}
            disabled={currentStep === 0}
            className={`min-h-[44px] px-4 py-2 text-xs font-bold border border-slate-200 flex items-center justify-center gap-1.5 transition-colors ${
              currentStep === 0 ? 'opacity-40 cursor-not-allowed bg-slate-100' : 'bg-white hover:bg-[#eae6dc] cursor-pointer'
            }`}
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Anterior</span>
          </button>

          <button
            type="button"
            onClick={handleNext}
            className="min-h-[44px] flex-1 sm:flex-none px-6 py-2.5 bg-slate-900 hover:bg-[#102412] text-emerald-300 border border-emerald-500/50 text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer shadow-md transition-transform active:scale-95"
          >
            <span>{currentStep === steps.length - 1 ? '¡Comenzar a Usar!' : 'Siguiente'}</span>
            {currentStep === steps.length - 1 ? <CheckCircle2 className="w-4 h-4 text-emerald-300" /> : <ArrowRight className="w-4 h-4 text-emerald-300" />}
          </button>
        </div>

      </div>
    </div>
  );
};
