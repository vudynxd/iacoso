import React, { useState, useRef, useEffect, useLayoutEffect, useMemo } from 'react';
import {
  X,
  Download,
  Eye,
  EyeOff,
  Check,
  FileText,
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Layers,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { jsPDF } from 'jspdf';
import { toPng } from 'html-to-image';
import { Tire } from '../types';
import { formatCurrency } from '../utils/formatters';
import { resolveTirePricing } from '../utils/tirePricing';
import {
  DEFAULT_ELEMENTS,
  ElementLayoutConfig,
  CalibrationOffsets,
  getStoredA5Offsets,
  getStoredA5CustomElements,
  getStoredA5Preferences,
} from '../utils/a5PreimpresoConfig';
import { ScaledPreview } from './ScaledPreview';

interface PresupuestoA5PreimpresoModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedTires: Tire[];
  quantities: Record<string, number>;
  clientName: string;
  vehicleInfo: string;
  validez: string;
  notaAdicional: string;
  showEfectivo: boolean;
  showCuotasPampa: boolean;
  showCuotasBNA: boolean;
  selectedBNACuotas: number[];
  showMenonita?: boolean;
  showCheques?: boolean;
  isMayorista?: boolean;
  showBottomTotal?: boolean;
  estimateMissing?: boolean;
  customPrices?: Record<string, number>;
}

interface RuledLineItem {
  id: string;
  primaryText: string;
  secondaryText?: string;
  isBold?: boolean;
  fontSize?: number; // in pt
  color?: string;
}

interface A5PageData {
  pageIndex: number;
  lines: RuledLineItem[];
  itemCount: number;
}

const MAX_LINES_PER_PAGE = 10; // Exactly 10 ruled lines available on the physical A5 preprinted sheet

