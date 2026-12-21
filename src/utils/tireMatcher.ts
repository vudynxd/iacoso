/**
 * Ultra-intelligent contextual tire matcher for automotive catalog & inventory management.
 * Accurately pairs tires across varying nomenclatures, punctuation, uppercase/lowercase,
 * special characters, word order, version suffixes (e.g. 4 vs 4+, KO2 vs All-Terrain KO2),
 * and multi-column or compound table structures.
 */

import type { Tire } from '../types.ts';

export interface DimensionSignature {
  raw: string;
  canonical: string; // e.g. "205/55 R16", "31X10.50 R15", "7.50 R16"
  key: string;       // e.g. "205_55_16", "31_10.50_15", "7.50_16"
  width: number;
  profile: number;
  rim: number;
  isCommercialC: boolean;
  loadIndex?: string;
  speedRating?: string;
}

export interface TireSignature {
  original: Tire;
  dimensionSig: DimensionSignature | null;
  canonicalBrand: string;
  normalizedModel: string;
  modelTokens: string[];
  cleanCode: string;
  combinedText: string;
}

export interface TireMatchResult {
  matchedTire: Tire | null;
  score: number; // 0 to 1
  matchReason: string;
  matchType:
    | 'exact_code'
    | 'exact_spec'
    | 'smart_alias'
    | 'single_brand_dim'
    | 'fuzzy_semantic'
    | 'none';
}

/**
 * Strips accents, punctuation, extra spaces, and lowercases text.
 */
export const cleanText = (str: any): string => {
  if (str == null) return '';
  return String(str)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
};

/**
 * Strips all non-alphanumeric characters for compact key comparisons.
 */
export const compactText = (str: any): string => {
  return cleanText(str).replace(/[^a-z0-9]/g, '');
};

