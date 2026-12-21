import React, { useState, useRef, useEffect } from 'react';
import {
  Printer,
  Move,
  Type,
  RotateCcw,
  Check,
  Eye,
  EyeOff,
} from 'lucide-react';
import {
  DEFAULT_ELEMENTS,
  ElementLayoutConfig,
  CalibrationOffsets,
  A5PrintPreferences,
  getStoredA5Offsets,
  saveStoredA5Offsets,
  getStoredA5CustomElements,
  saveStoredA5CustomElements,
  getStoredA5Preferences,
  saveStoredA5Preferences,
  A5_CUSTOM_ELEMENTS_STORAGE_KEY,
  A5_LOCAL_STORAGE_KEY,
} from '../utils/a5PreimpresoConfig';

export const A5CalibrationConfigSection: React.FC = () => {
  const [offsets, setOffsets] = useState<CalibrationOffsets>(getStoredA5Offsets);
  const [elementCustoms, setElementCustoms] = useState<Record<string, Partial<ElementLayoutConfig>>>(
    getStoredA5CustomElements
  );
  const [preferences, setPreferences] = useState<A5PrintPreferences>(getStoredA5Preferences);

  const [selectedElementId, setSelectedElementId] = useState<string>('nro');
  const [isInteractiveDragActive, setIsInteractiveDragActive] = useState<boolean>(true);
  const [showGuidePreview, setShowGuidePreview] = useState<boolean>(true);
  const [notification, setNotification] = useState<string | null>(null);
  const [pendingResetAllConfirm, setPendingResetAllConfirm] = useState<boolean>(false);

  const a5CanvasRef = useRef<HTMLDivElement>(null);
  const [dragState, setDragState] = useState<{
    elementId: string;
    startX: number;
    startY: number;
    initialX: number;
    initialY: number;
  } | null>(null);

  // Load latest on mount
  useEffect(() => {
    setOffsets(getStoredA5Offsets());
    setElementCustoms(getStoredA5CustomElements());
    setPreferences(getStoredA5Preferences());
  }, []);

  const showToast = (msg: string) => {
    setNotification(msg);
    setTimeout(() => setNotification(null), 3500);
  };

  const handleUpdateOffset = (key: 'offsetX' | 'offsetY', val: number) => {
    const updated = { ...offsets, [key]: Number(val.toFixed(1)) };
    setOffsets(updated);
    saveStoredA5Offsets(updated);
  };

  const handleTogglePreference = (key: keyof A5PrintPreferences) => {
    const updated = { ...preferences, [key]: !preferences[key] };
    setPreferences(updated);
    saveStoredA5Preferences(updated);
    showToast('Preferencias de impresión A5 actualizadas.');
  };

  const getElementConfig = (id: string): ElementLayoutConfig => {
    const def = DEFAULT_ELEMENTS[id] || {
      name: id,
      x: 10,
      y: 60,
      width: 130,
      fontSize: 9,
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

  const updateElementCustom = (id: string, updates: Partial<ElementLayoutConfig>) => {
    setElementCustoms((prev) => {
      const existing = prev[id] || {};
      const updated = {
        ...prev,
        [id]: {
          ...existing,
          ...updates,
        },
      };
      saveStoredA5CustomElements(updated);
      return updated;
    });
  };

  const resetSingleElement = (id: string) => {
    setElementCustoms((prev) => {
      const next = { ...prev };
      delete next[id];
      saveStoredA5CustomElements(next);
      return next;
    });
    showToast(`Posición de "${DEFAULT_ELEMENTS[id]?.name || id}" restaurada.`);
  };

  const resetAllToFactory = () => {
    setElementCustoms({});
    setOffsets({ offsetX: 0, offsetY: 0 });
    setPendingResetAllConfirm(false);
    try {
      localStorage.removeItem(A5_CUSTOM_ELEMENTS_STORAGE_KEY);
      localStorage.removeItem(A5_LOCAL_STORAGE_KEY);
    } catch {
      // ignore
    }
    showToast('¡Calibración restablecida con éxito a los valores de fábrica!');
  };

  // Pointer drag events for interactive calibration
  const handlePointerDown = (id: string, e: React.PointerEvent) => {
    if (!isInteractiveDragActive) return;
    e.stopPropagation();
    setSelectedElementId(id);
    const current = getElementConfig(id);
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setDragState({
      elementId: id,
      startX: e.clientX,
      startY: e.clientY,
      initialX: current.x,
      initialY: current.y,
    });
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!dragState || !a5CanvasRef.current) return;
    const rect = a5CanvasRef.current.getBoundingClientRect();
    const mmPerPx = 148 / rect.width;
    const deltaX = (e.clientX - dragState.startX) * mmPerPx;
    const deltaY = (e.clientY - dragState.startY) * mmPerPx;
    const newX = Math.round((dragState.initialX + deltaX) * 10) / 10;
    const newY = Math.round((dragState.initialY + deltaY) * 10) / 10;
    updateElementCustom(dragState.elementId, { x: newX, y: newY });
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    if (dragState) {
      try {
        (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      setDragState(null);
    }
  };

  const activeConfig = getElementConfig(selectedElementId);

  // List of all elements
  const allElementsList = Object.keys(DEFAULT_ELEMENTS).map((key) => ({
    id: key,
    name: DEFAULT_ELEMENTS[key].name,
  }));

  // Demo sample text rendered in the preview canvas
  const getDemoText = (id: string): { left: string; right?: string } => {
    switch (id) {
      case 'nro':
        return { left: 'N° 9705' };
      case 'day':
        return { left: '02' };
      case 'month':
        return { left: '11' };
      case 'year':
        return { left: '2026' };
      case 'dateInline':
        return { left: '02/11/2026' };
      case 'sres':
        return { left: 'CONSUMIDOR FINAL' };
      case 'empresa':
        return { left: '-' };
      case 'cel':
        return { left: '-' };
      case 'localidad':
        return { left: 'SANTA ROSA, LA PAMPA' };
      case 'line-0':
        return { left: '4x ZMAX LY166 165/70 R13', right: '$ 78.082 c/u' };
      case 'line-1':
        return { left: '  • Subtotal Contado Efectivo (4 un.):', right: '$ 312.328' };
      case 'line-2':
        return { left: '  • Bco. Pampa (4 CUOTAS FIJAS): $ 86.672', right: 'Total Fin: $ 346.688' };
      case 'line-3':
        return { left: '  • Bco. Pampa (20 CUOTAS FIJAS): $ 20.800', right: 'Total Fin: $ 416.000' };
      case 'line-4':
        return { left: '4x ZMAX LANDGEMA 175/65 R14', right: '$ 84.469 c/u' };
      case 'line-5':
        return { left: '  • Subtotal Contado Efectivo (4 un.):', right: '$ 337.876' };
      case 'line-6':
        return { left: '  • Bco. Pampa (4 cuotas fijas): $ 93.760', right: 'Total Fin: $ 375.040' };
      case 'line-7':
        return { left: '  • Bco. Pampa (20 cuotas fijas): $ 22.504', right: 'Total Fin: $ 450.080' };
      case 'line-8':
        return { left: 'TOTAL GENERAL CONTADO (2 modelos):', right: '$ 650.204' };
      case 'condiciones':
        return { left: 'COLOCACIÓN Y PICOS NUEVOS\nSIN CARGO' };
      case 'validezPresupuesto':
        return { left: 'PRESUPUESTO VÁLIDO POR 24 HS' };
      default:
        return { left: '' };
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-2xl shadow-xs p-4 sm:p-6 space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-slate-900 text-sky-300 flex items-center justify-center shrink-0 shadow-xs">
            <Printer className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-bold text-base text-slate-900 tracking-tight">
              Calibración de hoja A5 preimpresa
            </h3>
            <p className="text-xs text-slate-500">
              Ajustá las posiciones en milímetros para alinear con los renglones de la resma física.
            </p>
          </div>
        </div>

        {pendingResetAllConfirm ? (
          <div className="flex items-center gap-2 bg-rose-50 border border-rose-200 rounded-xl px-3 py-1.5">
            <span className="text-xs font-bold text-rose-800">¿Restablecer todo?</span>
            <button
              type="button"
              onClick={() => setPendingResetAllConfirm(false)}
              className="min-h-[36px] px-3 bg-white border border-slate-300 rounded-lg text-xs font-bold text-slate-700 cursor-pointer"
            >
              No
            </button>
            <button
              type="button"
              onClick={resetAllToFactory}
              className="min-h-[36px] px-3 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-bold cursor-pointer"
            >
              Sí
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setPendingResetAllConfirm(true)}
            className="min-h-[42px] px-3.5 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-xl font-bold text-xs flex items-center gap-1.5 cursor-pointer transition-colors"
            title="Restablecer todas las coordenadas a los valores de fábrica"
          >
            <RotateCcw className="w-4 h-4 text-rose-600" />
            <span>Restablecer fábrica</span>
          </button>
        )}
      </div>

      {notification && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-800 font-semibold text-xs flex items-center gap-2 animate-fadeIn">
          <Check className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{notification}</span>
        </div>
      )}

      {/* Preferencias Globales y Desplazamiento General */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 bg-slate-50 p-3.5 rounded-2xl border border-slate-200">
        {/* Toggle Imprimir con fondo */}
        <div className="bg-white p-3.5 rounded-xl border border-slate-200 space-y-2.5 flex flex-col justify-between">
          <div>
            <span className="font-bold text-xs text-slate-900 block">
              Fondo / Membrete
            </span>
            <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
              Desactivado se exporta transparente para imprimir sobre hojas membretadas.
            </p>
          </div>
          <label className="flex items-center gap-2 cursor-pointer pt-2 border-t border-slate-100">
            <input
              type="checkbox"
              checked={preferences.printWithBackground}
              onChange={() => handleTogglePreference('printWithBackground')}
              className="accent-emerald-600 w-4 h-4 rounded cursor-pointer"
            />
            <span className="text-xs font-semibold text-slate-800">
              Imprimir con plantilla
            </span>
          </label>
        </div>

        {/* Toggle Guía visible por defecto */}
        <div className="bg-white p-3.5 rounded-xl border border-slate-200 space-y-2.5 flex flex-col justify-between">
          <div>
            <span className="font-bold text-xs text-slate-900 block">
              Guía en pantalla
            </span>
            <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
              Muestra la hoja escaneada como guía al abrir la vista previa A5.
            </p>
          </div>
          <label className="flex items-center gap-2 cursor-pointer pt-2 border-t border-slate-100">
            <input
              type="checkbox"
              checked={preferences.showGuideByDefault}
              onChange={() => handleTogglePreference('showGuideByDefault')}
              className="accent-emerald-600 w-4 h-4 rounded cursor-pointer"
            />
            <span className="text-xs font-semibold text-slate-800">
              Guía visible al abrir
            </span>
          </label>
        </div>

        {/* Offset X General */}
        <div className="bg-white p-3.5 rounded-xl border border-slate-200 space-y-2">
          <div className="flex justify-between items-center">
            <span className="font-bold text-xs text-slate-800">Margen horizontal (X)</span>
            <span className="font-mono font-bold text-xs text-emerald-700 tabular-nums">
              {offsets.offsetX > 0 ? `+${offsets.offsetX}` : offsets.offsetX} mm
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => handleUpdateOffset('offsetX', offsets.offsetX - 0.5)}
              className="min-h-[36px] px-2.5 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg font-mono font-bold text-xs text-slate-800 cursor-pointer"
              title="-0.5 mm a la izquierda"
            >
              -0.5
            </button>
            <input
              type="range"
              min="-15"
              max="15"
              step="0.5"
              value={offsets.offsetX}
              onChange={(e) => handleUpdateOffset('offsetX', parseFloat(e.target.value))}
              className="flex-1 accent-emerald-600 cursor-pointer"
            />
            <button
              type="button"
              onClick={() => handleUpdateOffset('offsetX', offsets.offsetX + 0.5)}
              className="min-h-[36px] px-2.5 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg font-mono font-bold text-xs text-slate-800 cursor-pointer"
              title="+0.5 mm a la derecha"
            >
              +0.5
            </button>
          </div>
          <p className="text-[11px] text-slate-500">Corrige el margen izquierdo global.</p>
        </div>

        {/* Offset Y General */}
        <div className="bg-white p-3.5 rounded-xl border border-slate-200 space-y-2">
          <div className="flex justify-between items-center">
            <span className="font-bold text-xs text-slate-800">Margen vertical (Y)</span>
            <span className="font-mono font-bold text-xs text-emerald-700 tabular-nums">
              {offsets.offsetY > 0 ? `+${offsets.offsetY}` : offsets.offsetY} mm
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => handleUpdateOffset('offsetY', offsets.offsetY - 0.5)}
              className="min-h-[36px] px-2.5 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg font-mono font-bold text-xs text-slate-800 cursor-pointer"
              title="-0.5 mm hacia arriba"
            >
              -0.5
            </button>
            <input
              type="range"
              min="-15"
              max="15"
              step="0.5"
              value={offsets.offsetY}
              onChange={(e) => handleUpdateOffset('offsetY', parseFloat(e.target.value))}
              className="flex-1 accent-emerald-600 cursor-pointer"
            />
            <button
              type="button"
              onClick={() => handleUpdateOffset('offsetY', offsets.offsetY + 0.5)}
              className="min-h-[36px] px-2.5 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg font-mono font-bold text-xs text-slate-800 cursor-pointer"
              title="+0.5 mm hacia abajo"
            >
              +0.5
            </button>
          </div>
          <p className="text-[11px] text-slate-500">Corrige el margen superior global.</p>
        </div>
      </div>

      {/* Barra de Control de Arrastre y Elemento Activo */}
      <div className="bg-slate-900 text-white p-4 rounded-2xl border border-slate-800 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-sky-300 font-bold text-xs flex items-center gap-1.5">
              <Move className="w-4 h-4" />
              Elemento a calibrar:
            </span>
            <select
              value={selectedElementId}
              onChange={(e) => setSelectedElementId(e.target.value)}
              className="min-h-[40px] bg-slate-800 border border-slate-700 text-white font-semibold text-sm sm:text-xs px-3 py-1.5 rounded-xl focus:border-sky-500 outline-none w-full sm:w-auto sm:max-w-[260px]"
            >
              {allElementsList.map((item) => (
                <option key={item.id} value={item.id} className="bg-slate-900 text-white">
                  {item.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setShowGuidePreview(!showGuidePreview)}
              className={`min-h-[38px] px-3 rounded-xl border text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                showGuidePreview
                  ? 'bg-sky-600 text-white border-sky-500'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
              }`}
            >
              {showGuidePreview ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4 text-slate-400" />}
              <span>{showGuidePreview ? 'Ocultar guía' : 'Ver guía'}</span>
            </button>

            <button
              type="button"
              onClick={() => resetSingleElement(selectedElementId)}
              className="min-h-[38px] px-3 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
              title="Restablecer posición por defecto de este elemento"
            >
              <RotateCcw className="w-3.5 h-3.5 text-amber-300" />
              <span>Restablecer este</span>
            </button>
          </div>
        </div>

        {/* Numeric Precision Controls (X, Y, Font Size) */}
        <div className="flex flex-wrap items-center gap-2.5 pt-3 border-t border-slate-800 text-xs">
          {/* X Control */}
          <div className="flex items-center gap-1.5 bg-slate-800 px-2.5 py-1.5 rounded-xl border border-slate-700">
            <span className="text-[11px] text-slate-300 font-semibold">X:</span>
            <button
              type="button"
              onClick={() => updateElementCustom(selectedElementId, { x: Math.round((activeConfig.x - 0.5) * 10) / 10 })}
              className="w-7 h-7 bg-slate-700 hover:bg-slate-600 text-white rounded-lg text-xs font-mono font-bold cursor-pointer"
            >
              ←
            </button>
            <span className="font-mono font-bold text-emerald-300 text-xs min-w-[48px] text-center tabular-nums">
              {activeConfig.x.toFixed(1)} mm
            </span>
            <button
              type="button"
              onClick={() => updateElementCustom(selectedElementId, { x: Math.round((activeConfig.x + 0.5) * 10) / 10 })}
              className="w-7 h-7 bg-slate-700 hover:bg-slate-600 text-white rounded-lg text-xs font-mono font-bold cursor-pointer"
            >
              →
            </button>
          </div>

          {/* Y Control */}
          <div className="flex items-center gap-1.5 bg-slate-800 px-2.5 py-1.5 rounded-xl border border-slate-700">
            <span className="text-[11px] text-slate-300 font-semibold">Y:</span>
            <button
              type="button"
              onClick={() => updateElementCustom(selectedElementId, { y: Math.round((activeConfig.y - 0.5) * 10) / 10 })}
              className="w-7 h-7 bg-slate-700 hover:bg-slate-600 text-white rounded-lg text-xs font-mono font-bold cursor-pointer"
            >
              ↑
            </button>
            <span className="font-mono font-bold text-emerald-300 text-xs min-w-[48px] text-center tabular-nums">
              {activeConfig.y.toFixed(1)} mm
            </span>
            <button
              type="button"
              onClick={() => updateElementCustom(selectedElementId, { y: Math.round((activeConfig.y + 0.5) * 10) / 10 })}
              className="w-7 h-7 bg-slate-700 hover:bg-slate-600 text-white rounded-lg text-xs font-mono font-bold cursor-pointer"
            >
              ↓
            </button>
          </div>

          {/* Font Size Control */}
          <div className="flex items-center gap-1.5 bg-slate-800 px-2.5 py-1.5 rounded-xl border border-slate-700">
            <Type className="w-3.5 h-3.5 text-sky-300" />
            <span className="text-[11px] text-slate-300 font-semibold">Letra:</span>
            <button
              type="button"
              onClick={() =>
                updateElementCustom(selectedElementId, {
                  fontSize: Math.max(6, Math.round((activeConfig.fontSize - 0.5) * 10) / 10),
                })
              }
              className="px-2 h-7 bg-slate-700 hover:bg-slate-600 text-white rounded-lg text-xs font-mono font-bold cursor-pointer"
            >
              A-
            </button>
            <span className="font-mono font-bold text-emerald-300 text-xs min-w-[44px] text-center tabular-nums">
              {activeConfig.fontSize.toFixed(1)} pt
            </span>
            <button
              type="button"
              onClick={() =>
                updateElementCustom(selectedElementId, {
                  fontSize: Math.min(18, Math.round((activeConfig.fontSize + 0.5) * 10) / 10),
                })
              }
              className="px-2 h-7 bg-slate-700 hover:bg-slate-600 text-white rounded-lg text-xs font-mono font-bold cursor-pointer"
            >
              A+
            </button>
          </div>

          <span className="text-[11px] text-slate-400 ml-auto">
            Arrastrá cualquier texto sobre la hoja debajo.
          </span>
        </div>
      </div>

      {/* Lienzo Interactivo con Drag and Drop (Dimensiones estrictas A5 148 x 210 mm) */}
      <div className="bg-slate-200/70 p-4 rounded-2xl border border-slate-200 flex flex-col items-center justify-center overflow-x-auto">
        <div data-keep-light="true" className="relative shadow-xl border border-slate-300 bg-white rounded-sm overflow-hidden my-2">
          <div
            ref={a5CanvasRef}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            className="relative box-border select-none"
            style={{
              width: '148mm',
              height: '210mm',
              minWidth: '148mm',
              minHeight: '210mm',
              maxWidth: '148mm',
              maxHeight: '210mm',
              backgroundColor: '#ffffff',
              overflow: 'hidden',
              fontFamily: "'Atkinson Hyperlegible', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
              WebkitFontSmoothing: 'antialiased',
              color: '#000000',
            }}
          >
            {/* Guide background scan */}
            {showGuidePreview && (
              <div className="absolute inset-0 overflow-hidden pointer-events-none opacity-45">
                <img
                  src="/assets/aistudio/hoja_a5_template.jpg"
                  alt="Plantilla A5 Cotta"
                  className="w-full h-full object-fill block"
                  draggable={false}
                />
              </div>
            )}

            {/* Elements */}
            {allElementsList.map((elem) => {
              const cfg = getElementConfig(elem.id);
              const isSelected = selectedElementId === elem.id;
              const textData = getDemoText(elem.id);
              if (!textData.left && !textData.right) return null;

              return (
                <div
                  key={elem.id}
                  onPointerDown={(e) => handlePointerDown(elem.id, e)}
                  className={`absolute transition-colors z-20 flex items-baseline justify-between select-none cursor-move px-1 py-0.5 rounded-md ${
                    isSelected
                      ? 'ring-2 ring-emerald-600 bg-emerald-500/20 shadow-md font-bold'
                      : 'hover:bg-amber-400/20 hover:ring-1 hover:ring-amber-400'
                  }`}
                  style={{
                    left: `${cfg.x + offsets.offsetX}mm`,
                    top: `${elem.id === 'condiciones' ? cfg.y - 0.6 + offsets.offsetY : cfg.y + offsets.offsetY}mm`,
                    width: `${cfg.width}mm`,
                    fontSize: `${elem.id === 'condiciones' ? Math.min(cfg.fontSize, 7.6) : cfg.fontSize}pt`,
                    lineHeight: elem.id === 'condiciones' ? 1.08 : 1.1,
                  }}
                  title={`Arrastrar para mover "${elem.name}"`}
                >
                  <span
                    className={
                      elem.id === 'condiciones'
                        ? 'font-bold whitespace-pre-line uppercase'
                        : 'truncate font-semibold'
                    }
                  >
                    {textData.left}
                  </span>
                  {textData.right && (
                    <span className="font-mono font-bold ml-2 shrink-0">{textData.right}</span>
                  )}
                  {isSelected && (
                    <span className="absolute -top-4 right-0 bg-emerald-600 text-white text-[8px] font-bold px-1.5 py-0.5 rounded-md pointer-events-none tabular-nums">
                      {cfg.x.toFixed(1)}, {cfg.y.toFixed(1)}mm
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
