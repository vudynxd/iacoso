import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  Filter,
  Search,
  CheckSquare,
  Square,
  X,
  Check,
  Boxes,
  RotateCcw,
} from 'lucide-react';
import { Tire, ColumnKey, ColumnFilterState } from '../types';
import { contextualTextMatch } from '../utils/searchUtils';
import { canonicalizeDimensionString } from '../utils/dimensionUtils';
import { formatCurrency, getBrandBadgeClass } from '../utils/formatters';

export interface SmartFilterSuggestion {
  id: string;
  label: string;
  subLabel?: string;
  badge?: string;
  count: number;
  totalUnits?: number;
  matchingRawValues: string[];
  iconType: 'disc' | 'tag' | 'box' | 'dollar' | 'model' | 'check';
}

interface ExcelColumnFilterProps {
  columnKey: ColumnKey | string;
  label: string;
  allTires: Tire[];
  filterState?: ColumnFilterState;
  isNumeric?: boolean;
  formatValue?: (val: string) => string;
  onApplyFilter: (columnKey: any, filter: ColumnFilterState | undefined) => void;
}

export const ExcelColumnFilter: React.FC<ExcelColumnFilterProps> = ({
  columnKey,
  label,
  allTires,
  filterState,
  isNumeric = false,
  formatValue,
  onApplyFilter,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeRodadoFilter, setActiveRodadoFilter] = useState<string>('all');
  const [activeStockPreset, setActiveStockPreset] = useState<'all' | 'positive' | 'zero'>('all');
  const [popoverCoords, setPopoverCoords] = useState<{ top: number; left: number; isMobile: boolean }>({
    top: 0,
    left: 0,
    isMobile: false,
  });

  const buttonRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // 1. GENERATE SMART SUGGESTIONS SPECIFIC TO THIS COLUMN
  const allSmartSuggestions = useMemo((): SmartFilterSuggestion[] => {
    // ----------------------------------------------------
    // CASE A: DIMENSIONES (Smart Canonical Dimension Engine)
    // ----------------------------------------------------
    if (columnKey === 'dimensiones') {
      const dimMap = new Map<
        string,
        {
          canonical: string;
          rodado: string;
          modelsCount: number;
          totalUnits: number;
          rawSet: Set<string>;
        }
      >();

      allTires.forEach((t) => {
        const raw = t.dimensiones || '(Vacío)';
        const canon = canonicalizeDimensionString(raw) || raw;
        const rimMatch = canon.match(/R(\d{2})/i) || raw.match(/R(\d{2})/i);
        const rodado = rimMatch ? 'R' + rimMatch[1] : (t.rodado || '');
        const units = t.stock ?? ((t.stockLocal || 0) + (t.stockSantaRosa || 0) + (t.stockAmerica || 0));

        if (!dimMap.has(canon)) {
          dimMap.set(canon, {
            canonical: canon,
            rodado,
            modelsCount: 0,
            totalUnits: 0,
            rawSet: new Set<string>(),
          });
        }

        const entry = dimMap.get(canon)!;
        entry.modelsCount += 1;
        entry.totalUnits += units;
        entry.rawSet.add(raw);
        entry.rawSet.add(canon);
      });

      return Array.from(dimMap.values())
        .sort((a, b) => b.totalUnits - a.totalUnits || a.canonical.localeCompare(b.canonical, 'es', { numeric: true }))
        .map((item) => ({
          id: item.canonical,
          label: item.canonical,
          subLabel: `${item.totalUnits} unid. física${item.totalUnits === 1 ? '' : 's'} · ${item.modelsCount} modelo${item.modelsCount === 1 ? '' : 's'}`,
          badge: item.rodado || undefined,
          count: item.modelsCount,
          totalUnits: item.totalUnits,
          matchingRawValues: Array.from(item.rawSet),
          iconType: 'disc',
        }));
    }

    // ----------------------------------------------------
    // CASE B: MARCA (Brands with models & stock count)
    // ----------------------------------------------------
    if (columnKey === 'marca') {
      const brandMap = new Map<
        string,
        {
          brand: string;
          count: number;
          totalUnits: number;
          rawSet: Set<string>;
        }
      >();

      allTires.forEach((t) => {
        const raw = t.marca || '(Sin Marca)';
        const brandKey = raw.trim().toUpperCase();
        const units = t.stock ?? ((t.stockLocal || 0) + (t.stockSantaRosa || 0) + (t.stockAmerica || 0));

        if (!brandMap.has(brandKey)) {
          brandMap.set(brandKey, {
            brand: brandKey,
            count: 0,
            totalUnits: 0,
            rawSet: new Set<string>(),
          });
        }

        const entry = brandMap.get(brandKey)!;
        entry.count += 1;
        entry.totalUnits += units;
        entry.rawSet.add(raw);
        entry.rawSet.add(brandKey);
      });

      return Array.from(brandMap.values())
        .sort((a, b) => b.count - a.count)
        .map((item) => ({
          id: item.brand,
          label: item.brand,
          subLabel: `${item.count} modelo${item.count === 1 ? '' : 's'} · ${item.totalUnits} unid.`,
          badge: `${item.count} mod.`,
          count: item.count,
          totalUnits: item.totalUnits,
          matchingRawValues: Array.from(item.rawSet),
          iconType: 'tag',
        }));
    }

    // ----------------------------------------------------
    // CASE C: MODELO (Models with brand indicator)
    // ----------------------------------------------------
    if (columnKey === 'modelo') {
      const modelMap = new Map<
        string,
        {
          model: string;
          brand: string;
          count: number;
          totalUnits: number;
          rawSet: Set<string>;
        }
      >();

      allTires.forEach((t) => {
        const raw = t.modelo || '(Sin Modelo)';
        const key = raw.trim();
        const units = t.stock ?? ((t.stockLocal || 0) + (t.stockSantaRosa || 0) + (t.stockAmerica || 0));

        if (!modelMap.has(key)) {
          modelMap.set(key, {
            model: key,
            brand: t.marca || '',
            count: 0,
            totalUnits: 0,
            rawSet: new Set<string>(),
          });
        }

        const entry = modelMap.get(key)!;
        entry.count += 1;
        entry.totalUnits += units;
        entry.rawSet.add(raw);
      });

      return Array.from(modelMap.values())
        .sort((a, b) => b.count - a.count || a.model.localeCompare(b.model))
        .map((item) => ({
          id: item.model,
          label: item.model,
          subLabel: item.brand ? `Marca: ${item.brand.toUpperCase()} · ${item.totalUnits} unid.` : `${item.totalUnits} unid.`,
          badge: item.brand ? item.brand.toUpperCase() : undefined,
          count: item.count,
          totalUnits: item.totalUnits,
          matchingRawValues: Array.from(item.rawSet),
          iconType: 'model',
        }));
    }

    // ----------------------------------------------------
    // CASE D: STOCK / STOCK BRANCHES
    // ----------------------------------------------------
    if (columnKey.startsWith('stock')) {
      const stockMap = new Map<string, { count: number; rawSet: Set<string>; num: number }>();

      allTires.forEach((t) => {
        let val = 0;
        if (columnKey === 'stock') {
          val = t.stock ?? ((t.stockLocal || 0) + (t.stockSantaRosa || 0) + (t.stockAmerica || 0));
        } else {
          val = (t as any)[columnKey] || 0;
        }

        const strVal = String(val);
        if (!stockMap.has(strVal)) {
          stockMap.set(strVal, { count: 0, rawSet: new Set<string>(), num: val });
        }
        const entry = stockMap.get(strVal)!;
        entry.count += 1;
        entry.rawSet.add(strVal);
      });

      return Array.from(stockMap.entries())
        .sort((a, b) => a[1].num - b[1].num)
        .map(([strVal, data]) => ({
          id: strVal,
          label: data.num === 0 ? 'Sin Stock (0 unidades)' : `${data.num} ${data.num === 1 ? 'unidad' : 'unidades'}`,
          subLabel: `${data.count} modelo${data.count === 1 ? '' : 's'} con esta cantidad`,
          badge: data.num > 0 ? 'Disponible' : 'Agotado',
          count: data.count,
          totalUnits: data.num * data.count,
          matchingRawValues: Array.from(data.rawSet),
          iconType: 'box',
        }));
    }

    // ----------------------------------------------------
    // CASE E: PRECIOS / OTROS VALORES NUMÉRICOS
    // ----------------------------------------------------
    const genericMap = new Map<string, { count: number; rawSet: Set<string>; num: number }>();

    allTires.forEach((t) => {
      let rawVal: any = (t as any)[columnKey];
      const ext = t.extendedPrices;
      if (columnKey === 'precioMayorista') {
        rawVal = t.precioMayorista || 0;
      } else if (columnKey === 'precioReferenciaIva') {
        rawVal = t.precioReferenciaIva || ext?.referenciaIva || 0;
      } else if (columnKey === 'precioMenonita') {
        rawVal = t.precioMenonita || ext?.menonita1 || 0;
      } else if (columnKey === 'precioMenonita2') {
        rawVal = t.precioMenonita2 || ext?.menonita2 || 0;
      } else if (columnKey === 'precioCuota4') {
        rawVal = t.precioCuota4 || (ext?.pampaTotals?.c4 ? Math.round(ext.pampaTotals.c4 / 4) : 0);
      } else if (columnKey === 'precioCuota20') {
        rawVal = t.precioCuota20 || (ext?.pampaTotals?.c20 ? Math.round(ext.pampaTotals.c20 / 20) : 0);
      } else if (columnKey === 'precioCuotaBNA3') {
        rawVal = t.precioCuotaBNA3 || ext?.bnaCuotas?.[3] || (ext?.bnaTotals?.[3] ? Math.round(ext.bnaTotals[3] / 3) : 0);
      } else if (columnKey === 'precioCuotaBNA6') {
        rawVal = t.precioCuotaBNA6 || ext?.bnaCuotas?.[6] || (ext?.bnaTotals?.[6] ? Math.round(ext.bnaTotals[6] / 6) : 0);
      } else if (columnKey === 'precioCuotaBNA12') {
        rawVal = t.precioCuotaBNA12 || ext?.bnaCuotas?.[12] || (ext?.bnaTotals?.[12] ? Math.round(ext.bnaTotals[12] / 12) : 0);
      } else if (columnKey === 'precioCheque30') {
        rawVal = t.precioCheque30 || ext?.cheques?.['0/30'] || ext?.cheques?.['30d'] || 0;
      } else if (columnKey === 'precioCheque60') {
        rawVal = t.precioCheque60 || ext?.cheques?.['0/60'] || ext?.cheques?.['60d'] || 0;
      } else if (columnKey === 'precioCheque90') {
        rawVal = t.precioCheque90 || ext?.cheques?.['0/90'] || ext?.cheques?.['90d'] || 0;
      } else if (columnKey === 'precioCheque120') {
        rawVal = t.precioCheque120 || ext?.cheques?.['0/120'] || ext?.cheques?.['120d'] || 0;
      }

      const isPriceCol = columnKey.toLowerCase().includes('precio') || columnKey.toLowerCase().includes('cuota');
      const numVal = Number(rawVal) || 0;
      const strVal = isPriceCol
        ? String(numVal)
        : rawVal !== undefined && rawVal !== null && String(rawVal).trim() !== ''
        ? String(rawVal).trim()
        : '(Vacío)';

      if (!genericMap.has(strVal)) {
        genericMap.set(strVal, { count: 0, rawSet: new Set<string>(), num: numVal });
      }
      const entry = genericMap.get(strVal)!;
      entry.count += 1;
      entry.rawSet.add(strVal);
    });

    const isPrice = columnKey.toLowerCase().includes('precio') || columnKey.toLowerCase().includes('cuota');

    return Array.from(genericMap.entries())
      .sort((a, b) => (isNumeric ? a[1].num - b[1].num : a[0].localeCompare(b[0], 'es', { numeric: true })))
      .map(([strVal, data]) => ({
        id: strVal,
        label: isPrice
          ? data.num > 0
            ? formatCurrency(data.num)
            : 'Sin cargar (0)'
          : formatValue
          ? formatValue(strVal)
          : strVal,
        subLabel: `${data.count} modelo${data.count === 1 ? '' : 's'}`,
        count: data.count,
        matchingRawValues: Array.from(data.rawSet),
        iconType: isPrice ? 'dollar' : 'check',
      }));
  }, [allTires, columnKey, isNumeric, formatValue]);

  // Set of selected suggestion IDs
  const [selectedSuggestionIds, setSelectedSuggestionIds] = useState<Set<string>>(() => {
    if (filterState?.selectedValues && filterState.selectedValues.length > 0) {
      const initial = new Set<string>();
      const allowedSet = new Set(filterState.selectedValues);
      allSmartSuggestions.forEach((sugg) => {
        if (
          allowedSet.has(sugg.id) ||
          sugg.matchingRawValues.some((raw) => allowedSet.has(raw))
        ) {
          initial.add(sugg.id);
        }
      });
      return initial;
    }
    // By default all are selected
    return new Set(allSmartSuggestions.map((s) => s.id));
  });

  // Extract distinct rim sizes (for quick rodado chips on dimensiones column)
  const distinctRims = useMemo(() => {
    if (columnKey !== 'dimensiones') return [];
    const rims = new Set<string>();
    allSmartSuggestions.forEach((s) => {
      if (s.badge && s.badge.startsWith('R')) {
        rims.add(s.badge.toUpperCase());
      }
    });
    return Array.from(rims).sort((a, b) => {
      const numA = parseInt(a.replace(/\D/g, ''), 10) || 0;
      const numB = parseInt(b.replace(/\D/g, ''), 10) || 0;
      return numA - numB;
    });
  }, [columnKey, allSmartSuggestions]);

  // Extract top brands (for quick brand chips on marca column)
  const topBrands = useMemo(() => {
    if (columnKey !== 'marca') return [];
    return allSmartSuggestions.slice(0, 5).map((s) => s.label);
  }, [columnKey, allSmartSuggestions]);

  // Check if this column currently has an active filter applied
  const isFiltered = useMemo(() => {
    if (!filterState?.selectedValues || filterState.selectedValues.length === 0) return false;
    return true;
  }, [filterState]);

  // Synchronize internal selection whenever filterState changes from outside (e.g. SmartSearchBar)
  useEffect(() => {
    if (filterState?.selectedValues && filterState.selectedValues.length > 0) {
      const allowedSet = new Set(filterState.selectedValues);
      const next = new Set<string>();
      allSmartSuggestions.forEach((sugg) => {
        if (
          allowedSet.has(sugg.id) ||
          sugg.matchingRawValues.some((raw) => allowedSet.has(raw))
        ) {
          next.add(sugg.id);
        }
      });
      setSelectedSuggestionIds(next);
    } else {
      setSelectedSuggestionIds(new Set(allSmartSuggestions.map((s) => s.id)));
    }
  }, [filterState, allSmartSuggestions]);

  // Responsive position calculation with screen bounds checking
  const updatePosition = useCallback(() => {
    if (!buttonRef.current) return;
    const isMobile = window.innerWidth < 640;
    if (isMobile) {
      setPopoverCoords({ top: 0, left: 0, isMobile: true });
      return;
    }

    const rect = buttonRef.current.getBoundingClientRect();
    const popoverWidth = 360;
    const estimatedHeight = 490;

    let left = rect.left;
    if (left + popoverWidth > window.innerWidth - 16) {
      left = Math.max(16, rect.right - popoverWidth);
    }
    if (left < 16) left = 16;

    let top = rect.bottom + 6;
    if (top + estimatedHeight > window.innerHeight - 16 && rect.top > estimatedHeight + 16) {
      top = rect.top - estimatedHeight - 6;
    }

    setPopoverCoords({ top, left, isMobile: false });
  }, []);

  // Synchronize on open
  useEffect(() => {
    if (isOpen) {
      if (filterState?.selectedValues && filterState.selectedValues.length > 0) {
        const allowedSet = new Set(filterState.selectedValues);
        const next = new Set<string>();
        allSmartSuggestions.forEach((sugg) => {
          if (
            allowedSet.has(sugg.id) ||
            sugg.matchingRawValues.some((raw) => allowedSet.has(raw))
          ) {
            next.add(sugg.id);
          }
        });
        setSelectedSuggestionIds(next);
      } else {
        setSelectedSuggestionIds(new Set(allSmartSuggestions.map((s) => s.id)));
      }

      setSearchQuery('');
      setActiveRodadoFilter('all');
      setActiveStockPreset('all');
      updatePosition();

      setTimeout(() => {
        searchInputRef.current?.focus();
      }, 50);
    }
  }, [isOpen, filterState, allSmartSuggestions, updatePosition]);

  // Outside click and ESC listener
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };

    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        popoverRef.current &&
        !popoverRef.current.contains(target) &&
        buttonRef.current &&
        !buttonRef.current.contains(target)
      ) {
        setIsOpen(false);
      }
    };

    const handleResize = () => updatePosition();

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('resize', handleResize);
    window.addEventListener('scroll', handleResize, true);

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('scroll', handleResize, true);
    };
  }, [isOpen, updatePosition]);

  // FILTERED SMART SUGGESTIONS (combines search text + quick chips)
  const visibleSuggestions = useMemo(() => {
    let list = allSmartSuggestions;

    // Quick rodado chip filter (for dimensiones)
    if (activeRodadoFilter !== 'all') {
      list = list.filter((s) => s.badge === activeRodadoFilter);
    }

    // Quick stock chip filter (for stock columns)
    if (activeStockPreset === 'positive') {
      list = list.filter((s) => Number(s.id) > 0);
    } else if (activeStockPreset === 'zero') {
      list = list.filter((s) => Number(s.id) === 0 || s.id === '0');
    }

    // Search query matching using contextual search
    if (searchQuery.trim()) {
      list = list.filter((s) => {
        // Direct label match
        if (contextualTextMatch(s.label, searchQuery)) return true;
        // SubLabel match (only for non-dimension columns to prevent unit counts from matching profile numbers)
        if (columnKey !== 'dimensiones' && s.subLabel && contextualTextMatch(s.subLabel, searchQuery)) return true;
        // Badge match
        if (s.badge && contextualTextMatch(s.badge, searchQuery)) return true;
        return false;
      });
    }

    return list;
  }, [allSmartSuggestions, activeRodadoFilter, activeStockPreset, searchQuery, columnKey]);

  // Automatic selection when typing in search
  const handleSearchChange = (query: string) => {
    setSearchQuery(query);
    if (query.trim()) {
      const matched = allSmartSuggestions.filter((s) => {
        return (
          contextualTextMatch(s.label, query) ||
          (columnKey !== 'dimensiones' && s.subLabel && contextualTextMatch(s.subLabel, query)) ||
          (s.badge && contextualTextMatch(s.badge, query))
        );
      });
      setSelectedSuggestionIds(new Set(matched.map((m) => m.id)));
    } else {
      setSelectedSuggestionIds(new Set(allSmartSuggestions.map((s) => s.id)));
    }
  };

  // Toggle single suggestion
  const toggleSuggestion = (id: string) => {
    const next = new Set(selectedSuggestionIds);
    if (next.has(id)) {
      next.delete(id);
    } else {
      next.add(id);
    }
    setSelectedSuggestionIds(next);
  };

  // Select all or none visible
  const visibleSelectedCount = useMemo(() => {
    return visibleSuggestions.filter((s) => selectedSuggestionIds.has(s.id)).length;
  }, [visibleSuggestions, selectedSuggestionIds]);

  const allVisibleSelected = visibleSuggestions.length > 0 && visibleSelectedCount === visibleSuggestions.length;

  const toggleSelectAllVisible = () => {
    const next = new Set(selectedSuggestionIds);
    if (allVisibleSelected) {
      visibleSuggestions.forEach((s) => next.delete(s.id));
    } else {
      visibleSuggestions.forEach((s) => next.add(s.id));
    }
    setSelectedSuggestionIds(next);
  };

  // Quick single-click filter
  const handleSingleSelectAndApply = (suggestion: SmartFilterSuggestion) => {
    const rawValues = Array.from(new Set([suggestion.id, ...suggestion.matchingRawValues]));
    onApplyFilter(columnKey, {
      selectedValues: rawValues,
    });
    setIsOpen(false);
  };

  // Commit filter
  const handleApply = () => {
    if (selectedSuggestionIds.size === 0) {
      // Nothing selected means empty result
      onApplyFilter(columnKey, { selectedValues: ['__NO_MATCH__'] });
    } else if (selectedSuggestionIds.size === allSmartSuggestions.length) {
      // All selected means no filter
      onApplyFilter(columnKey, undefined);
    } else {
      const combinedRawValues = new Set<string>();
      allSmartSuggestions.forEach((s) => {
        if (selectedSuggestionIds.has(s.id)) {
          combinedRawValues.add(s.id);
          s.matchingRawValues.forEach((raw) => combinedRawValues.add(raw));
        }
      });
      onApplyFilter(columnKey, {
        selectedValues: Array.from(combinedRawValues),
      });
    }
    setIsOpen(false);
  };

  // Reset filter
  const handleClear = () => {
    setSelectedSuggestionIds(new Set(allSmartSuggestions.map((s) => s.id)));
    onApplyFilter(columnKey, undefined);
    setIsOpen(false);
  };

  const isDimensionCol = columnKey === 'dimensiones';
  const isStockCol = columnKey.startsWith('stock');
  const isBrandCol = columnKey === 'marca';

  return (
    <div className="inline-flex items-center shrink-0" onClick={(e) => e.stopPropagation()}>
      {/* TRIGGER BUTTON (Header Icon) */}
      <button
        ref={buttonRef}
        type="button"
        id={`filter-btn-${columnKey}`}
        onClick={(e) => {
          e.stopPropagation();
          setIsOpen(!isOpen);
        }}
        title={`Filtrar por ${label}${isFiltered ? ' (Filtro activo)' : ''}`}
        aria-label={`Filtrar por ${label}`}
        aria-expanded={isOpen}
        className={`w-5 h-5 rounded-lg flex items-center justify-center transition-all cursor-pointer border ${
          isFiltered
            ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
            : 'bg-transparent text-gray-400 hover:text-[#111111] hover:bg-slate-200 border-transparent'
        }`}
      >
        <Filter className={`w-3 h-3 ${isFiltered ? 'fill-white stroke-[2.5]' : 'stroke-[2]'}`} />
      </button>

      {/* PORTALED REVAMPED SUGGESTIONS MODAL / POPOVER */}
      {isOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className={
              popoverCoords.isMobile
                ? 'fixed inset-0 z-[99999] bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-2'
                : 'fixed inset-0 z-[99999] bg-transparent'
            }
            onClick={(e) => {
              if (e.target === e.currentTarget) setIsOpen(false);
            }}
          >
            <div
              ref={popoverRef}
              id={`filter-popover-${columnKey}`}
              style={
                popoverCoords.isMobile
                  ? { width: '100%', maxWidth: '420px', maxHeight: '88vh' }
                  : {
                      position: 'fixed',
                      top: `${popoverCoords.top}px`,
                      left: `${popoverCoords.left}px`,
                      width: '370px',
                      maxHeight: '520px',
                    }
              }
              onClick={(e) => e.stopPropagation()}
              className="bg-slate-100 border-2 border-slate-300 shadow-2xl flex flex-col overflow-hidden text-[#111111] select-none animate-fadeIn"
            >
              {/* Header Bar */}
              <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between flex-shrink-0 border-b border-[#244b27]">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-7 h-7 bg-emerald-600 text-white border border-emerald-400 flex items-center justify-center shadow-xs shrink-0">
                    <Filter className="w-3.5 h-3.5 fill-white stroke-1" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h3 className="font-black text-xs uppercase tracking-wide truncate">
                        Filtro: {label}
                      </h3>
                      {isFiltered && (
                        <span className="px-1.5 py-0.2 bg-emerald-400 text-[#052e16] font-black text-[9px] uppercase tracking-wider rounded-lg">
                          Activo
                        </span>
                      )}
                    </div>
                    <p className="text-[10px] text-gray-300 font-medium truncate">
                      {isDimensionCol
                        ? 'Medidas consolidadas y detectadas'
                        : isBrandCol
                        ? 'Marcas disponibles en catálogo'
                        : isStockCol
                        ? 'Existencias y disponibilidad'
                        : 'Sugerencias inteligentes del catálogo'}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  className="p-1 text-gray-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer rounded-lg"
                  aria-label="Cerrar filtro"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Search Bar & Quick Filters Area */}
              <div className="p-3 bg-[#ebe7df] border-b border-slate-200 space-y-2 flex-shrink-0">
                {/* Search Input */}
                <div className="relative">
                  <Search className="w-4 h-4 absolute left-2.5 top-1/2 -translate-y-1/2 text-emerald-700" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    id={`filter-search-${columnKey}`}
                    value={searchQuery}
                    onChange={(e) => handleSearchChange(e.target.value)}
                    placeholder={
                      isDimensionCol
                        ? 'Buscar medida (ej. 205 55, 16, 265)...'
                        : isBrandCol
                        ? 'Buscar marca (ej. Pirelli, Michelin)...'
                        : `Buscar en ${label}...`
                    }
                    className="w-full pl-9 pr-8 py-2 bg-white border border-slate-200 text-xs text-[#111111] font-bold placeholder:text-gray-400 placeholder:font-normal focus:outline-none focus:border-emerald-600 focus:ring-1 focus:ring-[#15803d] shadow-2xs"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => handleSearchChange('')}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 text-gray-400 hover:text-black cursor-pointer"
                      title="Limpiar búsqueda"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {/* Quick Chips: Rim sizes for Dimensiones */}
                {isDimensionCol && distinctRims.length > 0 && !searchQuery && (
                  <div className="flex items-center gap-1 overflow-x-auto pb-0.5 no-scrollbar">
                    <button
                      type="button"
                      onClick={() => setActiveRodadoFilter('all')}
                      className={`px-2 py-0.5 text-[10px] font-bold uppercase transition-colors shrink-0 cursor-pointer border ${
                        activeRodadoFilter === 'all'
                          ? 'bg-slate-900 text-emerald-300 border-slate-300'
                          : 'bg-white text-gray-700 hover:bg-slate-200 border-slate-200'
                      }`}
                    >
                      Todos
                    </button>
                    {distinctRims.map((rim) => (
                      <button
                        key={rim}
                        type="button"
                        onClick={() => setActiveRodadoFilter(activeRodadoFilter === rim ? 'all' : rim)}
                        className={`px-2 py-0.5 text-[10px] font-bold font-mono transition-colors shrink-0 cursor-pointer border ${
                          activeRodadoFilter === rim
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-white text-gray-700 hover:bg-slate-200 border-slate-200'
                        }`}
                      >
                        {rim}
                      </button>
                    ))}
                  </div>
                )}

                {/* Quick Chips: Top brands for Marca */}
                {isBrandCol && topBrands.length > 0 && !searchQuery && (
                  <div className="flex items-center gap-1 overflow-x-auto pb-0.5 no-scrollbar">
                    <span className="text-[10px] text-gray-500 font-bold uppercase shrink-0">Top:</span>
                    {topBrands.map((b) => (
                      <button
                        key={b}
                        type="button"
                        onClick={() => handleSearchChange(b)}
                        className="px-2 py-0.5 text-[10px] font-bold uppercase bg-white hover:bg-emerald-50 text-emerald-900 border border-emerald-300 transition-colors shrink-0 cursor-pointer"
                      >
                        {b}
                      </button>
                    ))}
                  </div>
                )}

                {/* Quick Chips: Stock status presets */}
                {isStockCol && !searchQuery && (
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        const positiveMatches = allSmartSuggestions.filter((s) => Number(s.id) > 0);
                        setSelectedSuggestionIds(new Set(positiveMatches.map((m) => m.id)));
                        setActiveStockPreset('positive');
                      }}
                      className={`py-1 px-2 border font-bold text-[10px] uppercase tracking-wide flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                        activeStockPreset === 'positive'
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-white hover:bg-emerald-50 text-emerald-800 border-emerald-300'
                      }`}
                    >
                      <Boxes className="w-3 h-3 text-emerald-600" />
                      <span>Solo con Stock (&gt; 0)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const zeroMatches = allSmartSuggestions.filter((s) => Number(s.id) === 0 || s.id === '0');
                        setSelectedSuggestionIds(new Set(zeroMatches.map((m) => m.id)));
                        setActiveStockPreset('zero');
                      }}
                      className={`py-1 px-2 border font-bold text-[10px] uppercase tracking-wide flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                        activeStockPreset === 'zero'
                          ? 'bg-amber-600 text-white border-amber-600'
                          : 'bg-white hover:bg-amber-50 text-amber-900 border-amber-300'
                      }`}
                    >
                      <X className="w-3 h-3 text-amber-600" />
                      <span>Sin Stock (= 0)</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Sub-header with Selection Counter & Toggle All */}
              <div className="px-3 py-1.5 bg-slate-100 border-b border-slate-200 flex items-center justify-between text-xs flex-shrink-0">
                <button
                  type="button"
                  onClick={toggleSelectAllVisible}
                  className="flex items-center gap-1.5 text-gray-800 hover:text-black font-bold cursor-pointer transition-colors"
                >
                  {allVisibleSelected ? (
                    <CheckSquare className="w-3.5 h-3.5 text-emerald-700" />
                  ) : (
                    <Square className="w-3.5 h-3.5 text-gray-400" />
                  )}
                  <span>
                    {allVisibleSelected ? 'Deseleccionar sugerencias' : 'Seleccionar sugerencias'}
                  </span>
                </button>

                <div className="flex items-center gap-1 font-mono text-[11px] text-gray-600">
                  <span className="font-bold text-emerald-700">{visibleSelectedCount}</span>
                  <span>de</span>
                  <span>{visibleSuggestions.length} visibles</span>
                </div>
              </div>

              {/* Smart Suggestions List (Visually comfortable, cards matching Filter modal) */}
              <div className="flex-1 overflow-y-auto p-2 space-y-1.5 divide-y-0 min-h-[140px] max-h-[290px] sm:max-h-[320px]">
                {visibleSuggestions.length === 0 ? (
                  <div className="py-8 px-4 text-center space-y-2">
                    <div className="w-10 h-10 mx-auto bg-slate-100 text-gray-400 flex items-center justify-center rounded-full">
                      <Search className="w-5 h-5" />
                    </div>
                    <p className="font-bold text-xs text-gray-700">
                      Sin sugerencias para "{searchQuery}"
                    </p>
                    <p className="text-[11px] text-gray-500">
                      Probá simplificando la búsqueda (ej. solo el ancho o rodado).
                    </p>
                  </div>
                ) : (
                  visibleSuggestions.map((suggestion) => {
                    const isSelected = selectedSuggestionIds.has(suggestion.id);

                    return (
                      <div
                        key={suggestion.id}
                        onClick={() => toggleSuggestion(suggestion.id)}
                        className={`p-2.5 flex items-center justify-between gap-2.5 border transition-all cursor-pointer select-none ${
                          isSelected
                            ? 'bg-white border-emerald-600 shadow-2xs ring-1 ring-[#15803d]/30'
                            : 'bg-[#faf8f5] hover:bg-white border-slate-200'
                        }`}
                      >
                        {/* Left: Checkbox + Icon + Label & SubLabel */}
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <div
                            className={`w-4 h-4 rounded-lg border flex items-center justify-center shrink-0 transition-colors ${
                              isSelected
                                ? 'bg-emerald-600 border-emerald-600 text-white'
                                : 'bg-white border-slate-200'
                            }`}
                          >
                            {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {isBrandCol ? (
                                <span className={`px-2 py-0.5 rounded-lg text-[10px] font-black uppercase tracking-wider border shadow-2xs ${getBrandBadgeClass(suggestion.id)}`}>
                                  {suggestion.label}
                                </span>
                              ) : (
                                <span className="font-black text-xs uppercase tracking-tight text-[#111111]">
                                  {suggestion.label}
                                </span>
                              )}
                              {suggestion.badge && !isBrandCol && (
                                <span className="px-1.5 py-0.2 bg-slate-900/10 text-slate-900 border border-slate-300/20 font-mono font-bold text-[9px]">
                                  {suggestion.badge}
                                </span>
                              )}
                            </div>

                            {suggestion.subLabel && (
                              <p className="text-[10px] text-gray-500 font-medium truncate mt-0.5">
                                {suggestion.subLabel}
                              </p>
                            )}
                          </div>
                        </div>

                        {/* Right: Quick Only Filter & Count */}
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="px-2 py-0.5 bg-slate-100 border border-slate-200 font-mono text-[10px] font-bold text-gray-700">
                            {suggestion.count}
                          </span>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleSingleSelectAndApply(suggestion);
                            }}
                            className="px-1.5 py-0.5 text-[9px] font-bold uppercase text-emerald-700 hover:bg-[#dcfce7] border border-transparent hover:border-[#86efac] transition-colors cursor-pointer"
                            title={`Filtrar únicamente por ${suggestion.label}`}
                          >
                            Solo
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Bottom Action Footer */}
              <div className="p-3 bg-[#ebe7df] border-t border-slate-200 flex items-center justify-between gap-2 flex-shrink-0">
                <button
                  type="button"
                  id={`filter-clear-${columnKey}`}
                  onClick={handleClear}
                  className="px-2 py-1.5 text-red-700 hover:text-red-900 text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Restablecer</span>
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsOpen(false)}
                    className="px-3 py-1.5 bg-white hover:bg-gray-100 text-gray-800 font-bold text-xs uppercase tracking-wide cursor-pointer border border-slate-200 transition-colors"
                  >
                    Cancelar
                  </button>

                  <button
                    type="button"
                    id={`filter-apply-${columnKey}`}
                    onClick={handleApply}
                    className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white font-black text-xs uppercase tracking-wider cursor-pointer shadow-xs flex items-center gap-1.5 transition-all border border-[#166534]"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Aplicar ({selectedSuggestionIds.size})</span>
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
