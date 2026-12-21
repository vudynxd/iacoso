import { Tire } from '../types';
import { getCommercialConfig } from './commercialConfig';
import { inferTireSegment } from './tireSegment';
import { applyBNACuotasToTire } from './bnaCalculator';

export const formatCurrency = (val: number): string => {
  if (isNaN(val)) return '$ 0';
  return new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: 'ARS',
    maximumFractionDigits: 0,
    minimumFractionDigits: 0,
  }).format(val).replace('ARS', '$').trim();
};

export const formatNumber = (val: number): string => {
  if (isNaN(val)) return '0';
  return new Intl.NumberFormat('es-AR').format(val);
};

// Calculate default installments based on wholesale cash price
// Lee tasas configuradas dinámicamente desde el panel comercial
export const calculateInstallments = (
  precioContado: number,
  recargo4Percent?: number,
  recargo20Sobre4Percent?: number
) => {
  const cfg = getCommercialConfig().rates;
  const r4 = recargo4Percent !== undefined ? recargo4Percent : cfg.pampa4RecargoPercent;
  const r20 = recargo20Sobre4Percent !== undefined ? recargo20Sobre4Percent : cfg.pampa20Sobre4Percent;

  const total4 = precioContado * (1 + r4 / 100);
  const cuota4 = Math.round(total4 / 4);

  // 20 cuotas: porcentaje sobre el valor total de las 4 cuotas
  const total20 = total4 * (1 + r20 / 100);
  const cuota20 = Math.round(total20 / 20);

  return {
    precioCuota4: cuota4,
    precioCuota20: cuota20,
    total4: Math.round(total4),
    total20: Math.round(total20),
  };
};

/**
 * Calculates all payment variations (Banco Pampa, Banco Nación, Cheques a varios plazos, Menonita)
 * based on cash price (precioContado) and dynamically configured rates.
 */
export const calculateAllPaymentPrices = (precioContado: number) => {
  const p = Math.max(0, precioContado);
  const cfg = getCommercialConfig().rates;

  // Banco Pampa: 4 cuotas y 20 cuotas
  const totalPampa4 = Math.round(p * (1 + cfg.pampa4RecargoPercent / 100));
  const cuota4 = Math.round(totalPampa4 / 4);
  const totalPampa20 = Math.round(totalPampa4 * (1 + cfg.pampa20Sobre4Percent / 100));
  const cuota20 = Math.round(totalPampa20 / 20);

  // Banco Nación (BNA)
  const totalBNA3 = Math.round(p * (1 + cfg.bna3Percent / 100));
  const cuotaBNA3 = Math.round(totalBNA3 / 3);
  const totalBNA6 = Math.round(p * (1 + cfg.bna6Percent / 100));
  const cuotaBNA6 = Math.round(totalBNA6 / 6);
  const totalBNA12 = Math.round(p * (1 + cfg.bna12Percent / 100));
  const cuotaBNA12 = Math.round(totalBNA12 / 12);

  // Cheques a varios plazos (precio final unitario)
  const cheque30 = Math.round(p * (1 + cfg.cheque30Percent / 100));
  const cheque60 = Math.round(p * (1 + cfg.cheque60Percent / 100));
  const cheque90 = Math.round(p * (1 + cfg.cheque90Percent / 100));
  const cheque120 = Math.round(p * (1 + cfg.cheque120Percent / 100));

  // Precio Menonita
  const precioMenonita = Math.round(p * (1 + cfg.menonitaPercent / 100));

  return {
    precioCuota4: cuota4,
    precioCuota20: cuota20,
    precioCuotaBNA3: cuotaBNA3,
    precioCuotaBNA6: cuotaBNA6,
    precioCuotaBNA12: cuotaBNA12,
    precioCheque30: cheque30,
    precioCheque60: cheque60,
    precioCheque90: cheque90,
    precioCheque120: cheque120,
    precioMenonita,
  };
};

/**
 * Normaliza las cuotas y precios de pago de neumáticos (Bco Pampa, BNA, Cheques, Menonita)
 * manteniendo intactos los planes reales importados en `extendedPrices` y deduciendo `segmento`.
 */
