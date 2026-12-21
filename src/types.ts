export type VehicleCategory = 'Auto' | 'SUV / 4x4' | 'Utilitario' | 'Camión';

export type TireSegment = 'calle' | 'camion';

export interface ExtendedPaymentPrices {
  referenciaIva?: number;
  menonita1?: number;
  menonita2?: number;
  pampaTotals?: {
    c4?: number;
    c20?: number;
  };
  bnaTotals?: Record<number, number>; // e.g. { 3, 6, 9, 12, 15, 18, 20 }
  bnaCuotas?: Record<number, number>; // per installment for 3, 6, 9, 12, 15, 18, 20
  cheques?: Record<string, number>;   // e.g. { "15/30": ..., "0/60": ..., ..., "0/300": ... }
  cheque10Total?: number;
  cheque10Cuota?: number;
  cheque12Total?: number;
  cheque12Cuota?: number;
  chequeInstallmentInfo?: string;
  tecno?: string;
  traccion?: string;
  sourceSheets?: string[];
  winningContadoSource?: string;
}

export type StockBranch = 'all' | 'local' | 'santaRosa' | 'america';

export type StockStatusFilter = 'all' | 'in_stock' | 'out_of_stock';

export interface Tire {
  id: string;
  marca: string;
  modelo: string;
  dimensiones: string; // e.g. "205/55 R16"
  rodado: string;      // e.g. "R16"
  categoria: VehicleCategory;
  segmento?: TireSegment; // 'calle' (Auto/SUV/Utilitario) | 'camion' (Pesado/TBR)
  indice: string;      // e.g. "91V"
  precioContado: number; // Cash price in ARS ($)
  precioMayorista?: number; // Precio mayorista especial
  precioReferenciaIva?: number; // Precio Base Referencia con IVA
  precioMenonita?: number;  // Precio condición/pago Menonita (lista 1)
  precioMenonita2?: number; // Precio lista Menonita 2
  precioCuota4: number;  // Valor de cada una de las 4 cuotas (Banco Pampa)
  precioCuota20: number; // Valor de cada una de las 20 cuotas (Banco Pampa)
  
  // Banco Nación (BNA) Cuotas
  precioCuotaBNA3?: number;  // Valor de cada una de las 3 cuotas BNA
  precioCuotaBNA6?: number;  // Valor de cada una de las 6 cuotas BNA
  precioCuotaBNA12?: number; // Valor de cada una de las 12 cuotas BNA

  // Cheques a varios plazos
  precioCheque30?: number;   // Precio con cheque 0-30 días
  precioCheque60?: number;   // Precio con cheque 60 días
  precioCheque90?: number;   // Precio con cheque 90 días
  precioCheque120?: number;  // Precio con cheque 120 días

  // Planes completos cargados desde las distintas hojas Excel
  extendedPrices?: ExtendedPaymentPrices;

  stock: number;         // Stock Total (suma de Local + Santa Rosa + América)
  stockLocal?: number;   // Stock en sucursal Local / Casa Central
  stockSantaRosa?: number; // Stock en depósito Santa Rosa (La Pampa)
  stockAmerica?: number;   // Stock en depósito América (Buenos Aires)
  codigo?: string;
  descripcion?: string;
  origen?: string; // Nombre de la hoja o página de origen en el Excel
}

export type ColumnKey =
  | 'marca'
  | 'modelo'
  | 'dimensiones'
  | 'rodado'
  | 'categoria'
  | 'segmento'
  | 'precioContado'
  | 'precioMayorista'
  | 'precioReferenciaIva'
  | 'precioMenonita'
  | 'precioMenonita2'
  | 'precioCuota4'
  | 'precioCuota20'
  | 'precioCuotaBNA3'
  | 'precioCuotaBNA6'
  | 'precioCuotaBNA12'
  | 'precioCheque30'
  | 'precioCheque60'
  | 'precioCheque90'
  | 'precioCheque120'
  | 'stock'
  | 'stockLocal'
  | 'stockSantaRosa'
  | 'stockAmerica';

export interface ColumnFilterState {
  // Set of selected exact values; if null or empty, no filtering on this column
  selectedValues?: string[];
  searchQuery?: string;
  minNumber?: number;
  maxNumber?: number;
}

export interface SortState {
  key: ColumnKey | null;
  direction: 'asc' | 'desc';
}

export type FlyerTheme = 'geometric-balance' | 'dark-racing' | 'amber-industry' | 'clean-minimal' | 'electric-cyan';

export interface FlyerSettings {
  storeName: string;
  subtitle: string;
  promoBadge: string;
  whatsapp: string;
  address: string;
  theme: FlyerTheme;
  highlightCuotas: 'both' | 'cuota4' | 'cuota20' | 'bna' | 'cheques' | 'cheques10' | 'menonita';
  showContado: boolean;
  notes: string;
}

export interface AuthUser {
  username: string;
  role: string;
  phone: string;
  authenticatedAt: number;
}

export type PaymentMethodType =
  | 'efectivo'
  | 'transferencia'
  | 'debito'
  | 'mayorista'
  | 'credito_1_pago'
  | 'credito_4_pagos'
  | 'credito_20_pagos'
  | 'bna_3_pagos'
  | 'bna_6_pagos'
  | 'bna_9_pagos'
  | 'bna_12_pagos'
  | 'bna_15_pagos'
  | 'bna_18_pagos'
  | 'bna_20_pagos'
  | 'cheque'
  | 'cheque_15_30'
  | 'cheque_30'
  | 'cheque_60'
  | 'cheque_90'
  | 'cheque_120'
  | 'cheque_150'
  | 'cheque_180'
  | 'cheque_210'
  | 'cheque_240'
  | 'cheque_270'
  | 'cheque_300'
  | 'cheque_10_pagos'
  | 'cheque_12_valores'
  | 'menonita'
  | 'menonita_2'
  | 'mp_qr'
  | 'mp_tarjeta'
  | 'dividido';