// Known tire brand aliases dictionary
const BRAND_ALIASES: Record<string, string> = {
  michelin: 'Michelin',
  mich: 'Michelin',
  michellin: 'Michelin',
  pirelli: 'Pirelli',
  pir: 'Pirelli',
  pireli: 'Pirelli',
  bridgestone: 'Bridgestone',
  bridge: 'Bridgestone',
  bs: 'Bridgestone',
  goodyear: 'Goodyear',
  good_year: 'Goodyear',
  gy: 'Goodyear',
  continental: 'Continental',
  conti: 'Continental',
  firestone: 'Firestone',
  fs: 'Firestone',
  fate: 'Fate',
  fatecargo: 'Fate',
  fate_o: 'Fate',
  bfgoodrich: 'BFGoodrich',
  bf_goodrich: 'BFGoodrich',
  bfgoodrcich: 'BFGoodrich',
  bf_goodrcich: 'BFGoodrich',
  bfgoodric: 'BFGoodrich',
  goodrich: 'BFGoodrich',
  goodrcich: 'BFGoodrich',
  bfg: 'BFGoodrich',
  dunlop: 'Dunlop',
  hankook: 'Hankook',
  yokohama: 'Yokohama',
  yoko: 'Yokohama',
  kumho: 'Kumho',
  toyo: 'Toyo',
  nexen: 'Nexen',
  cooper: 'Cooper',
  maxxis: 'Maxxis',
  falken: 'Falken',
  zmax: 'Zmax',
  z_max: 'Zmax',
  fortune: 'Fortune',
  fortinr: 'Fortune',
  onyx: 'Onyx',
  onyx_tbr: 'Onyx',
  onyn: 'Onyx',
  onyn_tbr: 'Onyx',
  evergreen: 'Evergreen',
  ever_green: 'Evergreen',
  pace: 'Pace',
  triangle: 'Triangle',
  sailun: 'Sailun',
  gt_radial: 'GT Radial',
  gtradial: 'GT Radial',
  general_tire: 'General Tire',
  generaltire: 'General Tire',
  royal_black: 'Royal Black',
  royalblack: 'Royal Black',
  double_king: 'Double King',
  doubleking: 'Double King',
  goodride: 'Goodride',
  westlake: 'Westlake',
  linglong: 'Linglong',
  sunfull: 'Sunfull',
  hifly: 'Hifly',
  landsail: 'Landsail',
  chaoyang: 'Chaoyang',
  roadstone: 'Roadstone',
  roadmarch: 'Roadmarch',
  lanvigator: 'Lanvigator',
  windforce: 'Windforce',
  tracmax: 'Tracmax',
  habilead: 'Habilead',
  kapsen: 'Kapsen',
  tourador: 'Tourador',
  grenlander: 'Grenlander',
  greenlander: 'Grenlander',
  firemax: 'Firemax',
  comforser: 'Comforser',
  rapid: 'Rapid',
  aptany: 'Aptany',
  ovation: 'Ovation',
  wanli: 'Wanli',
  rotalla: 'Rotalla',
  petlas: 'Petlas',
  barum: 'Barum',
  semperit: 'Semperit',
  uniroyal: 'Uniroyal',
  viking: 'Viking',
  mitas: 'Mitas',
  trazano: 'Trazano',
  taurus: 'Taurus',
  riken: 'Riken',
  kormoran: 'Kormoran',
  kelly: 'Kelly',
  seiberling: 'Seiberling',
  dayton: 'Dayton',
  formula: 'Formula',
  warrior: 'Warrior',
  jinyu: 'Jinyu',
  altenzo: 'Altenzo',
  annaite: 'Annaite',
  antares: 'Antares',
  aoteli: 'Aoteli',
  armstrong: 'Armstrong',
  atlas: 'Atlas',
  atturo: 'Atturo',
  blacklion: 'Blacklion',
  boto: 'Boto',
  cachland: 'Cachland',
  crosswind: 'Crosswind',
  deestone: 'Deestone',
  duraturn: 'Duraturn',
  farroad: 'Farroad',
  fullrun: 'Fullrun',
  fronway: 'Fronway',
  greentrac: 'Greentrac',
  headway: 'Headway',
  hilo: 'Hilo',
  joyroad: 'Joyroad',
  landgolden: 'Landgolden',
  leao: 'Leao',
  marcher: 'Marcher',
  mileking: 'Mileking',
  nereus: 'Nereus',
  ogreen: 'OGreen',
  otani: 'Otani',
  powertrac: 'Powertrac',
  prinx: 'Prinx',
  roadcruza: 'Roadcruza',
  sunote: 'Sunote',
  terraking: 'Terraking',
  toledo: 'Toledo',
  tomket: 'Tomket',
  transmate: 'Transmate',
  zeetex: 'Zeetex',
  zeta: 'Zeta',
  bkt: 'BKT',
  advance: 'Advance',
  armour: 'Armour',
  carlisle: 'Carlisle',
  galaxy: 'Galaxy',
  titan: 'Titan',
  trelleborg: 'Trelleborg',
};

/**
 * Resolves a brand name to its canonical name.
 */
export const canonicalizeBrand = (rawBrand: string): string => {
  if (!rawBrand) return '';
  const clean = cleanText(rawBrand).replace(/[\s\.-]+/g, '_');
  if (BRAND_ALIASES[clean]) {
    return BRAND_ALIASES[clean];
  }
  const compact = compactText(rawBrand);
  for (const [alias, canonical] of Object.entries(BRAND_ALIASES)) {
    if (compact === alias.replace(/_/g, '') || compact.startsWith(alias.replace(/_/g, ''))) {
      return canonical;
    }
  }
  return rawBrand.trim().charAt(0).toUpperCase() + rawBrand.trim().slice(1);
};

/**
 * Extracts and canonicalizes dimension data from any tire text string.
 */
