import React, { useState, useRef, useMemo } from 'react';
import * as XLSX from 'xlsx';
import {
  X,
  Upload,
  FileSpreadsheet,
  CheckCircle2,
  AlertTriangle,
  Download,
  PlusCircle,
  RotateCcw,
  ArrowRight,
  Loader2,
  Building2,
  Store,
  MapPin,
  Search,
  Check,
  PackagePlus,
  SlidersHorizontal,
  ChevronDown,
  ChevronUp,
  Info,
  Eye,
  EyeOff,
} from 'lucide-react';
import { Tire } from '../types';
import { findBestTireMatch, isIdenticalModel } from '../utils/tireMatcher';
import { exportStockToXlsx } from '../utils/excelParser';
import { getTireSearchScore } from './ExcelImportModal';

export type StockTargetBranch = 'all' | 'local' | 'santaRosa' | 'america';
export type StockApplyMode = 'sum' | 'replace';

interface StockImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentTires: Tire[];
  initialBranch?: StockTargetBranch;
  onStockImportComplete: (
    updatedTires: Tire[],
    summary: {
      targetBranch: StockTargetBranch;
      applyMode: StockApplyMode;
      updatedCount: number;
      addedCount: number;
      totalUnits: number;
      fileName: string;
    }
  ) => void;
}

interface RawSheetInfo {
  sheetName: string;
  headers: string[];
  rows: any[][];
}

interface ParsedStockRow {
  id: string;
  marca: string;
  modelo: string;
  dimensiones: string;
  rodado?: string;
  stockLocal: number;
  stockSantaRosa: number;
  stockAmerica: number;
  stockChosen: number; // For single-branch destination
  codigo?: string;
  rawRow: any[];
}

