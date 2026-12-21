/**
 * Smart contextual search and filtering utilities for automotive tire catalog.
 * Handles flexible matching for tire sizes, brands, models, and numbers:
 * e.g., "205 55 16", "205/55R16", "205 55", "fate 205", "r16 205 55",
 * ignoring accents, punctuation differences, spaces, and token order.
 */

import { Tire } from '../types';
import { parseTireDimension } from './dimensionUtils';

/**
 * Strips accents and diacritics, converts to lowercase, and normalizes spaces.
 */
export const normalizeSearchText = (str: string): string => {
  if (!str) return '';
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/(\d),(\d)/g, '$1.$2')
    .toLowerCase()
    .trim();
};

/**
 * Strips all non-alphanumeric characters for compact comparisons
 * (e.g. "205/55R16" -> "20555r16", "31X10.50R15" -> "31x1050r15").
 */
export const compactSearchText = (str: string): string => {
  return normalizeSearchText(str).replace(/[^a-z0-9]/g, '');
};

/**
 * Splits a search query into meaningful tokens (words/numbers).
 * Splitting on whitespace and common delimiters like slash or dash,
 * while preserving compound tokens when useful.
 */
export const extractSearchTokens = (query: string): string[] => {
  const norm = normalizeSearchText(query);
  if (!norm) return [];

  // Split on spaces, commas, slashes, dashes, dots (except within numbers like 10.5 or 7.50)
  const tokens = norm
    .split(/[\s,/_\\-]+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 0 && t !== 'xxx' && t !== 'xx' && t !== 'x');

  return tokens;
};

/**
 * Contextual match for a single text value (e.g. inside ExcelColumnFilter).
 * Returns true if all tokens of the search query are represented in the target text.
 * Strictly separates different tire profiles (e.g. 50 vs 55).
 */
export const contextualTextMatch = (target: string, query: string): boolean => {
  if (!query || !query.trim()) return true;
  if (!target && target !== '0') return false;

  const parsedQ = parseTireDimension(query);
  const parsedTarget = parseTireDimension(target);

  // If query is dimension-structured, strictly match components
  if (parsedQ.profile) {
    if (parsedQ.width && parsedTarget.width && parsedTarget.width !== parsedQ.width) {
      return false;
    }
    if (parsedTarget.profile && parsedTarget.profile !== parsedQ.profile) {
      return false;
    }
    if (parsedQ.rim && parsedTarget.rim && parsedTarget.rim !== parsedQ.rim) {
      return false;
    }
  }

  const normTarget = normalizeSearchText(target);
  const compactTarget = compactSearchText(target);
  const normQuery = normalizeSearchText(query);

  // Quick direct substring check
  if (normTarget.includes(normQuery)) {
    return true;
  }

  // Token-based matching: ALL tokens in the query must match something in the target
  const tokens = extractSearchTokens(query);
  if (tokens.length === 0) return true;

  return tokens.every((token) => {
    // 2-digit number (aspect ratio / rim): must match discrete profile or rim
    if (/^\d{2}$/.test(token)) {
      if (parsedTarget.profile === token || parsedTarget.rim === token) return true;
      if (normTarget.includes(`r${token}`) || normTarget.includes(`/${token}`)) return true;
      return false;
    }

    // Direct token in normalized target
    if (normTarget.includes(token)) return true;

    // Compact token in compact target (only for tokens >= 4 characters to prevent fake boundaries like 205 + 50 = 55)
    const compactToken = compactSearchText(token);
    if (compactToken && compactToken.length >= 4 && compactTarget.includes(compactToken)) return true;

    // Handle "r" prefix variations
    if (/^r\d{2}$/.test(token) && parsedTarget.rim === token.slice(1)) {
      return true;
    }

    return false;
  });
};

/**
 * Contextual match for a Tire object against a multi-term global search query.
 * Strictly distinguishes different tire profiles (e.g. xxx/50/xx vs xxx/55/xx).
 */
