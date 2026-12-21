import React, { useState, useRef, useEffect, useMemo } from 'react';
import { Search, X, Disc, Tag, Layers, Check, Filter, Boxes } from 'lucide-react';
import { Tire } from '../types';
import {
  getConsolidatedDimensions,
  findMatchingDimensions,
  compactDimension,
  ConsolidatedDimension,
} from '../utils/dimensionUtils';
import { ActiveFilterItem } from '../utils/filterSyncUtils';
import { getBrandBadgeClass } from '../utils/formatters';

interface SmartSearchBarProps {
  value: string;
  onChange: (val: string) => void;
  onSubmit?: (val: string) => void;
  allTires: Tire[];
  onSelectDimension?: (canonicalDim: string) => void;
  onSelectBrand?: (brand: string) => void;
  activeTableFilters?: ActiveFilterItem[];
  onRemoveTableFilter?: (columnKey: string) => void;
  onClearAllFilters?: () => void;
}

export const SmartSearchBar: React.FC<SmartSearchBarProps> = ({
  value,
  onChange,
  onSubmit,
  allTires,
  onSelectDimension,
  onSelectBrand,
  activeTableFilters = [],
  onRemoveTableFilter,
  onClearAllFilters,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Pre-calculate consolidated unique canonical dimensions
  const consolidatedDims = useMemo(() => {
    return getConsolidatedDimensions(allTires);
  }, [allTires]);

  // Extract distinct brands with counts
  const brandList = useMemo(() => {
    const map = new Map<string, number>();
    allTires.forEach((t) => {
      const b = (t.marca || '').trim().toUpperCase();
      if (b) map.set(b, (map.get(b) || 0) + 1);
    });
    return Array.from(map.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count);
  }, [allTires]);

  // Matching dimensions suggestions
  const dimensionSuggestions: ConsolidatedDimension[] = useMemo(() => {
    if (!value || value.trim().length < 2) return [];
    return findMatchingDimensions(value, consolidatedDims);
  }, [value, consolidatedDims]);

  // Matching brand suggestions
  const brandSuggestions = useMemo(() => {
    const q = value.trim().toUpperCase();
    if (!q || q.length < 2) return [];
    return brandList.filter((b) => b.name.includes(q)).slice(0, 4);
  }, [value, brandList]);

  // Check if current input looks like a dimension or partial dimension (contains numbers)
  const isDimensionQuery = useMemo(() => {
    return /\d/.test(value);
  }, [value]);

  const hasSuggestions = dimensionSuggestions.length > 0 || brandSuggestions.length > 0;

  // Handle clicking outside to close suggestions dropdown
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleSelectDimension = (canonicalDim: string) => {
    onChange(canonicalDim);
    setIsOpen(false);
    if (onSelectDimension) {
      onSelectDimension(canonicalDim);
    }
  };

  const handleSelectBrand = (brandName: string) => {
    onChange(brandName);
    setIsOpen(false);
    if (onSelectBrand) {
      onSelectBrand(brandName);
    }
  };

  const handleClear = () => {
    onChange('');
    setIsOpen(false);
    if (onClearAllFilters) {
      onClearAllFilters();
    }
    inputRef.current?.focus();
  };

  const handleSubmit = () => {
    setIsOpen(false);
    if (onSubmit) {
      onSubmit(value);
    } else {
      onChange(value);
    }
    inputRef.current?.blur();
  };

  const hasAnyFilter = Boolean(value.trim()) || activeTableFilters.length > 0;

  return (
    <div ref={containerRef} className="relative w-full">
      <div className="relative flex items-center w-full">
        <div className="absolute left-3.5 sm:left-4 pointer-events-none flex items-center justify-center">
          <Search className="w-5 h-5 text-sky-600" />
        </div>

        <input
          ref={inputRef}
          type="text"
          value={value}
          onChange={(e) => {
            onChange(e.target.value);
            setIsOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              handleSubmit();
            } else if (e.key === 'Escape') {
              setIsOpen(false);
            }
          }}
          onFocus={() => {
            if (value.trim().length >= 2) {
              setIsOpen(true);
            }
          }}
          placeholder={
            activeTableFilters.length > 0 && !value
              ? `Filtros: ${activeTableFilters.map((f) => `${f.label}: ${f.displayValue}`).join(' · ')}`
              : 'Buscá por medida (ej. 205/55 R16), marca o modelo...'
          }
          className={`w-full pl-11 sm:pl-12 ${hasAnyFilter ? 'pr-28 sm:pr-52' : 'pr-16 sm:pr-28'} py-3 sm:py-3.5 bg-white border border-slate-300 rounded-xl text-slate-900 placeholder:text-slate-400 text-base font-medium shadow-2xs transition-all focus:outline-none focus:ring-2 focus:ring-sky-200 focus:border-sky-500`}
        />

        <div className="absolute right-2 flex items-center gap-1.5">
          {hasAnyFilter && (
            <button
              type="button"
              onClick={handleClear}
              className="min-w-[38px] min-h-[38px] px-2.5 sm:px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer rounded-lg"
              title="Borrar búsqueda y filtros"
              aria-label="Borrar búsqueda y filtros"
            >
              <X className="w-4 h-4 stroke-[2.5]" />
              <span className="hidden sm:inline">Limpiar</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleSubmit}
            className="min-w-[38px] min-h-[38px] px-2.5 sm:px-3.5 py-1.5 bg-sky-600 hover:bg-sky-700 text-white border border-sky-700 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer rounded-lg shadow-2xs"
            title="Buscar neumáticos"
            aria-label="Buscar neumáticos"
          >
            <Search className="w-4 h-4 stroke-[2.5]" />
            <span className="hidden sm:inline">Buscar</span>
          </button>
        </div>
      </div>

      {/* Active Table Filters Ribbon */}
      {activeTableFilters.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 mt-2 p-2 bg-sky-50/80 border border-sky-200 rounded-xl animate-fadeIn">
          <span className="text-xs font-semibold text-sky-800 flex items-center gap-1 shrink-0 px-1">
            <Filter className="w-3.5 h-3.5 text-sky-600" />
            <span>Filtros activos:</span>
          </span>

          {activeTableFilters.map((f) => (
            <span
              key={f.columnKey}
              className="inline-flex items-center gap-1.5 pl-2.5 pr-1 py-1 bg-white border border-sky-200 text-slate-800 text-xs font-semibold rounded-lg shadow-2xs"
            >
              {f.columnKey === 'dimensiones' ? (
                <Disc className="w-3.5 h-3.5 text-emerald-600" />
              ) : f.columnKey === 'marca' ? (
                <Tag className="w-3.5 h-3.5 text-sky-600" />
              ) : f.columnKey === 'rodado' ? (
                <Layers className="w-3.5 h-3.5 text-indigo-600" />
              ) : f.columnKey.startsWith('stock') ? (
                <Boxes className="w-3.5 h-3.5 text-amber-600" />
              ) : (
                <Filter className="w-3.5 h-3.5 text-sky-600" />
              )}
              <span className="text-slate-500">{f.label}:</span>
              {f.columnKey === 'marca' ? (
                <span className={`px-1.5 py-0.5 rounded-md font-bold text-[10px] uppercase border ${getBrandBadgeClass(f.displayValue)}`}>
                  {f.displayValue}
                </span>
              ) : (
                <span className="font-mono font-bold text-slate-900">{f.displayValue}</span>
              )}
              {onRemoveTableFilter && (
                <button
                  type="button"
                  onClick={() => onRemoveTableFilter(f.columnKey)}
                  className="ml-0.5 min-w-[26px] min-h-[26px] flex items-center justify-center hover:bg-rose-50 text-slate-400 hover:text-rose-600 rounded-md cursor-pointer transition-colors"
                  aria-label={`Quitar filtro ${f.label}`}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </span>
          ))}

          {onClearAllFilters && (
            <button
              type="button"
              onClick={handleClear}
              className="text-xs font-bold text-rose-600 hover:text-rose-700 hover:underline px-2 min-h-[30px] cursor-pointer ml-auto flex items-center gap-1"
            >
              <X className="w-3.5 h-3.5" />
              <span>Quitar todos</span>
            </button>
          )}
        </div>
      )}

      {/* Autocomplete Dropdown */}
      {isOpen && hasSuggestions && (
        <div className="absolute top-full left-0 right-0 mt-1.5 bg-white border border-slate-200 rounded-xl shadow-xl z-50 overflow-hidden divide-y divide-slate-100 max-h-[55dvh] sm:max-h-96 overflow-y-auto animate-fadeIn">
          {dimensionSuggestions.length > 0 && (
            <div className="p-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 px-2.5 py-1 flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <Disc className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Medidas encontradas</span>
                </span>
              </div>

              <div className="space-y-1 mt-1">
                {dimensionSuggestions.map((dim) => {
                  const isSelected =
                    compactDimension(value) === dim.compact ||
                    value.trim().toUpperCase() === dim.canonical;

                  return (
                    <button
                      key={dim.canonical}
                      type="button"
                      onClick={() => handleSelectDimension(dim.canonical)}
                      className={`w-full min-h-[44px] flex items-center justify-between px-3 py-2 text-left cursor-pointer transition-colors rounded-lg ${
                        isSelected
                          ? 'bg-emerald-50 text-emerald-900 font-bold ring-1 ring-emerald-300'
                          : 'hover:bg-slate-50 text-slate-900'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                          {dim.canonical}
                        </span>
                        {isSelected && <Check className="w-4 h-4 text-emerald-600" />}
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="text-xs font-mono text-slate-500 tabular-nums">
                          {dim.count} {dim.count === 1 ? 'opción' : 'opciones'}
                        </span>
                        <span className="text-xs font-bold text-emerald-700 whitespace-nowrap">
                          Ver →
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {brandSuggestions.length > 0 && (
            <div className="p-2 bg-slate-50/60">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-600 px-2.5 py-1 flex items-center gap-1.5">
                <Tag className="w-3.5 h-3.5 text-sky-600" />
                <span>Marcas</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 mt-1">
                {brandSuggestions.map((b) => (
                  <button
                    key={b.name}
                    type="button"
                    onClick={() => handleSelectBrand(b.name)}
                    className="min-h-[44px] flex items-center justify-between px-3 py-2 text-left hover:bg-sky-50 text-slate-900 transition-colors rounded-lg cursor-pointer"
                  >
                    <span className="text-xs font-bold uppercase text-sky-800">
                      {b.name}
                    </span>
                    <span className="text-xs font-mono text-slate-500 tabular-nums">
                      {b.count}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