export const StockImportModal: React.FC<StockImportModalProps> = ({
  isOpen,
  onClose,
  currentTires,
  initialBranch,
  onStockImportComplete,
}) => {
  // Step 0: Pre-selection of target branch BEFORE anything else
  const [targetBranch, setTargetBranch] = useState<StockTargetBranch>(initialBranch || 'all');
  
  React.useEffect(() => {
    if (isOpen && initialBranch) {
      setTargetBranch(initialBranch);
    }
  }, [isOpen, initialBranch]);
  
  // Step navigation: 1 = File / Options / Mapping, 2 = Discrepancies & Similar Resolution
  const [step, setStep] = useState<1 | 2>(1);

  // File and workbook state
  const [file, setFile] = useState<File | null>(null);
  const [sheets, setSheets] = useState<RawSheetInfo[]>([]);
  const [activeSheetIdx, setActiveSheetIdx] = useState<number>(0);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  // Stock application mode: 'sum' (add to existing stock) or 'replace' (override stock)
  const [applyMode, setApplyMode] = useState<StockApplyMode>('sum');

  // Column mappings
  const [colMarca, setColMarca] = useState<string>('');
  const [colModelo, setColModelo] = useState<string>('');
  const [colMedida, setColMedida] = useState<string>('');
  const [colStockLocal, setColStockLocal] = useState<string>('');
  const [colStockSantaRosa, setColStockSantaRosa] = useState<string>('');
  const [colStockAmerica, setColStockAmerica] = useState<string>('');
  const [colStockSpecific, setColStockSpecific] = useState<string>('');
  const [colCodigo, setColCodigo] = useState<string>('');

  // Discrepancy decisions: 'merge' (apply to catalog tire) or 'new' (add as new tire)
  const [similarDecisions, setSimilarDecisions] = useState<Record<string, 'merge' | 'new'>>({});
  const [customMatchedTires, setCustomMatchedTires] = useState<Record<string, Tire>>({});
  const [searchQueries, setSearchQueries] = useState<Record<string, string>>({});
  const [activeSearchId, setActiveSearchId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Clean strings for fuzzy header matching
  const norm = (s: any) =>
    String(s || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]/g, '');

  const parseNumber = (val: any): number => {
    if (typeof val === 'number') return isNaN(val) ? 0 : Math.round(val);
    if (!val) return 0;
    const clean = String(val).replace(/[^0-9]/g, '');
    const parsed = parseInt(clean, 10);
    return isNaN(parsed) ? 0 : parsed;
  };

  // Auto-detect columns when a sheet is loaded or targetBranch changes
  const autoDetectColumns = (headers: string[]) => {
    let m = '';
    let mod = '';
    let med = '';
    let sLoc = '';
    let sSR = '';
    let sAm = '';
    let sSpec = '';
    let cod = '';

    headers.forEach((h) => {
      const n = norm(h);
      if (!m && (n.includes('marca') || n === 'brand' || n === 'marcas')) m = h;
      if (!mod && (n.includes('modelo') || n === 'model' || n.includes('diseno') || n.includes('gama'))) mod = h;
      if (!med && (n.includes('medida') || n.includes('dimension') || n === 'med' || n === 'size')) med = h;
      if (!cod && (n.includes('codigo') || n === 'sku' || n === 'ref' || n === 'cod')) cod = h;

      if (!sLoc && (n.includes('local') || n.includes('central') || n.includes('mostrador'))) sLoc = h;
      if (!sSR && (n.includes('santarosa') || n.includes('santa_rosa') || n.includes('sr'))) sSR = h;
      if (!sAm && (n.includes('america') || n.includes('bsas') || n.includes('buenosaires'))) sAm = h;

      if (!sSpec && (n.includes('stock') || n.includes('cant') || n.includes('unidades') || n.includes('disp') || n === 'cantidad')) {
        sSpec = h;
      }
    });

    // Fallbacks
    if (!sLoc && sSpec) sLoc = sSpec;
    if (!sSR && sSpec) sSR = sSpec;
    if (!sAm && sSpec) sAm = sSpec;

    setColMarca(m);
    setColModelo(mod);
    setColMedida(med);
    setColStockLocal(sLoc);
    setColStockSantaRosa(sSR);
    setColStockAmerica(sAm);
    setColStockSpecific(sSpec);
    setColCodigo(cod);
  };

  const handleFileChange = async (selectedFile: File) => {
    setIsLoading(true);
    setError(null);
    try {
      const buffer = await selectedFile.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array' });

      if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
        throw new Error('El archivo Excel no contiene hojas de cálculo legibles.');
      }

      const parsedSheets: RawSheetInfo[] = [];

      workbook.SheetNames.forEach((sheetName) => {
        const sheet = workbook.Sheets[sheetName];
        if (!sheet) return;

        const rawRows: any[][] = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });
        if (rawRows.length < 2) return;

        // Find best header row (first row with at least 2 non-empty cells)
        let headerRowIdx = 0;
        for (let i = 0; i < Math.min(10, rawRows.length); i++) {
          const nonEmpties = rawRows[i].filter((c) => String(c).trim().length > 0);
          if (nonEmpties.length >= 2) {
            headerRowIdx = i;
            break;
          }
        }

        const headers = rawRows[headerRowIdx].map((c: any, idx: number) => {
          const val = String(c || '').trim();
          return val || `Columna_${idx + 1}`;
        });

        const dataRows = rawRows.slice(headerRowIdx + 1).filter((r) => r.some((c) => String(c).trim() !== ''));

        if (dataRows.length > 0) {
          parsedSheets.push({
            sheetName,
            headers,
            rows: dataRows,
          });
        }
      });

      if (parsedSheets.length === 0) {
        throw new Error('No se encontraron filas con datos válidos en el archivo Excel.');
      }

      setFile(selectedFile);
      setSheets(parsedSheets);
      setActiveSheetIdx(0);
      autoDetectColumns(parsedSheets[0].headers);
      setStep(1);
    } catch (err: any) {
      console.error('Error al procesar el archivo Excel de stock:', err);
      setError(err.message || 'No se pudo leer el archivo. Comprobá que sea un formato válido (.xlsx, .xls, .csv).');
      setFile(null);
      setSheets([]);
    } finally {
      setIsLoading(false);
    }
  };

  const currentSheet = sheets[activeSheetIdx] || null;

  // Build parsed stock items from current sheet and active mapping
  const parsedStockItems = useMemo((): ParsedStockRow[] => {
    if (!currentSheet) return [];
    const headers = currentSheet.headers;
    const idxMarca = headers.indexOf(colMarca);
    const idxModelo = headers.indexOf(colModelo);
    const idxMedida = headers.indexOf(colMedida);
    const idxCod = headers.indexOf(colCodigo);

    const idxStockLoc = headers.indexOf(colStockLocal);
    const idxStockSR = headers.indexOf(colStockSantaRosa);
    const idxStockAm = headers.indexOf(colStockAmerica);
    const idxStockSpec = headers.indexOf(colStockSpecific);

    const results: ParsedStockRow[] = [];

    currentSheet.rows.forEach((row, rowIdx) => {
      const marca = idxMarca >= 0 ? String(row[idxMarca] || '').trim() : '';
      const modelo = idxModelo >= 0 ? String(row[idxModelo] || '').trim() : '';
      const dimensiones = idxMedida >= 0 ? String(row[idxMedida] || '').trim() : '';
      const codigo = idxCod >= 0 ? String(row[idxCod] || '').trim() : '';

      // Skip row if it doesn't have any distinguishing text
      if (!marca && !dimensiones && !modelo) return;

      let stockLocal = 0;
      let stockSantaRosa = 0;
      let stockAmerica = 0;
      let stockChosen = 0;

      if (targetBranch === 'all') {
        stockLocal = idxStockLoc >= 0 ? parseNumber(row[idxStockLoc]) : 0;
        stockSantaRosa = idxStockSR >= 0 ? parseNumber(row[idxStockSR]) : 0;
        stockAmerica = idxStockAm >= 0 ? parseNumber(row[idxStockAm]) : 0;
      } else {
        stockChosen = idxStockSpec >= 0 ? parseNumber(row[idxStockSpec]) : 0;
        if (targetBranch === 'local') stockLocal = stockChosen;
        if (targetBranch === 'santaRosa') stockSantaRosa = stockChosen;
        if (targetBranch === 'america') stockAmerica = stockChosen;
      }

      results.push({
        id: `stock-imp-${rowIdx}-${marca}-${dimensiones}`.replace(/\s+/g, '_'),
        marca: marca || 'SIN MARCA',
        modelo: modelo || '',
        dimensiones: dimensiones || 'MEDIDA',
        stockLocal,
        stockSantaRosa,
        stockAmerica,
        stockChosen,
        codigo,
        rawRow: row,
      });
    });

    return results;
  }, [
    currentSheet,
    colMarca,
    colModelo,
    colMedida,
    colCodigo,
    colStockLocal,
    colStockSantaRosa,
    colStockAmerica,
    colStockSpecific,
    targetBranch,
  ]);

  // Compute tire matches against current catalog
  const matchResults = useMemo(() => {
    if (parsedStockItems.length === 0) return [];

    return parsedStockItems.map((item) => {
      const pseudoTire: Tire = {
        id: item.id,
        marca: item.marca,
        modelo: item.modelo,
        dimensiones: item.dimensiones,
        rodado: 'R' + (item.dimensiones.match(/R(\d+)/i)?.[1] || '16'),
        categoria: 'Auto',
        indice: '91V',
        precioContado: 0,
        precioCuota4: 0,
        precioCuota20: 0,
        stock: targetBranch === 'all' ? (item.stockLocal + item.stockSantaRosa + item.stockAmerica) : item.stockChosen,
        stockLocal: item.stockLocal,
        stockSantaRosa: item.stockSantaRosa,
        stockAmerica: item.stockAmerica,
        codigo: item.codigo,
      };

      const matchRes = findBestTireMatch(pseudoTire, currentTires);
      const isIdentical =
        matchRes.matchedTire &&
        isIdenticalModel(item.modelo, matchRes.matchedTire.modelo, item.marca, matchRes.matchedTire.marca);

      return {
        item,
        pseudoTire,
        matchedTire: matchRes.matchedTire,
        score: matchRes.score,
        reason: matchRes.matchReason,
        matchType: matchRes.matchType,
        isIdentical: Boolean(isIdentical),
      };
    });
  }, [parsedStockItems, currentTires, targetBranch]);

  // Discrepancies: items where match score is below 0.85, not identical, or unmatched
  const discrepancies = useMemo(() => {
    return matchResults.filter((m) => {
      if (!m.matchedTire || m.score < 0.80) return true;
      return !m.isIdentical;
    });
  }, [matchResults]);

  const exactMatchesCount = useMemo(() => {
    return matchResults.filter((m) => m.matchedTire && m.score >= 0.85 && m.isIdentical).length;
  }, [matchResults]);

  // Grouped confirmation state & filters (Permite agrupar y ocultar los que ya están confirmados y dejar solo los pendientes)
  const [confirmationFilter, setConfirmationFilter] = useState<'pending' | 'all' | 'confirmed'>('pending');
  const [showConfirmedGroup, setShowConfirmedGroup] = useState<boolean>(false);

  const pendingDiscrepancies = useMemo(() => {
    return discrepancies.filter((d) => !similarDecisions[d.item.id]);
  }, [discrepancies, similarDecisions]);

  const confirmedDiscrepancies = useMemo(() => {
    return discrepancies.filter((d) => Boolean(similarDecisions[d.item.id]));
  }, [discrepancies, similarDecisions]);

  // Bulk confirmation handlers
  const handleMergeAllSuggested = () => {
    setSimilarDecisions((prev) => {
      const next = { ...prev };
      discrepancies.forEach((d) => {
        const activeTire = customMatchedTires[d.item.id] || d.matchedTire;
        if (activeTire) {
          next[d.item.id] = 'merge';
        }
      });
      return next;
    });
  };

  const handleCreateAllRemainingAsNew = () => {
    setSimilarDecisions((prev) => {
      const next = { ...prev };
      discrepancies.forEach((d) => {
        if (!next[d.item.id]) {
          next[d.item.id] = 'new';
        }
      });
      return next;
    });
  };

  // Reset file selection
  const handleResetFile = () => {
    setFile(null);
    setSheets([]);
    setActiveSheetIdx(0);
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

  // Proceed to Step 2 (Confirmation) or Apply Directly
  const handleProceedOrConfirm = () => {
    if (parsedStockItems.length === 0) {
      setError('No hay filas con neumáticos válidos para importar.');
      return;
    }

    if (step === 1 && discrepancies.length > 0) {
      setStep(2);
      return;
    }

    // Apply the stock update to the current catalog!
    applyStockChanges();
  };

  // Core Stock Update Execution
  const applyStockChanges = () => {
    const updatedCatalog: Tire[] = currentTires.map((t) => ({ ...t }));
    let updatedCount = 0;
    let addedCount = 0;
    let totalUnits = 0;

    matchResults.forEach((res) => {
      const item = res.item;
      const userDecision = similarDecisions[item.id];
      const customTire = customMatchedTires[item.id];
      const targetTire = customTire || (userDecision === 'new' ? null : res.matchedTire);

      // Quantities from this import row
      const qtyLocal = item.stockLocal;
      const qtySR = item.stockSantaRosa;
      const qtyAm = item.stockAmerica;
      const qtyChosen = item.stockChosen;

      if (targetTire) {
        // Matched tire in catalog: Update ONLY the targeted branches!
        const idx = updatedCatalog.findIndex((t) => t.id === targetTire.id);
        if (idx >= 0) {
          const existing = updatedCatalog[idx];
          updatedCount++;

          if (targetBranch === 'all') {
            // "si elijo todos dejame elegir que columnas para cada cosa"
            const newLocal = applyMode === 'sum' ? (existing.stockLocal || 0) + qtyLocal : qtyLocal;
            const newSR = applyMode === 'sum' ? (existing.stockSantaRosa || 0) + qtySR : qtySR;
            const newAm = applyMode === 'sum' ? (existing.stockAmerica || 0) + qtyAm : qtyAm;
            const newTotal = newLocal + newSR + newAm;
            totalUnits += qtyLocal + qtySR + qtyAm;

            updatedCatalog[idx] = {
              ...existing,
              stockLocal: newLocal,
              stockSantaRosa: newSR,
              stockAmerica: newAm,
              stock: newTotal,
            };
          } else {
            // "si elijo alguno en especifico quiero que no ponga nada en ninguno mas que en el que elegimos"
            let newLocal = existing.stockLocal ?? 0;
            let newSR = existing.stockSantaRosa ?? 0;
            let newAm = existing.stockAmerica ?? 0;

            if (targetBranch === 'local') {
              newLocal = applyMode === 'sum' ? (existing.stockLocal || 0) + qtyChosen : qtyChosen;
            } else if (targetBranch === 'santaRosa') {
              newSR = applyMode === 'sum' ? (existing.stockSantaRosa || 0) + qtyChosen : qtyChosen;
            } else if (targetBranch === 'america') {
              newAm = applyMode === 'sum' ? (existing.stockAmerica || 0) + qtyChosen : qtyChosen;
            }

            const newTotal = newLocal + newSR + newAm;
            totalUnits += qtyChosen;

            updatedCatalog[idx] = {
              ...existing,
              stockLocal: newLocal,
              stockSantaRosa: newSR,
              stockAmerica: newAm,
              stock: newTotal,
            };
          }
        }
      } else {
        // Create as a NEW tire in catalog
        addedCount++;
        let newLocal = 0;
        let newSR = 0;
        let newAm = 0;

        if (targetBranch === 'all') {
          newLocal = qtyLocal;
          newSR = qtySR;
          newAm = qtyAm;
          totalUnits += qtyLocal + qtySR + qtyAm;
        } else {
          if (targetBranch === 'local') newLocal = qtyChosen;
          if (targetBranch === 'santaRosa') newSR = qtyChosen;
          if (targetBranch === 'america') newAm = qtyChosen;
          totalUnits += qtyChosen;
        }

        const newTire: Tire = {
          id: `tire-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          marca: item.marca,
          modelo: item.modelo || 'ESTÁNDAR',
          dimensiones: item.dimensiones,
          rodado: 'R' + (item.dimensiones.match(/R(\d+)/i)?.[1] || '16'),
          categoria: 'Auto',
          indice: '91V',
          precioContado: 0,
          precioCuota4: 0,
          precioCuota20: 0,
          stockLocal: newLocal,
          stockSantaRosa: newSR,
          stockAmerica: newAm,
          stock: newLocal + newSR + newAm,
          codigo: item.codigo || '',
        };

        updatedCatalog.push(newTire);
      }
    });

    try {
      // Auto-download updated stock file upon confirmation
      try {
        const dateStr = new Date().toISOString().slice(0, 10);
        exportStockToXlsx(
          updatedCatalog,
          `Stock_Actualizado_${targetBranch}_${dateStr}.xlsx`,
          targetBranch
        );
      } catch (exportErr) {
        console.warn('Could not auto-download stock export:', exportErr);
      }

      onStockImportComplete(updatedCatalog, {
        targetBranch,
        applyMode,
        updatedCount,
        addedCount,
        totalUnits,
        fileName: file?.name || 'Archivo Excel de Stock',
      });

      onClose();
    } catch (err: any) {
      console.error('Error applying stock changes:', err);
      setError(`Error al confirmar e importar stock: ${err?.message || err}`);
    }
  };

  const targetBranchLabel =
    targetBranch === 'all'
      ? 'Stock Completo (Todas las Sucursales)'
      : targetBranch === 'local'
      ? 'Santa Rosa Local (Casa Central)'
      : targetBranch === 'santaRosa'
      ? 'Santa Rosa'
      : 'América';

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/70 flex items-center justify-center p-2 sm:p-4 backdrop-blur-xs animate-fadeIn">
      {/* Hidden file input for 1-click Change File */}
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

      <div className="bg-[#fcfbf9] border-2 border-slate-300 w-full max-w-4xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        
        {/* Header Bar */}
        <div className="bg-slate-900 text-white p-4 flex items-center justify-between border-b border-[#2d562f]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 bg-[#22c55e]/20 border border-emerald-500 flex items-center justify-center shrink-0">
              <PackagePlus className="w-5 h-5 text-emerald-300" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-black uppercase tracking-wide flex items-center gap-2 flex-wrap">
                <span>Cargar / Agregar Stock</span>
                <span className="text-[10px] font-mono bg-[#22c55e] text-[#052e16] px-2 py-0.5 font-bold uppercase">
                  Módulo de Stock
                </span>
                {file && (
                  <span className="hidden sm:inline-block text-[10px] font-mono bg-white/10 text-emerald-200 px-2 py-0.5 border border-emerald-500/30 truncate max-w-[180px]">
                    {file.name}
                  </span>
                )}
              </h2>
              <p className="text-xs text-gray-300 truncate">
                Cargá un Excel para actualizar existencias por sucursal o stock completo
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {file && (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-2.5 py-1 bg-[#22c55e] hover:bg-[#16a34a] active:scale-95 text-[#052e16] text-[11px] font-black flex items-center gap-1.5 transition-all shadow-xs cursor-pointer border border-emerald-600"
                title="Cargar o cambiar el archivo Excel seleccionado"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Cambiar Excel</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="text-gray-400 hover:text-white p-1.5 transition-colors cursor-pointer"
              title="Cerrar ventana"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Content Body */}
        <div className="p-4 sm:p-6 overflow-y-auto flex-1 space-y-6">

          {/* ======================================================== */}
          {/* PASO 0: SELECCIÓN PREVIA DE DESTINO                      */}
          {/* "me deje elegir antes de seleccionar nada si quiero      */}
          {/* stock completo america santa rosa o santa rosa local"    */}
          {/* ======================================================== */}
          <div className="bg-white border-2 border-slate-200 p-4 shadow-2xs space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-full bg-slate-900 text-emerald-300 font-black text-xs flex items-center justify-center">
                  1
                </span>
                <h3 className="text-xs font-black uppercase tracking-wider text-[#111111]">
                  Elegí el Destino del Stock (Antes de Cargar el Archivo)
                </h3>
              </div>
              <span className="text-[11px] font-mono font-bold text-emerald-700 bg-[#ecfdf5] px-2.5 py-0.5 border border-[#a7f3d0]">
                Destino: {targetBranchLabel}
              </span>
            </div>

            <p className="text-xs text-[#555555]">
              Seleccioná si el archivo contiene el <b>stock completo</b> para repartir entre sucursales, o si corresponde a una <b>sucursal en específico</b> (en cuyo caso no se modificará ninguna otra sucursal).
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-1">
              
              {/* Opción 1: Stock Completo */}
              <button
                type="button"
                onClick={() => setTargetBranch('all')}
                className={`p-3 text-left border-2 transition-all cursor-pointer flex flex-col justify-between ${
                  targetBranch === 'all'
                    ? 'border-emerald-600 bg-[#f0fdf4] shadow-xs ring-1 ring-[#15803d]'
                    : 'border-slate-200 bg-slate-50 hover:border-[#888888]'
                }`}
              >
                <div className="flex items-center justify-between mb-2">
                  <Building2 className={`w-5 h-5 ${targetBranch === 'all' ? 'text-emerald-700' : 'text-[#666666]'}`} />
                  {targetBranch === 'all' && (
                    <span className="w-4 h-4 rounded-full bg-emerald-600 text-white flex items-center justify-center text-[10px]">
                      ✓
                    </span>
                  )}
                </div>
                <div>
                  <div className="font-black text-xs text-[#111111] uppercase leading-tight">
                    Stock Completo
                  </div>
                  <div className="text-[10px] text-[#666666] mt-0.5">
                    Local, Santa Rosa y América en columnas separadas
                  </div>
                </div>
              </button>

              {/* Opción 2: Santa Rosa Local */}
              <button
                type="button"
                onClick={() => setTargetBranch('local')}
                className={`p-3 text-left border-2 transition-all cursor-pointer flex flex-col justify-between ${
                  targetBranch === 'local'
                    ? 'border-[#10b981] bg-[#ecfdf5] shadow-xs ring-1 ring-[#10b981]'
                    : 'border-slate-200 bg-slate-50 hover:border-[#888888]'
                }`}
              >
                <div className="flex items-center justify-between mb-2">
                  <Store className={`w-5 h-5 ${targetBranch === 'local' ? 'text-[#059669]' : 'text-[#666666]'}`} />
                  {targetBranch === 'local' && (
                    <span className="w-4 h-4 rounded-full bg-[#059669] text-white flex items-center justify-center text-[10px]">
                      ✓
                    </span>
                  )}
                </div>
                <div>
                  <div className="font-black text-xs text-[#111111] uppercase leading-tight">
                    Santa Rosa Local
                  </div>
                  <div className="text-[10px] text-[#666666] mt-0.5">
                    Solo carga stock en Local (Casa Central)
                  </div>
                </div>
              </button>

              {/* Opción 3: Santa Rosa */}
              <button
                type="button"
                onClick={() => setTargetBranch('santaRosa')}
                className={`p-3 text-left border-2 transition-all cursor-pointer flex flex-col justify-between ${
                  targetBranch === 'santaRosa'
                    ? 'border-[#0284c7] bg-[#f0f9ff] shadow-xs ring-1 ring-[#0284c7]'
                    : 'border-slate-200 bg-slate-50 hover:border-[#888888]'
                }`}
              >
                <div className="flex items-center justify-between mb-2">
                  <MapPin className={`w-5 h-5 ${targetBranch === 'santaRosa' ? 'text-[#0284c7]' : 'text-[#666666]'}`} />
                  {targetBranch === 'santaRosa' && (
                    <span className="w-4 h-4 rounded-full bg-[#0284c7] text-white flex items-center justify-center text-[10px]">
                      ✓
                    </span>
                  )}
                </div>
                <div>
                  <div className="font-black text-xs text-[#111111] uppercase leading-tight">
                    Santa Rosa
                  </div>
                  <div className="text-[10px] text-[#666666] mt-0.5">
                    Solo carga stock en Santa Rosa
                  </div>
                </div>
              </button>

              {/* Opción 4: América */}
              <button
                type="button"
                onClick={() => setTargetBranch('america')}
                className={`p-3 text-left border-2 transition-all cursor-pointer flex flex-col justify-between ${
                  targetBranch === 'america'
                    ? 'border-[#d97706] bg-[#fffbeb] shadow-xs ring-1 ring-[#d97706]'
                    : 'border-slate-200 bg-slate-50 hover:border-[#888888]'
                }`}
              >
                <div className="flex items-center justify-between mb-2">
                  <MapPin className={`w-5 h-5 ${targetBranch === 'america' ? 'text-[#d97706]' : 'text-[#666666]'}`} />
                  {targetBranch === 'america' && (
                    <span className="w-4 h-4 rounded-full bg-[#d97706] text-white flex items-center justify-center text-[10px]">
                      ✓
                    </span>
                  )}
                </div>
                <div>
                  <div className="font-black text-xs text-[#111111] uppercase leading-tight">
                    América
                  </div>
                  <div className="text-[10px] text-[#666666] mt-0.5">
                    Solo carga stock en América
                  </div>
                </div>
              </button>

            </div>

            {targetBranch !== 'all' && (
              <div className="p-2.5 bg-[#eff6ff] border border-[#bfdbfe] text-[#1e40af] text-xs flex items-center gap-2">
                <Info className="w-4 h-4 shrink-0" />
                <span>
                  <strong>Seguridad de aislamiento:</strong> Al elegir únicamente <strong>{targetBranchLabel}</strong>, el sistema no tocará ni pondrá nada en ninguna otra sucursal. El stock de las demás sucursales permanecerá exactamente como está.
                </span>
              </div>
            )}
          </div>

          {/* ======================================================== */}
          {/* PASO 1: CARGA DE ARCHIVO Y MAPEO DE COLUMNAS             */}
          {/* ======================================================== */}
          {step === 1 && (
            <div className="space-y-4">
              
              {/* File Dropzone */}
              {!file ? (
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDragging(false);
                    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                      handleFileChange(e.dataTransfer.files[0]);
                    }
                  }}
                  onClick={() => fileInputRef.current?.click()}
                  className={`border-2 border-dashed p-8 text-center cursor-pointer transition-colors ${
                    isDragging
                      ? 'border-[#2e7d32] bg-[#eef7ee]'
                      : 'border-slate-200 hover:border-[#888888] bg-white'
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
                          ? 'Leyendo archivo Excel...'
                          : 'Hacé clic para seleccionar o arrastrá tu archivo Excel de stock aquí'}
                      </p>
                      <p className="text-[11px] text-[#666666] mt-0.5">
                        Formatos compatibles: .xlsx, .xls y .csv
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={isLoading}
                      className="mt-2 px-3 py-1.5 bg-[#262626] hover:bg-[#111111] text-[#f7f6f2] font-bold text-xs rounded-2xl border border-[#262626] flex items-center gap-1.5 cursor-pointer shadow-xs"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>Examinar en mi equipo</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="bg-white border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 bg-[#e8f3e9] border border-[#2e7d32] text-[#2e7d32] flex items-center justify-center">
                      <FileSpreadsheet className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="font-bold text-xs text-[#111111]">{file.name}</div>
                      <div className="text-[11px] text-[#666666]">
                        {currentSheet?.rows.length || 0} filas de datos encontradas • {sheets.length} hoja(s)
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleResetFile}
                    className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-[#222222] border border-slate-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Cambiar Archivo</span>
                  </button>
                </div>
              )}

              {/* Error Message */}
              {error && (
                <div className="p-3 bg-[#fdf2f2] border border-[#f5c6c6] text-[#991b1b] text-xs flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {/* Multiple Sheets Navigation */}
              {sheets.length > 1 && (
                <div className="bg-white border border-slate-200 p-3 space-y-2">
                  <div className="text-[11px] font-bold text-[#555555] uppercase tracking-wider">
                    Hojas detectadas en el Excel:
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {sheets.map((sh, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => {
                          setActiveSheetIdx(idx);
                          autoDetectColumns(sh.headers);
                        }}
                        className={`px-3 py-1.5 text-xs font-bold border transition-colors cursor-pointer ${
                          activeSheetIdx === idx
                            ? 'bg-slate-900 text-white border-slate-300'
                            : 'bg-slate-100 hover:bg-slate-200 text-[#222222] border-slate-200'
                        }`}
                      >
                        {sh.sheetName} ({sh.rows.length} filas)
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* ======================================================== */}
              {/* MAPEO DE COLUMNAS SEGÚN DESTINO                         */}
              {/* "si elijo todos dejame elgir que columanes para cada     */}
              {/* cosa, si elijo alguno en especifico quiero que no ponga */}
              {/* nada en ninguno mas que en el que elegimos"              */}
              {/* ======================================================== */}
              {currentSheet && (
                <div className="bg-white border border-slate-200 p-4 space-y-4">
                  <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                    <div className="flex items-center gap-2">
                      <SlidersHorizontal className="w-4 h-4 text-slate-900" />
                      <h4 className="text-xs font-black uppercase tracking-wider text-[#111111]">
                        Mapeo de Columnas del Archivo
                      </h4>
                    </div>
                    <div className="flex items-center gap-3">
                      {/* Application mode: Sumar vs Reemplazar */}
                      <span className="text-[11px] font-bold text-[#555555]">Modo de Carga:</span>
                      <div className="flex items-center bg-slate-100 p-0.5 border border-slate-200">
                        <button
                          type="button"
                          onClick={() => setApplyMode('sum')}
                          className={`px-2.5 py-1 text-xs font-bold transition-all cursor-pointer ${
                            applyMode === 'sum' ? 'bg-slate-900 text-white shadow-2xs' : 'text-[#555555]'
                          }`}
                          title="Suma las unidades del archivo al stock actual existente"
                        >
                          Sumar al Existente (+)
                        </button>
                        <button
                          type="button"
                          onClick={() => setApplyMode('replace')}
                          className={`px-2.5 py-1 text-xs font-bold transition-all cursor-pointer ${
                            applyMode === 'replace' ? 'bg-slate-900 text-white shadow-2xs' : 'text-[#555555]'
                          }`}
                          title="Reemplaza el stock actual con los valores del archivo"
                        >
                          Reemplazar Stock (=)
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* General Tire Columns (Marca, Modelo, Medida) */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold uppercase text-[#555555] mb-1">
                        Columna Medida / Dimensiones <span className="text-red-500">*</span>
                      </label>
                      <select
                        value={colMedida}
                        onChange={(e) => setColMedida(e.target.value)}
                        className="w-full text-xs font-bold p-2 bg-slate-50 border border-slate-200 focus:outline-none focus:border-slate-300"
                      >
                        <option value="">(Seleccionar Columna)</option>
                        {currentSheet.headers.map((h, i) => (
                          <option key={i} value={h}>
                            {h}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold uppercase text-[#555555] mb-1">
                        Columna Marca
                      </label>
                      <select
                        value={colMarca}
                        onChange={(e) => setColMarca(e.target.value)}
                        className="w-full text-xs font-bold p-2 bg-slate-50 border border-slate-200 focus:outline-none focus:border-slate-300"
                      >
                        <option value="">(Seleccionar Columna)</option>
                        {currentSheet.headers.map((h, i) => (
                          <option key={i} value={h}>
                            {h}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold uppercase text-[#555555] mb-1">
                        Columna Modelo / Gama
                      </label>
                      <select
                        value={colModelo}
                        onChange={(e) => setColModelo(e.target.value)}
                        className="w-full text-xs font-bold p-2 bg-slate-50 border border-slate-200 focus:outline-none focus:border-slate-300"
                      >
                        <option value="">(Seleccionar Columna)</option>
                        {currentSheet.headers.map((h, i) => (
                          <option key={i} value={h}>
                            {h}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Stock Column Mapping according to destination */}
                  <div className="pt-2 border-t border-slate-100">
                    {targetBranch === 'all' ? (
                      /* Si eligió todos: Mapeo de columnas para cada sucursal */
                      <div className="space-y-2">
                        <div className="text-[11px] font-bold text-emerald-700 uppercase tracking-wider">
                          Columnas de Stock por Sucursal (Stock Completo):
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          
                          {/* Stock Local */}
                          <div className="p-3 bg-[#ecfdf5] border border-[#a7f3d0]">
                            <label className="block text-[11px] font-black uppercase text-[#065f46] mb-1">
                              🏬 Columna Stock Local
                            </label>
                            <select
                              value={colStockLocal}
                              onChange={(e) => setColStockLocal(e.target.value)}
                              className="w-full text-xs font-bold p-2 bg-white border border-[#a7f3d0] text-[#065f46] focus:outline-none"
                            >
                              <option value="">(No mapear / 0 unidades)</option>
                              {currentSheet.headers.map((h, i) => (
                                <option key={i} value={h}>
                                  {h}
                                </option>
                              ))}
                            </select>
                          </div>

                          {/* Stock Santa Rosa */}
                          <div className="p-3 bg-[#f0f9ff] border border-[#bae6fd]">
                            <label className="block text-[11px] font-black uppercase text-[#0369a1] mb-1">
                              📍 Columna Stock Santa Rosa
                            </label>
                            <select
                              value={colStockSantaRosa}
                              onChange={(e) => setColStockSantaRosa(e.target.value)}
                              className="w-full text-xs font-bold p-2 bg-white border border-[#bae6fd] text-[#0369a1] focus:outline-none"
                            >
                              <option value="">(No mapear / 0 unidades)</option>
                              {currentSheet.headers.map((h, i) => (
                                <option key={i} value={h}>
                                  {h}
                                </option>
                              ))}
                            </select>
                          </div>

                          {/* Stock América */}
                          <div className="p-3 bg-[#fffbeb] border border-[#fde68a]">
                            <label className="block text-[11px] font-black uppercase text-[#92400e] mb-1">
                              🌾 Columna Stock América
                            </label>
                            <select
                              value={colStockAmerica}
                              onChange={(e) => setColStockAmerica(e.target.value)}
                              className="w-full text-xs font-bold p-2 bg-white border border-[#fde68a] text-[#92400e] focus:outline-none"
                            >
                              <option value="">(No mapear / 0 unidades)</option>
                              {currentSheet.headers.map((h, i) => (
                                <option key={i} value={h}>
                                  {h}
                                </option>
                              ))}
                            </select>
                          </div>

                        </div>
                      </div>
                    ) : (
                      /* Si eligió una sucursal específica: Solo mapeo para esa sucursal */
                      <div className="p-3 bg-[#eff6ff] border border-[#bfdbfe] space-y-2">
                        <div className="flex items-center justify-between">
                          <label className="block text-xs font-black uppercase text-[#1e40af]">
                            🎯 Columna de Stock para {targetBranchLabel} <span className="text-red-500">*</span>
                          </label>
                          <span className="text-[10px] font-bold text-[#1e40af] bg-white px-2 py-0.5 border border-[#bfdbfe]">
                            Solo se actualizará esta sucursal
                          </span>
                        </div>
                        <select
                          value={colStockSpecific}
                          onChange={(e) => setColStockSpecific(e.target.value)}
                          className="w-full text-xs font-bold p-2 bg-white border border-[#bfdbfe] text-[#1e40af] focus:outline-none"
                        >
                          <option value="">(Seleccionar Columna de Stock)</option>
                          {currentSheet.headers.map((h, i) => (
                            <option key={i} value={h}>
                              {h}
                            </option>
                          ))}
                        </select>
                        <p className="text-[11px] text-[#2563eb]">
                          Los valores de esta columna se cargarán exclusivamente a <b>{targetBranchLabel}</b>. El resto de las sucursales no se tocarán.
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Summary Preview Box */}
                  <div className="bg-[#fcfbf9] border border-slate-200 p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="flex items-center gap-4">
                      <div>
                        <span className="text-[#666666]">Neumáticos detectados:</span>{' '}
                        <strong className="text-[#111111] font-mono text-sm">{parsedStockItems.length}</strong>
                      </div>
                      <div className="w-px h-4 bg-[#cfcbc2]" />
                      <div>
                        <span className="text-[#666666]">Coincidencias en catálogo:</span>{' '}
                        <strong className="text-emerald-700 font-mono text-sm">{exactMatchesCount}</strong>
                      </div>
                      {discrepancies.length > 0 && (
                        <>
                          <div className="w-px h-4 bg-[#cfcbc2]" />
                          <div>
                            <span className="text-[#d97706] font-bold">Por revisar / similares:</span>{' '}
                            <strong className="text-[#d97706] font-mono text-sm">{discrepancies.length}</strong>
                          </div>
                        </>
                      )}
                    </div>
                  </div>

                </div>
              )}

            </div>
          )}

          {/* ======================================================== */}
          {/* PASO 2: RESOLUCIÓN DE SIMILARES Y BÚSQUEDA INTERACTIVA  */}
          {/* ======================================================== */}
          {step === 2 && (
            <div className="space-y-4">
              
              <div className="p-4 bg-[#fffbeb] border border-[#fde68a] text-[#92400e] flex flex-col sm:flex-row items-start justify-between gap-3 shadow-2xs">
                <div className="flex items-start gap-3">
                  <AlertTriangle className="w-5 h-5 text-[#d97706] mt-0.5 shrink-0" />
                  <div>
                    <h4 className="font-black text-xs uppercase tracking-wide">
                      Revisión de Neumáticos Similares ({discrepancies.length} Casos en total)
                    </h4>
                    <p className="text-xs text-[#b45309] mt-0.5 leading-relaxed">
                      El sistema detectó neumáticos que difieren del catálogo actual. Los que vayas confirmando se agrupan automáticamente para que puedas ocultarlos y dejar solo los pendientes.
                    </p>
                  </div>
                </div>

                {/* Bulk Actions */}
                <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center flex-wrap">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="px-2.5 py-1 bg-white hover:bg-[#f3f0e8] active:scale-95 text-slate-900 font-bold text-[10px] uppercase tracking-wider flex items-center gap-1 cursor-pointer transition-all border border-slate-200"
                    title="Cargar o cambiar el archivo Excel seleccionado"
                  >
                    <Upload className="w-3 h-3 text-[#2e7d32]" />
                    <span>Cambiar Excel</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleMergeAllSuggested}
                    className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white font-bold text-[10px] uppercase tracking-wider flex items-center gap-1 cursor-pointer transition-all border border-emerald-400"
                    title="Cargar stock a todos los modelos que tienen sugerencia en catálogo"
                  >
                    <CheckCircle2 className="w-3 h-3 text-[#86efac]" />
                    <span>Unificar Sugeridos</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleCreateAllRemainingAsNew}
                    className="px-2.5 py-1 bg-slate-900 hover:bg-slate-800 active:scale-95 text-white font-bold text-[10px] uppercase tracking-wider flex items-center gap-1 cursor-pointer transition-all border border-[#52525b]"
                    title="Crear como nuevo en catálogo a todos los pendientes restantes"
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
                      {pendingDiscrepancies.length}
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
                      {discrepancies.length}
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
                      {confirmedDiscrepancies.length}
                    </span>
                  </button>
                </div>

                {/* Quick Toggle to Show/Hide Confirmed items */}
                {confirmedDiscrepancies.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowConfirmedGroup((prev) => !prev)}
                    className="text-xs font-bold text-[#1e3a5f] hover:text-[#0f243d] flex items-center gap-1.5 px-2 py-1 bg-white hover:bg-[#f3f0e8] border border-slate-200 cursor-pointer transition-all self-end sm:self-center"
                  >
                    {showConfirmedGroup ? (
                      <>
                        <EyeOff className="w-3.5 h-3.5 text-gray-500" />
                        <span>Ocultar Confirmados ({confirmedDiscrepancies.length})</span>
                      </>
                    ) : (
                      <>
                        <Eye className="w-3.5 h-3.5 text-emerald-700" />
                        <span>Ver Confirmados ({confirmedDiscrepancies.length})</span>
                      </>
                    )}
                  </button>
                )}
              </div>

              {/* List of Discrepancies */}
              <div className="space-y-4 max-h-[48vh] overflow-y-auto pr-1">
                
                {/* 1. SECCIÓN DE PENDIENTES */}
                {(confirmationFilter === 'pending' || confirmationFilter === 'all') && (
                  <div className="space-y-3">
                    {pendingDiscrepancies.length > 0 ? (
                      <>
                        <div className="flex items-center justify-between pb-1 border-b border-amber-300">
                          <span className="font-black text-xs uppercase tracking-wider text-amber-900 flex items-center gap-1.5">
                            <span className="w-2.5 h-2.5 rounded-full bg-amber-500 animate-pulse" />
                            <span>Modelos Pendientes de Confirmar ({pendingDiscrepancies.length})</span>
                          </span>
                          <span className="text-[10px] text-gray-500 font-medium">
                            Elegí "Cargar a Existente" o "Crear como Nuevo"
                          </span>
                        </div>

                        {pendingDiscrepancies.map((res, idx) => {
                          const item = res.item;
                          const id = item.id;
                          const customTire = customMatchedTires[id];
                          const activeTire = customTire || res.matchedTire;
                          const decision = similarDecisions[id];
                          const isSearching = activeSearchId === id;
                          const searchQuery = searchQueries[id] || '';
                          const simPercent = customTire ? 100 : Math.round(res.score * 100);

                          const stockToLoad = targetBranch === 'all'
                            ? `Local: ${item.stockLocal} | SR: ${item.stockSantaRosa} | Am: ${item.stockAmerica}`
                            : `${item.stockChosen} unidades para ${targetBranchLabel}`;

                          return (
                            <div
                              key={`pending-${id}`}
                              className="border-2 border-amber-400 bg-[#fffdfa] p-3 space-y-3 shadow-2xs transition-all"
                            >
                              <div className="flex items-center justify-between text-xs">
                                <span className="font-black text-amber-900 uppercase text-[10px] tracking-wider">
                                  Pendiente #{idx + 1} • {res.score < 0.5 ? 'Sin Coincidencia Automática' : 'Modelo Similar Detectado'}
                                </span>
                                {customTire ? (
                                  <span className="px-2 py-0.5 bg-[#dbeafe] text-[#1e40af] text-[10px] font-mono font-bold">
                                    Seleccionado Manualmente (100%)
                                  </span>
                                ) : res.score >= 0.7 ? (
                                  <span className="px-2 py-0.5 bg-[#fef3c7] text-[#92400e] text-[10px] font-mono font-bold">
                                    {simPercent}% Similitud
                                  </span>
                                ) : (
                                  <span className="px-2 py-0.5 bg-[#fee2e2] text-[#991b1b] text-[10px] font-mono font-bold">
                                    Sin Coincidencia en Catálogo
                                  </span>
                                )}
                              </div>

                              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                {/* Datos del Archivo Excel */}
                                <div className="p-2.5 bg-slate-50 border border-slate-200">
                                  <div className="text-[9px] uppercase font-bold text-[#777777] tracking-wider mb-1">
                                    Datos del Archivo Excel
                                  </div>
                                  <div className="text-xs font-black text-[#111111]">
                                    {item.marca} {item.modelo}
                                  </div>
                                  <div className="text-[11px] text-[#555555] font-mono mt-0.5">
                                    Medida: {item.dimensiones}
                                  </div>
                                  <div className="text-[11px] text-emerald-700 font-bold mt-1">
                                    Stock a cargar: <b>{stockToLoad}</b>
                                  </div>
                                </div>

                                {/* Neumático en Catálogo Actual */}
                                <div className="p-2.5 bg-slate-100 border border-slate-200 flex flex-col justify-between">
                                  {activeTire ? (
                                    <div>
                                      <div className="text-[9px] uppercase font-bold text-[#777777] tracking-wider mb-1">
                                        {customTire ? 'Neumático Seleccionado del Catálogo' : 'Sugerencia en Catálogo'}
                                      </div>
                                      <div className="text-xs font-black text-[#111111]">
                                        {activeTire.marca} {activeTire.modelo}
                                      </div>
                                      <div className="text-[11px] text-[#555555] font-mono mt-0.5">
                                        Medida: {activeTire.dimensiones} • Rodado: {activeTire.rodado}
                                      </div>
                                      <div className="text-[10px] text-[#666666] mt-0.5">
                                        Stock actual: {activeTire.stock || 0} un. (Local: {activeTire.stockLocal || 0}, SR: {activeTire.stockSantaRosa || 0}, Am: {activeTire.stockAmerica || 0})
                                      </div>
                                    </div>
                                  ) : (
                                    <div>
                                      <div className="text-[9px] uppercase font-bold text-[#991b1b] tracking-wider mb-1">
                                        Sin Coincidencia en Catálogo
                                      </div>
                                      <p className="text-[11px] text-[#666666]">
                                        Se agregará como un neumático nuevo en el catálogo con el stock cargado.
                                      </p>
                                    </div>
                                  )}

                                  {/* Action links */}
                                  <div className="mt-2.5 pt-2 border-t border-slate-200 flex items-center justify-between">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setActiveSearchId(isSearching ? null : id);
                                        if (!isSearching && !searchQuery) {
                                          setSearchQueries((prev) => ({ ...prev, [id]: item.dimensiones || item.marca || '' }));
                                        }
                                      }}
                                      className="text-[11px] text-emerald-700 hover:underline font-bold flex items-center gap-1 cursor-pointer"
                                    >
                                      <Search className="w-3.5 h-3.5" />
                                      <span>{isSearching ? 'Cerrar buscador' : '🔍 Buscar otro neumático similar'}</span>
                                    </button>

                                    {customTire && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setCustomMatchedTires((prev) => {
                                            const copy = { ...prev };
                                            delete copy[id];
                                            return copy;
                                          });
                                        }}
                                        className="text-[10px] text-red-600 hover:underline flex items-center gap-1 cursor-pointer"
                                      >
                                        <RotateCcw className="w-3 h-3" />
                                        <span>Volver a sugerencia original</span>
                                      </button>
                                    )}
                                  </div>
                                </div>
                              </div>

                              {/* Interactive Search Panel */}
                              {isSearching && (
                                <div className="p-3 bg-white border-2 border-slate-300 space-y-2.5 animate-fadeIn">
                                  <div className="flex items-center justify-between">
                                    <span className="text-[10px] font-black uppercase text-slate-900 flex items-center gap-1.5">
                                      <Search className="w-3.5 h-3.5" />
                                      <span>Buscar en Catálogo Actual (Medida, Marca, Modelo)</span>
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => setActiveSearchId(null)}
                                      className="text-[10px] text-gray-500 hover:text-black font-semibold"
                                    >
                                      Cerrar ✕
                                    </button>
                                  </div>

                                  <div className="relative">
                                    <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-[#666666]" />
                                    <input
                                      type="text"
                                      value={searchQueries[id] || ''}
                                      onChange={(e) => setSearchQueries((prev) => ({ ...prev, [id]: e.target.value }))}
                                      placeholder="Escribí medida o modelo para buscar (ej: 205/55 R16, Primacy)..."
                                      className="w-full pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-200 text-xs font-bold focus:outline-none focus:border-slate-300"
                                      autoFocus
                                    />
                                  </div>

                                  <div className="border border-slate-200 max-h-36 overflow-y-auto divide-y divide-[#eeebe3] bg-[#fcfbf9]">
                                    {(() => {
                                      const q = (searchQueries[id] || '').trim();
                                      if (!q) {
                                        return (
                                          <div className="p-3 text-center text-xs text-gray-400">
                                            Escribí para buscar neumáticos en el catálogo...
                                          </div>
                                        );
                                      }

                                      const scored = currentTires
                                        .map((t) => ({ tire: t, score: getTireSearchScore(t, q) }))
                                        .filter((s) => s.score > 10)
                                        .sort((a, b) => b.score - a.score)
                                        .slice(0, 10);

                                      if (scored.length === 0) {
                                        return (
                                          <div className="p-3 text-center text-xs text-gray-500">
                                            No se encontraron neumáticos con "{q}".
                                          </div>
                                        );
                                      }

                                      return scored.map(({ tire: cand, score }) => (
                                        <div
                                          key={cand.id}
                                          onClick={() => {
                                            setCustomMatchedTires((prev) => ({ ...prev, [id]: cand }));
                                            setSimilarDecisions((prev) => ({ ...prev, [id]: 'merge' }));
                                            setActiveSearchId(null);
                                          }}
                                          className="p-2 hover:bg-[#e8f3e9] flex items-center justify-between cursor-pointer transition-colors"
                                        >
                                          <div>
                                            <div className="text-xs font-bold text-[#111111]">
                                              {cand.marca} {cand.modelo}
                                            </div>
                                            <div className="text-[10px] text-[#555555] font-mono">
                                              {cand.dimensiones} • Stock: {cand.stock} un.
                                            </div>
                                          </div>
                                          <span className="px-2 py-0.5 bg-slate-900 text-emerald-300 text-[10px] font-bold">
                                            Vincular ✓
                                          </span>
                                        </div>
                                      ));
                                    })()}
                                  </div>
                                </div>
                              )}

                              {/* Decision Buttons for this Item */}
                              <div className="flex items-center gap-2 pt-1 border-t border-slate-100">
                                <span className="text-[10px] font-bold text-[#555555] uppercase">Acción:</span>
                                {activeTire && (
                                  <button
                                    type="button"
                                    onClick={() => setSimilarDecisions((prev) => ({ ...prev, [id]: 'merge' }))}
                                    className={`px-3 py-1.5 text-xs font-bold border transition-colors cursor-pointer flex items-center gap-1.5 ${
                                      decision === 'merge'
                                        ? 'bg-emerald-600 text-white border-emerald-600'
                                        : 'bg-white text-slate-900 border-slate-200 hover:bg-slate-100'
                                    }`}
                                  >
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    <span>✓ Cargar Stock al Existente ({activeTire.marca} {activeTire.modelo})</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setSimilarDecisions((prev) => ({ ...prev, [id]: 'new' }))}
                                  className={`px-3 py-1.5 text-xs font-bold border transition-colors cursor-pointer flex items-center gap-1.5 ${
                                    decision === 'new'
                                      ? 'bg-slate-900 text-white border-slate-300'
                                      : 'bg-white text-slate-900 border-slate-200 hover:bg-slate-100'
                                  }`}
                                >
                                  <PlusCircle className="w-3.5 h-3.5" />
                                  <span>+ Crear como Nuevo en Catálogo</span>
                                </button>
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
                              Todos los modelos han sido confirmados ({confirmedDiscrepancies.length} en total). Podés aplicar los cambios.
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
                {confirmedDiscrepancies.length > 0 && (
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
                            Modelos Ya Confirmados ({confirmedDiscrepancies.length} de {discrepancies.length})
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
                        {confirmedDiscrepancies.map((res, idx) => {
                          const item = res.item;
                          const id = item.id;
                          const decision = similarDecisions[id];
                          const customTire = customMatchedTires[id];
                          const activeTire = customTire || res.matchedTire;

                          return (
                            <div
                              key={`confirmed-${id}`}
                              className="bg-white border border-emerald-300 p-2.5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs"
                            >
                              <div className="space-y-0.5">
                                <div className="flex items-center gap-2">
                                  <span className="font-bold text-[#111111]">
                                    {item.marca} {item.modelo} ({item.dimensiones})
                                  </span>
                                  <span className={`px-2 py-0.2 text-[9px] font-black uppercase tracking-wider ${
                                    decision === 'merge'
                                      ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                                      : 'bg-gray-100 text-gray-800 border border-gray-300'
                                  }`}>
                                    {decision === 'merge' ? '✓ Cargar Stock' : '+ Nuevo'}
                                  </span>
                                </div>
                                <div className="text-[11px] text-gray-500 font-mono">
                                  {decision === 'merge' && activeTire
                                    ? `Se sumará al stock de: ${activeTire.marca} ${activeTire.modelo} (${activeTire.dimensiones})`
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

            </div>
          )}

        </div>

        {/* Footer Bar */}
        <div className="bg-slate-100 border-t border-slate-200 p-4 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          
          {/* Quick Export Stock (Excludes items with 0 stock) */}
          <button
            type="button"
            onClick={() => {
              exportStockToXlsx(currentTires, undefined, targetBranch);
            }}
            className="px-3 py-2 bg-white hover:bg-[#fafaf8] text-emerald-700 border border-emerald-500 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer shadow-2xs transition-colors"
            title="Descargar archivo Excel con el stock actual (solo los que tienen stock > 0)"
          >
            <Download className="w-4 h-4 text-emerald-700" />
            <span>Exportar Stock Actual (Excluye en 0)</span>
          </button>

          <div className="flex items-center justify-end gap-2">
            {step === 2 && (
              <button
                type="button"
                onClick={() => setStep(1)}
                className="px-4 py-2 bg-slate-200 hover:bg-[#cfcbc2] text-[#222222] text-xs font-bold cursor-pointer transition-colors"
              >
                Volver al Mapeo
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-white hover:bg-slate-100 text-[#333333] border border-slate-200 text-xs font-bold cursor-pointer transition-colors"
            >
              Cancelar
            </button>

            <button
              type="button"
              disabled={!file || parsedStockItems.length === 0 || isLoading || (step === 2 && pendingDiscrepancies.length > 0)}
              onClick={handleProceedOrConfirm}
              className={`px-5 py-2 font-black text-xs uppercase tracking-wider flex items-center gap-2 shadow-md transition-all active:scale-95 ${
                step === 2 && pendingDiscrepancies.length > 0
                  ? 'bg-gray-200 text-gray-400 border border-gray-300 cursor-not-allowed opacity-60'
                  : 'bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer'
              }`}
            >
              {step === 1 && discrepancies.length > 0 ? (
                <>
                  <span>Revisar Similares ({discrepancies.length})</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              ) : (
                <>
                  <Check className="w-4 h-4" />
                  <span>Confirmar y Cargar Stock</span>
                </>
              )}
            </button>
          </div>

        </div>

      </div>
    </div>
  );
};
