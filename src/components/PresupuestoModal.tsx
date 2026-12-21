import React, { useState, useRef, useEffect, useMemo } from 'react';
import { toPng } from 'html-to-image';
import { jsPDF } from 'jspdf';
import {
  X,
  ArrowLeft,
  Copy,
  Check,
  FileText,
  Plus,
  Minus,
  Trash2,
  Edit,
  User,
  Loader2,
  Sparkles,
  Eye,
  ChevronDown,
  ChevronUp,
  Image as ImageIcon,
  CheckCircle2,
  Banknote,
  CreditCard,
  Tag,
  Sliders,
  Package,
  Printer,
  Calculator,
  Instagram,
} from 'lucide-react';
import { Tire } from '../types';
import { formatCurrency, getBrandBadgeClass } from '../utils/formatters';
import { COMPANY_INFO } from '../data/companyInfo';
import { CottaLogo, CottaBrandStrip } from './CottaLogo';
import { ScaledPreview } from './ScaledPreview';
import { PresupuestoA5PreimpresoModal } from './PresupuestoA5PreimpresoModal';
import { getQrCodeMatrix } from './ventas/cottaLogoVectors';
import {
  BNA_AVAILABLE_CUOTAS,
  calculateBNACuota,
} from '../utils/bnaCalculator';
import { getCommercialConfig } from '../utils/commercialConfig';
import {
  resolveTirePricing,
  ResolvedTirePricing,
  CHEQUE_TERM_ORDER,
  formatChequeShortLabel,
  formatChequeLongLabel,
  getChequeAmount,
} from '../utils/tirePricing';
import { inferTireSegment } from '../utils/tireSegment';