export const parseDimension = (
  rawDim: string,
  contextHint?: 'calle' | 'camion'
): DimensionSignature | null => {
  if (!rawDim) return null;
  const originalUpper = String(rawDim).trim().toUpperCase();
  // Normalize Argentine comma decimals inside measurements (22,5 -> 22.5, 17,5 -> 17.5, 7,50 -> 7.50)
  const commaFixed = originalUpper
    .replace(/\b(\d{1,2}),(50|5|00|25)\b/g, '$1.$2')
    .replace(/(\/\d{2}),5\b/g, '$1.5')
    .replace(/\s+/g, ' ')
    .trim();
  // Pre-clean: strip ply ratings (e.g. "8PR", "10 PR")
  const str = commaFixed.replace(/\b\d+\s*PR\b/gi, '').replace(/\s+/g, ' ').trim();

  // 1. High flotation (e.g. "31X10.50R15", "31 10.5 15", "33X12.50 R15", "35X12.50R17")
  const floatMatch = str.match(/(?:^|\b)(?:LT\s*)?([2-4]\d)\s*[X\*]\s*(\d{1,2}(?:\.\d{1,2})?)\s*(?:R)?\s*(\d{2})(?:\s*(C|XL|RF|LT))?\b/i);
  if (floatMatch) {
    const w = parseFloat(floatMatch[1]);
    const p = parseFloat(floatMatch[2]);
    const r = parseInt(floatMatch[3], 10);
    const pFormatted = p.toFixed(2).replace(/\.00$/, '.00');
    return {
      raw: floatMatch[0].trim(),
      canonical: `${w}X${pFormatted} R${r}`,
      key: `${w}_${pFormatted}_${r}`,
      width: w,
      profile: p,
      rim: r,
      isCommercialC: false,
    };
  }

  // 2. Metric format: width / profile [R|/] rim (e.g. "205/55R16", "215/75/22.5", "295/80R22.5")
  const metricMatch = str.match(
    /(?:^|[^0-9A-Z])(?:(?:LT|ST|P)\s*)?([1-3]\d{2})[\s\/\-\._]{1,2}(\d{2}(?:\.\d)?)\s*(?:ZR|R|-|\/)?\s*(\d{2}(?:\.5)?)\s*([A-Z]{0,3})(?=$|[^0-9A-Z])/i
  );
  if (metricMatch) {
    const w = parseInt(metricMatch[1], 10);
    const p = parseFloat(metricMatch[2]);
    const r = parseFloat(metricMatch[3]);
    const suffix = (metricMatch[4] || '').toUpperCase();
    const recognizedSuffix = /^(?:C|XL|RF|CXL|LT|SL|REINF)?$/i.test(suffix) ? suffix : '';
    const isCommercialC = recognizedSuffix.includes('C') || /\b\d{2}(?:\.5)?\s*C\b/i.test(str);

    const loadMatch = str.match(/\b(\d{2,3}(?:\/\d{2,3})?[A-Z])\b/i);
    const loadIndex = loadMatch ? loadMatch[1].toUpperCase() : undefined;

    const rStr = r % 1 === 0 ? `R${r}` : `R${r.toFixed(1)}`;
    const cStr = isCommercialC ? 'C' : '';

    const rawSlice = recognizedSuffix
      ? metricMatch[0].replace(/^[^0-9A-Z]+/, '').trim()
      : metricMatch[0].replace(/^[^0-9A-Z]+/, '').replace(new RegExp(`${suffix}$`, 'i'), '').trim();

    return {
      raw: rawSlice,
      canonical: `${w}/${p} ${rStr}${cStr}`.trim(),
      key: `${w}_${p}_${r}${cStr ? '_c' : ''}`,
      width: w,
      profile: p,
      rim: r,
      isCommercialC,
      loadIndex,
    };
  }

  // 2b. Metric format without profile (typically 80 profile, e.g. "175R14", "185R14C", "295/22.5")
  const metricNoProfileMatch = str.match(/(?:^|[^0-9A-Z])(?:(?:LT|ST|P)\s*)?([1-3]\d{2})\s*(?:ZR|R|\/|-)?\s*(\d{2}(?:\.5)?)\s*([A-Z]{0,3})(?=$|[^0-9A-Z])/i);
  if (metricNoProfileMatch && (!str.includes('/') || /\d{3}\/\d{2}(?:\.5)?/.test(str))) {
    const w = parseInt(metricNoProfileMatch[1], 10);
    const r = parseFloat(metricNoProfileMatch[2]);
    const suffix = (metricNoProfileMatch[3] || '').toUpperCase();
    if (w >= 145 && w <= 385 && r >= 12 && r <= 24.5) {
      const isCommercialC = suffix.includes('C') || /\bC\b/.test(str);
      const rStr = r % 1 === 0 ? `R${r}` : `R${r.toFixed(1)}`;
      return {
        raw: metricNoProfileMatch[0].replace(/^[^0-9A-Z]+/, '').trim(),
        canonical: `${w}/80 ${rStr}${isCommercialC ? 'C' : ''}`.trim(),
        key: `${w}_80_${r}${isCommercialC ? '_c' : ''}`,
        width: w,
        profile: 80,
        rim: r,
        isCommercialC,
      };
    }
  }

  // 3. Commercial numeric format (e.g. "7.50R16", "7.50 *16", "7.50-16", "11R22.5")
  const commMatch = str.match(/\b(\d{1,2}(?:\.\d{1,2})?)\s*(?:R|r|-|\*|x|X|\s)\s*(\d{2}(?:\.5)?)\b/i);
  if (commMatch) {
    const w = parseFloat(commMatch[1]);
    const r = parseFloat(commMatch[2]);
    if (w >= 6 && w < 20 && r >= 14 && r <= 24.5) {
      const rStr = r % 1 === 0 ? `R${r}` : `R${r.toFixed(1)}`;
      const wStr = w % 1 === 0 && w >= 10 ? String(w) : w.toFixed(2);
      return {
        raw: commMatch[0].trim(),
        canonical: `${wStr} ${rStr}`,
        key: `${wStr}_${r}`,
        width: w,
        profile: 80,
        rim: r,
        isCommercialC: true,
      };
    }
  }

  // 4. Shorthand truck width ("295", "275", "295 LISA", "275 TACO", "315")
  const truckShortMatch = str.match(/\b(275|295|315)\b(?:\s*(?:LISA|TACO|DIRECCION|TRACCION|ARRASTRE|MIXTA|TBR|X\s*MULTI))?/i);
  if (
    truckShortMatch &&
    (contextHint === 'camion' ||
      /\b(?:LISA|TACO|DIRECCION|TRACCION|ARRASTRE|MIXTA|TBR|X\s*MULTI)\b/i.test(str) ||
      /^(?:275|295|315)$/.test(str))
  ) {
    const w = parseInt(truckShortMatch[1], 10);
    return {
      raw: truckShortMatch[1],
      canonical: `${w}/80 R22.5`,
      key: `${w}_80_22.5`,
      width: w,
      profile: 80,
      rim: 22.5,
      isCommercialC: false,
    };
  }

  // 5. Relaxed 3-number pattern (e.g. "205 55 16" or "215 75 22.5")
  const threeNumMatch = str.match(/\b([1-3]\d{2})\D+(\d{2})\D+(\d{2}(?:\.5)?)\b/);
  if (threeNumMatch) {
    const w = parseInt(threeNumMatch[1], 10);
    const p = parseInt(threeNumMatch[2], 10);
    const r = parseFloat(threeNumMatch[3]);
    if (w >= 135 && w <= 395 && p >= 25 && p <= 85 && r >= 12 && r <= 24.5) {
      const rStr = r % 1 === 0 ? `R${r}` : `R${r.toFixed(1)}`;
      return {
        raw: threeNumMatch[0].trim(),
        canonical: `${w}/${p} ${rStr}`,
        key: `${w}_${p}_${r}`,
        width: w,
        profile: p,
        rim: r,
        isCommercialC: false,
      };
    }
  }

  return null;
};

