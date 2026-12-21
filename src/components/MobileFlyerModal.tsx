import React, { useState, useRef, useMemo, useEffect } from 'react';
import { toPng } from 'html-to-image';
import { jsPDF } from 'jspdf';
import {
  X,
  ArrowLeft,
  Download,
  Share2,
  Check,
  Copy,
  Loader2,
  Trash2,
  Edit,
  Banknote,
  CreditCard,
  Sliders,
  Eye,
  Sparkles,
  CheckCircle2,
  Clock,
  Tag,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  FileText,
  Package,
  Calculator,
} from 'lucide-react';
import { Tire } from '../types';
import { formatCurrency, getBrandBadgeClass } from '../utils/formatters';
import { COMPANY_INFO } from '../data/companyInfo';
import { distributeTiresEquitably, isCompactTireLayout } from '../utils/flyerUtils';
import { FlyerPoster } from './FlyerPoster';
import { StockListShareView } from './StockListShareView';
import {
  BNA_AVAILABLE_CUOTAS,
  calculateBNACuota,
  formatBNACuotasLabel,
} from '../utils/bnaCalculator';
import { getCommercialConfig } from '../utils/commercialConfig';
import { resolveTirePricing, ResolvedTirePricing } from '../utils/tirePricing';
import { ScaledPreview } from './ScaledPreview';

interface MobileFlyerModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedTires: Tire[];
  onDeselectTire?: (id: string) => void;
  onDeselectAll?: () => void;
  onClearFilters?: () => void;
  inline?: boolean;
  allTires?: Tire[];
  selectedTireIds?: string[];
  onToggleSelectTire?: (id: string) => void;
  onSelectAllVisible?: (ids: string[]) => void;
}

