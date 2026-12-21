import { Tire, ColumnFilterState } from '../types';
import {
  canonicalizeDimensionString,
  getConsolidatedDimensions,
  findMatchingDimensions,
  parseTireDimension,
} from './dimensionUtils';

export interface ActiveFilterItem {
  columnKey: string;
  label: string;
  displayValue: string;
  rawValues: string[];
}

/**
 * Returns a human-friendly column label.
 */
export function getColumnDisplayLabel(key: string): string {
  switch (key) {
    case 'dimensiones':
      return 'Medida';
    case 'marca':
      return 'Marca';
    case 'modelo':
      return 'Modelo';
    case 'rodado':
      return 'Rodado';
    case 'categoria':
      return 'Categoría';
    case 'segmento':
      return 'Segmento';
    case 'precioContado':
      return 'Precio Contado';
    case 'precioMayorista':
      return 'Mayorista';
    case 'precioReferenciaIva':
      return 'Ref. Base c/IVA';
    case 'precioMenonita':
      return 'Menonita L1';
    case 'precioMenonita2':
      return 'Menonita L2';
    case 'precioCuota4':
      return '4 Cuotas Pampa';
    case 'precioCuota20':
      return '20 Cuotas Pampa';
    case 'precioCuotaBNA3':
      return 'BNA 3 Cuotas';
    case 'precioCuotaBNA6':
      return 'BNA 6 Cuotas';
    case 'precioCuotaBNA12':
      return 'BNA 12 Cuotas';
    case 'precioCheque30':
      return 'Cheque 30d';
    case 'precioCheque60':
      return 'Cheque 60d';
    case 'precioCheque90':
      return 'Cheque 90d';
    case 'precioCheque120':
      return 'Cheque 120d';
    case 'stock':
    case 'stockLocal':
    case 'stockSantaRosa':
    case 'stockAmerica':
      return 'Stock';
    default:
      return key.charAt(0).toUpperCase() + key.slice(1);
  }
}

/**
 * Analyzes a text query and detects if it corresponds to specific table parameters:
 * - Medida / Dimensión (e.g. "205/55 R16", "205/55", "175/70 R13", "295/80 R22.5")
 * - Marca (e.g. "PIRELLI", "FATE", "BRIDGESTONE", "GOODYEAR", "FIRESTONE")
 * - Rodado (e.g. "R16", "R15", "R17")
 * - Modelo (e.g. "P7", "CHRONO", "SCORPION", "MAXISPORT")
 * - Categoría (e.g. "Auto", "SUV", "4x4", "Utilitario")
 */
