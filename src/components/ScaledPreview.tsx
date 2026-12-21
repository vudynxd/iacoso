import React, { useState, useRef, useEffect, useLayoutEffect, useCallback } from 'react';
import { ZoomIn, ZoomOut, RotateCcw, Move } from 'lucide-react';

interface ScaledPreviewProps {
  children: React.ReactNode;
  paddingX?: number;
  paddingY?: number;
  className?: string;
  /** Optional explicit width for fluid content on desktop (e.g. '680px') so it scales proportionally instead of wrapping. */
  desktopContentWidth?: string;
  /** Whether to draw the white bordered shadow frame around the scaled content. Default true. */
  framed?: boolean;
  /** Minimum absolute scale factor floor for auto-fit. Default 0.28. */
  minScale?: number;
  /** Maximum absolute scale factor allowed when zooming in. Default 2.5. */
  maxScale?: number;
  /** Show interactive zoom controls + wheel zoom + drag pan on desktop/tablet. Default true. */
  interactive?: boolean;
}

interface PreviewMetrics {
  fitScale: number;
  contentW: number;
  contentH: number;
  containerW: number;
  containerH: number;
}

const ZOOM_STEP = 1.2;
const MIN_USER_ZOOM = 0.5;
const ABS_MIN_SCALE = 0.2;

/**
 * On desktop/tablet (>= 768px), reactively scales its child down to fit
 * completely inside the preview viewport (both width and height), and offers
 * zoom buttons, mouse-wheel zoom (anchored at cursor), double-click zoom,
 * and click-drag panning to inspect fine details.
 * On mobile (< 768px), keeps the original 1:1 scrollable behavior.
 */