export type SinglePaymentMethod = Exclude<PaymentMethodType, 'dividido'>;

export interface PaymentSplitItem {
  id: string;
  method: SinglePaymentMethod;
  amount: number;
  chequePlazos?: string;
  chequeBanco?: string;
  chequeNumero?: string;
  transferRef?: string;
  mpType?: 'qr' | 'tarjeta';
  mpOperationId?: string;
  cardBrand?: string;
  cardCoupon?: string;
  notes?: string;
}

export interface PaymentDetails {
  method: PaymentMethodType;
  // Cheque specific fields
  chequePlazos?: string; // e.g. "30 días", "30/60/90 días", "60 días", "120 días", etc.
  chequeBanco?: string;
  chequeNumero?: string;
  // Transfer specific fields
  transferRef?: string;
  // Mercado Pago specific fields
  mpType?: 'qr' | 'tarjeta';
  mpOperationId?: string;
  // Card / terminal details
  cardBrand?: string;
  cardCoupon?: string;
  // General notes/details
  observaciones?: string;
  // Split payment list
  isSplit?: boolean;
  splits?: PaymentSplitItem[];
}

export interface SaleItem {
  tireId: string;
  marca: string;
  modelo: string;
  dimensiones: string;
  indice?: string;
  quantity: number;
  unitPrice: number;
  subtotal: number;
  branch: 'local' | 'santaRosa' | 'america' | 'total' | 'pendiente';
  pendingQty?: number;
  priceType?:
    | 'contado'
    | 'cuota1'
    | 'cuota4'
    | 'cuota20'
    | 'bna3'
    | 'bna6'
    | 'bna9'
    | 'bna12'
    | 'bna15'
    | 'bna18'
    | 'bna20'
    | 'cheque15_30'
    | 'cheque30'
    | 'cheque60'
    | 'cheque90'
    | 'cheque120'
    | 'cheque150'
    | 'cheque180'
    | 'cheque210'
    | 'cheque240'
    | 'cheque270'
    | 'cheque300'
    | 'cheque10'
    | 'cheque12'
    | 'menonita'
    | 'menonita2'
    | 'mayorista'
    | 'referenciaIva'
    | 'custom';
}

export interface Sale {
  id: string;
  receiptNumber: string; // e.g. #VTA-2026-0001
  createdAt: string; // ISO string
  dateDisplay: string;
  timeDisplay: string;
  clientName: string;
  clientDoc?: string; // DNI o CUIT
  clientPhone?: string;
  clientVehicle?: string; // Vehículo / Patente / Modelo
  branch: 'local' | 'santaRosa' | 'america' | 'total';
  branchName: string;
  items: SaleItem[];
  totalUnits: number;
  subtotalAmount?: number;
  discountAmount?: number;
  surchargeAmount?: number;
  totalAmount: number;
  paymentDetails: PaymentDetails;
  operatorUsername: string;
  notes?: string;
  status: 'completada' | 'anulada';
  delivered?: boolean;
  deliveredAt?: string;
  deliveredBy?: string;
  cancelReason?: string;
  cancelledAt?: string;
  cancelledBy?: string;
  shiftId?: string;
  allowStockShortage?: boolean;
}

export interface CommercialConfig {
  rates: {
    pampa4RecargoPercent: number; // default: 10
    pampa20Sobre4Percent: number; // default: 20
    bna3Percent: number; // default: 12
    bna6Percent: number; // default: 22
    bna12Percent: number; // default: 42
    cheque30Percent: number; // default: 5
    cheque60Percent: number; // default: 10
    cheque90Percent: number; // default: 18
    cheque120Percent: number; // default: 26
    menonitaPercent: number; // default: 7
    mayoristaDiscountPercent: number; // default: 15
    bnaRates?: Record<number, number>; // BNA direct rates: 3, 6, 9, 12, 15, 18, 20
  };
  businessInfo: {
    companyName: string;
    cuit: string;
    address: string;
    phone: string;
    whatsapp: string;
    receiptFooterNote: string;
  };
  salesSettings: {
    invoicePrefix: string;
    defaultBranch: 'local' | 'santaRosa' | 'america';
    allowNegativeStock: boolean;
    activePaymentMethods: string[];
    suggestedInitialCash: number;
  };
}

export interface CashRegisterShift {
  id: string;
  date: string; // YYYY-MM-DD
  branch?: 'local' | 'santaRosa' | 'america' | 'all';
  branchName?: string;
  openedAt: string; // ISO
  closedAt?: string; // ISO
  openedBy: string;
  closedBy?: string;
  initialCash: number;
  expectedCash: number;
  actualCash?: number;
  difference?: number;
  totalCashSales: number;
  totalCardSales: number;
  totalTransferSales: number;
  totalChequeSales: number;
  totalOtherSales: number;
  totalSalesCount: number;
  notes?: string;
  isClosed: boolean;
}

export interface CatalogRevision {
  id: string;
  timestamp: string;
  dateDisplay: string;
  author: string;
  action: string;
  details?: string;
  tiresCount: number;
  tires: Tire[];
  isChunked?: boolean;
  chunkCount?: number;
  pendingSync?: boolean;
  quotaExceeded?: boolean;
  cloudError?: string;
}

