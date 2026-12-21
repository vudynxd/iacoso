import { Tire } from '../types';

/**
 * Normalizes any tire dimension string into a standard canonical format.
 * Examples:
 *  - "215/65 R16", "215/65 R16C", "LT215/65R16 LRD TV", "215 65 16", "215/65/16", "215-65-16" -> "215/65 R16"
 *  - "235/55r15", "235/55 r15", "235/55/15", "235 55 r15", "235 55 15", "235-55-15" -> "235/55 R15"
 *  - "31x10.50r15", "31 10.5 15", "31x10.50 R15 LT" -> "31X10.50 R15"
 *  - "185r14c", "185 R14 C", "185/80 R14 C" -> "185 R14"
 */
export function canonicalizeDimensionString(raw: string): string {
  if (!raw) return '';
  const str = String(raw).trim().toUpperCase();

  // 1. High flotation e.g. 31X10.50 R15, 31x10.5 r15, 33x12.50 15, LT31X10.50R15
  const floatMatch = str.match(/(?:LT)?\s*([2-4]\d)\s*[X|x|\*]\s*(\d{1,2}(?:\.\d{1,2})?)\s*(?:R|r)?\s*(\d{2}(?:\.5)?)/i);
  if (floatMatch) {
    const w = floatMatch[1];
    const pNum = parseFloat(floatMatch[2]);
    const pStr = pNum.toFixed(2);
    const r = floatMatch[3];
    return `${w}X${pStr} R${r}`;
  }

  // 2. Metric format: 205/55 R16, 205 55 16, 205/55/16, 205-55-16, 205.55.16, 235/55/15, 235 55 r15, LT215/65R16 LRD TV, 215/65 R16C
  const metricMatch = str.match(/(?:LT|P)?\s*([1-3]\d{2})[\s\/\-\._]{1,2}(\d{2}(?:\.\d)?)\s*(?:ZR|VR|HR|TR|R|Z|r|\/|\-|\.|\s)?\s*(\d{2}(?:\.5)?)/i);
  if (metricMatch) {
    const w = metricMatch[1];
    const p = metricMatch[2];
    const r = metricMatch[3];
    return `${w}/${p} R${r}`;
  }

  // 3. Metric without profile e.g. 175R14, 185 R14 C, 185R14
  const metricNoProfile = str.match(/(?:LT|P)?\s*([1-3]\d{2})\s*(?:ZR|VR|HR|TR|R|r)?\s*(\d{2}(?:\.5)?)/i);
  if (metricNoProfile && !str.includes('/')) {
    const w = metricNoProfile[1];
    const r = metricNoProfile[2];
    return `${w} R${r}`;
  }

  return str.replace(/\s+/g, ' ').trim();
}

/**
 * Normalizes search text for dimension matching (strips non-alphanumeric).
 */