export const ScaledPreview: React.FC<ScaledPreviewProps> = ({
  children,
  paddingX = 24,
  paddingY = 24,
  className = '',
  desktopContentWidth,
  framed = true,
  minScale = 0.28,
  maxScale = 2.5,
  interactive = true,
}) => {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);

  const [isDesktop, setIsDesktop] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 768px)').matches : true
  );
  const [metrics, setMetrics] = useState<PreviewMetrics | null>(null);
  const [userZoom, setUserZoom] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);

  // Refs for smooth, stale-closure-free wheel and pointer handlers
  const metricsRef = useRef<PreviewMetrics | null>(null);
  const userZoomRef = useRef<number>(1);
  const panRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const dragStateRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);

  metricsRef.current = metrics;
  userZoomRef.current = userZoom;
  panRef.current = pan;

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(min-width: 768px)');
    const onChange = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    setIsDesktop(mq.matches);
    if (mq.addEventListener) {
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    }
    mq.addListener(onChange);
    return () => mq.removeListener(onChange);
  }, []);

  const clampPan = useCallback(
    (
      nextX: number,
      nextY: number,
      nextEffectiveScale: number,
      m: PreviewMetrics | null
    ): { x: number; y: number } => {
      if (!m) return { x: 0, y: 0 };
      const scaledW = m.contentW * nextEffectiveScale;
      const scaledH = m.contentH * nextEffectiveScale;
      const availW = Math.max(0, m.containerW - paddingX);
      const availH = Math.max(0, m.containerH - paddingY);

      if (scaledW <= availW + 2 && scaledH <= availH + 2) {
        return { x: 0, y: 0 };
      }

      const maxPanX = Math.max(0, (scaledW - availW) / 2 + 48);
      const maxPanY = Math.max(0, (scaledH - availH) / 2 + 48);

      return {
        x: Math.max(-maxPanX, Math.min(maxPanX, nextX)),
        y: Math.max(-maxPanY, Math.min(maxPanY, nextY)),
      };
    },
    [paddingX, paddingY]
  );

  useLayoutEffect(() => {
    if (!isDesktop) {
      setMetrics(null);
      return;
    }

    const viewport = viewportRef.current;
    const content = contentRef.current;
    if (!viewport || !content) return;

    const recalc = () => {
      const containerW = viewport.clientWidth;
      const containerH = viewport.clientHeight;
      const cW = containerW - paddingX;
      const cH = containerH - paddingY;
      const w = content.offsetWidth;
      const h = content.offsetHeight;
      if (w <= 0 || h <= 0 || cW <= 0 || cH <= 0) return;

      const rawFit = Math.min(1, cW / w, cH / h);
      const fitScale = Math.max(minScale, Number(rawFit.toFixed(4)));
      setMetrics((prev) => {
        if (
          prev &&
          Math.abs(prev.fitScale - fitScale) < 0.002 &&
          prev.contentW === w &&
          prev.contentH === h &&
          prev.containerW === containerW &&
          prev.containerH === containerH
        ) {
          return prev;
        }
        return { fitScale, contentW: w, contentH: h, containerW, containerH };
      });
    };

    recalc();

    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', recalc);
      return () => window.removeEventListener('resize', recalc);
    }

    const ro = new ResizeObserver(recalc);
    ro.observe(viewport);
    ro.observe(content);
    return () => ro.disconnect();
  }, [isDesktop, paddingX, paddingY, minScale]);

  const applyZoom = useCallback(
    (targetUserZoom: number, anchor?: { mx: number; my: number }) => {
      const m = metricsRef.current;
      if (!m) return;

      const maxMultiplier = Math.max(1.5, maxScale / m.fitScale);
      const minMultiplier = Math.max(MIN_USER_ZOOM, ABS_MIN_SCALE / m.fitScale);
      const clampedMultiplier = Math.max(minMultiplier, Math.min(maxMultiplier, targetUserZoom));

      const oldScale = Math.max(ABS_MIN_SCALE, Math.min(maxScale, m.fitScale * userZoomRef.current));
      const newScale = Math.max(ABS_MIN_SCALE, Math.min(maxScale, m.fitScale * clampedMultiplier));

      setUserZoom(Number(clampedMultiplier.toFixed(4)));

      if (clampedMultiplier <= 1.01 && newScale <= m.fitScale + 0.005) {
        setPan({ x: 0, y: 0 });
        return;
      }

      const ratio = oldScale > 0 ? newScale / oldScale : 1;
      const mx = anchor?.mx ?? 0;
      const my = anchor?.my ?? 0;
      const currentPan = panRef.current;
      const nextPanX = mx - (mx - currentPan.x) * ratio;
      const nextPanY = my - (my - currentPan.y) * ratio;
      setPan(clampPan(nextPanX, nextPanY, newScale, m));
    },
    [clampPan, maxScale]
  );

  // Re-clamp pan if container/content resizes while zoomed
  useEffect(() => {
    if (!metrics) return;
    const effective = Math.max(ABS_MIN_SCALE, Math.min(maxScale, metrics.fitScale * userZoom));
    setPan((prev) => {
      const clamped = clampPan(prev.x, prev.y, effective, metrics);
      if (clamped.x === prev.x && clamped.y === prev.y) return prev;
      return clamped;
    });
  }, [metrics, userZoom, clampPan, maxScale]);

  // Native non-passive wheel listener so scrolling zooms smoothly without scrolling outer containers
  useEffect(() => {
    if (!isDesktop || !interactive) return;
    const viewport = viewportRef.current;
    if (!viewport) return;

    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();

      const rect = viewport.getBoundingClientRect();
      const mx = e.clientX - rect.left - rect.width / 2;
      const my = e.clientY - rect.top - rect.height / 2;

      const delta = e.deltaY;
      // Smooth exponential zoom that handles both trackpad pinch/scroll and notched mouse wheels
      const factor = delta < 0 ? Math.min(1.22, Math.pow(1.0018, -delta)) : Math.max(0.82, Math.pow(1.0018, -delta));
      applyZoom(userZoomRef.current * factor, { mx, my });
    };

    viewport.addEventListener('wheel', handleWheel, { passive: false });
    return () => viewport.removeEventListener('wheel', handleWheel);
  }, [isDesktop, interactive, applyZoom]);

  const handleZoomIn = () => applyZoom(userZoomRef.current * ZOOM_STEP);
  const handleZoomOut = () => applyZoom(userZoomRef.current / ZOOM_STEP);
  const handleResetView = () => {
    setUserZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!interactive || !isDesktop || e.button !== 0) return;
    const m = metricsRef.current;
    if (!m) return;

    const effective = Math.max(ABS_MIN_SCALE, Math.min(maxScale, m.fitScale * userZoomRef.current));
    const canPan =
      m.contentW * effective > m.containerW - paddingX + 2 ||
      m.contentH * effective > m.containerH - paddingY + 2 ||
      panRef.current.x !== 0 ||
      panRef.current.y !== 0;

    if (!canPan) return;

    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originX: panRef.current.x,
      originY: panRef.current.y,
    };
    setIsDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const m = metricsRef.current;
    if (!m) return;

    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    const effective = Math.max(ABS_MIN_SCALE, Math.min(maxScale, m.fitScale * userZoomRef.current));
    setPan(clampPan(drag.originX + dx, drag.originY + dy, effective, m));
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    dragStateRef.current = null;
    setIsDragging(false);
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!interactive || !isDesktop) return;
    const m = metricsRef.current;
    if (!m) return;

    if (userZoomRef.current > 1.05 || panRef.current.x !== 0 || panRef.current.y !== 0) {
      handleResetView();
      return;
    }

    const rect = e.currentTarget.getBoundingClientRect();
    const mx = e.clientX - rect.left - rect.width / 2;
    const my = e.clientY - rect.top - rect.height / 2;
    const targetScale = Math.min(maxScale, Math.max(m.fitScale * 1.65, 1.05));
    applyZoom(targetScale / m.fitScale, { mx, my });
  };

  const frameClass = framed ? 'shadow-2xl border border-slate-200 bg-white' : '';

  // Mobile (< 768px): keep original scrollable natural rendering untouched
  if (!isDesktop) {
    return (
      <div className={`w-full flex justify-center py-2 ${className}`}>
        <div
          className={`${desktopContentWidth ? 'w-full ' : ''}transition-all duration-200 ${frameClass}`}
        >
          {children}
        </div>
      </div>
    );
  }

  const effectiveScale = metrics
    ? Math.max(ABS_MIN_SCALE, Math.min(maxScale, metrics.fitScale * userZoom))
    : 1;
  const zoomPercent = Math.round(effectiveScale * 100);
  const isModified = Math.abs(userZoom - 1) > 0.02 || pan.x !== 0 || pan.y !== 0;
  const isCanPan = metrics
    ? metrics.contentW * effectiveScale > metrics.containerW - paddingX + 2 ||
      metrics.contentH * effectiveScale > metrics.containerH - paddingY + 2 ||
      pan.x !== 0 ||
      pan.y !== 0
    : false;

  const boxStyle: React.CSSProperties = metrics
    ? {
        width: `${Math.ceil(metrics.contentW * effectiveScale)}px`,
        height: `${Math.ceil(metrics.contentH * effectiveScale)}px`,
        transform: `translate3d(${pan.x}px, ${pan.y}px, 0)`,
        transition: isDragging ? 'none' : 'transform 120ms ease-out',
      }
    : { visibility: 'hidden' };

  return (
    <div className={`w-full h-full flex-1 min-h-0 flex flex-col overflow-hidden ${className}`}>
      {interactive && (
        <div className="scaled-preview-toolbar shrink-0 flex items-center justify-between gap-2 px-2 py-1.5 mb-1.5 bg-white border border-slate-200 rounded-xl shadow-2xs select-none">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={handleZoomOut}
              disabled={!metrics || effectiveScale <= ABS_MIN_SCALE + 0.01}
              className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-slate-800 border border-slate-200 flex items-center justify-center cursor-pointer transition-colors"
              title="Alejar vista previa (o ruedita hacia abajo)"
              aria-label="Alejar"
            >
              <ZoomOut className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={handleResetView}
              className="min-w-[54px] h-8 px-2 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200 text-xs font-mono font-bold text-slate-900 tabular-nums cursor-pointer transition-colors"
              title="Click para volver al tamaño ajustado"
            >
              {zoomPercent}%
            </button>

            <button
              type="button"
              onClick={handleZoomIn}
              disabled={!metrics || effectiveScale >= maxScale - 0.01}
              className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-slate-800 border border-slate-200 flex items-center justify-center cursor-pointer transition-colors"
              title="Acercar vista previa (o ruedita hacia arriba)"
              aria-label="Acercar"
            >
              <ZoomIn className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={handleResetView}
              disabled={!isModified}
              className={`h-8 px-2.5 rounded-lg border text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors ml-1 whitespace-nowrap ${
                isModified
                  ? 'bg-sky-50 hover:bg-sky-100 border-sky-300 text-sky-900'
                  : 'bg-slate-50 border-slate-200 text-slate-400 opacity-60 cursor-default'
              }`}
              title="Ajustar el documento completo dentro de la ventana"
            >
              <RotateCcw className="w-3.5 h-3.5 shrink-0" />
              <span>Ajustar</span>
            </button>
          </div>

          <span className="hidden lg:inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 whitespace-nowrap">
            <Move className="w-3 h-3 shrink-0" />
            <span>Ruedita: zoom · Arrastrar: mover</span>
          </span>
        </div>
      )}

      <div
        ref={viewportRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        onDoubleClick={handleDoubleClick}
        className={`w-full flex-1 min-h-0 flex items-center justify-center overflow-hidden select-none touch-none ${
          isCanPan ? (isDragging ? 'cursor-grabbing' : 'cursor-grab') : 'cursor-default'
        }`}
        title={
          interactive
            ? isCanPan
              ? 'Arrastrá para mover · Ruedita para zoom · Doble click para ajustar'
              : 'Usá la ruedita o doble click para acercar'
            : undefined
        }
      >
        <div className="relative shrink-0 scaled-preview-box" style={boxStyle}>
          <div
            ref={contentRef}
            className={`scaled-preview-inner ${frameClass}`}
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              width: desktopContentWidth || 'max-content',
              transform: `scale(${effectiveScale})`,
              transformOrigin: 'top left',
            }}
          >
            {children}
          </div>
        </div>
      </div>
    </div>
  );
};
