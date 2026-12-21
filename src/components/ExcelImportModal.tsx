import React, { useState, useRef, useMemo } from 'react';
import {
  X,
  Upload,
  FileSpreadsheet,
  CheckCircle2,
  AlertTriangle,
  Download,
  Layers,
  PlusCircle,
  RotateCcw,
  ArrowRight,
  Sparkles,
  Loader2,
  SlidersHorizontal,
  ChevronDown,
  ChevronUp,
  Check,
  Search,
  Eye,
  EyeOff,
} from 'lucide-react';
import { Tire } from '../types';
import {
  parseExcelFile,
  applyImportMode,
  downloadSampleExcelTemplate,
  exportCatalogToXlsx,
  VerificationReport,
  ImportMode,
  ColumnMappingResult,
  reparseWithCustomMapping,
  CuotasPolicy,
  changeActiveSheetView,
  toggleSheetSelection,
  updateSheetTargetBranch,
} from '../utils/excelParser';
import { matchTiresBatch, isIdenticalModel } from '../utils/tireMatcher';
import { inferTireSegment } from '../utils/tireSegment';
import { formatCurrency, getBrandBadgeClass } from '../utils/formatters';

interface ExcelImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentTires: Tire[];
  onImportComplete: (
    newTires: Tire[],
    summary: {
      mode: ImportMode;
      addedCount: number;
      updatedCount: number;
      summedUnits: number;
      fileName: string;
      unmatchedTires?: import('../types').Tire[];
    }
  ) => void;
}

export function getTireSearchScore(t: Tire, query: string): number {
  const cleanStr = (s: string) => (s || '').toLowerCase().trim();
  
  // Normalization 1: replace punctuation and typical separators with spaces
  const normalizeWithSpaces = (s: string) => {
    return cleanStr(s)
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "") // remove accents
      .replace(/[\/\-\_\.\,\+]/g, ' ') // replace punctuation separators with spaces
      .replace(/\s+/g, ' '); // collapse duplicate spaces
  };

  // Normalization 2: purely alphanumeric, no spaces
  const normalizeAlphanumericOnly = (s: string) => {
    return cleanStr(s)
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]/g, '');
  };

  const qRaw = cleanStr(query);
  if (!qRaw) return 0;

  const qSpaced = normalizeWithSpaces(query);
  const qAlpha = normalizeAlphanumericOnly(query);

  const tBrand = cleanStr(t.marca);
  const tModel = cleanStr(t.modelo);
  const tDims = cleanStr(t.dimensiones);
  const tRodado = cleanStr(t.rodado);
  const tCode = cleanStr(t.codigo);

  const tCombinedSpaced = normalizeWithSpaces(`${tBrand} ${tModel} ${tDims} ${tRodado} ${tCode}`);
  const tCombinedAlpha = normalizeAlphanumericOnly(`${tBrand}${tModel}${tDims}${tRodado}${tCode}`);

  let score = 0;

  // 1. Exact or startsWith matches on key fields (highest priority)
  if (tBrand === qRaw || tModel === qRaw || tDims === qRaw) {
    score += 100;
  }
  if (tCombinedSpaced === qSpaced) {
    score += 80;
  }
  
  // 2. Substring matches on the full raw / alphanumeric query
  if (tCombinedSpaced.includes(qSpaced)) {
    score += 50;
  } else if (tCombinedAlpha.includes(qAlpha)) {
    score += 45;
  }

  // 3. Token-based matching (contextual match)
  // Split query by spaces
  const tokens = qSpaced.split(' ').filter(token => token.length > 0);
  if (tokens.length > 0) {
    let matchedTokensCount = 0;
    tokens.forEach(token => {
      // Check if token matches as a whole word or substring in combined space-separated target
      if (tCombinedSpaced.includes(token)) {
        matchedTokensCount++;
        // Extra points if it matches brand/model/dimensions directly
        if (normalizeWithSpaces(tBrand).includes(token)) score += 10;
        if (normalizeWithSpaces(tModel).includes(token)) score += 10;
        if (normalizeWithSpaces(tDims).includes(token)) score += 15; // Dimensions are very important
      } else {
        // Try alphanumeric matching for this single token
        const tokenAlpha = normalizeAlphanumericOnly(token);
        if (tokenAlpha && tCombinedAlpha.includes(tokenAlpha)) {
          matchedTokensCount++;
          score += 5;
        }
      }
    });

    // Substantial bonus if ALL tokens of the query match!
    if (matchedTokensCount === tokens.length) {
      score += 40;
    } else if (matchedTokensCount > 0) {
      // Partial token matches get scaled score
      score += (matchedTokensCount / tokens.length) * 20;
    }
  }

  return score;
}