export function compactDimension(dim: string): string {
  return String(dim || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

export interface ConsolidatedDimension {
  canonical: string;
  compact: string;
  count: number;
}

/**
 * Extracts and consolidates all dimensions in the catalog as unique canonical suggestions.
 */
export function getConsolidatedDimensions(tires: Tire[]): ConsolidatedDimension[] {
  const map = new Map<string, number>();

  tires.forEach((t) => {
    if (!t.dimensiones) return;
    const canon = canonicalizeDimensionString(t.dimensiones);
    if (!canon) return;
    map.set(canon, (map.get(canon) || 0) + 1);
  });

  return Array.from(map.entries())
    .map(([canonical, count]) => ({
      canonical,
      compact: compactDimension(canonical),
      count,
    }))
    .sort((a, b) => b.count - a.count || a.canonical.localeCompare(b.canonical));
}

export interface ParsedTireDimension {
  raw: string;
  width?: string;
  profile?: string;
  rim?: string;
  isFlotation?: boolean;
}

/**
 * Parses structured components of a tire dimension (width, profile, rim).
 * Handles:
 *  - "205/55 R16", "205/50/17", "205 50 17", "205/55R16", "205-55-16"
 *  - "205/50", "205 50", "205/55", "205 55"
 *  - "xxx/50/xx", "/50/", "/50", "/55/", "/55"
 *  - "31X10.50 R15"
 *  - "175R14", "185 R14"
 */
export function parseTireDimension(raw: string): ParsedTireDimension {
  if (!raw) return { raw: '' };
  const str = String(raw).trim().toUpperCase();

  // 1. High flotation e.g. 31X10.50 R15
  const floatMatch = str.match(/(?:LT)?\s*([2-4]\d)\s*[X|x|\*]\s*(\d{1,2}(?:\.\d{1,2})?)\s*(?:R|r)?\s*(\d{2}(?:\.5)?)/i);
  if (floatMatch) {
    return {
      raw: str,
      width: floatMatch[1],
      profile: floatMatch[2],
      rim: floatMatch[3],
      isFlotation: true,
    };
  }

  // 2. Metric with profile and rim: 205/55 R16, 205/50/17, 205 50 17, 205/50ZR17, 205/50VR17
  const metricFull = str.match(/(?:LT|P)?\s*([1-3]\d{2})[\s\/\-\._]{1,2}(\d{2}(?:\.\d)?)\s*(?:ZR|VR|HR|TR|R|Z|r|\/|\-|\.|\s)?\s*(\d{2}(?:\.5)?)/i);
  if (metricFull) {
    return {
      raw: str,
      width: metricFull[1],
      profile: metricFull[2],
      rim: metricFull[3],
      isFlotation: false,
    };
  }

  // 3. Metric with profile only (no rim): 205/50, 205 50, 205/55, 205 55
  const metricPartial = str.match(/(?:LT|P)?\s*([1-3]\d{2})[\s\/\-\._]{1,2}(\d{2}(?:\.\d)?)/i);
  if (metricPartial) {
    return {
      raw: str,
      width: metricPartial[1],
      profile: metricPartial[2],
      isFlotation: false,
    };
  }

  // 4. Pattern with placeholder: xxx/50/xx, xxx/50, xxx/55/xx, xxx/55, xx/50/xx, */50/*
  const placeholderMatch = str.match(/(?:XXX|XX|X|\?|\*|N\/A)[\s\/\-\._](\d{2}(?:\.\d)?)(?:[\s\/\-\._](?:XXX|XX|X|\?|\*|R?\d{2}))?/i);
  if (placeholderMatch) {
    const rimMatch = str.match(/(?:XXX|XX|X|\?|\*)[\s\/\-\._]\d{2}(?:\.\d)?[\s\/\-\._]R?(\d{2}(?:\.5)?)/i);
    return {
      raw: str,
      profile: placeholderMatch[1],
      rim: rimMatch ? rimMatch[1] : undefined,
      isFlotation: false,
    };
  }

  // 5. Slash profile only: /50, /55, /50/, /55/, 50/, 55/
  const profileOnly = str.match(/(?:^|[\/\s\-])(\d{2})(?:[\/\s\-]|$)/);
  if (profileOnly && ['30', '35', '40', '45', '50', '55', '60', '65', '70', '75', '80', '85'].includes(profileOnly[1])) {
    return {
      raw: str,
      profile: profileOnly[1],
      isFlotation: false,
    };
  }

  // 6. Metric without profile: 175R14, 185 R14
  const metricNoProfile = str.match(/(?:LT|P)?\s*([1-3]\d{2})\s*(?:ZR|VR|HR|TR|R|r)\s*(\d{2}(?:\.5)?)/i);
  if (metricNoProfile) {
    return {
      raw: str,
      width: metricNoProfile[1],
      rim: metricNoProfile[2],
      isFlotation: false,
    };
  }

  return { raw: str };
}

/**
 * Searches consolidated dimensions that match a given user query.
 * Strictly separates different profiles (e.g. /50 vs /55).
 */
export function findMatchingDimensions(
  query: string,
  consolidatedDims: ConsolidatedDimension[]
): ConsolidatedDimension[] {
  const qClean = query.trim().toUpperCase();
  if (!qClean) return [];

  const parsedQ = parseTireDimension(qClean);

  return consolidatedDims.filter((item) => {
    const parsedItem = parseTireDimension(item.canonical);

    // 1. Structured query with width and profile (e.g. 205/50, 205/55, 205/50/17)
    if (parsedQ.width && parsedQ.profile) {
      if (parsedItem.width !== parsedQ.width) return false;
      if (parsedItem.profile !== parsedQ.profile) return false;
      if (parsedQ.rim && parsedItem.rim !== parsedQ.rim) return false;
      return true;
    }

    // 2. Structured query with profile only (e.g. xxx/50/xx, /50, /55)
    if (parsedQ.profile && !parsedQ.width) {
      if (parsedItem.profile !== parsedQ.profile) return false;
      if (parsedQ.rim && parsedItem.rim !== parsedQ.rim) return false;
      return true;
    }

    // 3. Exact canonical or compact match
    const qCanon = canonicalizeDimensionString(qClean);
    const qCompact = compactDimension(qClean);
    if (item.canonical === qCanon || item.compact === qCompact) return true;

    // 4. Long compact match (full dimension string without delimiters, >= 6 chars)
    if (qCompact.length >= 6 && item.compact.includes(qCompact)) return true;

    // 5. Discrete token match: each token must match its proper component
    const qTokens = qClean.split(/[\s\/\-\._]+/).filter(Boolean);
    if (qTokens.length > 0) {
      return qTokens.every((tok) => {
        // 2-digit token: MUST match profile or rim exactly, NEVER substring of compact
        if (/^\d{2}$/.test(tok)) {
          return parsedItem.profile === tok || parsedItem.rim === tok;
        }
        // 3-digit token: MUST match width
        if (/^\d{3}$/.test(tok)) {
          return parsedItem.width === tok;
        }
        // R-prefixed rim (e.g. R16, R17)
        if (/^R\d{2}/i.test(tok)) {
          const rNum = tok.replace(/R/i, '');
          return parsedItem.rim === rNum;
        }
        // General text token
        return item.canonical.includes(tok);
      });
    }

    return false;
  }).slice(0, 8); // Top 8 suggestions
}