/**
 * Normalizes model names by stripping noise words, dimension traces, and brand names.
 */
export const normalizeModelName = (rawModel: string, brand?: string): string => {
  if (!rawModel) return '';
  let m = cleanText(rawModel);

  // Remove brand name if present
  if (brand) {
    const bClean = cleanText(brand);
    m = m.replace(new RegExp(`\\b${bClean}\\b`, 'gi'), ' ');
  }

  // Remove ply ratings (e.g., 8pr, 10pr, etc.)
  m = m.replace(/\b\d+\s*pr\b/gi, ' ');

  // Remove noise keywords
  const noise = [
    'neumatico',
    'cubierta',
    'tire',
    'tires',
    'radial',
    'rad',
    'tubeless',
    'tl',
    'tt',
    'bw',
    'bsw',
    'owl',
    'rbl',
    'neu',
    'cub',
    'auto',
    'camioneta',
    'suv',
    'utilitario',
    'rodado',
    'medida',
    'unidad',
    'unidades',
    'carga',
    'pasajero',
    'reforzado',
    'reforzada',
    'rf',
    'xl',
    'ms',
    'm+s',
    'pr',
  ];
  for (const n of noise) {
    m = m.replace(new RegExp(`\\b${n}\\b`, 'gi'), ' ');
  }

  // Remove dimension patterns (e.g. 205/55R16, 205 55 16, R16)
  m = m.replace(/\b[1-3]\d{2}[\s\/\-_]\d{2}\s*(?:r|zr)?\s*\d{2}(?:\.5)?\b/gi, ' ');
  m = m.replace(/\br\d{2}\b/gi, ' ');
  m = m.replace(/\b\d{2,3}[a-z]\b/gi, ' '); // load/speed indices like 91V

  // Normalize common tire model variants
  m = m
    .replace(/\bprimacy\s*(?:4\+|4\s*\+|4\s*plus|iv|4)\b/gi, 'primacy 4+')
    .replace(/\bpilot\s*sport\s*(?:4\s*s|4s|4)\b/gi, 'pilot sport 4')
    .replace(/\benergy\s*xm2\s*(?:\+|plus)?\b/gi, 'energy xm2+')
    .replace(/\b(?:all\s*terrain|a\/t|at)\s*(?:t\/a)?\s*(?:ko\s*2|ko2|ko)\b/gi, 'all terrain ko2')
    .replace(/\b(?:mud\s*terrain|m\/t|mt)\s*(?:t\/a)?\s*(?:km\s*3|km3|km)\b/gi, 'mud terrain km3')
    .replace(/\bcinturato\s*p\s*7\b|\bp\s*7\s*cinturato\b|\bp7cint\b/gi, 'cinturato p7')
    .replace(/\bcinturato\s*p\s*1\b|\bp\s*1\b/gi, 'cinturato p1')
    .replace(/\bp\s*zero\b|\bpzero\b/gi, 'p zero')
    .replace(/\bscorpion\s*(?:atr|at\/r)\b/gi, 'scorpion atr')
    .replace(/\bscorpion\s*(?:at\+|at\s*plus|all\s*terrain\s*plus)\b/gi, 'scorpion at+')
    .replace(/\bturanza\s*(?:er\s*300|er300)\b/gi, 'turanza er300')
    .replace(/\bturanza\s*(?:t\s*005|t005)\b/gi, 'turanza t005')
    .replace(/\bdueler\s*(?:a\/t|at)?\s*(?:d\s*693|d693)\b/gi, 'dueler d693')
    .replace(/\bmaxisport\s*(?:2|ii)?\b/gi, 'maxisport 2')
    .replace(/\bwrangler\s*workhorse\b/gi, 'wrangler workhorse')
    .replace(/\bdestination\s*(?:a\/t|at)?\b/gi, 'destination at');

  return m.replace(/\s+/g, ' ').trim();
};

