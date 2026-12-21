export interface CalibrationOffsets {
  offsetX: number; // in mm (-15 to +15)
  offsetY: number; // in mm (-15 to +15)
}

export interface ElementLayoutConfig {
  name: string;
  x: number; // in mm
  y: number; // in mm
  width: number; // in mm
  fontSize: number; // in pt
}

export interface A5PrintPreferences {
  printWithBackground: boolean;
  showGuideByDefault: boolean;
}

export const A5_LOCAL_STORAGE_KEY = 'cotta_a5_calibration_offsets_v9';
export const A5_CUSTOM_ELEMENTS_STORAGE_KEY = 'cotta_a5_elements_custom_v9';
export const A5_PREFERENCES_KEY = 'cotta_a5_preferences_v9';

// Legacy keys for seamless migration of physical printer calibration
const LEGACY_A5_LOCAL_STORAGE_KEY = 'cotta_a5_calibration_offsets_v8';
const LEGACY_A5_PREFERENCES_KEY = 'cotta_a5_preferences_v8';

export const DEFAULT_A5_PREFERENCES: A5PrintPreferences = {
  printWithBackground: false,
  showGuideByDefault: false,
};

// Factory calibrated defaults from user calibrated scan (in mm and pt)
// Sized to comfortably fill the 8.6mm ruled line (renglón) with high-legibility bold body typography
export const DEFAULT_ELEMENTS: Record<string, ElementLayoutConfig> = {
  nro: { name: 'N° Presupuesto', x: 58.0, y: 20.5, width: 26.0, fontSize: 11.5 },
  day: { name: 'Fecha - Día', x: 88.0, y: 21.0, width: 16.0, fontSize: 12.5 },
  month: { name: 'Fecha - Mes', x: 105.0, y: 21.0, width: 16.0, fontSize: 12.5 },
  year: { name: 'Fecha - Año', x: 121.5, y: 21.0, width: 18.0, fontSize: 12.5 },
  dateInline: { name: 'Fecha y N° (Modo Línea)', x: 58.0, y: 19.5, width: 30.0, fontSize: 11.5 },
  sres: { name: 'Sres (Cliente)', x: 24.0, y: 30.0, width: 117.0, fontSize: 12.5 },
  empresa: { name: 'Empresa / Vehículo', x: 32.5, y: 40.2, width: 108.5, fontSize: 12.0 },
  cel: { name: 'Celular', x: 22.0, y: 47.8, width: 34.0, fontSize: 12.0 },
  localidad: { name: 'Localidad', x: 77.0, y: 47.0, width: 64.0, fontSize: 12.0 },
  // Ruled lines 0 to 12 (occupying the ~8.6mm physical ruled rows with 12.0 - 13.0 pt font size)
  'line-0': { name: 'Línea 1 (Producto 1)', x: 31.0, y: 55.0, width: 108.5, fontSize: 12.5 },
  'line-1': { name: 'Línea 2 (Subtotal Contado)', x: 8.8, y: 63.8, width: 130.5, fontSize: 12.0 },
  'line-2': { name: 'Línea 3 (Bco Pampa 4 cuotas)', x: 8.8, y: 72.4, width: 130.5, fontSize: 12.0 },
  'line-3': { name: 'Línea 4 (Bco Pampa 20 cuotas)', x: 8.8, y: 81.1, width: 130.5, fontSize: 12.0 },
  'line-4': { name: 'Línea 5 (Producto 2)', x: 8.8, y: 89.4, width: 130.5, fontSize: 12.5 },
  'line-5': { name: 'Línea 6 (Subtotal Contado 2)', x: 8.8, y: 98.2, width: 130.5, fontSize: 12.0 },
  'line-6': { name: 'Línea 7 (Bco Pampa 4 cuotas)', x: 8.8, y: 106.8, width: 130.5, fontSize: 12.0 },
  'line-7': { name: 'Línea 8 (Bco Pampa 20 cuotas)', x: 8.8, y: 115.5, width: 130.5, fontSize: 12.0 },
  'line-8': { name: 'Línea 9 (Total General)', x: 8.8, y: 123.9, width: 130.5, fontSize: 13.0 },
  'line-9': { name: 'Línea 10', x: 8.8, y: 132.5, width: 130.5, fontSize: 12.0 },
  'line-10': { name: 'Línea 11', x: 8.8, y: 141.1, width: 130.5, fontSize: 12.0 },
  'line-11': { name: 'Línea 12', x: 8.8, y: 149.7, width: 130.5, fontSize: 12.0 },
  'line-12': { name: 'Línea 13', x: 8.8, y: 158.3, width: 130.5, fontSize: 12.0 },
  validezPresupuesto: { name: 'Validez Presupuesto (Der.)', x: 53.0, y: 142.0, width: 88.0, fontSize: 11.0 },
  condiciones: { name: 'Condiciones de Venta', x: 79.4, y: 150.2, width: 62.0, fontSize: 11.0 },
};

export const getStoredA5Offsets = (): CalibrationOffsets => {
  try {
    const saved = localStorage.getItem(A5_LOCAL_STORAGE_KEY) || localStorage.getItem(LEGACY_A5_LOCAL_STORAGE_KEY);
    if (saved) return JSON.parse(saved);
  } catch {
    // ignore
  }
  return { offsetX: 0, offsetY: 0 };
};

export const saveStoredA5Offsets = (offsets: CalibrationOffsets) => {
  try {
    localStorage.setItem(A5_LOCAL_STORAGE_KEY, JSON.stringify(offsets));
  } catch {
    // ignore
  }
};

export const getStoredA5CustomElements = (): Record<string, Partial<ElementLayoutConfig>> => {
  try {
    const saved = localStorage.getItem(A5_CUSTOM_ELEMENTS_STORAGE_KEY);
    if (saved) return JSON.parse(saved);
  } catch {
    // ignore
  }
  return {};
};

export const saveStoredA5CustomElements = (elements: Record<string, Partial<ElementLayoutConfig>>) => {
  try {
    localStorage.setItem(A5_CUSTOM_ELEMENTS_STORAGE_KEY, JSON.stringify(elements));
  } catch {
    // ignore
  }
};

export const getStoredA5Preferences = (): A5PrintPreferences => {
  try {
    const saved = localStorage.getItem(A5_PREFERENCES_KEY) || localStorage.getItem(LEGACY_A5_PREFERENCES_KEY);
    if (saved) return { ...DEFAULT_A5_PREFERENCES, ...JSON.parse(saved) };
  } catch {
    // ignore
  }
  return DEFAULT_A5_PREFERENCES;
};

export const saveStoredA5Preferences = (prefs: Partial<A5PrintPreferences>) => {
  try {
    const current = getStoredA5Preferences();
    localStorage.setItem(A5_PREFERENCES_KEY, JSON.stringify({ ...current, ...prefs }));
  } catch {
    // ignore
  }
};