export const MobileFlyerModal: React.FC<MobileFlyerModalProps> = ({
  isOpen,
  onClose,
  selectedTires,
  onDeselectTire,
  onDeselectAll,
  onClearFilters,
  inline = false,
  allTires = [],
  selectedTireIds = [],
  onToggleSelectTire,
  onSelectAllVisible,
}) => {
  // Mobile tab state: 'config' | 'preview'
  const [mobileTab, setMobileTab] = useState<'config' | 'preview'>('config');

  // Pricing & presentation toggles
  const [showContado, setShowContado] = useState(true);
  const [showCuotasPampa, setShowCuotasPampa] = useState(true);
  const [showCuotasBNA, setShowCuotasBNA] = useState(false);
  const [selectedBNACuotas, setSelectedBNACuotas] = useState<number[]>([3, 6, 12]);
  const [showBnaDropdown, setShowBnaDropdown] = useState(false);
  const [showCheques, setShowCheques] = useState(false);
  const [showMenonita, setShowMenonita] = useState(false);
  const [isMayorista, setIsMayorista] = useState(false);
  const [estimateMissing, setEstimateMissing] = useState(false);
  const [validez, setValidez] = useState('24 hs');
  const [customPrices, setCustomPrices] = useState<Record<string, number>>({});
  const [activeChunkIndex, setActiveChunkIndex] = useState(0);

  // Pantalla Final (Modal con fondo difuminado y vista previa)
  const [isFinalPreviewOpen, setIsFinalPreviewOpen] = useState(false);

  // Export progress states
  const [isGenerating, setIsGenerating] = useState(false);
  const [generatingProgress, setGeneratingProgress] = useState<string | null>(null);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [isGeneratingStockImage, setIsGeneratingStockImage] = useState(false);
  const [copySuccess, setCopySuccess] = useState(false);

  // Hidden DOM refs for clean PNG snapshot generation
  const chunkFlyerRefs = useRef<(HTMLDivElement | null)[]>([]);
  const stockListExportRef = useRef<HTMLDivElement | null>(null);

  // Sync: Disable cuotas when Mayorista is active
  useEffect(() => {
    if (isMayorista) {
      setShowCuotasPampa(false);
    }
  }, [isMayorista]);

  // Resolve real/optional estimated pricing per tire
  const { pricingById, missingMayoristaIds } = useMemo(() => {
    const map: Record<string, ResolvedTirePricing> = {};
    const missingMay = new Set<string>();

    selectedTires.forEach((t) => {
      const customPrice = customPrices[t.id];
      const basePricing = resolveTirePricing(t, { estimateMissing });

      let efectivoUnit = t.precioContado;
      if (customPrice !== undefined && customPrice > 0) {
        efectivoUnit = customPrice;
      } else if (isMayorista) {
        if (basePricing.mayorista && basePricing.mayorista.total > 0) {
          efectivoUnit = basePricing.mayorista.total;
        } else {
          missingMay.add(t.id);
        }
      }

      map[t.id] = resolveTirePricing(t, {
        customContado: efectivoUnit !== t.precioContado ? efectivoUnit : undefined,
        estimateMissing,
      });
    });

    return { pricingById: map, missingMayoristaIds: missingMay };
  }, [selectedTires, customPrices, isMayorista, estimateMissing]);

  // Distribute equitably up to 6 tires per image
  const chunks = useMemo(() => {
    return distributeTiresEquitably(selectedTires, 6);
  }, [selectedTires]);

  // Adjust active chunk if list shrinks
  useEffect(() => {
    if (activeChunkIndex >= chunks.length && chunks.length > 0) {
      setActiveChunkIndex(chunks.length - 1);
    }
  }, [chunks.length, activeChunkIndex]);

  if (!isOpen) return null;

  // Volver a Stock SIN deseleccionar ni limpiar filtros
  const handleBackToStock = () => {
    onClose();
  };

  // Botón Listo: vuelve a stock deseleccionando y desfiltrando todo
  const handleDoneAndCleanReturn = () => {
    if (onDeselectAll) onDeselectAll();
    if (onClearFilters) onClearFilters();
    setIsFinalPreviewOpen(false);
    onClose();
  };

  const handleClose = () => {
    onClose();
  };

  // Generate clean formatted share text
  const generateShareText = () => {
    let text = `COTTA NEUMÁTICOS - VENTAS POR MAYOR Y MENOR\n`;
    text += `Santa Rosa L.P.: ${COMPANY_INFO.branches.santaRosa.phoneDisplay}\n`;
    text += `América Bs.As.: ${COMPANY_INFO.branches.america.phoneDisplay}\n`;
    text += `Redes: ${COMPANY_INFO.socialHandle}\n`;
    text += `Validez: ${validez}\n`;
    if (isMayorista) {
      text += `*LISTA DE PRECIOS MAYORISTA*\n`;
    }
    text += `━━━━━━━━━━━━━━━━━━━━━\n\n`;

    const hasCuotas =
      showCuotasPampa &&
      !isMayorista &&
      selectedTires.some((t) => {
        const p = pricingById[t.id];
        return Boolean(p?.pampa4 || p?.pampa20);
      });

    if (hasCuotas) {
      text += `*PLANES DE CUOTAS BANCO PAMPA*\n`;
      text += `(Financiación en 4 y 20 cuotas fijas Banco de La Pampa)\n\n`;
    }

    if (showCuotasBNA && !isMayorista && selectedBNACuotas.length > 0) {
      text += `*PLANES CUOTAS BANCO NACIÓN (BNA)*\n`;
      text += `(Financiación en ${formatBNACuotasLabel(selectedBNACuotas)})\n\n`;
    }

    if (showCheques) {
      text += `*VALORES, CHEQUES A PLAZO Y FINANCIACIÓN PESADA*\n\n`;
    }

    if (showMenonita) {
      text += `*CONDICIÓN PAGO MENONITA*\n\n`;
    }

    selectedTires.forEach((t, i) => {
      const pricing = pricingById[t.id];
      const segLabel = pricing?.segment === 'camion' ? 'Camión' : 'Calle';
      text += `${i + 1}. *${t.marca.toUpperCase()}* - ${t.modelo} (${segLabel})\n`;
      text += `   Medida: *${t.dimensiones}* ${t.indice ? `(${t.indice})` : ''}\n`;
      if (t.extendedPrices?.traccion || t.extendedPrices?.tecno) {
        text += `   Specs: ${[t.extendedPrices.traccion, t.extendedPrices.tecno].filter(Boolean).join(' · ')}\n`;
      }
      if (showContado) {
        text += `   ${isMayorista ? 'Mayorista' : 'Contado/Efectivo'} (por unidad): *${formatCurrency(pricing?.contado || t.precioContado)}*\n`;
      }
      if (showMenonita && pricing?.menonita1) {
        text += `   Menonita L1${pricing.menonita1.source === 'estimate' ? ' (est.)' : ''}: *${formatCurrency(pricing.menonita1.total)}*`;
        if (pricing.menonita2) {
          text += ` | L2: *${formatCurrency(pricing.menonita2.total)}*`;
        }
        text += `\n`;
      }
      if (showCuotasPampa && !isMayorista && pricing?.pampa4 && pricing.pampa4.cuota > 0) {
        text += `   4 Cuotas Pampa: *4x ${formatCurrency(pricing.pampa4.cuota)}* (Total: ${formatCurrency(pricing.pampa4.total)})\n`;
      }
      if (showCuotasPampa && !isMayorista && pricing?.pampa20 && pricing.pampa20.cuota > 0) {
        text += `   20 Cuotas Pampa: *20x ${formatCurrency(pricing.pampa20.cuota)}* (Total: ${formatCurrency(pricing.pampa20.total)})\n`;
      }
      if (showCuotasBNA && !isMayorista && selectedBNACuotas.length > 0 && pricing) {
        selectedBNACuotas.forEach((term) => {
          const plan = pricing.bna[term];
          if (!plan) return;
          text += `   ${term} Cuotas BNA: *${term}x ${formatCurrency(plan.cuota)}* (Final: ${formatCurrency(plan.total)})\n`;
        });
      }
      if (showCheques && pricing) {
        if (pricing.cheques.length > 0) {
          const chLine = pricing.cheques
            .map((ch) => `${ch.shortLabel}: ${formatCurrency(ch.amount)}`)
            .join(' | ');
          text += `   Cheques: ${chLine}\n`;
        }
        if (pricing.cheque10) {
          text += `   10 Pagos (0/300): *10x ${formatCurrency(pricing.cheque10.cuota)}* (Final: ${formatCurrency(pricing.cheque10.total)})\n`;
        }
        if (pricing.cheque12) {
          text += `   12 Valores: *12x ${formatCurrency(pricing.cheque12.cuota)}* (Final: ${formatCurrency(pricing.cheque12.total)})\n`;
        }
      }
      text += `\n`;
    });

    text += `* Precios de contado expresados por unidad (c/u). PICOS NUEVOS Y COLOCACION SIN CARGO.\n`;
    text += `Consultas, turnos y colocación al ${COMPANY_INFO.branches.santaRosa.phoneDisplay} (Santa Rosa) o ${COMPANY_INFO.branches.america.phoneDisplay} (América).`;
    return text;
  };

  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(generateShareText());
      setCopySuccess(true);
      setTimeout(() => setCopySuccess(false), 2500);
    } catch (e) {
      console.error('Error copying text:', e);
    }
  };

  // Download all flyer images
  const handleDownloadAllImages = async () => {
    if (chunks.length === 0) return;
    try {
      setIsGenerating(true);
      const timestamp = new Date().toISOString().slice(0, 10);

      for (let i = 0; i < chunks.length; i++) {
        const element = chunkFlyerRefs.current[i];
        if (!element) continue;

        setGeneratingProgress(
          chunks.length > 1
            ? `Generando imagen ${i + 1} de ${chunks.length}...`
            : 'Generando imagen PNG en alta resolución...'
        );

        const dataUrl = await toPng(element, {
          cacheBust: true,
          pixelRatio: 3,
          quality: 0.98,
        });

        const link = document.createElement('a');
        const partSuffix = chunks.length > 1 ? `-parte-${i + 1}-de-${chunks.length}` : '';
        link.download = `cotta-flyer${partSuffix}-${timestamp}.png`;
        link.href = dataUrl;
        link.click();

        if (i < chunks.length - 1) {
          await new Promise((resolve) => setTimeout(resolve, 350));
        }
      }

      window.dispatchEvent(
        new CustomEvent('notify-toast', {
          detail: {
            type: 'success',
            message: '¡Flyer descargado exitosamente en alta resolución!',
          },
        })
      );
    } catch (err) {
      console.error('Error generando imagen(es):', err);
    } finally {
      setIsGenerating(false);
      setGeneratingProgress(null);
    }
  };

  // Download single active flyer image
  const handleDownloadSingleImage = async (index: number) => {
    const element = chunkFlyerRefs.current[index];
    if (!element) return;
    try {
      setIsGenerating(true);
      setGeneratingProgress(`Generando imagen ${index + 1}...`);
      const timestamp = new Date().toISOString().slice(0, 10);

      const dataUrl = await toPng(element, {
        cacheBust: true,
        pixelRatio: 3,
        quality: 0.98,
      });

      const link = document.createElement('a');
      const partSuffix = chunks.length > 1 ? `-parte-${index + 1}-de-${chunks.length}` : '';
      link.download = `cotta-flyer${partSuffix}-${timestamp}.png`;
      link.href = dataUrl;
      link.click();

      window.dispatchEvent(
        new CustomEvent('notify-toast', {
          detail: {
            type: 'success',
            message: `¡Flyer (imagen ${index + 1}) descargado con éxito!`,
          },
        })
      );
    } catch (err) {
      console.error('Error generando imagen:', err);
    } finally {
      setIsGenerating(false);
      setGeneratingProgress(null);
    }
  };

  // Download stock list image matching mobile cards (without edit/plans buttons)
  const handleDownloadStockImage = async () => {
    if (selectedTires.length === 0 || !stockListExportRef.current) return;
    try {
      setIsGeneratingStockImage(true);
      const timestamp = new Date().toISOString().slice(0, 10);

      const dataUrl = await toPng(stockListExportRef.current, {
        cacheBust: true,
        pixelRatio: selectedTires.length > 20 ? 2 : 2.5,
        backgroundColor: '#f1f5f9',
        quality: 0.98,
      });

      const link = document.createElement('a');
      link.download = `cotta-stock-${timestamp}.png`;
      link.href = dataUrl;
      link.click();

      window.dispatchEvent(
        new CustomEvent('notify-toast', {
          detail: {
            type: 'success',
            message: '¡Imagen de stock descargada con éxito!',
          },
        })
      );
    } catch (err) {
      console.error('Error generando imagen de stock:', err);
      window.dispatchEvent(
        new CustomEvent('notify-toast', {
          detail: {
            type: 'error',
            message: 'No se pudo generar la imagen de stock.',
          },
        })
      );
    } finally {
      setIsGeneratingStockImage(false);
    }
  };

  // Download PDF Document
  const handleDownloadPdf = async () => {
    if (chunks.length === 0) return;
    try {
      setIsGeneratingPdf(true);
      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4',
      });

      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();
      const margin = 10;
      const contentWidth = pageWidth - margin * 2;

      for (let i = 0; i < chunks.length; i++) {
        const element = chunkFlyerRefs.current[i];
        if (!element) continue;

        if (i > 0) pdf.addPage();

        const dataUrl = await toPng(element, {
          cacheBust: true,
          pixelRatio: 2.5,
          backgroundColor: '#ffffff',
        });

        const img = new Image();
        img.src = dataUrl;
        await new Promise((resolve, reject) => {
          img.onload = resolve;
          img.onerror = reject;
        });

        const contentHeight = (img.height * contentWidth) / img.width;
        const yPos =
          contentHeight < pageHeight - margin * 2
            ? margin + (pageHeight - margin * 2 - contentHeight) / 5
            : margin;

        pdf.addImage(dataUrl, 'PNG', margin, yPos, contentWidth, contentHeight);
      }

      const timestamp = new Date().toISOString().slice(0, 10);
      pdf.save(`cotta-flyer-${timestamp}.pdf`);

      window.dispatchEvent(
        new CustomEvent('notify-toast', {
          detail: {
            type: 'success',
            message: '¡Documento PDF de flyer generado con éxito!',
          },
        })
      );
    } catch (err) {
      console.error('Error generando PDF:', err);
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  const [editingPriceId, setEditingPriceId] = useState<string | null>(null);
  const [editingPriceStr, setEditingPriceStr] = useState('');

  const activeChunk = chunks[activeChunkIndex] || [];
  const currentChunkIsCompact = isCompactTireLayout(activeChunk.length);

  const mainContent = (
    <div className={`bg-slate-100 w-full flex flex-col text-slate-900 overflow-hidden ${
      inline ? 'flex-1 h-full min-h-0' : 'border border-slate-200 max-w-5xl max-h-[95dvh] md:h-[92dvh] my-auto shadow-2xl rounded-2xl'
    }`}>
      {/* Header: slim contextual bar when embedded inside App shell, full header when modal */}
      {inline ? (
        <div className="px-3 sm:px-5 py-2.5 bg-white border-b border-slate-200 flex items-center justify-between flex-shrink-0 gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-sky-50 border border-sky-200 text-sky-800 text-xs font-bold whitespace-nowrap">
              <Share2 className="w-3.5 h-3.5 text-sky-600" />
              {selectedTires.length} {selectedTires.length === 1 ? 'neumático seleccionado' : 'neumáticos seleccionados'}
            </span>
            <span className="text-xs text-slate-500 hidden sm:inline truncate">
              Generá imágenes, historias, PDF o texto para WhatsApp
            </span>
          </div>

          <button
            type="button"
            onClick={handleBackToStock}
            className="min-h-[38px] px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Ir a Stock</span>
          </button>
        </div>
      ) : (
        <header className="px-4 py-3 bg-slate-900 text-white border-b border-slate-800 flex items-center justify-between flex-shrink-0 gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/20 text-emerald-300 flex items-center justify-center shrink-0">
              <Share2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="font-bold text-sm sm:text-base text-white truncate">
                  Compartir Selección
                </h2>
                <span className="bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 text-xs font-bold px-2 py-0.5 rounded-lg whitespace-nowrap">
                  {selectedTires.length} {selectedTires.length === 1 ? 'neumático' : 'neumáticos'}
                </span>
              </div>
              <p className="text-xs text-slate-300 hidden sm:block">
                Generá imágenes, historias, PDF y texto listo para WhatsApp
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleBackToStock}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/10 rounded-xl transition-colors cursor-pointer shrink-0"
            title="Volver a stock"
            aria-label="Cerrar"
          >
            <X className="w-5 h-5" />
          </button>
        </header>
      )}

        {/* Mobile Navigation Segmented Tabs (Visible on screens < md) */}
        <div className="md:hidden bg-white border-b border-slate-200 px-3 py-2 flex-shrink-0">
          <div className="bg-slate-100 p-1 rounded-xl flex items-center gap-1 border border-slate-200">
            <button
              type="button"
              onClick={() => setMobileTab('config')}
              className={`flex-1 min-h-[42px] py-2 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                mobileTab === 'config'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Sliders className={`w-4 h-4 ${mobileTab === 'config' ? 'text-emerald-300' : 'text-slate-500'}`} />
              <span>Opciones</span>
            </button>

            <button
              type="button"
              onClick={() => setMobileTab('preview')}
              className={`flex-1 min-h-[42px] py-2 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                mobileTab === 'preview'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Eye className={`w-4 h-4 ${mobileTab === 'preview' ? 'text-sky-300' : 'text-slate-500'}`} />
              <span>Ver Flyer ({chunks.length})</span>
            </button>
          </div>
        </div>

        {/* Modal Scrollable Content */}
        <div className="flex-1 min-h-0 overflow-y-auto md:overflow-hidden p-3 sm:p-4 lg:p-5 flex flex-col">
          {selectedTires.length === 0 ? (
            <div className="py-16 px-4 text-center bg-white border border-slate-200 rounded-2xl max-w-lg mx-auto my-auto shadow-xs">
              <div className="w-16 h-16 rounded-2xl bg-sky-50 text-sky-600 flex items-center justify-center mx-auto mb-3 border border-sky-100">
                <Share2 className="w-8 h-8" />
              </div>
              <h3 className="font-bold text-base text-slate-900 mb-1">
                No hay neumáticos seleccionados
              </h3>
              <p className="text-sm text-slate-600 max-w-sm mx-auto mb-5">
                Marcá uno o más neumáticos en el catálogo de Stock para armar el flyer comercial y compartirlos.
              </p>
              <button
                type="button"
                onClick={handleClose}
                className="min-h-[46px] px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm rounded-xl cursor-pointer flex items-center gap-2 mx-auto shadow-sm transition-colors"
                title="Ir al Stock de Productos para seleccionar o cambiar neumáticos"
              >
                <Package className="w-4 h-4" />
                <span>Elegir neumáticos en Stock</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 lg:gap-5 md:flex-1 md:min-h-0 md:h-full items-start md:items-stretch">
              
              {/* Left Column / Tab 1: Config, Toggles & Tire List */}
              <div className={`space-y-4 md:col-span-6 lg:col-span-5 xl:col-span-5 md:h-full md:min-h-0 md:overflow-y-auto md:pr-1 ${mobileTab !== 'config' ? 'hidden md:block' : 'block'}`}>
                
                {/* Distribution Information */}
                {selectedTires.length > 6 ? (
                  <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 flex items-start gap-2.5">
                    <div className="text-xs">
                      <strong className="block font-bold">
                        Distribución automática ({chunks.length} imágenes equitativas)
                      </strong>
                      <span className="text-emerald-800 text-xs leading-relaxed block mt-0.5">
                        Al superar 6 neumáticos, se reparten en {chunks.length} flyers para que todos se vean claros y legibles.
                      </span>
                    </div>
                  </div>
                ) : selectedTires.length > 3 ? (
                  <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 flex items-start gap-2.5">
                    <div className="text-xs">
                      <strong className="block font-bold">Modo compacto activo</strong>
                      <span className="text-amber-800 text-xs block mt-0.5">
                        Tarjetas optimizadas para que entren cómodamente en una sola pantalla.
                      </span>
                    </div>
                  </div>
                ) : null}

                {/* Pricing & Visibility Controls */}
                <div className="bg-white border border-slate-200 rounded-2xl p-3.5 shadow-xs space-y-3">
                  <div className="flex items-center justify-between text-xs font-bold text-slate-900 border-b border-slate-100 pb-2">
                     <span className="flex items-center gap-1.5">
                       <Sliders className="w-4 h-4 text-emerald-600" />
                       ¿Qué precios mostrar en el flyer?
                     </span>
                  </div>

                  <div className="space-y-2">
                    {/* Fila 1: Métodos Principales */}
                    <div className="grid grid-cols-3 gap-2">
                      {/* Toggle: Contado */}
                      <button
                        type="button"
                        onClick={() => setShowContado(!showContado)}
                        className={`min-w-0 py-2.5 px-1.5 sm:px-2 rounded-xl border text-center flex flex-col items-center justify-center transition-all cursor-pointer min-h-[58px] select-none overflow-hidden ${
                          showContado
                            ? 'bg-emerald-50 border-emerald-400 text-emerald-900 shadow-2xs font-bold'
                            : 'bg-slate-50 border-slate-200 text-slate-500 font-medium hover:bg-slate-100'
                        }`}
                      >
                        <div className="flex items-center justify-center gap-1 text-xs min-w-0 max-w-full">
                          <Banknote className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">Contado</span>
                        </div>
                        <span className={`text-[11px] leading-tight mt-0.5 truncate max-w-full ${showContado ? 'text-emerald-700 font-bold' : 'text-slate-400'}`}>
                          {showContado ? 'Visible' : 'Oculto'}
                        </span>
                      </button>

                      {/* Toggle: Tarjeta (Cuotas Pampa) */}
                      <button
                        type="button"
                        onClick={() => {
                          if (isMayorista) return;
                          setShowCuotasPampa(!showCuotasPampa);
                        }}
                        disabled={isMayorista}
                        className={`min-w-0 py-2.5 px-1.5 sm:px-2 rounded-xl border text-center flex flex-col items-center justify-center transition-all cursor-pointer min-h-[58px] select-none overflow-hidden ${
                          isMayorista
                            ? 'opacity-50 cursor-not-allowed bg-slate-100 border-slate-200 text-slate-400'
                            : showCuotasPampa
                            ? 'bg-sky-50 border-sky-400 text-sky-900 shadow-2xs font-bold'
                            : 'bg-slate-50 border-slate-200 text-slate-500 font-medium hover:bg-slate-100'
                        }`}
                      >
                        <div className="flex items-center justify-center gap-1 text-xs min-w-0 max-w-full">
                          <CreditCard className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">Pampa</span>
                        </div>
                        <span className={`text-[11px] leading-tight mt-0.5 truncate max-w-full ${isMayorista ? 'text-slate-400' : showCuotasPampa ? 'text-sky-700 font-bold' : 'text-slate-400'}`}>
                          {isMayorista ? 'No disp.' : showCuotasPampa ? '4 y 20 c.' : 'Oculto'}
                        </span>
                      </button>

                      {/* Toggle: BNA Cuotas */}
                      <button
                        type="button"
                        onClick={() => {
                          if (isMayorista) return;
                          if (!showCuotasBNA) {
                            setShowCuotasBNA(true);
                            setShowBnaDropdown(true);
                            if (selectedBNACuotas.length === 0) {
                              setSelectedBNACuotas([3, 6, 12]);
                            }
                          } else {
                            setShowBnaDropdown(!showBnaDropdown);
                          }
                        }}
                        disabled={isMayorista}
                        className={`min-w-0 py-2.5 px-1.5 sm:px-2 rounded-xl border text-center flex flex-col items-center justify-center transition-all cursor-pointer min-h-[58px] select-none relative overflow-hidden ${
                          isMayorista
                            ? 'opacity-50 cursor-not-allowed bg-slate-100 border-slate-200 text-slate-400'
                            : showCuotasBNA
                            ? 'bg-emerald-50 border-emerald-400 text-emerald-900 shadow-2xs font-bold'
                            : 'bg-slate-50 border-slate-200 text-slate-500 font-medium hover:bg-slate-100'
                        }`}
                      >
                        <div className="flex items-center justify-center gap-1 text-xs min-w-0 max-w-full">
                          <CreditCard className="w-3.5 h-3.5 shrink-0 text-emerald-600" />
                          <span className="truncate">BNA</span>
                          {showCuotasBNA && (
                            showBnaDropdown ? (
                              <ChevronUp className="w-3 h-3 text-emerald-600 shrink-0" />
                            ) : (
                              <ChevronDown className="w-3 h-3 text-emerald-600 shrink-0" />
                            )
                          )}
                        </div>
                        <span className={`text-[11px] leading-tight mt-0.5 truncate max-w-full ${isMayorista ? 'text-slate-400' : showCuotasBNA ? 'text-emerald-700 font-bold' : 'text-slate-400'}`}>
                          {isMayorista
                            ? 'No disp.'
                            : showCuotasBNA
                            ? `${selectedBNACuotas.length} ${selectedBNACuotas.length === 1 ? 'cuota' : 'cuotas'}`
                            : 'Oculto'}
                        </span>
                      </button>
                    </div>

                    {/* Submenu Drawer for BNA Cuotas Selection */}
                    {showCuotasBNA && showBnaDropdown && (
                      <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl space-y-2.5 animate-in fade-in duration-150">
                        <div className="flex items-center justify-between border-b border-[#bbf7d0] pb-1.5 flex-wrap gap-1">
                          <div className="flex items-center gap-1.5">
                            <span className="text-[11px] font-black uppercase text-[#166534] tracking-wider">
                              Cuotas BNA ({selectedBNACuotas.length} seleccionadas)
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setSelectedBNACuotas([3, 6, 12])}
                              className="text-[9.5px] font-bold text-[#15803d] hover:underline cursor-pointer"
                            >
                              Frecuentes (3, 6, 12)
                            </button>
                            <span className="text-[#86efac]">·</span>
                            <button
                              type="button"
                              onClick={() => setSelectedBNACuotas([...BNA_AVAILABLE_CUOTAS])}
                              className="text-[9.5px] font-bold text-[#15803d] hover:underline cursor-pointer"
                            >
                              Todas
                            </button>
                            <span className="text-[#86efac]">·</span>
                            <button
                              type="button"
                              onClick={() => {
                                setShowCuotasBNA(false);
                                setShowBnaDropdown(false);
                              }}
                              className="text-[9.5px] font-bold text-[#b91c1c] hover:underline cursor-pointer"
                            >
                              Ocultar BNA
                            </button>
                          </div>
                        </div>

                        {/* Checkbox Grid for 3, 6, 9, 12, 15, 18, 20 */}
                        <div className="grid grid-cols-2 lg:grid-cols-3 gap-1.5">
                          {BNA_AVAILABLE_CUOTAS.map((c) => {
                            const isChecked = selectedBNACuotas.includes(c);
                            const sample = calculateBNACuota(100000, c, getCommercialConfig().rates.bnaRates);
                            return (
                              <label
                                key={c}
                                className={`flex items-center gap-2 p-1.5 border cursor-pointer select-none transition-colors ${
                                  isChecked
                                    ? 'bg-white border-[#16a34a] text-[#14532d] font-bold shadow-2xs'
                                    : 'bg-[#f9fafb] border-[#e5e7eb] text-[#6b7280] hover:bg-white'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={isChecked}
                                  onChange={() => {
                                    if (isChecked) {
                                      const next = selectedBNACuotas.filter((x) => x !== c);
                                      setSelectedBNACuotas(next);
                                      if (next.length === 0) setShowCuotasBNA(false);
                                    } else {
                                      setSelectedBNACuotas([...selectedBNACuotas, c].sort((a, b) => a - b));
                                    }
                                  }}
                                  className="accent-[#16a34a] w-3.5 h-3.5 rounded"
                                />
                                <div className="min-w-0">
                                  <span className="block text-[11px] leading-tight">
                                    {c} Cuotas
                                  </span>
                                  <span className="block text-[9px] font-mono text-[#16a34a] font-normal leading-tight">
                                    +{sample.recargoPercent.toFixed(1)}%
                                  </span>
                                </div>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Fila 2: Condiciones Especiales (2x2 holgado y legible) */}
                    <div className="grid grid-cols-2 gap-2">
                      {/* Toggle: Cheques */}
                      <button
                        type="button"
                        onClick={() => setShowCheques(!showCheques)}
                        className={`min-w-0 py-2.5 px-2.5 rounded-xl border text-center flex flex-col items-center justify-center transition-all cursor-pointer min-h-[54px] select-none overflow-hidden ${
                          showCheques
                            ? 'bg-indigo-50 border-indigo-400 text-indigo-900 shadow-2xs font-bold'
                            : 'bg-slate-50 border-slate-200 text-slate-600 font-medium hover:bg-slate-100'
                        }`}
                      >
                        <div className="flex items-center justify-center gap-1.5 text-xs min-w-0 max-w-full">
                          <FileText className="w-3.5 h-3.5 shrink-0 text-indigo-600" />
                          <span className="truncate">Cheques</span>
                        </div>
                        <span className={`text-[11px] leading-tight mt-0.5 truncate max-w-full ${showCheques ? 'text-indigo-700 font-bold' : 'text-slate-400'}`}>
                          {showCheques ? 'Plazos' : 'Oculto'}
                        </span>
                      </button>

                      {/* Toggle: Menonita */}
                      <button
                        type="button"
                        onClick={() => setShowMenonita(!showMenonita)}
                        className={`min-w-0 py-2.5 px-2.5 rounded-xl border text-center flex flex-col items-center justify-center transition-all cursor-pointer min-h-[54px] select-none overflow-hidden ${
                          showMenonita
                            ? 'bg-amber-50 border-amber-400 text-amber-900 shadow-2xs font-bold'
                            : 'bg-slate-50 border-slate-200 text-slate-600 font-medium hover:bg-slate-100'
                        }`}
                      >
                        <div className="flex items-center justify-center gap-1.5 text-xs min-w-0 max-w-full">
                          <Tag className="w-3.5 h-3.5 shrink-0 text-amber-600" />
                          <span className="truncate">Menonita</span>
                        </div>
                        <span className={`text-[11px] leading-tight mt-0.5 truncate max-w-full ${showMenonita ? 'text-amber-700 font-bold' : 'text-slate-400'}`}>
                          {showMenonita ? 'Activo' : 'Oculto'}
                        </span>
                      </button>

                      {/* Toggle: Mayorista */}
                      <button
                        type="button"
                        onClick={() => {
                          const next = !isMayorista;
                          setIsMayorista(next);
                          if (next) {
                            setShowCuotasPampa(false);
                            setShowCuotasBNA(false);
                          }
                        }}
                        className={`min-w-0 py-2.5 px-2.5 rounded-xl border text-center flex flex-col items-center justify-center transition-all cursor-pointer min-h-[54px] select-none overflow-hidden ${
                          isMayorista
                            ? 'bg-amber-50 border-amber-500 text-amber-900 shadow-2xs font-bold'
                            : 'bg-slate-50 border-slate-200 text-slate-600 font-medium hover:bg-slate-100'
                        }`}
                      >
                        <div className="flex items-center justify-center gap-1.5 text-xs min-w-0 max-w-full">
                          <Tag className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">Mayorista</span>
                        </div>
                        <span className={`text-[11px] leading-tight mt-0.5 truncate max-w-full ${isMayorista ? 'text-amber-800 font-bold' : 'text-slate-400'}`}>
                          {isMayorista ? 'Activo' : 'Oculto'}
                        </span>
                      </button>

                      {/* Toggle: Cálculo rápido temporal */}
                      <button
                        type="button"
                        onClick={() => setEstimateMissing(!estimateMissing)}
                        className={`min-w-0 py-2.5 px-2.5 rounded-xl border text-center flex flex-col items-center justify-center transition-all cursor-pointer min-h-[54px] select-none overflow-hidden ${
                          estimateMissing
                            ? 'bg-amber-50 border-amber-400 text-amber-900 shadow-2xs font-bold'
                            : 'bg-slate-50 border-slate-200 text-slate-600 font-medium hover:bg-slate-100'
                        }`}
                        title="Activa estimación temporal desde Contado para planes sin dato en Excel"
                      >
                        <div className="flex items-center justify-center gap-1.5 text-xs min-w-0 max-w-full">
                          <Calculator className="w-3.5 h-3.5 shrink-0 text-amber-600" />
                          <span className="truncate">Estimar</span>
                        </div>
                        <span className={`text-[11px] leading-tight mt-0.5 truncate max-w-full ${estimateMissing ? 'text-amber-700 font-bold' : 'text-slate-400'}`}>
                          {estimateMissing ? 'Temporal' : 'Solo Excel'}
                        </span>
                      </button>
                    </div>

                    {/* Fila 3: Validez (fila amplia para evitar recorte del texto) */}
                    <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 min-h-[46px]">
                      <div className="flex items-center gap-1.5 text-xs text-slate-700 min-w-0">
                        <Clock className="w-4 h-4 shrink-0 text-slate-500" />
                        <span className="font-bold truncate">Validez del flyer</span>
                      </div>
                      <select
                        value={validez}
                        onChange={(e) => setValidez(e.target.value)}
                        className="shrink-0 min-w-[116px] max-w-[160px] bg-white border border-slate-300 rounded-lg text-xs font-bold text-slate-900 py-1.5 px-2.5 focus:outline-none focus:border-sky-500 cursor-pointer"
                      >
                        <option value="24 hs">24 hs</option>
                        <option value="48 hs">48 hs</option>
                        <option value="7 días">7 días</option>
                        <option value="Hasta agotar stock">Agotar stock</option>
                      </select>
                    </div>
                  </div>
                </div>

                {/* Selected Tires Management List */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs text-[#555555] font-bold px-1">
                    <span>NEUMÁTICOS EN FLYER ({selectedTires.length})</span>
                  </div>

                  {selectedTires.map((tire) => {
                    const pricing = pricingById[tire.id];
                    const isCamion = pricing?.segment === 'camion';
                    const isMissingMay = isMayorista && missingMayoristaIds.has(tire.id) && !customPrices[tire.id];

                    return (
                      <div
                        key={tire.id}
                        className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-3"
                      >
                        {/* Top: Brand badge, segment badge, and remove */}
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className={`px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider rounded-md border shadow-2xs ${getBrandBadgeClass(tire.marca)}`}>
                              {tire.marca}
                            </span>
                            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md border border-slate-200 bg-slate-50 text-slate-700">
                              {isCamion ? 'Camión' : 'Calle'}
                            </span>
                            {tire.indice && (
                              <span className="text-[11px] font-mono font-bold text-slate-600 bg-slate-100 rounded-md px-1.5 py-0.5">
                                {tire.indice}
                              </span>
                            )}
                            {tire.extendedPrices?.traccion && (
                              <span className="text-[11px] font-medium text-slate-700 bg-slate-100 rounded-md px-1.5 py-0.5">
                                {tire.extendedPrices.traccion}
                              </span>
                            )}
                            {tire.extendedPrices?.tecno && (
                              <span className="text-[11px] font-mono text-slate-600 bg-slate-50 rounded-md px-1.5 py-0.5 border border-slate-200">
                                {tire.extendedPrices.tecno}
                              </span>
                            )}
                            {isMayorista && (
                              <span className={`px-1.5 py-0.2 text-[10px] font-black uppercase ${isMissingMay ? 'bg-red-100 text-red-800 border border-red-300' : 'bg-[#b45309] text-white'}`}>
                                {isMissingMay ? 'Sin precio Mayorista' : 'Mayorista'}
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-2">
                            {/* Editar Button */}
                            <button
                              type="button"
                              onClick={() => {
                                const baseVal = customPrices[tire.id] !== undefined && customPrices[tire.id] > 0
                                  ? customPrices[tire.id]
                                  : (pricing?.contado || tire.precioContado);
                                setEditingPriceId(tire.id);
                                setEditingPriceStr(String(baseVal));
                              }}
                              className="min-h-[36px] px-2 text-xs font-bold text-[#15803d] hover:text-[#166534] flex items-center gap-1 cursor-pointer transition-colors"
                              title="Editar precio"
                            >
                              <Edit className="w-3.5 h-3.5" />
                              <span>Editar</span>
                            </button>

                            {/* Quitar Button */}
                            <button
                              type="button"
                              onClick={() => {
                                if (onDeselectTire) onDeselectTire(tire.id);
                              }}
                              className="min-h-[36px] px-2 text-xs font-bold text-[#777777] hover:text-[#ef4444] flex items-center gap-1 cursor-pointer transition-colors"
                              title="Quitar de este flyer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Quitar</span>
                            </button>
                          </div>
                        </div>

                        {editingPriceId === tire.id && (
                          <div className="p-2.5 bg-[#f0fdf4] border border-[#86efac] flex flex-wrap items-center gap-2">
                            <span className="text-[11px] font-bold text-[#166534] uppercase">Nuevo precio ($):</span>
                            <input
                              type="number"
                              inputMode="numeric"
                              min="1"
                              autoFocus
                              value={editingPriceStr}
                              onChange={(e) => setEditingPriceStr(e.target.value)}
                              className="flex-1 min-w-[110px] px-2.5 py-2 sm:py-1 bg-white border border-[#16a34a] text-base sm:text-xs font-mono font-bold focus:outline-none"
                            />
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setEditingPriceId(null)}
                                className="min-h-[38px] px-3 bg-white border border-slate-200 text-xs font-bold text-gray-700 cursor-pointer"
                              >
                                Cancelar
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  const cleanPrice = parseInt(editingPriceStr.replace(/\D/g, ''), 10);
                                  if (!isNaN(cleanPrice) && cleanPrice > 0) {
                                    setCustomPrices((prev) => ({ ...prev, [tire.id]: cleanPrice }));
                                  }
                                  setEditingPriceId(null);
                                }}
                                className="min-h-[38px] px-3 bg-[#15803d] text-white text-xs font-black cursor-pointer"
                              >
                                Guardar
                              </button>
                            </div>
                          </div>
                        )}

                        {/* Measure & Model - Large and Glanceable */}
                        <div>
                          <div className="font-mono text-xl sm:text-2xl font-black text-[#111111] tracking-tight leading-none">
                            {tire.dimensiones}
                          </div>
                          <div className="text-xs sm:text-sm font-extrabold text-[#374151] uppercase tracking-wide mt-1">
                            {tire.modelo}
                          </div>
                        </div>

                        {/* Price Details */}
                        <div className="pt-3 border-t border-slate-100 space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="text-[10px] font-black text-[#666666] uppercase">
                              {isMayorista ? 'Mayorista (x unidad)' : 'Contado / Efectivo (x unidad)'}
                            </span>
                            <span className="text-sm font-black font-mono tabular-nums text-[#15803d]">
                              {formatCurrency(pricing?.contado || tire.precioContado)}
                            </span>
                          </div>

                          {showMenonita && (
                            <div className="flex items-center justify-between bg-[#fffbeb] p-1.5 border border-[#fde68a]">
                              <span className="text-[10px] font-bold text-[#92400e]">
                                Menonita{pricing?.menonita1?.source === 'estimate' ? ' (est.)' : ''}
                              </span>
                              <div className="text-right font-mono tabular-nums">
                                <div className="text-xs font-black text-[#b45309]">
                                  {pricing?.menonita1 ? formatCurrency(pricing.menonita1.total) : '—'}
                                </div>
                                {pricing?.menonita2 && (
                                  <div className="text-[9px] text-[#92400e]">L2: {formatCurrency(pricing.menonita2.total)}</div>
                                )}
                              </div>
                            </div>
                          )}

                          {showCuotasPampa && !isMayorista && (pricing?.pampa4 || pricing?.pampa20) && (
                            <div className="space-y-1.5">
                              {pricing.pampa4 && (
                                <div className="flex items-center justify-between bg-[#eff6ff] p-1.5 border border-[#bfdbfe]">
                                  <span className="text-[10px] font-bold text-[#1e40af]">
                                    4 Cuotas{pricing.pampa4.source === 'estimate' ? ' (est.)' : ''}
                                  </span>
                                  <div className="text-right font-mono tabular-nums">
                                    <div className="text-xs font-black text-[#1e40af]">{formatCurrency(pricing.pampa4.cuota)}</div>
                                    <div className="text-[9px] text-[#4338ca] font-medium">Total: {formatCurrency(pricing.pampa4.total)}</div>
                                  </div>
                                </div>
                              )}
                              {pricing.pampa20 && (
                                <div className="flex items-center justify-between bg-[#eff6ff] p-1.5 border border-[#bfdbfe]">
                                  <span className="text-[10px] font-bold text-[#1e40af]">
                                    20 Cuotas{pricing.pampa20.source === 'estimate' ? ' (est.)' : ''}
                                  </span>
                                  <div className="text-right font-mono tabular-nums">
                                    <div className="text-xs font-black text-[#1e40af]">{formatCurrency(pricing.pampa20.cuota)}</div>
                                    <div className="text-[9px] text-[#4338ca] font-medium">Total: {formatCurrency(pricing.pampa20.total)}</div>
                                  </div>
                                </div>
                              )}
                            </div>
                          )}

                          {showCuotasBNA && !isMayorista && selectedBNACuotas.length > 0 && (
                            <div className="bg-[#ecfdf5] p-1.5 border border-[#86efac] space-y-0.5 text-[10px] font-mono tabular-nums">
                              {selectedBNACuotas.map((c) => {
                                const plan = pricing?.bna[c];
                                return (
                                  <div key={c} className="flex items-center justify-between text-[#065f46]">
                                    <span className="font-bold">BNA {c}c{plan?.source === 'estimate' ? ' (est.)' : ''}:</span>
                                    <strong>
                                      {plan ? `${c}x ${formatCurrency(plan.cuota)} (Tot: ${formatCurrency(plan.total)})` : '—'}
                                    </strong>
                                  </div>
                                );
                              })}
                            </div>
                          )}

                          {showCheques && (
                            <div className="bg-[#f0f9ff] p-1.5 border border-[#bae6fd] space-y-0.5 text-[10px] font-mono tabular-nums text-[#0369a1]">
                              {pricing && (pricing.cheques.length > 0 || pricing.cheque10 || pricing.cheque12) ? (
                                <>
                                  {pricing.cheques.map((ch) => (
                                    <div key={ch.key} className="flex items-center justify-between">
                                      <span>Ch. {ch.shortLabel}{ch.source === 'estimate' ? ' (est.)' : ''}:</span>
                                      <strong>{formatCurrency(ch.amount)}</strong>
                                    </div>
                                  ))}
                                  {pricing.cheque10 && (
                                    <div className="flex items-center justify-between pt-0.5 border-t border-[#bae6fd]">
                                      <span>10 Pagos (0/300):</span>
                                      <strong>10x {formatCurrency(pricing.cheque10.cuota)}</strong>
                                    </div>
                                  )}
                                  {pricing.cheque12 && (
                                    <div className="flex items-center justify-between">
                                      <span>12 Valores:</span>
                                      <strong>12x {formatCurrency(pricing.cheque12.cuota)}</strong>
                                    </div>
                                  )}
                                </>
                              ) : (
                                <span className="text-[#0369a1]/70">Sin cheques cargados</span>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}

                  {/* Button to add or modify tires directly in Stock de Productos */}
                  <button
                    type="button"
                    onClick={handleClose}
                    className="w-full py-2.5 px-3 min-h-[46px] bg-white hover:bg-slate-50 text-slate-900 font-bold text-xs sm:text-sm rounded-xl flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-xs mt-1 border border-slate-300 text-center leading-tight"
                    title="Ir al Stock de Productos para seleccionar o cambiar neumáticos"
                  >
                    <Package className="w-4 h-4 text-sky-600 shrink-0" />
                    <span className="min-w-0">Agregar o cambiar neumáticos en Stock</span>
                  </button>
                </div>

                {/* Mobile Next Step Helper Button */}
                <div className="md:hidden pt-2">
                  <button
                    type="button"
                    onClick={() => setMobileTab('preview')}
                    className="w-full py-3 min-h-[46px] bg-slate-900 hover:bg-slate-800 text-white font-bold text-sm rounded-xl flex items-center justify-center gap-2 cursor-pointer shadow-sm active:scale-[0.99]"
                  >
                    <span>Ver vista previa del flyer</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

              </div>

              {/* Right Column / Tab 2: Flyer Live Preview */}
              <div className={`space-y-3 md:col-span-6 lg:col-span-7 xl:col-span-7 md:h-full md:min-h-0 md:flex md:flex-col ${mobileTab !== 'preview' ? 'hidden md:flex' : 'block'}`}>
                
                {/* Chunk selector if multiple images */}
                {chunks.length > 1 && (
                  <div className="bg-white p-2 rounded-2xl border border-slate-200 shadow-xs flex items-center justify-between gap-2 shrink-0">
                    <span className="text-xs font-bold text-slate-700 pl-2 shrink-0">
                      Imágenes ({chunks.length})
                    </span>
                    <div className="flex items-center gap-1 overflow-x-auto min-w-0">
                      {chunks.map((c, idx) => (
                        <button
                          key={`chunk-tab-${idx}`}
                          type="button"
                          onClick={() => setActiveChunkIndex(idx)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1 shrink-0 whitespace-nowrap ${
                            activeChunkIndex === idx
                              ? 'bg-slate-900 text-white shadow-xs'
                              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                          }`}
                        >
                          <span>Parte {idx + 1}</span>
                          <span className="text-[11px] opacity-75">({c.length})</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Visual Flyer Preview Box (Auto-fit on desktop, original scrollable on mobile) */}
                <div className="bg-slate-200/70 border border-slate-200 rounded-2xl p-2 md:p-3 flex flex-col items-center md:justify-center overflow-y-auto overflow-x-auto md:overflow-hidden max-h-[78vh] md:max-h-none min-h-[460px] md:min-h-0 md:flex-1 shadow-inner">
                  <ScaledPreview paddingX={16} paddingY={16}>
                    <FlyerPoster
                      tires={activeChunk}
                      chunkIndex={activeChunkIndex}
                      totalChunks={chunks.length}
                      totalSelectedCount={selectedTires.length}
                      showContado={showContado}
                      showCuotasPampa={showCuotasPampa}
                      showCuotasBNA={showCuotasBNA}
                      selectedBNACuotas={selectedBNACuotas}
                      showCheques={showCheques}
                      showMenonita={showMenonita}
                      isMayorista={isMayorista}
                      estimateMissing={estimateMissing}
                      customPrices={customPrices}
                      isCompact={currentChunkIsCompact}
                    />
                  </ScaledPreview>

                  {chunks.length > 1 && (
                    <div className="mt-3 md:mt-2 flex items-center justify-center w-full max-w-[420px] text-xs text-slate-600 shrink-0">
                      <span className="font-bold text-slate-900 bg-white px-3 py-1 rounded-xl border border-slate-200 shadow-2xs">
                        Mostrando imagen {activeChunkIndex + 1} de {chunks.length}
                      </span>
                    </div>
                  )}
                </div>

              </div>

            </div>
          )}
        </div>

        {/* Persistent Fixed Action Bar (Always reachable on Desktop and Mobile) */}
        <footer className="p-2.5 pb-safe sm:px-6 sm:py-3 bg-white border-t border-slate-200 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-3 flex-shrink-0 shadow-sm z-20">
          <button
            type="button"
            onClick={handleBackToStock}
            className="w-full sm:w-auto sm:min-w-[170px] py-2.5 px-3 sm:px-4 bg-slate-100 hover:bg-slate-200 active:scale-95 text-slate-800 font-bold text-xs sm:text-sm rounded-xl flex items-center justify-center gap-1.5 border border-slate-200 cursor-pointer min-h-[42px] sm:min-h-[46px] transition-all whitespace-nowrap"
            title="Volver a stock manteniendo la selección y los filtros intactos"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" />
            <span className="truncate">Volver a Stock</span>
          </button>

          <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 sm:gap-2.5 w-full sm:w-auto">
            <button
              type="button"
              onClick={handleDownloadStockImage}
              disabled={selectedTires.length === 0 || isGeneratingStockImage}
              className="min-w-0 sm:min-w-[190px] py-2.5 px-3 sm:px-4 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed active:scale-95 text-white font-bold text-xs sm:text-sm rounded-xl flex items-center justify-center gap-1.5 shadow-sm cursor-pointer min-h-[46px] transition-all whitespace-nowrap"
              title="Descargar imagen de la lista con tarjetas de stock móvil"
            >
              {isGeneratingStockImage ? (
                <Loader2 className="w-4 h-4 shrink-0 animate-spin" />
              ) : (
                <Package className="w-4 h-4 shrink-0" />
              )}
              <span className="truncate">
                {isGeneratingStockImage ? 'Generando...' : 'Compartir stock'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setIsFinalPreviewOpen(true)}
              disabled={selectedTires.length === 0}
              className="min-w-0 sm:min-w-[200px] py-2.5 px-3 sm:px-5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed active:scale-95 text-white font-bold text-xs sm:text-sm rounded-xl flex items-center justify-center gap-1.5 shadow-sm cursor-pointer min-h-[46px] transition-all whitespace-nowrap"
              title="Abrir pantalla final para ver vista previa y compartir"
            >
              <Share2 className="w-4 h-4 shrink-0" />
              <span className="truncate">Compartir flyer</span>
            </button>
          </div>
        </footer>

    </div>
  );

  const offscreenExportNodes = (
    <div className="fixed -left-[9999px] top-0 pointer-events-none opacity-0" aria-hidden="true">
      {chunks.map((chunkTires, idx) => (
        <div key={`offscreen-chunk-${idx}`} className="mb-4">
          <FlyerPoster
            tires={chunkTires}
            chunkIndex={idx}
            totalChunks={chunks.length}
            totalSelectedCount={selectedTires.length}
            showContado={showContado}
            showCuotasPampa={showCuotasPampa}
            showCuotasBNA={showCuotasBNA}
            selectedBNACuotas={selectedBNACuotas}
            showCheques={showCheques}
            showMenonita={showMenonita}
            isMayorista={isMayorista}
            estimateMissing={estimateMissing}
            customPrices={customPrices}
            isCompact={isCompactTireLayout(chunkTires.length)}
            forwardedRef={(el) => {
              chunkFlyerRefs.current[idx] = el;
            }}
          />
        </div>
      ))}
      {selectedTires.length > 0 && (
        <StockListShareView
          tires={selectedTires}
          pricingById={pricingById}
          isMayorista={isMayorista}
          forwardedRef={stockListExportRef}
        />
      )}
    </div>
  );

  return (
    <>
      {inline ? (
        <div className="flex-1 min-h-0 flex flex-col relative w-full h-full bg-slate-100">
          {offscreenExportNodes}
          {mainContent}
        </div>
      ) : (
        <div
          id="share-modal-backdrop"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-md p-2 sm:p-4 overflow-y-auto animate-fadeIn"
          onClick={(e) => {
            if (e.target === e.currentTarget) handleClose();
          }}
        >
          {offscreenExportNodes}
          {mainContent}
        </div>
      )}

      {/* ================================================================= */}
      {/* PANTALLA FINAL: MODAL CON FONDO DIFUMINADO Y VISTA PREVIA FINAL */}
      {/* ================================================================= */}
      {isFinalPreviewOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-2 sm:p-4 animate-fadeIn"
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsFinalPreviewOpen(false);
          }}
        >
          <div className="bg-white border border-slate-200 shadow-2xl max-w-4xl w-full max-h-[94vh] md:h-[92vh] flex flex-col rounded-2xl overflow-hidden animate-scaleUp">
            {/* Header de la Pantalla Final */}
            <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between flex-shrink-0 border-b border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-500/20 flex items-center justify-center text-emerald-300">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-sm sm:text-base text-white">
                    Vista Previa Final — Flyer Comercial
                  </h3>
                  <p className="text-xs text-slate-300">
                    Revisá el flyer antes de descargarlo o compartirlo
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setIsFinalPreviewOpen(false)}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/10 rounded-xl cursor-pointer transition-colors"
                title="Cerrar vista previa y volver a editar"
                aria-label="Cerrar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Contenido / Vista Previa de lo generado */}
            <div className="flex-1 overflow-y-auto md:overflow-hidden p-3 sm:p-5 bg-slate-100 flex flex-col items-center justify-start md:justify-center min-h-0 gap-3">
              {chunks.length > 1 && (
                <div className="flex items-center justify-center gap-2 p-1.5 bg-white border border-slate-200 rounded-xl shadow-2xs flex-wrap shrink-0">
                  <span className="text-xs font-bold text-slate-700 px-2">
                    Imágenes ({chunks.length}):
                  </span>
                  {chunks.map((_, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setActiveChunkIndex(idx)}
                      className={`min-h-[36px] px-3 py-1 text-xs font-bold rounded-lg cursor-pointer transition-all ${
                        activeChunkIndex === idx
                          ? 'bg-slate-900 text-white shadow-xs'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      Flyer #{idx + 1}
                    </button>
                  ))}
                </div>
              )}

              {/* Poster Rendered Preview (Auto-fit on desktop, original scrollable on mobile) */}
              <div className="w-full md:flex-1 md:min-h-0 flex flex-col items-center md:justify-center overflow-x-auto md:overflow-hidden">
                <ScaledPreview paddingX={16} paddingY={16}>
                  <FlyerPoster
                    tires={chunks[activeChunkIndex] || []}
                    chunkIndex={activeChunkIndex}
                    totalChunks={chunks.length}
                    totalSelectedCount={selectedTires.length}
                    showContado={showContado}
                    showCuotasPampa={showCuotasPampa}
                    showCuotasBNA={showCuotasBNA}
                    selectedBNACuotas={selectedBNACuotas}
                    showCheques={showCheques}
                    showMenonita={showMenonita}
                    isMayorista={isMayorista}
                    estimateMissing={estimateMissing}
                    customPrices={customPrices}
                    isCompact={currentChunkIsCompact}
                  />
                </ScaledPreview>
              </div>
            </div>

            {/* Footer Agrupado en la Parte Inferior */}
            <div className="p-3 pb-safe sm:p-4 bg-white border-t border-slate-200 flex flex-col md:flex-row items-center justify-between gap-2.5 flex-shrink-0">
              <div className="w-full md:w-auto flex justify-start order-2 md:order-1">
                <button
                  type="button"
                  onClick={() => setIsFinalPreviewOpen(false)}
                  className="w-full md:w-auto px-4 py-2.5 bg-slate-100 hover:bg-slate-200 active:scale-95 text-slate-700 border border-slate-200 rounded-xl font-bold text-xs cursor-pointer flex items-center justify-center gap-1.5 min-h-[44px]"
                  title="Volver a la pantalla de edición del flyer"
                >
                  <ArrowLeft className="w-4 h-4 text-slate-500" />
                  <span>Volver a editar</span>
                </button>
              </div>

              <div className="w-full md:w-auto flex flex-1 items-center justify-center gap-2 flex-wrap order-1 md:order-2">
                <button
                  type="button"
                  onClick={handleDownloadAllImages}
                  disabled={isGenerating}
                  className="flex-1 sm:flex-initial py-2.5 px-3.5 bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white rounded-xl font-bold text-xs flex items-center justify-center gap-2 cursor-pointer shadow-xs transition-all disabled:opacity-50 min-h-[44px]"
                  title="Descargar imagen PNG de alta calidad"
                >
                  {isGenerating ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Download className="w-4 h-4" />
                  )}
                  <span>Imagen {chunks.length > 1 ? `(${chunks.length})` : ''}</span>
                </button>

                <button
                  type="button"
                  onClick={handleCopyText}
                  className={`flex-1 sm:flex-initial py-2.5 px-3.5 rounded-xl font-bold text-xs flex items-center justify-center gap-2 border transition-all cursor-pointer min-h-[44px] ${
                    copySuccess
                      ? 'bg-emerald-50 border-emerald-400 text-emerald-800'
                      : 'bg-white hover:bg-slate-50 border-slate-300 text-slate-800'
                  }`}
                  title="Copiar texto con precios y cuotas para WhatsApp"
                >
                  {copySuccess ? (
                    <>
                      <Check className="w-4 h-4 text-emerald-600" />
                      <span>Copiado</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4 text-slate-600" />
                      <span>Copiar texto</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleDownloadPdf}
                  disabled={isGeneratingPdf}
                  className="flex-1 sm:flex-initial py-2.5 px-3.5 bg-slate-900 hover:bg-slate-800 active:scale-95 text-white rounded-xl font-bold text-xs flex items-center justify-center gap-2 cursor-pointer shadow-xs transition-all disabled:opacity-50 min-h-[44px]"
                  title="Descargar documento PDF oficial"
                >
                  {isGeneratingPdf ? (
                    <Loader2 className="w-4 h-4 animate-spin text-emerald-300" />
                  ) : (
                    <FileText className="w-4 h-4 text-emerald-300" />
                  )}
                  <span>PDF</span>
                </button>
              </div>

              <div className="w-full md:w-auto flex justify-end order-3">
                <button
                  type="button"
                  onClick={handleDoneAndCleanReturn}
                  className="w-full md:w-auto px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white rounded-xl font-bold text-xs cursor-pointer flex items-center justify-center gap-2 shadow-sm transition-all min-h-[44px]"
                  title="Terminar y volver al stock deseleccionando y limpiando todos los filtros"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Listo</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