export const ExcelImportModal: React.FC<ExcelImportModalProps> = ({
  isOpen,
  onClose,
  currentTires,
  onImportComplete,
}) => {
  const [file, setFile] = useState<File | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [parsingProgress, setParsingProgress] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<VerificationReport | null>(null);
  const [selectedMode, setSelectedMode] = useState<ImportMode>('merge');
  const [isDragging, setIsDragging] = useState(false);
  const [showAdvancedMapping, setShowAdvancedMapping] = useState(true);
  const [cuotasPolicy, setCuotasPolicy] = useState<CuotasPolicy>('use_detected');
  const [showSmartMatchDetails, setShowSmartMatchDetails] = useState(false);
  const [similarDecisions, setSimilarDecisions] = useState<Record<string, 'merge' | 'new'>>({});
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [customMatchedTires, setCustomMatchedTires] = useState<Record<string, Tire>>({});
  const [searchQueries, setSearchQueries] = useState<Record<string, string>>({});
  const [activeSearchId, setActiveSearchId] = useState<string | null>(null);

  const [aiMatchResults, setAiMatchResults] = useState<Array<{
    imported: Tire;
    matched: Tire | null;
    score: number;
    reason: string;
    matchType: string;
  }> | null>(null);

  const [aiLoading, setAiLoading] = useState(false);

  // Instant non-blocking tire matching using canonical dimensions, brand aliases and model similarity
  // Runs in ~15ms without locking the UI or launching dozens of sequential HTTP calls
  const performInstantMatching = (parsedTires: Tire[]) => {
    setAiLoading(true);
    setError(null);
    setTimeout(() => {
      try {
        const localBatch = matchTiresBatch(parsedTires, currentTires);
        const claimedTruckIds = new Map<string, number>();

        const refined = localBatch.map((item) => {
          const impSeg = inferTireSegment(item.imported);
          if (item.matched && inferTireSegment(item.matched) !== impSeg) {
            return {
              ...item,
              matched: null,
              score: 0,
              reason: 'Segmento diferente (Calle vs Camión)',
              matchType: 'none',
            };
          }
          if (impSeg === 'camion' && item.matched) {
            const prevPrice = claimedTruckIds.get(item.matched.id);
            if (prevPrice !== undefined && Math.abs((item.imported.precioContado || 0) - prevPrice) > 1) {
              return {
                ...item,
                matched: null,
                score: 0,
                reason: 'Variante de precio distinta en camión (se conserva separada)',
                matchType: 'none',
              };
            }
            claimedTruckIds.set(item.matched.id, item.imported.precioContado || 0);
          }
          return {
            ...item,
            matchType: String(item.matchType),
          };
        });

        setAiMatchResults(refined);
      } catch (err: any) {
        console.warn('Fallo en emparejamiento inteligente:', err);
      } finally {
        setAiLoading(false);
      }
    }, 10);
  };

  // Trigger instant matching when parsed tires change without network lag
  React.useEffect(() => {
    if (report && report.allParsedTires.length > 0) {
      performInstantMatching(report.allParsedTires);
    } else {
      setAiMatchResults(null);
    }
  }, [report?.allParsedTires]);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Real-time batch analysis of contextual tire matches using Gemini AI
  const smartMatchAnalysis = useMemo(() => {
    if (!aiMatchResults) return null;
    const matched = aiMatchResults.filter((b) => b.matched && b.score >= 0.80);
    const newItems = aiMatchResults.filter((b) => !b.matched || b.score < 0.80);
    const totalUnitsToSum = matched.reduce((acc, curr) => acc + (curr.imported.stock || 0), 0);
    return {
      batch: aiMatchResults,
      matched,
      newItems,
      matchedCount: matched.length,
      newCount: newItems.length,
      totalUnitsToSum,
    };
  }, [aiMatchResults]);

  // Identify all discrepancies (similar but not identical models, and unmatched models) that require manual confirmation
  const similarMatches = useMemo(() => {
    if (!report || report.allParsedTires.length === 0) return [];
    if (!smartMatchAnalysis) return [];

    return smartMatchAnalysis.batch.filter((item) => {
      // If no match was found at all, it's unmatched -> discrepancy!
      if (!item.matched || item.score < 0.80) return true;

      // If a match was found, check if it is exact identical
      const isIdentical = isIdenticalModel(
        item.imported.modelo,
        item.matched.modelo,
        item.imported.marca,
        item.matched.marca
      );
      // If not identical, it's a similar model -> discrepancy!
      return !isIdentical;
    });
  }, [report, smartMatchAnalysis, selectedMode]);

  // Grouped confirmation state & filters (Permite agrupar y ocultar los que ya están confirmados y dejar solo los pendientes)
  const [confirmationFilter, setConfirmationFilter] = useState<'pending' | 'all' | 'confirmed'>('pending');
  const [showConfirmedGroup, setShowConfirmedGroup] = useState<boolean>(false);

  const pendingMatches = useMemo(() => {
    return similarMatches.filter((item) => !similarDecisions[item.imported.id]);
  }, [similarMatches, similarDecisions]);

  const confirmedMatches = useMemo(() => {
    return similarMatches.filter((item) => Boolean(similarDecisions[item.imported.id]));
  }, [similarMatches, similarDecisions]);

  // Bulk confirmation handlers
  const handleMergeAllSuggested = () => {
    setSimilarDecisions((prev) => {
      const next = { ...prev };
      similarMatches.forEach((item) => {
        const activeTire = customMatchedTires[item.imported.id] || item.matched;
        if (activeTire) {
          next[item.imported.id] = 'merge';
        }
      });
      return next;
    });
  };

  const handleCreateAllRemainingAsNew = () => {
    setSimilarDecisions((prev) => {
      const next = { ...prev };
      similarMatches.forEach((item) => {
        if (!next[item.imported.id]) {
          next[item.imported.id] = 'new';
        }
      });
      return next;
    });
  };

  if (!isOpen) return null;

  const handleFileChange = async (selectedFile: File) => {
    setError(null);
    setIsLoading(true);
    setParsingProgress('Iniciando lectura del archivo...');
    try {
      const parsedReport = await parseExcelFile(selectedFile, (msg) => {
        setParsingProgress(msg);
      });
      if (parsedReport.validRowsCount === 0) {
        throw new Error(
          'No se encontraron filas de neumáticos válidas con marca o medida en el archivo.'
        );
      }
      setFile(selectedFile);
      setReport(parsedReport);
      setCuotasPolicy(parsedReport.cuotasPolicy || 'use_detected');
      setSimilarDecisions({});
      setCustomMatchedTires({});
      setSearchQueries({});
      setActiveSearchId(null);
      setStep(1);
    } catch (err: any) {
      console.error('Error al procesar el archivo Excel:', err);
      setError(
        err.message ||
          'No se pudo leer el archivo. Verificá que sea un Excel (.xlsx, .xls) o CSV válido.'
      );
      setReport(null);
    } finally {
      setIsLoading(false);
      setParsingProgress('');
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      handleFileChange(e.dataTransfer.files[0]);
    }
  };

  const handleResetFile = () => {
    setFile(null);
    setReport(null);
    setError(null);
    setSimilarDecisions({});
    setCustomMatchedTires({});
    setSearchQueries({});
    setActiveSearchId(null);
    setStep(1);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleSheetViewChange = (newView: number | 'all') => {
    if (!report) return;
    const updated = changeActiveSheetView(report, newView);
    setReport(updated);
  };

  const handleToggleSheet = (sheetIndex: number) => {
    if (!report) return;
    const updated = toggleSheetSelection(report, sheetIndex);
    setReport(updated);
  };

  const handleColumnMappingChange = (field: keyof ColumnMappingResult, value: string) => {
    if (!report) return;
    const updatedMapping: ColumnMappingResult = {
      ...report.currentMapping,
      [field]: value === '__NONE__' ? undefined : value,
    };
    const updatedReport = reparseWithCustomMapping(report, updatedMapping, cuotasPolicy);
    setReport(updatedReport);
  };

  const handleCuotasPolicyChange = (newPolicy: CuotasPolicy) => {
    if (!report) return;
    setCuotasPolicy(newPolicy);
    const updatedReport = reparseWithCustomMapping(report, report.currentMapping, newPolicy);
    setReport(updatedReport);
  };

  const handleResetToAIMapping = async () => {
    if (!file) return;
    await handleFileChange(file);
  };

  const handleConfirmImport = () => {
    if (!report || report.allParsedTires.length === 0) return;

    // If similar matches or unmatched items are found, and we are not in confirmation step yet,
    // we pause/stop the process and request confirmation!
    if (similarMatches.length > 0 && step === 1) {
      // Prepopulate unmatched tires with 'new' so the user doesn't have to click them one-by-one,
      // but they are still visible and editable!
      const initialDecisions = { ...similarDecisions };
      similarMatches.forEach((item) => {
        const id = item.imported.id;
        if (!initialDecisions[id]) {
          // If unmatched (no matched tire or score is below threshold), default to 'new'
          if (!item.matched || item.score < 0.80) {
            initialDecisions[id] = 'new';
          }
        }
      });
      setSimilarDecisions(initialDecisions);
      setStep(2);
      setError(null);
      return;
    }

    // Verify all similar matches have a decided selection
    if (step === 2) {
      const unresolved = similarMatches.filter((item) => !similarDecisions[item.imported.id]);
      if (unresolved.length > 0) {
        setError(
          `Por favor, selecciona una acción para cada uno de los ${unresolved.length} modelos en conflicto.`
        );
        return;
      }
    }

    try {
      const result = applyImportMode(
        currentTires,
        report.allParsedTires,
        selectedMode,
        similarDecisions,
        customMatchedTires
      );

      // Auto-download updated Excel catalog upon successful confirmation
      try {
        const dateStr = new Date().toISOString().slice(0, 10);
        exportCatalogToXlsx(result.updatedTires, `Catalogo_Actualizado_${dateStr}.xlsx`);
      } catch (exportErr) {
        console.warn('Could not auto-download excel catalog:', exportErr);
      }

      onImportComplete(result.updatedTires, {
        mode: selectedMode,
        addedCount: result.addedCount,
        updatedCount: result.updatedCount,
        summedUnits: result.summedUnits,
        fileName: report.fileName,
        unmatchedTires: result.unmatchedTires,
      });

      onClose();
    } catch (err: any) {
      console.error('Error applying import:', err);
      setError(`Error al confirmar e importar: ${err?.message || err}`);
    }
  };

  
  const missingBrandsCount = report?.sampleTires.filter(t => !t.marca || t.marca === 'Desconocido' || t.marca === '').length || 0;

  return (
    <div
      id="excel-import-modal-backdrop"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/40 backdrop-blur-xs overflow-y-auto"
    >
      {/* Hidden Global File Input for 1-click Change File from anywhere */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".xlsx, .xls, .csv, application/vnd.openxmlformats-officedocument.spreadsheetml.sheet, application/vnd.ms-excel"
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            handleFileChange(e.target.files[0]);
          }
        }}
      />

      <div className="bg-slate-100 border border-slate-200 w-full max-w-4xl shadow-xl flex flex-col my-auto rounded-2xl text-[#262626]">
        {/* Header Ribbon */}
        <div className="px-4 py-2.5 bg-slate-200 border-b border-slate-200 flex items-center justify-between flex-shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <FileSpreadsheet className="w-4 h-4 text-[#2e7d32] shrink-0" />
            <span className="text-xs font-semibold text-[#262626] uppercase tracking-wider whitespace-nowrap">
              Importar / Cargar Archivo Excel
            </span>
            {report && (
              <span
                className="hidden md:inline-block px-2 py-0.5 bg-white border border-slate-200 text-[10px] font-mono text-[#333333] truncate max-w-[200px]"
                title={report.fileName}
              >
                {report.fileName}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {report && (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-2.5 py-1 bg-[#262626] hover:bg-[#111111] active:scale-95 text-[#f7f6f2] text-[11px] font-bold flex items-center gap-1.5 transition-all shadow-xs cursor-pointer border border-[#111111]"
                title="Seleccionar otro archivo Excel de tu equipo"
              >
                <Upload className="w-3.5 h-3.5 text-emerald-300" />
                <span>Cambiar Excel</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1 text-[#555555] hover:text-[#111111] hover:bg-slate-200 transition-colors rounded-2xl cursor-pointer"
              title="Cerrar modal"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Stepper */}
        <div className="flex border-b border-slate-200 bg-slate-100">
          {[
            { id: 1, label: 'Paso 1: Configuración' },
            { id: 2, label: 'Confirmación manual' },
            { id: 3, label: 'Paso 2: Finalización' },
          ].map((s) => (
            <div
              key={s.id}
              className={`flex-1 py-2 text-center text-[10px] font-bold uppercase tracking-wider ${
                step === s.id
                  ? 'bg-slate-200 text-[#262626] border-b-2 border-[#2e7d32]'
                  : 'text-gray-500 bg-slate-100'
              }`}
            >
              {s.label}
            </div>
          ))}
        </div>

        {/* Modal Body */}
        <div className="p-4 sm:p-5 space-y-4 text-xs overflow-y-auto max-h-[82vh]">
          {/* STEP 1: Configuration / Upload */}
          {step === 1 && !report && (
            <div className="space-y-4">
              {/* Drag and Drop Zone */}
              <div
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                className={`border-2 border-dashed p-8 text-center cursor-pointer transition-colors ${
                  isDragging
                    ? 'border-[#2e7d32] bg-[#eef7ee]'
                    : 'border-slate-200 hover:border-[#888888] bg-slate-50'
                }`}
              >
                <div className="flex flex-col items-center justify-center gap-2">
                  <div className="w-12 h-12 bg-slate-100 border border-slate-200 flex items-center justify-center text-[#2e7d32]">
                    {isLoading ? (
                      <Loader2 className="w-6 h-6 animate-spin text-[#262626]" />
                    ) : (
                      <FileSpreadsheet className="w-6 h-6" />
                    )}
                  </div>
                  <div>
                    <p className="text-xs font-bold text-[#111111]">
                      {isLoading
                        ? (parsingProgress || 'El Agente Especialista en Neumáticos está analizando el catálogo...')
                        : 'Hacé clic para seleccionar o arrastrá tu archivo Excel aquí'}
                    </p>
                    <p className="text-[11px] text-[#666666] mt-0.5">
                      {isLoading ? 'Optimizando lectura multi-hoja y extrayendo medidas...' : 'Compatible con formatos .xlsx, .xls y .csv'}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={isLoading}
                    className="mt-2 px-3 py-1.5 bg-[#262626] hover:bg-[#111111] text-[#f7f6f2] font-medium text-xs rounded-2xl border border-[#262626] flex items-center gap-1.5 cursor-pointer shadow-xs"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Examinar en mi equipo</span>
                  </button>
                </div>
              </div>

              {/* Error Message */}
              {error && (
                <div className="p-3 bg-[#fdf2f2] border border-[#f5c6c6] text-[#991b1b] flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold">Error en el archivo</p>
                    <p className="text-[11px] mt-0.5">{error}</p>
                  </div>
                </div>
              )}

              {/* Automatic Cell Verification Guarantee */}
              <div className="p-3 bg-slate-100 border border-slate-200 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[#262626] uppercase text-[10px] tracking-wider flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-[#2e7d32]" />
                    Detección exhaustiva de celdas y cuotas fijas
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      downloadSampleExcelTemplate();
                    }}
                    className="text-[11px] text-[#1e3a5f] hover:underline flex items-center gap-1 font-medium cursor-pointer"
                  >
                    <Download className="w-3 h-3" />
                    <span>Descargar plantilla de ejemplo</span>
                  </button>
                </div>
                <p className="text-[11px] text-[#555555] leading-relaxed">
                  El sistema busca exhaustivamente las columnas de <b>4 Cuotas</b> y <b>20 Cuotas</b> con todas sus variantes (ej. «4», «20», «4 Cuotas», «Cuota 4», «4 ctas», «4 pagos», «Plan 4», «4x», «C4», etc.) y <b>aplica directamente los valores asignados en tu archivo</b> sin recalcular.
                </p>
              </div>
            </div>
          )}

          {/* STEP 2: Manual Confirmation (if discrepancies exist) */}
          {step === 2 && report && (
            <div className="space-y-4">
              {/* Alert Banner */}
              <div className="p-4 bg-amber-50 border border-amber-300 text-amber-900 flex flex-col sm:flex-row items-start justify-between gap-3 shadow-2xs">
                <div className="flex items-start gap-3">
                  <AlertTriangle className="w-5 h-5 text-amber-600 mt-0.5 shrink-0" />
                  <div>
                    <h4 className="font-black text-xs uppercase tracking-wide">
                      Confirmación Manual y Equivalencias ({similarMatches.length} Modelos en total)
                    </h4>
                    <p className="text-[11px] text-amber-800 mt-0.5 leading-relaxed">
                      Revisá los modelos detectados. Los que vayas confirmando se agrupan automáticamente para que puedas ocultarlos y enfocarte solo en los que están pendientes.
                    </p>
                  </div>
                </div>

                {/* Bulk Actions */}
                <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center flex-wrap">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="px-2.5 py-1 bg-white hover:bg-[#f3f0e8] active:scale-95 text-[#262626] font-bold text-[10px] uppercase tracking-wider flex items-center gap-1 cursor-pointer transition-all border border-slate-200"
                    title="Cargar o cambiar el archivo Excel seleccionado"
                  >
                    <Upload className="w-3 h-3 text-[#2e7d32]" />
                    <span>Cambiar Excel</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleMergeAllSuggested}
                    className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white font-bold text-[10px] uppercase tracking-wider flex items-center gap-1 cursor-pointer transition-all border border-emerald-400"
                    title="Asignar 'Unificar' a todos los modelos que tienen sugerencia en catálogo"
                  >
                    <CheckCircle2 className="w-3 h-3 text-[#86efac]" />
                    <span>Unificar Sugeridos</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleCreateAllRemainingAsNew}
                    className="px-2.5 py-1 bg-[#262626] hover:bg-[#333333] active:scale-95 text-white font-bold text-[10px] uppercase tracking-wider flex items-center gap-1 cursor-pointer transition-all border border-[#555555]"
                    title="Asignar 'Crear como Nuevo' a todos los pendientes restantes"
                  >
                    <PlusCircle className="w-3 h-3 text-[#93c5fd]" />
                    <span>Crear Restantes Nuevos</span>
                  </button>
                </div>
              </div>

              {/* Filter Bar & Toggle for Confirmed Items */}
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 bg-slate-100 p-1.5 border border-slate-200">
                <div className="flex items-center gap-1 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setConfirmationFilter('pending')}
                    className={`px-3 py-1 text-xs font-black uppercase tracking-wider flex items-center gap-1.5 cursor-pointer transition-all ${
                      confirmationFilter === 'pending'
                        ? 'bg-slate-900 text-emerald-300 shadow-xs'
                        : 'bg-white text-gray-700 hover:text-black border border-slate-200'
                    }`}
                  >
                    <span>Solo Pendientes</span>
                    <span className={`px-1.5 py-0.2 text-[10px] font-mono font-bold ${
                      confirmationFilter === 'pending' ? 'bg-[#22c55e] text-[#052e16]' : 'bg-amber-100 text-amber-900'
                    }`}>
                      {pendingMatches.length}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setConfirmationFilter('all')}
                    className={`px-3 py-1 text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 cursor-pointer transition-all ${
                      confirmationFilter === 'all'
                        ? 'bg-slate-900 text-emerald-300 shadow-xs'
                        : 'bg-white text-gray-700 hover:text-black border border-slate-200'
                    }`}
                  >
                    <span>Todos</span>
                    <span className="px-1.5 py-0.2 text-[10px] font-mono font-bold bg-gray-200 text-gray-800">
                      {similarMatches.length}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setConfirmationFilter('confirmed')}
                    className={`px-3 py-1 text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 cursor-pointer transition-all ${
                      confirmationFilter === 'confirmed'
                        ? 'bg-slate-900 text-emerald-300 shadow-xs'
                        : 'bg-white text-gray-700 hover:text-black border border-slate-200'
                    }`}
                  >
                    <span>Ya Confirmados</span>
                    <span className={`px-1.5 py-0.2 text-[10px] font-mono font-bold ${
                      confirmationFilter === 'confirmed' ? 'bg-[#22c55e] text-[#052e16]' : 'bg-emerald-100 text-emerald-900'
                    }`}>
                      {confirmedMatches.length}
                    </span>
                  </button>
                </div>

                {/* Quick Toggle to Show/Hide Confirmed items */}
                {confirmedMatches.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowConfirmedGroup((prev) => !prev)}
                    className="text-xs font-bold text-[#1e3a5f] hover:text-[#0f243d] flex items-center gap-1.5 px-2 py-1 bg-white hover:bg-[#f3f0e8] border border-slate-200 cursor-pointer transition-all self-end sm:self-center"
                  >
                    {showConfirmedGroup ? (
                      <>
                        <EyeOff className="w-3.5 h-3.5 text-gray-500" />
                        <span>Ocultar Confirmados ({confirmedMatches.length})</span>
                      </>
                    ) : (
                      <>
                        <Eye className="w-3.5 h-3.5 text-emerald-700" />
                        <span>Ver Confirmados ({confirmedMatches.length})</span>
                      </>
                    )}
                  </button>
                )}
              </div>

              {/* Similarity Resolution List */}
              <div className="space-y-4 max-h-[50vh] overflow-y-auto pr-1">
                
                {/* 1. SECCIÓN DE PENDIENTES */}
                {(confirmationFilter === 'pending' || confirmationFilter === 'all') && (
                  <div className="space-y-3">
                    {pendingMatches.length > 0 ? (
                      <>
                        <div className="flex items-center justify-between pb-1 border-b border-amber-300">
                          <span className="font-black text-xs uppercase tracking-wider text-amber-900 flex items-center gap-1.5">
                            <span className="w-2.5 h-2.5 rounded-full bg-amber-500 animate-pulse" />
                            <span>Modelos Pendientes de Confirmar ({pendingMatches.length})</span>
                          </span>
                          <span className="text-[10px] text-gray-500 font-medium">
                            Elegí "Unificar" o "Crear Nuevo" para cada uno
                          </span>
                        </div>

                        {pendingMatches.map((item, idx) => {
                          const imported = item.imported;
                          const matched = item.matched;
                          const id = imported.id;
                          const decision = similarDecisions[id];
                          const hasCustomSelection = Boolean(customMatchedTires[id]);
                          const activeTire = customMatchedTires[id] || matched;
                          const isSearching = activeSearchId === id;
                          const searchQuery = searchQueries[id] || '';
                          const simPercent = hasCustomSelection ? 100 : Math.round(item.score * 100);

                          return (
                            <div key={`pending-${id}`} className="border-2 border-amber-400 bg-[#fffdfa] p-3 space-y-3 shadow-2xs transition-all">
                              <div className="flex items-center justify-between text-[11px]">
                                <span className="font-black text-amber-900 uppercase tracking-wider text-[10px]">
                                  Pendiente #{idx + 1} • {item.score < 0.50 ? 'Sin Equivalencia' : item.score < 0.80 ? 'Modelo Diferente' : 'Modelo Similar'}
                                </span>
                                {hasCustomSelection ? (
                                  <span className="px-2 py-0.5 bg-blue-100 text-blue-800 text-[10px] font-mono font-bold">
                                    Selección Personalizada (100% Coincidencia)
                                  </span>
                                ) : item.score >= 0.80 ? (
                                  <span className="px-2 py-0.5 bg-amber-100 text-amber-800 text-[10px] font-mono font-bold">
                                    {simPercent}% Similitud Detectada
                                  </span>
                                ) : matched ? (
                                  <span className="px-2 py-0.5 bg-yellow-100 text-yellow-800 text-[10px] font-mono font-bold">
                                    Marca y Medida Coinciden ({simPercent}% Coincidencia)
                                  </span>
                                ) : (
                                  <span className="px-2 py-0.5 bg-red-100 text-red-800 text-[10px] font-mono font-bold">
                                    Sin Coincidencia en Catálogo
                                  </span>
                                )}
                              </div>

                              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                {/* Imported from Excel */}
                                <div className="p-2.5 bg-white border border-slate-200">
                                  <div className="text-[9px] uppercase font-bold text-gray-400 tracking-wider mb-1">
                                    Datos del Archivo Excel
                                  </div>
                                  <div className="text-xs font-bold text-[#111111]">
                                    {imported.marca} {imported.modelo}
                                  </div>
                                  <div className="text-[11px] text-[#555555] font-mono mt-0.5 tabular-nums">
                                    {imported.dimensiones} · {imported.rodado} · {inferTireSegment(imported) === 'camion' ? 'Camión' : 'Calle'}
                                  </div>
                                  <div className="text-[10px] text-gray-600 mt-1 font-mono tabular-nums">
                                    Contado: <b className="text-[#111111]">{formatCurrency(imported.precioContado || 0)}</b> · Stock Excel: <b className="text-[#111111]">{imported.stock !== undefined ? imported.stock : ((imported.stockLocal || 0) + (imported.stockSantaRosa || 0) + (imported.stockAmerica || 0))}</b> un.
                                  </div>
                                </div>

                                {/* Existing in Catalog / Manual Selection */}
                                <div className="p-2.5 bg-slate-100 border border-slate-200 flex flex-col justify-between">
                                  {activeTire ? (
                                    <div>
                                      <div className="flex items-center justify-between gap-1 mb-1">
                                        <div className="text-[9px] uppercase font-bold text-gray-500 tracking-wider">
                                          {hasCustomSelection ? 'Neumático Seleccionado' : 'Sugerencia en Catálogo Actual'}
                                        </div>
                                        {hasCustomSelection && (
                                          <span className="px-1 py-0.2 bg-blue-100 text-blue-800 text-[8px] font-bold uppercase tracking-wider">
                                            Manual
                                          </span>
                                        )}
                                      </div>
                                      <div className="text-xs font-bold text-[#111111]">
                                        {activeTire.marca} {activeTire.modelo}
                                      </div>
                                      <div className="text-[11px] text-[#555555] font-mono mt-0.5 tabular-nums">
                                        {activeTire.dimensiones} · {activeTire.rodado} · {inferTireSegment(activeTire) === 'camion' ? 'Camión' : 'Calle'}
                                      </div>
                                      <div className="text-[10px] text-gray-600 mt-1 font-mono tabular-nums">
                                        Contado: <b className="text-[#111111]">{formatCurrency(activeTire.precioContado || 0)}</b> · Stock: <b className="text-[#111111]">{activeTire.stock || 0}</b> un.
                                      </div>
                                    </div>
                                  ) : (
                                    <div className="space-y-1.5">
                                      <div className="text-[9px] uppercase font-bold text-red-600 tracking-wider">
                                        Sin Sugerencia en Catálogo
                                      </div>
                                      <p className="text-[11px] text-gray-600 leading-snug">
                                        No se encontró ningún neumático similar. Se creará como <b>Nuevo</b>. 
                                        Si ya existe en tu catálogo, haz clic abajo para buscarlo y asociarlo manualmente.
                                      </p>
                                    </div>
                                  )}

                                  <div className="mt-3 pt-2 border-t border-[#e2dec9] flex flex-wrap gap-1.5 items-center justify-between">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setActiveSearchId(isSearching ? null : id);
                                        if (!isSearching && !searchQuery) {
                                          setSearchQueries((prev) => ({ ...prev, [id]: imported.marca || '' }));
                                        }
                                      }}
                                      className="text-[10px] text-[#1e3a5f] hover:underline font-bold flex items-center gap-1 cursor-pointer"
                                    >
                                      <Search className="w-3.5 h-3.5 text-[#2e7d32]" />
                                      <span>{isSearching ? 'Cerrar buscador' : '🔍 Elegir otro del catálogo'}</span>
                                    </button>
                                    
                                    {hasCustomSelection && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setCustomMatchedTires((prev) => {
                                            const copy = { ...prev };
                                            delete copy[id];
                                            return copy;
                                          });
                                        }}
                                        className="text-[10px] text-red-600 hover:underline font-medium flex items-center gap-1 cursor-pointer"
                                      >
                                        <RotateCcw className="w-3 h-3" />
                                        <span>Sugerencia original</span>
                                      </button>
                                    )}
                                  </div>
                                </div>
                              </div>

                              {/* Inline Search Panel */}
                              {isSearching && (
                                <div className="p-3 bg-white border-2 border-[#2e7d32] space-y-2.5 animate-fadeIn">
                                  <div className="flex items-center justify-between gap-2">
                                    <div className="font-bold text-[10px] text-[#1e3a5f] uppercase tracking-wider flex items-center gap-1">
                                      <Search className="w-3.5 h-3.5 text-[#2e7d32]" />
                                      <span>Buscar neumático en tu catálogo actual</span>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => setActiveSearchId(null)}
                                      className="text-[10px] text-gray-500 hover:text-gray-800 underline"
                                    >
                                      Cerrar buscador
                                    </button>
                                  </div>
                                  
                                  <div className="relative">
                                    <input
                                      type="text"
                                      value={searchQueries[id] || ''}
                                      onChange={(e) => setSearchQueries((prev) => ({ ...prev, [id]: e.target.value }))}
                                      placeholder="Escribí marca, modelo o medida para filtrar..."
                                      className="w-full text-xs p-1.5 pl-7 bg-slate-50 border border-slate-200 rounded-2xl focus:border-[#2e7d32]"
                                      autoFocus
                                    />
                                    <Search className="w-3.5 h-3.5 text-gray-400 absolute left-2 top-2.5" />
                                  </div>

                                  {/* Search Results list */}
                                  <div className="border border-slate-200 divide-y divide-[#eeebe3] max-h-[160px] overflow-y-auto bg-[#fdfdfc]">
                                    {(() => {
                                      const query = (searchQueries[id] || '').toLowerCase().trim();
                                      if (!query) {
                                        return (
                                          <p className="p-2.5 text-center text-gray-400 text-[10px]">
                                            Comenzá a escribir para buscar (ej: "{imported.marca}" o "{imported.dimensiones}").
                                          </p>
                                        );
                                      }
                                      
                                      const scoredTires = currentTires
                                        .map((t) => ({ tire: t, score: getTireSearchScore(t, query) }))
                                        .filter((item) => item.score > 0)
                                        .sort((a, b) => b.score - a.score)
                                        .map((item) => item.tire);

                                      if (scoredTires.length === 0) {
                                        return (
                                          <p className="p-2.5 text-center text-gray-500 text-[10px]">
                                            No se encontraron neumáticos que coincidan con la búsqueda.
                                          </p>
                                        );
                                      }

                                      return scoredTires.slice(0, 15).map((t) => {
                                        const isCurrentSelected = activeTire?.id === t.id;
                                        return (
                                          <button
                                            key={`search-res-${t.id}`}
                                            type="button"
                                            onClick={() => {
                                              setCustomMatchedTires((prev) => ({ ...prev, [id]: t }));
                                              setSimilarDecisions((prev) => ({ ...prev, [id]: 'merge' }));
                                              setActiveSearchId(null);
                                            }}
                                            className={`w-full text-left p-2 hover:bg-[#e8f3e9] flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                                              isCurrentSelected ? 'bg-[#edf6ee]' : ''
                                            }`}
                                          >
                                            <div className="space-y-0.5">
                                              <div className="font-bold text-xs text-[#111111]">
                                                {t.marca} {t.modelo}
                                              </div>
                                              <div className="text-[10px] text-[#555555] font-mono">
                                                Medida: {t.dimensiones} • Rodado: {t.rodado} {t.indice ? `• ${t.indice}` : ''}
                                              </div>
                                            </div>
                                            <div className="text-right shrink-0">
                                              <span className="px-1.5 py-0.5 bg-slate-100 text-[#444444] text-[9px] font-mono">
                                                Stock: {t.stock} un.
                                              </span>
                                            </div>
                                          </button>
                                        );
                                      });
                                    })()}
                                  </div>
                                </div>
                              )}

                              {/* Interactive Segmented Selector */}
                              <div className="flex flex-col sm:flex-row items-center gap-2 pt-1">
                                <span className="text-[11px] font-bold text-gray-600 shrink-0">
                                  ¿Qué acción deseas realizar?
                                </span>
                                <div className="grid grid-cols-2 gap-2 w-full">
                                  <button
                                    type="button"
                                    disabled={!activeTire}
                                    onClick={() => setSimilarDecisions((prev) => ({ ...prev, [id]: 'merge' }))}
                                    className={`px-3 py-2 text-xs font-bold border transition-all flex items-center justify-center gap-1.5 ${
                                      !activeTire
                                        ? 'bg-gray-100 text-gray-400 border-gray-200 cursor-not-allowed opacity-60'
                                        : decision === 'merge'
                                        ? 'bg-[#e2f0e2] text-[#1e5828] border-[#2e7d32] shadow-xs'
                                        : 'bg-white hover:bg-slate-100 text-gray-700 border-slate-200 cursor-pointer'
                                    }`}
                                  >
                                    <CheckCircle2 className={`w-4 h-4 ${!activeTire ? 'text-gray-300' : decision === 'merge' ? 'text-[#2e7d32]' : 'text-gray-400'}`} />
                                    <div className="text-left">
                                      <div className="font-bold">Unificar Modelos</div>
                                      <div className="text-[9px] font-normal opacity-80 leading-tight">
                                        {activeTire 
                                          ? `Actualizar y sumar stock a ${activeTire.modelo}`
                                          : 'Debes elegir un neumático primero'}
                                      </div>
                                    </div>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => setSimilarDecisions((prev) => ({ ...prev, [id]: 'new' }))}
                                    className={`px-3 py-2 text-xs font-bold border transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                                      decision === 'new'
                                        ? 'bg-[#111111] text-white border-[#111111] shadow-xs'
                                        : 'bg-white hover:bg-slate-100 text-gray-700 border-slate-200'
                                    }`}
                                  >
                                    <PlusCircle className={`w-4 h-4 ${decision === 'new' ? 'text-white' : 'text-gray-400'}`} />
                                    <div className="text-left">
                                      <div className="font-bold">Crear como Nuevo</div>
                                      <div className="text-[9px] font-normal opacity-80 leading-tight">Crear "{imported.modelo}" de forma separada</div>
                                    </div>
                                  </button>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </>
                    ) : (
                      <div className="p-4 bg-emerald-50 border-2 border-emerald-300 text-emerald-950 flex items-center justify-between gap-3 shadow-2xs">
                        <div className="flex items-center gap-2.5">
                          <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                          <div>
                            <span className="font-bold text-xs uppercase block">¡No hay modelos pendientes!</span>
                            <span className="text-[11px] text-emerald-800">
                              Todos los modelos han sido confirmados ({confirmedMatches.length} en total). Podés finalizar la importación.
                            </span>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setConfirmationFilter('confirmed')}
                          className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs uppercase tracking-wider cursor-pointer shrink-0"
                        >
                          Ver Confirmados
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* 2. GRUPO DE MODELOS YA CONFIRMADOS (AGRUPADOS Y OCULTABLES) */}
                {confirmedMatches.length > 0 && (
                  <div className="border-2 border-emerald-300 bg-[#f4faf5] p-3 space-y-3">
                    {/* Header Colapsable de Confirmados */}
                    <div
                      onClick={() => setShowConfirmedGroup((prev) => !prev)}
                      className="flex items-center justify-between gap-2 cursor-pointer select-none"
                    >
                      <div className="flex items-center gap-2">
                        <div className="w-6 h-6 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold text-xs">
                          ✓
                        </div>
                        <div>
                          <span className="font-black text-xs uppercase tracking-wider text-emerald-950">
                            Modelos Ya Confirmados ({confirmedMatches.length} de {similarMatches.length})
                          </span>
                          <span className="text-[10px] text-emerald-700 block">
                            {showConfirmedGroup
                              ? 'Mostrando todos los confirmados. Clic para ocultar.'
                              : 'Agrupados y ocultos para despejar la vista. Clic para desplegar y revisar.'}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-bold text-emerald-800 bg-white px-2 py-0.5 border border-emerald-300">
                          {showConfirmedGroup ? 'Ocultar' : 'Desplegar'}
                        </span>
                        {showConfirmedGroup ? (
                          <ChevronUp className="w-4 h-4 text-emerald-800" />
                        ) : (
                          <ChevronDown className="w-4 h-4 text-emerald-800" />
                        )}
                      </div>
                    </div>

                    {/* Lista Desplegada de Confirmados */}
                    {showConfirmedGroup && (
                      <div className="space-y-2.5 pt-2 border-t border-emerald-200 animate-fadeIn">
                        {confirmedMatches.map((item, idx) => {
                          const imported = item.imported;
                          const matched = item.matched;
                          const id = imported.id;
                          const decision = similarDecisions[id];
                          const activeTire = customMatchedTires[id] || matched;

                          return (
                            <div
                              key={`confirmed-${id}`}
                              className="bg-white border border-emerald-300 p-2.5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs"
                            >
                              <div className="space-y-0.5">
                                <div className="flex items-center gap-2">
                                  <span className="font-bold text-[#111111]">
                                    {imported.marca} {imported.modelo} ({imported.dimensiones})
                                  </span>
                                  <span className={`px-2 py-0.2 text-[9px] font-black uppercase tracking-wider ${
                                    decision === 'merge'
                                      ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                                      : 'bg-gray-100 text-gray-800 border border-gray-300'
                                  }`}>
                                    {decision === 'merge' ? '✓ Unificado' : '+ Nuevo'}
                                  </span>
                                </div>
                                <div className="text-[11px] text-gray-500 font-mono">
                                  {decision === 'merge' && activeTire
                                    ? `Se unificará con: ${activeTire.marca} ${activeTire.modelo} (${activeTire.dimensiones})`
                                    : 'Se creará como un modelo nuevo e independiente en el catálogo'}
                                </div>
                              </div>

                              {/* Toggle or change decision */}
                              <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSimilarDecisions((prev) => {
                                      const next = { ...prev };
                                      delete next[id]; // Devuelve a pendientes
                                      return next;
                                    });
                                  }}
                                  className="px-2 py-1 bg-white hover:bg-amber-50 text-amber-900 border border-amber-300 hover:border-amber-500 font-bold text-[10px] uppercase tracking-wider cursor-pointer"
                                  title="Devolver este modelo a la lista de pendientes"
                                >
                                  Deshacer (Volver a Pendientes)
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

              </div>

              {/* Status Indicator & Final Buttons */}
              <div className="pt-3 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3">
                <div className="text-xs">
                  {pendingMatches.length > 0 ? (
                    <span className="text-[#d97706] font-bold">
                      Faltan confirmar <b>{pendingMatches.length}</b> de <b>{similarMatches.length}</b> modelos.
                    </span>
                  ) : (
                    <span className="text-[#16a34a] font-bold flex items-center gap-1">
                      <Check className="w-4 h-4 text-[#16a34a]" /> ¡Todos los modelos resueltos y listos!
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2 w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={() => {
                      setStep(1);
                      setError(null);
                    }}
                    className="flex-1 sm:flex-none px-3 py-2 bg-slate-100 hover:bg-slate-200 text-[#333333] font-medium text-xs rounded-2xl border border-slate-200 transition-colors cursor-pointer"
                  >
                    Atrás (Ver vista previa)
                  </button>

                  <button
                    type="button"
                    onClick={handleConfirmImport}
                    disabled={pendingMatches.length > 0}
                    className={`flex-1 sm:flex-none px-4 py-2 font-bold text-xs rounded-2xl border flex items-center justify-center gap-1.5 transition-colors cursor-pointer shadow-xs ${
                      pendingMatches.length > 0
                        ? 'bg-gray-200 text-gray-400 border-gray-300 cursor-not-allowed opacity-60'
                        : 'bg-[#2e7d32] hover:bg-[#1e5828] text-white border-[#276a2b]'
                    }`}
                  >
                    <span>Finalizar e Importar</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* STEP 1 WITH REPORT: Mapping & Preview */}
              {step === 1 && report && (
                <>
                  {/* AI Contextual Analysis & Auto-Complete Banner */}
                  <div className="p-3 bg-gradient-to-r from-[#f4f7fa] to-[#eef4f0] border border-[#c2d4c5] space-y-2">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div className="w-6 h-6 bg-[#1e3a5f] text-[#f7f6f2] flex items-center justify-center">
                      <Sparkles className="w-3.5 h-3.5 text-[#e5b326]" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-xs text-[#111111]">
                          Análisis Contextual con IA (Gemini)
                        </span>
                        <span className="px-1.5 py-0.2 bg-[#2e7d32] text-white text-[9px] font-semibold tracking-wider uppercase">
                          Auto-completar por defecto activo
                        </span>
                      </div>
                      <p className="text-[11px] text-[#555555]">
                        {report?.aiAnalysis?.insights ||
                          'La IA analizó la nomenclatura de las columnas, identificó las marcas y agrupó los planes de cuotas.'}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 self-start sm:self-auto flex-wrap">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="px-2 py-1 text-[10px] bg-white hover:bg-[#f0f0ec] text-[#222222] border border-slate-200 font-semibold flex items-center gap-1 cursor-pointer transition-colors shadow-2xs"
                      title="Seleccionar y cargar otro archivo Excel"
                    >
                      <Upload className="w-3 h-3 text-[#2e7d32]" />
                      <span>Cambiar Excel</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleResetToAIMapping}
                      className="px-2 py-1 text-[10px] bg-white hover:bg-[#f0f0ec] text-[#333333] border border-slate-200 font-semibold flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      <Sparkles className="w-3 h-3 text-[#2e7d32]" />
                      <span>Restaurar auto-completar IA</span>
                    </button>
                  </div>
                </div>

                {/* Contextual Brand Grouping */}
                {report?.aiAnalysis?.brandGroupsSummary &&
                  Object.keys(report?.aiAnalysis?.brandGroupsSummary || {}).length > 0 && (
                    <div className="pt-2 border-t border-[#d8e3d9] text-[11px] text-[#333333] flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="text-[10px] font-bold text-[#444444] uppercase tracking-wider">
                        Marcas detectadas:
                      </span>
                      {Object.entries(report?.aiAnalysis?.brandGroupsSummary || {}).map(([brand, count]) => (
                        <span key={brand} className="font-mono tabular-nums">
                          <b className="text-[#1e3a5f] font-sans">{brand}</b> ({count})
                        </span>
                      ))}
                    </div>
                  )}

                {/* Segmentos Calle vs Camión y Conciliación Pampa + Nación */}
                {report?.reconciliationSummary && (
                  <div className="pt-2 border-t border-[#d8e3d9] space-y-1.5">
                    <div className="flex flex-wrap items-center gap-4 text-[11px] font-mono tabular-nums text-[#222222]">
                      <span>
                        <strong className="font-sans uppercase text-[10px] tracking-wider text-[#444444] mr-1">Segmentos:</strong>
                        Calle <b className="text-emerald-700">{report.reconciliationSummary.segmentCounts.calle}</b>
                        {' · '}
                        Camión <b className="text-[#1e3a5f]">{report.reconciliationSummary.segmentCounts.camion}</b>
                      </span>
                      {report.reconciliationSummary.pairsMatched > 0 && (
                        <span>
                          <strong className="font-sans uppercase text-[10px] tracking-wider text-[#444444] mr-1">Pampa + Nación conciliados:</strong>
                          <b>{report.reconciliationSummary.pairsMatched}</b> pares
                          {report.reconciliationSummary.aiSemanticMatches > 0 && (
                            <> ({report.reconciliationSummary.aiSemanticMatches} semánticos IA)</>
                          )}
                          {' · '}Mayor contado: Pampa <b>{report.reconciliationSummary.pampaHigherContadoCount}</b> / Nación <b>{report.reconciliationSummary.nacionHigherContadoCount}</b>
                        </span>
                      )}
                      {(report.reconciliationSummary.addedFromPampaOnly > 0 || report.reconciliationSummary.addedFromNacionOnly > 0) && (
                        <span>
                          Exclusivos añadidos: Pampa <b>{report.reconciliationSummary.addedFromPampaOnly}</b> · Nación <b>{report.reconciliationSummary.addedFromNacionOnly}</b>
                        </span>
                      )}
                    </div>
                  </div>
                )}

                {/* Detected Installments Summary */}
                {report?.aiAnalysis?.detectedInstallmentHeaders &&
                  report?.aiAnalysis?.detectedInstallmentHeaders?.length > 0 && (
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 pt-1 text-[10px] text-[#1e5828]">
                      <span className="font-bold text-[#444444] uppercase tracking-wider">
                        Planes detectados:
                      </span>
                      {report?.aiAnalysis?.detectedInstallmentHeaders?.map((dh, idx) => (
                        <span key={`${dh.header}-${idx}`} className="font-semibold font-mono">
                          {dh.header} ({dh.label})
                        </span>
                      ))}
                    </div>
                  )}
              </div>

              {/* Multi-Sheet & Brand Consolidation Panel (User request: excels con muchas páginas por marcas diferentes con celdas diferentes) */}
              {report.sheets && report.sheets.length > 1 && (
                <div className="p-3 bg-[#fdfcf7] border border-slate-200 space-y-2.5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                    <div className="flex items-center gap-2">
                      <FileSpreadsheet className="w-4 h-4 text-[#2e7d32]" />
                      <span className="font-bold text-xs uppercase tracking-wider text-[#111111]">
                        Hojas y Marcas detectadas en este archivo ({report.sheets.length} páginas)
                      </span>
                    </div>
                    <span className="text-[10px] text-[#555555]">
                      Podés ver o personalizar el mapeo de cada hoja individualmente:
                    </span>
                  </div>

                  {/* Sheet Tabs */}
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    {/* Tab: All Sheets (Consolidated) */}
                    <button
                      type="button"
                      onClick={() => handleSheetViewChange('all')}
                      className={`px-3 py-1.5 text-xs font-semibold border flex items-center gap-1.5 cursor-pointer transition-colors ${
                        report.selectedSheetView === 'all'
                          ? 'bg-[#1e3a5f] text-white border-[#1e3a5f] shadow-2xs'
                          : 'bg-white text-[#333333] border-slate-200 hover:bg-[#f4f1ea]'
                      }`}
                    >
                      <Layers className="w-3.5 h-3.5" />
                      <span>Todas las páginas</span>
                      <span
                        className={`px-1.5 py-0.2 text-[10px] rounded-2xl ${
                          report.selectedSheetView === 'all'
                            ? 'bg-white/20 text-white'
                            : 'bg-slate-100 text-[#444444]'
                        }`}
                      >
                        {report.validRowsCount} un.
                      </span>
                    </button>

                    {/* Individual Sheet Tabs */}
                    {report.sheets.map((s, idx) => {
                      const isCurrentTab = report.selectedSheetView === idx;
                      return (
                        <div
                          key={`sheet-tab-${s.sheetName}-${idx}`}
                          className={`flex items-center border transition-colors ${
                            isCurrentTab
                              ? 'bg-[#2e7d32] text-white border-[#2e7d32] shadow-2xs'
                              : s.selected
                              ? 'bg-white text-[#333333] border-slate-200 hover:bg-[#f4f1ea]'
                              : 'bg-slate-100 text-[#888888] border-slate-200 opacity-70'
                          }`}
                        >
                          {/* Checkbox to include/exclude this sheet */}
                          <label
                            title={
                              s.selected
                                ? 'Desmarcar para no importar esta hoja'
                                : 'Marcar para incluir esta hoja'
                            }
                            className="px-2 py-1.5 cursor-pointer flex items-center border-r border-black/10 hover:bg-black/5"
                          >
                            <input
                              type="checkbox"
                              checked={s.selected}
                              onChange={() => handleToggleSheet(idx)}
                              className="w-3.5 h-3.5 accent-[#2e7d32] cursor-pointer"
                            />
                          </label>

                          {/* Click to view/edit this sheet */}
                          <button
                            type="button"
                            onClick={() => handleSheetViewChange(idx)}
                            className="px-2.5 py-1.5 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                          >
                            <span className="font-bold">{s.sheetName}</span>
                            <span
                              className={`text-[9px] uppercase font-mono font-bold ${
                                isCurrentTab ? 'text-[#86efac]' : s.segmento === 'camion' ? 'text-[#1e3a5f]' : 'text-emerald-700'
                              }`}
                            >
                              {s.segmento === 'camion' ? 'Camión' : 'Calle'}
                            </span>
                            {s.detectedBrand && (
                              <span
                                className={`text-[10px] px-1 py-0.2 ${
                                  isCurrentTab
                                    ? 'bg-white/20 text-white'
                                    : 'bg-[#e8f3e9] text-[#1e5828]'
                                }`}
                              >
                                {s.detectedBrand}
                              </span>
                            )}
                            <span
                              className={`text-[10px] font-mono tabular-nums ${
                                isCurrentTab ? 'text-white/80' : 'text-[#666666]'
                              }`}
                            >
                              ({s.validRowsCount})
                            </span>
                          </button>
                        </div>
                      );
                    })}
                  </div>

                  {/* Context indicator for active view */}
                  <div className="text-[11px] text-[#555555] bg-white p-2.5 border border-slate-200 flex flex-col gap-2">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                      <span>
                        {report.selectedSheetView === 'all' ? (
                          <>
                            Mostrando <b>todas las páginas consolidadas</b> ({report.validRowsCount} neumáticos de{' '}
                            {report.sheets.filter((s) => s.selected).length} hojas activas). La IA
                            agrupó automáticamente las marcas y adaptó las diferentes nomenclaturas de celdas.
                          </>
                        ) : (
                          <>
                            Viendo hoja individual: <b>{report.sheets[report.selectedSheetView].sheetName}</b>{' '}
                            {report.sheets[report.selectedSheetView].detectedBrand && (
                              <>(Marca detectada: <b>{report.sheets[report.selectedSheetView].detectedBrand}</b>)</>
                            )}
                            . Las opciones de columnas abajo corresponden a esta hoja.
                          </>
                        )}
                      </span>
                      {typeof report.selectedSheetView === 'number' && (
                        <button
                          type="button"
                          onClick={() => handleSheetViewChange('all')}
                          className="text-xs text-[#1e3a5f] font-semibold hover:underline flex items-center gap-1 cursor-pointer self-start sm:self-auto"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Volver a ver todas</span>
                        </button>
                      )}
                    </div>

                    {/* Sheet Stock Destination Selector (Distinguir por página de Excel) */}
                    {typeof report.selectedSheetView === 'number' && report.sheets[report.selectedSheetView] && (
                      <div className="pt-2 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-[#f9f8f4] p-2">
                        <div className="flex items-center gap-1.5">
                          <span className="font-bold text-[#262626] text-xs">
                            Destino de Stock para esta página:
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <select
                            value={report.sheets[report.selectedSheetView].targetBranch || 'all'}
                            onChange={(e) => {
                              if (typeof report.selectedSheetView === 'number') {
                                const val = e.target.value as 'all' | 'local' | 'santaRosa' | 'america';
                                const updated = updateSheetTargetBranch(report, report.selectedSheetView, val);
                                setReport(updated);
                              }
                            }}
                            className="text-xs font-semibold px-2 py-1 bg-white border border-slate-200 rounded-2xl focus:border-[#262626]"
                          >
                            <option value="all">🌐 Según columnas del Excel (o distribuido)</option>
                            <option value="local">📍 Asignar al Stock Local</option>
                            <option value="santaRosa">📍 Asignar al Stock Santa Rosa</option>
                            <option value="america">📍 Asignar al Stock América</option>
                          </select>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* CRUCIAL SECTION: Cuotas Policy Selector (MANDATED BY USER) */}
              <div className="bg-[#fcfbf9] border border-slate-200 p-3 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-[#2e7d32]"></span>
                    <span className="font-bold text-xs uppercase tracking-wider text-[#111111]">
                      Financiación y Cuotas del Archivo (Por defecto: usar detectadas)
                    </span>
                  </div>
                  <span className="text-[10px] px-1.5 py-0.5 bg-[#e8f3e9] text-[#1e5828] font-bold border border-[#bddbbd]">
                    {cuotasPolicy === 'use_detected'
                      ? 'Usando importes reales del Excel'
                      : cuotasPolicy === 'calculate'
                      ? 'Calculando matemáticamente'
                      : 'Personalizado'}
                  </span>
                </div>

                <p className="text-[11px] text-[#555555] leading-snug">
                  La opción por defecto <b>utiliza las cuotas detectadas en tu archivo</b> (ej. C4, C20 o columnas de planes) aunque no coincidan con las tasas predeterminadas. Podés cambiar la política si preferís recalcular:
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                  {/* Option 1: Usar cuotas detectadas (DEFAULT) */}
                  <label
                    className={`p-2.5 border cursor-pointer flex items-start gap-2 transition-colors ${
                      cuotasPolicy === 'use_detected'
                        ? 'bg-[#edf6ee] border-[#2e7d32] shadow-2xs'
                        : 'bg-white border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <input
                      type="radio"
                      name="cuotasPolicy"
                      value="use_detected"
                      checked={cuotasPolicy === 'use_detected'}
                      onChange={() => handleCuotasPolicyChange('use_detected')}
                      className="mt-0.5 accent-[#2e7d32]"
                    />
                    <div>
                      <span className="font-bold text-xs text-[#111111] block">
                        Usar cuotas detectadas (Predeterminado)
                      </span>
                      <span className="text-[10px] text-[#555555] block mt-0.5">
                        Toma los valores del Excel directamente sin forzar cálculos ni multiplicaciones automáticas.
                      </span>
                    </div>
                  </label>

                  {/* Option 2: Calcular matemáticamente */}
                  <label
                    className={`p-2.5 border cursor-pointer flex items-start gap-2 transition-colors ${
                      cuotasPolicy === 'calculate'
                        ? 'bg-[#f0f4f9] border-[#1e3a5f] shadow-2xs'
                        : 'bg-white border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <input
                      type="radio"
                      name="cuotasPolicy"
                      value="calculate"
                      checked={cuotasPolicy === 'calculate'}
                      onChange={() => handleCuotasPolicyChange('calculate')}
                      className="mt-0.5 accent-[#1e3a5f]"
                    />
                    <div>
                      <span className="font-bold text-xs text-[#111111] block">
                        Calcular automáticamente
                      </span>
                      <span className="text-[10px] text-[#555555] block mt-0.5">
                        Calcula +10% en 4 cuotas fijas y +20% sobre las 4 cuotas en 20 cuotas fijas a partir del precio de contado.
                      </span>
                    </div>
                  </label>

                  {/* Option 3: Personalizar */}
                  <label
                    className={`p-2.5 border cursor-pointer flex items-start gap-2 transition-colors ${
                      cuotasPolicy === 'custom'
                        ? 'bg-[#fdf8ee] border-[#b45309] shadow-2xs'
                        : 'bg-white border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <input
                      type="radio"
                      name="cuotasPolicy"
                      value="custom"
                      checked={cuotasPolicy === 'custom'}
                      onChange={() => handleCuotasPolicyChange('custom')}
                      className="mt-0.5 accent-[#b45309]"
                    />
                    <div>
                      <span className="font-bold text-xs text-[#111111] block">
                        Personalizar columnas
                      </span>
                      <span className="text-[10px] text-[#555555] block mt-0.5">
                        Elegí manualmente las columnas exactas del Excel en el panel de mapeo inferior.
                      </span>
                    </div>
                  </label>
                </div>
              </div>

              {/* CRUCIAL SECTION: Interactive Column & Installments Mapping */}
              <div className="bg-slate-100 border border-slate-200 p-3 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <SlidersHorizontal className="w-4 h-4 text-[#262626]" />
                    <span className="font-bold text-xs uppercase tracking-wider text-[#262626]">
                      Mapeo y Asignación de Columnas (Editable)
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowAdvancedMapping(!showAdvancedMapping)}
                    className="text-[11px] text-[#1e3a5f] hover:underline flex items-center gap-1 font-medium cursor-pointer"
                  >
                    <span>{showAdvancedMapping ? 'Ocultar ajustes' : 'Personalizar asignación'}</span>
                    <ChevronDown
                      className={`w-3 h-3 transition-transform ${
                        showAdvancedMapping ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                </div>

                <p className="text-[11px] text-[#555555] leading-snug">
                  Auto-completado con IA activado. Si deseás cambiar qué columna corresponde a cada campo, seleccionala en los menús desplegables:
                </p>

                {missingBrandsCount > 0 && (
                  <div className="bg-amber-50 border border-amber-300 rounded-xl p-3 shadow-2xs">
                    <p className="text-xs text-amber-900 font-medium flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                      Hay {missingBrandsCount} neumáticos sin marca detectada. Podés asignar manualmente cuál es la columna de "Marca" en los ajustes de asignación de columnas abajo.
                    </p>
                  </div>
                )}
                {/* Column Selectors Grid */}
                {showAdvancedMapping && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 pt-1">
                    {/* Marca (CRITICAL FOR USER) */}
                    <div className="p-2.5 bg-white border border-slate-200 space-y-1.5 shadow-2xs">
                      <div className="flex items-center justify-between">
                        <label className="font-bold text-[#111111] text-[11px] flex items-center gap-1">
                          <span>Marca</span>
                          {report.currentMapping.marcaCol && report.currentMapping.marcaCol !== '__AUTO__' && report.currentMapping.marcaCol !== '__BLANK__' ? (
                            <span className="text-[9px] px-1 bg-[#e8f3e9] text-[#1e5828] font-bold">
                              Columna
                            </span>
                          ) : report.currentMapping.marcaCol === '__BLANK__' ? (
                            <span className="text-[9px] px-1 bg-[#fff0f0] text-[#991b1b] font-mono">
                              En blanco
                            </span>
                          ) : (
                            <span className="text-[9px] px-1 bg-[#f0f4f9] text-[#1e3a5f] font-mono">
                              Auto en celdas
                            </span>
                          )}
                        </label>
                      </div>
                      <select
                        value={report.currentMapping.marcaCol || '__AUTO__'}
                        onChange={(e) => handleColumnMappingChange('marcaCol', e.target.value)}
                        className="w-full text-xs p-1.5 bg-slate-50 border border-slate-200 rounded-2xl focus:border-[#262626] font-medium"
                      >
                        <option value="__AUTO__">
                          ✨ Analizar y detectar marca en celdas (Recomendado)
                        </option>
                        <option value="__BLANK__">
                          — Dejar en blanco (No utilizar) —
                        </option>
                        {report.availableHeaders.map((h) => (
                          <option key={`mrc-${h}`} value={h}>
                            Columna: "{h}"
                          </option>
                        ))}
                      </select>
                      <p className="text-[10px] text-[#666666]">
                        {report.currentMapping.marcaCol && report.currentMapping.marcaCol !== '__AUTO__' && report.currentMapping.marcaCol !== '__BLANK__'
                          ? `Asignada a "${report.currentMapping.marcaCol}". Si una celda no tiene marca, analiza las demás celdas.`
                          : report.currentMapping.marcaCol === '__BLANK__'
                          ? 'Se dejará en blanco para todas las filas.'
                          : 'Detecta marcas automáticamente en las celdas (Michelin, Pirelli, Fate, BFGoodrich, etc.).'}
                      </p>
                    </div>

                    {/* Medida / Dimensiones */}
                    <div className="p-2.5 bg-white border border-slate-200 space-y-1.5 shadow-2xs">
                      <div className="flex items-center justify-between">
                        <label className="font-bold text-[#111111] text-[11px] flex items-center gap-1">
                          <span>Medida / Dimensiones</span>
                          {report.currentMapping.dimensionesCol && report.currentMapping.dimensionesCol !== '__AUTO__' && report.currentMapping.dimensionesCol !== '__BLANK__' ? (
                            <span className="text-[9px] px-1 bg-[#e8f3e9] text-[#1e5828] font-bold">
                              Columna
                            </span>
                          ) : report.currentMapping.dimensionesCol === '__BLANK__' ? (
                            <span className="text-[9px] px-1 bg-[#fff0f0] text-[#991b1b] font-mono">
                              En blanco
                            </span>
                          ) : (
                            <span className="text-[9px] px-1 bg-[#f0f4f9] text-[#1e3a5f] font-mono">
                              Auto en celdas
                            </span>
                          )}
                        </label>
                      </div>
                      <select
                        value={report.currentMapping.dimensionesCol || '__AUTO__'}
                        onChange={(e) =>
                          handleColumnMappingChange('dimensionesCol', e.target.value)
                        }
                        className="w-full text-xs p-1.5 bg-slate-50 border border-slate-200 rounded-2xl focus:border-[#262626] font-medium"
                      >
                        <option value="__AUTO__">
                          ✨ Detectar medida en celdas (Ej: 205/55 R16)
                        </option>
                        <option value="__BLANK__">
                          — Dejar en blanco (No utilizar) —
                        </option>
                        {report.availableHeaders.map((h) => (
                          <option key={`dim-${h}`} value={h}>
                            Columna: "{h}"
                          </option>
                        ))}
                      </select>
                      <p className="text-[10px] text-[#666666]">
                        {report.currentMapping.dimensionesCol && report.currentMapping.dimensionesCol !== '__AUTO__' && report.currentMapping.dimensionesCol !== '__BLANK__'
                          ? `Columna actual: "${report.currentMapping.dimensionesCol}"`
                          : report.currentMapping.dimensionesCol === '__BLANK__'
                          ? 'Se dejará en blanco si no se utiliza.'
                          : 'Busca automáticamente formatos de medida en la fila.'}
                      </p>
                    </div>

                    {/* Modelo */}
                    <div className="p-2.5 bg-white border border-slate-200 space-y-1.5 shadow-2xs">
                      <div className="flex items-center justify-between">
                        <label className="font-bold text-[#111111] text-[11px] flex items-center gap-1">
                          <span>Modelo / Diseño</span>
                          {report.currentMapping.modeloCol && report.currentMapping.modeloCol !== '__BLANK__' ? (
                            <span className="text-[9px] px-1 bg-[#e8f3e9] text-[#1e5828] font-bold">
                              Columna
                            </span>
                          ) : (
                            <span className="text-[9px] px-1 bg-[#f4f3ed] text-[#666666] font-mono">
                              En blanco
                            </span>
                          )}
                        </label>
                      </div>
                      <select
                        value={report.currentMapping.modeloCol || '__BLANK__'}
                        onChange={(e) => handleColumnMappingChange('modeloCol', e.target.value)}
                        className="w-full text-xs p-1.5 bg-slate-50 border border-slate-200 rounded-2xl focus:border-[#262626] font-medium"
                      >
                        <option value="__BLANK__">
                          — Dejar en blanco si no se utiliza —
                        </option>
                        {report.availableHeaders.map((h) => (
                          <option key={`mod-${h}`} value={h}>
                            Columna: "{h}"
                          </option>
                        ))}
                      </select>
                      <p className="text-[10px] text-[#666666]">
                        {report.currentMapping.modeloCol && report.currentMapping.modeloCol !== '__BLANK__'
                          ? `Asignada a "${report.currentMapping.modeloCol}".`
                          : 'Las celdas sin modelo quedarán en blanco.'}
                      </p>
                    </div>

                    {/* 4 Cuotas Selector (HIGHEST USER ATTENTION) */}
                    <div className="p-2.5 bg-white border border-slate-200 space-y-1.5 shadow-2xs">
                      <div className="flex items-center justify-between">
                        <label className="font-bold text-[#111111] text-[11px] flex items-center gap-1">
                          <span>4 Cuotas</span>
                          {cuotasPolicy === 'calculate' ? (
                            <span className="text-[9px] px-1 bg-[#f4f3ed] text-[#666666] font-mono">
                              Calculado (+10%/4)
                            </span>
                          ) : report.currentMapping.precioCuota4Col && report.currentMapping.precioCuota4Col !== '__BLANK__' ? (
                            <span className="text-[9px] px-1 bg-[#e8f3e9] text-[#1e5828] font-bold">
                              Del Excel
                            </span>
                          ) : report.currentMapping.precioCuota4Col === '__BLANK__' ? (
                            <span className="text-[9px] px-1 bg-[#fff0f0] text-[#991b1b] font-mono">
                              En blanco
                            </span>
                          ) : (
                            <span className="text-[9px] px-1 bg-[#f4f3ed] text-[#666666] font-mono">
                              (No en Excel)
                            </span>
                          )}
                        </label>
                      </div>
                      <select
                        value={report.currentMapping.precioCuota4Col || '__NONE__'}
                        onChange={(e) =>
                          handleColumnMappingChange('precioCuota4Col', e.target.value)
                        }
                        className="w-full text-xs p-1.5 bg-slate-50 border border-slate-200 rounded-2xl focus:border-[#262626] font-medium"
                      >
                        <option value="__NONE__">
                          -- Calcular automáticamente (+10% / 4) --
                        </option>
                        <option value="__BLANK__">
                          — Dejar en blanco (0) —
                        </option>
                        {report.availableHeaders.map((h) => (
                          <option key={`c4-${h}`} value={h}>
                            Columna: "{h}"
                          </option>
                        ))}
                      </select>
                      <p className="text-[10px] text-[#666666]">
                        {cuotasPolicy === 'calculate'
                          ? 'Política activa: Se calculará automáticamente (+10%/4) sobre el precio contado.'
                          : report.currentMapping.precioCuota4Col && report.currentMapping.precioCuota4Col !== '__BLANK__'
                          ? `Asignada a "${report.currentMapping.precioCuota4Col}". Toma el precio directamente del Excel.`
                          : report.currentMapping.precioCuota4Col === '__BLANK__'
                          ? 'El valor quedará en 0 / en blanco.'
                          : 'No presente en el archivo Excel.'}
                      </p>
                    </div>

                    {/* 20 Cuotas Selector (HIGHEST USER ATTENTION) */}
                    <div className="p-2.5 bg-white border border-slate-200 space-y-1.5 shadow-2xs">
                      <div className="flex items-center justify-between">
                        <label className="font-bold text-[#111111] text-[11px] flex items-center gap-1">
                          <span>20 Cuotas</span>
                          {cuotasPolicy === 'calculate' ? (
                            <span className="text-[9px] px-1 bg-[#f4f3ed] text-[#666666] font-mono">
                              Calculado (+20% s/4 / 20)
                            </span>
                          ) : report.currentMapping.precioCuota20Col && report.currentMapping.precioCuota20Col !== '__BLANK__' ? (
                            <span className="text-[9px] px-1 bg-[#e8f3e9] text-[#1e5828] font-bold">
                              Del Excel
                            </span>
                          ) : report.currentMapping.precioCuota20Col === '__BLANK__' ? (
                            <span className="text-[9px] px-1 bg-[#fff0f0] text-[#991b1b] font-mono">
                              En blanco
                            </span>
                          ) : (
                            <span className="text-[9px] px-1 bg-[#f4f3ed] text-[#666666] font-mono">
                              (No en Excel)
                            </span>
                          )}
                        </label>
                      </div>
                      <select
                        value={report.currentMapping.precioCuota20Col || '__NONE__'}
                        onChange={(e) =>
                          handleColumnMappingChange('precioCuota20Col', e.target.value)
                        }
                        className="w-full text-xs p-1.5 bg-slate-50 border border-slate-200 rounded-2xl focus:border-[#262626] font-medium"
                      >
                        <option value="__NONE__">
                          -- Calcular automáticamente (+20% s/4 cuotas / 20) --
                        </option>
                        <option value="__BLANK__">
                          — Dejar en blanco (0) —
                        </option>
                        {report.availableHeaders.map((h) => (
                          <option key={`c20-${h}`} value={h}>
                            Columna: "{h}"
                          </option>
                        ))}
                      </select>
                      <p className="text-[10px] text-[#666666]">
                        {cuotasPolicy === 'calculate'
                          ? 'Política activa: Se calculará automáticamente (+20% sobre las 4 cuotas / 20).'
                          : report.currentMapping.precioCuota20Col && report.currentMapping.precioCuota20Col !== '__BLANK__'
                          ? `Asignada a "${report.currentMapping.precioCuota20Col}". Toma el precio directamente del Excel.`
                          : report.currentMapping.precioCuota20Col === '__BLANK__'
                          ? 'El valor quedará en 0 / en blanco.'
                          : 'No presente en el archivo Excel.'}
                      </p>
                    </div>

                    {/* Precio Contado */}
                    <div className="p-2.5 bg-white border border-slate-200 space-y-1.5 shadow-2xs">
                      <label className="font-bold text-[#111111] text-[11px] block">
                        Precio Contado / Efectivo
                      </label>
                      <select
                        value={report.currentMapping.precioContadoCol || '__NONE__'}
                        onChange={(e) =>
                          handleColumnMappingChange('precioContadoCol', e.target.value)
                        }
                        className="w-full text-xs p-1.5 bg-slate-50 border border-slate-200 rounded-2xl focus:border-[#262626] font-medium"
                      >
                        <option value="__NONE__">-- Seleccionar columna --</option>
                        {report.availableHeaders.map((h) => (
                          <option key={`cont-${h}`} value={h}>
                            Columna: "{h}"
                          </option>
                        ))}
                      </select>
                      <p className="text-[10px] text-[#666666]">
                        Columna actual: "{report.currentMapping.precioContadoCol || 'Ninguna'}"
                      </p>
                    </div>

                    {/* Precio Mayorista */}
                    <div className="p-2.5 bg-white border border-slate-200 space-y-1.5 shadow-2xs">
                      <label className="font-bold text-[#111111] text-[11px] block">
                        Precio Mayorista (Opcional)
                      </label>
                      <select
                        value={report.currentMapping.precioMayoristaCol || '__NONE__'}
                        onChange={(e) =>
                          handleColumnMappingChange('precioMayoristaCol', e.target.value)
                        }
                        className="w-full text-xs p-1.5 bg-slate-50 border border-slate-200 rounded-2xl focus:border-[#262626] font-medium"
                      >
                        <option value="__NONE__">-- Sin columna específica (Opcional) --</option>
                        <option value="__BLANK__">— Dejar vacío —</option>
                        {report.availableHeaders.map((h) => (
                          <option key={`may-${h}`} value={h}>
                            Columna: "{h}"
                          </option>
                        ))}
                      </select>
                      <p className="text-[10px] text-[#666666]">
                        Columna actual: "{report.currentMapping.precioMayoristaCol || 'Ninguna'}"
                      </p>
                    </div>

                    {/* Stock Local */}
                    <div className="p-2.5 bg-white border border-slate-200 space-y-1.5 shadow-2xs">
                      <label className="font-bold text-[#111111] text-[11px] flex items-center justify-between">
                        <span>Stock Local (Casa Central)</span>
                        <span className="text-[9px] px-1 bg-[#e8f3e9] text-[#1e5828] font-bold">Local</span>
                      </label>
                      <select
                        value={report.currentMapping.stockLocalCol || '__NONE__'}
                        onChange={(e) => handleColumnMappingChange('stockLocalCol', e.target.value)}
                        className="w-full text-xs p-1.5 bg-slate-50 border border-slate-200 rounded-2xl focus:border-[#262626] font-medium"
                      >
                        <option value="__NONE__">-- Sin columna específica --</option>
                        <option value="__BLANK__">— Dejar en 0 —</option>
                        {report.availableHeaders.map((h) => (
                          <option key={`stk-loc-${h}`} value={h}>
                            Columna: "{h}"
                          </option>
                        ))}
                      </select>
                      <p className="text-[10px] text-[#666666]">
                        {report.currentMapping.stockLocalCol
                          ? `Columna asignada: "${report.currentMapping.stockLocalCol}"`
                          : 'Asigna inventario físico para el Local central.'}
                      </p>
                    </div>

                    {/* Stock Santa Rosa */}
                    <div className="p-2.5 bg-white border border-slate-200 space-y-1.5 shadow-2xs">
                      <label className="font-bold text-[#111111] text-[11px] flex items-center justify-between">
                        <span>Stock Santa Rosa</span>
                        <span className="text-[9px] px-1 bg-[#e0f2fe] text-[#0369a1] font-bold">Santa Rosa</span>
                      </label>
                      <select
                        value={report.currentMapping.stockSantaRosaCol || '__NONE__'}
                        onChange={(e) => handleColumnMappingChange('stockSantaRosaCol', e.target.value)}
                        className="w-full text-xs p-1.5 bg-slate-50 border border-slate-200 rounded-2xl focus:border-[#262626] font-medium"
                      >
                        <option value="__NONE__">-- Sin columna específica --</option>
                        <option value="__BLANK__">— Dejar en 0 —</option>
                        {report.availableHeaders.map((h) => (
                          <option key={`stk-sr-${h}`} value={h}>
                            Columna: "{h}"
                          </option>
                        ))}
                      </select>
                      <p className="text-[10px] text-[#666666]">
                        {report.currentMapping.stockSantaRosaCol
                          ? `Columna asignada: "${report.currentMapping.stockSantaRosaCol}"`
                          : 'Asigna inventario para la sucursal Santa Rosa.'}
                      </p>
                    </div>

                    {/* Stock América */}
                    <div className="p-2.5 bg-white border border-slate-200 space-y-1.5 shadow-2xs">
                      <label className="font-bold text-[#111111] text-[11px] flex items-center justify-between">
                        <span>Stock América</span>
                        <span className="text-[9px] px-1 bg-[#fef3c7] text-[#92400e] font-bold">América</span>
                      </label>
                      <select
                        value={report.currentMapping.stockAmericaCol || '__NONE__'}
                        onChange={(e) => handleColumnMappingChange('stockAmericaCol', e.target.value)}
                        className="w-full text-xs p-1.5 bg-slate-50 border border-slate-200 rounded-2xl focus:border-[#262626] font-medium"
                      >
                        <option value="__NONE__">-- Sin columna específica --</option>
                        <option value="__BLANK__">— Dejar en 0 —</option>
                        {report.availableHeaders.map((h) => (
                          <option key={`stk-am-${h}`} value={h}>
                            Columna: "{h}"
                          </option>
                        ))}
                      </select>
                      <p className="text-[10px] text-[#666666]">
                        {report.currentMapping.stockAmericaCol
                          ? `Columna asignada: "${report.currentMapping.stockAmericaCol}"`
                          : 'Asigna inventario para la sucursal América.'}
                      </p>
                    </div>

                    {/* Stock General / Total */}
                    <div className="p-2.5 bg-white border border-slate-200 space-y-1.5 shadow-2xs">
                      <label className="font-bold text-[#111111] text-[11px] block">
                        Stock General / Columna Total
                      </label>
                      <select
                        value={report.currentMapping.stockCol || '__NONE__'}
                        onChange={(e) => handleColumnMappingChange('stockCol', e.target.value)}
                        className="w-full text-xs p-1.5 bg-slate-50 border border-slate-200 rounded-2xl focus:border-[#262626] font-medium"
                      >
                        <option value="__NONE__">-- Sin columna general --</option>
                        <option value="__BLANK__">— Dejar en 0 —</option>
                        {report.availableHeaders.map((h) => (
                          <option key={`stk-${h}`} value={h}>
                            Columna: "{h}"
                          </option>
                        ))}
                      </select>
                      <p className="text-[10px] text-[#666666]">
                        {report.currentMapping.stockCol === '__BLANK__' || report.currentMapping.stockCol === '__NONE__'
                          ? 'Si no hay columnas por sucursal, se distribuye o queda en 0.'
                          : `Columna mapeada: "${report.currentMapping.stockCol}"`}
                      </p>
                    </div>

                    {/* Código / SKU */}
                    <div className="p-2.5 bg-white border border-slate-200 space-y-1.5 shadow-2xs">
                      <label className="font-bold text-[#111111] text-[11px] block">
                        Código / SKU
                      </label>
                      <select
                        value={report.currentMapping.codigoCol || '__BLANK__'}
                        onChange={(e) => handleColumnMappingChange('codigoCol', e.target.value)}
                        className="w-full text-xs p-1.5 bg-slate-50 border border-slate-200 rounded-2xl focus:border-[#262626] font-medium"
                      >
                        <option value="__BLANK__">— Dejar en blanco si no existe —</option>
                        {report.availableHeaders.map((h) => (
                          <option key={`cod-${h}`} value={h}>
                            Columna: "{h}"
                          </option>
                        ))}
                      </select>
                      <p className="text-[10px] text-[#666666]">
                        {report.currentMapping.codigoCol && report.currentMapping.codigoCol !== '__BLANK__'
                          ? `Columna: "${report.currentMapping.codigoCol}"`
                          : 'Las celdas sin código quedarán en blanco.'}
                      </p>
                    </div>

                    {/* Observaciones / Descripción */}
                    <div className="p-2.5 bg-white border border-slate-200 space-y-1.5 shadow-2xs">
                      <label className="font-bold text-[#111111] text-[11px] block">
                        Observaciones / Detalle
                      </label>
                      <select
                        value={report.currentMapping.descripcionCol || '__BLANK__'}
                        onChange={(e) => handleColumnMappingChange('descripcionCol', e.target.value)}
                        className="w-full text-xs p-1.5 bg-slate-50 border border-slate-200 rounded-2xl focus:border-[#262626] font-medium"
                      >
                        <option value="__BLANK__">— Dejar en blanco si no existe —</option>
                        {report.availableHeaders.map((h) => (
                          <option key={`obs-${h}`} value={h}>
                            Columna: "{h}"
                          </option>
                        ))}
                      </select>
                      <p className="text-[10px] text-[#666666]">
                        {report.currentMapping.descripcionCol && report.currentMapping.descripcionCol !== '__BLANK__'
                          ? `Columna: "${report.currentMapping.descripcionCol}"`
                          : 'Las celdas sin descripción quedarán en blanco.'}
                      </p>
                    </div>
                  </div>
                )}
              </div>

              {/* Quick Preview Table */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-bold text-[#444444] uppercase tracking-wider flex items-center gap-1.5">
                    <span>Vista previa con valores reales de cuotas</span>
                    <span className="px-1.5 py-0.2 bg-[#262626] text-[#f7f6f2] text-[9px] font-semibold">
                      Primeras {report.sampleTires.length} filas
                    </span>
                  </span>
                  <span className="text-[#666666]">
                    Total en archivo: <b>{report.validRowsCount}</b> filas
                  </span>
                </div>

                <div className="overflow-x-auto border border-slate-200">
                  <table className="w-full text-left border-collapse text-xs bg-white">
                    <thead className="bg-slate-200 border-b border-slate-200 text-[#333333] text-[10px] uppercase font-semibold">
                      <tr>
                        {report.sheets && report.sheets.length > 1 && (
                          <th className="p-1.5 border-r border-slate-200">Página / Hoja</th>
                        )}
                        <th className="p-1.5 border-r border-slate-200">Marca</th>
                        <th className="p-1.5 border-r border-slate-200">Modelo</th>
                        <th className="p-1.5 border-r border-slate-200">Medida</th>
                        <th className="p-1.5 border-r border-slate-200">Rodado</th>
                        <th className="p-1.5 text-right border-r border-slate-200">P. Contado</th>
                        <th className="p-1.5 text-right border-r border-slate-200 bg-[#f2f7f2] text-[#1e5828]">
                          4 Cuotas {cuotasPolicy === 'calculate' ? '(Calc +10%)' : report.currentMapping.precioCuota4Col ? '(Excel)' : '(No en Excel)'}
                        </th>
                        <th className="p-1.5 text-right border-r border-slate-200 bg-[#f2f7f2] text-[#1e5828]">
                          20 Cuotas {cuotasPolicy === 'calculate' ? '(Calc +20% s/4)' : report.currentMapping.precioCuota20Col ? '(Excel)' : '(No en Excel)'}
                        </th>
                        <th className="p-1.5 text-center border-r border-slate-200 bg-[#f8faf8] text-[#1e5828]">
                          Stock Local
                        </th>
                        <th className="p-1.5 text-center border-r border-slate-200 bg-[#f0f9ff] text-[#0369a1]">
                          Santa Rosa
                        </th>
                        <th className="p-1.5 text-center border-r border-slate-200 bg-[#fffbeb] text-[#92400e]">
                          América
                        </th>
                        <th className="p-1.5 text-center bg-[#f5f5f5]">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 font-mono text-[11px]">
                      {report.sampleTires.map((t) => (
                        <tr key={t.id} className="hover:bg-slate-50">
                          {report.sheets && report.sheets.length > 1 && (
                            <td className="p-1.5 text-[10px] text-[#555555] border-r border-slate-200 whitespace-nowrap font-sans">
                              <span className="px-1.5 py-0.5 bg-slate-100 border border-[#d8d5cc] font-semibold text-[#1e3a5f]">
                                {t.origen || report.sheetName}
                              </span>
                            </td>
                          )}
                          <td className="p-1.5 font-sans font-bold border-r border-slate-200">
                            {t.marca ? (
                              <span className={`px-1.5 py-0.5 rounded-lg text-[10px] font-black uppercase tracking-wider border shadow-2xs inline-block ${getBrandBadgeClass(t.marca)}`}>
                                {t.marca}
                              </span>
                            ) : (
                              <span className="text-[#999999] font-normal italic">— (En blanco)</span>
                            )}
                          </td>
                          <td className="p-1.5 font-sans border-r border-slate-200">
                            {t.modelo || <span className="text-[#999999] italic">—</span>}
                          </td>
                          <td className="p-1.5 font-bold border-r border-slate-200">
                            {t.dimensiones || <span className="text-[#999999] font-normal italic">—</span>}
                          </td>
                          <td className="p-1.5 border-r border-slate-200">
                            {t.rodado || <span className="text-[#999999] italic">—</span>}
                          </td>
                          <td className="p-1.5 text-right border-r border-slate-200">
                            {t.precioContado > 0 ? formatCurrency(t.precioContado) : <span className="text-[#999999] italic">—</span>}
                          </td>
                          <td className="p-1.5 text-right border-r border-slate-200 bg-[#f2f7f2] text-[#1e5828]">
                            {t.precioCuota4 > 0 ? (
                              <div>
                                <span className="font-bold">{formatCurrency(t.precioCuota4)}</span>
                                <span className="block text-[9px] text-emerald-700 font-normal font-sans">
                                  {report.currentMapping.precioCuota4Col ? 'Importe Excel' : 'Cuota (1/4)'}
                                </span>
                              </div>
                            ) : (
                              <span className="text-[#999999] font-normal italic">—</span>
                            )}
                          </td>
                          <td className="p-1.5 text-right border-r border-slate-200 bg-[#f2f7f2] text-[#1e5828]">
                            {t.precioCuota20 > 0 ? (
                              <div>
                                <span className="font-bold">{formatCurrency(t.precioCuota20)}</span>
                                <span className="block text-[9px] text-emerald-700 font-normal font-sans">
                                  {report.currentMapping.precioCuota20Col ? 'Importe Excel' : 'Cuota (1/20)'}
                                </span>
                              </div>
                            ) : (
                              <span className="text-[#999999] font-normal italic">—</span>
                            )}
                          </td>
                          <td className="p-1.5 text-center font-bold border-r border-slate-200 text-[#1e5828]">
                            {t.stockLocal !== undefined && t.stockLocal > 0 ? t.stockLocal : <span className="text-[#999999] font-normal">0</span>}
                          </td>
                          <td className="p-1.5 text-center font-bold border-r border-slate-200 text-[#0369a1]">
                            {t.stockSantaRosa !== undefined && t.stockSantaRosa > 0 ? t.stockSantaRosa : <span className="text-[#999999] font-normal">0</span>}
                          </td>
                          <td className="p-1.5 text-center font-bold border-r border-slate-200 text-[#92400e]">
                            {t.stockAmerica !== undefined && t.stockAmerica > 0 ? t.stockAmerica : <span className="text-[#999999] font-normal">0</span>}
                          </td>
                          <td className="p-1.5 text-center font-black bg-[#f9f9f9]">
                            {t.stock > 0 ? t.stock : <span className="text-[#999999] font-normal">0</span>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* THREE IMPORT OPTIONS MANDATED BY USER */}
              <div className="space-y-2 pt-2 border-t border-slate-200">
                <div className="flex items-center gap-1.5">
                  <span className="font-bold text-xs uppercase tracking-wider text-[#111111]">
                    ¿Cómo deseás procesar el nuevo Excel?
                  </span>
                  <span className="text-[10px] text-[#666666]">(Seleccioná una opción)</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {/* Opción 1: Reemplazar precios y modelos (Conservar catálogo) */}
                  <label
                    className={`p-3 border cursor-pointer flex flex-col justify-between transition-all ${
                      selectedMode === 'replace'
                        ? 'bg-[#fff5f5] border-[#991b1b] shadow-xs'
                        : 'bg-slate-50 border-slate-200 hover:bg-[#f4f1ea]'
                    }`}
                  >
                    <div className="flex items-start gap-2">
                      <input
                        type="radio"
                        name="importMode"
                        value="replace"
                        checked={selectedMode === 'replace'}
                        onChange={() => setSelectedMode('replace')}
                        className="mt-0.5 accent-[#991b1b]"
                      />
                      <div>
                        <div className="flex items-center gap-1.5">
                          <RotateCcw className="w-3.5 h-3.5 text-[#991b1b]" />
                          <span className="font-bold text-xs text-[#111111]">
                            Reemplazar precios y modelos
                          </span>
                        </div>
                        <p className="text-[11px] text-[#555555] mt-1 leading-snug">
                          <b>Reemplaza precios y datos</b> de los neumáticos coincidentes (sea cual sea el precio del Excel), añade los modelos nuevos y <b>deja intactos los que no reemplaza</b>.
                        </p>
                      </div>
                    </div>
                    <div className="mt-2 text-[10px] font-semibold text-[#991b1b] uppercase tracking-wider">
                      Reemplaza precios / Conserva resto
                    </div>
                  </label>

                  {/* Opción 2: Fusionar */}
                  <label
                    className={`p-3 border cursor-pointer flex flex-col justify-between transition-all ${
                      selectedMode === 'merge'
                        ? 'bg-[#f0f4f9] border-[#1e3a5f] shadow-xs'
                        : 'bg-slate-50 border-slate-200 hover:bg-[#f4f1ea]'
                    }`}
                  >
                    <div className="flex items-start gap-2">
                      <input
                        type="radio"
                        name="importMode"
                        value="merge"
                        checked={selectedMode === 'merge'}
                        onChange={() => setSelectedMode('merge')}
                        className="mt-0.5 accent-[#1e3a5f]"
                      />
                      <div>
                        <div className="flex items-center gap-1.5">
                          <Layers className="w-3.5 h-3.5 text-[#1e3a5f]" />
                          <span className="font-bold text-xs text-[#111111]">Fusionar</span>
                        </div>
                        <p className="text-[11px] text-[#555555] mt-1 leading-snug">
                          <b>Actualiza precios y cuotas</b> de los neumáticos existentes, y
                          añade los modelos nuevos. Fija el stock con las cantidades del Excel.
                        </p>
                      </div>
                    </div>
                    <div className="mt-2 text-[10px] font-semibold text-[#1e3a5f] uppercase tracking-wider">
                      Actualizar catálogo
                    </div>
                  </label>

                  {/* Opción 3: Sumar Stock */}
                  <label
                    className={`p-3 border cursor-pointer flex flex-col justify-between transition-all ${
                      selectedMode === 'sum_stock'
                        ? 'bg-[#edf6ee] border-[#2e7d32] shadow-xs'
                        : 'bg-slate-50 border-slate-200 hover:bg-[#f4f1ea]'
                    }`}
                  >
                    <div className="flex items-start gap-2">
                      <input
                        type="radio"
                        name="importMode"
                        value="sum_stock"
                        checked={selectedMode === 'sum_stock'}
                        onChange={() => setSelectedMode('sum_stock')}
                        className="mt-0.5 accent-[#2e7d32]"
                      />
                      <div>
                        <div className="flex items-center gap-1.5">
                          <PlusCircle className="w-3.5 h-3.5 text-[#2e7d32]" />
                          <span className="font-bold text-xs text-[#111111]">Sumar stock</span>
                        </div>
                        <p className="text-[11px] text-[#555555] mt-1 leading-snug">
                          <b>Suma las unidades</b> a lo que ya tenés guardado (ej. 4 existentes +
                          8 del Excel = 12 unidades). Coincidencia inteligente por medida, marca y modelo.
                        </p>
                      </div>
                    </div>
                    <div className="mt-2 text-[10px] font-semibold text-[#2e7d32] uppercase tracking-wider">
                      Recepción de mercadería
                    </div>
                  </label>
                </div>

                {/* Intelligent Semantic Matching Engine Status Banner */}
                {smartMatchAnalysis && (selectedMode === 'sum_stock' || selectedMode === 'merge' || selectedMode === 'replace') && (
                  <div className="p-3 bg-white border border-[#b8dab8] shadow-2xs space-y-2">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="flex items-start gap-2">
                        <div className="w-5 h-5 bg-[#2e7d32] text-white flex items-center justify-center flex-shrink-0 mt-0.5">
                          <Sparkles className="w-3 h-3 text-[#f7f6f2]" />
                        </div>
                        <div>
                          <div className="flex items-center gap-1.5">
                            <span className="font-bold text-xs text-[#1e5828]">
                              Motor Inteligente de Reconocimiento y Similitud Activo
                            </span>
                            <span className="px-1.5 py-0.2 bg-[#e0f0e0] text-[#1e5828] text-[9px] font-bold border border-[#b8dab8]">
                              Contextual
                            </span>
                          </div>
                          <p className="text-[11px] text-[#444444] mt-0.5">
                            {selectedMode === 'sum_stock' ? (
                              <span>
                                Se detectaron <b>{smartMatchAnalysis.matchedCount}</b> coincidencias con tu stock actual (sumarán <b>{smartMatchAnalysis.totalUnitsToSum}</b> unidades) y <b>{smartMatchAnalysis.newCount}</b> modelos nuevos para agregar.
                              </span>
                            ) : selectedMode === 'replace' ? (
                              <span>
                                Se reemplazarán precios de <b>{smartMatchAnalysis.matchedCount}</b> neumáticos coincidentes (sea cual sea el nuevo precio), se sumarán <b>{smartMatchAnalysis.newCount}</b> modelos nuevos y <b>se mantendrán intactos</b> los que no se reemplazan.
                              </span>
                            ) : (
                              <span>
                                Se actualizarán <b>{smartMatchAnalysis.matchedCount}</b> neumáticos existentes y se sumarán <b>{smartMatchAnalysis.newCount}</b> modelos nuevos.
                              </span>
                            )}
                          </p>
                        </div>
                      </div>

                      {smartMatchAnalysis.matchedCount > 0 && (
                        <button
                          type="button"
                          onClick={() => setShowSmartMatchDetails((prev) => !prev)}
                          className="self-start sm:self-auto px-2.5 py-1 text-[11px] bg-[#f2f7f2] hover:bg-[#e4ede4] text-[#1e5828] border border-[#bddbbd] font-semibold flex items-center gap-1 cursor-pointer transition-colors"
                        >
                          <span>{showSmartMatchDetails ? 'Ocultar coincidencias' : 'Ver detalle de coincidencias'}</span>
                          {showSmartMatchDetails ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                        </button>
                      )}
                    </div>

                    {/* Expandable smart matches list */}
                    {showSmartMatchDetails && smartMatchAnalysis.matchedCount > 0 && (
                      <div className="mt-2 pt-2 border-t border-[#e2ece2] space-y-1.5 max-h-48 overflow-y-auto pr-1">
                        <div className="text-[10px] uppercase font-bold text-[#666666] tracking-wider">
                          Neumáticos que recibirán stock por similitud inteligente:
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                          {smartMatchAnalysis.matched.map((item, idx) => (
                            <div
                              key={`match-${idx}`}
                              className="p-2 bg-[#fbfdfb] border border-[#d6e8d6] text-[11px] space-y-0.5 flex flex-col justify-between"
                            >
                              <div className="flex items-start justify-between gap-1">
                                <span className="font-bold text-[#111111]">
                                  {item.matched?.marca} {item.matched?.modelo}
                                </span>
                                <span className="px-1.5 py-0.2 bg-[#2e7d32] text-white text-[9px] font-bold whitespace-nowrap">
                                  +{item.imported.stock || 0} un.
                                </span>
                              </div>
                              <div className="text-[10px] text-[#555555] font-mono">
                                Medida: {item.matched?.dimensiones} • En Excel: "{item.imported.marca} {item.imported.modelo} {item.imported.dimensiones}"
                              </div>
                              <div className="text-[9px] text-[#2c6837] italic font-sans flex items-center gap-1">
                                <Check className="w-2.5 h-2.5 text-[#2e7d32]" />
                                <span>{item.reason}</span>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

                  {/* Action Buttons */}
                  <div className="pt-3 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-2">
                    <div className="text-[11px] text-[#666666]">
                      Catálogo actual: <b>{currentTires.length}</b> modelos | Archivo Excel:{' '}
                      <b>{report.validRowsCount}</b> modelos
                    </div>

                    <div className="flex items-center gap-2 w-full sm:w-auto">
                      <button
                        type="button"
                        onClick={onClose}
                        className="flex-1 sm:flex-none px-3 py-2 bg-slate-100 hover:bg-slate-200 text-[#333333] font-medium text-xs rounded-2xl border border-slate-200 transition-colors cursor-pointer"
                      >
                        Cancelar
                      </button>

                      <button
                        type="button"
                        id="btn-confirm-import-excel"
                        onClick={handleConfirmImport}
                        className="flex-1 sm:flex-none px-4 py-2 bg-[#262626] hover:bg-[#111111] text-[#f7f6f2] font-bold text-xs rounded-2xl border border-[#1a1a1a] flex items-center justify-center gap-1.5 transition-colors cursor-pointer shadow-xs"
                      >
                        <span>Confirmar e Importar</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </>
              )}
          </div>
        </div>
      </div>
  );
};