export const PresupuestoA5PreimpresoModal: React.FC<PresupuestoA5PreimpresoModalProps> = ({
  isOpen,
  onClose,
  selectedTires,
  quantities,
  clientName,
  vehicleInfo,
  validez,
  notaAdicional,
  showEfectivo,
  showCuotasPampa,
  showCuotasBNA,
  selectedBNACuotas,
  showMenonita = false,
  showCheques = false,
  isMayorista = false,
  showBottomTotal = false,
  estimateMissing = false,
  customPrices = {},
}) => {
  // User toggle for Total General in A5 (initialized from showBottomTotal prop)
  const [includeTotal, setIncludeTotal] = useState<boolean>(showBottomTotal);

  useEffect(() => {
    setIncludeTotal(showBottomTotal);
  }, [showBottomTotal, isOpen]);

  // Load saved calibration offsets from Configuración
  const [offsets, setOffsets] = useState<CalibrationOffsets>(getStoredA5Offsets);

  // Load customized element positions from Configuración
  const [elementCustoms, setElementCustoms] = useState<Record<string, Partial<ElementLayoutConfig>>>(
    getStoredA5CustomElements
  );

  // Load preferences (e.g. print with background) from Configuración
  const [preferences, setPreferences] = useState(getStoredA5Preferences);

  // Guide line overlay: hidden by default as requested by user
  const [showGuideImage, setShowGuideImage] = useState<boolean>(false);
  const [showDataEditor, setShowDataEditor] = useState<boolean>(false);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [exportSuccess, setExportSuccess] = useState<string | null>(null);

  // Active page selection in preview ('all' or specific page index 0, 1, ...)
  const [activePageView, setActivePageView] = useState<number | 'all'>('all');

  const previewContainerRef = useRef<HTMLDivElement>(null);

  // Refresh calibration on open
  useEffect(() => {
    if (isOpen) {
      setOffsets(getStoredA5Offsets());
      setElementCustoms(getStoredA5CustomElements());
      const prefs = getStoredA5Preferences();
      setPreferences(prefs);
      setShowGuideImage(prefs.showGuideByDefault || false);
    }
  }, [isOpen]);

  // Date parts: day, month, year
  const todayParts = useMemo(() => {
    const d = new Date();
    const day = String(d.getDate()).padStart(2, '0');
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const year = String(d.getFullYear());
    return { day, month, year, full: `${day}/${month}/${year}` };
  }, []);

  const [customDay, setCustomDay] = useState<string>(todayParts.day);
  const [customMonth, setCustomMonth] = useState<string>(todayParts.month);
  const [customYear, setCustomYear] = useState<string>(todayParts.year);
  const [dateMode, setDateMode] = useState<'circles' | 'inline'>('circles');

  const [customPresupuestoNro, setCustomPresupuestoNro] = useState<string>(() => {
    const randomNum = Math.floor(1000 + Math.random() * 9000);
    return `N° ${randomNum}`;
  });

  const [customSres, setCustomSres] = useState<string>(clientName || '');
  const [customEmpresa, setCustomEmpresa] = useState<string>(vehicleInfo || '-');
  const [customCel, setCustomCel] = useState<string>('');
  const [customLocalidad, setCustomLocalidad] = useState<string>('Santa Rosa, La Pampa');

  // Two-line wording so full "SIN CARGO" fits comfortably inside the same 62mm slot without overflowing
  const [customCondiciones, setCustomCondiciones] = useState<string>(
    'COLOCACIÓN Y PICOS NUEVOS\nSIN CARGO'
  );

  // Text placed on the right of the "Fecha de Colocación:" line
  const [customValidez, setCustomValidez] = useState<string>(
    'PRESUPUESTO VÁLIDO POR ' + (validez || '24 HS').toUpperCase()
  );

  // Sync props when modal opens or clientName/validez changes
  useEffect(() => {
    if (clientName) setCustomSres(clientName);
    if (vehicleInfo) setCustomEmpresa(vehicleInfo);
  }, [clientName, vehicleInfo]);

  useEffect(() => {
    if (validez) {
      setCustomValidez('PRESUPUESTO VÁLIDO POR ' + validez.toUpperCase());
    }
  }, [validez]);

  // Helper to get element layout config (merging default + custom overrides)
  const getElementConfig = (id: string): ElementLayoutConfig => {
    const def = DEFAULT_ELEMENTS[id] || {
      name: id,
      x: 8.8,
      y: 60.0,
      width: 130.5,
      fontSize: 9.0,
    };
    const custom = elementCustoms[id] || {};
    return {
      name: def.name,
      x: typeof custom.x === 'number' ? custom.x : def.x,
      y: typeof custom.y === 'number' ? custom.y : def.y,
      width: typeof custom.width === 'number' ? custom.width : def.width,
      fontSize: typeof custom.fontSize === 'number' ? custom.fontSize : def.fontSize,
    };
  };

  // Calculate lines for each individual tire using resolveTirePricing (zero auto-fabrication unless estimateMissing)
  const tireLineGroups: Array<{
    tireId: string;
    tireName: string;
    lines: RuledLineItem[];
  }> = useMemo(() => {
    return selectedTires.map((tire) => {
      const q = quantities[tire.id] || 4;
      const customPrice = customPrices?.[tire.id];
      const basePricing = resolveTirePricing(tire, { estimateMissing });
      const unitContado =
        customPrice !== undefined && customPrice > 0
          ? customPrice
          : isMayorista
          ? (basePricing.mayorista?.total || tire.precioContado)
          : tire.precioContado;

      const pricing = resolveTirePricing(tire, {
        customContado: unitContado !== tire.precioContado ? unitContado : undefined,
        estimateMissing,
      });

      const subContado = unitContado * q;
      const lines: RuledLineItem[] = [];

      // 1. Line: Product description and Unit Price (nombre y medida en negrita)
      lines.push({
        id: `tire-${tire.id}-desc`,
        primaryText: `${q}x ${tire.marca.toUpperCase()} ${tire.modelo} ${tire.dimensiones} ${tire.indice || ''}`.trim(),
        secondaryText: `${formatCurrency(unitContado)} c/u`,
        isBold: true,
        fontSize: 12.5,
      });

      // 2. Line: Subtotal Contado / Mayorista (omitted when q === 1 to avoid duplicating the unit price line above)
      if (showEfectivo && q > 1) {
        lines.push({
          id: `tire-${tire.id}-contado`,
          primaryText: `  • Subtotal ${isMayorista ? 'Mayorista' : 'Contado'} (${q} un.):`,
          secondaryText: formatCurrency(subContado),
          isBold: false,
          fontSize: 12.0,
        });
      }

      // 2b. Line: Menonita
      if (showMenonita && pricing.menonita1 && pricing.menonita1.total > 0) {
        const m1Sub = pricing.menonita1.total * q;
        const m2Txt =
          pricing.menonita2 && pricing.menonita2.total > 0
            ? ` (L2: ${formatCurrency(pricing.menonita2.total * q)})`
            : '';
        lines.push({
          id: `tire-${tire.id}-menonita`,
          primaryText: `  • Cond. Menonita L1${pricing.menonita1.source === 'estimate' ? ' (Est.)' : ''}:`,
          secondaryText: `${formatCurrency(m1Sub)}${m2Txt}`,
          isBold: false,
          fontSize: 12.0,
          color: '#000000',
        });
      }

      // 3. Line: Banco Pampa - 4 Cuotas Fijas
      if (showCuotasPampa && !isMayorista && pricing.pampa4 && pricing.pampa4.cuota > 0) {
        const cuota4 = pricing.pampa4.cuota * q;
        const tot4 = pricing.pampa4.total * q;
        lines.push({
          id: `tire-${tire.id}-pampa4`,
          primaryText: `  • Bco. Pampa (4 CUOTAS FIJAS):`,
          secondaryText: `${formatCurrency(cuota4)} (TOT: ${formatCurrency(tot4)})`,
          isBold: false,
          fontSize: 12.0,
          color: '#000000',
        });
      }

      // 4. Line: Banco Pampa - 20 Cuotas Fijas
      if (showCuotasPampa && !isMayorista && pricing.pampa20 && pricing.pampa20.cuota > 0) {
        const cuota20 = pricing.pampa20.cuota * q;
        const tot20 = pricing.pampa20.total * q;
        lines.push({
          id: `tire-${tire.id}-pampa20`,
          primaryText: `  • Bco. Pampa (20 CUOTAS FIJAS):`,
          secondaryText: `${formatCurrency(cuota20)} (TOT: ${formatCurrency(tot20)})`,
          isBold: false,
          fontSize: 12.0,
          color: '#000000',
        });
      }

      // 5. Line: Cuotas BNA (Only loaded terms or estimated if estimateMissing is true)
      if (showCuotasBNA && !isMayorista && selectedBNACuotas.length > 0) {
        selectedBNACuotas.forEach((term) => {
          const plan = pricing.bna[term];
          if (!plan || plan.cuota <= 0) return;
          lines.push({
            id: `tire-${tire.id}-bna-${term}`,
            primaryText: `  • Bco. Nación (${term} CUOTAS FIJAS):`,
            secondaryText: `${formatCurrency(plan.cuota * q)} (TOT: ${formatCurrency(plan.total * q)})`,
            isBold: false,
            fontSize: 12.0,
            color: '#000000',
          });
        });
      }

      // 6. Cheques y Planes Camión
      if (showCheques) {
        if (pricing.cheques.length > 0) {
          const chSummary = pricing.cheques
            .slice(0, 3)
            .map((ch) => `${ch.shortLabel}: ${formatCurrency(ch.amount * q)}`)
            .join(' | ');
          lines.push({
            id: `tire-${tire.id}-cheques`,
            primaryText: q > 1 ? `  • Cheques (${q} un.):` : `  • Cheques:`,
            secondaryText: chSummary,
            isBold: false,
            fontSize: 11.0,
            color: '#000000',
          });
        }
        if (pricing.cheque10 && pricing.cheque10.cuota > 0) {
          lines.push({
            id: `tire-${tire.id}-ch10`,
            primaryText: `  • Camión (10 PAGOS 0/300):`,
            secondaryText: `${formatCurrency(pricing.cheque10.cuota * q)} (TOT: ${formatCurrency(pricing.cheque10.total * q)})`,
            isBold: false,
            fontSize: 11.5,
            color: '#000000',
          });
        }
        if (pricing.cheque12 && pricing.cheque12.cuota > 0) {
          lines.push({
            id: `tire-${tire.id}-ch12`,
            primaryText: `  • Camión (12 VALORES):`,
            secondaryText: `${formatCurrency(pricing.cheque12.cuota * q)} (TOT: ${formatCurrency(pricing.cheque12.total * q)})`,
            isBold: false,
            fontSize: 11.5,
            color: '#000000',
          });
        }
      }

      return {
        tireId: tire.id,
        tireName: `${tire.marca} ${tire.modelo}`,
        lines,
      };
    });
  }, [
    selectedTires,
    quantities,
    customPrices,
    estimateMissing,
    showEfectivo,
    showMenonita,
    showCuotasPampa,
    showCuotasBNA,
    showCheques,
    selectedBNACuotas,
    isMayorista,
  ]);

  // Pagination calculation: Maximum 10 ruled lines per page (indices 0 to 9)
  // If a tire doesn't fit in the remaining lines of the current page, it's transferred directly to the next page!
  const paginatedPages: A5PageData[] = useMemo(() => {
    const pages: A5PageData[] = [];
    let currentLines: RuledLineItem[] = [];
    let currentTireCount = 0;

    let totalContadoGral = 0;
    selectedTires.forEach((tire) => {
      const q = quantities[tire.id] || 4;
      const customPrice = customPrices?.[tire.id];
      const basePricing = resolveTirePricing(tire, { estimateMissing });
      const unitContado =
        customPrice !== undefined && customPrice > 0
          ? customPrice
          : isMayorista
          ? (basePricing.mayorista?.total || tire.precioContado)
          : tire.precioContado;
      totalContadoGral += unitContado * q;
    });

    tireLineGroups.forEach((group) => {
      // If adding this tire would exceed MAX_LINES_PER_PAGE (10 lines) and we already have items on this page,
      // close this page and transfer this tire to a fresh new page!
      if (currentLines.length + group.lines.length > MAX_LINES_PER_PAGE && currentLines.length > 0) {
        pages.push({
          pageIndex: pages.length,
          lines: currentLines,
          itemCount: currentTireCount,
        });
        currentLines = [];
        currentTireCount = 0;
      }

      currentLines.push(...group.lines);
      currentTireCount++;
    });

    // If there are multiple tires, showEfectivo is true, AND includeTotal is true, add TOTAL GENERAL CONTADO
    if (selectedTires.length > 1 && showEfectivo && includeTotal) {
      const totalLine: RuledLineItem = {
        id: 'total-general',
        primaryText: `TOTAL GENERAL CONTADO (${selectedTires.length} modelos):`,
        secondaryText: formatCurrency(totalContadoGral),
        isBold: false,
        fontSize: 12.5,
        color: '#000000',
      };

      if (currentLines.length + 1 <= MAX_LINES_PER_PAGE) {
        currentLines.push(totalLine);
      } else {
        // If current page is full, push it and start a new page for Total General
        if (currentLines.length > 0) {
          pages.push({
            pageIndex: pages.length,
            lines: currentLines,
            itemCount: currentTireCount,
          });
          currentLines = [];
          currentTireCount = 0;
        }
        currentLines.push(totalLine);
      }
    }

    if (currentLines.length > 0 || pages.length === 0) {
      pages.push({
        pageIndex: pages.length,
        lines: currentLines,
        itemCount: currentTireCount,
      });
    }

    return pages;
  }, [tireLineGroups, selectedTires, quantities, showEfectivo, includeTotal]);

  const totalPages = paginatedPages.length;

  // Download Multi-Page PDF A5
  const handleDownloadPdf = async () => {
    try {
      setIsExporting(true);

      // Ensure all web fonts are loaded prior to canvas rasterization
      if (typeof document !== 'undefined' && document.fonts) {
        await document.fonts.ready;
      }

      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a5',
      });

      for (let i = 0; i < totalPages; i++) {
        const pageEl = document.getElementById(`cotta-a5-print-sheet-${i}`);
        if (!pageEl) continue;

        const dataUrl = await toPng(pageEl, {
          cacheBust: true,
          pixelRatio: 3,
          backgroundColor: preferences.printWithBackground ? '#ffffff' : 'transparent',
        });

        if (i > 0) {
          pdf.addPage('a5', 'portrait');
        }
        pdf.addImage(dataUrl, 'PNG', 0, 0, 148, 210, undefined, 'FAST');
      }

      const filename = `Presupuesto_A5_${customPresupuestoNro.replace(/\s+/g, '_')}_${customDay}-${customMonth}-${customYear}.pdf`;
      pdf.save(filename);

      setExportSuccess(
        `¡PDF A5 generado con éxito (${totalPages} ${totalPages === 1 ? 'hoja' : 'hojas'})!`
      );
      setTimeout(() => setExportSuccess(null), 3500);
    } catch (err) {
      console.error('Error al generar PDF A5:', err);
    } finally {
      setIsExporting(false);
    }
  };

  // Download Image PNG A5 (Renamed to "Descargar Imagen", handles single or multi-page)
  const handleDownloadImage = async () => {
    try {
      setIsExporting(true);

      if (typeof document !== 'undefined' && document.fonts) {
        await document.fonts.ready;
      }

      for (let i = 0; i < totalPages; i++) {
        const pageEl = document.getElementById(`cotta-a5-print-sheet-${i}`);
        if (!pageEl) continue;

        const dataUrl = await toPng(pageEl, {
          cacheBust: true,
          pixelRatio: 3,
          backgroundColor: preferences.printWithBackground ? '#ffffff' : 'transparent',
        });

        const link = document.createElement('a');
        const pageSuffix = totalPages > 1 ? `_Hoja_${i + 1}` : '';
        link.download = `Presupuesto_A5_${customPresupuestoNro.replace(/\s+/g, '_')}${pageSuffix}.png`;
        link.href = dataUrl;
        link.click();

        if (totalPages > 1 && i < totalPages - 1) {
          await new Promise((resolve) => setTimeout(resolve, 500));
        }
      }

      setExportSuccess(
        `¡Imagen${totalPages > 1 ? 'es' : ''} A5 descargada${totalPages > 1 ? 's' : ''} con éxito (${totalPages} ${totalPages === 1 ? 'hoja' : 'hojas'})!`
      );
      setTimeout(() => setExportSuccess(null), 3500);
    } catch (err) {
      console.error('Error al generar imagen A5:', err);
    } finally {
      setIsExporting(false);
    }
  };

  if (!isOpen) return null;

  // Helper to render text with regular body, but (X CUOTAS FIJAS) strictly in UPPERCASE and BOLD
  const renderPrimaryContent = (text: string, isLineBold?: boolean) => {
    // Matches patterns like "(4 CUOTAS FIJAS)" or "(20 CUOTAS FIJAS):"
    const cuotasRegex = /^(.*?)(\(\d+\s+CUOTAS\s+FIJAS\):?)(.*)$/i;
    const match = text.match(cuotasRegex);
    if (match) {
      const [, before, cuotasPart, after] = match;
      return (
        <span className="whitespace-nowrap">
          <span style={{ fontWeight: 400 }}>{before}</span>
          <strong style={{ fontWeight: 800 }}>{cuotasPart.toUpperCase()}</strong>
          {after && <span style={{ fontWeight: 400 }}>{after}</span>}
        </span>
      );
    }

    return (
      <span
        className="whitespace-nowrap"
        style={{
          fontWeight: isLineBold ? 800 : 400,
        }}
      >
        {text}
      </span>
    );
  };

  // Auto-fit component: dynamically scales down font size if text is too long for the available row space
  // This eliminates any truncation or trailing "..." so the full tire name, model and dimensions always fit.
  const AutoFitPrimaryText: React.FC<{
    text: string;
    isBold?: boolean;
    baseFontSize: number;
    minFontSize?: number;
  }> = ({ text, isBold, baseFontSize, minFontSize = 7.0 }) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const textRef = useRef<HTMLSpanElement>(null);
    const [fontSize, setFontSize] = useState<number>(() => {
      if (text.length > 50) return Math.max(minFontSize, 8.5);
      if (text.length > 42) return Math.max(minFontSize, 9.5);
      if (text.length > 35) return Math.max(minFontSize, 10.5);
      if (text.length > 28) return Math.max(minFontSize, 11.5);
      return baseFontSize;
    });

    useLayoutEffect(() => {
      const container = containerRef.current;
      const textEl = textRef.current;
      if (!container || !textEl) return;

      const fit = () => {
        const availableWidth = container.clientWidth;
        if (availableWidth <= 5) return;

        let currentSize = baseFontSize;
        textEl.style.fontSize = `${currentSize}pt`;

        // Iteratively reduce font size until scrollWidth <= availableWidth
        while (textEl.scrollWidth > availableWidth && currentSize > minFontSize) {
          currentSize = Math.round((currentSize - 0.25) * 100) / 100;
          textEl.style.fontSize = `${currentSize}pt`;
        }

        setFontSize(currentSize);
      };

      fit();

      let ro: ResizeObserver | null = null;
      if (typeof ResizeObserver !== 'undefined') {
        ro = new ResizeObserver(() => fit());
        ro.observe(container);
      }

      if (typeof document !== 'undefined' && document.fonts) {
        document.fonts.ready.then(() => fit());
      }

      return () => {
        if (ro) ro.disconnect();
      };
    }, [text, isBold, baseFontSize, minFontSize]);

    return (
      <div
        ref={containerRef}
        className="flex-1 min-w-0 pr-2 overflow-hidden flex items-baseline"
        style={{
          lineHeight: '6.8mm',
          height: '6.8mm',
        }}
      >
        <span
          ref={textRef}
          style={{
            display: 'inline-block',
            whiteSpace: 'nowrap',
            fontSize: `${fontSize}pt`,
            lineHeight: '6.8mm',
            letterSpacing: '-0.01em',
          }}
        >
          {renderPrimaryContent(text, isBold)}
        </span>
      </div>
    );
  };

  // Helper to render secondary text (removes bold from cuotas total "(TOT: ...)", and removes bold from total general contado)
  const renderSecondaryText = (line: RuledLineItem) => {
    if (!line.secondaryText) return null;

    // Total general contado: no bold as requested by user, strictly single line
    if (line.id === 'total-general') {
      return (
        <span
          className="shrink-0 whitespace-nowrap text-right ml-2 select-none"
          style={{
            fontWeight: 400,
            letterSpacing: '-0.02em',
            whiteSpace: 'nowrap',
            flexShrink: 0,
            fontVariantNumeric: 'tabular-nums',
            fontFamily: "'Atkinson Hyperlegible', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif",
          }}
        >
          {line.secondaryText}
        </span>
      );
    }

    // Cuotas lines: remove bold from total of cuotas: "(TOT: $ ...)"
    const totMatch = line.secondaryText.match(/^(.*?)(\s*\((?:TOT|Tot):.*?\))$/i);
    if (totMatch) {
      const [, cuotaVal, totPart] = totMatch;
      return (
        <span
          className="shrink-0 whitespace-nowrap text-right ml-2 inline-flex items-baseline gap-1 select-none"
          style={{
            letterSpacing: '-0.02em',
            whiteSpace: 'nowrap',
            flexShrink: 0,
            flexWrap: 'nowrap',
            fontVariantNumeric: 'tabular-nums',
            fontFamily: "'Atkinson Hyperlegible', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif",
          }}
        >
          <strong style={{ fontWeight: 800, whiteSpace: 'nowrap' }}>{cuotaVal}</strong>
          <span style={{ fontWeight: 400, opacity: 0.9, whiteSpace: 'nowrap' }}>{totPart}</span>
        </span>
      );
    }

    // Default monetary amount (e.g. "$ 95.988 c/u")
    return (
      <span
        className="shrink-0 whitespace-nowrap text-right ml-2 select-none"
        style={{
          fontWeight: line.isBold ? 800 : 700,
          letterSpacing: '-0.02em',
          whiteSpace: 'nowrap',
          flexShrink: 0,
          fontVariantNumeric: 'tabular-nums',
          fontFamily: "'Atkinson Hyperlegible', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif",
        }}
      >
        {line.secondaryText}
      </span>
    );
  };

  // Render a single A5 sheet (148mm x 210mm)
  const renderA5Sheet = (page: A5PageData) => {
    return (
      <div
        key={`page-container-${page.pageIndex}`}
        className="my-3 shrink-0 flex flex-col items-center justify-center"
      >
        {/* Page indicator above each sheet when multiple pages exist */}
        {totalPages > 1 && (
          <div className="mb-2 px-3 py-1 bg-slate-900 text-white text-xs font-bold rounded-xl shadow-xs flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-emerald-400" />
            <span>
              Hoja {page.pageIndex + 1} de {totalPages}
            </span>
            <span className="text-slate-300 font-normal">
              ({page.lines.length}/10 renglones)
            </span>
          </div>
        )}

        <div data-keep-light="true" className="relative shadow-xl border border-slate-300 bg-white rounded-sm overflow-hidden">
          <div
            id={`cotta-a5-print-sheet-${page.pageIndex}`}
            className="relative box-border select-none"
            style={{
              width: '148mm',
              height: '210mm',
              minWidth: '148mm',
              minHeight: '210mm',
              maxWidth: '148mm',
              maxHeight: '210mm',
              backgroundColor: preferences.printWithBackground || showGuideImage ? '#ffffff' : 'transparent',
              overflow: 'hidden',
              fontFamily: "'Atkinson Hyperlegible', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif",
              WebkitFontSmoothing: 'antialiased',
              MozOsxFontSmoothing: 'grayscale',
              textRendering: 'optimizeLegibility',
              color: '#000000',
            }}
          >
            {/* Background Image: Original scanned A5 template (only if guide toggled on or printWithBackground active) */}
            {(showGuideImage || preferences.printWithBackground) && (
              <div className="absolute inset-0 overflow-hidden pointer-events-none">
                <img
                  src="/assets/aistudio/hoja_a5_template.jpg"
                  alt="Plantilla Hoja A5 Cotta Neumáticos"
                  className="absolute inset-0 w-full h-full object-fill pointer-events-none"
                  style={{
                    opacity: showGuideImage ? 0.95 : 1,
                  }}
                />
              </div>
            )}

            {/* OVERLAY CONTAINER: Calibrated with OffsetX and OffsetY in mm from Configuración */}
            <div
              className="absolute inset-0 pointer-events-none"
              style={{
                transform: `translate(${offsets.offsetX}mm, ${offsets.offsetY}mm)`,
              }}
            >
              {/* 1. Header Box: PRESUPUESTO N° and Date (Identical on all sheets) */}
              {dateMode === 'circles' ? (
                <>
                  {/* Presupuesto Number */}
                  {(() => {
                    const cfg = getElementConfig('nro');
                    return (
                      <div
                        className="absolute flex items-center font-mono font-black text-black select-none pointer-events-none"
                        style={{
                          left: `${cfg.x}mm`,
                          top: `${cfg.y}mm`,
                          width: `${cfg.width}mm`,
                          height: '5.8mm',
                          fontSize: `${cfg.fontSize}pt`,
                          lineHeight: '5.8mm',
                          fontWeight: 900,
                          letterSpacing: '0.02em',
                        }}
                      >
                        <span className="truncate">{customPresupuestoNro}</span>
                      </div>
                    );
                  })()}

                  {/* Circle 1: DÍA */}
                  {(() => {
                    const cfg = getElementConfig('day');
                    return (
                      <div
                        className="absolute flex items-center justify-center font-mono font-black text-black select-none pointer-events-none"
                        style={{
                          left: `${cfg.x}mm`,
                          top: `${cfg.y}mm`,
                          width: `${cfg.width}mm`,
                          height: '6.2mm',
                          fontSize: `${cfg.fontSize}pt`,
                          lineHeight: '6.2mm',
                          fontWeight: 800,
                        }}
                      >
                        <span>{customDay}</span>
                      </div>
                    );
                  })()}

                  {/* Circle 2: MES */}
                  {(() => {
                    const cfg = getElementConfig('month');
                    return (
                      <div
                        className="absolute flex items-center justify-center font-mono font-black text-black select-none pointer-events-none"
                        style={{
                          left: `${cfg.x}mm`,
                          top: `${cfg.y}mm`,
                          width: `${cfg.width}mm`,
                          height: '6.2mm',
                          fontSize: `${cfg.fontSize}pt`,
                          lineHeight: '6.2mm',
                          fontWeight: 800,
                        }}
                      >
                        <span>{customMonth}</span>
                      </div>
                    );
                  })()}

                  {/* Circle 3: AÑO */}
                  {(() => {
                    const cfg = getElementConfig('year');
                    return (
                      <div
                        className="absolute flex items-center justify-center font-mono font-black text-black select-none pointer-events-none"
                        style={{
                          left: `${cfg.x}mm`,
                          top: `${cfg.y}mm`,
                          width: `${cfg.width}mm`,
                          height: '6.2mm',
                          fontSize: `${cfg.fontSize}pt`,
                          lineHeight: '6.2mm',
                          fontWeight: 800,
                        }}
                      >
                        <span>{customYear}</span>
                      </div>
                    );
                  })()}
                </>
              ) : (
                (() => {
                  const cfg = getElementConfig('dateInline');
                  return (
                    <div
                      className="absolute flex flex-col justify-center font-mono text-black leading-none select-none pointer-events-none"
                      style={{
                        left: `${cfg.x}mm`,
                        top: `${cfg.y}mm`,
                        width: `${cfg.width}mm`,
                        height: '7.0mm',
                      }}
                    >
                      <span
                        className="font-black truncate"
                        style={{ fontSize: `${cfg.fontSize}pt`, fontWeight: 900 }}
                      >
                        {customPresupuestoNro}
                      </span>
                      <span
                        className="font-black text-black"
                        style={{ fontSize: `${Math.max(6, cfg.fontSize - 1.5)}pt`, fontWeight: 800 }}
                      >{`${customDay}/${customMonth}/${customYear.slice(-2)}`}</span>
                    </div>
                  );
                })()
              )}

              {/* 2. Sres (Client Name) - Identical on all sheets */}
              {(() => {
                const cfg = getElementConfig('sres');
                return (
                  <div
                    className="absolute uppercase tracking-wide truncate select-none pointer-events-none"
                    style={{
                      left: `${cfg.x}mm`,
                      top: `${cfg.y}mm`,
                      width: `${cfg.width}mm`,
                      height: '5.8mm',
                      lineHeight: '5.8mm',
                      fontSize: `${cfg.fontSize}pt`,
                      fontWeight: 500,
                      color: '#000000',
                    }}
                  >
                    {customSres || (isMayorista ? 'Cliente Mayorista' : 'Consumidor Final')}
                  </div>
                );
              })()}

              {/* 3. Empresa (Company / Vehicle / CUIT) - Identical on all sheets */}
              {(() => {
                const cfg = getElementConfig('empresa');
                return (
                  <div
                    className="absolute uppercase truncate select-none pointer-events-none"
                    style={{
                      left: `${cfg.x}mm`,
                      top: `${cfg.y}mm`,
                      width: `${cfg.width}mm`,
                      height: '5.8mm',
                      lineHeight: '5.8mm',
                      fontSize: `${cfg.fontSize}pt`,
                      fontWeight: 400,
                      color: '#000000',
                    }}
                  >
                    {customEmpresa}
                  </div>
                );
              })()}

              {/* 4. Celular - Identical on all sheets */}
              {(() => {
                const cfgCel = getElementConfig('cel');
                return (
                  <div
                    className="absolute font-mono truncate select-none pointer-events-none"
                    style={{
                      left: `${cfgCel.x}mm`,
                      top: `${cfgCel.y}mm`,
                      width: `${cfgCel.width}mm`,
                      height: '5.8mm',
                      lineHeight: '5.8mm',
                      fontSize: `${cfgCel.fontSize}pt`,
                      fontWeight: 700,
                      color: '#000000',
                    }}
                  >
                    {customCel || '-'}
                  </div>
                );
              })()}

              {/* 5. Localidad - Identical on all sheets */}
              {(() => {
                const cfgLoc = getElementConfig('localidad');
                return (
                  <div
                    className="absolute uppercase truncate select-none pointer-events-none"
                    style={{
                      left: `${cfgLoc.x}mm`,
                      top: `${cfgLoc.y}mm`,
                      width: `${cfgLoc.width}mm`,
                      height: '5.8mm',
                      lineHeight: '5.8mm',
                      fontSize: `${cfgLoc.fontSize}pt`,
                      fontWeight: 400,
                      color: '#000000',
                    }}
                  >
                    {customLocalidad}
                  </div>
                );
              })()}

              {/* 6. Ruled Lines for this sheet: Indices 0 to 9 (Maximum 10 lines) */}
              {/* Sized to comfortably fill the 8.6mm physical ruled row with dense, highly-legible body typography */}
              {page.lines.map((line, lineIndex) => {
                const lineKey = `line-${lineIndex}`;
                const cfg = getElementConfig(lineKey);
                const effectiveFontSize = cfg.fontSize || line.fontSize || 12.0;

                return (
                  <div
                    key={`${page.pageIndex}-${line.id}-${lineIndex}`}
                    className="absolute flex items-center justify-between select-none pointer-events-none"
                    style={{
                      left: `${cfg.x}mm`,
                      top: `${cfg.y}mm`,
                      width: `${cfg.width}mm`,
                      height: '6.8mm',
                      lineHeight: '6.8mm',
                      fontSize: `${effectiveFontSize}pt`,
                      color: line.color || '#000000',
                      fontFamily: "'Atkinson Hyperlegible', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif",
                      overflow: 'hidden',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    <AutoFitPrimaryText
                      text={line.primaryText}
                      isBold={line.isBold}
                      baseFontSize={effectiveFontSize}
                    />
                    {renderSecondaryText(line)}
                  </div>
                );
              })}

              {/* 7. Condiciones de venta (Identical on all sheets — 2 compact lines inside the same slot) */}
              {(() => {
                const cfg = getElementConfig('condiciones');
                const fittedFontSize = Math.min(cfg.fontSize, 7.6);
                return (
                  <div
                    className="absolute uppercase overflow-hidden select-none pointer-events-none flex flex-col justify-center"
                    style={{
                      left: `${cfg.x}mm`,
                      top: `${cfg.y - 0.6}mm`,
                      width: `${cfg.width}mm`,
                      height: '6.8mm',
                      lineHeight: 1.08,
                      fontSize: `${fittedFontSize}pt`,
                      fontWeight: 700,
                      color: '#000000',
                      whiteSpace: 'pre-line',
                      fontFamily: "'Atkinson Hyperlegible', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif",
                    }}
                  >
                    {customCondiciones}
                  </div>
                );
              })()}

              {/* 8. Renglón Fecha de Colocación (Identical on all sheets): Validez a la derecha */}
              {(() => {
                const cfg = getElementConfig('validezPresupuesto');
                return (
                  <div
                    className="absolute uppercase truncate select-none text-right flex items-center justify-end pointer-events-none"
                    style={{
                      left: `${cfg.x}mm`,
                      top: `${cfg.y}mm`,
                      width: `${cfg.width}mm`,
                      height: '5.5mm',
                      lineHeight: '5.5mm',
                      fontSize: `${cfg.fontSize}pt`,
                      fontWeight: 700,
                      color: '#000000',
                    }}
                  >
                    <span>{customValidez}</span>
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      </div>
    );
  };

  const visiblePages =
    activePageView === 'all'
      ? paginatedPages
      : paginatedPages.filter((p) => p.pageIndex === activePageView);

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 overflow-y-auto animate-fadeIn"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-slate-100 border border-slate-200 shadow-2xl max-w-5xl w-full max-h-[96vh] md:h-[94vh] flex flex-col rounded-2xl overflow-hidden">
        {/* Modal Header */}
        <header className="px-3.5 sm:px-5 py-3 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-2.5 flex-shrink-0 border-b border-slate-800">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-sky-500/20 border border-sky-400/30 flex items-center justify-center text-sky-300 shrink-0">
              <FileText className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-bold text-sm sm:text-base text-white tracking-tight truncate">
                  Hoja A5 Preimpresa
                </h3>
                {totalPages > 1 && (
                  <span className="px-2 py-0.5 bg-amber-500/20 text-amber-200 border border-amber-400/30 text-[11px] font-bold rounded-lg flex items-center gap-1">
                    <Layers className="w-3 h-3" />
                    {totalPages} hojas
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400 truncate">
                Alineado a los 10 renglones de la resma física
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap justify-end">
            {/* Toggle Total General */}
            <button
              type="button"
              onClick={() => setIncludeTotal(!includeTotal)}
              className={`min-h-[40px] px-3 rounded-xl border font-semibold flex items-center gap-1.5 cursor-pointer text-xs transition-colors ${
                includeTotal
                  ? 'bg-emerald-600 text-white border-emerald-500'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
              }`}
              title={includeTotal ? 'Ocultar Total General en la hoja A5' : 'Mostrar Total General en la hoja A5'}
            >
              <FileText className="w-4 h-4 shrink-0" />
              <span>{includeTotal ? 'Total visible' : 'Total oculto'}</span>
            </button>

            {/* Guide toggle */}
            <button
              type="button"
              onClick={() => setShowGuideImage(!showGuideImage)}
              className={`min-h-[40px] px-3 rounded-xl border font-semibold flex items-center gap-1.5 cursor-pointer text-xs transition-colors ${
                showGuideImage
                  ? 'bg-sky-600 text-white border-sky-500'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
              }`}
              title="Mostrar u ocultar la guía de la hoja física en pantalla"
            >
              {showGuideImage ? <Eye className="w-4 h-4 shrink-0" /> : <EyeOff className="w-4 h-4 shrink-0 text-slate-400" />}
              <span className="hidden sm:inline">{showGuideImage ? 'Ocultar guía' : 'Ver guía'}</span>
            </button>

            {/* Edit details toggle */}
            <button
              type="button"
              onClick={() => setShowDataEditor(!showDataEditor)}
              className={`min-h-[40px] px-3 rounded-xl border font-semibold flex items-center gap-1.5 cursor-pointer text-xs transition-colors ${
                showDataEditor
                  ? 'bg-slate-700 text-white border-slate-600'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
              }`}
              title="Editar datos de cabecera y notas"
            >
              <span>Datos</span>
              {showDataEditor ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={onClose}
              className="min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-300 hover:text-white hover:bg-slate-800 rounded-xl cursor-pointer transition-colors"
              aria-label="Cerrar ventana"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </header>

        {/* Multi-page Navigation Bar */}
        {totalPages > 1 && (
          <div className="bg-white px-4 py-2.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="font-bold text-slate-700 flex items-center gap-1.5 mr-1">
                <Layers className="w-4 h-4 text-sky-600" />
                Hojas A5:
              </span>
              <button
                type="button"
                onClick={() => setActivePageView('all')}
                className={`min-h-[36px] px-3 rounded-xl font-bold text-xs cursor-pointer transition-colors ${
                  activePageView === 'all'
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200 border border-slate-200'
                }`}
              >
                Ver todas ({totalPages})
              </button>
              {paginatedPages.map((p) => (
                <button
                  key={`page-btn-${p.pageIndex}`}
                  type="button"
                  onClick={() => setActivePageView(p.pageIndex)}
                  className={`min-h-[36px] px-3 rounded-xl font-bold text-xs cursor-pointer transition-colors ${
                    activePageView === p.pageIndex
                      ? 'bg-sky-600 text-white shadow-xs'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200 border border-slate-200'
                  }`}
                >
                  Hoja {p.pageIndex + 1}
                </button>
              ))}
            </div>

            <span className="text-xs text-slate-500">
              Máximo 10 renglones por hoja.
            </span>
          </div>
        )}

        {/* Collapsible Client, Date & Conditions Editor */}
        {showDataEditor && (
          <div className="bg-white border-b border-slate-200 p-3.5 sm:p-4 text-xs space-y-3 animate-fadeIn">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
              <span className="font-bold text-xs text-slate-800">
                Datos de cabecera (se aplican a todas las hojas)
              </span>
              <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200 text-xs">
                <button
                  type="button"
                  onClick={() => setDateMode('circles')}
                  className={`min-h-[32px] px-2.5 rounded-lg font-bold cursor-pointer transition-colors ${
                    dateMode === 'circles' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Fecha en círculos
                </button>
                <button
                  type="button"
                  onClick={() => setDateMode('inline')}
                  className={`min-h-[32px] px-2.5 rounded-lg font-bold cursor-pointer transition-colors ${
                    dateMode === 'inline' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Fecha en línea
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              <div>
                <label className="text-[11px] font-bold text-slate-600 block mb-1">N° Presupuesto</label>
                <input
                  type="text"
                  value={customPresupuestoNro}
                  onChange={(e) => setCustomPresupuestoNro(e.target.value)}
                  className="w-full min-h-[40px] bg-slate-50 focus:bg-white border border-slate-300 focus:border-sky-500 px-3 py-1.5 text-sm sm:text-xs rounded-xl font-mono font-bold text-slate-900 outline-none"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-600 block mb-1">Fecha (D / M / A)</label>
                <div className="flex items-center gap-1">
                  <input
                    type="text"
                    maxLength={2}
                    value={customDay}
                    onChange={(e) => setCustomDay(e.target.value)}
                    className="w-12 min-h-[40px] bg-slate-50 focus:bg-white border border-slate-300 focus:border-sky-500 px-1 py-1.5 text-sm sm:text-xs rounded-xl font-mono font-bold text-center text-slate-900 outline-none"
                  />
                  <span className="text-slate-400 font-bold">/</span>
                  <input
                    type="text"
                    maxLength={2}
                    value={customMonth}
                    onChange={(e) => setCustomMonth(e.target.value)}
                    className="w-12 min-h-[40px] bg-slate-50 focus:bg-white border border-slate-300 focus:border-sky-500 px-1 py-1.5 text-sm sm:text-xs rounded-xl font-mono font-bold text-center text-slate-900 outline-none"
                  />
                  <span className="text-slate-400 font-bold">/</span>
                  <input
                    type="text"
                    maxLength={4}
                    value={customYear}
                    onChange={(e) => setCustomYear(e.target.value)}
                    className="flex-1 min-w-[56px] min-h-[40px] bg-slate-50 focus:bg-white border border-slate-300 focus:border-sky-500 px-1 py-1.5 text-sm sm:text-xs rounded-xl font-mono font-bold text-center text-slate-900 outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-600 block mb-1">Sres (Cliente)</label>
                <input
                  type="text"
                  value={customSres}
                  onChange={(e) => setCustomSres(e.target.value)}
                  className="w-full min-h-[40px] bg-slate-50 focus:bg-white border border-slate-300 focus:border-sky-500 px-3 py-1.5 text-sm sm:text-xs rounded-xl font-bold text-slate-900 outline-none"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-600 block mb-1">Empresa / Vehículo</label>
                <input
                  type="text"
                  value={customEmpresa}
                  onChange={(e) => setCustomEmpresa(e.target.value)}
                  className="w-full min-h-[40px] bg-slate-50 focus:bg-white border border-slate-300 focus:border-sky-500 px-3 py-1.5 text-sm sm:text-xs rounded-xl text-slate-900 outline-none"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-600 block mb-1">Celular</label>
                <input
                  type="text"
                  value={customCel}
                  onChange={(e) => setCustomCel(e.target.value)}
                  className="w-full min-h-[40px] bg-slate-50 focus:bg-white border border-slate-300 focus:border-sky-500 px-3 py-1.5 text-sm sm:text-xs rounded-xl font-mono text-slate-900 outline-none"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-600 block mb-1">Localidad</label>
                <input
                  type="text"
                  value={customLocalidad}
                  onChange={(e) => setCustomLocalidad(e.target.value)}
                  className="w-full min-h-[40px] bg-slate-50 focus:bg-white border border-slate-300 focus:border-sky-500 px-3 py-1.5 text-sm sm:text-xs rounded-xl text-slate-900 outline-none"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-600 block mb-1">Condiciones (2 renglones)</label>
                <textarea
                  rows={2}
                  value={customCondiciones}
                  onChange={(e) => setCustomCondiciones(e.target.value)}
                  className="w-full bg-slate-50 focus:bg-white border border-slate-300 focus:border-sky-500 px-3 py-1.5 text-sm sm:text-xs rounded-xl font-semibold text-slate-900 outline-none resize-none leading-tight"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-600 block mb-1">Validez</label>
                <input
                  type="text"
                  value={customValidez}
                  onChange={(e) => setCustomValidez(e.target.value)}
                  className="w-full min-h-[40px] bg-slate-50 focus:bg-white border border-slate-300 focus:border-sky-500 px-3 py-1.5 text-sm sm:text-xs rounded-xl font-semibold text-slate-900 outline-none"
                />
              </div>
            </div>
          </div>
        )}

        {/* Main Content Area: Document View */}
        <div
          ref={previewContainerRef}
          className="flex-1 overflow-auto md:overflow-hidden p-3 sm:p-4 bg-slate-200/70 flex flex-col items-center justify-start min-h-0"
        >
          {exportSuccess && (
            <div className="mb-3 px-4 py-2 bg-emerald-600 text-white text-xs font-bold rounded-xl shadow-md animate-fadeIn flex items-center gap-2 shrink-0">
              <Check className="w-4 h-4 text-emerald-100" />
              <span>{exportSuccess}</span>
            </div>
          )}

          <ScaledPreview paddingX={16} paddingY={16} framed={false}>
            <div className="flex flex-col items-center gap-4">
              {visiblePages.map((page) => renderA5Sheet(page))}
            </div>
          </ScaledPreview>
        </div>

        {/* Modal Footer */}
        <footer className="p-3 sm:p-4 bg-white border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-2.5 flex-shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="w-full sm:w-auto min-h-[44px] px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 rounded-xl font-bold text-xs cursor-pointer flex items-center justify-center gap-1.5 transition-colors"
          >
            <ArrowLeft className="w-4 h-4 text-slate-600" />
            <span>Volver</span>
          </button>

          <div className="w-full sm:w-auto flex items-center justify-end gap-2 flex-wrap">
            <button
              type="button"
              onClick={handleDownloadImage}
              disabled={isExporting}
              className="flex-1 sm:flex-initial min-h-[44px] py-2 px-4 bg-sky-600 hover:bg-sky-700 text-white rounded-xl font-bold text-xs flex items-center justify-center gap-2 cursor-pointer transition-colors disabled:opacity-50 shadow-xs"
              title={
                totalPages > 1
                  ? `Descargar las ${totalPages} hojas como imágenes PNG`
                  : 'Descargar imagen PNG A5'
              }
            >
              <Download className="w-4 h-4" />
              <span>
                Descargar imagen{totalPages > 1 ? ` (${totalPages})` : ''}
              </span>
            </button>

            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={isExporting}
              className="flex-1 sm:flex-initial min-h-[44px] py-2 px-5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold text-xs flex items-center justify-center gap-2 cursor-pointer transition-colors disabled:opacity-50 shadow-xs"
              title={
                totalPages > 1
                  ? `Descargar PDF A5 con ${totalPages} páginas`
                  : 'Descargar PDF A5 listo para imprimir'
              }
            >
              <FileText className="w-4 h-4" />
              <span>
                Descargar PDF A5{totalPages > 1 ? ` (${totalPages})` : ''}
              </span>
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
};