export const normalizeTireCuotas = (t: Tire, cachedBnaRates?: Record<number, number>): Tire => {
  if (!t || typeof t !== 'object') return t;
  const inferredSegment = t.segmento || inferTireSegment(t);
  let {
    precioContado,
    precioCuota4,
    precioCuota20,
    precioCuotaBNA3,
    precioCuotaBNA6,
    precioCuotaBNA12,
    precioCheque30,
    precioCheque60,
    precioCheque90,
    precioCheque120,
    precioMenonita,
    precioMenonita2,
    precioReferenciaIva,
  } = t;

  let modified = t.segmento !== inferredSegment;
  const ext = t.extendedPrices;

  if (ext?.referenciaIva && !precioReferenciaIva) {
    precioReferenciaIva = ext.referenciaIva;
    modified = true;
  }
  if (ext?.menonita1 && !precioMenonita) {
    precioMenonita = ext.menonita1;
    modified = true;
  }
  if (ext?.menonita2 && !precioMenonita2) {
    precioMenonita2 = ext.menonita2;
    modified = true;
  }
  if (ext?.bnaCuotas) {
    if (ext.bnaCuotas[3] && !precioCuotaBNA3) {
      precioCuotaBNA3 = ext.bnaCuotas[3];
      modified = true;
    }
    if (ext.bnaCuotas[6] && !precioCuotaBNA6) {
      precioCuotaBNA6 = ext.bnaCuotas[6];
      modified = true;
    }
    if (ext.bnaCuotas[12] && !precioCuotaBNA12) {
      precioCuotaBNA12 = ext.bnaCuotas[12];
      modified = true;
    }
  }

  // Limpieza de valores calculados heredados si NO provienen de un Excel (sin respaldo en extendedPrices)
  // y coinciden exactamente con la fórmula histórica por porcentaje (+5/+10/+18/+26% cheques, +12/+22/+42% BNA, +7% menonita).
  const approxEq = (a: number | undefined, b: number, tol = 2) =>
    a !== undefined && a > 0 && Math.abs(a - b) <= tol;

  if (!ext?.cheques && precioCheque30 && precioCheque30 > 0) {
    const inferredBase = precioCheque30 / 1.05;
    const matchesExact =
      precioContado > 0 &&
      approxEq(precioCheque30, Math.round(precioContado * 1.05), 1) &&
      approxEq(precioCheque60, Math.round(precioContado * 1.10), 1) &&
      approxEq(precioCheque90, Math.round(precioContado * 1.18), 1) &&
      approxEq(precioCheque120, Math.round(precioContado * 1.26), 1);
    const matchesInferredRatio =
      inferredBase > 1000 &&
      approxEq(precioCheque60, Math.round(inferredBase * 1.10), 2) &&
      approxEq(precioCheque90, Math.round(inferredBase * 1.18), 2) &&
      approxEq(precioCheque120, Math.round(inferredBase * 1.26), 2);
    if (matchesExact || matchesInferredRatio) {
      precioCheque30 = 0;
      precioCheque60 = 0;
      precioCheque90 = 0;
      precioCheque120 = 0;
      modified = true;
    }
  }

  if (!ext?.bnaTotals && precioCuotaBNA3 && precioCuotaBNA3 > 0) {
    const inferredBase = (precioCuotaBNA3 * 3) / 1.12;
    const matchesExact =
      precioContado > 0 &&
      approxEq(precioCuotaBNA3, Math.round((precioContado * 1.12) / 3), 1) &&
      approxEq(precioCuotaBNA6, Math.round((precioContado * 1.22) / 6), 1) &&
      approxEq(precioCuotaBNA12, Math.round((precioContado * 1.42) / 12), 1);
    const matchesInferredRatio =
      inferredBase > 1000 &&
      approxEq(precioCuotaBNA6, Math.round((inferredBase * 1.22) / 6), 2) &&
      approxEq(precioCuotaBNA12, Math.round((inferredBase * 1.42) / 12), 2);
    if (matchesExact || matchesInferredRatio) {
      precioCuotaBNA3 = 0;
      precioCuotaBNA6 = 0;
      precioCuotaBNA12 = 0;
      modified = true;
    }
  }

  if (!ext?.menonita1 && precioMenonita && precioMenonita > 0 && precioContado > 0) {
    if (approxEq(precioMenonita, Math.round(precioContado * 1.07), 1)) {
      precioMenonita = 0;
      modified = true;
    }
  }

  const baseTire: Tire = modified
    ? {
        ...t,
        segmento: inferredSegment,
        precioCuota4,
        precioCuota20,
        precioCuotaBNA3,
        precioCuotaBNA6,
        precioCuotaBNA12,
        precioCheque30,
        precioCheque60,
        precioCheque90,
        precioCheque120,
        precioMenonita,
        ...(precioMenonita2 !== undefined ? { precioMenonita2 } : {}),
        ...(precioReferenciaIva !== undefined ? { precioReferenciaIva } : {}),
      }
    : t;

  const rates = cachedBnaRates ?? getCommercialConfig().rates.bnaRates;
  return applyBNACuotasToTire(baseTire, rates).tire;
};