/**
 * Calculates token similarity (Dice / Jaccard + Substring) between two model strings.
 */
export function levenshteinDistance(a: string, b: string): number {
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;
  const matrix = [];
  for (let i = 0; i <= b.length; i++) {
    matrix[i] = [i];
  }
  for (let j = 0; j <= a.length; j++) {
    matrix[0][j] = j;
  }
  for (let i = 1; i <= b.length; i++) {
    for (let j = 1; j <= a.length; j++) {
      if (b.charAt(i - 1) === a.charAt(j - 1)) {
        matrix[i][j] = matrix[i - 1][j - 1];
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j - 1] + 1,
          Math.min(matrix[i][j - 1] + 1, matrix[i - 1][j] + 1)
        );
      }
    }
  }
  return matrix[b.length][a.length];
}

export const calculateModelSimilarity = (
  modelA: string,
  modelB: string,
  brandA?: string,
  brandB?: string
): number => {
  const normA = normalizeModelName(modelA, brandA);
  const normB = normalizeModelName(modelB, brandB);

  if (!normA && !normB) return 1.0;
  if (!normA || !normB) return 0.5; // Neutral if one side omitted model

  if (normA === normB) return 1.0;

  const compactA = compactText(normA);
  const compactB = compactText(normB);
  if (compactA === compactB) return 1.0;

  // Substring inclusion (e.g. "primacy 4" is inside "primacy 4+")
  if (compactA.includes(compactB) || compactB.includes(compactA)) {
    return 0.95;
  }

  // Levenshtein distance for typos (e.g. LANGEMA vs LANDGEMA)
  const distance = levenshteinDistance(compactA, compactB);
  const maxLength = Math.max(compactA.length, compactB.length);
  const similarity = 1 - distance / maxLength;
  
  if (similarity >= 0.85) {
      return similarity;
  }

  // Token overlap
  const tokensA = normA.split(/\s+/).filter((t) => t.length > 0);
  const tokensB = normB.split(/\s+/).filter((t) => t.length > 0);
  if (tokensA.length === 0 || tokensB.length === 0) return 0.5;

  let matchedTokens = 0;
  for (const tA of tokensA) {
    for (const tB of tokensB) {
      if (tA === tB || compactText(tA) === compactText(tB)) {
        matchedTokens++;
        break;
      } else if (
        (tA.length >= 3 && tB.includes(tA)) ||
        (tB.length >= 3 && tA.includes(tB))
      ) {
        matchedTokens += 0.85;
        break;
      }
    }
  }

  const tokenOverlap = (2 * matchedTokens) / (tokensA.length + tokensB.length);
  return Math.max(similarity, Math.min(1.0, tokenOverlap));
};