interface PresupuestoModalProps {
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

export const PresupuestoModal: React.FC<PresupuestoModalProps> = ({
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
  const [customPrices, setCustomPrices] = useState<Record<string, number>>({});
  const [editingPriceId, setEditingPriceId] = useState<string | null>(null);
  const [editingPriceStr, setEditingPriceStr] = useState('');

  // Tab-based navigation for mobile (simplified to 2 clean tabs: config and preview)
  const [mobileTab, setMobileTab] = useState<'config' | 'preview'>('config');

  // Opciones de visualización y cotización (Efectivo, Bco Pampa, Banco Nación, Cheques, Menonita, Mayorista)
  const [showEfectivo, setShowEfectivo] = useState(true);
  const [showCuotasPampa, setShowCuotasPampa] = useState(true);
  const [showCuotasBNA, setShowCuotasBNA] = useState(false);
  const [selectedBNACuotas, setSelectedBNACuotas] = useState<number[]>([3, 6, 12]);
  const [showBnaDropdown, setShowBnaDropdown] = useState(false);
  const [showCheques, setShowCheques] = useState(false);
  const [showMenonita, setShowMenonita] = useState(false);
  const [isMayorista, setIsMayorista] = useState(false);
  const [showBottomTotal, setShowBottomTotal] = useState(false);
  const [estimateMissing, setEstimateMissing] = useState(false);

  // Quantities per tire ID (defaults to 4 units or available stock)
  const [quantities, setQuantities] = useState<Record<string, number>>(() => {
    const initial: Record<string, number> = {};
    selectedTires.forEach((t) => {
      const stockTot =
        t.stock !== undefined && t.stock > 0
          ? t.stock
          : (t.stockLocal || 0) + (t.stockSantaRosa || 0) + (t.stockAmerica || 0);
      initial[t.id] = stockTot > 0 ? Math.min(4, Math.max(2, stockTot)) : 4;
    });
    return initial;
  });

  // Sync new tires if added
  useEffect(() => {
    setQuantities((prev) => {
      const updated = { ...prev };
      selectedTires.forEach((t) => {
        if (updated[t.id] === undefined) {
          const stockTot =
            t.stock !== undefined && t.stock > 0
              ? t.stock
              : (t.stockLocal || 0) + (t.stockSantaRosa || 0) + (t.stockAmerica || 0);
          updated[t.id] = stockTot > 0 ? Math.min(4, Math.max(2, stockTot)) : 4;
        }
      });
      return updated;
    });
  }, [selectedTires]);

  // Client and quotation fields (simple & friendly)
  const [clientName, setClientName] = useState('');
  const [vehicleInfo, setVehicleInfo] = useState('');
  const [validez, setValidez] = useState('24 hs');
  const [notaAdicional, setNotaAdicional] = useState('');
  const [showExtraDetails, setShowExtraDetails] = useState(false);

  // Export states
  const [copySuccess, setCopySuccess] = useState(false);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [isGeneratingImage, setIsGeneratingImage] = useState(false);

  // Pantalla Final (Modal con fondo difuminado y vista previa)
  const [isFinalPreviewOpen, setIsFinalPreviewOpen] = useState(false);

  // Prototipo Hoja A5 Preimpresa
  const [isA5PreimpresoOpen, setIsA5PreimpresoOpen] = useState(false);

  // Hidden offscreen DOM ref strictly formatted for high-res A4 PDF and PNG generation
  const printDocRef = useRef<HTMLDivElement>(null);

  const instagramUrl = COMPANY_INFO.instagram;
  const socialHandle = COMPANY_INFO.socialHandle || '@cotta.neumaticos';
  const qrData = useMemo(() => getQrCodeMatrix(instagramUrl), [instagramUrl]);
  const qrQuiet = 2;
  const qrTotalModules = qrData.size + qrQuiet * 2;

  const renderInstagramQrFooter = (compact: boolean) => (
    <div
      className={`relative flex items-center bg-[#f7f6f2] border border-[#142316] overflow-hidden ${
        compact ? 'gap-2.5 p-2 pl-3.5' : 'gap-3.5 px-4 py-2.5 pl-6'
      }`}
      style={compact ? undefined : { maxHeight: '140px' }}
    >
      <div className="absolute left-0 top-0 bottom-0 w-1.5 flex flex-col">
        <div className="h-2/5 bg-[#016bcc]" />
        <div className="h-3/5 bg-[#22c55e]" />
      </div>

      <div className={`bg-white border border-[#142316] shrink-0 ${compact ? 'p-1' : 'p-1.5'}`}>
        <svg
          viewBox={`0 0 ${qrTotalModules} ${qrTotalModules}`}
          className={`block ${compact ? 'w-[56px] h-[56px] sm:w-[64px] sm:h-[64px]' : 'w-[76px] h-[76px]'}`}
          role="img"
          aria-label={`Código QR Instagram ${socialHandle}`}
          shapeRendering="crispEdges"
        >
          <rect width={qrTotalModules} height={qrTotalModules} fill="#ffffff" />
          {qrData.matrix.map((row, r) =>
            row.map((dark, c) =>
              dark ? (
                <rect
                  key={`qr-${r}-${c}`}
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

      <div className="min-w-0 flex-1 space-y-0.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span
            className={`inline-block bg-[#142316] text-[#86efac] font-bold uppercase tracking-wider px-2 py-0.5 ${
              compact ? 'text-[8px]' : 'text-[9px]'
            }`}
          >
            Escaneá el QR · Comunidad COTTA
          </span>
          <span className={`font-semibold text-[#475569] ${compact ? 'text-[9.5px]' : 'text-[11px]'}`}>
            Santa Rosa (L.P.) · América (Bs.As.)
          </span>
        </div>
        <div
          className={`font-extrabold text-[#142316] leading-tight tracking-tight ${
            compact ? 'text-xs sm:text-[13px]' : 'text-[15px]'
          }`}
        >
          ¡Seguinos en Instagram y enterate primero!
        </div>
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <p className={`text-[#4b5563] leading-snug ${compact ? 'text-[10px]' : 'text-[11px]'}`}>
            Promos relámpago, cuotas sin interés, ingresos semanales y consejos para tus neumáticos.
          </p>
          <span
            className={`inline-flex items-center gap-1.5 font-extrabold bg-[#142316] text-white shrink-0 ${
              compact ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-1 text-xs'
            }`}
          >
            <Instagram className={`${compact ? 'w-3 h-3' : 'w-3.5 h-3.5'} text-[#4ade80] shrink-0`} />
            <span>{socialHandle}</span>
          </span>
        </div>
      </div>
    </div>
  );

  // Centralized price resolution (preserves Excel prices cleanly, only estimates if user activates estimateMissing)
  const { processedSelectedTires, pricingById, missingMayoristaIds } = useMemo(() => {
    const map: Record<string, ResolvedTirePricing> = {};
    const missingMayorista = new Set<string>();
    const cfgRates = getCommercialConfig().rates;

    const list = selectedTires.map((t) => {
      const customPrice = customPrices[t.id];
      const hasCustomPrice = customPrice !== undefined && customPrice > 0;
      let effectiveContado: number | undefined;

      if (hasCustomPrice) {
        effectiveContado = customPrice;
      } else if (isMayorista) {
        if (t.precioMayorista && t.precioMayorista > 0) {
          effectiveContado = t.precioMayorista;
        } else if (estimateMissing && t.precioContado > 0) {
          effectiveContado = Math.round(
            t.precioContado * (1 - (cfgRates.mayoristaDiscountPercent ?? 15) / 100)
          );
        } else {
          missingMayorista.add(t.id);
        }
      }

      const pricing = resolveTirePricing(t, {
        customContado: effectiveContado,
        estimateMissing,
      });
      map[t.id] = pricing;

      return {
        ...t,
        precioContado: pricing.contado,
      };
    });

    return {
      processedSelectedTires: list,
      pricingById: map,
      missingMayoristaIds: missingMayorista,
    };
  }, [selectedTires, customPrices, isMayorista, estimateMissing]);

  if (!isOpen && !inline) return null;

  const todayStr = new Date().toLocaleDateString('es-AR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });

  const getQuantity = (id: string) => {
    if (quantities[id] !== undefined) return quantities[id];
    return 4;
  };

  const handleUpdateQty = (id: string, delta: number) => {
    const current = getQuantity(id);
    const next = Math.max(1, current + delta);
    setQuantities((prev) => ({ ...prev, [id]: next }));
  };

  const handleSetQty = (id: string, val: number) => {
    setQuantities((prev) => ({ ...prev, [id]: Math.max(1, val) }));
  };

  // Consolidated calculations strictly respecting loaded prices / opt-in estimates
  const totalUnits = processedSelectedTires.reduce((acc, t) => acc + getQuantity(t.id), 0);
  const totalContado = processedSelectedTires.reduce((acc, t) => {
    const p = pricingById[t.id];
    return acc + (p?.contado || 0) * getQuantity(t.id);
  }, 0);

  const totalMenonita = processedSelectedTires.reduce((acc, t) => {
    const p = pricingById[t.id];
    return acc + (p?.menonita1?.total || 0) * getQuantity(t.id);
  }, 0);
  const totalMenonita2 = processedSelectedTires.reduce((acc, t) => {
    const p = pricingById[t.id];
    return acc + (p?.menonita2?.total || 0) * getQuantity(t.id);
  }, 0);
  const hasAnyMenonita2 = processedSelectedTires.some(
    (t) => (pricingById[t.id]?.menonita2?.total || 0) > 0
  );

  // Cuotas Banco Pampa (solo neumáticos que tengan el plan cargado o si estimar está activo)
  const totalCuota4 = processedSelectedTires.reduce((acc, t) => {
    const p = pricingById[t.id];
    return acc + (p?.pampa4?.cuota || 0) * getQuantity(t.id);
  }, 0);
  const totalFinanciado4 = processedSelectedTires.reduce((acc, t) => {
    const p = pricingById[t.id];
    return acc + (p?.pampa4?.total || 0) * getQuantity(t.id);
  }, 0);

  const totalCuota20 = processedSelectedTires.reduce((acc, t) => {
    const p = pricingById[t.id];
    return acc + (p?.pampa20?.cuota || 0) * getQuantity(t.id);
  }, 0);
  const totalFinanciado20 = processedSelectedTires.reduce((acc, t) => {
    const p = pricingById[t.id];
    return acc + (p?.pampa20?.total || 0) * getQuantity(t.id);
  }, 0);

  // Cuotas Banco Nación (reales del Excel o estimadas solo si estimateMissing === true)
  const bnaRates = getCommercialConfig().rates.bnaRates;
  const bnaTotals = useMemo(() => {
    const result: Record<number, { cuotaTotal: number; precioTotal: number; count: number }> = {};
    selectedBNACuotas.forEach((c) => {
      let cuotaSum = 0;
      let precioSum = 0;
      let count = 0;
      processedSelectedTires.forEach((t) => {
        const q = getQuantity(t.id);
        const plan = pricingById[t.id]?.bna[c];
        if (plan && plan.total > 0) {
          cuotaSum += plan.cuota * q;
          precioSum += plan.total * q;
          count++;
        }
      });
      result[c] = { cuotaTotal: cuotaSum, precioTotal: precioSum, count };
    });
    return result;
  }, [processedSelectedTires, pricingById, selectedBNACuotas, quantities]);

  // Cheques a plazo disponibles dinámicamente (Calle 15/30..120d + Camión 0/150..0/300 + 10 Pagos + 12 Valores)
  const availableChequeKeys = useMemo(() => {
    const keys = new Set<string>();
    processedSelectedTires.forEach((t) => {
      pricingById[t.id]?.cheques.forEach((ch) => keys.add(ch.key));
    });
    return Array.from(keys).sort(
      (a, b) => (CHEQUE_TERM_ORDER[a] ?? 99) - (CHEQUE_TERM_ORDER[b] ?? 99)
    );
  }, [processedSelectedTires, pricingById]);

  const chequeTotalsByKey = useMemo(() => {
    const result: Record<string, { total: number; count: number }> = {};
    availableChequeKeys.forEach((key) => {
      let sum = 0;
      let count = 0;
      processedSelectedTires.forEach((t) => {
        const p = pricingById[t.id];
        if (!p) return;
        const amt = getChequeAmount(p, key);
        if (amt > 0) {
          sum += amt * getQuantity(t.id);
          count++;
        }
      });
      result[key] = { total: sum, count };
    });
    return result;
  }, [availableChequeKeys, processedSelectedTires, pricingById, quantities]);

  const totalCheque10 = useMemo(() => {
    let cuota = 0;
    let total = 0;
    processedSelectedTires.forEach((t) => {
      const plan = pricingById[t.id]?.cheque10;
      if (plan && plan.total > 0) {
        const q = getQuantity(t.id);
        cuota += plan.cuota * q;
        total += plan.total * q;
      }
    });
    return { cuota, total };
  }, [processedSelectedTires, pricingById, quantities]);

  const totalCheque12 = useMemo(() => {
    let cuota = 0;
    let total = 0;
    processedSelectedTires.forEach((t) => {
      const plan = pricingById[t.id]?.cheque12;
      if (plan && plan.total > 0) {
        const q = getQuantity(t.id);
        cuota += plan.cuota * q;
        total += plan.total * q;
      }
    });
    return { cuota, total };
  }, [processedSelectedTires, pricingById, quantities]);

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

  // Format WhatsApp message
  const generatePresupuestoText = () => {
    let text = `🏢 *COTTA NEUMÁTICOS* - *VENTAS POR MAYOR Y MENOR*\n`;
    text += `📍 *Santa Rosa L.P.:* ${COMPANY_INFO.branches.santaRosa.phoneDisplay}\n`;
    text += `📍 *América Bs.As.:* ${COMPANY_INFO.branches.america.phoneDisplay}\n`;
    text += `📸 *Redes:* ${COMPANY_INFO.socialHandle}\n`;
    text += `━━━━━━━━━━━━━━━━━━━━━\n`;
    if (isMayorista) {
      text += `⭐ *LISTA DE PRECIOS MAYORISTA*\n`;
    }
    text += `📄 *PRESUPUESTO DE NEUMÁTICOS*\n`;
    text += `📅 Fecha: *${todayStr}* | Validez: *${validez}*\n`;
    if (clientName.trim()) text += `👤 Cliente: *${clientName.trim()}*\n`;
    if (vehicleInfo.trim()) text += `🚗 Vehículo / Referencia: *${vehicleInfo.trim()}*\n`;
    text += `━━━━━━━━━━━━━━━━━━━━━\n\n`;

    processedSelectedTires.forEach((t, i) => {
      const q = getQuantity(t.id);
      const pricing = pricingById[t.id];
      const subtotalC = (pricing?.contado || t.precioContado) * q;
      const segLabel = pricing?.segment === 'camion' ? ' [CAMIÓN]' : '';
      const specExtras = [t.extendedPrices?.traccion, t.extendedPrices?.tecno].filter(Boolean).join(' · ');

      text += `${i + 1}. *${t.marca.toUpperCase()} ${t.modelo}*${segLabel}\n`;
      text += `   📏 Medida: *${t.dimensiones}* ${t.indice ? `(${t.indice})` : ''}${specExtras ? ` · ${specExtras}` : ''} — [ x${q}u ]\n\n`;

      text += `   ▶ *UNITARIO (x1u):*\n`;
      if (showEfectivo) {
        text += `     • ${isMayorista ? 'Mayorista' : 'Efectivo / Contado'}: *${formatCurrency(pricing?.contado || t.precioContado)}* c/u\n`;
      }
      if (showMenonita && pricing?.menonita1) {
        text += `     • Menonita L1: *${formatCurrency(pricing.menonita1.total)}* c/u\n`;
      }
      if (showMenonita && pricing?.menonita2) {
        text += `     • Menonita L2: *${formatCurrency(pricing.menonita2.total)}* c/u\n`;
      }
      if (showCuotasPampa && !isMayorista) {
        if (pricing?.pampa4) {
          text += `     • Plan Banco Pampa: *4 cuotas de ${formatCurrency(pricing.pampa4.cuota)}* (Total Final: ${formatCurrency(pricing.pampa4.total)})\n`;
        }
        if (pricing?.pampa20) {
          text += `     • Plan Banco Pampa: *20 cuotas de ${formatCurrency(pricing.pampa20.cuota)}* (Total Final: ${formatCurrency(pricing.pampa20.total)})\n`;
        }
      }
      if (showCuotasBNA && !isMayorista && selectedBNACuotas.length > 0 && pricing) {
        const bnaEntries = selectedBNACuotas
          .map((c) => ({ c, plan: pricing.bna[c] }))
          .filter((x) => x.plan && x.plan.total > 0);
        if (bnaEntries.length > 0) {
          const bnaUnitStr = bnaEntries
            .map((b) => `${b.c}x ${formatCurrency(b.plan!.cuota)} (Fin: ${formatCurrency(b.plan!.total)})`)
            .join(' | ');
          text += `     • Banco Nación: *${bnaUnitStr}*\n`;
        }
      }
      if (showCheques && pricing) {
        if (pricing.cheques.length > 0) {
          const chStr = pricing.cheques
            .map((ch) => `${ch.shortLabel} *${formatCurrency(ch.amount)}*`)
            .join(' | ');
          text += `     • Cheques: ${chStr}\n`;
        }
        if (pricing.cheque10) {
          text += `     • 10 Pagos (0/300): *10x ${formatCurrency(pricing.cheque10.cuota)}* (Tot: ${formatCurrency(pricing.cheque10.total)})\n`;
        }
        if (pricing.cheque12) {
          text += `     • 12 Valores: *12x ${formatCurrency(pricing.cheque12.cuota)}* (Tot: ${formatCurrency(pricing.cheque12.total)})\n`;
        }
      }

      if (q > 1) {
        text += `\n   ▶ *TOTAL (x${q}u):*\n`;
        if (showEfectivo) {
          text += `     • Total ${isMayorista ? 'Mayorista' : 'Efectivo'}: *${formatCurrency(subtotalC)}*\n`;
        }
        if (showMenonita && pricing?.menonita1) {
          text += `     • Total Menonita L1: *${formatCurrency(pricing.menonita1.total * q)}*\n`;
        }
        if (showMenonita && pricing?.menonita2) {
          text += `     • Total Menonita L2: *${formatCurrency(pricing.menonita2.total * q)}*\n`;
        }
        if (showCuotasPampa && !isMayorista) {
          if (pricing?.pampa4) {
            text += `     • Total Plan Pampa: *4 cuotas de ${formatCurrency(pricing.pampa4.cuota * q)}* (Total Financiado: ${formatCurrency(pricing.pampa4.total * q)})\n`;
          }
          if (pricing?.pampa20) {
            text += `     • Total Plan Pampa: *20 cuotas de ${formatCurrency(pricing.pampa20.cuota * q)}* (Total Financiado: ${formatCurrency(pricing.pampa20.total * q)})\n`;
          }
        }
        if (showCuotasBNA && !isMayorista && selectedBNACuotas.length > 0 && pricing) {
          const bnaEntries = selectedBNACuotas
            .map((c) => ({ c, plan: pricing.bna[c] }))
            .filter((x) => x.plan && x.plan.total > 0);
          if (bnaEntries.length > 0) {
            const bnaSubStr = bnaEntries
              .map((b) => `${b.c}x ${formatCurrency(b.plan!.cuota * q)} (Fin: ${formatCurrency(b.plan!.total * q)})`)
              .join(' | ');
            text += `     • Total BNA: *${bnaSubStr}*\n`;
          }
        }
        if (showCheques && pricing) {
          if (pricing.cheques.length > 0) {
            const chSubStr = pricing.cheques
              .map((ch) => `${ch.shortLabel} *${formatCurrency(ch.amount * q)}*`)
              .join(' | ');
            text += `     • Total Cheques: ${chSubStr}\n`;
          }
          if (pricing.cheque10) {
            text += `     • Total 10 Pagos (0/300): *10x ${formatCurrency(pricing.cheque10.cuota * q)}* (Tot: ${formatCurrency(pricing.cheque10.total * q)})\n`;
          }
          if (pricing.cheque12) {
            text += `     • Total 12 Valores: *12x ${formatCurrency(pricing.cheque12.cuota * q)}* (Tot: ${formatCurrency(pricing.cheque12.total * q)})\n`;
          }
        }
      }
      text += `\n`;
    });

    text += `━━━━━━━━━━━━━━━━━━━━━\n`;
    text += `*TOTALES PRESUPUESTADOS (${totalUnits} neumáticos):*\n`;
    if (showEfectivo) {
      text += `💰 *Total ${isMayorista ? 'Mayorista Contado' : 'Contado / Efectivo'}:* *${formatCurrency(totalContado)}*\n`;
    }
    if (showMenonita && totalMenonita > 0) {
      text += `🌾 *Total Menonita L1:* *${formatCurrency(totalMenonita)}*\n`;
    }
    if (showMenonita && totalMenonita2 > 0) {
      text += `🌾 *Total Menonita L2:* *${formatCurrency(totalMenonita2)}*\n`;
    }
    if (showCuotasPampa && !isMayorista) {
      if (totalCuota4 > 0) text += `💳 *Total 4 Cuotas Bco. Pampa:* *4x ${formatCurrency(totalCuota4)}* (${formatCurrency(totalFinanciado4)})\n`;
      if (totalCuota20 > 0) text += `💳 *Total 20 Cuotas Bco. Pampa:* *20x ${formatCurrency(totalCuota20)}* (${formatCurrency(totalFinanciado20)})\n`;
    }
    if (showCuotasBNA && !isMayorista && selectedBNACuotas.length > 0) {
      selectedBNACuotas.forEach((c) => {
        const tot = bnaTotals[c];
        if (tot && tot.cuotaTotal > 0) {
          text += `🏦 *Total BNA ${c} Cuotas:* *${c}x ${formatCurrency(tot.cuotaTotal)}* (${formatCurrency(tot.precioTotal)})\n`;
        }
      });
    }
    if (showCheques) {
      availableChequeKeys.forEach((key) => {
        const tot = chequeTotalsByKey[key];
        if (tot && tot.total > 0) {
          text += `📋 *Total ${formatChequeLongLabel(key)}:* *${formatCurrency(tot.total)}*\n`;
        }
      });
      if (totalCheque10.total > 0) {
        text += `📋 *Total 10 Pagos (0/300):* *10x ${formatCurrency(totalCheque10.cuota)}* (${formatCurrency(totalCheque10.total)})\n`;
      }
      if (totalCheque12.total > 0) {
        text += `📋 *Total 12 Valores:* *12x ${formatCurrency(totalCheque12.cuota)}* (${formatCurrency(totalCheque12.total)})\n`;
      }
    }

    text += `\n🔧 *SERVICIO INCLUIDO:* PICOS NUEVOS Y COLOCACION SIN CARGO\n`;
    if (notaAdicional.trim()) {
      text += `📌 *Nota adicional:* ${notaAdicional.trim()}\n`;
    }
    text += `\nPara coordinar turnos o colocación, comunicarse al ${COMPANY_INFO.branches.santaRosa.phoneDisplay} (Santa Rosa) o ${COMPANY_INFO.branches.america.phoneDisplay} (América).`;
    return text;
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(generatePresupuestoText());
      setCopySuccess(true);
      setTimeout(() => setCopySuccess(false), 2500);
    } catch (e) {
      console.error('Error al copiar texto:', e);
    }
  };

  // PDF Export using offscreen clean template (same font scale as PNG, automatic multi-page A4 only in PDF)
  const handleDownloadPdf = async () => {
    if (!printDocRef.current || selectedTires.length === 0) return;
    try {
      setIsGeneratingPdf(true);
      await new Promise((resolve) => setTimeout(resolve, 100));

      const element = printDocRef.current;
      const docRect = element.getBoundingClientRect();
      const docWidth = docRect.width || element.offsetWidth || 760;
      const docHeight = docRect.height || element.offsetHeight || 1075;

      const blockEls = Array.from(
        element.querySelectorAll<HTMLElement>('[data-pdf-block="true"]')
      );
      const blocks = blockEls
        .map((el) => {
          const r = el.getBoundingClientRect();
          return {
            top: Math.max(0, r.top - docRect.top),
            bottom: Math.min(docHeight, r.bottom - docRect.top),
          };
        })
        .filter((b) => b.bottom > b.top)
        .sort((a, b) => a.top - b.top);

      const dataUrl = await toPng(element, {
        cacheBust: true,
        pixelRatio: 3,
        backgroundColor: '#ffffff',
      });

      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4',
      });

      const img = new Image();
      img.src = dataUrl;
      await new Promise((resolve, reject) => {
        img.onload = resolve;
        img.onerror = reject;
      });

      const pageWidth = pdf.internal.pageSize.getWidth(); // 210mm
      const pageHeight = pdf.internal.pageSize.getHeight(); // 297mm
      const marginX = 4; // 202mm printable width
      const marginY = 5; // 287mm printable height
      const printableWidth = pageWidth - marginX * 2;
      const printableHeight = pageHeight - marginY * 2;

      const mmPerDocPx = printableWidth / docWidth;
      const maxSliceDocPx = printableHeight / mmPerDocPx;
      const pxToImgScale = img.width / docWidth;

      if (docHeight <= maxSliceDocPx + 4 || blocks.length === 0) {
        // Fits on a single A4 page at full PNG-equivalent font scale
        const renderHeight = Math.min(printableHeight, docHeight * mmPerDocPx);
        pdf.addImage(dataUrl, 'PNG', marginX, marginY, printableWidth, renderHeight);
      } else {
        // Multi-page A4 slicing between logical blocks so cards & footers never get cut in half
        const slices: Array<{ startY: number; endY: number }> = [];
        let pageStartY = 0;
        let lastIncludedBlock: { top: number; bottom: number } | null = null;

        for (const block of blocks) {
          if (block.bottom - pageStartY <= maxSliceDocPx) {
            lastIncludedBlock = block;
            continue;
          }

          if (lastIncludedBlock && lastIncludedBlock.bottom > pageStartY) {
            const midpoint = Math.round((lastIncludedBlock.bottom + block.top) / 2);
            const cutY = Math.min(midpoint, Math.floor(pageStartY + maxSliceDocPx));
            slices.push({ startY: pageStartY, endY: cutY });
            pageStartY = cutY;
          }

          // Guard if a single block itself is taller than one A4 page
          while (block.bottom - pageStartY > maxSliceDocPx) {
            const cutY = Math.floor(pageStartY + maxSliceDocPx);
            slices.push({ startY: pageStartY, endY: cutY });
            pageStartY = cutY;
          }

          lastIncludedBlock = block;
        }

        if (docHeight > pageStartY + 2) {
          slices.push({ startY: pageStartY, endY: docHeight });
        }

        slices.forEach((slice, idx) => {
          const srcY = Math.max(0, Math.round(slice.startY * pxToImgScale));
          const srcH = Math.max(
            1,
            Math.min(img.height - srcY, Math.round((slice.endY - slice.startY) * pxToImgScale))
          );

          const sliceCanvas = document.createElement('canvas');
          sliceCanvas.width = img.width;
          sliceCanvas.height = srcH;
          const ctx = sliceCanvas.getContext('2d');
          if (ctx) {
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height);
            ctx.drawImage(img, 0, srcY, img.width, srcH, 0, 0, img.width, srcH);
          }

          const sliceDataUrl = sliceCanvas.toDataURL('image/png');
          const sliceMmHeight = Math.min(
            printableHeight,
            (slice.endY - slice.startY) * mmPerDocPx
          );

          if (idx > 0) {
            pdf.addPage();
          }
          pdf.addImage(sliceDataUrl, 'PNG', marginX, marginY, printableWidth, sliceMmHeight);
        });
      }

      const clientPart = clientName.trim()
        ? `_${clientName.trim().replace(/[^a-zA-Z0-9]/g, '_')}`
        : '';
      const mayoristaPart = isMayorista ? '_MAYORISTA' : '';
      const dateStr = new Date().toISOString().slice(0, 10);
      const fileName = `Presupuesto_Cotta${mayoristaPart}${clientPart}_${dateStr}.pdf`;

      pdf.save(fileName);

      window.dispatchEvent(
        new CustomEvent('notify-toast', {
          detail: {
            type: 'success',
            message: '¡Presupuesto descargado con éxito en PDF!',
          },
        })
      );
    } catch (err) {
      console.error('Error generando PDF:', err);
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  // PNG Image Export
  const handleDownloadImage = async () => {
    if (!printDocRef.current || selectedTires.length === 0) return;
    try {
      setIsGeneratingImage(true);
      await new Promise((resolve) => setTimeout(resolve, 100));

      const element = printDocRef.current;
      const dataUrl = await toPng(element, {
        cacheBust: true,
        pixelRatio: 2.5,
        backgroundColor: '#ffffff',
      });

      const link = document.createElement('a');
      const clientPart = clientName.trim()
        ? `_${clientName.trim().replace(/[^a-zA-Z0-9]/g, '_')}`
        : '';
      const mayoristaPart = isMayorista ? '_MAYORISTA' : '';
      const dateStr = new Date().toISOString().slice(0, 10);
      link.download = `Presupuesto_Cotta${mayoristaPart}${clientPart}_${dateStr}.png`;
      link.href = dataUrl;
      link.click();

      window.dispatchEvent(
        new CustomEvent('notify-toast', {
          detail: {
            type: 'success',
            message: '¡Imagen PNG de presupuesto generada con éxito!',
          },
        })
      );
    } catch (err) {
      console.error('Error generando imagen:', err);
    } finally {
      setIsGeneratingImage(false);
    }
  };

  // Documento visual oficial del presupuesto (reutilizable en la vista de edición y en el modal de pantalla final)
  const renderQuotationPreviewDoc = () => (
    <div data-keep-light="true" className="bg-white border-2 border-slate-300 p-4 sm:p-5 shadow-lg overflow-hidden">
      {/* Document Header (Clean & Compact) */}
      <div className="border-b-2 border-slate-300 pb-2 mb-2.5">
        <div className="flex items-center justify-between gap-2">
          <CottaLogo size="sm" variant="dark" showSubtitle={false} />
          
          <div className="text-right">
            <span className={`text-white px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider inline-block ${
              isMayorista ? 'bg-[#b45309]' : 'bg-slate-900'
            }`}>
              {isMayorista ? '★ PRESUPUESTO MAYORISTA ★' : 'PRESUPUESTO OFICIAL'}
            </span>
            <div className="text-[11px] text-[#475569] font-mono mt-0.5">
              Emisión: <strong className="text-[#0f172a]">{todayStr}</strong> &nbsp;|&nbsp; Validez: <strong className="text-slate-900">{validez}</strong>
            </div>
          </div>
        </div>
      </div>

      {/* Partner Brands Strip (between logo header and client bar) */}
      <div className="mb-2.5">
        <CottaBrandStrip theme="light" />
      </div>

      {/* Client Info (Single row bar) */}
      <div className="grid grid-cols-2 gap-2 px-2.5 py-1.5 bg-[#f8fafc] border border-[#cbd5e1] text-xs mb-2.5">
        <div className="truncate">
          <span className="text-[10px] uppercase font-bold text-[#64748b] tracking-wider mr-1.5">Cliente:</span>
          <strong className="text-xs text-[#0f172a]">
            {clientName.trim() ? clientName.trim() : (isMayorista ? 'Cliente Mayorista' : 'Consumidor Final')}
          </strong>
        </div>
        <div className="truncate text-right">
          <span className="text-[10px] uppercase font-bold text-[#64748b] tracking-wider mr-1.5">Vehículo:</span>
          <strong className="text-xs text-[#0f172a]">
            {vehicleInfo.trim() ? vehicleInfo.trim() : 'Uso General / Particular'}
          </strong>
        </div>
      </div>

      {/* Items Cards Preview (Columnar Grid Matching PDF) */}
      <div className="space-y-4 mb-4">
        {processedSelectedTires.map((t, idx) => {
          const q = getQuantity(t.id);
          const pricing = pricingById[t.id];
          const subC = (pricing?.contado || t.precioContado) * q;

          // Dynamic active payment columns that ALWAYS span 100% of the table width to the right margin
          const activeCols: {
            id: string;
            header: string;
            headerBg: string;
            headerColor: string;
            unitNode: React.ReactNode;
            totalNode: React.ReactNode;
          }[] = [];

          if (showEfectivo) {
            activeCols.push({
              id: 'efectivo',
              header: isMayorista ? 'MAYORISTA' : 'CONTADO',
              headerBg: 'bg-[#dcfce7]',
              headerColor: 'text-[#15803d]',
              unitNode: (
                <div className="flex flex-col items-end justify-center w-full">
                  <strong className="text-sm sm:text-base font-black text-[#15803d] font-mono leading-tight">
                    {formatCurrency(pricing?.contado || t.precioContado)}
                  </strong>
                  <span className="text-[10px] text-[#64748b] font-sans font-medium mt-0.5">
                    {isMayorista ? 'unit. mayorista' : 'unit. contado'}
                  </span>
                </div>
              ),
              totalNode: (
                <div className="flex flex-col items-end justify-center w-full">
                  <strong className="text-base sm:text-lg font-black text-[#15803d] font-mono leading-tight">
                    {formatCurrency(subC)}
                  </strong>
                  <span className="text-[10px] text-[#166534] font-sans font-medium mt-0.5">
                    {isMayorista ? 'total mayorista' : 'total contado'}
                  </span>
                </div>
              ),
            });
          }

          if (showMenonita && pricing?.menonita1) {
            activeCols.push({
              id: 'menonita',
              header: 'MENONITA L1',
              headerBg: 'bg-[#fffdf5]',
              headerColor: 'text-[#92400e]',
              unitNode: (
                <div className="flex flex-col items-end justify-center w-full">
                  <strong className="text-sm sm:text-base font-black text-[#b45309] font-mono leading-tight">
                    {formatCurrency(pricing.menonita1.total)}
                  </strong>
                  <span className="text-[10px] text-[#92400e] font-sans font-medium mt-0.5">
                    {pricing.menonita1.source === 'estimate' ? 'est. menonita' : 'unit. menonita'}
                  </span>
                </div>
              ),
              totalNode: (
                <div className="flex flex-col items-end justify-center w-full">
                  <strong className="text-base sm:text-lg font-black text-[#92400e] font-mono leading-tight">
                    {formatCurrency(pricing.menonita1.total * q)}
                  </strong>
                  <span className="text-[10px] text-[#92400e] font-sans font-medium mt-0.5">
                    total menonita
                  </span>
                </div>
              ),
            });
          }

          if (showMenonita && pricing?.menonita2) {
            activeCols.push({
              id: 'menonita2',
              header: 'MENONITA L2',
              headerBg: 'bg-[#fef3c7]',
              headerColor: 'text-[#92400e]',
              unitNode: (
                <div className="flex flex-col items-end justify-center w-full">
                  <strong className="text-sm sm:text-base font-black text-[#b45309] font-mono leading-tight">
                    {formatCurrency(pricing.menonita2.total)}
                  </strong>
                  <span className="text-[10px] text-[#92400e] font-sans font-medium mt-0.5">
                    lista 2
                  </span>
                </div>
              ),
              totalNode: (
                <div className="flex flex-col items-end justify-center w-full">
                  <strong className="text-base sm:text-lg font-black text-[#92400e] font-mono leading-tight">
                    {formatCurrency(pricing.menonita2.total * q)}
                  </strong>
                  <span className="text-[10px] text-[#92400e] font-sans font-medium mt-0.5">
                    total lista 2
                  </span>
                </div>
              ),
            });
          }

          if (showCuotasPampa && !isMayorista && pricing?.pampa4) {
            const p4 = pricing.pampa4;
            activeCols.push({
              id: 'cuota4',
              header: '4 C. PAMPA',
              headerBg: 'bg-[#eff6ff]',
              headerColor: 'text-[#1e40af]',
              unitNode: (
                <div className="flex flex-col items-end justify-center w-full">
                  <span className="text-[9.5px] font-bold text-[#1e40af]/80 uppercase tracking-wide">4 cuotas</span>
                  <strong className="text-sm sm:text-base font-black text-[#1e40af] font-mono leading-tight my-0.5">
                    4× {formatCurrency(p4.cuota)}
                  </strong>
                  <span className="text-[11px] sm:text-xs font-extrabold text-[#1e3a8a] font-mono leading-tight pt-0.5 border-t border-[#93c5fd]/70 w-full text-right">
                    Total: {formatCurrency(p4.total)}
                  </span>
                </div>
              ),
              totalNode: (
                <div className="flex flex-col items-end justify-center w-full">
                  <span className="text-[9.5px] font-bold text-[#1e40af]/80 uppercase tracking-wide">4 cuotas</span>
                  <strong className="text-base sm:text-lg font-black text-[#1e40af] font-mono leading-tight my-0.5">
                    4× {formatCurrency(p4.cuota * q)}
                  </strong>
                  <span className="text-xs font-extrabold text-[#1e3a8a] font-mono leading-tight pt-0.5 border-t border-[#93c5fd]/70 w-full text-right">
                    Total: {formatCurrency(p4.total * q)}
                  </span>
                </div>
              ),
            });
          }

          if (showCuotasPampa && !isMayorista && pricing?.pampa20) {
            const p20 = pricing.pampa20;
            activeCols.push({
              id: 'cuota20',
              header: '20 C. PAMPA',
              headerBg: 'bg-[#ecfdf5]',
              headerColor: 'text-[#065f46]',
              unitNode: (
                <div className="flex flex-col items-end justify-center w-full">
                  <span className="text-[9.5px] font-bold text-[#065f46]/80 uppercase tracking-wide">20 cuotas</span>
                  <strong className="text-sm sm:text-base font-black text-[#065f46] font-mono leading-tight my-0.5">
                    20× {formatCurrency(p20.cuota)}
                  </strong>
                  <span className="text-[11px] sm:text-xs font-extrabold text-[#064e3b] font-mono leading-tight pt-0.5 border-t border-[#6ee7b7]/70 w-full text-right">
                    Total: {formatCurrency(p20.total)}
                  </span>
                </div>
              ),
              totalNode: (
                <div className="flex flex-col items-end justify-center w-full">
                  <span className="text-[9.5px] font-bold text-[#065f46]/80 uppercase tracking-wide">20 cuotas</span>
                  <strong className="text-base sm:text-lg font-black text-[#065f46] font-mono leading-tight my-0.5">
                    20× {formatCurrency(p20.cuota * q)}
                  </strong>
                  <span className="text-xs font-extrabold text-[#064e3b] font-mono leading-tight pt-0.5 border-t border-[#6ee7b7]/70 w-full text-right">
                    Total: {formatCurrency(p20.total * q)}
                  </span>
                </div>
              ),
            });
          }

          if (showCuotasBNA && !isMayorista && selectedBNACuotas.length > 0 && pricing) {
            selectedBNACuotas.forEach((c) => {
              const bnaPlan = pricing.bna[c];
              if (!bnaPlan || bnaPlan.total <= 0) return;
              activeCols.push({
                id: `cuotaBNA-${c}`,
                header: `${c} C. BNA`,
                headerBg: 'bg-[#ecfdf5]',
                headerColor: 'text-[#047857]',
                unitNode: (
                  <div className="flex flex-col items-end justify-center w-full">
                    <span className="text-[9.5px] font-bold text-[#047857]/80 uppercase tracking-wide">
                      {c} cuotas
                    </span>
                    <strong className="text-sm sm:text-base font-black text-[#047857] font-mono leading-tight my-0.5">
                      {c}× {formatCurrency(bnaPlan.cuota)}
                    </strong>
                    <span className="text-[11px] sm:text-xs font-extrabold text-[#064e3b] font-mono leading-tight pt-0.5 border-t border-[#6ee7b7]/70 w-full text-right">
                      Total: {formatCurrency(bnaPlan.total)}
                    </span>
                  </div>
                ),
                totalNode: (
                  <div className="flex flex-col items-end justify-center w-full">
                    <span className="text-[9.5px] font-bold text-[#047857]/80 uppercase tracking-wide">
                      {c} cuotas
                    </span>
                    <strong className="text-base sm:text-lg font-black text-[#047857] font-mono leading-tight my-0.5">
                      {c}× {formatCurrency(bnaPlan.cuota * q)}
                    </strong>
                    <span className="text-xs font-extrabold text-[#064e3b] font-mono leading-tight pt-0.5 border-t border-[#6ee7b7]/70 w-full text-right">
                      Total: {formatCurrency(bnaPlan.total * q)}
                    </span>
                  </div>
                ),
              });
            });
          }

          if (showCheques && pricing && (pricing.cheques.length > 0 || pricing.cheque10 || pricing.cheque12)) {
            const primaryCheques = pricing.cheques.slice(0, 4);
            activeCols.push({
              id: 'cheques',
              header: primaryCheques.length === 1 ? `CHEQUE ${primaryCheques[0].shortLabel.toUpperCase()}` : 'CHEQUES',
              headerBg: 'bg-[#f0f9ff]',
              headerColor: 'text-[#0369a1]',
              unitNode: (
                <div className="flex flex-col items-end justify-center w-full text-right space-y-0.5">
                  {primaryCheques.map((ch) => (
                    <div key={`prev-u-ch-${ch.key}`} className="text-[11px] font-mono leading-tight text-[#0284c7]">
                      <span className="text-[9px] text-[#0369a1] mr-1">{ch.shortLabel}:</span>
                      <strong>{formatCurrency(ch.amount)}</strong>
                    </div>
                  ))}
                  {pricing.cheque10 && (
                    <div className="text-[10.5px] font-mono leading-tight text-[#0369a1]">
                      10p: <strong>10x {formatCurrency(pricing.cheque10.cuota)}</strong>
                    </div>
                  )}
                  {pricing.cheque12 && (
                    <div className="text-[10.5px] font-mono leading-tight text-[#0369a1]">
                      12v: <strong>12x {formatCurrency(pricing.cheque12.cuota)}</strong>
                    </div>
                  )}
                </div>
              ),
              totalNode: (
                <div className="flex flex-col items-end justify-center w-full text-right space-y-0.5">
                  {primaryCheques.map((ch) => (
                    <div key={`prev-t-ch-${ch.key}`} className="text-[11.5px] font-mono leading-tight text-[#0284c7]">
                      <span className="text-[9px] text-[#0369a1] mr-1">{ch.shortLabel}:</span>
                      <strong>{formatCurrency(ch.amount * q)}</strong>
                    </div>
                  ))}
                  {pricing.cheque10 && (
                    <div className="text-[11px] font-mono leading-tight text-[#0369a1]">
                      10p Tot: <strong>{formatCurrency(pricing.cheque10.total * q)}</strong>
                    </div>
                  )}
                  {pricing.cheque12 && (
                    <div className="text-[11px] font-mono leading-tight text-[#0369a1]">
                      12v Tot: <strong>{formatCurrency(pricing.cheque12.total * q)}</strong>
                    </div>
                  )}
                </div>
              ),
            });
          }

          // Fallback if no payment method selected or loaded
          if (activeCols.length === 0) {
            activeCols.push({
              id: 'efectivo',
              header: isMayorista ? 'MAYORISTA' : 'CONTADO',
              headerBg: 'bg-[#f0fdf4]',
              headerColor: 'text-[#15803d]',
              unitNode: (
                <div className="flex flex-col items-end justify-center w-full text-right">
                  <strong className="text-base font-black text-[#15803d] font-mono leading-tight">
                    {formatCurrency(pricing?.contado || t.precioContado)}
                  </strong>
                  <span className="text-[10px] text-[#64748b] font-sans font-medium mt-0.5">
                    {isMayorista ? 'unit. mayorista' : 'unit. contado'}
                  </span>
                </div>
              ),
              totalNode: (
                <div className="flex flex-col items-end justify-center w-full text-right">
                  <strong className="text-lg font-black text-[#15803d] font-mono leading-tight">
                    {formatCurrency(subC)}
                  </strong>
                  <span className="text-[10px] text-[#166534] font-sans font-medium mt-0.5">
                    {isMayorista ? 'total mayorista' : 'total contado'}
                  </span>
                </div>
              ),
            });
          }

          return (
            <div
              key={`preview-card-${t.id}`}
              className="bg-white border border-slate-200 rounded-2xl p-3 sm:p-4 shadow-xs"
            >
              {/* Title & Quantity */}
              <div className="flex items-start justify-between pb-2.5 border-b border-slate-200 mb-2.5">
                <div>
                  <div className="text-sm font-bold text-slate-900 uppercase tracking-wide flex items-center gap-1.5 flex-wrap">
                    <span>#{idx + 1} {t.marca} - {t.modelo}</span>
                    {inferTireSegment(t) === 'camion' && (
                      <span className="px-1.5 py-0.5 rounded-md bg-indigo-50 text-indigo-800 border border-indigo-200 text-[10px] font-bold">Camión</span>
                    )}
                    {t.extendedPrices?.traccion && (
                      <span className="px-1.5 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-slate-700 text-[10px] font-semibold">
                        {t.extendedPrices.traccion}
                      </span>
                    )}
                  </div>
                  <div className="text-lg font-black text-slate-900 font-mono mt-0.5">
                    {t.dimensiones} {t.indice ? `(${t.indice})` : ''}
                  </div>
                </div>
                <div className="text-right">
                  <span className="inline-block bg-slate-900 text-emerald-300 font-mono font-bold text-xs px-2.5 py-1 rounded-lg">
                    ×{q} {q === 1 ? 'un.' : 'un.'}
                  </span>
                </div>
              </div>

              {/* Columnar Pricing Layout - Fully Aligned HTML Table */}
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table
                  className="w-full border-collapse text-xs"
                  style={{ minWidth: `${Math.max(480, 160 + activeCols.length * 130)}px` }}
                >
                  <thead>
                    <tr className="border-b-2 border-slate-300 bg-[#f3f4f6]">
                      <th className="w-[160px] sm:w-[180px] py-2 px-2.5 text-left font-black text-[11px] text-[#111827] uppercase tracking-wider border-r-2 border-slate-300 bg-[#e5e7eb]">
                        CONCEPTO
                      </th>
                      {activeCols.map((col, cIdx) => (
                        <th
                          key={`prev-h-${col.id}`}
                          className={`py-2 px-2.5 text-right font-black text-[11px] uppercase tracking-wider ${col.headerBg} ${col.headerColor} ${
                            cIdx < activeCols.length - 1 ? 'border-r-2 border-slate-300' : ''
                          }`}
                        >
                          {col.header}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    <tr className={`${q > 1 ? 'border-b-2 border-slate-300 ' : ''}bg-white`}>
                      <td className="w-[160px] sm:w-[180px] py-2.5 px-2.5 text-left border-r-2 border-slate-300 bg-[#f9fafb]">
                        <span className="text-[10px] uppercase font-bold text-[#64748b] block">UNITARIO</span>
                        <strong className="text-xs font-mono text-[#0f172a]">1 unidad (x1u)</strong>
                      </td>
                      {activeCols.map((col, cIdx) => (
                        <td
                          key={`prev-u-${col.id}`}
                          className={`py-2 px-2.5 text-right ${
                            cIdx < activeCols.length - 1 ? 'border-r-2 border-slate-300' : ''
                          }`}
                        >
                          {col.unitNode}
                        </td>
                      ))}
                    </tr>
                    {q > 1 && (
                      <tr className="bg-[#f0fdf4]">
                        <td className="w-[160px] sm:w-[180px] py-2.5 px-2.5 text-left border-r-2 border-slate-300 bg-[#dcfce7]">
                          <span className="text-[10px] uppercase font-black text-[#166534] block">TOTAL</span>
                          <strong className="text-xs font-mono text-slate-900">Total x{q}u</strong>
                        </td>
                        {activeCols.map((col, cIdx) => (
                          <td
                            key={`prev-t-${col.id}`}
                            className={`py-2 px-2.5 text-right ${
                              cIdx < activeCols.length - 1 ? 'border-r-2 border-slate-300' : ''
                            }`}
                          >
                            {col.totalNode}
                          </td>
                        ))}
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })}
      </div>

      {/* Total Section (Combined) */}
      {showBottomTotal && (
        <div className="bg-slate-900 text-white p-3.5 border-2 border-slate-300 mb-3">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
            <div>
              <div className="text-[10px] uppercase font-bold tracking-widest text-[#86efac]">
                COTIZACIÓN TOTAL ({totalUnits} NEUMÁTICOS)
              </div>
              <div className="text-xs text-[#bbf7d0]">
                {processedSelectedTires.length} modelos cotizados
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2">
              {showEfectivo && (
                <div className="px-3 py-1 bg-white text-slate-900 text-right shadow-sm">
                  <span className="text-[10px] uppercase font-black text-[#15803d] block leading-none">
                    {isMayorista ? 'Total Mayorista' : 'Total Contado'}
                  </span>
                  <strong className="text-base font-mono font-black text-[#15803d]">
                    {formatCurrency(totalContado)}
                  </strong>
                </div>
              )}

              {showMenonita && totalMenonita > 0 && (
                <div className="px-2.5 py-1 bg-[#fffdf5] border border-[#d97706] text-right">
                  <span className="text-[10px] uppercase font-bold text-[#b45309] block leading-none">
                    Menonita L1
                  </span>
                  <strong className="text-xs font-mono font-black text-[#92400e]">
                    {formatCurrency(totalMenonita)}
                  </strong>
                </div>
              )}

              {showMenonita && totalMenonita2 > 0 && (
                <div className="px-2.5 py-1 bg-[#fef3c7] border border-[#d97706] text-right">
                  <span className="text-[10px] uppercase font-bold text-[#92400e] block leading-none">
                    Menonita L2
                  </span>
                  <strong className="text-xs font-mono font-black text-[#92400e]">
                    {formatCurrency(totalMenonita2)}
                  </strong>
                </div>
              )}

              {showCuotasPampa && !isMayorista && totalCuota4 > 0 && (
                <div className="px-2.5 py-1 bg-white border border-[#2563eb] text-right">
                  <span className="text-[9.5px] uppercase font-bold text-[#2563eb] block leading-none">
                    4 Cuotas Pampa
                  </span>
                  <strong className="text-sm font-mono font-black text-[#1e40af] block leading-tight mt-0.5">
                    4× {formatCurrency(totalCuota4)}
                  </strong>
                  <strong className="text-xs font-mono font-extrabold text-[#1e3a8a] block leading-tight mt-0.5 pt-0.5 border-t border-[#93c5fd]/70">
                    Total: {formatCurrency(totalFinanciado4)}
                  </strong>
                </div>
              )}

              {showCuotasPampa && !isMayorista && totalCuota20 > 0 && (
                <div className="px-2.5 py-1 bg-white border border-[#059669] text-right">
                  <span className="text-[9.5px] uppercase font-bold text-[#059669] block leading-none">
                    20 Cuotas Pampa
                  </span>
                  <strong className="text-sm font-mono font-black text-[#065f46] block leading-tight mt-0.5">
                    20× {formatCurrency(totalCuota20)}
                  </strong>
                  <strong className="text-xs font-mono font-extrabold text-[#064e3b] block leading-tight mt-0.5 pt-0.5 border-t border-[#6ee7b7]/70">
                    Total: {formatCurrency(totalFinanciado20)}
                  </strong>
                </div>
              )}

              {showCuotasBNA && !isMayorista && selectedBNACuotas.map((c) => {
                const tot = bnaTotals[c];
                if (!tot || tot.cuotaTotal <= 0) return null;
                return (
                  <div key={`tot-prev-bna-${c}`} className="px-2.5 py-1 bg-[#ecfdf5] border border-[#059669] text-right">
                    <span className="text-[9.5px] uppercase font-bold text-[#047857] block leading-none">
                      {c} Cuotas BNA
                    </span>
                    <strong className="text-sm font-mono font-black text-[#047857] block leading-tight mt-0.5">
                      {c}× {formatCurrency(tot.cuotaTotal)}
                    </strong>
                    <strong className="text-xs font-mono font-extrabold text-[#064e3b] block leading-tight mt-0.5 pt-0.5 border-t border-[#6ee7b7]/70">
                      Total: {formatCurrency(tot.precioTotal)}
                    </strong>
                  </div>
                );
              })}

              {showCheques && availableChequeKeys.slice(0, 3).map((key) => {
                const tot = chequeTotalsByKey[key];
                if (!tot || tot.total <= 0) return null;
                return (
                  <div key={`tot-prev-ch-${key}`} className="px-2.5 py-1 bg-[#f0f9ff] border border-[#0284c7] text-right">
                    <span className="text-[10px] uppercase font-bold text-[#0369a1] block leading-none">
                      {formatChequeLongLabel(key)}
                    </span>
                    <strong className="text-xs font-mono font-black text-[#0284c7] block">
                      Total {formatCurrency(tot.total)}
                    </strong>
                  </div>
                );
              })}

              {showCheques && totalCheque10.total > 0 && (
                <div className="px-2.5 py-1 bg-[#f0f9ff] border border-[#0284c7] text-right">
                  <span className="text-[10px] uppercase font-bold text-[#0369a1] block leading-none">
                    10 Pagos (0/300)
                  </span>
                  <strong className="text-xs font-mono font-black text-[#0284c7] block">
                    10x {formatCurrency(totalCheque10.cuota)} · {formatCurrency(totalCheque10.total)}
                  </strong>
                </div>
              )}

              {showCheques && totalCheque12.total > 0 && (
                <div className="px-2.5 py-1 bg-[#f0f9ff] border border-[#0284c7] text-right">
                  <span className="text-[10px] uppercase font-bold text-[#0369a1] block leading-none">
                    12 Valores
                  </span>
                  <strong className="text-xs font-mono font-black text-[#0284c7] block">
                    12x {formatCurrency(totalCheque12.cuota)} · {formatCurrency(totalCheque12.total)}
                  </strong>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Banner Oficial Centrado: PICOS NUEVOS Y COLOCACION SIN CARGO */}
      <div className="bg-slate-900 text-white p-2.5 border-2 border-slate-300 text-center mb-3 shadow-xs">
        <div className="flex items-center justify-center gap-2">
          <span className="text-[#4ade80] text-sm font-black">✓</span>
          <span className="font-black text-xs sm:text-sm uppercase tracking-wider font-mono text-[#86efac]">
            PICOS NUEVOS Y COLOCACION SIN CARGO
          </span>
          <span className="text-[#4ade80] text-sm font-black">✓</span>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-3 sm:gap-6 text-[10px] text-gray-200 mt-1.5 border-t border-[#2d5231] pt-1">
          <span>• Calidad verificada y respaldo COTTA</span>
          <span>• Precios finales con IVA incluido</span>
          <span>• Colocación en taller autorizado</span>
        </div>
      </div>

      {/* Footnote (Solo si se ingresa una nota personalizada para el cliente) */}
      {notaAdicional.trim() && (
        <div className="text-xs bg-[#fefce8] border border-[#fef08a] p-2 text-[#713f12] mb-2.5 text-center">
          <strong className="text-[#854d0e] uppercase">Nota adicional:</strong> {notaAdicional.trim()}
        </div>
      )}

      {renderInstagramQrFooter(true)}
    </div>
  );

  return (
    <>
      {/* Off-screen Formal Quotation Document strictly formatted for high-res PDF and PNG exports */}
      <div className="fixed -left-[9999px] top-0 pointer-events-none opacity-0" aria-hidden="true">
        {(() => {
          return (
            <div
              ref={printDocRef}
              data-keep-light="true"
              className="w-[760px] bg-white text-[#111827] font-sans flex flex-col justify-between box-border px-4 py-4"
              style={{ minHeight: '1075px', width: '760px' }}
            >
              {/* TOP SECTION: Header, Brands & Client Info */}
              <div>
                <div data-pdf-block="true">
                  {/* 1. Header */}
                  <div className="border-b-2 border-slate-300 pb-2 mb-2 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-3 min-w-0">
                      <CottaLogo size="sm" variant="dark" showSubtitle={false} />
                      <div className="text-[11px] font-semibold text-[#4b5563] whitespace-nowrap">
                        Santa Rosa: <strong className="text-[#111827]">{COMPANY_INFO.branches.santaRosa.phoneDisplay}</strong> &nbsp;•&nbsp; América: <strong className="text-[#111827]">{COMPANY_INFO.branches.america.phoneDisplay}</strong>
                      </div>
                    </div>
                    
                    <div className="text-right shrink-0">
                      <div className={`px-2.5 py-0.5 text-[11px] font-black uppercase tracking-wider text-white inline-block ${
                        isMayorista ? 'bg-[#b45309]' : 'bg-slate-900'
                      }`}>
                        {isMayorista ? '★ PRESUPUESTO MAYORISTA ★' : 'PRESUPUESTO OFICIAL'}
                      </div>
                      <div className="text-[11px] text-[#4b5563] mt-0.5">
                        Fecha: <strong className="text-[#111827]">{todayStr}</strong> &nbsp;|&nbsp; Validez: <strong className="text-slate-900 font-bold">{validez}</strong>
                      </div>
                    </div>
                  </div>

                  {/* Partner Brands Strip (between logo header and client bar) */}
                  <div className="mb-2">
                    <CottaBrandStrip theme="light" />
                  </div>

                  {/* 2. Client & Vehicle Bar (Single clean row, minimal height) */}
                  <div className="flex items-center justify-between bg-[#f3f4f6] px-3.5 py-1.5 mb-3 border-l-4 border-slate-300 text-sm">
                    <div className="truncate flex items-baseline gap-2">
                      <span className="text-xs uppercase font-bold text-[#6b7280] tracking-wider">Cliente:</span>
                      <strong className="text-sm font-black text-[#111827] truncate">
                        {clientName.trim() ? clientName.trim() : (isMayorista ? 'Cliente Mayorista' : 'Consumidor Final')}
                      </strong>
                    </div>
                    <div className="truncate flex items-baseline gap-2 text-right">
                      <span className="text-xs uppercase font-bold text-[#6b7280] tracking-wider">Vehículo:</span>
                      <strong className="text-sm font-black text-[#111827] truncate">
                        {vehicleInfo.trim() ? vehicleInfo.trim() : 'Uso General / Particular'}
                      </strong>
                    </div>
                  </div>
                </div>

                {/* 3. Items Breakdown: Readable Card Layout (PNG single image / multi-page A4 PDF) */}
                {(() => {
                  const numTires = processedSelectedTires.length;
                  const isCompactA4 = numTires >= 3;

                  return (
                    <div className={isCompactA4 ? 'space-y-2.5' : 'space-y-4'}>
                      {processedSelectedTires.map((t, idx) => {
                        const qty = getQuantity(t.id);
                        const pricing = pricingById[t.id];
                        const unitContado = pricing?.contado || t.precioContado;
                        const subContado = unitContado * qty;

                        const printActiveCols: {
                          id: string;
                          header: string;
                          headerBg: string;
                          headerColor: string;
                          unitNode: React.ReactNode;
                          totalNode: React.ReactNode;
                        }[] = [];

                        const totalActiveColsEstimate =
                          (showEfectivo ? 1 : 0) +
                          (showMenonita && pricing?.menonita1 ? 1 : 0) +
                          (showMenonita && pricing?.menonita2 ? 1 : 0) +
                          (showCuotasPampa && !isMayorista && pricing?.pampa4 ? 1 : 0) +
                          (showCuotasPampa && !isMayorista && pricing?.pampa20 ? 1 : 0) +
                          (showCuotasBNA && !isMayorista ? selectedBNACuotas.filter((c) => pricing?.bna[c]).length : 0) +
                          (showCheques && pricing && (pricing.cheques.length > 0 || pricing.cheque10 || pricing.cheque12) ? 1 : 0);

                        const isDenseCols = totalActiveColsEstimate >= 7;
                        const isMediumCols = totalActiveColsEstimate >= 5;

                        const unitFontSize = isDenseCols
                          ? 'text-sm'
                          : isMediumCols
                          ? 'text-base'
                          : isCompactA4
                          ? 'text-xl'
                          : 'text-2xl';

                        const totalFontSize = isDenseCols
                          ? 'text-base'
                          : isMediumCols
                          ? 'text-lg'
                          : isCompactA4
                          ? 'text-2xl'
                          : 'text-3xl';

                        const cuotaUnitFontSize = isDenseCols
                          ? 'text-xs'
                          : isMediumCols
                          ? 'text-sm'
                          : isCompactA4
                          ? 'text-base'
                          : 'text-lg';

                        const cuotaTotalFontSize = isDenseCols
                          ? 'text-sm'
                          : isMediumCols
                          ? 'text-base'
                          : isCompactA4
                          ? 'text-lg'
                          : 'text-xl';

                        const cuotaFinalFontSize = isDenseCols
                          ? 'text-[10.5px]'
                          : isMediumCols
                          ? 'text-[11px]'
                          : isCompactA4
                          ? 'text-xs'
                          : 'text-[13px]';

                        if (showEfectivo) {
                          printActiveCols.push({
                            id: 'efectivo',
                            header: isMayorista ? 'MAYORISTA' : 'CONTADO',
                            headerBg: 'bg-[#dcfce7]',
                            headerColor: 'text-[#15803d]',
                            unitNode: (
                              <div className="flex flex-col items-end justify-center w-full text-right leading-tight">
                                <strong className={`${unitFontSize} font-black text-[#15803d] font-mono block leading-tight`}>
                                  {formatCurrency(unitContado)}
                                </strong>
                                <span className="text-[10px] text-[#4b5563] font-sans font-bold mt-0.5">
                                  {isMayorista ? 'unit. mayorista' : 'unitario contado'}
                                </span>
                              </div>
                            ),
                            totalNode: (
                              <div className="flex flex-col items-end justify-center w-full text-right leading-tight">
                                <strong className={`${totalFontSize} font-black text-[#15803d] font-mono block leading-tight`}>
                                  {formatCurrency(subContado)}
                                </strong>
                                <span className="text-[10px] text-[#166534] font-sans font-bold mt-0.5">
                                  {isMayorista ? 'total mayorista' : 'total contado'}
                                </span>
                              </div>
                            ),
                          });
                        }

                        if (showMenonita && pricing?.menonita1) {
                          const unitMen = pricing.menonita1.total;
                          printActiveCols.push({
                            id: 'menonita',
                            header: 'MENONITA L1',
                            headerBg: 'bg-[#fffdf5]',
                            headerColor: 'text-[#92400e]',
                            unitNode: (
                              <div className="flex flex-col items-end justify-center w-full text-right leading-tight">
                                <strong className={`${isDenseCols ? 'text-xs' : unitFontSize} font-black text-[#b45309] font-mono block leading-tight`}>
                                  {formatCurrency(unitMen)}
                                </strong>
                                <span className="text-[10px] text-[#92400e] font-sans font-bold mt-0.5">
                                  unit. menonita
                                </span>
                              </div>
                            ),
                            totalNode: (
                              <div className="flex flex-col items-end justify-center w-full text-right leading-tight">
                                <strong className={`${isDenseCols ? 'text-sm' : totalFontSize} font-black text-[#92400e] font-mono block leading-tight`}>
                                  {formatCurrency(unitMen * qty)}
                                </strong>
                                <span className="text-[10px] text-[#92400e] font-sans font-bold mt-0.5">
                                  total menonita
                                </span>
                              </div>
                            ),
                          });
                        }

                        if (showMenonita && pricing?.menonita2) {
                          const unitMen2 = pricing.menonita2.total;
                          printActiveCols.push({
                            id: 'menonita2',
                            header: 'MENONITA L2',
                            headerBg: 'bg-[#fef3c7]',
                            headerColor: 'text-[#92400e]',
                            unitNode: (
                              <div className="flex flex-col items-end justify-center w-full text-right leading-tight">
                                <strong className={`${isDenseCols ? 'text-xs' : unitFontSize} font-black text-[#b45309] font-mono block leading-tight`}>
                                  {formatCurrency(unitMen2)}
                                </strong>
                                <span className="text-[10px] text-[#92400e] font-sans font-bold mt-0.5">
                                  lista 2
                                </span>
                              </div>
                            ),
                            totalNode: (
                              <div className="flex flex-col items-end justify-center w-full text-right leading-tight">
                                <strong className={`${isDenseCols ? 'text-sm' : totalFontSize} font-black text-[#92400e] font-mono block leading-tight`}>
                                  {formatCurrency(unitMen2 * qty)}
                                </strong>
                                <span className="text-[10px] text-[#92400e] font-sans font-bold mt-0.5">
                                  total lista 2
                                </span>
                              </div>
                            ),
                          });
                        }

                        if (showCuotasPampa && !isMayorista && pricing?.pampa4) {
                          const p4 = pricing.pampa4;
                          printActiveCols.push({
                            id: 'cuota4',
                            header: '4 C. PAMPA',
                            headerBg: 'bg-[#dbeafe]',
                            headerColor: 'text-[#1e40af]',
                            unitNode: (
                              <div className="flex flex-col items-end justify-center w-full text-right leading-tight">
                                <span className="text-[9px] font-bold text-[#1e40af]/80 uppercase tracking-wide">4 cuotas</span>
                                <strong className={`${cuotaUnitFontSize} font-black text-[#1e40af] font-mono leading-tight my-0.5`}>
                                  4× {formatCurrency(p4.cuota)}
                                </strong>
                                <span className={`${cuotaFinalFontSize} font-extrabold text-[#1e3a8a] font-mono leading-tight pt-0.5 border-t border-[#93c5fd]/70 w-full text-right`}>
                                  Total: {formatCurrency(p4.total)}
                                </span>
                              </div>
                            ),
                            totalNode: (
                              <div className="flex flex-col items-end justify-center w-full text-right leading-tight">
                                <span className="text-[9px] font-bold text-[#1e40af]/80 uppercase tracking-wide">4 cuotas</span>
                                <strong className={`${cuotaTotalFontSize} font-black text-[#1e40af] font-mono leading-tight my-0.5`}>
                                  4× {formatCurrency(p4.cuota * qty)}
                                </strong>
                                <span className={`${cuotaFinalFontSize} font-extrabold text-[#1e3a8a] font-mono leading-tight pt-0.5 border-t border-[#93c5fd]/70 w-full text-right`}>
                                  Total: {formatCurrency(p4.total * qty)}
                                </span>
                              </div>
                            ),
                          });
                        }

                        if (showCuotasPampa && !isMayorista && pricing?.pampa20) {
                          const p20 = pricing.pampa20;
                          printActiveCols.push({
                            id: 'cuota20',
                            header: '20 C. PAMPA',
                            headerBg: 'bg-[#ecfdf5]',
                            headerColor: 'text-[#065f46]',
                            unitNode: (
                              <div className="flex flex-col items-end justify-center w-full text-right leading-tight">
                                <span className="text-[9px] font-bold text-[#065f46]/80 uppercase tracking-wide">20 cuotas</span>
                                <strong className={`${cuotaUnitFontSize} font-black text-[#065f46] font-mono leading-tight my-0.5`}>
                                  20× {formatCurrency(p20.cuota)}
                                </strong>
                                <span className={`${cuotaFinalFontSize} font-extrabold text-[#064e3b] font-mono leading-tight pt-0.5 border-t border-[#6ee7b7]/70 w-full text-right`}>
                                  Total: {formatCurrency(p20.total)}
                                </span>
                              </div>
                            ),
                            totalNode: (
                              <div className="flex flex-col items-end justify-center w-full text-right leading-tight">
                                <span className="text-[9px] font-bold text-[#065f46]/80 uppercase tracking-wide">20 cuotas</span>
                                <strong className={`${cuotaTotalFontSize} font-black text-[#065f46] font-mono leading-tight my-0.5`}>
                                  20× {formatCurrency(p20.cuota * qty)}
                                </strong>
                                <span className={`${cuotaFinalFontSize} font-extrabold text-[#064e3b] font-mono leading-tight pt-0.5 border-t border-[#6ee7b7]/70 w-full text-right`}>
                                  Total: {formatCurrency(p20.total * qty)}
                                </span>
                              </div>
                            ),
                          });
                        }

                        if (showCuotasBNA && !isMayorista && selectedBNACuotas.length > 0 && pricing) {
                          selectedBNACuotas.forEach((c) => {
                            const bnaPlan = pricing.bna[c];
                            if (!bnaPlan || bnaPlan.total <= 0) return;
                            printActiveCols.push({
                              id: `cuotaBNA-${c}`,
                              header: `${c} C. BNA`,
                              headerBg: 'bg-[#ecfdf5]',
                              headerColor: 'text-[#047857]',
                              unitNode: (
                                <div className="flex flex-col items-end justify-center w-full text-right leading-tight">
                                  <span className="text-[9px] font-bold text-[#047857]/80 uppercase tracking-wide">
                                    {c} cuotas
                                  </span>
                                  <strong className={`${cuotaUnitFontSize} font-black text-[#047857] font-mono leading-tight my-0.5`}>
                                    {c}× {formatCurrency(bnaPlan.cuota)}
                                  </strong>
                                  <span className={`${cuotaFinalFontSize} font-extrabold text-[#064e3b] font-mono leading-tight pt-0.5 border-t border-[#6ee7b7]/70 w-full text-right`}>
                                    Total: {formatCurrency(bnaPlan.total)}
                                  </span>
                                </div>
                              ),
                              totalNode: (
                                <div className="flex flex-col items-end justify-center w-full text-right leading-tight">
                                  <span className="text-[9px] font-bold text-[#047857]/80 uppercase tracking-wide">
                                    {c} cuotas
                                  </span>
                                  <strong className={`${cuotaTotalFontSize} font-black text-[#047857] font-mono leading-tight my-0.5`}>
                                    {c}× {formatCurrency(bnaPlan.cuota * qty)}
                                  </strong>
                                  <span className={`${cuotaFinalFontSize} font-extrabold text-[#064e3b] font-mono leading-tight pt-0.5 border-t border-[#6ee7b7]/70 w-full text-right`}>
                                    Total: {formatCurrency(bnaPlan.total * qty)}
                                  </span>
                                </div>
                              ),
                            });
                          });
                        }

                        if (showCheques && pricing && (pricing.cheques.length > 0 || pricing.cheque10 || pricing.cheque12)) {
                          const chs = pricing.cheques.slice(0, 4);
                          printActiveCols.push({
                            id: 'cheques',
                            header: chs.length === 1 ? `CHEQUE ${chs[0].shortLabel.toUpperCase()}` : 'CHEQUES',
                            headerBg: 'bg-[#f0f9ff]',
                            headerColor: 'text-[#0369a1]',
                            unitNode: (
                              <div className="flex flex-col items-end justify-center w-full text-right leading-tight space-y-0.5">
                                {chs.map((ch) => (
                                  <div key={`p-u-${ch.key}`} className="font-mono text-xs font-black text-[#0284c7]">
                                    <span className="text-[10px] text-[#0369a1] mr-1">{ch.shortLabel}:</span>
                                    {formatCurrency(ch.amount)}
                                  </div>
                                ))}
                                {pricing.cheque10 && (
                                  <div className="font-mono text-xs font-black text-[#0284c7]">
                                    10p: 10x {formatCurrency(pricing.cheque10.cuota)}
                                  </div>
                                )}
                                {pricing.cheque12 && (
                                  <div className="font-mono text-xs font-black text-[#0284c7]">
                                    12v: 12x {formatCurrency(pricing.cheque12.cuota)}
                                  </div>
                                )}
                              </div>
                            ),
                            totalNode: (
                              <div className="flex flex-col items-end justify-center w-full text-right leading-tight space-y-0.5">
                                {chs.map((ch) => (
                                  <div key={`p-t-${ch.key}`} className="font-mono text-xs font-black text-[#0284c7]">
                                    <span className="text-[10px] text-[#0369a1] mr-1">{ch.shortLabel}:</span>
                                    {formatCurrency(ch.amount * qty)}
                                  </div>
                                ))}
                                {pricing.cheque10 && (
                                  <div className="font-mono text-xs font-black text-[#0284c7]">
                                    10p Tot: {formatCurrency(pricing.cheque10.total * qty)}
                                  </div>
                                )}
                                {pricing.cheque12 && (
                                  <div className="font-mono text-xs font-black text-[#0284c7]">
                                    12v Tot: {formatCurrency(pricing.cheque12.total * qty)}
                                  </div>
                                )}
                              </div>
                            ),
                          });
                        }

                        if (printActiveCols.length === 0) {
                          printActiveCols.push({
                            id: 'efectivo',
                            header: isMayorista ? 'MAYORISTA' : 'CONTADO',
                            headerBg: 'bg-[#dcfce7]',
                            headerColor: 'text-[#15803d]',
                            unitNode: (
                              <div className="flex flex-col items-end justify-center w-full text-right leading-tight">
                                <strong className="text-xl font-black text-[#15803d] font-mono block leading-tight">
                                  {formatCurrency(unitContado)}
                                </strong>
                                <span className="text-[10px] text-[#4b5563] font-sans font-bold mt-0.5">
                                  {isMayorista ? 'unit. mayorista' : 'unitario'}
                                </span>
                              </div>
                            ),
                            totalNode: (
                              <div className="flex flex-col items-end justify-center w-full text-right leading-tight">
                                <strong className="text-2xl font-black text-[#15803d] font-mono block leading-tight">
                                  {formatCurrency(subContado)}
                                </strong>
                                <span className="text-[10px] text-[#166534] font-sans font-bold mt-0.5">
                                  {isMayorista ? 'total mayorista' : 'total'}
                                </span>
                              </div>
                            ),
                          });
                        }

                        return (
                          <div
                            key={`print-card-${t.id}`}
                            data-pdf-block="true"
                            className={`bg-white border-2 border-slate-300 ${isCompactA4 ? 'p-2.5' : 'p-3'} shadow-xs`}
                          >
                            {/* Title & Quantity Line */}
                            <div className={`flex items-center justify-between gap-2 pb-1.5 border-b-2 border-slate-300 ${isCompactA4 ? 'mb-1.5' : 'mb-2'}`}>
                              <div className="flex items-baseline gap-2 flex-wrap min-w-0">
                                <span className={`${isCompactA4 ? 'text-base' : 'text-lg'} font-black text-[#111827] uppercase tracking-wide`}>
                                  #{idx + 1} {t.marca} - {t.modelo}
                                </span>
                                <span className={`${isCompactA4 ? 'text-lg' : 'text-xl'} font-black text-slate-900 font-mono`}>
                                  {t.dimensiones} {t.indice ? `(${t.indice})` : ''}
                                </span>
                              </div>
                              <div className="text-right shrink-0">
                                <span className={`inline-block bg-slate-900 text-[#4ade80] font-mono font-black ${isCompactA4 ? 'text-sm px-2.5 py-0.5' : 'text-base px-3 py-0.5'} border border-slate-300`}>
                                  ×{qty} {qty === 1 ? 'UNIDAD' : 'UNIDADES'}
                                </span>
                              </div>
                            </div>

                            {/* Columnar Pricing Structure - Real Table */}
                            <div className="overflow-hidden border-2 border-slate-300">
                              <table className="w-full table-fixed border-collapse">
                                <colgroup>
                                  <col style={{ width: printActiveCols.length >= 6 ? '130px' : isCompactA4 ? '145px' : '160px' }} />
                                  {printActiveCols.map((c) => (
                                    <col key={`col-${c.id}`} />
                                  ))}
                                </colgroup>
                                <thead>
                                  <tr className="bg-[#e5e7eb] border-b-2 border-slate-300 font-black text-xs uppercase tracking-wider text-[#111827]">
                                    <th className="py-2 px-3 text-left border-r-2 border-slate-300 bg-[#f3f4f6]">
                                      CONCEPTO / CANT.
                                    </th>
                                    {printActiveCols.map((col, cIdx) => (
                                      <th
                                        key={`print-h-${col.id}`}
                                        className={`py-2 px-2 text-right ${col.headerBg} ${col.headerColor} font-black ${
                                          cIdx < printActiveCols.length - 1 ? 'border-r-2 border-slate-300' : ''
                                        }`}
                                      >
                                        {col.header}
                                      </th>
                                    ))}
                                  </tr>
                                </thead>
                                <tbody>
                                  <tr className={`${qty > 1 ? 'border-b-2 border-slate-300 ' : ''}bg-[#ffffff]`}>
                                    <td className={`${isCompactA4 ? 'py-1.5 px-3' : 'py-2.5 px-3.5'} text-left border-r-2 border-slate-300 bg-[#f9fafb]`}>
                                      <span className="text-[11px] uppercase font-black text-[#4b5563] block">
                                        PRECIO UNITARIO
                                      </span>
                                      <strong className="text-sm font-black text-[#111827] font-mono">
                                        Por 1 unidad (x1u)
                                      </strong>
                                    </td>
                                    {printActiveCols.map((col, cIdx) => (
                                      <td
                                        key={`print-u-${col.id}`}
                                        className={`${isCompactA4 ? 'py-1.5 px-2' : 'py-2 px-3'} text-right ${
                                          cIdx < printActiveCols.length - 1 ? 'border-r-2 border-slate-300' : ''
                                        }`}
                                      >
                                        {col.unitNode}
                                      </td>
                                    ))}
                                  </tr>
                                  {qty > 1 && (
                                    <tr className="bg-[#f0fdf4]">
                                      <td className={`${isCompactA4 ? 'py-1.5 px-3' : 'py-2.5 px-3.5'} text-left border-r-2 border-slate-300 bg-[#dcfce7]`}>
                                        <span className="text-[11px] uppercase font-black text-[#166534] block">
                                          TOTAL SELECCIONADO
                                        </span>
                                        <strong className="text-sm font-black text-slate-900 font-mono">
                                          Por {qty} unidades (x{qty}u)
                                        </strong>
                                      </td>
                                      {printActiveCols.map((col, cIdx) => (
                                        <td
                                          key={`print-t-${col.id}`}
                                          className={`${isCompactA4 ? 'py-1.5 px-2' : 'py-2 px-3'} text-right ${
                                            cIdx < printActiveCols.length - 1 ? 'border-r-2 border-slate-300' : ''
                                          }`}
                                        >
                                          {col.totalNode}
                                        </td>
                                      ))}
                                    </tr>
                                  )}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}
              </div>

              {/* BOTTOM SECTION: Grand Summary in ONE SINGLE ROW & Inclusions */}
              <div className="border-t-2 border-slate-300 mt-4 pt-2">
                {showBottomTotal && (
                  <div data-pdf-block="true" className="bg-[#f8fafc] border-2 border-slate-300 p-2.5 mb-2">
                    {/* Single Row Consolidated Totals */}
                    <div className="flex items-center justify-between gap-3">
                      <div className="text-xs uppercase font-black text-slate-900 tracking-wider shrink-0">
                        ★ RESUMEN GENERAL ({totalUnits} {totalUnits === 1 ? 'UNIDAD' : 'UNIDADES'}) ★
                      </div>

                      <div className="flex items-center justify-end gap-3 flex-1 flex-wrap">
                        {showEfectivo && (
                          <div className="px-3 py-1 bg-white border-2 border-[#15803d] text-right">
                            <span className="text-[10px] uppercase font-bold text-[#15803d] block leading-none">
                              {isMayorista ? 'Mayorista' : 'Contado'}
                            </span>
                            <strong className="text-xl font-mono font-black text-[#14532d]">
                              {formatCurrency(totalContado)}
                            </strong>
                          </div>
                        )}

                        {showMenonita && totalMenonita > 0 && (
                          <div className="px-3 py-1 bg-[#fffdf5] border-2 border-[#d97706] text-right">
                            <span className="text-[10px] uppercase font-bold text-[#b45309] block leading-none">
                              Menonita L1
                            </span>
                            <strong className="text-lg font-mono font-black text-[#92400e]">
                              {formatCurrency(totalMenonita)}
                            </strong>
                          </div>
                        )}

                        {showMenonita && totalMenonita2 > 0 && (
                          <div className="px-3 py-1 bg-[#fef3c7] border-2 border-[#d97706] text-right">
                            <span className="text-[10px] uppercase font-bold text-[#92400e] block leading-none">
                              Menonita L2
                            </span>
                            <strong className="text-lg font-mono font-black text-[#92400e]">
                              {formatCurrency(totalMenonita2)}
                            </strong>
                          </div>
                        )}

                        {showCuotasPampa && !isMayorista && totalCuota4 > 0 && (
                          <div className="px-3 py-1 bg-white border-2 border-[#2563eb] text-right">
                            <span className="text-[10px] uppercase font-bold text-[#2563eb] block leading-none">
                              Plan 4 Cuotas Pampa
                            </span>
                            <strong className="text-base font-mono font-black text-[#1e40af] block leading-tight mt-0.5">
                              4× {formatCurrency(totalCuota4)}
                            </strong>
                            <strong className="text-[13px] font-mono font-extrabold text-[#1e3a8a] block leading-tight mt-0.5 pt-0.5 border-t border-[#93c5fd]/70">
                              Total: {formatCurrency(totalFinanciado4)}
                            </strong>
                          </div>
                        )}

                        {showCuotasPampa && !isMayorista && totalCuota20 > 0 && (
                          <div className="px-3 py-1 bg-white border-2 border-[#059669] text-right">
                            <span className="text-[10px] uppercase font-bold text-[#059669] block leading-none">
                              Plan 20 Cuotas Pampa
                            </span>
                            <strong className="text-base font-mono font-black text-[#065f46] block leading-tight mt-0.5">
                              20× {formatCurrency(totalCuota20)}
                            </strong>
                            <strong className="text-[13px] font-mono font-extrabold text-[#064e3b] block leading-tight mt-0.5 pt-0.5 border-t border-[#6ee7b7]/70">
                              Total: {formatCurrency(totalFinanciado20)}
                            </strong>
                          </div>
                        )}

                        {showCuotasBNA && !isMayorista && selectedBNACuotas.map((c) => {
                          const tot = bnaTotals[c];
                          if (!tot || tot.cuotaTotal <= 0) return null;
                          return (
                            <div key={`print-tot-bna-${c}`} className="px-3 py-1 bg-white border-2 border-[#047857] text-right">
                              <span className="text-[10px] uppercase font-bold text-[#047857] block leading-none">
                                Plan {c} Cuotas BNA
                              </span>
                              <strong className="text-base font-mono font-black text-[#047857] block leading-tight mt-0.5">
                                {c}× {formatCurrency(tot.cuotaTotal)}
                              </strong>
                              <strong className="text-[13px] font-mono font-extrabold text-[#064e3b] block leading-tight mt-0.5 pt-0.5 border-t border-[#6ee7b7]/70">
                                Total: {formatCurrency(tot.precioTotal)}
                              </strong>
                            </div>
                          );
                        })}

                        {showCheques && availableChequeKeys.slice(0, 3).map((key) => {
                          const tot = chequeTotalsByKey[key];
                          if (!tot || tot.total <= 0) return null;
                          return (
                            <div key={`print-tot-ch-${key}`} className="px-3 py-1 bg-white border-2 border-[#0284c7] text-right">
                              <span className="text-[10px] uppercase font-bold text-[#0369a1] block leading-none">
                                {formatChequeLongLabel(key)}
                              </span>
                              <strong className="text-base font-mono font-black text-[#0284c7] block">
                                Total {formatCurrency(tot.total)}
                              </strong>
                            </div>
                          );
                        })}

                        {showCheques && totalCheque10.total > 0 && (
                          <div className="px-3 py-1 bg-white border-2 border-[#0284c7] text-right">
                            <span className="text-[10px] uppercase font-bold text-[#0369a1] block leading-none">
                              10 Pagos (0/300)
                            </span>
                            <strong className="text-base font-mono font-black text-[#0284c7] block">
                              10x {formatCurrency(totalCheque10.cuota)} · {formatCurrency(totalCheque10.total)}
                            </strong>
                          </div>
                        )}

                        {showCheques && totalCheque12.total > 0 && (
                          <div className="px-3 py-1 bg-white border-2 border-[#0284c7] text-right">
                            <span className="text-[10px] uppercase font-bold text-[#0369a1] block leading-none">
                              12 Valores
                            </span>
                            <strong className="text-base font-mono font-black text-[#0284c7] block">
                              12x {formatCurrency(totalCheque12.cuota)} · {formatCurrency(totalCheque12.total)}
                            </strong>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* Banner Oficial Centrado: PICOS NUEVOS Y COLOCACION SIN CARGO */}
                <div data-pdf-block="true">
                  <div className="bg-slate-900 text-white p-2.5 border-2 border-slate-300 text-center mb-2 shadow-xs">
                    <div className="flex items-center justify-center gap-2">
                      <span className="text-[#4ade80] text-sm font-black">✓</span>
                      <span className="font-black text-sm uppercase tracking-wider font-mono text-[#86efac]">
                        PICOS NUEVOS Y COLOCACION SIN CARGO
                      </span>
                      <span className="text-[#4ade80] text-sm font-black">✓</span>
                    </div>
                    <div className="flex items-center justify-center gap-6 text-[11px] text-gray-200 mt-1 border-t border-[#2d5231] pt-1">
                      <span>• Calidad verificada y respaldo COTTA</span>
                      <span>• Precios finales con IVA incluido</span>
                      <span>• Colocación en taller autorizado</span>
                    </div>
                  </div>

                  {/* Notes (Solo si hay nota personalizada) */}
                  {notaAdicional.trim() && (
                    <div className="px-2.5 py-1.5 bg-[#fefce8] border border-[#fef08a] text-xs mb-2 text-[#713f12] text-center">
                      <strong className="text-[#854d0e] uppercase">Nota adicional:</strong> {notaAdicional.trim()}
                    </div>
                  )}
                </div>

                <div data-pdf-block="true">
                  {renderInstagramQrFooter(false)}
                </div>
              </div>
            </div>
          );
        })()}
      </div>

      {!inline && (
        <div
          className="fixed inset-0 z-40 bg-black/65 backdrop-blur-md animate-fadeIn"
          onClick={handleClose}
        />
      )}

      {/* Main Dialog Modal Window */}
      <div className={
        inline
          ? "flex-1 min-h-0 flex flex-col relative w-full h-full bg-slate-100 text-slate-900"
          : "fixed inset-0 sm:inset-4 m-auto z-50 bg-slate-100 border border-slate-200 shadow-2xl w-full max-w-5xl h-[100dvh] sm:h-[92vh] sm:max-h-[92vh] flex flex-col rounded-none sm:rounded-2xl overflow-hidden text-slate-900 animate-scaleIn"
      }>
        
        {/* Header: slim contextual bar when inline, full dark header when modal */}
        {inline ? (
          <div className="px-3 sm:px-5 py-2.5 bg-white border-b border-slate-200 flex items-center justify-between flex-shrink-0 gap-2">
            <div className="flex items-center gap-2 min-w-0 flex-wrap">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-800 text-xs font-bold whitespace-nowrap">
                <FileText className="w-3.5 h-3.5 text-indigo-600" />
                {selectedTires.length} {selectedTires.length === 1 ? 'modelo' : 'modelos'} · {totalUnits} un.
              </span>
              {isMayorista && (
                <span className="px-2 py-0.5 rounded-lg bg-amber-100 text-amber-900 border border-amber-300 text-xs font-bold">
                  Mayorista
                </span>
              )}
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
          <header className="px-4 py-3 bg-slate-900 text-white border-b border-slate-800 flex items-center justify-between flex-shrink-0 shadow-sm gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-indigo-500/20 text-indigo-300 flex items-center justify-center flex-shrink-0">
                <FileText className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="font-bold text-sm sm:text-base text-white truncate">
                    Presupuesto Rápido
                  </h2>
                  {isMayorista && (
                    <span className="px-2 py-0.5 rounded-lg bg-amber-500/20 text-amber-200 border border-amber-400/40 text-xs font-bold">
                      Mayorista
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-300 hidden sm:block">
                  {selectedTires.length} {selectedTires.length === 1 ? 'modelo' : 'modelos'} · {totalUnits} neumáticos en total
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <span className="bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 px-2.5 py-1 rounded-lg font-bold text-xs whitespace-nowrap">
                {totalUnits} un.
              </span>
              <button
                type="button"
                onClick={handleBackToStock}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/10 rounded-xl transition-colors cursor-pointer"
                title="Volver a stock"
                aria-label="Cerrar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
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
              <span>Opciones ({selectedTires.length})</span>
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
              <span>Vista Previa</span>
            </button>
          </div>
        </div>

        {/* Modal Scrollable Body */}
        <div className="flex-1 min-h-0 overflow-y-auto md:overflow-hidden p-3 sm:p-4 lg:p-5 flex flex-col">
          {selectedTires.length === 0 ? (
            <div className="py-16 px-4 text-center bg-white border border-slate-200 rounded-2xl max-w-lg mx-auto my-auto shadow-xs">
              <div className="w-16 h-16 rounded-2xl bg-indigo-50 text-indigo-600 border border-indigo-100 flex items-center justify-center mx-auto mb-3">
                <FileText className="w-8 h-8" />
              </div>
              <h3 className="font-bold text-base text-slate-900 mb-1">
                No hay neumáticos en este presupuesto
              </h3>
              <p className="text-sm text-slate-600 max-w-sm mx-auto mb-5">
                Seleccioná al menos un neumático en el catálogo de Stock para armar el presupuesto.
              </p>
              <button
                type="button"
                onClick={onClose}
                className="min-h-[46px] px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm rounded-xl cursor-pointer flex items-center gap-2 mx-auto shadow-sm transition-colors"
                title="Ir al Stock de Productos para seleccionar o cambiar neumáticos"
              >
                <Package className="w-4 h-4" />
                <span>Elegir neumáticos en Stock</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 lg:gap-5 md:flex-1 md:min-h-0 md:h-full items-start md:items-stretch">
              
              {/* Left Column: Easy Assistant Flow */}
              <div className={`space-y-3.5 md:col-span-6 lg:col-span-5 xl:col-span-5 md:h-full md:min-h-0 md:overflow-y-auto md:pr-1 ${mobileTab !== 'config' ? 'hidden md:block' : 'block'}`}>
                
                {/* 1. Fast Client Input Card */}
                <div className="bg-white border border-slate-200 rounded-2xl p-3.5 shadow-xs">
                  <div className="flex flex-wrap items-center justify-between gap-1 mb-2">
                    <label className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                      <User className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>¿A nombre de quién es el presupuesto?</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowExtraDetails(!showExtraDetails)}
                      className="min-h-[36px] py-1 px-2 rounded-lg text-xs font-bold text-sky-700 hover:bg-sky-50 flex items-center gap-0.5 cursor-pointer"
                    >
                      <span>{showExtraDetails ? 'Ocultar datos extra' : '+ Vehículo / nota'}</span>
                      {showExtraDetails ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    </button>
                  </div>

                  <input
                    type="text"
                    placeholder={isMayorista ? "Cliente Mayorista (o nombre del comercio...)" : "Consumidor Final (o escribí el nombre...)"}
                    value={clientName}
                    onChange={(e) => setClientName(e.target.value)}
                    className="w-full bg-slate-50 focus:bg-white border border-slate-200 focus:border-sky-500 rounded-xl text-base sm:text-sm py-2.5 px-3 text-slate-900 font-semibold placeholder:font-normal placeholder:text-slate-400 outline-none transition-colors"
                  />

                  {/* Optional Extra Fields (Vehículo, Validez, Nota) */}
                  {showExtraDetails && (
                    <div className="pt-3 mt-3 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-2.5 animate-fadeIn">
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          Vehículo / Patente (opcional)
                        </label>
                        <input
                          type="text"
                          placeholder="Ej: Hilux / Amarok / Gol"
                          value={vehicleInfo}
                          onChange={(e) => setVehicleInfo(e.target.value)}
                          className="w-full bg-slate-50 focus:bg-white border border-slate-200 rounded-xl text-base sm:text-xs py-2 px-3 text-slate-900 focus:border-sky-500 outline-none"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          Validez de la cotización
                        </label>
                        <select
                          value={validez}
                          onChange={(e) => setValidez(e.target.value)}
                          className="w-full bg-slate-50 focus:bg-white border border-slate-200 rounded-xl text-base sm:text-xs py-2 px-3 text-slate-900 focus:border-sky-500 outline-none"
                        >
                          <option value="24 hs">24 horas</option>
                          <option value="48 hs">48 horas</option>
                          <option value="7 días">7 días corridos</option>
                          <option value="15 días">15 días</option>
                          <option value="En el día">Válido en el día</option>
                        </select>
                      </div>

                      <div className="sm:col-span-2">
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          Nota al pie del presupuesto
                        </label>
                        <input
                          type="text"
                          value={notaAdicional}
                          onChange={(e) => setNotaAdicional(e.target.value)}
                          placeholder="Aclaración adicional..."
                          className="w-full bg-slate-50 focus:bg-white border border-slate-200 rounded-xl text-base sm:text-xs py-2 px-3 text-slate-900 focus:border-sky-500 outline-none"
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* 2. Options Card */}
                <div className="bg-white border border-slate-200 rounded-2xl p-3.5 shadow-xs space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-900 flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4 text-emerald-600" />
                      <span>Precios y modalidad a mostrar</span>
                    </span>
                    <span className="text-[11px] text-slate-500 hidden sm:inline">
                      Tocá para activar o desactivar
                    </span>
                  </div>

                  <div className="grid grid-cols-2 2xl:grid-cols-4 gap-2">
                    {/* Opción 1: Efectivo / Contado */}
                    <button
                      type="button"
                      onClick={() => {
                        if (showEfectivo && !showCuotasPampa && !showCuotasBNA && !showCheques && !showMenonita) return;
                        setShowEfectivo(!showEfectivo);
                      }}
                      className={`py-2 px-2 rounded-xl border text-center flex flex-col items-center justify-center transition-all cursor-pointer min-h-[54px] select-none ${
                        showEfectivo
                          ? 'bg-emerald-50 border-emerald-400 text-emerald-900 shadow-2xs font-bold'
                          : 'bg-slate-50 border-slate-200 text-slate-500 font-medium hover:bg-slate-100'
                      }`}
                      title={showEfectivo ? "Ocultar precio en efectivo" : "Mostrar precio en efectivo"}
                    >
                      <div className="flex items-center gap-1 text-xs">
                        <Banknote className="w-3.5 h-3.5 shrink-0" />
                        <span>Efectivo</span>
                      </div>
                      <span className={`text-[11px] mt-0.5 ${showEfectivo ? 'text-emerald-700 font-bold' : 'text-slate-400'}`}>
                        {showEfectivo ? 'Visible' : 'Oculto'}
                      </span>
                    </button>

                    {/* Opción 2: Cuotas Bco Pampa */}
                    <button
                      type="button"
                      onClick={() => {
                        if (isMayorista) return;
                        setShowCuotasPampa(!showCuotasPampa);
                      }}
                      disabled={isMayorista}
                      className={`py-2 px-2 rounded-xl border text-center flex flex-col items-center justify-center transition-all cursor-pointer min-h-[54px] select-none ${
                        isMayorista
                          ? 'opacity-50 cursor-not-allowed bg-slate-100 border-slate-200 text-slate-400'
                          : showCuotasPampa
                          ? 'bg-sky-50 border-sky-400 text-sky-900 shadow-2xs font-bold'
                          : 'bg-slate-50 border-slate-200 text-slate-500 font-medium hover:bg-slate-100'
                      }`}
                      title={isMayorista ? "No disponible en modo mayorista" : "Mostrar 4 y 20 cuotas Banco Pampa"}
                    >
                      <div className="flex items-center gap-1 text-xs">
                        <CreditCard className="w-3.5 h-3.5 shrink-0" />
                        <span>Pampa</span>
                      </div>
                      <span className={`text-[11px] mt-0.5 ${isMayorista ? 'text-slate-400' : showCuotasPampa ? 'text-sky-700 font-bold' : 'text-slate-400'}`}>
                        {isMayorista ? 'Inactivo' : showCuotasPampa ? '4 y 20 c.' : 'Oculto'}
                      </span>
                    </button>

                    {/* Opción 3: Cuotas Banco Nación (BNA) */}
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
                      className={`py-2 px-2 rounded-xl border text-center flex flex-col items-center justify-center transition-all cursor-pointer min-h-[54px] select-none ${
                        isMayorista
                          ? 'opacity-50 cursor-not-allowed bg-slate-100 border-slate-200 text-slate-400'
                          : showCuotasBNA
                          ? 'bg-emerald-50 border-emerald-400 text-emerald-900 shadow-2xs font-bold'
                          : 'bg-slate-50 border-slate-200 text-slate-500 font-medium hover:bg-slate-100'
                      }`}
                      title={isMayorista ? "No disponible en modo mayorista" : "Configurar cuotas Banco Nación"}
                    >
                      <div className="flex items-center gap-1 text-xs">
                        <CreditCard className="w-3.5 h-3.5 shrink-0 text-emerald-600" />
                        <span>BNA</span>
                        {showCuotasBNA && (
                          showBnaDropdown ? (
                            <ChevronUp className="w-3 h-3 text-emerald-600" />
                          ) : (
                            <ChevronDown className="w-3 h-3 text-emerald-600" />
                          )
                        )}
                      </div>
                      <span className={`text-[11px] mt-0.5 ${isMayorista ? 'text-slate-400' : showCuotasBNA ? 'text-emerald-700 font-bold' : 'text-slate-400'}`}>
                        {isMayorista
                          ? 'Inactivo'
                          : showCuotasBNA
                          ? `${selectedBNACuotas.length} ${selectedBNACuotas.length === 1 ? 'cuota' : 'cuotas'}`
                          : 'Oculto'}
                      </span>
                    </button>

                    {/* Opción 4: Cheques a Plazo */}
                    <button
                      type="button"
                      onClick={() => setShowCheques(!showCheques)}
                      className={`py-2 px-2 rounded-xl border text-center flex flex-col items-center justify-center transition-all cursor-pointer min-h-[54px] select-none ${
                        showCheques
                          ? 'bg-indigo-50 border-indigo-400 text-indigo-900 shadow-2xs font-bold'
                          : 'bg-slate-50 border-slate-200 text-slate-500 font-medium hover:bg-slate-100'
                      }`}
                      title="Mostrar plazos con cheque disponibles"
                    >
                      <div className="flex items-center gap-1 text-xs">
                        <FileText className="w-3.5 h-3.5 shrink-0 text-indigo-600" />
                        <span>Cheques</span>
                      </div>
                      <span className={`text-[11px] mt-0.5 ${showCheques ? 'text-indigo-700 font-bold' : 'text-slate-400'}`}>
                        {showCheques ? 'Activo' : 'Oculto'}
                      </span>
                    </button>

                    {/* Opción 5: Precio Menonita */}
                    <button
                      type="button"
                      onClick={() => setShowMenonita(!showMenonita)}
                      className={`py-2 px-2 rounded-xl border text-center flex flex-col items-center justify-center transition-all cursor-pointer min-h-[54px] select-none ${
                        showMenonita
                          ? 'bg-amber-50 border-amber-400 text-amber-900 shadow-2xs font-bold'
                          : 'bg-slate-50 border-slate-200 text-slate-500 font-medium hover:bg-slate-100'
                      }`}
                      title="Mostrar precio condición pago Menonita"
                    >
                      <div className="flex items-center gap-1 text-xs">
                        <Tag className="w-3.5 h-3.5 shrink-0 text-amber-600" />
                        <span>Menonita</span>
                      </div>
                      <span className={`text-[11px] mt-0.5 ${showMenonita ? 'text-amber-700 font-bold' : 'text-slate-400'}`}>
                        {showMenonita ? 'Activo' : 'Oculto'}
                      </span>
                    </button>

                    {/* Opción 6: Mayorista */}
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
                      className={`py-2 px-2 rounded-xl border text-center flex flex-col items-center justify-center transition-all cursor-pointer min-h-[54px] select-none ${
                        isMayorista
                          ? 'bg-amber-50 border-amber-500 text-amber-900 shadow-2xs font-bold'
                          : 'bg-slate-50 border-slate-200 text-slate-500 font-medium hover:bg-slate-100'
                      }`}
                      title={isMayorista ? "Cambiar a precio consumidor final" : "Activar lista de precios mayorista"}
                    >
                      <div className="flex items-center gap-1 text-xs">
                        <Tag className="w-3.5 h-3.5 shrink-0" />
                        <span>Mayorista</span>
                      </div>
                      <span className={`text-[11px] mt-0.5 ${isMayorista ? 'text-amber-800 font-bold' : 'text-slate-400'}`}>
                        {isMayorista ? 'Activo' : 'Minorista'}
                      </span>
                    </button>

                    {/* Opción 7: Resumen Total Inferior */}
                    <button
                      type="button"
                      onClick={() => setShowBottomTotal(!showBottomTotal)}
                      className={`py-2 px-2 rounded-xl border text-center flex flex-col items-center justify-center transition-all cursor-pointer min-h-[54px] select-none ${
                        showBottomTotal
                          ? 'bg-slate-900 border-slate-900 text-white shadow-2xs font-bold'
                          : 'bg-slate-50 border-slate-200 text-slate-500 font-medium hover:bg-slate-100'
                      }`}
                      title={showBottomTotal ? "Ocultar totales generales en presupuesto y A5" : "Mostrar totales generales en presupuesto y A5"}
                    >
                      <div className="flex items-center gap-1 text-xs">
                        <FileText className="w-3.5 h-3.5 shrink-0" />
                        <span>Total Gral.</span>
                      </div>
                      <span className={`text-[11px] mt-0.5 ${showBottomTotal ? 'text-emerald-300 font-bold' : 'text-slate-400'}`}>
                        {showBottomTotal ? 'Visible' : 'Oculto'}
                      </span>
                    </button>

                    {/* Opción 8: Cálculo rápido temporal */}
                    <button
                      type="button"
                      onClick={() => setEstimateMissing(!estimateMissing)}
                      className={`py-2 px-2 rounded-xl border text-center flex flex-col items-center justify-center transition-all cursor-pointer min-h-[54px] select-none ${
                        estimateMissing
                          ? 'bg-amber-50 border-amber-400 text-amber-900 shadow-2xs font-bold'
                          : 'bg-slate-50 border-slate-200 text-slate-600 font-medium hover:bg-slate-100'
                      }`}
                      title="Activa cálculo rápido temporal sobre Contado solo para los planes sin valor cargado en Excel"
                    >
                      <div className="flex items-center gap-1 text-xs">
                        <Calculator className="w-3.5 h-3.5 shrink-0 text-amber-600" />
                        <span>Estimar</span>
                      </div>
                      <span className={`text-[11px] mt-0.5 ${estimateMissing ? 'text-amber-700 font-bold' : 'text-slate-400'}`}>
                        {estimateMissing ? 'Temporal' : 'Solo Excel'}
                      </span>
                    </button>
                  </div>

                  {/* Submenu Drawer for BNA Cuotas in Quotation Mode */}
                  {showCuotasBNA && showBnaDropdown && (
                    <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl space-y-2.5 animate-in fade-in duration-150">
                      <div className="flex items-center justify-between border-b border-emerald-200 pb-1.5 flex-wrap gap-1">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-bold text-emerald-900">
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

                      {/* Checkboxes for 3, 6, 9, 12, 15, 18, 20 */}
                      <div className="grid grid-cols-2 lg:grid-cols-3 gap-1.5">
                        {BNA_AVAILABLE_CUOTAS.map((c) => {
                          const isChecked = selectedBNACuotas.includes(c);
                          const sample = calculateBNACuota(100000, c, bnaRates);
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

                  {/* Banner informativo si Mayorista está activo */}
                  {isMayorista && (
                    <div className="bg-[#fffbeb] border border-[#fde68a] text-[#92400e] px-2.5 py-1 text-[11px] font-bold flex items-center justify-between">
                      <span className="flex items-center gap-1">
                        <Tag className="w-3 h-3 text-[#b45309]" />
                        El presupuesto se emitirá con membrete y precios Mayoristas.
                      </span>
                      <span className="text-[10px] bg-[#b45309] text-white px-1.5 py-0.2 uppercase">
                        Mayorista
                      </span>
                    </div>
                  )}
                </div>

                {/* 3. Tire Cards - Formatted exactly like Modo Asistente Fácil */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs text-[#555555] font-bold px-1">
                    <span>NEUMÁTICOS EN COTIZACIÓN ({processedSelectedTires.length})</span>
                    <span className="text-slate-900 font-mono">{totalUnits} un. en total</span>
                  </div>

                  {processedSelectedTires.map((tire) => {
                    const qty = getQuantity(tire.id);
                    const pricing = pricingById[tire.id];
                    const itemTotalContado = (pricing?.contado || tire.precioContado) * qty;
                    const isCamion = pricing?.segment === 'camion';
                    const isMissingMay = isMayorista && missingMayoristaIds.has(tire.id) && !customPrices[tire.id];

                    return (
                      <div
                        key={tire.id}
                        className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-3"
                      >
                        {/* Top: Brand badge, segment/index badge, and remove */}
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
                            {/* Editar Button (Inline numeric editor, zero window.prompt) */}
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
                              title="Editar precio contado / mayorista"
                            >
                              <Edit className="w-3.5 h-3.5" />
                              <span>Editar</span>
                            </button>

                            {/* Quitar Button */}
                            {onDeselectTire && (
                              <button
                                type="button"
                                onClick={() => onDeselectTire(tire.id)}
                                className="min-h-[36px] px-2 text-xs font-bold text-[#777777] hover:text-[#ef4444] flex items-center gap-1 cursor-pointer transition-colors"
                                title="Quitar de este presupuesto"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Quitar</span>
                              </button>
                            )}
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

                        {/* Ergonomic Quantity Stepper */}
                        <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 rounded-xl px-3 py-2 border border-slate-200">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-bold text-slate-700">Cantidad:</span>
                            
                            <div className="flex items-center rounded-xl border border-slate-300 bg-white overflow-hidden">
                              <button
                                type="button"
                                onClick={() => handleUpdateQty(tire.id, -1)}
                                className="w-10 h-10 sm:w-8 sm:h-8 bg-slate-100 hover:bg-slate-200 active:bg-slate-300 text-slate-800 font-bold flex items-center justify-center cursor-pointer transition-colors"
                                title="Restar 1"
                              >
                                <Minus className="w-3.5 h-3.5" />
                              </button>

                              <span className="w-10 text-center font-mono font-black text-sm text-slate-900 select-none tabular-nums">
                                {qty}
                              </span>

                              <button
                                type="button"
                                onClick={() => handleUpdateQty(tire.id, 1)}
                                className="w-10 h-10 sm:w-8 sm:h-8 bg-slate-100 hover:bg-slate-200 active:bg-slate-300 text-slate-800 font-bold flex items-center justify-center cursor-pointer transition-colors"
                                title="Sumar 1"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                            </div>

                            {/* Fast 2 and 4 presets */}
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleSetQty(tire.id, 2)}
                                className={`min-h-[38px] px-2.5 py-1 rounded-xl text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap ${
                                  qty === 2
                                    ? 'bg-slate-900 text-white border-slate-900'
                                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                                }`}
                              >
                                2 un.
                              </button>
                              <button
                                type="button"
                                onClick={() => handleSetQty(tire.id, 4)}
                                className={`min-h-[38px] px-2.5 py-1 rounded-xl text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap ${
                                  qty === 4
                                    ? 'bg-slate-900 text-white border-slate-900'
                                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                                }`}
                              >
                                4 un.
                              </button>
                            </div>
                          </div>

                          <div className="text-xs text-[#666666] font-mono">
                            Unitario: <strong>{formatCurrency(pricing?.contado || tire.precioContado)}</strong>
                          </div>
                        </div>

                        {/* Glanceable Pricing Cards according to active options */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                          {/* Contado / Efectivo / Mayorista */}
                          {showEfectivo && (
                            <div className={`p-2.5 rounded-xl border ${
                              isMayorista
                                ? 'bg-amber-50 border-amber-200'
                                : 'bg-emerald-50 border-emerald-200'
                            }`}>
                              <span className={`text-[11px] font-bold block ${
                                isMayorista ? 'text-amber-800' : 'text-emerald-800'
                              }`}>
                                {isMayorista ? 'Mayorista' : 'Contado / Efectivo'} ({qty} un.)
                              </span>
                              <div className={`text-lg font-mono font-black mt-0.5 leading-tight ${
                                isMayorista ? 'text-amber-950' : 'text-emerald-950'
                              }`}>
                                {formatCurrency(itemTotalContado)}
                              </div>
                              <span className={`text-[11px] block mt-0.5 ${
                                isMayorista ? 'text-amber-700' : 'text-emerald-700'
                              }`}>
                                {formatCurrency(pricing?.contado || tire.precioContado)} c/u
                              </span>
                            </div>
                          )}

                          {/* Precio Menonita */}
                          {showMenonita && (
                            <div className="bg-amber-50 border border-amber-200 rounded-xl p-2.5">
                              <span className="text-[11px] font-bold text-amber-800 block">
                                Menonita ({qty} un.)
                              </span>
                              {pricing?.menonita1 ? (
                                <>
                                  <div className="text-base font-mono font-black text-amber-950 mt-0.5 leading-tight">
                                    {formatCurrency(pricing.menonita1.total * qty)}
                                  </div>
                                  <span className="text-[11px] block mt-0.5 text-amber-800">
                                    L1: {formatCurrency(pricing.menonita1.total)} c/u
                                    {pricing.menonita1.source === 'estimate' ? ' (Est.)' : ''}
                                  </span>
                                  {pricing.menonita2 && (
                                    <span className="text-[11px] block text-amber-900 font-mono font-bold">
                                      L2: {formatCurrency(pricing.menonita2.total * qty)} ({formatCurrency(pricing.menonita2.total)} c/u)
                                    </span>
                                  )}
                                </>
                              ) : (
                                <div className="text-xs text-amber-800/70 mt-1">
                                  No cargado en lista
                                </div>
                              )}
                            </div>
                          )}

                          {/* 4 Cuotas Pampa */}
                          {showCuotasPampa && !isMayorista && pricing?.pampa4 && (
                            <div className="bg-sky-50 border border-sky-200 rounded-xl p-2.5">
                              <span className="text-[11px] font-bold text-sky-800 block">
                                4 Cuotas Pampa {pricing.pampa4.source === 'estimate' ? '(Est.)' : ''}
                              </span>
                              <div className="text-base font-mono font-black text-sky-950 mt-0.5 leading-tight">
                                4× {formatCurrency(pricing.pampa4.cuota * qty)}
                              </div>
                              <div className="text-[11px] text-sky-900 mt-1 pt-1 border-t border-sky-200 flex items-center justify-between font-mono">
                                <span>Total:</span>
                                <strong>{formatCurrency(pricing.pampa4.total * qty)}</strong>
                              </div>
                            </div>
                          )}

                          {/* 20 Cuotas Pampa */}
                          {showCuotasPampa && !isMayorista && pricing?.pampa20 && (
                            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-2.5">
                              <span className="text-[11px] font-bold text-emerald-800 block">
                                20 Cuotas Pampa {pricing.pampa20.source === 'estimate' ? '(Est.)' : ''}
                              </span>
                              <div className="text-base font-mono font-black text-emerald-950 mt-0.5 leading-tight">
                                20× {formatCurrency(pricing.pampa20.cuota * qty)}
                              </div>
                              <div className="text-[11px] text-emerald-900 mt-1 pt-1 border-t border-emerald-200 flex items-center justify-between font-mono">
                                <span>Total:</span>
                                <strong>{formatCurrency(pricing.pampa20.total * qty)}</strong>
                              </div>
                            </div>
                          )}

                          {/* BNA Cuotas */}
                          {showCuotasBNA && !isMayorista && selectedBNACuotas.length > 0 && (
                            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-2.5">
                              <span className="text-[11px] font-bold text-emerald-800 block">
                                Cuotas Banco Nación
                              </span>
                              <div className="text-xs font-mono text-emerald-900 space-y-1 mt-1">
                                {selectedBNACuotas.map((c) => {
                                  const plan = pricing?.bna[c];
                                  if (!plan) {
                                    return (
                                      <div key={`left-bna-${c}`} className="flex justify-between items-center text-[11px] text-emerald-800/60">
                                        <span className="font-sans">{c} cuotas:</span>
                                        <span>—</span>
                                      </div>
                                    );
                                  }
                                  return (
                                    <div key={`left-bna-${c}`} className="flex justify-between items-center text-xs">
                                      <span className="font-sans font-medium">{c} cuotas{plan.source === 'estimate' ? ' (est.)' : ''}:</span>
                                      <div className="text-right">
                                        <strong>{c}× {formatCurrency(plan.cuota * qty)}</strong>
                                        <span className="text-[10px] text-emerald-700 block font-sans">
                                          Final: {formatCurrency(plan.total * qty)}
                                        </span>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          )}

                          {/* Cheques & Financiación Camión */}
                          {showCheques && (
                            <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-2.5">
                              <span className="text-[11px] font-bold text-indigo-800 block">
                                Cheques y valores
                              </span>
                              {pricing && (pricing.cheques.length > 0 || pricing.cheque10 || pricing.cheque12) ? (
                                <div className="text-xs font-mono text-indigo-900 space-y-0.5 mt-1">
                                  {pricing.cheques.map((ch) => (
                                    <div key={`left-ch-${ch.key}`} className="flex justify-between">
                                      <span>{ch.shortLabel}{ch.source === 'estimate' ? ' (est.)' : ''}:</span>
                                      <strong>{formatCurrency(ch.amount * qty)}</strong>
                                    </div>
                                  ))}
                                  {pricing.cheque10 && (
                                    <div className="flex justify-between pt-0.5 border-t border-[#bae6fd]">
                                      <span>10 Pagos (0/300):</span>
                                      <strong>10x {formatCurrency(pricing.cheque10.cuota * qty)}</strong>
                                    </div>
                                  )}
                                  {pricing.cheque12 && (
                                    <div className="flex justify-between">
                                      <span>12 Valores:</span>
                                      <strong>12x {formatCurrency(pricing.cheque12.cuota * qty)}</strong>
                                    </div>
                                  )}
                                </div>
                              ) : (
                                <div className="text-xs text-[#0369a1]/70 mt-1">
                                  Sin cheques cargados para este neumático
                                </div>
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
                    onClick={onClose}
                    className="w-full py-2.5 min-h-[44px] bg-white hover:bg-slate-50 text-slate-900 font-bold text-sm rounded-xl flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-xs mt-1 border border-slate-300"
                    title="Ir al Stock de Productos para seleccionar o cambiar neumáticos"
                  >
                    <Package className="w-4 h-4 text-sky-600" />
                    <span>Agregar o cambiar neumáticos en Stock</span>
                  </button>
                </div>

                {/* 4. Totals Consolidated Banner */}
                <div className="bg-slate-900 text-white rounded-2xl p-4 sm:p-5 shadow-md space-y-3">
                  <div className="flex items-center justify-between border-b border-slate-700 pb-2">
                    <span className="font-bold text-xs text-emerald-300 flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4 text-amber-300" />
                      Totales consolidados ({totalUnits} neumáticos)
                    </span>
                    <span className="text-xs text-slate-300 font-semibold">
                      {isMayorista ? 'Mayorista' : 'Minorista'}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {/* Contado */}
                    {showEfectivo && (
                      <div className={`p-3 rounded-xl border space-y-1 text-center ${
                        isMayorista ? 'bg-amber-950/60 border-amber-700/60' : 'bg-emerald-950/60 border-emerald-700/60'
                      }`}>
                        <span className={`text-xs font-semibold block ${
                          isMayorista ? 'text-amber-200' : 'text-emerald-200'
                        }`}>
                          {isMayorista ? 'Total Mayorista Efectivo' : 'Total Contado / Efectivo'}
                        </span>
                        <strong className="text-2xl sm:text-3xl font-mono text-white block">
                          {formatCurrency(totalContado)}
                        </strong>
                        <div className="pt-1 border-t border-white/10 flex items-center justify-center">
                          <span className={`text-[11px] font-bold px-2 py-0.5 rounded-lg inline-flex items-center gap-1 ${
                            isMayorista ? 'bg-amber-500/20 text-amber-200' : 'bg-emerald-500/20 text-emerald-200'
                          }`}>
                            <span>{isMayorista ? 'Precios especiales por volumen' : 'Picos nuevos y colocación sin cargo'}</span>
                          </span>
                        </div>
                      </div>
                    )}

                    {/* Menonita */}
                    {showMenonita && totalMenonita > 0 && (
                      <div className="bg-[#242111] p-3 border border-[#6d4f19] space-y-0.5">
                        <span className="text-[10px] uppercase font-bold text-[#fde68a] block">
                          Total Condición Menonita
                        </span>
                        <strong className="text-2xl sm:text-3xl font-mono text-[#fde047] block">
                          {formatCurrency(totalMenonita)}
                        </strong>
                        {hasAnyMenonita2 && totalMenonita2 > 0 && (
                          <div className="text-xs font-mono text-[#fef08a]">
                            Lista 2: <strong>{formatCurrency(totalMenonita2)}</strong>
                          </div>
                        )}
                      </div>
                    )}

                    {/* 4 Cuotas Pampa */}
                    {showCuotasPampa && !isMayorista && totalCuota4 > 0 && (
                      <div className="bg-[#214324] p-3 border border-[#2e5932] space-y-0.5">
                        <span className="text-[10px] uppercase font-bold text-[#93c5fd] block">
                          Plan 4 Cuotas Banco Pampa
                        </span>
                        <strong className="text-2xl sm:text-3xl font-mono text-white block">
                          4x {formatCurrency(totalCuota4)}
                        </strong>
                        <div className="text-xs font-mono text-[#93c5fd] pt-1 mt-0.5 border-t border-[#2e5932] flex items-center justify-between">
                          <span className="text-[#bfdbfe] text-[11px]">Total de las 4 cuotas:</span>
                          <strong className="text-white font-bold">{formatCurrency(totalFinanciado4)}</strong>
                        </div>
                      </div>
                    )}

                    {/* 20 Cuotas Pampa */}
                    {showCuotasPampa && !isMayorista && totalCuota20 > 0 && (
                      <div className="bg-[#0e2010] p-3 border border-[#1e401e] space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] uppercase font-bold text-[#86efac]">
                            Plan 20 Cuotas Banco Pampa
                          </span>
                          <span className="text-xs text-[#86efac] font-mono font-bold">
                            20 cuotas
                          </span>
                        </div>
                        <div className="flex items-baseline justify-between">
                          <span className="text-xs text-[#dcfce7]">Valor de cada cuota:</span>
                          <strong className="font-mono text-2xl sm:text-3xl text-white">
                            {formatCurrency(totalCuota20)}
                          </strong>
                        </div>
                        <div className="text-xs font-mono text-[#86efac] flex items-center justify-between pt-1 border-t border-[#1e401e]">
                          <span className="text-[#bbf7d0]">Total de las 20 cuotas:</span>
                          <strong className="text-white font-bold text-base">{formatCurrency(totalFinanciado20)}</strong>
                        </div>
                      </div>
                    )}

                    {/* Cuotas BNA */}
                    {showCuotasBNA && !isMayorista && selectedBNACuotas.length > 0 && (
                      <div className="bg-[#122e1c] p-3 border border-[#1e5430] space-y-1.5">
                        <span className="text-[10px] uppercase font-bold text-[#6ee7b7] block">
                          Cuotas Banco Nación (BNA)
                        </span>
                        <div className="space-y-1.5 font-mono text-xs text-white">
                          {selectedBNACuotas.map((c) => {
                            const bnaData = bnaTotals[c];
                            if (!bnaData || bnaData.cuotaTotal <= 0) return null;
                            return (
                              <div key={c} className="flex justify-between items-center text-xs">
                                <span className="text-[#a7f3d0] font-sans font-medium">{c} cuotas:</span>
                                <div className="text-right">
                                  <strong>{c}x {formatCurrency(bnaData.cuotaTotal)}</strong>
                                  <span className="text-[10px] text-[#86efac] block font-sans">
                                    Final: {formatCurrency(bnaData.precioTotal)}
                                  </span>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Cheques & Financiación Camión */}
                    {showCheques && (availableChequeKeys.length > 0 || totalCheque10.total > 0 || totalCheque12.total > 0) && (
                      <div className="bg-[#0c2838] p-3 border border-[#144766] space-y-1">
                        <span className="text-[10px] uppercase font-bold text-[#7dd3fc] block">
                          Cheques y Financiación a Plazo
                        </span>
                        <div className="space-y-0.5 font-mono text-xs text-white">
                          {availableChequeKeys.map((key) => {
                            const tot = chequeTotalsByKey[key];
                            if (!tot || tot.total <= 0) return null;
                            return (
                              <div key={`banner-ch-${key}`} className="flex justify-between">
                                <span className="text-[#bae6fd]">{formatChequeShortLabel(key)}:</span>
                                <strong>{formatCurrency(tot.total)}</strong>
                              </div>
                            );
                          })}
                          {totalCheque10.total > 0 && (
                            <div className="flex justify-between pt-0.5 border-t border-[#144766]">
                              <span className="text-[#bae6fd]">10 Pagos (0/300):</span>
                              <strong>10x {formatCurrency(totalCheque10.cuota)} ({formatCurrency(totalCheque10.total)})</strong>
                            </div>
                          )}
                          {totalCheque12.total > 0 && (
                            <div className="flex justify-between">
                              <span className="text-[#bae6fd]">12 Valores:</span>
                              <strong>12x {formatCurrency(totalCheque12.cuota)} ({formatCurrency(totalCheque12.total)})</strong>
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

              </div>

              {/* Right Column: Visual Quotation Document Preview (Auto-fit on desktop, original scrollable on mobile) */}
              <div className={`md:col-span-6 lg:col-span-7 xl:col-span-7 md:h-full md:min-h-0 md:flex md:flex-col ${mobileTab !== 'preview' ? 'hidden md:flex' : 'block'}`}>
                <div className="bg-slate-200/70 border border-slate-200 rounded-2xl p-2 md:p-3 flex flex-col items-center md:justify-center overflow-y-auto overflow-x-auto md:overflow-hidden max-h-[78vh] md:max-h-none min-h-[460px] md:min-h-0 md:flex-1 shadow-inner">
                  <ScaledPreview paddingX={16} paddingY={16} desktopContentWidth="680px" framed={false}>
                    {renderQuotationPreviewDoc()}
                  </ScaledPreview>
                </div>
              </div>

            </div>
          )}
        </div>

        {/* Persistent Fixed Action Bar (Always reachable on Desktop and Mobile) */}
        <footer className="p-2.5 sm:px-6 sm:py-3 pb-safe bg-white border-t border-slate-200 grid grid-cols-3 sm:flex sm:items-center sm:justify-between gap-2 sm:gap-3 flex-shrink-0 shadow-sm z-20">
          <button
            type="button"
            onClick={handleBackToStock}
            className="min-w-0 sm:min-w-[160px] py-2.5 px-3 bg-slate-100 hover:bg-slate-200 active:scale-95 text-slate-800 font-bold text-xs sm:text-sm rounded-xl flex items-center justify-center gap-1.5 border border-slate-200 cursor-pointer min-h-[46px] transition-all whitespace-nowrap"
            title="Volver a stock manteniendo la selección y los filtros intactos"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" />
            <span className="truncate">Volver</span>
          </button>

          <div className="contents sm:flex sm:items-center sm:gap-2">
            <button
              type="button"
              onClick={() => setIsA5PreimpresoOpen(true)}
              className="min-w-0 py-2.5 px-3 sm:px-4 bg-slate-900 hover:bg-slate-800 active:scale-95 text-white font-bold text-xs sm:text-sm rounded-xl flex items-center justify-center gap-1.5 shadow-sm cursor-pointer min-h-[46px] transition-all whitespace-nowrap"
              title="Imprimir presupuesto en resmas membretadas físicas A5 de Cotta Neumáticos"
            >
              <Printer className="w-4 h-4 text-emerald-300 shrink-0" />
              <span className="hidden sm:inline">Imprimir A5</span>
              <span className="sm:hidden truncate">A5</span>
            </button>

            <button
              type="button"
              onClick={() => setIsFinalPreviewOpen(true)}
              className="min-w-0 sm:min-w-[180px] py-2.5 px-3 sm:px-5 bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white font-bold text-xs sm:text-sm rounded-xl flex items-center justify-center gap-1.5 shadow-sm cursor-pointer min-h-[46px] transition-all whitespace-nowrap"
              title="Abrir pantalla final para ver vista previa y generar presupuesto"
            >
              <FileText className="w-4 h-4 shrink-0" />
              <span className="truncate">Generar</span>
            </button>
          </div>
        </footer>

      </div>

      {/* ================================================================= */}
      {/* PANTALLA FINAL: MODAL CON FONDO DIFUMINADO Y VISTA PREVIA FINAL   */}
      {/* ================================================================= */}
      {isFinalPreviewOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-2 sm:p-4 overflow-y-auto animate-fadeIn"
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
                    Vista Previa Final — Presupuesto
                  </h3>
                  <p className="text-xs text-slate-300">
                    Revisá el presupuesto antes de descargarlo o imprimirlo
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
            <div className="flex-1 overflow-y-auto md:overflow-hidden p-3 sm:p-5 bg-slate-100 flex flex-col items-center justify-start md:justify-center min-h-0">
              <div className="w-full md:flex-1 md:min-h-0 flex flex-col items-center md:justify-center overflow-x-auto md:overflow-hidden">
                <ScaledPreview paddingX={16} paddingY={16} desktopContentWidth="720px" framed={false}>
                  {renderQuotationPreviewDoc()}
                </ScaledPreview>
              </div>
            </div>

            {/* Footer Agrupado en la Parte Inferior */}
            <div className="p-3 pb-safe sm:p-4 bg-white border-t border-slate-200 flex flex-col md:flex-row items-center justify-between gap-3 flex-shrink-0">
              <div className="w-full md:w-auto flex justify-start order-2 md:order-1">
                <button
                  type="button"
                  onClick={() => setIsFinalPreviewOpen(false)}
                  className="w-full md:w-auto px-4 py-2.5 bg-slate-100 hover:bg-slate-200 active:scale-95 text-slate-700 border border-slate-200 rounded-xl font-bold text-xs cursor-pointer flex items-center justify-center gap-1.5 min-h-[44px]"
                  title="Volver a la pantalla de edición del presupuesto"
                >
                  <ArrowLeft className="w-4 h-4 text-slate-500" />
                  <span>Volver a editar</span>
                </button>
              </div>

              <div className="w-full md:w-auto grid grid-cols-2 sm:flex sm:flex-1 sm:items-center sm:justify-center gap-2 sm:flex-wrap order-1 md:order-2">
                <button
                  type="button"
                  onClick={handleDownloadImage}
                  disabled={isGeneratingImage}
                  className="min-w-0 py-2.5 px-3 bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-xs transition-all disabled:opacity-50 min-h-[44px]"
                  title="Descargar imagen PNG de alta calidad"
                >
                  {isGeneratingImage ? (
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  ) : (
                    <ImageIcon className="w-4 h-4 shrink-0" />
                  )}
                  <span className="truncate">Imagen</span>
                </button>

                <button
                  type="button"
                  onClick={handleCopy}
                  className={`min-w-0 py-2.5 px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 border transition-all cursor-pointer min-h-[44px] ${
                    copySuccess
                      ? 'bg-emerald-50 border-emerald-400 text-emerald-800'
                      : 'bg-white hover:bg-slate-50 border-slate-300 text-slate-800'
                  }`}
                  title="Copiar texto con precios y cuotas para WhatsApp"
                >
                  {copySuccess ? (
                    <>
                      <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span className="truncate">Copiado</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4 text-slate-600 shrink-0" />
                      <span className="truncate">Copiar texto</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleDownloadPdf}
                  disabled={isGeneratingPdf}
                  className="min-w-0 py-2.5 px-3 bg-slate-900 hover:bg-slate-800 active:scale-95 text-white rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-xs transition-all disabled:opacity-50 min-h-[44px]"
                  title="Descargar documento PDF oficial (A4)"
                >
                  {isGeneratingPdf ? (
                    <Loader2 className="w-4 h-4 animate-spin text-emerald-300 shrink-0" />
                  ) : (
                    <FileText className="w-4 h-4 text-emerald-300 shrink-0" />
                  )}
                  <span className="truncate">PDF</span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsA5PreimpresoOpen(true)}
                  className="min-w-0 py-2.5 px-3.5 bg-indigo-600 hover:bg-indigo-700 active:scale-95 text-white rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-xs transition-all min-h-[44px]"
                  title="Abrir presupuesto adaptado a las resmas membretadas físicas A5"
                >
                  <Printer className="w-4 h-4 shrink-0" />
                  <span className="truncate">Imprimir A5</span>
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

      {/* Prototipo Modal para Resma A5 Preimpresa de Cotta Neumáticos */}
      <PresupuestoA5PreimpresoModal
        isOpen={isA5PreimpresoOpen}
        onClose={() => setIsA5PreimpresoOpen(false)}
        selectedTires={selectedTires}
        quantities={quantities}
        clientName={clientName}
        vehicleInfo={vehicleInfo}
        validez={validez}
        notaAdicional={notaAdicional}
        showEfectivo={showEfectivo}
        showCuotasPampa={showCuotasPampa}
        showCuotasBNA={showCuotasBNA}
        selectedBNACuotas={selectedBNACuotas}
        showCheques={showCheques}
        showMenonita={showMenonita}
        isMayorista={isMayorista}
        showBottomTotal={showBottomTotal}
        estimateMissing={estimateMissing}
        customPrices={customPrices}
      />
    </>
  );
};