export const normalizeTireStock = (t: Tire): Tire => {
  if (!t || typeof t !== 'object') return t;
  let stockLocal = t.stockLocal;
  let stockSantaRosa = t.stockSantaRosa;
  let stockAmerica = t.stockAmerica;
  let totalStock = t.stock ?? 0;

  // If none of the branch stocks are defined, allocate from total stock
  if (stockLocal === undefined && stockSantaRosa === undefined && stockAmerica === undefined) {
    if (totalStock > 0) {
      // Split reasonably: 50% Local, 30% Santa Rosa, 20% América
      stockLocal = Math.ceil(totalStock * 0.5);
      stockSantaRosa = Math.floor(totalStock * 0.3);
      stockAmerica = Math.max(0, totalStock - stockLocal - stockSantaRosa);
    } else {
      stockLocal = 0;
      stockSantaRosa = 0;
      stockAmerica = 0;
    }
  } else {
    stockLocal = Math.max(0, stockLocal || 0);
    stockSantaRosa = Math.max(0, stockSantaRosa || 0);
    stockAmerica = Math.max(0, stockAmerica || 0);
  }

  const calculatedTotal = stockLocal + stockSantaRosa + stockAmerica;

  return {
    ...t,
    stockLocal,
    stockSantaRosa,
    stockAmerica,
    stock: calculatedTotal,
  };
};

export const normalizeTire = (t: Tire, cachedBnaRates?: Record<number, number>): Tire => {
  return normalizeTireStock(normalizeTireCuotas(t, cachedBnaRates));
};

export const normalizeTiresCuotas = (tires: Tire[]): Tire[] => {
  if (!Array.isArray(tires)) return [];
  const cachedBnaRates = getCommercialConfig().rates.bnaRates;
  const seenIds = new Set<string>();
  return tires
    .filter((t) => t && typeof t === 'object')
    .map((t, index) => {
      const normalized = normalizeTire(t, cachedBnaRates);
      let uniqueId = String(normalized.id || `tire-${index}-${Date.now()}`).trim();
      if (!uniqueId) {
        uniqueId = `tire-${index}-${Date.now()}`;
      }
      if (seenIds.has(uniqueId)) {
        let suffix = 2;
        while (seenIds.has(`${uniqueId}-${suffix}`)) {
          suffix++;
        }
        uniqueId = `${uniqueId}-${suffix}`;
      }
      seenIds.add(uniqueId);
      return uniqueId === normalized.id ? normalized : { ...normalized, id: uniqueId };
    });
};

export interface BrandBadgeInfo {
  bg: string;
  accent: string;
  highlight: string;
  border: string;
  name: string;
}

/**
 * Retorna los estilos y colores corporativos oficiales para cada marca de neumático.
 * Diseñado con alto contraste (WCAG AA) para lectura inmediata en tablas y listas.
 */