/**
 * Generates an analytical signature for a Tire object.
 */
export const generateTireSignature = (tire: Tire): TireSignature => {
  let dimSig = parseDimension(tire.dimensiones);

  // If dimensions field was empty or unparseable, search model and description
  if (!dimSig) {
    dimSig = parseDimension(tire.modelo) || parseDimension(tire.descripcion || '');
  }

  let brand = canonicalizeBrand(tire.marca);
  // If brand is empty, check if it is embedded in model or description
  if (!brand) {
    for (const [alias, canonical] of Object.entries(BRAND_ALIASES)) {
      const pattern = new RegExp(`\\b${alias.replace(/_/g, '[\\s_-]?')}\\b`, 'i');
      if (pattern.test(tire.modelo) || pattern.test(tire.descripcion || '')) {
        brand = canonical;
        break;
      }
    }
  }

  const normalizedModel = normalizeModelName(tire.modelo, brand);
  const modelTokens = normalizedModel.split(/\s+/).filter((t) => t.length > 0);
  const cleanCode = compactText(tire.codigo || '');

  const combinedText = cleanText(
    `${brand} ${tire.modelo} ${tire.dimensiones} ${tire.rodado} ${tire.codigo || ''} ${tire.descripcion || ''}`
  );

  return {
    original: tire,
    dimensionSig: dimSig,
    canonicalBrand: brand,
    normalizedModel,
    modelTokens,
    cleanCode,
    combinedText,
  };
};

/**
 * Checks if two brand names are compatible (identifying common typos or naming variations).
 */
export const areBrandsCompatible = (brandA: string, brandB: string): boolean => {
  const normA = compactText(brandA);
  const normB = compactText(brandB);
  if (!normA || !normB) return true; // One is empty, we consider them compatible

  if (normA === normB) return true;

  // Substring check (e.g. "nexentyre" contains "nexen")
  if (normA.includes(normB) || normB.includes(normA)) return true;

  // If one is a known brand and the other is a known brand, and they don't match, they are definitely incompatible!
  const knownA = canonicalizeBrand(brandA);
  const knownB = canonicalizeBrand(brandB);
  if (knownA !== brandA && knownB !== brandB && knownA !== knownB) {
    return false;
  }

  // Levenshtein distance for minor typos in brand name (e.g., "bridgeston" vs "bridgestone")
  const distance = levenshteinDistance(normA, normB);
  const maxLength = Math.max(normA.length, normB.length);
  if (maxLength > 0 && distance / maxLength <= 0.25) {
    return true;
  }

  return false;
};