export function parseSearchQueryToFilters(
  query: string,
  allTires: Tire[]
): {
  detectedFilters: Record<string, ColumnFilterState>;
  detectedItems: ActiveFilterItem[];
  hasDirectFilterMatch: boolean;
} {
  const trimmed = query.trim();
  const detectedFilters: Record<string, ColumnFilterState> = {};
  const detectedItems: ActiveFilterItem[] = [];

  if (!trimmed || !allTires || allTires.length === 0) {
    return { detectedFilters, detectedItems, hasDirectFilterMatch: false };
  }

  const upperQuery = trimmed.toUpperCase();
  const consolidatedDims = getConsolidatedDimensions(allTires);

  // 1. Check for Dimensión / Medida
  const parsedQ = parseTireDimension(trimmed);
  const matchedDims = findMatchingDimensions(trimmed, consolidatedDims);
  const isLikelyDimension =
    Boolean(parsedQ.profile || parsedQ.width) ||
    /\d{2,3}[\s\/\-\._]{1,2}\d{2}/.test(trimmed) ||
    /R\d{2}/i.test(trimmed) ||
    (matchedDims.length > 0 && /\d/.test(trimmed));

  if (isLikelyDimension) {
    const matchingRawAndCanon = new Set<string>();
    const matchedCanonSet = new Set(matchedDims.map((d) => d.canonical));

    allTires.forEach((t) => {
      if (!t.dimensiones) return;
      const canon = canonicalizeDimensionString(t.dimensiones);
      const parsedT = parseTireDimension(t.dimensiones);

      // A: Structured match with width and profile (e.g. 205/50, 205/55, 205/50/17)
      if (parsedQ.width && parsedQ.profile) {
        if (parsedT.width === parsedQ.width && parsedT.profile === parsedQ.profile) {
          if (!parsedQ.rim || parsedT.rim === parsedQ.rim) {
            matchingRawAndCanon.add(t.dimensiones);
            matchingRawAndCanon.add(canon);
          }
        }
        return;
      }

      // B: Structured match with profile only (e.g. xxx/50/xx, /50/, /50, /55)
      if (parsedQ.profile && !parsedQ.width) {
        if (parsedT.profile === parsedQ.profile) {
          if (!parsedQ.rim || parsedT.rim === parsedQ.rim) {
            matchingRawAndCanon.add(t.dimensiones);
            matchingRawAndCanon.add(canon);
          }
        }
        return;
      }

      // C: Matches one of the canonical suggested dimensions
      if (matchedCanonSet.has(canon)) {
        matchingRawAndCanon.add(t.dimensiones);
        matchingRawAndCanon.add(canon);
      }
    });

    let displayLabel = trimmed;
    if (parsedQ.width && parsedQ.profile && parsedQ.rim) {
      displayLabel = `${parsedQ.width}/${parsedQ.profile} R${parsedQ.rim}`;
    } else if (parsedQ.width && parsedQ.profile) {
      displayLabel = `${parsedQ.width}/${parsedQ.profile}`;
    } else if (parsedQ.profile && !parsedQ.width) {
      displayLabel = `Perfil /${parsedQ.profile}/`;
    }

    if (matchingRawAndCanon.size > 0) {
      const displayVals = Array.from(
        new Set(
          Array.from(matchingRawAndCanon).map(
            (v) => canonicalizeDimensionString(v) || v
          )
        )
      );

      detectedFilters['dimensiones'] = {
        selectedValues: Array.from(matchingRawAndCanon),
      };
      detectedItems.push({
        columnKey: 'dimensiones',
        label: 'Medida',
        displayValue: displayVals.slice(0, 3).join(', ') + (displayVals.length > 3 ? ` (+${displayVals.length - 3})` : ''),
        rawValues: Array.from(matchingRawAndCanon),
      });
    } else {
      // Dimension query detected, but no tires match in current catalog
      detectedFilters['dimensiones'] = {
        selectedValues: ['__NO_MATCH__'],
      };
      detectedItems.push({
        columnKey: 'dimensiones',
        label: 'Medida',
        displayValue: displayLabel,
        rawValues: ['__NO_MATCH__'],
      });
    }
  }

  // 2. Check for Marca
  // Extract all distinct brands from the catalog
  const distinctBrands = Array.from(
    new Set(allTires.map((t) => (t.marca || '').trim().toUpperCase()).filter(Boolean))
  );

  const matchedBrand = distinctBrands.find((b) => {
    if (upperQuery === b) return true;
    // Word boundary check in query e.g. "PIRELLI 205/55"
    const regex = new RegExp(`(^|\\s)${b}(\\s|$)`, 'i');
    return regex.test(upperQuery);
  });

  if (matchedBrand) {
    const rawBrands = Array.from(
      new Set(
        allTires
          .filter((t) => (t.marca || '').trim().toUpperCase() === matchedBrand)
          .map((t) => t.marca)
      )
    );
    detectedFilters['marca'] = {
      selectedValues: rawBrands.length > 0 ? rawBrands : [matchedBrand],
    };
    detectedItems.push({
      columnKey: 'marca',
      label: 'Marca',
      displayValue: matchedBrand,
      rawValues: rawBrands,
    });
  }

  // 3. Check for Rodado (if not already matched by a full dimension)
  if (!detectedFilters['dimensiones']) {
    const rodadoMatch = upperQuery.match(/\b(R\d{2}(?:\.5)?|\d{2}(?:\.5)?)\b/i);
    if (rodadoMatch) {
      const rimNumber = rodadoMatch[1].replace(/R/i, '');
      if (['13', '14', '15', '16', '17', '17.5', '18', '19', '19.5', '20', '21', '22', '22.5', '24', '24.5'].includes(rimNumber)) {
        const targetRodado = `R${rimNumber}`;
        const matchingRodados = new Set<string>();
        allTires.forEach((t) => {
          const r = (t.rodado || '').toUpperCase();
          if (r.includes(targetRodado) || r === targetRodado || (t.dimensiones && t.dimensiones.toUpperCase().includes(targetRodado))) {
            matchingRodados.add(t.rodado || targetRodado);
          }
        });
        if (matchingRodados.size > 0) {
          detectedFilters['rodado'] = {
            selectedValues: Array.from(matchingRodados),
          };
          detectedItems.push({
            columnKey: 'rodado',
            label: 'Rodado',
            displayValue: targetRodado,
            rawValues: Array.from(matchingRodados),
          });
        }
      }
    }
  }

  // 4. Check for Categoría
  const categories = ['Auto', 'SUV / 4x4', 'Utilitario', 'Camión'];
  const matchedCat = categories.find((cat) => {
    if (upperQuery.includes(cat.toUpperCase())) return true;
    if (cat === 'SUV / 4x4' && (upperQuery.includes('SUV') || upperQuery.includes('4X4') || upperQuery.includes('CAMIONETA'))) {
      return true;
    }
    if (cat === 'Camión' && (upperQuery.includes('CAMION') || upperQuery.includes('TBR') || upperQuery.includes('PESADO'))) {
      return true;
    }
    return false;
  });

  if (matchedCat) {
    detectedFilters['categoria'] = {
      selectedValues: [matchedCat],
    };
    detectedItems.push({
      columnKey: 'categoria',
      label: 'Categoría',
      displayValue: matchedCat,
      rawValues: [matchedCat],
    });
  }

  const hasDirectFilterMatch = detectedItems.length > 0;
  return { detectedFilters, detectedItems, hasDirectFilterMatch };
}