export const getBrandBadgeStyle = (brand: string): BrandBadgeInfo => {
  if (!brand || !brand.trim()) {
    return {
      bg: 'bg-[#27272a] text-[#e4e4e7] border-[#3f3f46]',
      accent: '#27272a',
      highlight: '#e4e4e7',
      border: '#3f3f46',
      name: '(Sin Marca)',
    };
  }

  const raw = brand.trim();
  const normalized = raw.toLowerCase();

  // 1. MICHELIN (Azul Marino Profundo + Amarillo Bibendum)
  if (normalized.includes('michelin')) {
    return {
      bg: 'bg-[#002f6c] text-[#facc15] border-[#1d4ed8]',
      accent: '#002f6c',
      highlight: '#facc15',
      border: '#1d4ed8',
      name: 'Michelin',
    };
  }

  // 2. BFGOODRICH (Rojo Racing Oscuro + Blanco)
  if (normalized.includes('bfgoodrich') || normalized === 'bfg') {
    return {
      bg: 'bg-[#b91c1c] text-white border-[#7f1d1d]',
      accent: '#b91c1c',
      highlight: '#ffffff',
      border: '#7f1d1d',
      name: 'BFGoodrich',
    };
  }

  // 3. PIRELLI (Rojo Pirelli Oficial + Amarillo F1)
  if (normalized.includes('pirelli')) {
    return {
      bg: 'bg-[#dc2626] text-[#fef08a] border-[#991b1b]',
      accent: '#dc2626',
      highlight: '#fef08a',
      border: '#991b1b',
      name: 'Pirelli',
    };
  }

  // 4. BRIDGESTONE (Negro Carbón + Detalle Rojo Bridgestone + Blanco)
  if (normalized.includes('bridgestone')) {
    return {
      bg: 'bg-[#18181b] text-white border-[#ef4444]',
      accent: '#18181b',
      highlight: '#ffffff',
      border: '#ef4444',
      name: 'Bridgestone',
    };
  }

  // 5. GOODYEAR (Azul Marino Wingfoot + Oro Goodyear)
  if (normalized.includes('goodyear') || normalized.includes('good year')) {
    return {
      bg: 'bg-[#0b2545] text-[#facc15] border-[#1e3a8a]',
      accent: '#0b2545',
      highlight: '#facc15',
      border: '#1e3a8a',
      name: 'Goodyear',
    };
  }

  // 6. CONTINENTAL (Naranja Continental + Negro Carbón)
  if (normalized.includes('continental')) {
    return {
      bg: 'bg-[#ea580c] text-[#09090b] border-[#c2410c]',
      accent: '#ea580c',
      highlight: '#09090b',
      border: '#c2410c',
      name: 'Continental',
    };
  }

  // 7. FATE / FATECARGO (Azul Real Industria Argentina + Blanco)
  if (normalized.includes('fate')) {
    return {
      bg: 'bg-[#1d4ed8] text-white border-[#3b82f6]',
      accent: '#1d4ed8',
      highlight: '#ffffff',
      border: '#3b82f6',
      name: raw.toUpperCase().includes('CARGO') ? 'Fatecargo' : 'Fate',
    };
  }

  // 8. FIRESTONE (Rojo Carmesí Firestone + Blanco)
  if (normalized.includes('firestone')) {
    return {
      bg: 'bg-[#9f1239] text-white border-[#881337]',
      accent: '#9f1239',
      highlight: '#ffffff',
      border: '#881337',
      name: 'Firestone',
    };
  }

  // 9. DUNLOP (Amarillo Motorsport Dunlop + Negro Puro)
  if (normalized.includes('dunlop')) {
    return {
      bg: 'bg-[#eab308] text-[#09090b] border-[#a16207]',
      accent: '#eab308',
      highlight: '#09090b',
      border: '#a16207',
      name: 'Dunlop',
    };
  }

  // 10. HANKOOK (Gris Asfalto Oscuro + Naranja Eléctrico Hankook)
  if (normalized.includes('hankook')) {
    return {
      bg: 'bg-[#1c1917] text-[#f97316] border-[#ea580c]',
      accent: '#1c1917',
      highlight: '#f97316',
      border: '#ea580c',
      name: 'Hankook',
    };
  }

  // 11. YOKOHAMA (Bordó Profundo + Blanco)
  if (normalized.includes('yokohama')) {
    return {
      bg: 'bg-[#881337] text-white border-[#9f1239]',
      accent: '#881337',
      highlight: '#ffffff',
      border: '#9f1239',
      name: 'Yokohama',
    };
  }

  // 12. KUMHO (Rojo Intenso Kumho + Blanco)
  if (normalized.includes('kumho')) {
    return {
      bg: 'bg-[#b91c1c] text-white border-[#ef4444]',
      accent: '#b91c1c',
      highlight: '#ffffff',
      border: '#ef4444',
      name: 'Kumho',
    };
  }

  // 13. ZMAX (Negro Grafito + Borde Rojo Racing + Blanco)
  if (normalized.includes('zmax')) {
    return {
      bg: 'bg-[#27272a] text-white border-[#dc2626]',
      accent: '#27272a',
      highlight: '#ffffff',
      border: '#dc2626',
      name: 'Zmax',
    };
  }

  // 14. ONYX (Pizarra Profunda + Cian / Celeste Eléctrico)
  if (normalized.includes('onyx')) {
    return {
      bg: 'bg-[#0f172a] text-[#38bdf8] border-[#0284c7]',
      accent: '#0f172a',
      highlight: '#38bdf8',
      border: '#0284c7',
      name: 'Onyx',
    };
  }

  // 15. PACE (Verde Esmeralda Bosque + Menta Brillante)
  if (normalized.includes('pace')) {
    return {
      bg: 'bg-[#064e3b] text-[#6ee7b7] border-[#059669]',
      accent: '#064e3b',
      highlight: '#6ee7b7',
      border: '#059669',
      name: 'Pace',
    };
  }

  // 16. FORTINR / FORTUNE (Índigo Profundo Cobalto + Azul Hielo)
  if (normalized.includes('fortinr') || normalized.includes('fortune')) {
    return {
      bg: 'bg-[#312e81] text-[#e0e7ff] border-[#4338ca]',
      accent: '#312e81',
      highlight: '#e0e7ff',
      border: '#4338ca',
      name: raw.toUpperCase().includes('FORTINR') ? 'Fortinr' : 'Fortune',
    };
  }

  // 17. COOPER (Azul Marino + Celeste Claro)
  if (normalized.includes('cooper')) {
    return {
      bg: 'bg-[#1e3a8a] text-[#bfdbfe] border-[#2563eb]',
      accent: '#1e3a8a',
      highlight: '#bfdbfe',
      border: '#2563eb',
      name: 'Cooper',
    };
  }

  // 18. MAXXIS (Naranja Terracota Oscuro + Blanco)
  if (normalized.includes('maxxis')) {
    return {
      bg: 'bg-[#c2410c] text-white border-[#9a3412]',
      accent: '#c2410c',
      highlight: '#ffffff',
      border: '#9a3412',
      name: 'Maxxis',
    };
  }

  // 19. TOYO (Azul Pacífico Toyo + Blanco)
  if (normalized.includes('toyo')) {
    return {
      bg: 'bg-[#0369a1] text-white border-[#0284c7]',
      accent: '#0369a1',
      highlight: '#ffffff',
      border: '#0284c7',
      name: 'Toyo',
    };
  }

  // 20. NEXEN (Violeta Imperial + Blanco/Lila)
  if (normalized.includes('nexen')) {
    return {
      bg: 'bg-[#581c87] text-[#f3e8ff] border-[#7e22ce]',
      accent: '#581c87',
      highlight: '#f3e8ff',
      border: '#7e22ce',
      name: 'Nexen',
    };
  }

  // 21. WESTLAKE (Rojo Granate + Blanco)
  if (normalized.includes('westlake')) {
    return {
      bg: 'bg-[#991b1b] text-white border-[#dc2626]',
      accent: '#991b1b',
      highlight: '#ffffff',
      border: '#dc2626',
      name: 'Westlake',
    };
  }

  // 22. TRIANGLE (Azul Zafiro + Amarillo Brillante)
  if (normalized.includes('triangle')) {
    return {
      bg: 'bg-[#1e40af] text-[#fde047] border-[#2563eb]',
      accent: '#1e40af',
      highlight: '#fde047',
      border: '#2563eb',
      name: 'Triangle',
    };
  }

  // 23. LINGLONG / LING LONG (Rojo Rubí + Blanco)
  if (normalized.includes('linglong') || normalized.includes('ling long')) {
    return {
      bg: 'bg-[#be123c] text-white border-[#e11d48]',
      accent: '#be123c',
      highlight: '#ffffff',
      border: '#e11d48',
      name: 'Linglong',
    };
  }

  // 24. SAILUN (Azul Océano + Celeste)
  if (normalized.includes('sailun')) {
    return {
      bg: 'bg-[#0284c7] text-white border-[#38bdf8]',
      accent: '#0284c7',
      highlight: '#ffffff',
      border: '#38bdf8',
      name: 'Sailun',
    };
  }

  // 25. FALKEN (Verde Azulado Petrolero + Menta Pálida)
  if (normalized.includes('falken')) {
    return {
      bg: 'bg-[#0f766e] text-[#ccfbf1] border-[#14b8a6]',
      accent: '#0f766e',
      highlight: '#ccfbf1',
      border: '#14b8a6',
      name: 'Falken',
    };
  }

  // 26. GENERAL TIRE (Rojo Oscuro + Blanco)
  if (normalized.includes('general')) {
    return {
      bg: 'bg-[#991b1b] text-white border-[#b91c1c]',
      accent: '#991b1b',
      highlight: '#ffffff',
      border: '#b91c1c',
      name: 'General',
    };
  }

  // 27. SUMITOMO (Azul Clásico + Blanco)
  if (normalized.includes('sumitomo')) {
    return {
      bg: 'bg-[#1e3a8a] text-white border-[#3b82f6]',
      accent: '#1e3a8a',
      highlight: '#ffffff',
      border: '#3b82f6',
      name: 'Sumitomo',
    };
  }

  // 28. KLEBER (Azul Francés + Naranja Cálido)
  if (normalized.includes('kleber')) {
    return {
      bg: 'bg-[#1e3a8a] text-[#fdba74] border-[#fb923c]',
      accent: '#1e3a8a',
      highlight: '#fdba74',
      border: '#fb923c',
      name: 'Kleber',
    };
  }

  // 29. ROADSTONE (Gris Plomo + Amarillo Suave)
  if (normalized.includes('roadstone')) {
    return {
      bg: 'bg-[#374151] text-[#fef08a] border-[#4b5563]',
      accent: '#374151',
      highlight: '#fef08a',
      border: '#4b5563',
      name: 'Roadstone',
    };
  }

  // Deterministic Fallback: para cualquier otra marca importada o desconocida
  const hash = Array.from(normalized).reduce((acc, char) => acc + char.charCodeAt(0), 0);
  const FALLBACK_PALETTES = [
    { bg: 'bg-[#18311a] text-[#86efac] border-[#225828]', accent: '#18311a', highlight: '#86efac', border: '#225828' },
    { bg: 'bg-[#1e293b] text-[#93c5fd] border-[#334155]', accent: '#1e293b', highlight: '#93c5fd', border: '#334155' },
    { bg: 'bg-[#311f38] text-[#f0abfc] border-[#532e60]', accent: '#311f38', highlight: '#f0abfc', border: '#532e60' },
    { bg: 'bg-[#382613] text-[#fcd34d] border-[#593d1f]', accent: '#382613', highlight: '#fcd34d', border: '#593d1f' },
    { bg: 'bg-[#163038] text-[#67e8f9] border-[#224c59]', accent: '#163038', highlight: '#67e8f9', border: '#224c59' },
    { bg: 'bg-[#36181e] text-[#fca5a5] border-[#5c2832]', accent: '#36181e', highlight: '#fca5a5', border: '#5c2832' },
    { bg: 'bg-[#27272a] text-[#e4e4e7] border-[#3f3f46]', accent: '#27272a', highlight: '#e4e4e7', border: '#3f3f46' },
  ];
  const chosen = FALLBACK_PALETTES[hash % FALLBACK_PALETTES.length];

  return {
    ...chosen,
    name: raw,
  };
};

/**
 * Retorna las clases de Tailwind completas para el badge de marca en listas y tablas
 */
export const getBrandBadgeClass = (brand: string): string => {
  return getBrandBadgeStyle(brand).bg;
};
