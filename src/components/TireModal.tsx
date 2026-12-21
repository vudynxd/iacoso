import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  Save,
  Disc3,
  Calculator,
  Trash2,
  Plus,
  Minus,
  AlertCircle,
  Banknote,
  Building2,
  CalendarClock,
  ClipboardCheck,
  Eraser,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { ExtendedPaymentPrices, Tire, TireSegment, VehicleCategory } from '../types';
import {
  formatCurrency,
  calculateAllPaymentPrices,
  calculateInstallments,
  getBrandBadgeClass,
} from '../utils/formatters';
import { getCommercialConfig } from '../utils/commercialConfig';
import { inferTireSegment, getSegmentLabel } from '../utils/tireSegment';

interface TireModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (tire: Partial<Tire>) => void;
  onDelete?: (id: string) => void;
  initialData?: Tire | null;
  existingBrands?: string[];
  defaultSegment?: TireSegment;
}

type ModalTab = 'ficha' | 'bancos' | 'cheques' | 'resumen';

const BNA_TERMS = [3, 6, 9, 12, 15, 18, 20] as const;

const CORE_CHEQUE_KEYS = [
  { key: '0/30', label: 'Cheque 30 días (0/30)' },
  { key: '0/60', label: 'Cheque 60 días (0/60)' },
  { key: '0/90', label: 'Cheque 90 días (0/90)' },
  { key: '0/120', label: 'Cheque 120 días (0/120)' },
] as const;

const EXTENDED_CHEQUE_KEYS = [
  { key: '15/30', label: '15/30 días' },
  { key: '0/150', label: '0/150 días' },
  { key: '0/180', label: '0/180 días' },
  { key: '0/210', label: '0/210 días' },
  { key: '0/240', label: '0/240 días' },
  { key: '0/270', label: '0/270 días' },
  { key: '0/300', label: '0/300 días' },
] as const;

const KNOWN_STANDARD_CHEQUE_KEYS = new Set<string>([
  ...CORE_CHEQUE_KEYS.map((c) => c.key),
  ...EXTENDED_CHEQUE_KEYS.map((c) => c.key),
]);

const BASE_RODADOS = [
  'R12',
  'R13',
  'R14',
  'R15',
  'R16',
  'R17',
  'R17.5',
  'R18',
  'R19',
  'R19.5',
  'R20',
  'R21',
  'R22',
  'R22.5',
  'R24',
  'R24.5',
];

const SUGGESTED_BRANDS = [
  'Michelin',
  'BFGoodrich',
  'Pirelli',
  'Bridgestone',
  'Goodyear',
  'Continental',
  'Fate',
  'Fatecargo',
  'Firestone',
  'Dunlop',
  'Hankook',
  'Yokohama',
  'Onyx',
  'Zmax',
  'Fortune',
  'Evergreen',
];

/**
 * Flexible price parser handling plain integers (150000),
 * Argentine thousands dots (150.000), or decimals (150000.50 or 150.000,50)
 */
const parseCustomPrice = (val: string): number => {
  if (!val) return 0;
  const cleaned = val.trim().replace(/[$ ]/g, '');
  if (!cleaned) return 0;

  if (/^\d{1,3}(\.\d{3})+$/.test(cleaned)) {
    return parseFloat(cleaned.replace(/\./g, '')) || 0;
  }
  if (/^\d{1,3}(\.\d{3})+,\d+$/.test(cleaned)) {
    return parseFloat(cleaned.replace(/\./g, '').replace(',', '.')) || 0;
  }
  if (/^\d+,\d+$/.test(cleaned)) {
    return parseFloat(cleaned.replace(',', '.')) || 0;
  }
  if (/^\d{1,3}(,\d{3})+$/.test(cleaned)) {
    return parseFloat(cleaned.replace(/,/g, '')) || 0;
  }
  const parsed = parseFloat(cleaned);
  return isNaN(parsed) ? 0 : Math.max(0, parsed);
};

const toPriceStr = (val?: number | null): string => {
  if (!val || val <= 0) return '';
  return String(Math.round(val));
};

const extractRodadoFromDimensions = (dim: string): string | null => {
  const clean = dim.trim().toUpperCase();
  if (!clean) return null;
  const rMatch = clean.match(/R\s?(\d{2}(?:[.,]5)?)/i);
  if (rMatch) return `R${rMatch[1].replace(',', '.')}`;
  const slashMatch = clean.match(/\/\s*(17\.5|19\.5|22\.5|24\.5|22,5|24,5)\b/);
  if (slashMatch) return `R${slashMatch[1].replace(',', '.')}`;
  if (/7[.,]50\s*[*xX\-R]?\s*16\b/.test(clean)) return 'R16';
  return null;
};

