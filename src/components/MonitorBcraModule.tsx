import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import Tesseract from 'tesseract.js';
import JSZip from 'jszip';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  appendCompatibleSheet,
  buildCompatibleSheetFromJson,
  createCompatibleWorkbook,
  writeCompatibleWorkbookBuffer,
} from '../utils/excelExport';
import {
  Landmark,
  Sparkles,
  ImagePlus,
  Trash2,
  SearchCheck,
  ArrowLeft,
  Archive,
  FileSpreadsheet,
  Search,
  FileDown,
  Printer,
  X,
  Eye,
  LayoutGrid,
  Table2,
  ArrowUpDown,
  RefreshCw,
} from 'lucide-react';

interface BcraEntidad {
  entidad?: string;
  situacion?: number;
  monto?: number;
  diasAtrasoPago?: number;
  refinanciaciones?: boolean;
}

interface BcraHistPeriodo {
  periodo?: string | number;
  entidades?: Array<{
    entidad?: string;
    situacion?: number;
    monto?: number;
  }>;
}

interface BcraChequeCausal {
  causal?: string;
  entidades?: Array<{
    entidad?: number | string;
    detalle?: Array<{
      nroCheque?: number | string;
      fechaRechazo?: string;
      monto?: number;
      fechaPago?: string;
    }>;
  }>;
}

export interface BcraRow {
  id: string;
  cuit: string;
  nombreLista: string;
  denominacion: string;
  periodo: string;
  peorSituacion: number | string;
  montoTotal: number;
  maxAtraso: number;
  entidades: BcraEntidad[];
  histPeriodos: BcraHistPeriodo[];
  cheques: BcraChequeCausal[];
  failed: boolean;
}

type BcraFilterType = 'all' | 'sit2plus' | 'sit1' | 'nodebt' | 'failed';
type ToastType = 'info' | 'success' | 'warn' | 'error';

interface ToastMessage {
  id: number;
  text: string;
  type: ToastType;
}

function fmtMonto(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return '-';
  return Math.round(Number(n)).toLocaleString('es-AR');
}

function fmtPeriodo(p: string | number | undefined): string {
  if (!p) return '-';
  const s = String(p);
  if (s.length !== 6) return s || '-';
  return `${parseInt(s.slice(4, 6), 10)}/${s.slice(0, 4)}`;
}

type ViewMode = 'auto' | 'table' | 'cards';
type SortMode = 'order' | 'sit_desc' | 'monto_desc';

function cleanPastedName(rawAfterCuitRemoved: string): string {
  return rawAfterCuitRemoved
    .replace(/\bver\s+deudas\b/gi, ' ')
    .replace(/^\s*\d{1,4}\s*[,;\t|]+\s*/, '')
    .replace(/[,;\t|]+/g, ' ')
    .replace(/^[\s\-.:]+|[\s\-.:]+$/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function parseCuitsFromText(text: string): BcraRow[] {
  const lines = text.split(/\r?\n/);
  const seen = new Set<string>();
  const extracted: BcraRow[] = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    const match = line.match(/(20|23|24|27|30|33|34)[\s-]?\d{8}[\s-]?\d/);
    if (match) {
      const cuit = match[0].replace(/\D/g, '');
      if (cuit.length === 11 && !seen.has(cuit)) {
        seen.add(cuit);
        const nombre = cleanPastedName(line.replace(match[0], ''));
        extracted.push({
          id: cuit,
          cuit,
          nombreLista: nombre || 'SIN NOMBRE',
          denominacion: '-',
          periodo: '-',
          peorSituacion: 'Pendiente',
          montoTotal: 0,
          maxAtraso: 0,
          entidades: [],
          histPeriodos: [],
          cheques: [],
          failed: false,
        });
      }
    }
  }
  return extracted;
}

async function fetchWithRetry(url: string, retries = 2, timeoutMs = 15000): Promise<Response> {
  let lastError: unknown;
  for (let i = 0; i <= retries; i++) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);
    try {
      const resp = await fetch(url, { signal: controller.signal });
      window.clearTimeout(timer);
      const isRetryableStatus =
        resp.status === 429 || (resp.status >= 500 && resp.status <= 504);
      if (isRetryableStatus && i < retries) {
        await new Promise((res) => setTimeout(res, 1800 * (i + 1)));
        continue;
      }
      return resp;
    } catch (err) {
      window.clearTimeout(timer);
      lastError = err;
      if (i < retries) {
        await new Promise((res) => setTimeout(res, 1800 * (i + 1)));
        continue;
      }
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Error de conexión');
}

async function consultarUnCuit(r: BcraRow): Promise<void> {
  r.failed = false;
  try {
    const resp = await fetchWithRetry(
      `https://api.bcra.gob.ar/CentralDeDeudores/v1.0/Deudas/${r.cuit}`
    );
    if (resp.status === 200) {
      const json = await resp.json();
      const data = json.results || {};
      const periodos = Array.isArray(data.periodos) ? data.periodos : [];
      r.denominacion = data.denominacion || r.nombreLista;
      if (periodos.length > 0) {
        const ult = periodos[0];
        const ents: BcraEntidad[] = Array.isArray(ult.entidades) ? ult.entidades : [];
        r.periodo = fmtPeriodo(ult.periodo);
        r.entidades = ents;
        r.peorSituacion = ents.reduce((mx, e) => Math.max(mx, e.situacion || 1), 1);
        r.montoTotal = ents.reduce((sum, e) => sum + (e.monto || 0), 0);
        r.maxAtraso = ents.reduce((mx, e) => Math.max(mx, e.diasAtrasoPago || 0), 0);

        if (Number(r.peorSituacion) >= 2) {
          await new Promise((res) => setTimeout(res, 600));
          try {
            const rH = await fetchWithRetry(
              `https://api.bcra.gob.ar/CentralDeDeudores/v1.0/Deudas/Historicas/${r.cuit}`
            );
            if (rH.ok) {
              const jH = await rH.json();
              r.histPeriodos = (jH.results && jH.results.periodos) || [];
            }
          } catch {
            // Optional historical detail
          }
          await new Promise((res) => setTimeout(res, 600));
          try {
            const rC = await fetchWithRetry(
              `https://api.bcra.gob.ar/CentralDeDeudores/v1.0/Deudas/ChequesRechazados/${r.cuit}`
            );
            if (rC.ok) {
              const jC = await rC.json();
              r.cheques = (jC.results && jC.results.causales) || [];
            }
          } catch {
            // Optional cheques detail
          }
        }
      } else {
        r.periodo = '-';
        r.entidades = [];
        r.peorSituacion = 'Sin deudas';
        r.montoTotal = 0;
      }
    } else if (resp.status === 404) {
      r.denominacion = '-';
      r.periodo = '-';
      r.entidades = [];
      r.peorSituacion = 'Sin deudas';
      r.montoTotal = 0;
    } else {
      r.peorSituacion = `Error ${resp.status}`;
      r.failed = true;
    }
  } catch {
    r.peorSituacion = 'Error conexión';
    r.failed = true;
  }
}

function buildPdfDoc(r: BcraRow): jsPDF {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const hoy = new Date().toLocaleDateString('es-AR');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(20, 35, 22);
  doc.text('BANCO CENTRAL DE LA REPÚBLICA ARGENTINA', 14, 16);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(90);
  doc.text(`Fecha de consulta: ${hoy}`, 196, 16, { align: 'right' });

  doc.setDrawColor(20, 35, 22);
  doc.setLineWidth(0.5);
  doc.line(14, 19, 196, 19);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(20, 35, 22);
  doc.text(`Consulta de información para el CUIT-CUIL-CDI ${r.cuit}`, 14, 27);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(40);
  doc.text(
    `Central de Deudores del Sistema Financiero — ${r.denominacion || r.nombreLista}`,
    14,
    33
  );

  doc.setFontSize(8);
  doc.setTextColor(100);
  doc.text('Monto de deuda expresado en miles de pesos.', 14, 39);

  if (r.entidades && r.entidades.length > 0) {
    const bodyRows = r.entidades.map((e) => [
      r.denominacion || r.nombreLista,
      e.entidad || '',
      r.periodo || '-',
      String(e.situacion || ''),
      fmtMonto(e.monto || 0),
      (e.diasAtrasoPago || 0) > 0 || (e.situacion || 0) > 1
        ? String(e.diasAtrasoPago || 0)
        : 'N/A',
      e.refinanciaciones ? '(A)' : '-',
    ]);

    autoTable(doc, {
      startY: 42,
      head: [['Denominación', 'Entidad', 'Período', 'Sit.', 'Monto', 'Días atraso', 'Obs.']],
      body: bodyRows,
      styles: { fontSize: 8, cellPadding: 2.2 },
      headStyles: { fillColor: [20, 35, 22], textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [247, 246, 242] },
    });
  } else {
    doc.setFontSize(10);
    doc.setTextColor(60);
    doc.text(`Estado: ${r.peorSituacion}`, 14, 48);
  }

  const getLastY = () => (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY;
  let finalY = getLastY() ? (getLastY() as number) + 8 : 56;

  if (r.histPeriodos && r.histPeriodos.length > 0) {
    const histRows: string[][] = [];
    for (const p of r.histPeriodos.slice(0, 24)) {
      const pStr = fmtPeriodo(p.periodo);
      for (const ent of p.entidades || []) {
        histRows.push([
          pStr,
          ent.entidad || '',
          String(ent.situacion || '-'),
          fmtMonto(ent.monto || 0),
        ]);
      }
    }
    if (histRows.length > 0) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(20, 35, 22);
      doc.text('Historia 24 meses (resumen por entidad)', 14, finalY);

      autoTable(doc, {
        startY: finalY + 3,
        head: [['Período', 'Entidad', 'Situación', 'Monto (miles $)']],
        body: histRows.slice(0, 40),
        styles: { fontSize: 7.5, cellPadding: 1.8 },
        headStyles: { fillColor: [238, 235, 229], textColor: [20, 35, 22], fontStyle: 'bold' },
      });
      finalY = getLastY() ? (getLastY() as number) + 8 : finalY + 24;
    }
  }

  if (r.cheques && r.cheques.length > 0) {
    const chqRows: string[][] = [];
    for (const c of r.cheques) {
      for (const ent of c.entidades || []) {
        for (const d of ent.detalle || []) {
          chqRows.push([
            String(d.nroCheque || '-'),
            String(d.fechaRechazo || '-').slice(0, 10),
            `$ ${fmtMonto(d.monto || 0)}`,
            c.causal || '-',
            String(d.fechaPago || 'No registra').slice(0, 10),
          ]);
        }
      }
    }
    if (chqRows.length > 0) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(20, 35, 22);
      doc.text('Central de cheques rechazados', 14, finalY);

      autoTable(doc, {
        startY: finalY + 3,
        head: [['Nro. Cheque', 'Fecha Rechazo', 'Monto', 'Causal', 'Fecha Pago']],
        body: chqRows,
        styles: { fontSize: 7.5, cellPadding: 1.8 },
        headStyles: { fillColor: [20, 35, 22], textColor: 255, fontStyle: 'bold' },
      });
    }
  }

  return doc;
}