export const contextualTireMatch = (tire: Tire, query: string): boolean => {
  if (!query || !query.trim()) return true;

  const trimmedQuery = query.trim();
  const parsedQ = parseTireDimension(trimmedQuery);
  const parsedTire = parseTireDimension(tire.dimensiones);

  // 1. STRICT DIMENSION COMPONENT MATCHING
  // If query specifies width + profile (e.g. "205/50", "205 50", "205/50/17")
  if (parsedQ.width && parsedQ.profile) {
    if (parsedTire.width !== parsedQ.width) return false;
    if (parsedTire.profile !== parsedQ.profile) return false; // 50 will NEVER match 55!
    if (parsedQ.rim && parsedTire.rim !== parsedQ.rim) return false;
  } else if (parsedQ.profile && !parsedQ.width) {
    // If query specifies profile only (e.g. "xxx/50/xx", "/50/", "/50", "/55")
    if (parsedTire.profile !== parsedQ.profile) return false; // 50 will NEVER match 55!
    if (parsedQ.rim && parsedTire.rim !== parsedQ.rim) return false;
  }

  const tokens = extractSearchTokens(query);
  if (tokens.length === 0) return true;

  // Build searchable target string of DESCRIPTIVE attributes (excluding prices to avoid 50 matching 295000)
  const marca = normalizeSearchText(tire.marca);
  const modelo = normalizeSearchText(tire.modelo);
  const dimensiones = normalizeSearchText(tire.dimensiones);
  const compactDim = compactSearchText(tire.dimensiones);
  const rodado = normalizeSearchText(tire.rodado);
  const categoria = normalizeSearchText(tire.categoria);
  const segmento = normalizeSearchText(tire.segmento || '');
  const indice = normalizeSearchText(tire.indice || '');
  const codigo = normalizeSearchText(tire.codigo || '');
  const tecno = normalizeSearchText(tire.extendedPrices?.tecno || '');
  const traccion = normalizeSearchText(tire.extendedPrices?.traccion || '');
  const origen = normalizeSearchText(tire.origen || '');

  const descriptive = `${marca} ${modelo} ${dimensiones} ${rodado} ${categoria} ${segmento} ${indice} ${codigo} ${tecno} ${traccion} ${origen}`;
  const compactDescriptive = `${compactSearchText(marca)}${compactSearchText(modelo)}${compactDim}${rodado}`;

  const compactQuery = compactSearchText(query);
  // Full compact query match ONLY if long enough (>= 6 chars, e.g. "2055516", "pirellip7")
  if (compactQuery.length >= 6 && compactDescriptive.includes(compactQuery)) {
    return true;
  }

  // Every token must match somewhere in this tire's data
  return tokens.every((token) => {
    // 2-digit number (e.g. 50, 55, 60, 15, 16, 17):
    // MUST match discrete profile or rim, NEVER arbitrary substrings in compact or prices
    if (/^\d{2}$/.test(token)) {
      if (parsedTire.profile === token) return true;
      if (parsedTire.rim === token || rodado === token || rodado === `r${token}`) return true;
      return false;
    }

    // 3-digit number (e.g. 175, 195, 205, 225): must match width or code
    if (/^\d{3}$/.test(token)) {
      if (parsedTire.width === token) return true;
      if (codigo.includes(token)) return true;
      return false;
    }

    // Direct match in descriptive text
    if (descriptive.includes(token)) return true;

    // Compact token match in dimension (only for tokens >= 4 characters to prevent boundary bleed)
    const compactToken = compactSearchText(token);
    if (compactToken && compactToken.length >= 4 && compactDim.includes(compactToken)) {
      return true;
    }

    // R-prefixed rim (e.g. "R16", "R17")
    if (/^r\d{2}$/.test(token)) {
      const num = token.slice(1);
      if (parsedTire.rim === num || rodado === num || rodado === token) {
        return true;
      }
    }

    // Exact price match only if token explicitly indicates currency or large number (>= 10000)
    if (/^\d{5,}$/.test(token)) {
      if (
        String(tire.precioContado) === token ||
        String(tire.precioCuota4) === token ||
        String(tire.precioCuota20) === token
      ) {
        return true;
      }
    }

    return false;
  });
};
