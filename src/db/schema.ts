import { relations } from 'drizzle-orm';
import {
  pgTable,
  serial,
  text,
  integer,
  doublePrecision,
  jsonb,
  timestamp,
  boolean,
  index,
} from 'drizzle-orm/pg-core';
import type { Tire, PaymentDetails, CommercialConfig, TireSegment, ExtendedPaymentPrices } from '../types.ts';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name'),
  role: text('role').notNull().default('admin'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const adminConfig = pgTable('admin_config', {
  id: integer('id').primaryKey().default(1),
  pinHash: text('pin_hash'),
  masterKeyHash: text('master_key_hash'),
  adminPhoneRaw: text('admin_phone_raw').notNull().default('2954870047'),
  adminPhoneE164: text('admin_phone_e164').notNull().default('5492954870047'),
  adminPhoneFormatted: text('admin_phone_formatted').notNull().default('+54 9 2954 870047'),
  globalSessionVersion: text('global_session_version').notNull().default('1'),
  commercialConfig: jsonb('commercial_config').$type<CommercialConfig | null>(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const sessions = pgTable(
  'sessions',
  {
    tokenHash: text('token_hash').primaryKey(),
    userUid: text('user_uid'),
    username: text('username').notNull(),
    role: text('role').notNull(),
    ip: text('ip').notNull(),
    sessionVersion: text('session_version').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    lastActiveAt: timestamp('last_active_at').defaultNow().notNull(),
    expiresAt: timestamp('expires_at').notNull(),
  },
  (table) => [index('sessions_expires_at_idx').on(table.expiresAt)]
);

export const tires = pgTable(
  'tires',
  {
    id: text('id').primaryKey(),
    sortOrder: integer('sort_order').notNull().default(0),
    marca: text('marca').notNull(),
    modelo: text('modelo').notNull().default(''),
    dimensiones: text('dimensiones').notNull().default(''),
    rodado: text('rodado').notNull().default(''),
    categoria: text('categoria').notNull().default('Auto'),
    segmento: text('segmento').$type<TireSegment>().notNull().default('calle'),
    indice: text('indice').notNull().default(''),
    precioContado: doublePrecision('precio_contado').notNull().default(0),
    precioMayorista: doublePrecision('precio_mayorista'),
    precioReferenciaIva: doublePrecision('precio_referencia_iva'),
    precioMenonita: doublePrecision('precio_menonita'),
    precioMenonita2: doublePrecision('precio_menonita_2'),
    precioCuota4: doublePrecision('precio_cuota_4').notNull().default(0),
    precioCuota20: doublePrecision('precio_cuota_20').notNull().default(0),
    precioCuotaBna3: doublePrecision('precio_cuota_bna_3'),
    precioCuotaBna6: doublePrecision('precio_cuota_bna_6'),
    precioCuotaBna12: doublePrecision('precio_cuota_bna_12'),
    precioCheque30: doublePrecision('precio_cheque_30'),
    precioCheque60: doublePrecision('precio_cheque_60'),
    precioCheque90: doublePrecision('precio_cheque_90'),
    precioCheque120: doublePrecision('precio_cheque_120'),
    extendedPrices: jsonb('extended_prices').$type<ExtendedPaymentPrices | null>(),
    stock: integer('stock').notNull().default(0),
    stockLocal: integer('stock_local').notNull().default(0),
    stockSantaRosa: integer('stock_santa_rosa').notNull().default(0),
    stockAmerica: integer('stock_america').notNull().default(0),
    codigo: text('codigo'),
    descripcion: text('descripcion'),
    origen: text('origen'),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('tires_sort_order_idx').on(table.sortOrder),
    index('tires_marca_idx').on(table.marca),
    index('tires_dimensiones_idx').on(table.dimensiones),
    index('tires_segmento_idx').on(table.segmento),
  ]
);

export const catalogRevisions = pgTable(
  'catalog_revisions',
  {
    id: text('id').primaryKey(),
    timestamp: timestamp('timestamp').defaultNow().notNull(),
    dateDisplay: text('date_display').notNull(),
    author: text('author').notNull().default('Admin'),
    action: text('action').notNull(),
    details: text('details'),
    tiresCount: integer('tires_count').notNull().default(0),
    snapshot: jsonb('snapshot').$type<Tire[] | null>(),
  },
  (table) => [index('catalog_revisions_timestamp_idx').on(table.timestamp)]
);

export const sales = pgTable(
  'sales',
  {
    id: text('id').primaryKey(),
    receiptNumber: text('receipt_number').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    dateDisplay: text('date_display').notNull(),
    timeDisplay: text('time_display').notNull(),
    clientName: text('client_name').notNull(),
    clientDoc: text('client_doc'),
    clientPhone: text('client_phone'),
    clientVehicle: text('client_vehicle'),
    branch: text('branch').notNull(),
    branchName: text('branch_name').notNull(),
    totalUnits: integer('total_units').notNull().default(0),
    subtotalAmount: doublePrecision('subtotal_amount').notNull().default(0),
    discountAmount: doublePrecision('discount_amount').notNull().default(0),
    surchargeAmount: doublePrecision('surcharge_amount').notNull().default(0),
    totalAmount: doublePrecision('total_amount').notNull().default(0),
    paymentDetails: jsonb('payment_details').$type<PaymentDetails>().notNull(),
    operatorUsername: text('operator_username').notNull(),
    notes: text('notes'),
    status: text('status').notNull().default('completada'),
    delivered: boolean('delivered').notNull().default(false),
    deliveredAt: timestamp('delivered_at'),
    deliveredBy: text('delivered_by'),
    cancelReason: text('cancel_reason'),
    cancelledAt: timestamp('cancelled_at'),
    cancelledBy: text('cancelled_by'),
    shiftId: text('shift_id'),
  },
  (table) => [
    index('sales_created_at_idx').on(table.createdAt),
    index('sales_status_idx').on(table.status),
    index('sales_receipt_idx').on(table.receiptNumber),
  ]
);

export const saleItems = pgTable(
  'sale_items',
  {
    id: serial('id').primaryKey(),
    saleId: text('sale_id')
      .references(() => sales.id, { onDelete: 'cascade' })
      .notNull(),
    tireId: text('tire_id').notNull(),
    marca: text('marca').notNull(),
    modelo: text('modelo').notNull(),
    dimensiones: text('dimensiones').notNull(),
    indice: text('indice'),
    quantity: integer('quantity').notNull(),
    unitPrice: doublePrecision('unit_price').notNull(),
    subtotal: doublePrecision('subtotal').notNull(),
    branch: text('branch').notNull(),
    priceType: text('price_type'),
  },
  (table) => [index('sale_items_sale_id_idx').on(table.saleId)]
);

export const cashShifts = pgTable(
  'cash_shifts',
  {
    id: text('id').primaryKey(),
    date: text('date').notNull(),
    branch: text('branch').notNull().default('all'),
    branchName: text('branch_name').notNull().default('Todas las Sucursales'),
    openedAt: timestamp('opened_at').defaultNow().notNull(),
    closedAt: timestamp('closed_at'),
    openedBy: text('opened_by').notNull(),
    closedBy: text('closed_by'),
    initialCash: doublePrecision('initial_cash').notNull().default(0),
    expectedCash: doublePrecision('expected_cash').notNull().default(0),
    actualCash: doublePrecision('actual_cash'),
    difference: doublePrecision('difference'),
    totalCashSales: doublePrecision('total_cash_sales').notNull().default(0),
    totalCardSales: doublePrecision('total_card_sales').notNull().default(0),
    totalTransferSales: doublePrecision('total_transfer_sales').notNull().default(0),
    totalChequeSales: doublePrecision('total_cheque_sales').notNull().default(0),
    totalOtherSales: doublePrecision('total_other_sales').notNull().default(0),
    totalSalesCount: integer('total_sales_count').notNull().default(0),
    notes: text('notes'),
    isClosed: boolean('is_closed').notNull().default(false),
  },
  (table) => [
    index('cash_shifts_opened_at_idx').on(table.openedAt),
    index('cash_shifts_is_closed_idx').on(table.isClosed),
  ]
);

export const salesRelations = relations(sales, ({ many }) => ({
  items: many(saleItems),
}));

export const saleItemsRelations = relations(saleItems, ({ one }) => ({
  sale: one(sales, {
    fields: [saleItems.saleId],
    references: [sales.id],
  }),
}));