export const TireModal: React.FC<TireModalProps> = ({
  isOpen,
  onClose,
  onSave,
  onDelete,
  initialData,
  existingBrands = [],
  defaultSegment = 'calle',
}) => {
  const [activeTab, setActiveTab] = useState<ModalTab>('ficha');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  // Clasificación y ficha principal
  const [segmento, setSegmento] = useState<TireSegment>(defaultSegment);
  const [segmentManuallySet, setSegmentManuallySet] = useState(false);
  const [categoria, setCategoria] = useState<VehicleCategory>(
    defaultSegment === 'camion' ? 'Camión' : 'Auto'
  );
  const [marca, setMarca] = useState('');
  const [modelo, setModelo] = useState('');
  const [dimensiones, setDimensiones] = useState('');
  const [rodado, setRodado] = useState(defaultSegment === 'camion' ? 'R22.5' : 'R16');
  const [indice, setIndice] = useState('');
  const [codigo, setCodigo] = useState('');
  const [tecno, setTecno] = useState('');
  const [traccion, setTraccion] = useState('');
  const [origen, setOrigen] = useState('');
  const [descripcion, setDescripcion] = useState('');

  // Stock por sucursal
  const [stockLocalStr, setStockLocalStr] = useState('');
  const [stockSantaRosaStr, setStockSantaRosaStr] = useState('');
  const [stockAmericaStr, setStockAmericaStr] = useState('');

  // Precios base
  const [precioContadoStr, setPrecioContadoStr] = useState('');
  const [precioMayoristaStr, setPrecioMayoristaStr] = useState('');
  const [precioReferenciaIvaStr, setPrecioReferenciaIvaStr] = useState('');

  // Banco Pampa (cuota + total exacto)
  const [pampa4CuotaStr, setPampa4CuotaStr] = useState('');
  const [pampa4TotalStr, setPampa4TotalStr] = useState('');
  const [pampa20CuotaStr, setPampa20CuotaStr] = useState('');
  const [pampa20TotalStr, setPampa20TotalStr] = useState('');

  // Banco Nación (3..20 cuotas, cuota + total exacto)
  const [bnaCuotaStrs, setBnaCuotaStrs] = useState<Record<number, string>>({});
  const [bnaTotalStrs, setBnaTotalStrs] = useState<Record<number, string>>({});

  // Menonita 1 & 2
  const [menonita1Str, setMenonita1Str] = useState('');
  const [menonita2Str, setMenonita2Str] = useState('');

  // Cheques estándar, extendidos y custom
  const [chequeStrs, setChequeStrs] = useState<Record<string, string>>({});
  const [showExtendedCheques, setShowExtendedCheques] = useState(false);

  // Alternativo camión (10 y 12 pagos/valores)
  const [cheque10TotalStr, setCheque10TotalStr] = useState('');
  const [cheque10CuotaStr, setCheque10CuotaStr] = useState('');
  const [cheque12TotalStr, setCheque12TotalStr] = useState('');
  const [cheque12CuotaStr, setCheque12CuotaStr] = useState('');
  const [chequeInstallmentInfo, setChequeInstallmentInfo] = useState('');
  const [showAltTruckPlans, setShowAltTruckPlans] = useState(false);

  // Inicialización / reset cada vez que abre
  useEffect(() => {
    if (!isOpen) return;

    setActiveTab('ficha');
    setValidationError(null);
    setConfirmingDelete(false);

    if (initialData) {
      const ext = initialData.extendedPrices || {};
      const resolvedSegment = initialData.segmento || inferTireSegment(initialData);

      setSegmento(resolvedSegment);
      setSegmentManuallySet(true);
      setCategoria(initialData.categoria || (resolvedSegment === 'camion' ? 'Camión' : 'Auto'));
      setMarca(initialData.marca || '');
      setModelo(initialData.modelo || '');
      setDimensiones(initialData.dimensiones || '');
      setRodado(initialData.rodado || (resolvedSegment === 'camion' ? 'R22.5' : 'R16'));
      setIndice(initialData.indice || '');
      setCodigo(initialData.codigo || '');
      setTecno(ext.tecno || '');
      setTraccion(ext.traccion || '');
      setOrigen(initialData.origen || '');
      setDescripcion(initialData.descripcion || '');

      setStockLocalStr(
        initialData.stockLocal !== undefined ? String(initialData.stockLocal) : '0'
      );
      setStockSantaRosaStr(
        initialData.stockSantaRosa !== undefined ? String(initialData.stockSantaRosa) : '0'
      );
      setStockAmericaStr(
        initialData.stockAmerica !== undefined ? String(initialData.stockAmerica) : '0'
      );

      setPrecioContadoStr(toPriceStr(initialData.precioContado));
      setPrecioMayoristaStr(toPriceStr(initialData.precioMayorista));
      setPrecioReferenciaIvaStr(
        toPriceStr(initialData.precioReferenciaIva || ext.referenciaIva)
      );

      const p4c = initialData.precioCuota4 || (ext.pampaTotals?.c4 ? Math.round(ext.pampaTotals.c4 / 4) : 0);
      const p4t = ext.pampaTotals?.c4 || (p4c > 0 ? p4c * 4 : 0);
      setPampa4CuotaStr(toPriceStr(p4c));
      setPampa4TotalStr(toPriceStr(p4t));

      const p20c =
        initialData.precioCuota20 || (ext.pampaTotals?.c20 ? Math.round(ext.pampaTotals.c20 / 20) : 0);
      const p20t = ext.pampaTotals?.c20 || (p20c > 0 ? p20c * 20 : 0);
      setPampa20CuotaStr(toPriceStr(p20c));
      setPampa20TotalStr(toPriceStr(p20t));

      const nextBnaCuotas: Record<number, string> = {};
      const nextBnaTotals: Record<number, string> = {};
      for (const term of BNA_TERMS) {
        const flatCuota =
          term === 3
            ? initialData.precioCuotaBNA3
            : term === 6
            ? initialData.precioCuotaBNA6
            : term === 12
            ? initialData.precioCuotaBNA12
            : 0;
        const extT = ext.bnaTotals?.[term] || 0;
        const extC = ext.bnaCuotas?.[term] || flatCuota || (extT > 0 ? Math.round(extT / term) : 0);
        const total = extT > 0 ? extT : extC > 0 ? extC * term : 0;
        nextBnaCuotas[term] = toPriceStr(extC);
        nextBnaTotals[term] = toPriceStr(total);
      }
      setBnaCuotaStrs(nextBnaCuotas);
      setBnaTotalStrs(nextBnaTotals);

      setMenonita1Str(toPriceStr(initialData.precioMenonita || ext.menonita1));
      setMenonita2Str(toPriceStr(initialData.precioMenonita2 || ext.menonita2));

      const nextCheques: Record<string, string> = {};
      if (ext.cheques) {
        for (const [k, v] of Object.entries(ext.cheques)) {
          if (Number(v) > 0) nextCheques[k] = toPriceStr(Number(v));
        }
      }
      if (!nextCheques['0/30'] && !nextCheques['15/30'] && initialData.precioCheque30) {
        nextCheques['0/30'] = toPriceStr(initialData.precioCheque30);
      }
      if (!nextCheques['0/60'] && initialData.precioCheque60) {
        nextCheques['0/60'] = toPriceStr(initialData.precioCheque60);
      }
      if (!nextCheques['0/90'] && initialData.precioCheque90) {
        nextCheques['0/90'] = toPriceStr(initialData.precioCheque90);
      }
      if (!nextCheques['0/120'] && initialData.precioCheque120) {
        nextCheques['0/120'] = toPriceStr(initialData.precioCheque120);
      }
      setChequeStrs(nextCheques);

      const hasExtendedKeys = EXTENDED_CHEQUE_KEYS.some((c) => Boolean(nextCheques[c.key]));
      setShowExtendedCheques(resolvedSegment === 'camion' || hasExtendedKeys);

      const c10T = ext.cheque10Total || 0;
      const c10C = ext.cheque10Cuota || (c10T > 0 ? Math.round(c10T / 10) : 0);
      const c12C = ext.cheque12Cuota || (ext.cheque12Total ? Math.round(ext.cheque12Total / 12) : 0);
      const c12T = ext.cheque12Total || (c12C > 0 ? c12C * 12 : 0);

      setCheque10TotalStr(toPriceStr(c10T));
      setCheque10CuotaStr(toPriceStr(c10C));
      setCheque12TotalStr(toPriceStr(c12T));
      setCheque12CuotaStr(toPriceStr(c12C));
      setChequeInstallmentInfo(ext.chequeInstallmentInfo || '');
      setShowAltTruckPlans(
        resolvedSegment === 'camion' || c10T > 0 || c10C > 0 || c12T > 0 || c12C > 0
      );
    } else {
      setSegmento(defaultSegment);
      setSegmentManuallySet(false);
      setCategoria(defaultSegment === 'camion' ? 'Camión' : 'Auto');
      setMarca('');
      setModelo('');
      setDimensiones('');
      setRodado(defaultSegment === 'camion' ? 'R22.5' : 'R16');
      setIndice('');
      setCodigo('');
      setTecno('');
      setTraccion('');
      setOrigen('Carga manual');
      setDescripcion('');

      setStockLocalStr('0');
      setStockSantaRosaStr('0');
      setStockAmericaStr('0');

      setPrecioContadoStr('');
      setPrecioMayoristaStr('');
      setPrecioReferenciaIvaStr('');

      setPampa4CuotaStr('');
      setPampa4TotalStr('');
      setPampa20CuotaStr('');
      setPampa20TotalStr('');

      setBnaCuotaStrs({});
      setBnaTotalStrs({});

      setMenonita1Str('');
      setMenonita2Str('');
      setChequeStrs({});
      setShowExtendedCheques(defaultSegment === 'camion');

      setCheque10TotalStr('');
      setCheque10CuotaStr('');
      setCheque12TotalStr('');
      setCheque12CuotaStr('');
      setChequeInstallmentInfo('');
      setShowAltTruckPlans(defaultSegment === 'camion');
    }
  }, [initialData, isOpen, defaultSegment]);

  // Cerrar con Escape
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const brandOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const b of [...SUGGESTED_BRANDS, ...existingBrands]) {
      const clean = b.trim();
      if (clean && !map.has(clean.toLowerCase())) {
        map.set(clean.toLowerCase(), clean);
      }
    }
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b));
  }, [existingBrands]);

  const rodadoOptions = useMemo(() => {
    const list = [...BASE_RODADOS];
    if (rodado && !list.includes(rodado)) {
      list.unshift(rodado);
    }
    return list;
  }, [rodado]);

  const customExtraChequeKeys = useMemo(() => {
    return Object.keys(chequeStrs).filter((k) => !KNOWN_STANDARD_CHEQUE_KEYS.has(k));
  }, [chequeStrs]);

  // Stock live calculation
  const stockLocalNum = Math.max(0, parseInt(stockLocalStr, 10) || 0);
  const stockSantaRosaNum = Math.max(0, parseInt(stockSantaRosaStr, 10) || 0);
  const stockAmericaNum = Math.max(0, parseInt(stockAmericaStr, 10) || 0);
  const totalStock = stockLocalNum + stockSantaRosaNum + stockAmericaNum;

  // Counters for tabs (pure UI guidance, no noise)
  const contadoNum = parseCustomPrice(precioContadoStr);
  const mayoristaNum = parseCustomPrice(precioMayoristaStr);
  const refIvaNum = parseCustomPrice(precioReferenciaIvaStr);
  const pampa4CuotaNum = parseCustomPrice(pampa4CuotaStr);
  const pampa20CuotaNum = parseCustomPrice(pampa20CuotaStr);

  const activeBancosCount = useMemo(() => {
    let count = 0;
    if (contadoNum > 0) count++;
    if (mayoristaNum > 0) count++;
    if (pampa4CuotaNum > 0) count++;
    if (pampa20CuotaNum > 0) count++;
    for (const t of BNA_TERMS) {
      if (parseCustomPrice(bnaCuotaStrs[t] || '') > 0 || parseCustomPrice(bnaTotalStrs[t] || '') > 0) {
        count++;
      }
    }
    return count;
  }, [contadoNum, mayoristaNum, pampa4CuotaNum, pampa20CuotaNum, bnaCuotaStrs, bnaTotalStrs]);

  const activeChequesCount = useMemo(() => {
    let count = 0;
    if (parseCustomPrice(menonita1Str) > 0) count++;
    if (parseCustomPrice(menonita2Str) > 0) count++;
    for (const v of Object.values(chequeStrs)) {
      if (parseCustomPrice(v) > 0) count++;
    }
    if (parseCustomPrice(cheque10TotalStr) > 0) count++;
    if (parseCustomPrice(cheque12CuotaStr) > 0 || parseCustomPrice(cheque12TotalStr) > 0) count++;
    return count;
  }, [menonita1Str, menonita2Str, chequeStrs, cheque10TotalStr, cheque12CuotaStr, cheque12TotalStr]);

  // Handlers
  const handleSelectSegment = (nextSeg: TireSegment) => {
    setSegmento(nextSeg);
    setSegmentManuallySet(true);
    if (nextSeg === 'camion') {
      setShowExtendedCheques(true);
      setShowAltTruckPlans(true);
      if (categoria !== 'Camión') setCategoria('Camión');
      if (!dimensiones.trim() && ['R13', 'R14', 'R15', 'R16'].includes(rodado)) {
        setRodado('R22.5');
      }
    } else {
      if (categoria === 'Camión') setCategoria('Auto');
      if (!dimensiones.trim() && ['R17.5', 'R19.5', 'R22.5', 'R24.5'].includes(rodado)) {
        setRodado('R16');
      }
    }
  };

  const handleCategoryChange = (nextCat: VehicleCategory) => {
    setCategoria(nextCat);
    if (!segmentManuallySet) {
      const nextSeg: TireSegment = nextCat === 'Camión' ? 'camion' : 'calle';
      setSegmento(nextSeg);
      if (nextSeg === 'camion') {
        setShowExtendedCheques(true);
        setShowAltTruckPlans(true);
      }
    }
  };

  const handleDimensionesChange = (val: string) => {
    setDimensiones(val);
    setValidationError(null);
    const extracted = extractRodadoFromDimensions(val);
    if (extracted) {
      setRodado(extracted);
      if (!segmentManuallySet) {
        const inferred = inferTireSegment({
          dimensiones: val,
          rodado: extracted,
          categoria,
          modelo,
          marca,
        });
        setSegmento(inferred);
        if (inferred === 'camion') {
          setCategoria('Camión');
          setShowExtendedCheques(true);
          setShowAltTruckPlans(true);
        }
      }
    }
  };

  const adjustBranchStock = (branch: 'local' | 'santaRosa' | 'america', delta: number) => {
    if (branch === 'local') {
      setStockLocalStr(String(Math.max(0, stockLocalNum + delta)));
    } else if (branch === 'santaRosa') {
      setStockSantaRosaStr(String(Math.max(0, stockSantaRosaNum + delta)));
    } else {
      setStockAmericaStr(String(Math.max(0, stockAmericaNum + delta)));
    }
  };

  // Paired Pampa Cuota <-> Total inputs (only when user types in that row)
  const handlePampaCuotaChange = (term: 4 | 20, val: string) => {
    const num = parseCustomPrice(val);
    if (term === 4) {
      setPampa4CuotaStr(val);
      setPampa4TotalStr(num > 0 ? String(Math.round(num * 4)) : '');
    } else {
      setPampa20CuotaStr(val);
      setPampa20TotalStr(num > 0 ? String(Math.round(num * 20)) : '');
    }
  };

  const handlePampaTotalChange = (term: 4 | 20, val: string) => {
    const num = parseCustomPrice(val);
    if (term === 4) {
      setPampa4TotalStr(val);
      setPampa4CuotaStr(num > 0 ? String(Math.round(num / 4)) : '');
    } else {
      setPampa20TotalStr(val);
      setPampa20CuotaStr(num > 0 ? String(Math.round(num / 20)) : '');
    }
  };

  // Paired BNA Cuota <-> Total inputs
  const handleBnaCuotaChange = (term: number, val: string) => {
    const num = parseCustomPrice(val);
    setBnaCuotaStrs((prev) => ({ ...prev, [term]: val }));
    setBnaTotalStrs((prev) => ({
      ...prev,
      [term]: num > 0 ? String(Math.round(num * term)) : '',
    }));
  };

  const handleBnaTotalChange = (term: number, val: string) => {
    const num = parseCustomPrice(val);
    setBnaTotalStrs((prev) => ({ ...prev, [term]: val }));
    setBnaCuotaStrs((prev) => ({
      ...prev,
      [term]: num > 0 ? String(Math.round(num / term)) : '',
    }));
  };

  // Paired 10/12 Pagos inputs
  const handleCheque10TotalChange = (val: string) => {
    const num = parseCustomPrice(val);
    setCheque10TotalStr(val);
    setCheque10CuotaStr(num > 0 ? String(Math.round(num / 10)) : '');
  };

  const handleCheque10CuotaChange = (val: string) => {
    const num = parseCustomPrice(val);
    setCheque10CuotaStr(val);
    setCheque10TotalStr(num > 0 ? String(Math.round(num * 10)) : '');
  };

  const handleCheque12CuotaChange = (val: string) => {
    const num = parseCustomPrice(val);
    setCheque12CuotaStr(val);
    setCheque12TotalStr(num > 0 ? String(Math.round(num * 12)) : '');
  };

  const handleCheque12TotalChange = (val: string) => {
    const num = parseCustomPrice(val);
    setCheque12TotalStr(val);
    setCheque12CuotaStr(num > 0 ? String(Math.round(num / 12)) : '');
  };

  // Opt-in Manual Estimation Helpers (NEVER called automatically)
  const estimateMayorista = () => {
    if (contadoNum <= 0) return;
    const disc = getCommercialConfig().rates.mayoristaDiscountPercent ?? 15;
    setPrecioMayoristaStr(String(Math.round(contadoNum * (1 - disc / 100))));
  };

  const estimatePampa = () => {
    if (contadoNum <= 0) return;
    const calc = calculateInstallments(contadoNum);
    setPampa4CuotaStr(String(calc.precioCuota4));
    setPampa4TotalStr(String(calc.total4));
    setPampa20CuotaStr(String(calc.precioCuota20));
    setPampa20TotalStr(String(calc.total20));
  };

  const clearPampa = () => {
    setPampa4CuotaStr('');
    setPampa4TotalStr('');
    setPampa20CuotaStr('');
    setPampa20TotalStr('');
  };

  const estimateBnaAll = () => {
    if (contadoNum <= 0) return;
    const cfg = getCommercialConfig().rates;
    const allCalc = calculateAllPaymentPrices(contadoNum);
    const nextCuotas: Record<number, string> = {};
    const nextTotals: Record<number, string> = {};

    for (const term of BNA_TERMS) {
      if (term === 3) {
        nextCuotas[3] = String(allCalc.precioCuotaBNA3);
        nextTotals[3] = String(allCalc.precioCuotaBNA3 * 3);
      } else if (term === 6) {
        nextCuotas[6] = String(allCalc.precioCuotaBNA6);
        nextTotals[6] = String(allCalc.precioCuotaBNA6 * 6);
      } else if (term === 12) {
        nextCuotas[12] = String(allCalc.precioCuotaBNA12);
        nextTotals[12] = String(allCalc.precioCuotaBNA12 * 12);
      } else {
        const rate = cfg.bnaRates?.[term];
        if (rate !== undefined) {
          const total = Math.round(contadoNum * (1 + rate / 100));
          nextTotals[term] = String(total);
          nextCuotas[term] = String(Math.round(total / term));
        }
      }
    }
    setBnaCuotaStrs(nextCuotas);
    setBnaTotalStrs(nextTotals);
  };

  const clearBnaAll = () => {
    setBnaCuotaStrs({});
    setBnaTotalStrs({});
  };

  const estimateMenonita1 = () => {
    if (contadoNum <= 0) return;
    const allCalc = calculateAllPaymentPrices(contadoNum);
    setMenonita1Str(String(allCalc.precioMenonita));
  };

  const estimateCoreCheques = () => {
    if (contadoNum <= 0) return;
    const allCalc = calculateAllPaymentPrices(contadoNum);
    setChequeStrs((prev) => ({
      ...prev,
      '0/30': String(allCalc.precioCheque30),
      '0/60': String(allCalc.precioCheque60),
      '0/90': String(allCalc.precioCheque90),
      '0/120': String(allCalc.precioCheque120),
    }));
  };

  const clearAllCheques = () => {
    setChequeStrs({});
    setCheque10TotalStr('');
    setCheque10CuotaStr('');
    setCheque12TotalStr('');
    setCheque12CuotaStr('');
    setChequeInstallmentInfo('');
  };

  // Submit handler
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    if (!marca.trim()) {
      setValidationError('Ingresá la marca del neumático.');
      setActiveTab('ficha');
      return;
    }
    if (!modelo.trim()) {
      setValidationError('Ingresá el modelo o diseño del neumático.');
      setActiveTab('ficha');
      return;
    }
    if (!dimensiones.trim()) {
      setValidationError('Ingresá las dimensiones o medida del neumático.');
      setActiveTab('ficha');
      return;
    }

    const parsedContado = Math.round(parseCustomPrice(precioContadoStr));
    const parsedMayorista = Math.round(parseCustomPrice(precioMayoristaStr));
    const parsedRefIva = Math.round(parseCustomPrice(precioReferenciaIvaStr));

    const parsedPampa4Cuota = Math.round(parseCustomPrice(pampa4CuotaStr));
    const parsedPampa4Total = Math.round(
      parseCustomPrice(pampa4TotalStr) || (parsedPampa4Cuota > 0 ? parsedPampa4Cuota * 4 : 0)
    );
    const parsedPampa20Cuota = Math.round(parseCustomPrice(pampa20CuotaStr));
    const parsedPampa20Total = Math.round(
      parseCustomPrice(pampa20TotalStr) || (parsedPampa20Cuota > 0 ? parsedPampa20Cuota * 20 : 0)
    );

    const bnaTotals: Record<number, number> = {};
    const bnaCuotas: Record<number, number> = {};
    for (const term of BNA_TERMS) {
      const c = Math.round(parseCustomPrice(bnaCuotaStrs[term] || ''));
      const t = Math.round(parseCustomPrice(bnaTotalStrs[term] || '') || (c > 0 ? c * term : 0));
      const finalCuota = c > 0 ? c : t > 0 ? Math.round(t / term) : 0;
      if (finalCuota > 0 || t > 0) {
        bnaCuotas[term] = finalCuota;
        bnaTotals[term] = t > 0 ? t : finalCuota * term;
      }
    }

    const chequesMap: Record<string, number> = {};
    for (const [key, str] of Object.entries(chequeStrs)) {
      const num = Math.round(parseCustomPrice(str));
      if (num > 0) chequesMap[key] = num;
    }

    const parsedMenonita1 = Math.round(parseCustomPrice(menonita1Str));
    const parsedMenonita2 = Math.round(parseCustomPrice(menonita2Str));
    const parsedC10Total = Math.round(parseCustomPrice(cheque10TotalStr));
    const parsedC10Cuota = Math.round(
      parseCustomPrice(cheque10CuotaStr) || (parsedC10Total > 0 ? Math.round(parsedC10Total / 10) : 0)
    );
    const parsedC12Cuota = Math.round(parseCustomPrice(cheque12CuotaStr));
    const parsedC12Total = Math.round(
      parseCustomPrice(cheque12TotalStr) || (parsedC12Cuota > 0 ? parsedC12Cuota * 12 : 0)
    );

    const nextExtended: ExtendedPaymentPrices = {
      ...(initialData?.extendedPrices?.sourceSheets
        ? { sourceSheets: initialData.extendedPrices.sourceSheets }
        : { sourceSheets: [origen.trim() || 'Carga manual'] }),
      ...(initialData?.extendedPrices?.winningContadoSource
        ? { winningContadoSource: initialData.extendedPrices.winningContadoSource }
        : {}),
    };

    if (parsedRefIva > 0) nextExtended.referenciaIva = parsedRefIva;
    if (parsedMenonita1 > 0) nextExtended.menonita1 = parsedMenonita1;
    if (parsedMenonita2 > 0) nextExtended.menonita2 = parsedMenonita2;
    if (parsedPampa4Total > 0 || parsedPampa20Total > 0) {
      nextExtended.pampaTotals = {
        ...(parsedPampa4Total > 0 ? { c4: parsedPampa4Total } : {}),
        ...(parsedPampa20Total > 0 ? { c20: parsedPampa20Total } : {}),
      };
    }
    if (Object.keys(bnaTotals).length > 0) {
      nextExtended.bnaTotals = bnaTotals;
      nextExtended.bnaCuotas = bnaCuotas;
    }
    if (Object.keys(chequesMap).length > 0) {
      nextExtended.cheques = chequesMap;
    }
    if (parsedC10Total > 0) nextExtended.cheque10Total = parsedC10Total;
    if (parsedC10Cuota > 0) nextExtended.cheque10Cuota = parsedC10Cuota;
    if (parsedC12Total > 0) nextExtended.cheque12Total = parsedC12Total;
    if (parsedC12Cuota > 0) nextExtended.cheque12Cuota = parsedC12Cuota;
    if (chequeInstallmentInfo.trim()) {
      nextExtended.chequeInstallmentInfo = chequeInstallmentInfo.trim();
    }
    if (tecno.trim()) nextExtended.tecno = tecno.trim();
    if (traccion.trim()) nextExtended.traccion = traccion.trim();

    const flatCheque30 = chequesMap['0/30'] || chequesMap['15/30'] || 0;
    const flatCheque60 = chequesMap['0/60'] || 0;
    const flatCheque90 = chequesMap['0/90'] || 0;
    const flatCheque120 = chequesMap['0/120'] || 0;

    const tireToSave: Partial<Tire> = {
      marca: marca.trim(),
      modelo: modelo.trim(),
      dimensiones: dimensiones.trim(),
      rodado,
      categoria,
      segmento,
      indice: indice.trim(),
      codigo: codigo.trim() || initialData?.codigo || `COD-${Math.floor(1000 + Math.random() * 9000)}`,
      descripcion: descripcion.trim(),
      origen: origen.trim() || initialData?.origen || 'Carga manual',
      stock: totalStock,
      stockLocal: stockLocalNum,
      stockSantaRosa: stockSantaRosaNum,
      stockAmerica: stockAmericaNum,
      precioContado: Math.max(0, parsedContado),
      precioMayorista: Math.max(0, parsedMayorista),
      precioReferenciaIva: Math.max(0, parsedRefIva),
      precioCuota4: Math.max(0, parsedPampa4Cuota),
      precioCuota20: Math.max(0, parsedPampa20Cuota),
      precioCuotaBNA3: bnaCuotas[3] || 0,
      precioCuotaBNA6: bnaCuotas[6] || 0,
      precioCuotaBNA12: bnaCuotas[12] || 0,
      precioMenonita: Math.max(0, parsedMenonita1),
      precioMenonita2: Math.max(0, parsedMenonita2),
      precioCheque30: flatCheque30,
      precioCheque60: flatCheque60,
      precioCheque90: flatCheque90,
      precioCheque120: flatCheque120,
      extendedPrices: nextExtended,
    };

    onSave(tireToSave);
    onClose();
  };

  if (!isOpen) return null;

  const isTruck = segmento === 'camion';

  return (
    <div
      id="tire-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={initialData ? 'Editar neumático' : 'Nuevo neumático'}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/55 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="bg-slate-100 border-t-2 sm:border-2 border-slate-800 rounded-t-2xl sm:rounded-xl shadow-2xl w-full max-w-4xl max-h-[94dvh] flex flex-col overflow-hidden text-[#111111]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile grab handle */}
        <div className="sm:hidden flex justify-center pt-2 pb-1 bg-slate-900">
          <span className="w-10 h-1 rounded-full bg-white/30" />
        </div>

        {/* Sticky Dark Forest Header */}
        <div className="px-4 py-3 bg-slate-900 text-white flex items-start justify-between gap-3 shrink-0 border-b border-slate-700">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-9 h-9 bg-[#1f3b23] border border-[#34613b] text-emerald-300 flex items-center justify-center shrink-0 mt-0.5">
              <Disc3 className="w-4 h-4" />
            </div>
            <div className="min-w-0 space-y-0.5">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-sm sm:text-base font-black uppercase tracking-wider text-white">
                  {initialData ? 'Editar Neumático' : 'Nuevo Neumático'}
                </h2>
                {marca.trim() && (
                  <span
                    className={`px-2 py-0.5 text-[10px] font-black uppercase tracking-wider border ${getBrandBadgeClass(
                      marca
                    )}`}
                  >
                    {marca.trim()}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-gray-300 font-mono tabular-nums">
                <span className="truncate max-w-[200px] sm:max-w-xs text-white font-semibold">
                  {modelo.trim() || 'Sin modelo'}
                </span>
                <span aria-hidden="true">·</span>
                <span>{dimensiones.trim() || 'Sin medida'}</span>
                <span aria-hidden="true">·</span>
                <span className="text-[#86efac] font-sans font-semibold">
                  {getSegmentLabel(segmento)}
                </span>
                <span aria-hidden="true">·</span>
                <span>Stock: {totalStock} un.</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="min-w-[44px] min-h-[44px] -mr-2 -mt-1 flex items-center justify-center text-gray-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Tabs Bar */}
        <div
          role="tablist"
          aria-label="Secciones de carga y edición"
          className="px-3 sm:px-4 bg-slate-100 border-b border-slate-200 flex items-center gap-1 overflow-x-auto no-scrollbar shrink-0"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'ficha'}
            onClick={() => setActiveTab('ficha')}
            className={`min-h-[42px] px-3 py-2 text-xs font-bold uppercase tracking-wider border-b-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
              activeTab === 'ficha'
                ? 'border-slate-800 text-slate-900 bg-slate-100'
                : 'border-transparent text-[#555555] hover:text-[#111111]'
            }`}
          >
            <Disc3 className="w-3.5 h-3.5 shrink-0" />
            <span>Ficha y Stock</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'bancos'}
            onClick={() => setActiveTab('bancos')}
            className={`min-h-[42px] px-3 py-2 text-xs font-bold uppercase tracking-wider border-b-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
              activeTab === 'bancos'
                ? 'border-slate-800 text-slate-900 bg-slate-100'
                : 'border-transparent text-[#555555] hover:text-[#111111]'
            }`}
          >
            <Building2 className="w-3.5 h-3.5 shrink-0" />
            <span>
              Contado y Bancos{activeBancosCount > 0 ? ` · ${activeBancosCount}` : ''}
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'cheques'}
            onClick={() => setActiveTab('cheques')}
            className={`min-h-[42px] px-3 py-2 text-xs font-bold uppercase tracking-wider border-b-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
              activeTab === 'cheques'
                ? 'border-slate-800 text-slate-900 bg-slate-100'
                : 'border-transparent text-[#555555] hover:text-[#111111]'
            }`}
          >
            <CalendarClock className="w-3.5 h-3.5 shrink-0" />
            <span>
              Cheques y Menonita{activeChequesCount > 0 ? ` · ${activeChequesCount}` : ''}
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'resumen'}
            onClick={() => setActiveTab('resumen')}
            className={`min-h-[42px] px-3 py-2 text-xs font-bold uppercase tracking-wider border-b-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
              activeTab === 'resumen'
                ? 'border-slate-800 text-slate-900 bg-slate-100'
                : 'border-transparent text-[#555555] hover:text-[#111111]'
            }`}
          >
            <ClipboardCheck className="w-3.5 h-3.5 shrink-0" />
            <span>Resumen</span>
          </button>
        </div>

        {/* Validation Alert Bar */}
        {validationError && (
          <div className="px-4 py-2 bg-red-50 border-b border-red-200 flex items-center gap-2 text-xs font-bold text-red-800 shrink-0">
            <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
            <span>{validationError}</span>
          </div>
        )}

        {/* Scrollable Body */}
        <form
          id="tire-modal-form"
          onSubmit={handleSubmit}
          autoComplete="off"
          noValidate
          className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5 text-xs"
        >
          {/* TAB 1: FICHA Y STOCK */}
          {activeTab === 'ficha' && (
            <div className="space-y-5">
              {/* Catálogo / Segmento Selector */}
              <div className="p-3 bg-slate-100 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div>
                  <span className="block text-[11px] font-black uppercase tracking-wider text-[#111111]">
                    Catálogo de Inventario
                  </span>
                  <span className="text-[11px] text-[#555555]">
                    Define en qué pestaña de Stock aparecerá este neumático.
                  </span>
                </div>
                <div className="inline-flex border border-slate-200 bg-white shrink-0">
                  <button
                    type="button"
                    onClick={() => handleSelectSegment('calle')}
                    className={`min-h-[40px] px-3.5 py-1.5 text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      segmento === 'calle'
                        ? 'bg-slate-900 text-emerald-300'
                        : 'text-[#333333] hover:bg-slate-100'
                    }`}
                  >
                    Neumáticos de Calle
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSelectSegment('camion')}
                    className={`min-h-[40px] px-3.5 py-1.5 text-xs font-bold uppercase tracking-wider border-l border-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      segmento === 'camion'
                        ? 'bg-slate-900 text-emerald-300'
                        : 'text-[#333333] hover:bg-slate-100'
                    }`}
                  >
                    Neumáticos de Camión
                  </button>
                </div>
              </div>

              {/* Identificación Principal */}
              <div className="space-y-3">
                <h3 className="text-[11px] font-black uppercase tracking-wider text-[#262626] border-b border-slate-200 pb-1.5">
                  Identificación del Neumático
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-[#333333] mb-1 uppercase tracking-wider">
                      Marca <span className="text-[#991b1b]">*</span>
                    </label>
                    <input
                      type="text"
                      list="cotta-brands-list"
                      value={marca}
                      onChange={(e) => {
                        setMarca(e.target.value);
                        setValidationError(null);
                      }}
                      className="w-full px-3 py-2.5 sm:py-2 bg-white border border-slate-200 text-base sm:text-xs font-semibold text-[#111111] focus:outline-none focus:border-slate-800"
                      placeholder="Ej. Michelin, BFGoodrich, Fatecargo, Onyx..."
                    />
                    <datalist id="cotta-brands-list">
                      {brandOptions.map((b) => (
                        <option key={b} value={b} />
                      ))}
                    </datalist>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-[#333333] mb-1 uppercase tracking-wider">
                      Modelo / Diseño <span className="text-[#991b1b]">*</span>
                    </label>
                    <input
                      type="text"
                      value={modelo}
                      onChange={(e) => {
                        setModelo(e.target.value);
                        setValidationError(null);
                      }}
                      className="w-full px-3 py-2.5 sm:py-2 bg-white border border-slate-200 text-base sm:text-xs font-semibold text-[#111111] focus:outline-none focus:border-slate-800"
                      placeholder={
                        isTruck
                          ? 'Ej. X Multi Z, 295 Lisa, DR550...'
                          : 'Ej. Primacy 4+, Energy XM2+, Ko2...'
                      }
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div className="col-span-2 sm:col-span-1">
                    <label className="block text-[11px] font-semibold text-[#333333] mb-1 uppercase tracking-wider">
                      Dimensiones <span className="text-[#991b1b]">*</span>
                    </label>
                    <input
                      type="text"
                      value={dimensiones}
                      onChange={(e) => handleDimensionesChange(e.target.value)}
                      className="w-full px-3 py-2.5 sm:py-2 bg-white border border-slate-200 text-base sm:text-xs font-mono font-bold text-[#111111] focus:outline-none focus:border-slate-800"
                      placeholder={isTruck ? 'Ej. 295/80 R22.5' : 'Ej. 205/55 R16'}
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-[#333333] mb-1 uppercase tracking-wider">
                      Rodado
                    </label>
                    <select
                      value={rodado}
                      onChange={(e) => setRodado(e.target.value)}
                      className="w-full px-3 py-2.5 sm:py-2 bg-white border border-slate-200 text-base sm:text-xs font-mono font-bold text-[#111111] focus:outline-none focus:border-slate-800"
                    >
                      {rodadoOptions.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-[#333333] mb-1 uppercase tracking-wider">
                      Categoría
                    </label>
                    <select
                      value={categoria}
                      onChange={(e) => handleCategoryChange(e.target.value as VehicleCategory)}
                      className="w-full px-3 py-2.5 sm:py-2 bg-white border border-slate-200 text-base sm:text-xs font-semibold text-[#111111] focus:outline-none focus:border-slate-800"
                    >
                      <option value="Auto">Auto</option>
                      <option value="SUV / 4x4">SUV / 4x4</option>
                      <option value="Utilitario">Utilitario</option>
                      <option value="Camión">Camión</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-[#333333] mb-1 uppercase tracking-wider">
                      Índice Carga/Vel.
                    </label>
                    <input
                      type="text"
                      value={indice}
                      onChange={(e) => setIndice(e.target.value)}
                      className="w-full px-3 py-2.5 sm:py-2 bg-white border border-slate-200 text-base sm:text-xs font-mono text-[#111111] focus:outline-none focus:border-slate-800"
                      placeholder={isTruck ? 'Ej. 152/148M' : 'Ej. 91V'}
                    />
                  </div>
                </div>
              </div>

              {/* Especificaciones Técnicas y Origen */}
              <div className="space-y-3">
                <h3 className="text-[11px] font-black uppercase tracking-wider text-[#262626] border-b border-slate-200 pb-1.5">
                  Ficha Técnica y Referencia
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-[#333333] mb-1 uppercase tracking-wider">
                      Código / CAI
                    </label>
                    <input
                      type="text"
                      value={codigo}
                      onChange={(e) => setCodigo(e.target.value)}
                      className="w-full px-3 py-2.5 sm:py-2 bg-white border border-slate-200 text-base sm:text-xs font-mono text-[#111111] focus:outline-none focus:border-slate-800"
                      placeholder="Ej. 727156 o COD-..."
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-[#333333] mb-1 uppercase tracking-wider">
                      Tecno / Tipo
                    </label>
                    <input
                      type="text"
                      list="cotta-tecno-list"
                      value={tecno}
                      onChange={(e) => setTecno(e.target.value)}
                      className="w-full px-3 py-2.5 sm:py-2 bg-white border border-slate-200 text-base sm:text-xs font-mono text-[#111111] focus:outline-none focus:border-slate-800"
                      placeholder="Ej. STD, XL, RF, TBR"
                    />
                    <datalist id="cotta-tecno-list">
                      <option value="STD" />
                      <option value="XL" />
                      <option value="RF" />
                      <option value="TBR" />
                    </datalist>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-[#333333] mb-1 uppercase tracking-wider">
                      Posición / Tracción
                    </label>
                    <input
                      type="text"
                      list="cotta-traccion-list"
                      value={traccion}
                      onChange={(e) => setTraccion(e.target.value)}
                      className="w-full px-3 py-2.5 sm:py-2 bg-white border border-slate-200 text-base sm:text-xs text-[#111111] focus:outline-none focus:border-slate-800"
                      placeholder={isTruck ? 'Ej. Dirección / Lisa, Tracción...' : 'Opcional'}
                    />
                    <datalist id="cotta-traccion-list">
                      <option value="Dirección / Lisa" />
                      <option value="Tracción / Taco" />
                      <option value="Mixta" />
                      <option value="Arrastre" />
                      <option value="Toda Posición" />
                    </datalist>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-[#333333] mb-1 uppercase tracking-wider">
                      Origen / Planilla
                    </label>
                    <input
                      type="text"
                      value={origen}
                      onChange={(e) => setOrigen(e.target.value)}
                      className="w-full px-3 py-2.5 sm:py-2 bg-white border border-slate-200 text-base sm:text-xs text-[#111111] focus:outline-none focus:border-slate-800"
                      placeholder="Ej. Carga manual, Hoja 5..."
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold text-[#333333] mb-1 uppercase tracking-wider">
                      Notas / Descripción (Desc)
                    </label>
                    <input
                      type="text"
                      value={descripcion}
                      onChange={(e) => setDescripcion(e.target.value)}
                      className="w-full px-3 py-2.5 sm:py-2 bg-white border border-slate-200 text-base sm:text-xs text-[#111111] focus:outline-none focus:border-slate-800"
                      placeholder="Ej. Compuesto sílice, doble capa, descripción proveedor..."
                    />
                  </div>
                </div>
              </div>

              {/* Stock por Sucursal */}
              <div className="p-3.5 bg-slate-100 border border-slate-200 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-black uppercase tracking-wider text-[#111111]">
                    Stock por Sucursal
                  </span>
                  <span className="text-xs font-mono font-black text-slate-900 tabular-nums">
                    Total: {totalStock} un.
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {/* Local */}
                  <div className="bg-white p-2.5 border border-slate-200 space-y-1.5">
                    <label className="block text-[10px] font-black uppercase tracking-wider text-emerald-700">
                      Local (Casa Central)
                    </label>
                    <div className="flex items-center">
                      <button
                        type="button"
                        onClick={() => adjustBranchStock('local', -1)}
                        aria-label="Restar stock Local"
                        className="min-w-[38px] min-h-[38px] border border-slate-200 bg-slate-100 hover:bg-slate-200 flex items-center justify-center cursor-pointer"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <input
                        type="number"
                        inputMode="numeric"
                        min="0"
                        value={stockLocalStr}
                        onChange={(e) => setStockLocalStr(e.target.value)}
                        className="w-full min-h-[38px] px-2 border-y border-slate-200 text-base sm:text-xs font-mono font-bold text-center text-[#111111] tabular-nums focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => adjustBranchStock('local', 1)}
                        aria-label="Sumar stock Local"
                        className="min-w-[38px] min-h-[38px] border border-slate-200 bg-slate-100 hover:bg-slate-200 flex items-center justify-center cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Santa Rosa */}
                  <div className="bg-white p-2.5 border border-slate-200 space-y-1.5">
                    <label className="block text-[10px] font-black uppercase tracking-wider text-[#0369a1]">
                      Santa Rosa
                    </label>
                    <div className="flex items-center">
                      <button
                        type="button"
                        onClick={() => adjustBranchStock('santaRosa', -1)}
                        aria-label="Restar stock Santa Rosa"
                        className="min-w-[38px] min-h-[38px] border border-slate-200 bg-slate-100 hover:bg-slate-200 flex items-center justify-center cursor-pointer"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <input
                        type="number"
                        inputMode="numeric"
                        min="0"
                        value={stockSantaRosaStr}
                        onChange={(e) => setStockSantaRosaStr(e.target.value)}
                        className="w-full min-h-[38px] px-2 border-y border-slate-200 text-base sm:text-xs font-mono font-bold text-center text-[#111111] tabular-nums focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => adjustBranchStock('santaRosa', 1)}
                        aria-label="Sumar stock Santa Rosa"
                        className="min-w-[38px] min-h-[38px] border border-slate-200 bg-slate-100 hover:bg-slate-200 flex items-center justify-center cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* América */}
                  <div className="bg-white p-2.5 border border-slate-200 space-y-1.5">
                    <label className="block text-[10px] font-black uppercase tracking-wider text-[#92400e]">
                      América
                    </label>
                    <div className="flex items-center">
                      <button
                        type="button"
                        onClick={() => adjustBranchStock('america', -1)}
                        aria-label="Restar stock América"
                        className="min-w-[38px] min-h-[38px] border border-slate-200 bg-slate-100 hover:bg-slate-200 flex items-center justify-center cursor-pointer"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <input
                        type="number"
                        inputMode="numeric"
                        min="0"
                        value={stockAmericaStr}
                        onChange={(e) => setStockAmericaStr(e.target.value)}
                        className="w-full min-h-[38px] px-2 border-y border-slate-200 text-base sm:text-xs font-mono font-bold text-center text-[#111111] tabular-nums focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => adjustBranchStock('america', 1)}
                        aria-label="Sumar stock América"
                        className="min-w-[38px] min-h-[38px] border border-slate-200 bg-slate-100 hover:bg-slate-200 flex items-center justify-center cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: CONTADO Y BANCOS (CONTADO, MAYORISTA, REF IVA, PAMPA, BNA 3-20c) */}
          {activeTab === 'bancos' && (
            <div className="space-y-5">
              {/* Precios Base de Lista */}
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-1.5 flex-wrap">
                  <h3 className="text-[11px] font-black uppercase tracking-wider text-[#262626] flex items-center gap-1.5">
                    <Banknote className="w-3.5 h-3.5 text-emerald-700" />
                    <span>Precios Base de Lista ($ ARS)</span>
                  </h3>
                  {contadoNum > 0 && (
                    <button
                      type="button"
                      onClick={estimateMayorista}
                      className="min-h-[34px] px-2.5 py-1 bg-white hover:bg-slate-100 text-slate-900 border border-slate-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Calculator className="w-3.5 h-3.5 text-emerald-700" />
                      <span>Estimar Mayorista</span>
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div className="bg-white p-2.5 border border-slate-200">
                    <label className="block text-[10px] font-black uppercase tracking-wider text-emerald-700 mb-1">
                      Contado ($)
                    </label>
                    <div className="relative">
                      <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-500 font-mono text-xs">
                        $
                      </span>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={precioContadoStr}
                        onChange={(e) => setPrecioContadoStr(e.target.value)}
                        placeholder="0"
                        className="w-full pl-6 pr-2.5 py-2 sm:py-1.5 bg-[#fbfdfb] border border-slate-200 text-base sm:text-xs font-mono font-black text-[#111111] tabular-nums focus:outline-none focus:border-slate-800"
                      />
                    </div>
                  </div>

                  <div className="bg-white p-2.5 border border-slate-200">
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-[#0369a1] mb-1">
                      Mayorista / Reventa ($)
                    </label>
                    <div className="relative">
                      <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-500 font-mono text-xs">
                        $
                      </span>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={precioMayoristaStr}
                        onChange={(e) => setPrecioMayoristaStr(e.target.value)}
                        placeholder="0"
                        className="w-full pl-6 pr-2.5 py-2 sm:py-1.5 bg-[#fbfdfb] border border-slate-200 text-base sm:text-xs font-mono font-bold text-[#111111] tabular-nums focus:outline-none focus:border-slate-800"
                      />
                    </div>
                  </div>

                  <div className="bg-white p-2.5 border border-slate-200">
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-[#555555] mb-1">
                      Precio Ref. con IVA ($)
                    </label>
                    <div className="relative">
                      <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-500 font-mono text-xs">
                        $
                      </span>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={precioReferenciaIvaStr}
                        onChange={(e) => setPrecioReferenciaIvaStr(e.target.value)}
                        placeholder="0"
                        className="w-full pl-6 pr-2.5 py-2 sm:py-1.5 bg-[#fbfdfb] border border-slate-200 text-base sm:text-xs font-mono font-bold text-[#111111] tabular-nums focus:outline-none focus:border-slate-800"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Banco Pampa (4 y 20 cuotas con cuota y total exactos) */}
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-1.5 flex-wrap">
                  <h3 className="text-[11px] font-black uppercase tracking-wider text-emerald-700">
                    Banco de La Pampa (4 y 20 Cuotas)
                  </h3>
                  <div className="flex items-center gap-1.5">
                    {contadoNum > 0 && (
                      <button
                        type="button"
                        onClick={estimatePampa}
                        className="min-h-[34px] px-2.5 py-1 bg-white hover:bg-emerald-50 text-emerald-700 border border-emerald-300 text-[11px] font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <Calculator className="w-3.5 h-3.5" />
                        <span>Estimar Pampa</span>
                      </button>
                    )}
                    {(pampa4CuotaNum > 0 || pampa20CuotaNum > 0) && (
                      <button
                        type="button"
                        onClick={clearPampa}
                        className="min-h-[34px] px-2.5 py-1 bg-white hover:bg-slate-100 text-[#555555] border border-slate-200 text-[11px] font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <Eraser className="w-3.5 h-3.5" />
                        <span>Limpiar</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {/* Pampa 4 Cuotas */}
                  <div className="bg-white p-3 border border-slate-200 space-y-2">
                    <span className="block text-[11px] font-black uppercase tracking-wider text-emerald-700">
                      Pampa 4 Cuotas
                    </span>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] font-semibold text-[#555555] mb-1">
                          Valor Cuota ($)
                        </label>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={pampa4CuotaStr}
                          onChange={(e) => handlePampaCuotaChange(4, e.target.value)}
                          placeholder="0"
                          className="w-full px-2.5 py-2 sm:py-1.5 border border-slate-200 text-base sm:text-xs font-mono font-bold text-[#111111] tabular-nums focus:outline-none focus:border-slate-800"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-semibold text-[#555555] mb-1">
                          Total Plan ($)
                        </label>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={pampa4TotalStr}
                          onChange={(e) => handlePampaTotalChange(4, e.target.value)}
                          placeholder="0"
                          className="w-full px-2.5 py-2 sm:py-1.5 border border-slate-200 text-base sm:text-xs font-mono font-bold text-emerald-700 tabular-nums focus:outline-none focus:border-slate-800"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Pampa 20 Cuotas */}
                  <div className="bg-white p-3 border border-slate-200 space-y-2">
                    <span className="block text-[11px] font-black uppercase tracking-wider text-emerald-700">
                      Pampa 20 Cuotas
                    </span>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] font-semibold text-[#555555] mb-1">
                          Valor Cuota ($)
                        </label>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={pampa20CuotaStr}
                          onChange={(e) => handlePampaCuotaChange(20, e.target.value)}
                          placeholder="0"
                          className="w-full px-2.5 py-2 sm:py-1.5 border border-slate-200 text-base sm:text-xs font-mono font-bold text-[#111111] tabular-nums focus:outline-none focus:border-slate-800"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-semibold text-[#555555] mb-1">
                          Total Plan ($)
                        </label>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={pampa20TotalStr}
                          onChange={(e) => handlePampaTotalChange(20, e.target.value)}
                          placeholder="0"
                          className="w-full px-2.5 py-2 sm:py-1.5 border border-slate-200 text-base sm:text-xs font-mono font-bold text-emerald-700 tabular-nums focus:outline-none focus:border-slate-800"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Banco Nación (3, 6, 9, 12, 15, 18, 20 cuotas) */}
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-1.5 flex-wrap">
                  <h3 className="text-[11px] font-black uppercase tracking-wider text-[#1e3a8a]">
                    Banco Nación (3 a 20 Cuotas)
                  </h3>
                  <div className="flex items-center gap-1.5">
                    {contadoNum > 0 && (
                      <button
                        type="button"
                        onClick={estimateBnaAll}
                        className="min-h-[34px] px-2.5 py-1 bg-white hover:bg-[#eff6ff] text-[#1e3a8a] border border-[#93c5fd] text-[11px] font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <Calculator className="w-3.5 h-3.5" />
                        <span>Estimar BNA</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={clearBnaAll}
                      className="min-h-[34px] px-2.5 py-1 bg-white hover:bg-slate-100 text-[#555555] border border-slate-200 text-[11px] font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Eraser className="w-3.5 h-3.5" />
                      <span>Limpiar BNA</span>
                    </button>
                  </div>
                </div>

                <div className="bg-white border border-slate-200 divide-y divide-slate-200">
                  <div className="grid grid-cols-[72px_1fr_1fr_36px] sm:grid-cols-[96px_1fr_1fr_40px] gap-2 px-3 py-2 bg-slate-100 text-[10px] font-black uppercase tracking-wider text-[#333333]">
                    <span>Plan</span>
                    <span>Valor Cuota ($)</span>
                    <span>Total Plan ($)</span>
                    <span className="text-center">Quitar</span>
                  </div>
                  {BNA_TERMS.map((term) => {
                    const cVal = bnaCuotaStrs[term] || '';
                    const tVal = bnaTotalStrs[term] || '';
                    const hasVal = parseCustomPrice(cVal) > 0 || parseCustomPrice(tVal) > 0;
                    return (
                      <div
                        key={term}
                        className="grid grid-cols-[72px_1fr_1fr_36px] sm:grid-cols-[96px_1fr_1fr_40px] gap-2 px-3 py-1.5 items-center"
                      >
                        <span className="text-xs font-mono font-black text-[#1e3a8a] tabular-nums">
                          BNA {term}c
                        </span>
                        <input
                          type="text"
                          inputMode="decimal"
                          aria-label={`BNA ${term} cuotas valor cuota`}
                          value={cVal}
                          onChange={(e) => handleBnaCuotaChange(term, e.target.value)}
                          placeholder="0"
                          className="w-full px-2 py-1.5 border border-slate-200 text-base sm:text-xs font-mono font-bold text-[#111111] tabular-nums focus:outline-none focus:border-[#1e3a8a]"
                        />
                        <input
                          type="text"
                          inputMode="decimal"
                          aria-label={`BNA ${term} cuotas total`}
                          value={tVal}
                          onChange={(e) => handleBnaTotalChange(term, e.target.value)}
                          placeholder="0"
                          className="w-full px-2 py-1.5 border border-slate-200 text-base sm:text-xs font-mono font-semibold text-[#1e3a8a] tabular-nums focus:outline-none focus:border-[#1e3a8a]"
                        />
                        <button
                          type="button"
                          disabled={!hasVal}
                          onClick={() => {
                            setBnaCuotaStrs((p) => ({ ...p, [term]: '' }));
                            setBnaTotalStrs((p) => ({ ...p, [term]: '' }));
                          }}
                          aria-label={`Limpiar BNA ${term} cuotas`}
                          className="min-h-[34px] flex items-center justify-center text-gray-400 hover:text-red-700 disabled:opacity-30 cursor-pointer disabled:cursor-default"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: CHEQUES Y MENONITA */}
          {activeTab === 'cheques' && (
            <div className="space-y-5">
              {/* Condición Menonita (Lista 1 y Lista 2) */}
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-1.5 flex-wrap">
                  <h3 className="text-[11px] font-black uppercase tracking-wider text-[#92400e]">
                    Condición Menonita
                  </h3>
                  <div className="flex items-center gap-1.5">
                    {contadoNum > 0 && (
                      <button
                        type="button"
                        onClick={estimateMenonita1}
                        className="min-h-[34px] px-2.5 py-1 bg-white hover:bg-[#fffbeb] text-[#92400e] border border-[#fcd34d] text-[11px] font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <Calculator className="w-3.5 h-3.5" />
                        <span>Estimar Lista 1</span>
                      </button>
                    )}
                    {(menonita1Str || menonita2Str) && (
                      <button
                        type="button"
                        onClick={() => {
                          setMenonita1Str('');
                          setMenonita2Str('');
                        }}
                        className="min-h-[34px] px-2.5 py-1 bg-white hover:bg-slate-100 text-[#555555] border border-slate-200 text-[11px] font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <Eraser className="w-3.5 h-3.5" />
                        <span>Limpiar</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="bg-white p-2.5 border border-slate-200">
                    <label className="block text-[10px] font-black uppercase tracking-wider text-[#92400e] mb-1">
                      Menonita Lista 1 ($)
                    </label>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={menonita1Str}
                      onChange={(e) => setMenonita1Str(e.target.value)}
                      placeholder="0"
                      className="w-full px-2.5 py-2 sm:py-1.5 border border-slate-200 text-base sm:text-xs font-mono font-bold text-[#111111] tabular-nums focus:outline-none focus:border-[#92400e]"
                    />
                  </div>
                  <div className="bg-white p-2.5 border border-slate-200">
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-[#92400e] mb-1">
                      Menonita Lista 2 ($)
                    </label>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={menonita2Str}
                      onChange={(e) => setMenonita2Str(e.target.value)}
                      placeholder="0"
                      className="w-full px-2.5 py-2 sm:py-1.5 border border-slate-200 text-base sm:text-xs font-mono font-bold text-[#111111] tabular-nums focus:outline-none focus:border-[#92400e]"
                    />
                  </div>
                </div>
              </div>

              {/* Cheques a Plazo */}
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-1.5 flex-wrap">
                  <h3 className="text-[11px] font-black uppercase tracking-wider text-[#262626] flex items-center gap-1.5">
                    <CalendarClock className="w-3.5 h-3.5 text-slate-900" />
                    <span>Cheques a Plazo</span>
                  </h3>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {contadoNum > 0 && (
                      <button
                        type="button"
                        onClick={estimateCoreCheques}
                        className="min-h-[34px] px-2.5 py-1 bg-white hover:bg-slate-100 text-slate-900 border border-slate-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <Calculator className="w-3.5 h-3.5 text-emerald-700" />
                        <span>Estimar 30–120d</span>
                      </button>
                    )}
                    {activeChequesCount > 0 && (
                      <button
                        type="button"
                        onClick={clearAllCheques}
                        className="min-h-[34px] px-2.5 py-1 bg-white hover:bg-slate-100 text-[#555555] border border-slate-200 text-[11px] font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <Eraser className="w-3.5 h-3.5" />
                        <span>Limpiar cheques</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {CORE_CHEQUE_KEYS.map((item) => (
                    <div key={item.key} className="bg-white p-2.5 border border-slate-200">
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-[#333333] mb-1 truncate">
                        {item.label}
                      </label>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={chequeStrs[item.key] || ''}
                        onChange={(e) =>
                          setChequeStrs((prev) => ({ ...prev, [item.key]: e.target.value }))
                        }
                        placeholder="0"
                        className="w-full px-2.5 py-2 sm:py-1.5 border border-slate-200 text-base sm:text-xs font-mono font-bold text-[#111111] tabular-nums focus:outline-none focus:border-slate-800"
                      />
                    </div>
                  ))}
                </div>

                {/* Plazos Extendidos Camión (15/30, 0/150..0/300) */}
                <div>
                  <button
                    type="button"
                    onClick={() => setShowExtendedCheques((v) => !v)}
                    className="min-h-[36px] text-[11px] font-bold text-slate-900 hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    {showExtendedCheques ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {showExtendedCheques
                        ? 'Ocultar plazos extendidos (15/30 a 0/300)'
                        : 'Mostrar plazos extendidos de camión (15/30 a 0/300)'}
                    </span>
                  </button>

                  {showExtendedCheques && (
                    <div className="mt-2 grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      {EXTENDED_CHEQUE_KEYS.map((item) => (
                        <div key={item.key} className="bg-white p-2.5 border border-slate-200">
                          <label className="block text-[10px] font-bold uppercase tracking-wider text-[#555555] mb-1">
                            Cheque {item.label}
                          </label>
                          <input
                            type="text"
                            inputMode="decimal"
                            value={chequeStrs[item.key] || ''}
                            onChange={(e) =>
                              setChequeStrs((prev) => ({ ...prev, [item.key]: e.target.value }))
                            }
                            placeholder="0"
                            className="w-full px-2.5 py-2 sm:py-1.5 border border-slate-200 text-base sm:text-xs font-mono font-bold text-[#111111] tabular-nums focus:outline-none focus:border-slate-800"
                          />
                        </div>
                      ))}

                      {customExtraChequeKeys.map((customKey) => (
                        <div key={customKey} className="bg-white p-2.5 border border-slate-200">
                          <label className="block text-[10px] font-bold uppercase tracking-wider text-[#555555] mb-1">
                            {customKey}
                          </label>
                          <input
                            type="text"
                            inputMode="decimal"
                            value={chequeStrs[customKey] || ''}
                            onChange={(e) =>
                              setChequeStrs((prev) => ({ ...prev, [customKey]: e.target.value }))
                            }
                            placeholder="0"
                            className="w-full px-2.5 py-2 sm:py-1.5 border border-slate-200 text-base sm:text-xs font-mono font-bold text-[#111111] tabular-nums focus:outline-none focus:border-slate-800"
                          />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Planes Alternativos de Camión (10 y 12 Pagos / Valores) */}
              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={() => setShowAltTruckPlans((v) => !v)}
                  className="min-h-[36px] text-[11px] font-black uppercase tracking-wider text-slate-900 hover:underline flex items-center gap-1 cursor-pointer"
                >
                  {showAltTruckPlans ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                  <span>Planes Alternativos Camión (10 Pagos y 12 Valores)</span>
                </button>

                {showAltTruckPlans && (
                  <div className="bg-white p-3 border border-slate-200 space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {/* 10 Pagos */}
                      <div className="p-2.5 bg-slate-100 border border-slate-200 space-y-2">
                        <span className="block text-[10px] font-black uppercase tracking-wider text-slate-900">
                          10 Pagos con Cheques
                        </span>
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[10px] text-[#555555] mb-1">
                              Total 10 Pagos ($)
                            </label>
                            <input
                              type="text"
                              inputMode="decimal"
                              value={cheque10TotalStr}
                              onChange={(e) => handleCheque10TotalChange(e.target.value)}
                              placeholder="0"
                              className="w-full px-2 py-1.5 bg-white border border-slate-200 text-base sm:text-xs font-mono font-bold tabular-nums focus:outline-none focus:border-slate-800"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] text-[#555555] mb-1">
                              Por Cheque ($ x10)
                            </label>
                            <input
                              type="text"
                              inputMode="decimal"
                              value={cheque10CuotaStr}
                              onChange={(e) => handleCheque10CuotaChange(e.target.value)}
                              placeholder="0"
                              className="w-full px-2 py-1.5 bg-white border border-slate-200 text-base sm:text-xs font-mono font-semibold tabular-nums focus:outline-none focus:border-slate-800"
                            />
                          </div>
                        </div>
                      </div>

                      {/* 12 Valores */}
                      <div className="p-2.5 bg-slate-100 border border-slate-200 space-y-2">
                        <span className="block text-[10px] font-black uppercase tracking-wider text-slate-900">
                          12 Valores / Pagos
                        </span>
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[10px] text-[#555555] mb-1">
                              Valor Cuota ($ x12)
                            </label>
                            <input
                              type="text"
                              inputMode="decimal"
                              value={cheque12CuotaStr}
                              onChange={(e) => handleCheque12CuotaChange(e.target.value)}
                              placeholder="0"
                              className="w-full px-2 py-1.5 bg-white border border-slate-200 text-base sm:text-xs font-mono font-bold tabular-nums focus:outline-none focus:border-slate-800"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] text-[#555555] mb-1">
                              Total 12 Valores ($)
                            </label>
                            <input
                              type="text"
                              inputMode="decimal"
                              value={cheque12TotalStr}
                              onChange={(e) => handleCheque12TotalChange(e.target.value)}
                              placeholder="0"
                              className="w-full px-2 py-1.5 bg-white border border-slate-200 text-base sm:text-xs font-mono font-semibold tabular-nums focus:outline-none focus:border-slate-800"
                            />
                          </div>
                        </div>
                      </div>
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-[#555555] mb-1">
                        Detalle Alternativo (opcional)
                      </label>
                      <input
                        type="text"
                        value={chequeInstallmentInfo}
                        onChange={(e) => setChequeInstallmentInfo(e.target.value)}
                        placeholder="Ej. 12 VALORES DE $54.500"
                        className="w-full px-2.5 py-2 sm:py-1.5 bg-slate-100 border border-slate-200 text-base sm:text-xs focus:outline-none focus:border-slate-800"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 4: RESUMEN COMPLETO Y ACCIONES DE BAJA */}
          {activeTab === 'resumen' && (
            <div className="space-y-4">
              <div className="bg-white border border-slate-200 divide-y divide-slate-200">
                {/* Ficha Técnica */}
                <div className="p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-[11px] font-black uppercase tracking-wider text-slate-900">
                      Ficha General
                    </span>
                    <button
                      type="button"
                      onClick={() => setActiveTab('ficha')}
                      className="text-[11px] font-bold text-emerald-700 hover:underline cursor-pointer"
                    >
                      Editar Ficha
                    </button>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                    <div>
                      <span className="block text-[10px] text-[#666666]">Catálogo</span>
                      <span className="font-bold text-slate-900">{getSegmentLabel(segmento)}</span>
                    </div>
                    <div>
                      <span className="block text-[10px] text-[#666666]">Marca y Modelo</span>
                      <span className="font-bold">
                        {marca || '—'} {modelo || ''}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[10px] text-[#666666]">Medida / Rodado</span>
                      <span className="font-mono font-bold tabular-nums">
                        {dimensiones || '—'} ({rodado})
                      </span>
                    </div>
                    <div>
                      <span className="block text-[10px] text-[#666666]">Stock Sucursales</span>
                      <span className="font-mono font-bold tabular-nums">
                        {totalStock} un. (L:{stockLocalNum} · SR:{stockSantaRosaNum} · A:
                        {stockAmericaNum})
                      </span>
                    </div>
                  </div>
                </div>

                {/* Precios Cargados */}
                <div className="p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-[11px] font-black uppercase tracking-wider text-slate-900">
                      Planes Cargados (Sin cálculos automáticos)
                    </span>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => setActiveTab('bancos')}
                        className="text-[11px] font-bold text-emerald-700 hover:underline cursor-pointer"
                      >
                        Editar Bancos
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveTab('cheques')}
                        className="text-[11px] font-bold text-emerald-700 hover:underline cursor-pointer"
                      >
                        Editar Cheques
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                    <div>
                      <span className="block text-[10px] text-[#666666]">Contado</span>
                      <span className="font-mono font-black text-emerald-700 tabular-nums">
                        {contadoNum > 0 ? formatCurrency(contadoNum) : '—'}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[10px] text-[#666666]">Mayorista</span>
                      <span className="font-mono font-bold tabular-nums">
                        {mayoristaNum > 0 ? formatCurrency(mayoristaNum) : '—'}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[10px] text-[#666666]">Ref. c/IVA</span>
                      <span className="font-mono font-bold tabular-nums">
                        {refIvaNum > 0 ? formatCurrency(refIvaNum) : '—'}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[10px] text-[#666666]">Pampa 4 Cuotas</span>
                      <span className="font-mono font-bold tabular-nums">
                        {pampa4CuotaNum > 0 ? `4x ${formatCurrency(pampa4CuotaNum)}` : '—'}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[10px] text-[#666666]">Pampa 20 Cuotas</span>
                      <span className="font-mono font-bold tabular-nums">
                        {pampa20CuotaNum > 0 ? `20x ${formatCurrency(pampa20CuotaNum)}` : '—'}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[10px] text-[#666666]">Menonita L1 / L2</span>
                      <span className="font-mono font-bold tabular-nums">
                        {parseCustomPrice(menonita1Str) > 0
                          ? formatCurrency(parseCustomPrice(menonita1Str))
                          : '—'}
                        {parseCustomPrice(menonita2Str) > 0
                          ? ` / ${formatCurrency(parseCustomPrice(menonita2Str))}`
                          : ''}
                      </span>
                    </div>
                  </div>

                  {/* BNA loaded summary line */}
                  <div className="pt-1 text-[11px] font-mono tabular-nums text-[#1e3a8a]">
                    <span className="font-sans font-bold text-[#333333]">BNA: </span>
                    {BNA_TERMS.filter((t) => parseCustomPrice(bnaCuotaStrs[t] || '') > 0)
                      .map((t) => `${t}x ${formatCurrency(parseCustomPrice(bnaCuotaStrs[t]))}`)
                      .join(' · ') || 'Sin cuotas cargadas'}
                  </div>

                  {/* Cheques loaded summary line */}
                  <div className="text-[11px] font-mono tabular-nums text-[#262626]">
                    <span className="font-sans font-bold text-[#333333]">Cheques: </span>
                    {Object.entries(chequeStrs)
                      .filter(([, v]) => parseCustomPrice(v) > 0)
                      .map(([k, v]) => `${k}: ${formatCurrency(parseCustomPrice(v))}`)
                      .join(' · ') || 'Sin cheques cargados'}
                  </div>

                  {(parseCustomPrice(cheque10TotalStr) > 0 ||
                    parseCustomPrice(cheque12CuotaStr) > 0) && (
                    <div className="text-[11px] font-mono tabular-nums text-slate-900">
                      <span className="font-sans font-bold text-[#333333]">Alternativos: </span>
                      {[
                        parseCustomPrice(cheque10TotalStr) > 0
                          ? `10 pagos ${formatCurrency(parseCustomPrice(cheque10TotalStr))}`
                          : '',
                        parseCustomPrice(cheque12CuotaStr) > 0
                          ? `12 val. ${formatCurrency(parseCustomPrice(cheque12CuotaStr))}`
                          : '',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </div>
                  )}
                </div>
              </div>

              {/* Destructive zone for existing tires */}
              {initialData && onDelete && (
                <div className="pt-1">
                  {!confirmingDelete ? (
                    <button
                      type="button"
                      onClick={() => setConfirmingDelete(true)}
                      className="w-full min-h-[44px] px-3 py-2 bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer transition-colors"
                    >
                      <Trash2 className="w-4 h-4 shrink-0" />
                      <span>Eliminar este neumático</span>
                    </button>
                  ) : (
                    <div className="p-3 bg-red-50 border border-red-300 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-red-900">
                        ¿Confirmás eliminar este neumático del inventario?
                      </span>
                      <div className="flex items-center gap-2 shrink-0 ml-auto">
                        <button
                          type="button"
                          onClick={() => setConfirmingDelete(false)}
                          className="min-h-[38px] px-3 bg-white border border-gray-300 text-gray-700 font-bold text-xs cursor-pointer"
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onDelete(initialData.id);
                            onClose();
                          }}
                          className="min-h-[38px] px-3 bg-red-600 hover:bg-red-700 text-white font-bold text-xs cursor-pointer"
                        >
                          Sí, eliminar
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </form>

        {/* Sticky Footer */}
        <div className="px-3 sm:px-4 py-3 pb-safe bg-slate-200 border-t border-slate-200 grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="min-w-0 min-h-[44px] px-3 sm:px-4 py-2 bg-slate-100 hover:bg-slate-100 text-[#333333] text-xs font-bold uppercase tracking-wider border border-slate-200 transition-colors cursor-pointer flex items-center justify-center whitespace-nowrap shrink-0"
          >
            <span>Cancelar</span>
          </button>
          <button
            type="submit"
            form="tire-modal-form"
            className="min-w-0 min-h-[44px] px-3 sm:px-5 py-2 bg-slate-900 hover:bg-[#1f3b23] text-white font-black text-xs uppercase tracking-wider border border-slate-800 transition-colors flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Save className="w-4 h-4 text-emerald-300 shrink-0" />
            <span className="truncate">{initialData ? 'Guardar Cambios' : 'Agregar Neumático'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