/**
 * Extracts a display list of active filters from a column filters dictionary.
 */
export function extractActiveFilterItems(
  filters: Record<string, ColumnFilterState | undefined>,
  allTires?: Tire[]
): ActiveFilterItem[] {
  const items: ActiveFilterItem[] = [];

  Object.entries(filters).forEach(([key, filter]) => {
    if (!filter) return;

    if (filter.selectedValues && filter.selectedValues.length > 0) {
      // Don't show technical internal marker
      const vals = filter.selectedValues.filter((v) => v !== '__NO_MATCH__');
      if (vals.length === 0) return;

      let displayValue = '';
      if (key === 'dimensiones') {
        const canonicals = Array.from(
          new Set(vals.map((v) => canonicalizeDimensionString(v) || v))
        );
        displayValue = canonicals.slice(0, 3).join(', ');
        if (canonicals.length > 3) {
          displayValue += ` (+${canonicals.length - 3})`;
        }
      } else if (key === 'stock') {
        if (vals.includes('__stock_positive__') || vals.includes('positive')) {
          displayValue = 'Con stock (>0)';
        } else if (vals.includes('__stock_zero__') || vals.includes('zero')) {
          displayValue = 'Sin stock (=0)';
        } else {
          displayValue = vals.slice(0, 2).join(', ');
        }
      } else {
        displayValue = vals.slice(0, 3).join(', ');
        if (vals.length > 3) {
          displayValue += ` (+${vals.length - 3})`;
        }
      }

      items.push({
        columnKey: key,
        label: getColumnDisplayLabel(key),
        displayValue,
        rawValues: vals,
      });
    }
  });

  return items;
}