/**
 * Core Intelligent Matcher:
 * Finds the best matching tire in an existing inventory catalog for an imported tire.
 */
export const findBestTireMatch = (
  importedTire: Tire,
  existingCatalog: Tire[]
): TireMatchResult => {
  if (!existingCatalog || existingCatalog.length === 0) {
    return {
      matchedTire: null,
      score: 0,
      matchReason: 'Inventario vacío',
      matchType: 'none',
    };
  }

  const impSig = generateTireSignature(importedTire);

  // 1. EXACT CODE / SKU MATCH (Highest priority)
  if (impSig.cleanCode && impSig.cleanCode.length >= 4) {
    for (const ext of existingCatalog) {
      const extCode = compactText(ext.codigo || '');
      if (extCode && extCode === impSig.cleanCode) {
        return {
          matchedTire: ext,
          score: 1.0,
          matchReason: `Código SKU exacto: ${ext.codigo}`,
          matchType: 'exact_code',
        };
      }
    }
  }

  // Pre-generate signatures for existing catalog
  const existingSigs = existingCatalog.map((t) => generateTireSignature(t));

  let bestMatch: Tire | null = null;
  let highestScore = 0;
  let bestReason = '';
  let bestType: TireMatchResult['matchType'] = 'none';

  for (const extSig of existingSigs) {
    let score = 0;
    let reason = '';
    let matchType: TireMatchResult['matchType'] = 'fuzzy_semantic';

    // ----------------------------------------------------
    // DIMENSION COMPARISON (Critical Anchor)
    // ----------------------------------------------------
    let dimScore = 0;
    if (impSig.dimensionSig && extSig.dimensionSig) {
      if (impSig.dimensionSig.key === extSig.dimensionSig.key) {
        dimScore = 1.0;
      } else if (
        impSig.dimensionSig.width === extSig.dimensionSig.width &&
        impSig.dimensionSig.profile === extSig.dimensionSig.profile &&
        impSig.dimensionSig.rim === extSig.dimensionSig.rim
      ) {
        dimScore = 0.98; // Identical width/profile/rim with minor commercial tag difference
      } else {
        // Dimensions strictly clash -> Impossible match for tires
        continue;
      }
    } else if (impSig.dimensionSig || extSig.dimensionSig) {
      // One has dimensions, other doesn't: check if dimension string is inside the other's text
      const targetDimKey = (impSig.dimensionSig || extSig.dimensionSig)?.key.replace(/_/g, '');
      const otherText = compactText(impSig.dimensionSig ? extSig.combinedText : impSig.combinedText);
      if (targetDimKey && otherText.includes(targetDimKey)) {
        dimScore = 0.85;
      } else {
        // Unmatched dimension
        dimScore = 0.2;
      }
    } else {
      // Both lack dimension: fallback to text
      dimScore = 0.5;
    }

    if (dimScore < 0.8) continue; // Skip if dimensions don't align!

    // ----------------------------------------------------
    // BRAND COMPARISON
    // ----------------------------------------------------
    let brandScore = 0;
    const b1 = impSig.canonicalBrand;
    const b2 = extSig.canonicalBrand;

    if (b1 && b2) {
      if (b1.toLowerCase() === b2.toLowerCase()) {
        brandScore = 1.0;
      } else if (areBrandsCompatible(b1, b2)) {
        brandScore = 0.90; // minor brand spelling / suffix differences
      } else {
        // Different brands in the same dimension (e.g. Michelin 205/55R16 vs Pirelli 205/55R16)
        // Must NOT match different brands!
        continue;
      }
    } else if (b1 || b2) {
      // One has brand, check if the other text contains that brand
      const knownB = cleanText(b1 || b2);
      const textToSearch = cleanText(b1 ? extSig.combinedText : impSig.combinedText);
      if (textToSearch.includes(knownB)) {
        brandScore = 0.95;
      } else {
        brandScore = 0.4;
      }
    } else {
      brandScore = 0.5;
    }

    // ----------------------------------------------------
    // MODEL & PATTERN SIMILARITY
    // ----------------------------------------------------
    const modelSim = calculateModelSimilarity(
      impSig.original.modelo,
      extSig.original.modelo,
      b1,
      b2
    );

    // Context disambiguation: Check if there is only 1 tire in existing catalog with this Brand + Dimension
    const countSameBrandAndDim = existingSigs.filter(
      (s) =>
        s.dimensionSig?.key === extSig.dimensionSig?.key &&
        s.canonicalBrand.toLowerCase() === extSig.canonicalBrand.toLowerCase()
    ).length;

    // Force manual confirmation if the brand and dimensions match but the models are clearly different.
    // We define different models as having a similarity < 0.80 (which rules out simple spelling/typing errors).
    if (dimScore >= 0.95 && brandScore >= 0.95 && modelSim < 0.80) {
      score = 0.70; // High enough to be suggested in the UI card, but below 0.75 auto-merge threshold
      reason = `Modelo distinto o similar (${impSig.original.modelo} vs ${extSig.original.modelo}), requiere confirmación manual`;
      matchType = 'fuzzy_semantic';
    } else if (countSameBrandAndDim === 1 && dimScore >= 0.95 && brandScore >= 0.95) {
      // If there's only one Michelin 205/55 R16 in inventory, even if model is slightly abbreviated (e.g. "P4" vs "Primacy 4+"), it's a solid match!
      if (modelSim >= 0.3) {
        score = 0.96;
        reason = `Medida (${extSig.dimensionSig?.canonical}) y Marca (${extSig.canonicalBrand}) únicas coincidentes`;
        matchType = 'single_brand_dim';
      } else {
        score = 0.4 * dimScore + 0.3 * brandScore + 0.3 * modelSim;
      }
    } else {
      // Multiple models in same brand and dimension (e.g. Primacy 4 vs Pilot Sport 4)
      score = 0.45 * dimScore + 0.35 * brandScore + 0.20 * modelSim;
      if (modelSim >= 0.9) {
        reason = `Medida, Marca y Modelo exactos (${extSig.original.marca} ${extSig.original.modelo})`;
        matchType = 'exact_spec';
      } else if (modelSim >= 0.7) {
        reason = `Similitud semántica de modelo (${impSig.original.modelo} ≈ ${extSig.original.modelo})`;
        matchType = 'smart_alias';
      } else {
        reason = `Coincidencia parcial (${Math.round(score * 100)}%)`;
        matchType = 'fuzzy_semantic';
      }
    }

    if (score > highestScore) {
      highestScore = score;
      bestMatch = extSig.original;
      bestReason = reason;
      bestType = matchType;
    }
  }

  // Threshold check: Minimum 50% confidence required to guarantee accurate stock addition/suggesting
  if (highestScore >= 0.50 && bestMatch) {
    return {
      matchedTire: bestMatch,
      score: highestScore,
      matchReason: bestReason,
      matchType: bestType,
    };
  }

  return {
    matchedTire: null,
    score: highestScore,
    matchReason: 'Sin coincidencia concluyente en inventario',
    matchType: 'none',
  };
};

/**
 * Applies intelligent matching across the entire batch of imported tires.
 */
export const isIdenticalModel = (modeloA: string, modeloB: string, marcaA?: string, marcaB?: string): boolean => {
  const normA = normalizeModelName(modeloA, marcaA);
  const normB = normalizeModelName(modeloB, marcaB);
  if (!normA || !normB) return false;
  return normA === normB || compactText(normA) === compactText(normB);
};

export const matchTiresBatch = (
  importedTires: Tire[],
  currentCatalog: Tire[]
): Array<{
  imported: Tire;
  matched: Tire | null;
  score: number;
  reason: string;
  matchType: TireMatchResult['matchType'];
}> => {
  return importedTires.map((imp) => {
    const result = findBestTireMatch(imp, currentCatalog);
    return {
      imported: imp,
      matched: result.matchedTire,
      score: result.score,
      reason: result.matchReason,
      matchType: result.matchType,
    };
  });
};