function buildExcelArrayBuffer(rows: BcraRow[]): ArrayBuffer {
  const data = rows.map((r) => ({
    'CUIT/CUIL': r.cuit,
    'Nombre (Lista)': r.nombreLista,
    'Denominación BCRA': r.denominacion,
    'Período': r.periodo,
    'Peor Situación': r.peorSituacion,
    'Monto Total (miles $)': r.montoTotal,
    'Cant. Entidades': r.entidades.length,
    'Días Atraso Máx': r.maxAtraso,
    'Detalle Entidades': r.entidades
      .map((e) => `${e.entidad || ''} (Sit.${e.situacion || '-'} - $${fmtMonto(e.monto)})`)
      .join(' | '),
  }));
  const wb = createCompatibleWorkbook({
    title: 'Resumen BCRA por CUIT',
    subject: 'Consulta consolidada Central de Deudores BCRA',
  });
  const ws = buildCompatibleSheetFromJson(data, {
    colWidths: [15, 24, 28, 12, 14, 20, 15, 16, 46],
    forceTextColumns: ['CUIT/CUIL', 'Período'],
  });
  appendCompatibleSheet(wb, ws, 'Resumen BCRA');
  return writeCompatibleWorkbookBuffer(wb, 'xlsx');
}

export const MonitorBcraModule: React.FC = () => {
  const [pageView, setPageView] = useState<'input' | 'results'>('input');
  const [bulkInput, setBulkInput] = useState<string>('');
  const [pastedImgUrl, setPastedImgUrl] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState<boolean>(false);

  // OCR state
  const [isOcrRunning, setIsOcrRunning] = useState<boolean>(false);
  const [ocrStatusText, setOcrStatusText] = useState<string>('Iniciando lector OCR...');
  const [ocrPct, setOcrPct] = useState<number>(0);

  // Query state
  const [isQuerying, setIsQuerying] = useState<boolean>(false);
  const [queryStatusText, setQueryStatusText] = useState<string>('Consultando BCRA...');
  const [queryCounterText, setQueryCounterText] = useState<string>('0 / 0');
  const [queryPct, setQueryPct] = useState<number>(0);

  // Results state
  const [rows, setRows] = useState<BcraRow[]>([]);
  const [activeFilter, setActiveFilter] = useState<BcraFilterType>('all');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [viewMode, setViewMode] = useState<ViewMode>('auto');
  const [sortMode, setSortMode] = useState<SortMode>('order');
  const [previewRow, setPreviewRow] = useState<BcraRow | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const imgUrlRef = useRef<string | null>(null);
  const toastSeqRef = useRef<number>(1);

  const showToast = useCallback((text: string, type: ToastType = 'info') => {
    const id = toastSeqRef.current++;
    setToasts((prev) => [...prev, { id, text, type }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3500);
  }, []);

  useEffect(() => {
    return () => {
      if (imgUrlRef.current) {
        URL.revokeObjectURL(imgUrlRef.current);
      }
      document.body.classList.remove('bcra-printing');
    };
  }, []);

  useEffect(() => {
    if (!previewRow) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPreviewRow(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [previewRow]);

  const detectedCount = useMemo(() => parseCuitsFromText(bulkInput).length, [bulkInput]);

  const processImageBlob = useCallback(
    async (blob: File | Blob) => {
      if (imgUrlRef.current) {
        URL.revokeObjectURL(imgUrlRef.current);
      }
      const nextUrl = URL.createObjectURL(blob);
      imgUrlRef.current = nextUrl;
      setPastedImgUrl(nextUrl);

      setIsOcrRunning(true);
      setOcrStatusText('Cargando lector OCR...');
      setOcrPct(0);

      try {
        const result = await Tesseract.recognize(blob, 'spa+eng', {
          logger: (m: { status?: string; progress?: number }) => {
            if (m.status === 'recognizing text') {
              const pct = Math.round((m.progress || 0) * 100);
              setOcrStatusText('Leyendo CUITs y celdas de la imagen...');
              setOcrPct(pct);
            }
          },
        });

        const parsed = parseCuitsFromText(result.data?.text || '');
        if (parsed.length === 0) {
          showToast('No se detectaron CUITs de 11 dígitos en la imagen.', 'warn');
        } else {
          setBulkInput(
            parsed
              .map((p) => (p.nombreLista !== 'SIN NOMBRE' ? `${p.cuit}\t${p.nombreLista}` : p.cuit))
              .join('\n')
          );
          showToast(`Se identificaron ${parsed.length} CUITs únicos en la imagen.`, 'success');
        }
      } catch {
        showToast('Error al leer la imagen con OCR.', 'error');
      } finally {
        window.setTimeout(() => {
          setIsOcrRunning(false);
        }, 600);
      }
    },
    [showToast]
  );

  // Global paste listener while Monitor BCRA is active
  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      if (pageView !== 'input') return;
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.indexOf('image') !== -1) {
          const blob = item.getAsFile();
          if (blob) {
            e.preventDefault();
            void processImageBlob(blob);
          }
          break;
        }
      }
    };
    document.addEventListener('paste', handlePaste);
    return () => document.removeEventListener('paste', handlePaste);
  }, [pageView, processImageBlob]);

  const handleClearInput = () => {
    setBulkInput('');
    if (imgUrlRef.current) {
      URL.revokeObjectURL(imgUrlRef.current);
      imgUrlRef.current = null;
    }
    setPastedImgUrl(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    setRows([]);
    showToast('Formulario limpiado.', 'info');
  };

  const handleLoadDemo = () => {
    setBulkInput(
      '23434099854 ZAMORA NOEMI\n30712019480 TRANSGRIFF S.A.\n30718722469 IPORA LA COE SRL'
    );
    setPageView('input');
    showToast('Lista de ejemplo cargada. Presioná Consultar BCRA.', 'info');
  };

  const handleRunConsultaBcra = async () => {
    if (isQuerying) return;
    const parsed = parseCuitsFromText(bulkInput);
    if (parsed.length === 0) {
      showToast('Pegá al menos un CUIT válido de 11 dígitos antes de consultar.', 'warn');
      return;
    }

    setIsQuerying(true);
    setQueryPct(0);
    setQueryCounterText(`0 / ${parsed.length}`);
    setQueryStatusText('Iniciando consulta al BCRA...');

    const workingRows = parsed.map((item) => ({ ...item }));

    // Pass 1: Query all CUITs sequentially
    for (let i = 0; i < workingRows.length; i++) {
      const r = workingRows[i];
      setQueryStatusText(`Consultando (${r.cuit}) ${r.nombreLista}...`);
      setQueryCounterText(`${i + 1} / ${workingRows.length}`);
      setQueryPct(Math.round(((i + 1) / workingRows.length) * 100));
      await consultarUnCuit(r);
      if (i < workingRows.length - 1) {
        await new Promise((res) => setTimeout(res, 750));
      }
    }

    // Pass 2 & Pass 3: Retry ONLY CUITs that failed in the previous pass (even if all failed)
    const retryPasses = [
      { label: 'Segunda pasada', waitBeforeMs: 2500, spacingMs: 1300 },
      { label: 'Tercera pasada final', waitBeforeMs: 4000, spacingMs: 1800 },
    ];

    for (const pass of retryPasses) {
      const fallidos = workingRows.filter((r) => r.failed);
      if (fallidos.length === 0) break;

      setQueryStatusText(
        `${pass.label}: reintentando solo ${fallidos.length} CUIT(s) con error de conexión...`
      );
      setQueryCounterText(`0 / ${fallidos.length}`);
      setQueryPct(0);
      await new Promise((res) => setTimeout(res, pass.waitBeforeMs));

      for (let i = 0; i < fallidos.length; i++) {
        const r = fallidos[i];
        setQueryStatusText(`${pass.label} · Reintentando (${r.cuit}) ${r.nombreLista}...`);
        setQueryCounterText(`${i + 1} / ${fallidos.length}`);
        setQueryPct(Math.round(((i + 1) / fallidos.length) * 100));
        await consultarUnCuit(r);
        if (i < fallidos.length - 1) {
          await new Promise((res) => setTimeout(res, pass.spacingMs));
        }
      }
    }

    const remainingFailed = workingRows.filter((r) => r.failed).length;
    setRows(workingRows);
    setActiveFilter('all');
    setSearchTerm('');
    setIsQuerying(false);
    setPageView('results');
    if (remainingFailed > 0) {
      showToast(
        `Consulta finalizada con ${remainingFailed} CUIT(s) sin respuesta. Podés reintentar solo esos desde la barra superior.`,
        'warn'
      );
    } else {
      showToast(`Consulta finalizada (${workingRows.length} CUITs procesados).`, 'success');
    }
  };

  const handleRetryFailedOnly = async (targetCuits?: string[]) => {
    if (isQuerying) return;
    const targets = targetCuits
      ? rows.filter((r) => targetCuits.includes(r.cuit))
      : rows.filter((r) => r.failed);

    if (targets.length === 0) {
      showToast('No hay CUITs fallidos para reintentar.', 'info');
      return;
    }

    setIsQuerying(true);
    setQueryPct(0);
    setQueryCounterText(`0 / ${targets.length}`);
    setQueryStatusText(`Reintentando ${targets.length} CUIT(s) con error...`);

    const workingRows = rows.map((item) => ({ ...item }));
    const targetSet = new Set(targets.map((t) => t.cuit));
    const toRetry = workingRows.filter((r) => targetSet.has(r.cuit));

    for (let i = 0; i < toRetry.length; i++) {
      const r = toRetry[i];
      setQueryStatusText(`Reintentando (${r.cuit}) ${r.nombreLista}...`);
      setQueryCounterText(`${i + 1} / ${toRetry.length}`);
      setQueryPct(Math.round(((i + 1) / toRetry.length) * 100));
      await consultarUnCuit(r);
      setRows([...workingRows]);
      if (i < toRetry.length - 1) {
        await new Promise((res) => setTimeout(res, 1300));
      }
    }

    const stillFailed = workingRows.filter((r) => r.failed).length;
    setRows(workingRows);
    setIsQuerying(false);
    if (stillFailed === 0) {
      if (activeFilter === 'failed') setActiveFilter('all');
      showToast(`Se recuperaron todos los CUITs pendientes.`, 'success');
    } else {
      showToast(`Reintento terminado. Aún quedan ${stillFailed} CUIT(s) con error.`, 'warn');
    }
  };

  const kpis = useMemo(() => {
    let sit1 = 0;
    let sit2 = 0;
    let sit3Only = 0;
    let failed = 0;
    let nodebt = 0;
    let monto = 0;
    for (const r of rows) {
      const s = Number(r.peorSituacion);
      if (r.failed) failed++;
      if (s === 1) sit1++;
      else if (s === 2) sit2++;
      else if (s >= 3) sit3Only++;
      else if (r.peorSituacion === 'Sin deudas') nodebt++;
      monto += Number(r.montoTotal) || 0;
    }
    return {
      total: rows.length,
      sit1,
      sit2,
      sit3Only,
      failed,
      sit3: sit3Only + failed,
      nodebt,
      monto,
    };
  }, [rows]);

  const filteredRows = useMemo(() => {
    const list = rows.filter((r) => {
      if (activeFilter === 'sit2plus' && !(Number(r.peorSituacion) >= 2)) return false;
      if (activeFilter === 'sit1' && Number(r.peorSituacion) !== 1) return false;
      if (activeFilter === 'nodebt' && r.peorSituacion !== 'Sin deudas') return false;
      if (activeFilter === 'failed' && !r.failed) return false;
      if (searchTerm.trim()) {
        const q = searchTerm.trim().toLowerCase();
        return (
          r.cuit.includes(q) ||
          r.nombreLista.toLowerCase().includes(q) ||
          (r.denominacion || '').toLowerCase().includes(q)
        );
      }
      return true;
    });

    if (sortMode === 'sit_desc') {
      return [...list].sort((a, b) => {
        const sa = Number(a.peorSituacion) || (a.failed ? 99 : 0);
        const sb = Number(b.peorSituacion) || (b.failed ? 99 : 0);
        if (sb !== sa) return sb - sa;
        return (b.montoTotal || 0) - (a.montoTotal || 0);
      });
    }
    if (sortMode === 'monto_desc') {
      return [...list].sort((a, b) => (b.montoTotal || 0) - (a.montoTotal || 0));
    }
    return list;
  }, [rows, activeFilter, searchTerm, sortMode]);

  const handleDownloadSinglePdf = (r: BcraRow) => {
    const doc = buildPdfDoc(r);
    doc.save(`${r.cuit}_situacion_${r.peorSituacion}.pdf`);
    showToast(`PDF descargado para ${r.cuit}.`, 'success');
  };

  const handleDownloadZipAll = async () => {
    if (rows.length === 0) return;
    const zip = new JSZip();
    zip.file('resumen_bcra_por_cuit.xlsx', buildExcelArrayBuffer(rows));

    const sit2Plus = rows.filter((r) => Number(r.peorSituacion) >= 2);
    const pdfTargets = sit2Plus.length > 0 ? sit2Plus : rows;

    for (const r of pdfTargets) {
      const doc = buildPdfDoc(r);
      const pdfBlob = doc.output('blob');
      zip.file(`${r.cuit}_situacion_${r.peorSituacion}.pdf`, pdfBlob);
    }

    const content = await zip.generateAsync({ type: 'blob' });
    const url = URL.createObjectURL(content);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'reportes_bcra.zip';
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast(`ZIP descargado con Excel + ${pdfTargets.length} PDF(s).`, 'success');
  };

  const handleExportExcelOnly = () => {
    if (rows.length === 0) return;
    const buf = buildExcelArrayBuffer(rows);
    const blob = new Blob([buf], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'resumen_bcra_por_cuit.xlsx';
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('Excel descargado.', 'success');
  };

  const handlePrintModal = () => {
    document.body.classList.add('bcra-printing');
    const cleanup = () => {
      document.body.classList.remove('bcra-printing');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.print();
    window.setTimeout(cleanup, 1500);
  };

  const renderSituationBadge = (val: number | string) => {
    if (val === 'Sin deudas') {
      return (
        <span className="inline-block px-2 py-0.5 text-[11px] font-bold bg-[#f3f2ed] text-[#555555] border border-slate-200 whitespace-nowrap">
          Sin deudas
        </span>
      );
    }
    if (String(val).startsWith('Error')) {
      return (
        <span className="inline-block px-2 py-0.5 text-[11px] font-bold bg-red-50 text-red-800 border border-red-300 whitespace-nowrap">
          {String(val)}
        </span>
      );
    }
    const num = Number(val);
    if (num === 1) {
      return (
        <span className="inline-block px-2 py-0.5 text-xs font-mono font-black bg-emerald-50 text-emerald-800 border border-emerald-300 tabular-nums">
          Sit. 1
        </span>
      );
    }
    if (num === 2) {
      return (
        <span className="inline-block px-2 py-0.5 text-xs font-mono font-black bg-amber-50 text-amber-800 border border-amber-300 tabular-nums">
          Sit. 2
        </span>
      );
    }
    if (num >= 3) {
      return (
        <span className="inline-block px-2 py-0.5 text-xs font-mono font-black bg-red-50 text-red-800 border border-red-300 tabular-nums">
          Sit. {num}
        </span>
      );
    }
    return <span className="text-xs text-[#666666]">{String(val)}</span>;
  };

  const cycleSortMode = () => {
    setSortMode((prev) =>
      prev === 'order' ? 'sit_desc' : prev === 'sit_desc' ? 'monto_desc' : 'order'
    );
  };

  const sortLabel =
    sortMode === 'order'
      ? 'Orden: Lista'
      : sortMode === 'sit_desc'
      ? 'Orden: Mayor Sit.'
      : 'Orden: Mayor Deuda';

  const tableWrapperClass =
    viewMode === 'table'
      ? 'block overflow-x-auto border border-slate-200'
      : viewMode === 'cards'
      ? 'hidden'
      : 'hidden @5xl:block overflow-x-auto border border-slate-200';

  const cardsWrapperClass =
    viewMode === 'cards'
      ? 'grid grid-cols-1 @xl:grid-cols-2 @5xl:grid-cols-3 gap-2.5 sm:gap-3'
      : viewMode === 'table'
      ? 'hidden'
      : '@5xl:hidden grid grid-cols-1 @xl:grid-cols-2 gap-2.5 sm:gap-3';

  return (
    <div className="@container flex-1 min-h-0 h-full w-full flex flex-col bg-slate-100 overflow-hidden">
      {/* Toast Notifications */}
      {toasts.length > 0 && (
        <div
          className="fixed bottom-20 md:bottom-4 right-3 sm:right-4 z-50 space-y-2 max-w-[calc(100vw-24px)] sm:max-w-sm pointer-events-none"
          aria-live="polite"
        >
          {toasts.map((t) => {
            const toneClass =
              t.type === 'success'
                ? 'bg-emerald-600 text-white border-emerald-700'
                : t.type === 'warn'
                ? 'bg-amber-600 text-white border-amber-700'
                : t.type === 'error'
                ? 'bg-rose-600 text-white border-rose-700'
                : 'bg-slate-900 text-white border-slate-700';
            return (
              <div
                key={t.id}
                className={`px-4 py-2.5 rounded-xl border shadow-lg text-xs font-bold pointer-events-auto ${toneClass}`}
              >
                {t.text}
              </div>
            );
          })}
        </div>
      )}

      {/* Main Scrollable Content */}
      <div className="flex-1 min-h-0 overflow-y-auto p-1 sm:p-2 pb-20 md:pb-4 space-y-3">
        {/* Slim Contextual Action Bar (no duplicate dark header) */}
        <div className="bg-white border border-slate-200 rounded-2xl p-3 sm:p-4 shadow-2xs flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-violet-100 text-violet-700 flex items-center justify-center shrink-0">
              <Landmark className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-slate-900 leading-tight truncate">
                {pageView === 'results' ? 'Resultados de la consulta BCRA' : 'Consultar situación de CUITs en el BCRA'}
              </p>
              <p className="text-xs text-slate-500 mt-0.5 truncate">
                {pageView === 'results'
                  ? `${kpis.total} CUITs consultados · ${kpis.sit2 + kpis.sit3} con situación 2+ o error`
                  : 'Pegá una lista o captura de pantalla y descargá Excel o PDFs'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {pageView === 'results' ? (
              <button
                type="button"
                onClick={() => setPageView('input')}
                className="min-h-[42px] px-3.5 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-800 transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <ArrowLeft className="w-4 h-4 shrink-0" />
                <span>Nueva consulta</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleLoadDemo}
                className="min-h-[42px] px-3.5 rounded-xl text-xs font-bold bg-violet-50 hover:bg-violet-100 text-violet-700 border border-violet-200 transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Sparkles className="w-4 h-4 shrink-0" />
                <span>Cargar ejemplo</span>
              </button>
            )}
          </div>
        </div>

        {pageView === 'input' ? (
          /* PÁGINA 1: CARGA DE CUITs / CAPTURA */
          <section className="w-full flex flex-col gap-3">
            <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-2xs flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div className="min-w-0">
                  <h2 className="font-bold text-slate-900 text-base">
                    Cargar CUITs o CUILs
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Pegá una imagen con{' '}
                    <kbd className="px-1.5 py-0.5 bg-slate-100 border border-slate-200 rounded-md font-mono text-[11px]">
                      Ctrl + V
                    </kbd>{' '}
                    o escribí los números uno debajo del otro.
                  </p>
                </div>
                {isOcrRunning && (
                  <span className="text-xs font-mono font-bold px-3 py-1 rounded-xl bg-violet-50 border border-violet-200 text-violet-700 whitespace-nowrap tabular-nums">
                    Leyendo imagen ({ocrPct}%)
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 @3xl:grid-cols-12 gap-4 items-stretch">
                {/* Image Paste / Upload + OCR Progress */}
                <div className="@3xl:col-span-5 flex flex-col gap-3">
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => fileInputRef.current?.click()}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        fileInputRef.current?.click();
                      }
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDragging(true);
                    }}
                    onDragLeave={() => setIsDragging(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setIsDragging(false);
                      if (e.dataTransfer.files && e.dataTransfer.files[0]) {
                        void processImageBlob(e.dataTransfer.files[0]);
                      }
                    }}
                    className={`flex-1 min-h-[160px] @3xl:min-h-[240px] border-2 border-dashed rounded-2xl p-5 text-center flex flex-col items-center justify-center transition-colors cursor-pointer ${
                      isDragging
                        ? 'border-violet-500 bg-violet-50'
                        : 'border-slate-300 hover:border-violet-400 bg-slate-50'
                    }`}
                  >
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        if (e.target.files && e.target.files[0]) {
                          void processImageBlob(e.target.files[0]);
                        }
                      }}
                    />

                    {pastedImgUrl ? (
                      <div className="space-y-2 w-full">
                        <img
                          src={pastedImgUrl}
                          alt="Imagen pegada para OCR"
                          className="max-h-52 mx-auto rounded-xl border border-slate-200 object-contain max-w-full h-auto bg-white"
                        />
                        <p className="text-xs text-slate-500">
                          Imagen cargada (Ctrl + V para cambiar o clic para subir otra)
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-2 max-w-xs">
                        <div className="w-11 h-11 mx-auto rounded-xl bg-white border border-slate-200 text-violet-600 flex items-center justify-center shadow-2xs">
                          <ImagePlus className="w-5 h-5" />
                        </div>
                        <p className="text-sm font-bold text-slate-900">
                          Pegá una captura o subí una imagen
                        </p>
                        <p className="text-xs text-slate-500 leading-relaxed">
                          Detecta automáticamente los CUITs de 11 dígitos y los agrega a la lista.
                        </p>
                      </div>
                    )}
                  </div>

                  {isOcrRunning && (
                    <div className="space-y-1.5 bg-slate-50 p-3 rounded-xl border border-slate-200">
                      <div className="flex justify-between text-xs font-mono text-slate-800 tabular-nums">
                        <span className="truncate">{ocrStatusText}</span>
                        <span className="shrink-0">{ocrPct}%</span>
                      </div>
                      <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-violet-600 rounded-full transition-all duration-150"
                          style={{ width: `${ocrPct}%` }}
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Textarea + Actions */}
                <div className="@3xl:col-span-7 flex flex-col gap-3">
                  <div className="flex-1 flex flex-col space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label htmlFor="bcra-bulk-input" className="text-xs font-bold text-slate-800">
                        Lista de CUITs / CUILs (uno por línea)
                      </label>
                      <span className="text-xs font-mono font-bold text-violet-700 bg-violet-50 px-2.5 py-0.5 rounded-lg border border-violet-200 tabular-nums">
                        {detectedCount} detectado{detectedCount === 1 ? '' : 's'}
                      </span>
                    </div>
                    <textarea
                      id="bcra-bulk-input"
                      rows={9}
                      value={bulkInput}
                      onChange={(e) => setBulkInput(e.target.value)}
                      placeholder={
                        'Pegá tus CUITs acá, por ejemplo:\n30718211715\n23434099854 ZAMORA NOEMI\n20-32776768-3 RICOBELLI JUAN\n30712019480'
                      }
                      className="flex-1 min-h-[200px] @3xl:min-h-[260px] w-full px-3.5 py-3 text-base sm:text-sm font-mono bg-slate-50 border border-slate-300 rounded-xl focus:border-violet-500 focus:bg-white outline-hidden resize-y text-slate-900"
                    />
                  </div>

                  {isQuerying && (
                    <div className="space-y-1.5 bg-violet-50 p-3 rounded-xl border border-violet-200">
                      <div className="flex justify-between gap-2 text-xs font-mono font-bold text-violet-900 tabular-nums">
                        <span className="truncate">{queryStatusText}</span>
                        <span className="shrink-0">{queryCounterText}</span>
                      </div>
                      <div className="w-full h-2.5 bg-violet-200/70 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-violet-600 rounded-full transition-all duration-150"
                          style={{ width: `${queryPct}%` }}
                        />
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-2 sm:flex sm:flex-wrap sm:items-center sm:justify-end gap-2.5 pt-3 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={handleClearInput}
                      disabled={isQuerying}
                      className="min-h-[46px] px-4 py-2 text-xs sm:text-sm font-bold rounded-xl border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 transition-colors flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap disabled:opacity-50"
                    >
                      <Trash2 className="w-4 h-4 shrink-0" />
                      <span>Limpiar</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleRunConsultaBcra()}
                      disabled={isQuerying}
                      className="min-h-[46px] px-6 py-2 text-xs sm:text-sm font-bold rounded-xl bg-violet-600 text-white hover:bg-violet-700 shadow-xs transition-colors flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap disabled:opacity-60 disabled:cursor-not-allowed"
                    >
                      <SearchCheck className="w-4 h-4 shrink-0" />
                      <span>{isQuerying ? 'Consultando...' : 'Consultar BCRA'}</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </section>
        ) : (
          /* PÁGINA 2: RESULTADOS */
          <section className="w-full space-y-3">
            {/* Download Action Bar */}
            <div className="bg-white border border-slate-200 rounded-2xl p-3 sm:p-4 shadow-2xs flex flex-wrap items-center justify-end gap-2">
              {kpis.failed > 0 && (
                <button
                  type="button"
                  disabled={isQuerying}
                  onClick={() => void handleRetryFailedOnly()}
                  className="min-h-[44px] px-4 py-2 rounded-xl text-xs sm:text-sm font-bold bg-rose-600 text-white hover:bg-rose-700 transition-colors flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap disabled:opacity-60"
                >
                  <RefreshCw className={`w-4 h-4 shrink-0 ${isQuerying ? 'animate-spin' : ''}`} />
                  <span>
                    {isQuerying ? 'Reintentando...' : `Reintentar fallidos (${kpis.failed})`}
                  </span>
                </button>
              )}
              <button
                type="button"
                onClick={() => void handleDownloadZipAll()}
                className="min-h-[44px] px-4 py-2 rounded-xl text-xs sm:text-sm font-bold bg-slate-900 text-white hover:bg-slate-800 transition-colors flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
              >
                <Archive className="w-4 h-4 shrink-0" />
                <span>Descargar ZIP (Excel + PDFs)</span>
              </button>
              <button
                type="button"
                onClick={handleExportExcelOnly}
                className="min-h-[44px] px-4 py-2 rounded-xl text-xs sm:text-sm font-bold bg-emerald-600 text-white hover:bg-emerald-700 transition-colors flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <FileSpreadsheet className="w-4 h-4 shrink-0" />
                <span>Solo Excel</span>
              </button>
            </div>

            {isQuerying && (
              <div className="bg-violet-50 border border-violet-200 rounded-2xl p-3 space-y-1.5">
                <div className="flex justify-between gap-2 text-xs font-mono font-bold text-violet-900 tabular-nums">
                  <span className="truncate">{queryStatusText}</span>
                  <span className="shrink-0">{queryCounterText}</span>
                </div>
                <div className="w-full h-2 bg-violet-200/70 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-violet-600 rounded-full transition-all duration-150"
                    style={{ width: `${queryPct}%` }}
                  />
                </div>
              </div>
            )}

            {/* KPI Cards */}
            <div className="grid grid-cols-2 @md:grid-cols-3 @4xl:grid-cols-5 gap-2.5">
              <button
                type="button"
                onClick={() => setActiveFilter('all')}
                className={`text-left p-3.5 rounded-2xl border transition-colors cursor-pointer shadow-2xs ${
                  activeFilter === 'all'
                    ? 'bg-white border-slate-900 ring-1 ring-slate-900'
                    : 'bg-white border-slate-200 hover:border-slate-400'
                }`}
              >
                <div className="text-xs text-slate-500 font-medium truncate">Total CUITs</div>
                <div className="text-xl font-black font-mono text-slate-900 tabular-nums mt-0.5">
                  {kpis.total}
                </div>
              </button>

              <button
                type="button"
                onClick={() => setActiveFilter('sit1')}
                className={`text-left p-3.5 rounded-2xl border transition-colors cursor-pointer shadow-2xs ${
                  activeFilter === 'sit1'
                    ? 'bg-emerald-50 border-emerald-500 ring-1 ring-emerald-500'
                    : 'bg-emerald-50/70 border-emerald-200 hover:border-emerald-400'
                }`}
              >
                <div className="text-xs text-emerald-700 font-medium truncate">Sit. 1 (Normal)</div>
                <div className="text-xl font-black font-mono text-emerald-800 tabular-nums mt-0.5">
                  {kpis.sit1}
                </div>
              </button>

              <button
                type="button"
                onClick={() => setActiveFilter('sit2plus')}
                className={`text-left p-3.5 rounded-2xl border transition-colors cursor-pointer shadow-2xs ${
                  activeFilter === 'sit2plus'
                    ? 'bg-amber-50 border-amber-500 ring-1 ring-amber-500'
                    : 'bg-amber-50/70 border-amber-200 hover:border-amber-400'
                }`}
              >
                <div className="text-xs text-amber-700 font-medium truncate">Sit. 2 (Riesgo bajo)</div>
                <div className="text-xl font-black font-mono text-amber-800 tabular-nums mt-0.5">
                  {kpis.sit2}
                </div>
              </button>

              <button
                type="button"
                onClick={() => setActiveFilter('sit2plus')}
                className="text-left p-3.5 rounded-2xl bg-rose-50/70 border border-rose-200 hover:border-rose-400 transition-colors cursor-pointer shadow-2xs"
              >
                <div className="text-xs text-rose-700 font-medium truncate">Sit. 3+ / Error</div>
                <div className="text-xl font-black font-mono text-rose-800 tabular-nums mt-0.5">
                  {kpis.sit3}
                </div>
              </button>

              <div className="p-3.5 rounded-2xl bg-white border border-slate-200 shadow-2xs col-span-2 @md:col-span-2 @4xl:col-span-1">
                <div className="text-xs text-slate-500 font-medium truncate">Deuda Total (miles $)</div>
                <div className="text-xl font-black font-mono text-slate-900 tabular-nums mt-0.5">
                  {fmtMonto(kpis.monto)}
                </div>
              </div>
            </div>

            {/* Filters & Results */}
            <div className="bg-white border border-slate-200 rounded-2xl p-3 sm:p-4 shadow-2xs space-y-3.5">
              <div className="flex flex-col @3xl:flex-row @3xl:items-center @3xl:justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-1 bg-slate-100 p-1 rounded-xl">
                  {(
                    [
                      { id: 'all', label: `Todos (${kpis.total})` },
                      { id: 'sit2plus', label: `Situación 2+ (${kpis.sit2 + kpis.sit3Only})` },
                      { id: 'sit1', label: `Sit. 1 (${kpis.sit1})` },
                      { id: 'nodebt', label: `Sin deudas (${kpis.nodebt})` },
                      ...(kpis.failed > 0
                        ? [{ id: 'failed' as BcraFilterType, label: `Con error (${kpis.failed})` }]
                        : []),
                    ] as Array<{ id: BcraFilterType; label: string }>
                  ).map((f) => {
                    const isActive = activeFilter === f.id;
                    return (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setActiveFilter(f.id)}
                        className={`min-h-[38px] px-3 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                          isActive
                            ? 'bg-slate-900 text-white shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900 hover:bg-white/70'
                        }`}
                      >
                        {f.label}
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center gap-2 w-full @3xl:w-auto">
                  <div className="relative flex-1 min-w-[180px] @3xl:w-64">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      placeholder="Buscar CUIT o nombre..."
                      className="w-full min-h-[42px] pl-9 pr-8 py-1.5 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:border-violet-500 focus:bg-white outline-hidden"
                    />
                    {searchTerm && (
                      <button
                        type="button"
                        onClick={() => setSearchTerm('')}
                        aria-label="Limpiar búsqueda"
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-900 cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={cycleSortMode}
                    className="min-h-[42px] px-3 py-1.5 text-xs font-bold rounded-xl bg-slate-100 text-slate-800 border border-slate-200 hover:bg-slate-200 transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                    title="Cambiar orden de resultados"
                  >
                    <ArrowUpDown className="w-3.5 h-3.5 shrink-0" />
                    <span>{sortLabel}</span>
                  </button>

                  <div
                    className="inline-flex items-center bg-slate-100 p-1 rounded-xl shrink-0"
                    role="group"
                    aria-label="Modo de visualización"
                  >
                    <button
                      type="button"
                      onClick={() => setViewMode('auto')}
                      className={`min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                        viewMode === 'auto'
                          ? 'bg-white text-slate-900 shadow-2xs'
                          : 'text-slate-500 hover:text-slate-900'
                      }`}
                    >
                      Auto
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode('table')}
                      title="Vista de tabla"
                      className={`min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-bold transition-colors flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                        viewMode === 'table'
                          ? 'bg-white text-slate-900 shadow-2xs'
                          : 'text-slate-500 hover:text-slate-900'
                      }`}
                    >
                      <Table2 className="w-3.5 h-3.5 shrink-0" />
                      <span className="hidden sm:inline">Tabla</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode('cards')}
                      title="Vista de tarjetas"
                      className={`min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-bold transition-colors flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                        viewMode === 'cards'
                          ? 'bg-white text-slate-900 shadow-2xs'
                          : 'text-slate-500 hover:text-slate-900'
                      }`}
                    >
                      <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
                      <span className="hidden sm:inline">Tarjetas</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Desktop Table View */}
              <div className={`${tableWrapperClass} rounded-xl border border-slate-200 overflow-hidden`}>
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 text-slate-700 border-b border-slate-200">
                      <th className="py-2.5 px-3 font-bold w-10">#</th>
                      <th className="py-2.5 px-3 font-bold whitespace-nowrap">CUIT / CUIL</th>
                      <th className="hidden @6xl:table-cell py-2.5 px-3 font-bold">Nombre (Lista)</th>
                      <th className="py-2.5 px-3 font-bold">Denominación BCRA</th>
                      <th className="py-2.5 px-3 font-bold text-center whitespace-nowrap">Período</th>
                      <th className="py-2.5 px-3 font-bold text-center whitespace-nowrap">Peor Sit.</th>
                      <th className="py-2.5 px-3 font-bold text-right whitespace-nowrap">Monto (miles $)</th>
                      <th className="py-2.5 px-3 font-bold">Entidades</th>
                      <th className="py-2.5 px-3 font-bold text-center whitespace-nowrap">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredRows.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="py-10 text-center text-slate-500 text-sm">
                          No hay resultados con el filtro actual.
                        </td>
                      </tr>
                    ) : (
                      filteredRows.map((r, idx) => (
                        <tr key={r.id} className="hover:bg-slate-50 transition-colors align-top">
                          <td className="py-2.5 px-3 font-mono text-slate-400 tabular-nums">{idx + 1}</td>
                          <td className="py-2.5 px-3 font-mono font-bold text-slate-900 tabular-nums whitespace-nowrap">
                            {r.cuit}
                          </td>
                          <td className="hidden @6xl:table-cell py-2.5 px-3 font-semibold text-slate-800">
                            {r.nombreLista}
                          </td>
                          <td className="py-2.5 px-3 text-slate-800">
                            <div className="font-semibold">
                              {r.denominacion !== '-' ? r.denominacion : r.nombreLista}
                            </div>
                            <div className="@6xl:hidden text-[11px] text-slate-500 mt-0.5">
                              {r.nombreLista !== 'SIN NOMBRE' ? r.nombreLista : ''}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-center font-mono text-slate-600 tabular-nums whitespace-nowrap">
                            {r.periodo}
                          </td>
                          <td className="py-2.5 px-3 text-center whitespace-nowrap">
                            {renderSituationBadge(r.peorSituacion)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900 tabular-nums whitespace-nowrap">
                            {r.montoTotal ? fmtMonto(r.montoTotal) : '0'}
                          </td>
                          <td className="py-2.5 px-3 min-w-[210px]">
                            {r.entidades.length > 0 ? (
                              <div className="space-y-0.5">
                                {r.entidades.map((e, eIdx) => (
                                  <div key={eIdx} className="text-[11px] leading-snug text-slate-700">
                                    <span className="font-bold">{e.entidad || 'Entidad'}</span>{' '}
                                    <span className="text-slate-500 font-mono tabular-nums whitespace-nowrap">
                                      (Sit. {e.situacion || '-'} · ${fmtMonto(e.monto)})
                                    </span>
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <span className="text-slate-400">-</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-center whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              {r.failed && (
                                <button
                                  type="button"
                                  disabled={isQuerying}
                                  onClick={() => void handleRetryFailedOnly([r.cuit])}
                                  className="px-2.5 py-1.5 rounded-lg text-xs font-bold bg-rose-600 text-white hover:bg-rose-700 transition-colors inline-flex items-center gap-1 cursor-pointer whitespace-nowrap disabled:opacity-60"
                                >
                                  <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                                  <span>Reintentar</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleDownloadSinglePdf(r)}
                                className="px-2.5 py-1.5 rounded-lg text-xs font-bold bg-slate-900 text-white hover:bg-slate-800 transition-colors inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                              >
                                <FileDown className="w-3.5 h-3.5 shrink-0" />
                                <span>PDF</span>
                              </button>
                              {r.entidades.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() => setPreviewRow(r)}
                                  className="px-2.5 py-1.5 rounded-lg text-xs font-bold bg-slate-100 text-slate-800 hover:bg-slate-200 transition-colors inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                                >
                                  <Eye className="w-3.5 h-3.5 shrink-0" />
                                  <span>Ver</span>
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {/* Mobile / Cards View */}
              <div className={cardsWrapperClass}>
                {filteredRows.length === 0 ? (
                  <div className="col-span-full py-10 text-center text-slate-500 text-sm rounded-xl border border-slate-200 bg-slate-50">
                    No hay resultados con el filtro actual.
                  </div>
                ) : (
                  filteredRows.map((r, idx) => (
                    <div
                      key={r.id}
                      className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 flex flex-col justify-between gap-2.5"
                    >
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-xs font-mono text-slate-500 tabular-nums">
                              #{idx + 1} · {r.cuit}
                            </div>
                            <div className="text-sm font-bold text-slate-900 truncate">
                              {r.denominacion !== '-' ? r.denominacion : r.nombreLista}
                            </div>
                            {r.denominacion !== '-' && r.nombreLista !== 'SIN NOMBRE' && (
                              <div className="text-xs text-slate-500 truncate">
                                Lista: {r.nombreLista}
                              </div>
                            )}
                          </div>
                          {renderSituationBadge(r.peorSituacion)}
                        </div>

                        <div className="flex items-center justify-between text-xs border-t border-b border-slate-200 py-2 font-mono tabular-nums">
                          <span className="text-slate-500">Período: {r.periodo}</span>
                          <span className="font-bold text-slate-900">
                            ${r.montoTotal ? fmtMonto(r.montoTotal) : '0'} mil
                          </span>
                        </div>

                        {r.entidades.length > 0 && (
                          <div className="space-y-1 text-xs">
                            {r.entidades.map((e, eIdx) => (
                              <div key={eIdx} className="text-slate-700 leading-snug">
                                <span className="font-bold">{e.entidad || 'Entidad'}</span>{' '}
                                <span className="text-slate-500 font-mono tabular-nums">
                                  (Sit. {e.situacion || '-'} · ${fmtMonto(e.monto)})
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-2 pt-1">
                        {r.failed && (
                          <button
                            type="button"
                            disabled={isQuerying}
                            onClick={() => void handleRetryFailedOnly([r.cuit])}
                            className="flex-1 min-h-[44px] px-3 py-2 rounded-xl text-xs font-bold bg-rose-600 text-white hover:bg-rose-700 flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-60"
                          >
                            <RefreshCw className="w-4 h-4 shrink-0" />
                            <span>Reintentar</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDownloadSinglePdf(r)}
                          className="flex-1 min-h-[44px] px-3 py-2 rounded-xl text-xs font-bold bg-slate-900 text-white hover:bg-slate-800 flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                        >
                          <FileDown className="w-4 h-4 shrink-0" />
                          <span>Descargar PDF</span>
                        </button>
                        {r.entidades.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setPreviewRow(r)}
                            className="min-h-[44px] px-4 py-2 rounded-xl text-xs font-bold bg-white text-slate-800 border border-slate-300 hover:bg-slate-100 flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                          >
                            <Eye className="w-4 h-4 shrink-0" />
                            <span>Ver</span>
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </section>
        )}
      </div>

      {/* Modal: Vista Previa de Informe BCRA */}
      {previewRow && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPreviewRow(null);
          }}
        >
          <div className="bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl max-w-4xl w-full h-[92dvh] sm:h-auto sm:max-h-[90dvh] flex flex-col overflow-hidden">
            <div className="px-4 sm:px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between gap-2 shrink-0">
              <h3 className="font-bold text-sm sm:text-base truncate">
                Vista previa de informe BCRA
              </h3>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handlePrintModal}
                  className="min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-bold bg-white text-slate-900 hover:bg-slate-100 transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Printer className="w-3.5 h-3.5 shrink-0" />
                  <span>Imprimir</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewRow(null)}
                  aria-label="Cerrar vista previa"
                  className="min-w-[40px] min-h-[40px] rounded-xl p-2 hover:bg-slate-800 text-white transition-colors flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div id="bcra-print-area" className="p-4 sm:p-6 overflow-y-auto space-y-5 text-sm text-[#111111]">
              <div className="border-b-2 border-slate-800 pb-3 flex flex-wrap justify-between items-end gap-2">
                <div>
                  <div className="text-xs font-bold text-slate-900 uppercase">
                    Banco Central de la República Argentina
                  </div>
                  <h4 className="text-base sm:text-lg font-black text-slate-900 mt-0.5 font-mono tabular-nums">
                    Consulta CUIT-CUIL-CDI {previewRow.cuit}
                  </h4>
                  <p className="text-xs text-[#444444]">
                    Central de Deudores — <strong>{previewRow.denominacion}</strong>
                  </p>
                </div>
                <div className="text-xs text-[#555555] font-mono tabular-nums">
                  Fecha: {new Date().toLocaleDateString('es-AR')}
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs border border-slate-800 border-collapse">
                  <thead className="bg-slate-100 text-slate-900">
                    <tr>
                      <th className="py-2 px-2 border border-slate-800 text-left">Denominación</th>
                      <th className="py-2 px-2 border border-slate-800 text-left">Entidad</th>
                      <th className="py-2 px-2 border border-slate-800 text-center">Período</th>
                      <th className="py-2 px-2 border border-slate-800 text-center">Sit.</th>
                      <th className="py-2 px-2 border border-slate-800 text-right">Monto (miles $)</th>
                      <th className="py-2 px-2 border border-slate-800 text-center">Días atraso</th>
                      <th className="py-2 px-2 border border-slate-800 text-center">Obs.</th>
                    </tr>
                  </thead>
                  <tbody>
                    {previewRow.entidades.map((e, i) => (
                      <tr key={i} className="border-b border-slate-200">
                        <td className="py-1.5 px-2 border border-slate-200">
                          {previewRow.denominacion}
                        </td>
                        <td className="py-1.5 px-2 border border-slate-200">{e.entidad || '-'}</td>
                        <td className="py-1.5 px-2 border border-slate-200 text-center font-mono tabular-nums">
                          {previewRow.periodo}
                        </td>
                        <td className="py-1.5 px-2 border border-slate-200 text-center font-mono font-bold tabular-nums">
                          {e.situacion || '-'}
                        </td>
                        <td className="py-1.5 px-2 border border-slate-200 text-right font-mono tabular-nums">
                          {fmtMonto(e.monto)}
                        </td>
                        <td className="py-1.5 px-2 border border-slate-200 text-center font-mono tabular-nums">
                          {(e.diasAtrasoPago || 0) > 0 || (e.situacion || 0) > 1
                            ? e.diasAtrasoPago || 0
                            : 'N/A'}
                        </td>
                        <td className="py-1.5 px-2 border border-slate-200 text-center">
                          {e.refinanciaciones ? '(A)' : '-'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {previewRow.histPeriodos.length > 0 && (
                <div className="space-y-2">
                  <h5 className="text-xs font-black uppercase text-slate-900">
                    Historia 24 meses (últimos períodos)
                  </h5>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs border border-slate-200 border-collapse">
                      <thead className="bg-slate-100 text-slate-900">
                        <tr>
                          <th className="py-1.5 px-2 border border-slate-200 text-left">Período</th>
                          <th className="py-1.5 px-2 border border-slate-200 text-left">Entidad</th>
                          <th className="py-1.5 px-2 border border-slate-200 text-center">Sit.</th>
                          <th className="py-1.5 px-2 border border-slate-200 text-right">Monto (miles $)</th>
                        </tr>
                      </thead>
                      <tbody>
                        {previewRow.histPeriodos
                          .slice(0, 12)
                          .flatMap((p, pIdx) =>
                            (p.entidades || []).map((ent, entIdx) => (
                              <tr key={`${pIdx}-${entIdx}`}>
                                <td className="py-1 px-2 border border-slate-200 font-mono tabular-nums">
                                  {fmtPeriodo(p.periodo)}
                                </td>
                                <td className="py-1 px-2 border border-slate-200">{ent.entidad || '-'}</td>
                                <td className="py-1 px-2 border border-slate-200 text-center font-mono font-bold tabular-nums">
                                  {ent.situacion || '-'}
                                </td>
                                <td className="py-1 px-2 border border-slate-200 text-right font-mono tabular-nums">
                                  {fmtMonto(ent.monto || 0)}
                                </td>
                              </tr>
                            ))
                          )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {previewRow.cheques.length > 0 && (
                <div className="space-y-2">
                  <h5 className="text-xs font-black uppercase text-red-800">
                    Central de cheques rechazados
                  </h5>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs border border-red-300 border-collapse">
                      <thead className="bg-red-50 text-red-900">
                        <tr>
                          <th className="py-1.5 px-2 border border-red-300 text-left">Nro. Cheque</th>
                          <th className="py-1.5 px-2 border border-red-300 text-center">Rechazo</th>
                          <th className="py-1.5 px-2 border border-red-300 text-right">Monto</th>
                          <th className="py-1.5 px-2 border border-red-300 text-left">Causal</th>
                          <th className="py-1.5 px-2 border border-red-300 text-center">Pago</th>
                        </tr>
                      </thead>
                      <tbody>
                        {previewRow.cheques.flatMap((c, cIdx) =>
                          (c.entidades || []).flatMap((ent, eIdx) =>
                            (ent.detalle || []).map((d, dIdx) => (
                              <tr key={`${cIdx}-${eIdx}-${dIdx}`}>
                                <td className="py-1 px-2 border border-red-200 font-mono tabular-nums">
                                  {d.nroCheque || '-'}
                                </td>
                                <td className="py-1 px-2 border border-red-200 text-center font-mono tabular-nums">
                                  {String(d.fechaRechazo || '-').slice(0, 10)}
                                </td>
                                <td className="py-1 px-2 border border-red-200 text-right font-mono tabular-nums">
                                  $ {fmtMonto(d.monto || 0)}
                                </td>
                                <td className="py-1 px-2 border border-red-200">{c.causal || '-'}</td>
                                <td className="py-1 px-2 border border-red-200 text-center font-mono tabular-nums">
                                  {String(d.fechaPago || 'No registra').slice(0, 10)}
                                </td>
                              </tr>
                            ))
                          )
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
