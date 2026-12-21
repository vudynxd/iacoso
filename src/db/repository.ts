import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { asc, desc, eq, gt, sql, inArray } from 'drizzle-orm';
import { db } from './index.ts';
import {
  adminConfig,
  cashShifts,
  catalogRevisions,
  saleItems,
  sales,
  sessions,
  tires,
} from './schema.ts';
import type {
  CashRegisterShift,
  CatalogRevision,
  CommercialConfig,
  PaymentDetails,
  Sale,
  SaleItem,
  Tire,
  TireSegment,
  VehicleCategory,
} from '../types.ts';
import { inferTireSegment } from '../utils/tireSegment.ts';

const SESSION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const MAX_STORED_SNAPSHOTS = 150; // Keeps DB compact while preserving full audit history
const BATCH_SIZE = 250;

// ==========================================
// CRYPTO & HASHING HELPERS
// ==========================================

export function hashSecret(plain: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plain.trim(), salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifySecretTimingSafe(plain: string, storedHash: string): boolean {
  if (!plain || !storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  try {
    const keyBuf = Buffer.from(keyHex, 'hex');
    const derived = crypto.scryptSync(plain.trim(), salt, 64);
    if (keyBuf.length !== derived.length) return false;
    return crypto.timingSafeEqual(keyBuf, derived);
  } catch {
    return false;
  }
}

export function verifyPlainTimingSafe(provided: string, expected: string): boolean {
  if (!provided || !expected) return false;
  const a = crypto.createHash('sha256').update(provided.trim()).digest();
  const b = crypto.createHash('sha256').update(expected.trim()).digest();
  return crypto.timingSafeEqual(a, b);
}

export function hashSessionToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function generateSecureSessionToken(): string {
  return 'cotta_sec_' + crypto.randomBytes(32).toString('hex');
}

// ==========================================
// ROW <-> DOMAIN MAPPERS
// ==========================================

function mapRowToTire(row: typeof tires.$inferSelect): Tire {
  const inferred = inferTireSegment({
    categoria: row.categoria,
    dimensiones: row.dimensiones,
    rodado: row.rodado,
    modelo: row.modelo,
    descripcion: row.descripcion || undefined,
    origen: row.origen || undefined,
    marca: row.marca,
    extendedPrices: row.extendedPrices || undefined,
  });

  const segmento: TireSegment =
    row.segmento === 'camion'
      ? 'camion'
      : row.segmento === 'calle'
      ? inferred === 'camion' && !row.extendedPrices
        ? 'camion'
        : 'calle'
      : inferred;

  const tire: Tire = {
    id: row.id,
    marca: row.marca,
    modelo: row.modelo,
    dimensiones: row.dimensiones,
    rodado: row.rodado,
    categoria: (row.categoria as VehicleCategory) || (segmento === 'camion' ? 'Camión' : 'Auto'),
    segmento,
    indice: row.indice,
    precioContado: row.precioContado,
    precioCuota4: row.precioCuota4,
    precioCuota20: row.precioCuota20,
    stock: row.stock,
    stockLocal: row.stockLocal,
    stockSantaRosa: row.stockSantaRosa,
    stockAmerica: row.stockAmerica,
  };

  if (row.precioMayorista !== null && row.precioMayorista !== undefined) tire.precioMayorista = row.precioMayorista;
  if (row.precioReferenciaIva !== null && row.precioReferenciaIva !== undefined) tire.precioReferenciaIva = row.precioReferenciaIva;
  if (row.precioMenonita !== null && row.precioMenonita !== undefined) tire.precioMenonita = row.precioMenonita;
  if (row.precioMenonita2 !== null && row.precioMenonita2 !== undefined) tire.precioMenonita2 = row.precioMenonita2;
  if (row.precioCuotaBna3 !== null && row.precioCuotaBna3 !== undefined) tire.precioCuotaBNA3 = row.precioCuotaBna3;
  if (row.precioCuotaBna6 !== null && row.precioCuotaBna6 !== undefined) tire.precioCuotaBNA6 = row.precioCuotaBna6;
  if (row.precioCuotaBna12 !== null && row.precioCuotaBna12 !== undefined) tire.precioCuotaBNA12 = row.precioCuotaBna12;
  if (row.precioCheque30 !== null && row.precioCheque30 !== undefined) tire.precioCheque30 = row.precioCheque30;
  if (row.precioCheque60 !== null && row.precioCheque60 !== undefined) tire.precioCheque60 = row.precioCheque60;
  if (row.precioCheque90 !== null && row.precioCheque90 !== undefined) tire.precioCheque90 = row.precioCheque90;
  if (row.precioCheque120 !== null && row.precioCheque120 !== undefined) tire.precioCheque120 = row.precioCheque120;
  if (row.extendedPrices) tire.extendedPrices = row.extendedPrices;
  if (row.codigo) tire.codigo = row.codigo;
  if (row.descripcion) tire.descripcion = row.descripcion;
  if (row.origen) tire.origen = row.origen;

  return tire;
}

function mapTireToInsertRow(tire: Tire, sortOrder: number): typeof tires.$inferInsert {
  const stockLocal = Number(tire.stockLocal ?? 0);
  const stockSantaRosa = Number(tire.stockSantaRosa ?? 0);
  const stockAmerica = Number(tire.stockAmerica ?? 0);
  const sumBranches = stockLocal + stockSantaRosa + stockAmerica;
  const stockTotal =
    tire.stock !== undefined && tire.stock !== null
      ? Number(tire.stock)
      : sumBranches;
  const segmento = inferTireSegment(tire);

  return {
    id: String(tire.id || `tire-${Date.now()}-${sortOrder}`),
    sortOrder,
    marca: String(tire.marca || 'Genérica'),
    modelo: String(tire.modelo || ''),
    dimensiones: String(tire.dimensiones || ''),
    rodado: String(tire.rodado || ''),
    categoria: String(tire.categoria || (segmento === 'camion' ? 'Camión' : 'Auto')),
    segmento,
    indice: String(tire.indice || ''),
    precioContado: Number(tire.precioContado || 0),
    precioMayorista: tire.precioMayorista && tire.precioMayorista > 0 ? tire.precioMayorista : null,
    precioReferenciaIva:
      tire.precioReferenciaIva !== undefined
        ? tire.precioReferenciaIva > 0
          ? tire.precioReferenciaIva
          : null
        : tire.extendedPrices?.referenciaIva && tire.extendedPrices.referenciaIva > 0
        ? tire.extendedPrices.referenciaIva
        : null,
    precioMenonita:
      tire.precioMenonita !== undefined
        ? tire.precioMenonita > 0
          ? tire.precioMenonita
          : null
        : tire.extendedPrices?.menonita1 && tire.extendedPrices.menonita1 > 0
        ? tire.extendedPrices.menonita1
        : null,
    precioMenonita2:
      tire.precioMenonita2 !== undefined
        ? tire.precioMenonita2 > 0
          ? tire.precioMenonita2
          : null
        : tire.extendedPrices?.menonita2 && tire.extendedPrices.menonita2 > 0
        ? tire.extendedPrices.menonita2
        : null,
    precioCuota4: Number(tire.precioCuota4 || 0),
    precioCuota20: Number(tire.precioCuota20 || 0),
    precioCuotaBna3: tire.precioCuotaBNA3 && tire.precioCuotaBNA3 > 0 ? tire.precioCuotaBNA3 : null,
    precioCuotaBna6: tire.precioCuotaBNA6 && tire.precioCuotaBNA6 > 0 ? tire.precioCuotaBNA6 : null,
    precioCuotaBna12: tire.precioCuotaBNA12 && tire.precioCuotaBNA12 > 0 ? tire.precioCuotaBNA12 : null,
    precioCheque30: tire.precioCheque30 && tire.precioCheque30 > 0 ? tire.precioCheque30 : null,
    precioCheque60: tire.precioCheque60 && tire.precioCheque60 > 0 ? tire.precioCheque60 : null,
    precioCheque90: tire.precioCheque90 && tire.precioCheque90 > 0 ? tire.precioCheque90 : null,
    precioCheque120: tire.precioCheque120 && tire.precioCheque120 > 0 ? tire.precioCheque120 : null,
    extendedPrices: tire.extendedPrices ?? null,
    stock: Math.max(0, Math.round(stockTotal)),
    stockLocal: Math.max(0, Math.round(stockLocal)),
    stockSantaRosa: Math.max(0, Math.round(stockSantaRosa)),
    stockAmerica: Math.max(0, Math.round(stockAmerica)),
    codigo: tire.codigo ?? null,
    descripcion: tire.descripcion ?? null,
    origen: tire.origen ?? null,
    updatedAt: new Date(),
  };
}

function formatDateDisplayEsAr(date: Date): string {
  return date.toLocaleString('es-AR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function makeRevisionId(now: Date): string {
  return `rev_${now.getTime()}_${crypto.randomBytes(3).toString('hex')}`;
}

type DbExecutor = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];

async function insertTiresBatched(tx: DbExecutor, list: Tire[]): Promise<void> {
  if (list.length === 0) return;
  const seenIds = new Set<string>();
  const uniqueRows = list.map((t, index) => {
    const row = mapTireToInsertRow(t, index);
    if (seenIds.has(row.id)) {
      let suffix = 2;
      while (seenIds.has(`${row.id}-${suffix}`)) {
        suffix++;
      }
      row.id = `${row.id}-${suffix}`;
    }
    seenIds.add(row.id);
    return row;
  });

  for (let i = 0; i < uniqueRows.length; i += BATCH_SIZE) {
    const batch = uniqueRows.slice(i, i + BATCH_SIZE);
    await tx.insert(tires).values(batch).onConflictDoNothing();
  }
}

async function recordRevisionInTx(
  tx: DbExecutor,
  snapshotList: Tire[],
  author: string,
  action: string,
  details?: string
): Promise<CatalogRevision> {
  const now = new Date();
  const id = makeRevisionId(now);
  const dateDisplay = formatDateDisplayEsAr(now);

  await tx.insert(catalogRevisions).values({
    id,
    timestamp: now,
    dateDisplay,
    author: author || 'Admin',
    action: action || 'Modificación de catálogo / stock',
    details: details || null,
    tiresCount: snapshotList.length,
    snapshot: snapshotList,
  });

  // Compact oldest snapshots beyond MAX_STORED_SNAPSHOTS while keeping metadata permanently
  const oldWithSnapshots = await tx
    .select({ id: catalogRevisions.id })
    .from(catalogRevisions)
    .orderBy(desc(catalogRevisions.timestamp))
    .offset(MAX_STORED_SNAPSHOTS)
    .limit(20);

  if (oldWithSnapshots.length > 0) {
    await tx
      .update(catalogRevisions)
      .set({ snapshot: null })
      .where(
        inArray(
          catalogRevisions.id,
          oldWithSnapshots.map((r) => r.id)
        )
      );
  }

  return {
    id,
    timestamp: now.toISOString(),
    dateDisplay,
    author: author || 'Admin',
    action: action || 'Modificación de catálogo / stock',
    ...(details ? { details } : {}),
    tiresCount: snapshotList.length,
    tires: [], // Metadata only returned to keep responses lightweight; full snapshot loaded on demand
    isChunked: true,
    pendingSync: false,
  };
}

// ==========================================
// ADMIN CONFIG, SETUP & SESSION REPOSITORY
// ==========================================

async function ensureAdminConfigRow() {
  const existing = await db.select().from(adminConfig).where(eq(adminConfig.id, 1)).limit(1);
  if (existing.length > 0) return existing[0];

  const inserted = await db
    .insert(adminConfig)
    .values({
      id: 1,
      globalSessionVersion: String(Date.now()),
      updatedAt: new Date(),
    })
    .onConflictDoNothing()
    .returning();

  if (inserted.length > 0) return inserted[0];
  const retry = await db.select().from(adminConfig).where(eq(adminConfig.id, 1)).limit(1);
  return retry[0];
}

export async function getAuthSetupStatus(): Promise<{
  needsInitialPinSetup: boolean;
  adminPhoneFormatted: string;
  adminPhoneRaw: string;
  adminPhoneE164: string;
  globalSessionVersion: string;
}> {
  try {
    const row = await ensureAdminConfigRow();
    const envPin = (process.env.ADMIN_ACCESS_PIN || '').trim();
    const hasConfiguredPin = Boolean(envPin || row?.pinHash);

    return {
      needsInitialPinSetup: !hasConfiguredPin,
      adminPhoneFormatted: row?.adminPhoneFormatted || '+54 9 2954 870047',
      adminPhoneRaw: row?.adminPhoneRaw || '2954870047',
      adminPhoneE164: row?.adminPhoneE164 || '5492954870047',
      globalSessionVersion: row?.globalSessionVersion || '1',
    };
  } catch (error) {
    console.error('Database error in getAuthSetupStatus:', error);
    throw new Error('No se pudo consultar el estado de seguridad.', { cause: error });
  }
}

export async function claimInitialAdminPin(
  pin: string,
  masterKey?: string
): Promise<{ claimed: boolean; reason?: string }> {
  try {
    const envPin = (process.env.ADMIN_ACCESS_PIN || '').trim();
    if (envPin) {
      return { claimed: false, reason: 'El PIN ya está configurado por variable de entorno.' };
    }

    const pinHash = hashSecret(pin);
    const masterKeyHash = masterKey && masterKey.trim().length >= 6 ? hashSecret(masterKey) : null;

    const result = await db.transaction(async (tx) => {
      await tx
        .insert(adminConfig)
        .values({ id: 1, globalSessionVersion: String(Date.now()), updatedAt: new Date() })
        .onConflictDoNothing();

      const rows = await tx.select().from(adminConfig).where(eq(adminConfig.id, 1)).limit(1);
      if (rows[0]?.pinHash) {
        return { claimed: false, reason: 'El PIN de administrador ya fue configurado previamente.' };
      }

      await tx
        .update(adminConfig)
        .set({
          pinHash,
          ...(masterKeyHash ? { masterKeyHash } : {}),
          updatedAt: new Date(),
        })
        .where(eq(adminConfig.id, 1));

      return { claimed: true };
    });

    return result;
  } catch (error) {
    console.error('Database error in claimInitialAdminPin:', error);
    throw new Error('No se pudo configurar el PIN inicial.', { cause: error });
  }
}

export async function verifyAdminPin(pin: string): Promise<{
  valid: boolean;
  needsInitialSetup?: boolean;
  adminPhoneFormatted: string;
}> {
  try {
    const row = await ensureAdminConfigRow();
    const envPin = (process.env.ADMIN_ACCESS_PIN || '').trim();
    const adminPhoneFormatted = row?.adminPhoneFormatted || '+54 9 2954 870047';

    if (envPin) {
      return {
        valid: verifyPlainTimingSafe(pin, envPin),
        adminPhoneFormatted,
      };
    }

    if (!row?.pinHash) {
      return {
        valid: false,
        needsInitialSetup: true,
        adminPhoneFormatted,
      };
    }

    return {
      valid: verifySecretTimingSafe(pin, row.pinHash),
      adminPhoneFormatted,
    };
  } catch (error) {
    console.error('Database error in verifyAdminPin:', error);
    throw new Error('Error al validar el PIN de seguridad.', { cause: error });
  }
}

export async function verifyAdminMasterKey(masterKey: string): Promise<{
  valid: boolean;
  adminPhoneFormatted: string;
}> {
  try {
    const row = await ensureAdminConfigRow();
    const envMaster = (process.env.ADMIN_MASTER_KEY || '').trim();
    const adminPhoneFormatted = row?.adminPhoneFormatted || '+54 9 2954 870047';

    if (envMaster) {
      return {
        valid: verifyPlainTimingSafe(masterKey, envMaster),
        adminPhoneFormatted,
      };
    }

    if (!row?.masterKeyHash) {
      return {
        valid: false,
        adminPhoneFormatted,
      };
    }

    return {
      valid: verifySecretTimingSafe(masterKey, row.masterKeyHash),
      adminPhoneFormatted,
    };
  } catch (error) {
    console.error('Database error in verifyAdminMasterKey:', error);
    throw new Error('Error al validar la Clave Maestra.', { cause: error });
  }
}

export async function updateAdminCredentials(params: {
  newPin?: string;
  newMasterKey?: string;
}): Promise<void> {
  try {
    await ensureAdminConfigRow();
    const updates: Partial<typeof adminConfig.$inferInsert> = {
      updatedAt: new Date(),
    };
    if (params.newPin && /^\d{6}$/.test(params.newPin.trim())) {
      updates.pinHash = hashSecret(params.newPin.trim());
    }
    if (params.newMasterKey && params.newMasterKey.trim().length >= 6) {
      updates.masterKeyHash = hashSecret(params.newMasterKey.trim());
    }
    await db.update(adminConfig).set(updates).where(eq(adminConfig.id, 1));
  } catch (error) {
    console.error('Database error in updateAdminCredentials:', error);
    throw new Error('No se pudieron actualizar las credenciales.', { cause: error });
  }
}

export async function createSessionRecord(params: {
  username: string;
  role: string;
  ip: string;
  userUid?: string;
}): Promise<{ token: string; sessionVersion: string }> {
  try {
    const config = await ensureAdminConfigRow();
    const sessionVersion = config?.globalSessionVersion || String(Date.now());
    const rawToken = generateSecureSessionToken();
    const tokenHash = hashSessionToken(rawToken);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);

    await db.insert(sessions).values({
      tokenHash,
      userUid: params.userUid || null,
      username: params.username,
      role: params.role,
      ip: params.ip,
      sessionVersion,
      createdAt: now,
      lastActiveAt: now,
      expiresAt,
    });

    return { token: rawToken, sessionVersion };
  } catch (error) {
    console.error('Database error in createSessionRecord:', error);
    throw new Error('No se pudo crear la sesión de usuario.', { cause: error });
  }
}

export async function validateSessionToken(
  rawToken: string,
  clientSessionVersion?: string
): Promise<(typeof sessions.$inferSelect) | null> {
  try {
    const tokenHash = hashSessionToken(rawToken);
    const now = new Date();

    const rows = await db
      .select()
      .from(sessions)
      .where(eq(sessions.tokenHash, tokenHash))
      .limit(1);

    const session = rows[0];
    if (!session) return null;

    if (session.expiresAt.getTime() <= now.getTime()) {
      await db.delete(sessions).where(eq(sessions.tokenHash, tokenHash));
      return null;
    }

    const config = await ensureAdminConfigRow();
    const currentGlobalVersion = Number(config?.globalSessionVersion || '1');
    if (Number(session.sessionVersion) < currentGlobalVersion) {
      await db.delete(sessions).where(eq(sessions.tokenHash, tokenHash));
      return null;
    }
    if (clientSessionVersion && Number(clientSessionVersion) > 0 && Number(clientSessionVersion) < currentGlobalVersion) {
      return null;
    }

    // Throttle sliding expiry / lastActiveAt updates (max once every 60s) to keep SQL writes minimal
    if (now.getTime() - session.lastActiveAt.getTime() > 60_000) {
      const nextExpiresAt = new Date(now.getTime() + SESSION_TTL_MS);
      await db
        .update(sessions)
        .set({ lastActiveAt: now, expiresAt: nextExpiresAt })
        .where(eq(sessions.tokenHash, tokenHash));
    }

    return session;
  } catch (error) {
    console.error('Database error in validateSessionToken:', error);
    throw new Error('Error al verificar la sesión.', { cause: error });
  }
}

export async function revokeAllSessions(): Promise<string> {
  try {
    const newVersion = String(Date.now());
    await ensureAdminConfigRow();
    await db.transaction(async (tx) => {
      await tx
        .update(adminConfig)
        .set({ globalSessionVersion: newVersion, updatedAt: new Date() })
        .where(eq(adminConfig.id, 1));
      await tx.delete(sessions);
    });
    return newVersion;
  } catch (error) {
    console.error('Database error in revokeAllSessions:', error);
    throw new Error('Error al cerrar sesiones globales.', { cause: error });
  }
}

export async function cleanupExpiredSessions(): Promise<void> {
  try {
    await db.delete(sessions).where(gt(sql`NOW()`, sessions.expiresAt));
  } catch {
    // Non-critical housekeeping
  }
}

// ==========================================
// COMMERCIAL CONFIG SYNC
// ==========================================

export async function getCommercialConfigFromDb(): Promise<CommercialConfig | null> {
  try {
    const row = await ensureAdminConfigRow();
    return row?.commercialConfig || null;
  } catch (error) {
    console.error('Database error in getCommercialConfigFromDb:', error);
    throw new Error('No se pudo leer la configuración comercial.', { cause: error });
  }
}

export async function saveCommercialConfigToDb(config: CommercialConfig): Promise<void> {
  try {
    await ensureAdminConfigRow();
    await db
      .update(adminConfig)
      .set({ commercialConfig: config, updatedAt: new Date() })
      .where(eq(adminConfig.id, 1));
  } catch (error) {
    console.error('Database error in saveCommercialConfigToDb:', error);
    throw new Error('No se pudo guardar la configuración comercial.', { cause: error });
  }
}

// ==========================================
// TIRES CATALOG REPOSITORY (ROW-LEVEL SQL)
// ==========================================

export async function listAllTires(): Promise<Tire[]> {
  try {
    const rows = await db
      .select()
      .from(tires)
      .orderBy(asc(tires.sortOrder), asc(tires.id));
    return rows.map(mapRowToTire);
  } catch (error) {
    console.error('Database error in listAllTires:', error);
    throw new Error('No se pudo cargar el catálogo de neumáticos.', { cause: error });
  }
}

export async function createSingleTire(
  tireInput: Tire,
  author: string
): Promise<{ tire: Tire; revision: CatalogRevision }> {
  try {
    return await db.transaction(async (tx) => {
      // Shift existing sortOrder or place new tire at top (sortOrder = min - 1)
      const minRow = await tx
        .select({ minOrder: sql<number>`COALESCE(MIN(${tires.sortOrder}), 0)` })
        .from(tires);
      const nextOrder = Number(minRow[0]?.minOrder ?? 0) - 1;

      const rowToInsert = mapTireToInsertRow(tireInput, nextOrder);
      const [inserted] = await tx.insert(tires).values(rowToInsert).returning();
      const createdTire = mapRowToTire(inserted);

      const allRows = await tx
        .select()
        .from(tires)
        .orderBy(asc(tires.sortOrder), asc(tires.id));
      const snapshotList = allRows.map(mapRowToTire);

      const revision = await recordRevisionInTx(
        tx,
        snapshotList,
        author,
        `Nuevo neumático: ${createdTire.marca} ${createdTire.modelo} (${createdTire.dimensiones})`
      );

      return { tire: createdTire, revision };
    });
  } catch (error) {
    console.error('Database error in createSingleTire:', error);
    throw new Error('No se pudo guardar el nuevo neumático.', { cause: error });
  }
}

export async function updateSingleTire(
  id: string,
  updates: Partial<Tire>,
  author: string
): Promise<{ tire: Tire; revision: CatalogRevision }> {
  try {
    return await db.transaction(async (tx) => {
      const existingRows = await tx.select().from(tires).where(eq(tires.id, id)).limit(1);
      if (existingRows.length === 0) {
        throw new Error('Neumático no encontrado.');
      }

      const current = mapRowToTire(existingRows[0]);
      const merged: Tire = { ...current, ...updates, id };
      const mapped = mapTireToInsertRow(merged, existingRows[0].sortOrder);

      const [updated] = await tx
        .update(tires)
        .set({ ...mapped, updatedAt: new Date() })
        .where(eq(tires.id, id))
        .returning();

      const updatedTire = mapRowToTire(updated);
      const allRows = await tx
        .select()
        .from(tires)
        .orderBy(asc(tires.sortOrder), asc(tires.id));

      const revision = await recordRevisionInTx(
        tx,
        allRows.map(mapRowToTire),
        author,
        `Edición de datos: ${updatedTire.marca} ${updatedTire.modelo}`
      );

      return { tire: updatedTire, revision };
    });
  } catch (error) {
    console.error('Database error in updateSingleTire:', error);
    throw new Error('No se pudo actualizar el neumático.', { cause: error });
  }
}

export async function adjustSingleTireStock(params: {
  id: string;
  branch: 'local' | 'santaRosa' | 'america' | 'total';
  mode: 'delta' | 'set';
  value: number;
  author: string;
  actionDescription?: string;
}): Promise<{ tire: Tire; revision: CatalogRevision }> {
  try {
    return await db.transaction(async (tx) => {
      const existingRows = await tx.select().from(tires).where(eq(tires.id, params.id)).limit(1);
      if (existingRows.length === 0) {
        throw new Error('Neumático no encontrado.');
      }

      const row = existingRows[0];
      let nextLocal = row.stockLocal;
      let nextSantaRosa = row.stockSantaRosa;
      let nextAmerica = row.stockAmerica;
      let nextTotal = row.stock;

      if (params.branch === 'local') {
        nextLocal = Math.max(0, params.mode === 'delta' ? nextLocal + params.value : params.value);
        nextTotal = nextLocal + nextSantaRosa + nextAmerica;
      } else if (params.branch === 'santaRosa') {
        nextSantaRosa = Math.max(0, params.mode === 'delta' ? nextSantaRosa + params.value : params.value);
        nextTotal = nextLocal + nextSantaRosa + nextAmerica;
      } else if (params.branch === 'america') {
        nextAmerica = Math.max(0, params.mode === 'delta' ? nextAmerica + params.value : params.value);
        nextTotal = nextLocal + nextSantaRosa + nextAmerica;
      } else {
        nextTotal = Math.max(0, params.mode === 'delta' ? nextTotal + params.value : params.value);
      }

      const [updated] = await tx
        .update(tires)
        .set({
          stockLocal: nextLocal,
          stockSantaRosa: nextSantaRosa,
          stockAmerica: nextAmerica,
          stock: nextTotal,
          updatedAt: new Date(),
        })
        .where(eq(tires.id, params.id))
        .returning();

      const updatedTire = mapRowToTire(updated);
      const allRows = await tx
        .select()
        .from(tires)
        .orderBy(asc(tires.sortOrder), asc(tires.id));

      const bName =
        params.branch === 'local'
          ? 'Local'
          : params.branch === 'santaRosa'
          ? 'Santa Rosa'
          : params.branch === 'america'
          ? 'América'
          : 'Total';

      const defaultDesc =
        params.mode === 'delta'
          ? `Stock ${bName} (${params.value > 0 ? `+${params.value}` : params.value} un): ${updatedTire.marca} ${updatedTire.modelo}`
          : `Stock ${bName} fijado en ${params.value} un: ${updatedTire.marca} ${updatedTire.modelo}`;

      const revision = await recordRevisionInTx(
        tx,
        allRows.map(mapRowToTire),
        params.author,
        params.actionDescription || defaultDesc
      );

      return { tire: updatedTire, revision };
    });
  } catch (error) {
    console.error('Database error in adjustSingleTireStock:', error);
    throw new Error('No se pudo actualizar el stock en base de datos.', { cause: error });
  }
}

export async function deleteSingleTire(
  id: string,
  author: string
): Promise<{ revision: CatalogRevision }> {
  try {
    return await db.transaction(async (tx) => {
      const existingRows = await tx.select().from(tires).where(eq(tires.id, id)).limit(1);
      const target = existingRows[0];

      await tx.delete(tires).where(eq(tires.id, id));

      const remainingRows = await tx
        .select()
        .from(tires)
        .orderBy(asc(tires.sortOrder), asc(tires.id));

      const revision = await recordRevisionInTx(
        tx,
        remainingRows.map(mapRowToTire),
        author,
        `Neumático eliminado: ${target?.marca || ''} ${target?.modelo || ''}`.trim()
      );

      return { revision };
    });
  } catch (error) {
    console.error('Database error in deleteSingleTire:', error);
    throw new Error('No se pudo eliminar el neumático.', { cause: error });
  }
}

export async function replaceAllTires(
  nextTires: Tire[],
  author: string,
  actionDescription: string = 'Actualización masiva de catálogo',
  details?: string
): Promise<{ tires: Tire[]; revision: CatalogRevision }> {
  try {
    return await db.transaction(async (tx) => {
      await tx.delete(tires);
      await insertTiresBatched(tx, nextTires);

      const savedRows = await tx
        .select()
        .from(tires)
        .orderBy(asc(tires.sortOrder), asc(tires.id));
      const mappedTires = savedRows.map(mapRowToTire);

      const revision = await recordRevisionInTx(
        tx,
        mappedTires,
        author,
        actionDescription,
        details
      );

      return { tires: mappedTires, revision };
    });
  } catch (error) {
    console.error('Database error in replaceAllTires:', error);
    throw new Error('No se pudo reemplazar el catálogo en base de datos.', { cause: error });
  }
}

// ==========================================
// CATALOG REVISIONS & ROLLBACK REPOSITORY
// ==========================================

export async function listRevisionsMeta(limitCount = 200): Promise<CatalogRevision[]> {
  try {
    const rows = await db
      .select({
        id: catalogRevisions.id,
        timestamp: catalogRevisions.timestamp,
        dateDisplay: catalogRevisions.dateDisplay,
        author: catalogRevisions.author,
        action: catalogRevisions.action,
        details: catalogRevisions.details,
        tiresCount: catalogRevisions.tiresCount,
        hasSnapshot: sql<boolean>`${catalogRevisions.snapshot} IS NOT NULL`,
      })
      .from(catalogRevisions)
      .orderBy(desc(catalogRevisions.timestamp))
      .limit(limitCount);

    return rows.map((row) => ({
      id: row.id,
      timestamp: row.timestamp.toISOString(),
      dateDisplay: row.dateDisplay,
      author: row.author,
      action: row.action,
      ...(row.details ? { details: row.details } : {}),
      tiresCount: row.tiresCount,
      tires: [],
      isChunked: !row.hasSnapshot ? false : true,
      pendingSync: false,
    }));
  } catch (error) {
    console.error('Database error in listRevisionsMeta:', error);
    throw new Error('No se pudo cargar el historial de versiones.', { cause: error });
  }
}

export async function getRevisionWithSnapshot(id: string): Promise<CatalogRevision | null> {
  try {
    const rows = await db
      .select()
      .from(catalogRevisions)
      .where(eq(catalogRevisions.id, id))
      .limit(1);

    const row = rows[0];
    if (!row) return null;

    return {
      id: row.id,
      timestamp: row.timestamp.toISOString(),
      dateDisplay: row.dateDisplay,
      author: row.author,
      action: row.action,
      ...(row.details ? { details: row.details } : {}),
      tiresCount: row.tiresCount,
      tires: Array.isArray(row.snapshot) ? row.snapshot : [],
      pendingSync: false,
    };
  } catch (error) {
    console.error('Database error in getRevisionWithSnapshot:', error);
    throw new Error('No se pudo cargar el detalle de la versión.', { cause: error });
  }
}

export async function executeRollbackToRevision(
  revisionId: string,
  author: string
): Promise<{ tires: Tire[]; rollbackRevision: CatalogRevision }> {
  try {
    return await db.transaction(async (tx) => {
      const targetRows = await tx
        .select()
        .from(catalogRevisions)
        .where(eq(catalogRevisions.id, revisionId))
        .limit(1);

      const target = targetRows[0];
      if (!target) {
        throw new Error('La versión histórica solicitada no existe.');
      }

      const restoredTires = Array.isArray(target.snapshot) ? target.snapshot : [];
      if (target.tiresCount > 0 && restoredTires.length === 0) {
        throw new Error('Esta revisión histórica ya no contiene el snapshot completo.');
      }

      // 1. Preserve current pre-rollback catalog if non-empty & not already captured in last 15s
      const currentRows = await tx
        .select()
        .from(tires)
        .orderBy(asc(tires.sortOrder), asc(tires.id));
      const currentLive = currentRows.map(mapRowToTire);

      if (currentLive.length > 0) {
        const latestRevRows = await tx
          .select({
            timestamp: catalogRevisions.timestamp,
            tiresCount: catalogRevisions.tiresCount,
          })
          .from(catalogRevisions)
          .orderBy(desc(catalogRevisions.timestamp))
          .limit(1);

        const latest = latestRevRows[0];
        const isRecentlyCaptured =
          latest &&
          latest.tiresCount === currentLive.length &&
          Date.now() - latest.timestamp.getTime() < 15_000;

        if (!isRecentlyCaptured) {
          await recordRevisionInTx(
            tx,
            currentLive,
            author,
            'Respaldo automático previo a Rollback',
            `Estado previo guardado automáticamente antes de restaurar la versión de ${target.dateDisplay}`
          );
        }
      }

      // 2. Replace tires table with restored snapshot
      await tx.delete(tires);
      await insertTiresBatched(tx, restoredTires);

      const refreshedRows = await tx
        .select()
        .from(tires)
        .orderBy(asc(tires.sortOrder), asc(tires.id));
      const finalTires = refreshedRows.map(mapRowToTire);

      // 3. Record rollback revision
      const rollbackRevision = await recordRevisionInTx(
        tx,
        finalTires,
        author,
        `Rollback: Restaurado a la versión de ${target.dateDisplay} (${target.author})`,
        `Restaurado desde revisión #${target.id} (${target.action})`
      );

      return { tires: finalTires, rollbackRevision };
    });
  } catch (error) {
    console.error('Database error in executeRollbackToRevision:', error);
    throw new Error('No se pudo ejecutar el rollback en base de datos.', { cause: error });
  }
}

// ==========================================
// SALES & CASH SHIFTS REPOSITORY (REBUILT)
// ==========================================

export class SaleValidationError extends Error {
  code: string;
  statusCode: number;
  constructor(message: string, code = 'VALIDATION_ERROR', statusCode = 400) {
    super(message);
    this.name = 'SaleValidationError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

const VALID_SALE_BRANCHES = new Set(['local', 'santaRosa', 'america', 'total']);
const VALID_SALE_ITEM_BRANCHES = new Set(['local', 'santaRosa', 'america', 'total', 'pendiente']);

const BRANCH_LABELS: Record<string, string> = {
  santaRosa: 'Santa Rosa (La Pampa)',
  america: 'América (Buenos Aires)',
  local: 'Casa Central / Local',
  total: 'Depósito Unificado',
};

function sanitizeReceiptPrefix(rawPrefix?: string): string {
  const cleaned = String(rawPrefix || 'VTA-')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '');
  if (!cleaned) return 'VTA-';
  return cleaned.endsWith('-') || cleaned.endsWith('_') ? cleaned : `${cleaned}-`;
}

function formatReceiptNumberFromSeq(prefix: string, year: number, seq: number): string {
  return `#${prefix}${year}-${String(seq).padStart(4, '0')}`;
}

async function computeNextReceiptNumber(tx: DbExecutor, rawPrefix?: string): Promise<string> {
  const prefix = sanitizeReceiptPrefix(rawPrefix);
  const year = new Date().getFullYear();
  const basePattern = `#${prefix}${year}-`;

  const existing = await tx
    .select({ receiptNumber: sales.receiptNumber })
    .from(sales);

  let maxSeq = 0;
  for (const row of existing) {
    const numStr = String(row.receiptNumber || '').trim();
    if (numStr.startsWith(basePattern)) {
      const tail = numStr.slice(basePattern.length);
      const parsed = parseInt(tail, 10);
      if (Number.isFinite(parsed) && parsed > maxSeq) {
        maxSeq = parsed;
      }
    } else {
      const match = numStr.match(new RegExp(`^#?${prefix.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&')}${year}-(\\d+)$`, 'i'));
      if (match) {
        const parsed = parseInt(match[1], 10);
        if (Number.isFinite(parsed) && parsed > maxSeq) {
          maxSeq = parsed;
        }
      }
    }
  }

  return formatReceiptNumberFromSeq(prefix, year, maxSeq + 1);
}

export async function getNextReceiptNumberPreview(): Promise<string> {
  try {
    const cfg = await getCommercialConfigFromDb();
    return await computeNextReceiptNumber(db, cfg?.salesSettings?.invoicePrefix);
  } catch (error) {
    console.error('Database error in getNextReceiptNumberPreview:', error);
    const year = new Date().getFullYear();
    return `#VTA-${year}-0001`;
  }
}

function classifyMethodBucket(method: string): 'cash' | 'card' | 'transfer' | 'cheque' | 'other' {
  if (method === 'efectivo') return 'cash';
  if (
    method === 'debito' ||
    method === 'mp_tarjeta' ||
    method.startsWith('credito_') ||
    method.startsWith('bna_')
  ) {
    return 'card';
  }
  if (method === 'transferencia' || method === 'mp_qr') return 'transfer';
  if (method === 'cheque' || method.startsWith('cheque_')) return 'cheque';
  return 'other';
}

function aggregatePaymentBucketsForSales(saleRows: Array<{ totalAmount: number; paymentDetails: PaymentDetails; status: string }>) {
  let totalCashSales = 0;
  let totalCardSales = 0;
  let totalTransferSales = 0;
  let totalChequeSales = 0;
  let totalOtherSales = 0;
  let totalSalesCount = 0;

  for (const s of saleRows) {
    if (s.status !== 'completada') continue;
    totalSalesCount += 1;
    const pd = s.paymentDetails;
    if (pd?.isSplit && Array.isArray(pd.splits) && pd.splits.length > 0) {
      for (const sp of pd.splits) {
        const amt = Number(sp.amount || 0);
        if (!Number.isFinite(amt) || amt <= 0) continue;
        const bucket = classifyMethodBucket(sp.method);
        if (bucket === 'cash') totalCashSales += amt;
        else if (bucket === 'card') totalCardSales += amt;
        else if (bucket === 'transfer') totalTransferSales += amt;
        else if (bucket === 'cheque') totalChequeSales += amt;
        else totalOtherSales += amt;
      }
    } else {
      const amt = Number(s.totalAmount || 0);
      const bucket = classifyMethodBucket(pd?.method || 'efectivo');
      if (bucket === 'cash') totalCashSales += amt;
      else if (bucket === 'card') totalCardSales += amt;
      else if (bucket === 'transfer') totalTransferSales += amt;
      else if (bucket === 'cheque') totalChequeSales += amt;
      else totalOtherSales += amt;
    }
  }

  return {
    totalCashSales: Math.round(totalCashSales),
    totalCardSales: Math.round(totalCardSales),
    totalTransferSales: Math.round(totalTransferSales),
    totalChequeSales: Math.round(totalChequeSales),
    totalOtherSales: Math.round(totalOtherSales),
    totalSalesCount,
  };
}

async function recalculateShiftTotalsInTx(
  tx: DbExecutor,
  shiftRow: typeof cashShifts.$inferSelect
): Promise<CashRegisterShift> {
  const shiftSales = await tx
    .select({
      totalAmount: sales.totalAmount,
      paymentDetails: sales.paymentDetails,
      status: sales.status,
      branch: sales.branch,
      shiftId: sales.shiftId,
      createdAt: sales.createdAt,
    })
    .from(sales)
    .where(eq(sales.shiftId, shiftRow.id));

  const totals = aggregatePaymentBucketsForSales(shiftSales);
  const expectedCash = Math.round(shiftRow.initialCash + totals.totalCashSales);
  const difference =
    shiftRow.isClosed && shiftRow.actualCash !== null && shiftRow.actualCash !== undefined
      ? Math.round(shiftRow.actualCash - expectedCash)
      : shiftRow.difference ?? undefined;

  const [updated] = await tx
    .update(cashShifts)
    .set({
      expectedCash,
      totalCashSales: totals.totalCashSales,
      totalCardSales: totals.totalCardSales,
      totalTransferSales: totals.totalTransferSales,
      totalChequeSales: totals.totalChequeSales,
      totalOtherSales: totals.totalOtherSales,
      totalSalesCount: totals.totalSalesCount,
      ...(difference !== undefined ? { difference } : {}),
    })
    .where(eq(cashShifts.id, shiftRow.id))
    .returning();

  return mapRowToCashShift(updated);
}

function mapRowToCashShift(row: typeof cashShifts.$inferSelect): CashRegisterShift {
  return {
    id: row.id,
    date: row.date,
    branch: (row.branch as CashRegisterShift['branch']) || 'all',
    branchName: row.branchName,
    openedAt: row.openedAt.toISOString(),
    ...(row.closedAt ? { closedAt: row.closedAt.toISOString() } : {}),
    openedBy: row.openedBy,
    ...(row.closedBy ? { closedBy: row.closedBy } : {}),
    initialCash: row.initialCash,
    expectedCash: row.expectedCash,
    ...(row.actualCash !== null && row.actualCash !== undefined ? { actualCash: row.actualCash } : {}),
    ...(row.difference !== null && row.difference !== undefined ? { difference: row.difference } : {}),
    totalCashSales: row.totalCashSales,
    totalCardSales: row.totalCardSales,
    totalTransferSales: row.totalTransferSales,
    totalChequeSales: row.totalChequeSales,
    totalOtherSales: row.totalOtherSales,
    totalSalesCount: row.totalSalesCount,
    ...(row.notes ? { notes: row.notes } : {}),
    isClosed: row.isClosed,
  };
}

function mapRowsToSale(
  row: typeof sales.$inferSelect,
  itemRows: Array<typeof saleItems.$inferSelect>
): Sale {
  return {
    id: row.id,
    receiptNumber: row.receiptNumber,
    createdAt: row.createdAt.toISOString(),
    dateDisplay: row.dateDisplay,
    timeDisplay: row.timeDisplay,
    clientName: row.clientName,
    ...(row.clientDoc ? { clientDoc: row.clientDoc } : {}),
    ...(row.clientPhone ? { clientPhone: row.clientPhone } : {}),
    ...(row.clientVehicle ? { clientVehicle: row.clientVehicle } : {}),
    branch: (row.branch as Sale['branch']) || 'local',
    branchName: row.branchName,
    items: itemRows.map((item) => ({
      tireId: item.tireId,
      marca: item.marca,
      modelo: item.modelo,
      dimensiones: item.dimensiones,
      ...(item.indice ? { indice: item.indice } : {}),
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      subtotal: item.subtotal,
      branch: (item.branch as SaleItem['branch']) || 'santaRosa',
      ...(item.priceType ? { priceType: item.priceType as SaleItem['priceType'] } : {}),
    })),
    totalUnits: row.totalUnits,
    subtotalAmount: row.subtotalAmount > 0 ? row.subtotalAmount : row.totalAmount,
    discountAmount: row.discountAmount || 0,
    surchargeAmount: row.surchargeAmount || 0,
    totalAmount: row.totalAmount,
    paymentDetails: row.paymentDetails,
    operatorUsername: row.operatorUsername,
    ...(row.notes ? { notes: row.notes } : {}),
    status: (row.status as Sale['status']) || 'completada',
    delivered: Boolean(row.delivered),
    ...(row.deliveredAt ? { deliveredAt: row.deliveredAt.toISOString() } : {}),
    ...(row.deliveredBy ? { deliveredBy: row.deliveredBy } : {}),
    ...(row.cancelReason ? { cancelReason: row.cancelReason } : {}),
    ...(row.cancelledAt ? { cancelledAt: row.cancelledAt.toISOString() } : {}),
    ...(row.cancelledBy ? { cancelledBy: row.cancelledBy } : {}),
    ...(row.shiftId ? { shiftId: row.shiftId } : {}),
  };
}

export async function listAllSales(): Promise<Sale[]> {
  try {
    const saleRows = await db.select().from(sales).orderBy(desc(sales.createdAt));
    if (saleRows.length === 0) return [];

    const itemRows = await db.select().from(saleItems).orderBy(asc(saleItems.id));
    const itemsBySaleId = new Map<string, Array<typeof saleItems.$inferSelect>>();

    for (const item of itemRows) {
      const list = itemsBySaleId.get(item.saleId) || [];
      list.push(item);
      itemsBySaleId.set(item.saleId, list);
    }

    return saleRows.map((row) => mapRowsToSale(row, itemsBySaleId.get(row.id) || []));
  } catch (error) {
    console.error('Database error in listAllSales:', error);
    throw new Error('No se pudo cargar el historial de ventas.', { cause: error });
  }
}

export async function createSaleTransaction(
  saleInput: Sale,
  author: string
): Promise<{
  sale: Sale;
  tires: Tire[];
  revision: CatalogRevision;
  activeShift: CashRegisterShift | null;
  nextReceiptNumber: string;
}> {
  try {
    return await db.transaction(async (tx) => {
      // Serialize concurrent sale creations so receipt numbering and stock checks are race-free
      await tx.execute(sql`SELECT pg_advisory_xact_lock(982451)`);

      const saleId = String(saleInput.id || '').trim();
      if (!saleId) {
        throw new SaleValidationError('El identificador de la venta es obligatorio.', 'INVALID_ID');
      }

      // Idempotency guard: if this sale ID already exists, return it cleanly without double-deducting stock
      const alreadyExists = await tx.select().from(sales).where(eq(sales.id, saleId)).limit(1);
      if (alreadyExists.length > 0) {
        const existingItems = await tx
          .select()
          .from(saleItems)
          .where(eq(saleItems.saleId, saleId))
          .orderBy(asc(saleItems.id));
        const allRows = await tx.select().from(tires).orderBy(asc(tires.sortOrder), asc(tires.id));
        const latestRevRows = await tx
          .select()
          .from(catalogRevisions)
          .orderBy(desc(catalogRevisions.timestamp))
          .limit(1);
        const openShifts = await tx
          .select()
          .from(cashShifts)
          .where(eq(cashShifts.isClosed, false))
          .orderBy(desc(cashShifts.openedAt))
          .limit(1);
        const cfgRows = await tx.select().from(adminConfig).where(eq(adminConfig.id, 1)).limit(1);
        const nextReceiptNumber = await computeNextReceiptNumber(
          tx,
          cfgRows[0]?.commercialConfig?.salesSettings?.invoicePrefix
        );
        return {
          sale: mapRowsToSale(alreadyExists[0], existingItems),
          tires: allRows.map(mapRowToTire),
          revision: latestRevRows[0]
            ? {
                id: latestRevRows[0].id,
                timestamp: latestRevRows[0].timestamp.toISOString(),
                dateDisplay: latestRevRows[0].dateDisplay,
                author: latestRevRows[0].author,
                action: latestRevRows[0].action,
                ...(latestRevRows[0].details ? { details: latestRevRows[0].details } : {}),
                tiresCount: latestRevRows[0].tiresCount,
                tires: [],
                isChunked: true,
                pendingSync: false,
              }
            : await recordRevisionInTx(tx, allRows.map(mapRowToTire), author, 'Verificación idempotente de venta'),
          activeShift: openShifts[0] ? mapRowToCashShift(openShifts[0]) : null,
          nextReceiptNumber,
        };
      }

      if (!Array.isArray(saleInput.items) || saleInput.items.length === 0) {
        throw new SaleValidationError('La venta debe incluir al menos un neumático.', 'EMPTY_ITEMS');
      }
      if (saleInput.items.length > 200) {
        throw new SaleValidationError('Demasiados ítems en una sola venta (máximo 200).', 'TOO_MANY_ITEMS');
      }

      const saleBranch = VALID_SALE_BRANCHES.has(saleInput.branch) ? saleInput.branch : 'santaRosa';
      const normalizedItems: SaleItem[] = saleInput.items.map((raw, idx) => {
        const tireId = String(raw?.tireId || '').trim();
        if (!tireId) {
          throw new SaleValidationError(`Ítem #${idx + 1} sin identificador de neumático.`, 'INVALID_ITEM');
        }
        const qty = Number(raw.quantity);
        if (!Number.isInteger(qty) || qty < 1 || qty > 10000) {
          throw new SaleValidationError(
            `Cantidad inválida en ${raw.marca || 'neumático'} ${raw.modelo || ''}.`,
            'INVALID_QUANTITY'
          );
        }
        const unitPrice = Number(raw.unitPrice);
        if (!Number.isFinite(unitPrice) || unitPrice < 0) {
          throw new SaleValidationError(
            `Precio unitario inválido en ${raw.marca || 'neumático'} ${raw.modelo || ''}.`,
            'INVALID_PRICE'
          );
        }
        const roundedUnit = Math.round(unitPrice);
        const subtotal = Math.round(roundedUnit * qty);
        const itemBranch = VALID_SALE_ITEM_BRANCHES.has(raw.branch) ? raw.branch : saleBranch;
        return {
          tireId,
          marca: String(raw.marca || 'Neumático').trim() || 'Neumático',
          modelo: String(raw.modelo || '').trim(),
          dimensiones: String(raw.dimensiones || '').trim(),
          ...(raw.indice ? { indice: String(raw.indice).trim() } : {}),
          quantity: qty,
          unitPrice: roundedUnit,
          subtotal,
          branch: itemBranch,
          ...(raw.priceType ? { priceType: raw.priceType } : {}),
        };
      });

      const subtotalAmount = normalizedItems.reduce((acc, it) => acc + it.subtotal, 0);
      const discountAmount = Math.max(0, Math.round(Number(saleInput.discountAmount || 0)));
      const surchargeAmount = Math.max(0, Math.round(Number(saleInput.surchargeAmount || 0)));
      if (!Number.isFinite(discountAmount) || !Number.isFinite(surchargeAmount)) {
        throw new SaleValidationError('Descuento o recargo inválido.', 'INVALID_ADJUSTMENT');
      }
      if (discountAmount > subtotalAmount + surchargeAmount) {
        throw new SaleValidationError(
          'El descuento no puede superar el subtotal de la venta.',
          'DISCOUNT_EXCEEDS_TOTAL'
        );
      }

      const computedTotalAmount = Math.max(0, subtotalAmount - discountAmount + surchargeAmount);
      const computedTotalUnits = normalizedItems.reduce((acc, it) => acc + it.quantity, 0);

      // Validate payment details & split sum
      const paymentDetails: PaymentDetails = saleInput.paymentDetails || { method: 'efectivo' };
      let finalSubtotalAmount = subtotalAmount;
      let finalTotalAmount = computedTotalAmount;

      if (paymentDetails.isSplit) {
        const splits = Array.isArray(paymentDetails.splits) ? paymentDetails.splits : [];
        if (splits.length === 0) {
          throw new SaleValidationError('El pago dividido requiere al menos un medio de pago.', 'EMPTY_SPLITS');
        }
        let splitSum = 0;
        for (const sp of splits) {
          const amt = Number(sp.amount);
          if (!Number.isFinite(amt) || amt <= 0) {
            throw new SaleValidationError('Todos los montos del pago dividido deben ser mayores a $0.', 'INVALID_SPLIT_AMOUNT');
          }
          splitSum += amt;
        }
        const roundedSplitSum = Math.round(splitSum);
        if (roundedSplitSum <= 0) {
          throw new SaleValidationError('El total del pago dividido debe ser mayor a $0.', 'INVALID_SPLIT_AMOUNT');
        }
        finalTotalAmount = roundedSplitSum;
        if (Math.abs(roundedSplitSum - computedTotalAmount) > 5) {
          finalSubtotalAmount = Math.max(0, roundedSplitSum + discountAmount - surchargeAmount);
        }
      }

      // Read commercial config for stock policy & receipt prefix
      const cfgRows = await tx.select().from(adminConfig).where(eq(adminConfig.id, 1)).limit(1);
      const commercialCfg = cfgRows[0]?.commercialConfig;
      const allowNegativeStock = Boolean(commercialCfg?.salesSettings?.allowNegativeStock);
      const allowShortage = allowNegativeStock || Boolean(saleInput.allowStockShortage);

      // Lock affected tires with FOR UPDATE (only for items being deducted from a concrete depot)
      const tireIds = Array.from(
        new Set(normalizedItems.filter((it) => it.branch !== 'pendiente').map((it) => it.tireId))
      );
      const lockedRowsResult =
        tireIds.length > 0
          ? await tx.execute(
              sql`SELECT * FROM tires WHERE id IN (${sql.join(tireIds.map((id) => sql`${id}`), sql`, `)}) FOR UPDATE`
            )
          : { rows: [] as any[] };
      const rowById = new Map<string, {
        id: string;
        marca: string;
        modelo: string;
        dimensiones: string;
        stockLocal: number;
        stockSantaRosa: number;
        stockAmerica: number;
        stock: number;
      }>();

      for (const r of lockedRowsResult.rows as any[]) {
        rowById.set(String(r.id), {
          id: String(r.id),
          marca: String(r.marca || ''),
          modelo: String(r.modelo || ''),
          dimensiones: String(r.dimensiones || ''),
          stockLocal: Number(r.stock_local ?? 0),
          stockSantaRosa: Number(r.stock_santa_rosa ?? 0),
          stockAmerica: Number(r.stock_america ?? 0),
          stock: Number(r.stock ?? 0),
        });
      }

      // Aggregate and apply deductions per item, resolving 'total' cleanly so cancellations restore exact branches
      const finalizedItems: SaleItem[] = [];

      for (const item of normalizedItems) {
        if (item.branch === 'pendiente') {
          // Units left pending of pickup are recorded on the sale without deducting stock yet
          finalizedItems.push(item);
          continue;
        }
        const tireState = rowById.get(item.tireId);
        if (!tireState) {
          finalizedItems.push(item);
          continue;
        }

        if (item.branch === 'santaRosa') {
          if (!allowShortage && tireState.stockSantaRosa < item.quantity) {
            throw new SaleValidationError(
              `Stock insuficiente en Santa Rosa para ${tireState.marca} ${tireState.modelo} (${tireState.dimensiones}): disponible ${tireState.stockSantaRosa}, solicitado ${item.quantity}.`,
              'INSUFFICIENT_STOCK'
            );
          }
          tireState.stockSantaRosa = Math.max(0, tireState.stockSantaRosa - item.quantity);
          finalizedItems.push(item);
        } else if (item.branch === 'america') {
          if (!allowShortage && tireState.stockAmerica < item.quantity) {
            throw new SaleValidationError(
              `Stock insuficiente en América para ${tireState.marca} ${tireState.modelo} (${tireState.dimensiones}): disponible ${tireState.stockAmerica}, solicitado ${item.quantity}.`,
              'INSUFFICIENT_STOCK'
            );
          }
          tireState.stockAmerica = Math.max(0, tireState.stockAmerica - item.quantity);
          finalizedItems.push(item);
        } else if (item.branch === 'local') {
          if (!allowShortage && tireState.stockLocal < item.quantity) {
            throw new SaleValidationError(
              `Stock insuficiente en Casa Central para ${tireState.marca} ${tireState.modelo} (${tireState.dimensiones}): disponible ${tireState.stockLocal}, solicitado ${item.quantity}.`,
              'INSUFFICIENT_STOCK'
            );
          }
          tireState.stockLocal = Math.max(0, tireState.stockLocal - item.quantity);
          finalizedItems.push(item);
        } else {
          // 'total': cascade Santa Rosa -> América -> Local, splitting item records by exact deducted depot
          const totalAvail = tireState.stockSantaRosa + tireState.stockAmerica + tireState.stockLocal;
          if (!allowShortage && totalAvail < item.quantity) {
            throw new SaleValidationError(
              `Stock total insuficiente para ${tireState.marca} ${tireState.modelo} (${tireState.dimensiones}): disponible ${totalAvail}, solicitado ${item.quantity}.`,
              'INSUFFICIENT_STOCK'
            );
          }
          let rem = item.quantity;
          const takeSr = Math.min(rem, tireState.stockSantaRosa);
          if (takeSr > 0) {
            tireState.stockSantaRosa -= takeSr;
            rem -= takeSr;
            finalizedItems.push({
              ...item,
              quantity: takeSr,
              subtotal: item.unitPrice * takeSr,
              branch: 'santaRosa',
            });
          }
          const takeAm = Math.min(rem, tireState.stockAmerica);
          if (takeAm > 0) {
            tireState.stockAmerica -= takeAm;
            rem -= takeAm;
            finalizedItems.push({
              ...item,
              quantity: takeAm,
              subtotal: item.unitPrice * takeAm,
              branch: 'america',
            });
          }
          const takeLoc = Math.min(rem, tireState.stockLocal);
          if (takeLoc > 0) {
            tireState.stockLocal -= takeLoc;
            rem -= takeLoc;
            finalizedItems.push({
              ...item,
              quantity: takeLoc,
              subtotal: item.unitPrice * takeLoc,
              branch: 'local',
            });
          }
          if (rem > 0) {
            // Only reached when allowShortage === true and depots hit 0
            finalizedItems.push({
              ...item,
              quantity: rem,
              subtotal: item.unitPrice * rem,
              branch: 'santaRosa',
            });
          }
        }
      }

      // Persist updated tire stock levels
      for (const tireState of rowById.values()) {
        const nextTotal = tireState.stockLocal + tireState.stockSantaRosa + tireState.stockAmerica;
        await tx
          .update(tires)
          .set({
            stockLocal: tireState.stockLocal,
            stockSantaRosa: tireState.stockSantaRosa,
            stockAmerica: tireState.stockAmerica,
            stock: nextTotal,
            updatedAt: new Date(),
          })
          .where(eq(tires.id, tireState.id));
      }

      // Generate server-authoritative sequential receipt number
      const receiptNumber = await computeNextReceiptNumber(
        tx,
        commercialCfg?.salesSettings?.invoicePrefix
      );

      // Attach currently open cash register shift if present
      const openShiftRows = await tx
        .select()
        .from(cashShifts)
        .where(eq(cashShifts.isClosed, false))
        .orderBy(desc(cashShifts.openedAt))
        .limit(1);
      const openShift = openShiftRows[0] || null;

      const createdAtDate = new Date();
      const dateDisplay =
        saleInput.dateDisplay?.trim() || createdAtDate.toLocaleDateString('es-AR');
      const timeDisplay =
        saleInput.timeDisplay?.trim() ||
        createdAtDate.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' });

      const hasPendingItems = finalizedItems.some((it) => it.branch === 'pendiente');
      const distinctItemBranches = Array.from(
        new Set(finalizedItems.filter((it) => it.branch !== 'pendiente').map((it) => it.branch))
      );
      const effectiveBranch =
        distinctItemBranches.length > 1
          ? 'total'
          : distinctItemBranches[0] || saleBranch;
      const SHORT_BRANCH_TAGS: Record<string, string> = {
        santaRosa: 'SR',
        america: 'Am',
        local: 'Loc',
      };
      const effectiveBranchName =
        distinctItemBranches.length === 0
          ? 'Pendiente de retiro'
          : distinctItemBranches.length > 1
          ? `Multi-Depósito (${distinctItemBranches.map((b) => SHORT_BRANCH_TAGS[b] || b).join(' + ')})${hasPendingItems ? ' + Pend.' : ''}`
          : `${BRANCH_LABELS[effectiveBranch] || saleInput.branchName?.trim() || 'Sucursal'}${hasPendingItems ? ' + Pend.' : ''}`;

      const isDelivered = Boolean(saleInput.delivered) && !hasPendingItems;
      const [insertedSale] = await tx
        .insert(sales)
        .values({
          id: saleId,
          receiptNumber,
          createdAt: createdAtDate,
          dateDisplay,
          timeDisplay,
          clientName: String(saleInput.clientName || 'Consumidor Final').trim() || 'Consumidor Final',
          clientDoc: saleInput.clientDoc?.trim() || null,
          clientPhone: saleInput.clientPhone?.trim() || null,
          clientVehicle: saleInput.clientVehicle?.trim() || null,
          branch: effectiveBranch,
          branchName: effectiveBranchName,
          totalUnits: computedTotalUnits,
          subtotalAmount: finalSubtotalAmount,
          discountAmount,
          surchargeAmount,
          totalAmount: finalTotalAmount,
          paymentDetails,
          operatorUsername: author || 'Admin',
          notes: saleInput.notes?.trim() || null,
          status: 'completada',
          delivered: isDelivered,
          deliveredAt: isDelivered ? createdAtDate : null,
          deliveredBy: isDelivered ? author || 'Admin' : null,
          shiftId: openShift?.id || null,
        })
        .returning();

      const insertedItemRows = await tx
        .insert(saleItems)
        .values(
          finalizedItems.map((it) => ({
            saleId,
            tireId: it.tireId,
            marca: it.marca,
            modelo: it.modelo,
            dimensiones: it.dimensiones,
            indice: it.indice ?? null,
            quantity: it.quantity,
            unitPrice: it.unitPrice,
            subtotal: it.subtotal,
            branch: it.branch,
            priceType: it.priceType ?? null,
          }))
        )
        .returning();

      let updatedShift: CashRegisterShift | null = null;
      if (openShift) {
        updatedShift = await recalculateShiftTotalsInTx(tx, openShift);
      }

      const allRows = await tx
        .select()
        .from(tires)
        .orderBy(asc(tires.sortOrder), asc(tires.id));
      const updatedTires = allRows.map(mapRowToTire);

      const revision = await recordRevisionInTx(
        tx,
        updatedTires,
        author,
        `Venta ${receiptNumber} registrada (-${computedTotalUnits} un)`
      );

      const nextReceiptNumber = await computeNextReceiptNumber(
        tx,
        commercialCfg?.salesSettings?.invoicePrefix
      );

      return {
        sale: mapRowsToSale(insertedSale, insertedItemRows),
        tires: updatedTires,
        revision,
        activeShift: updatedShift,
        nextReceiptNumber,
      };
    });
  } catch (error) {
    if (error instanceof SaleValidationError) {
      throw error;
    }
    console.error('Database error in createSaleTransaction:', error);
    throw new Error('No se pudo registrar la venta en base de datos.', { cause: error });
  }
}

export async function cancelSaleTransaction(
  saleId: string,
  author: string,
  cancelReason?: string
): Promise<{
  sale: Sale;
  tires: Tire[];
  revision: CatalogRevision;
  activeShift: CashRegisterShift | null;
}> {
  try {
    return await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(982451)`);

      const lockedSales = await tx.execute(
        sql`SELECT * FROM sales WHERE id = ${saleId} FOR UPDATE`
      );
      const existingSaleRaw = lockedSales.rows[0] as any;
      if (!existingSaleRaw) {
        throw new SaleValidationError('Venta no encontrada.', 'SALE_NOT_FOUND', 404);
      }
      if (existingSaleRaw.status === 'anulada') {
        throw new SaleValidationError('La venta ya se encuentra anulada.', 'ALREADY_CANCELLED', 400);
      }

      const items = await tx
        .select()
        .from(saleItems)
        .where(eq(saleItems.saleId, saleId))
        .orderBy(asc(saleItems.id));

      const tireIds = Array.from(new Set(items.map((it) => it.tireId).filter(Boolean)));

      if (tireIds.length > 0) {
        const lockedTires = await tx.execute(
          sql`SELECT * FROM tires WHERE id IN (${sql.join(tireIds.map((id) => sql`${id}`), sql`, `)}) FOR UPDATE`
        );
        for (const row of lockedTires.rows as any[]) {
          const rowId = String(row.id);
          const itemsForTire = items.filter((it) => it.tireId === rowId);
          let loc = Number(row.stock_local ?? 0);
          let sr = Number(row.stock_santa_rosa ?? 0);
          let am = Number(row.stock_america ?? 0);

          for (const it of itemsForTire) {
            if (it.branch === 'pendiente') {
              // Pending units were never deducted from stock
              continue;
            }
            const qty = Math.max(0, Number(it.quantity || 0));
            const branch = it.branch || String(existingSaleRaw.branch || 'santaRosa');
            if (branch === 'santaRosa') {
              sr += qty;
            } else if (branch === 'america') {
              am += qty;
            } else if (branch === 'local') {
              loc += qty;
            } else {
              sr += qty;
            }
          }

          await tx
            .update(tires)
            .set({
              stockLocal: loc,
              stockSantaRosa: sr,
              stockAmerica: am,
              stock: loc + sr + am,
              updatedAt: new Date(),
            })
            .where(eq(tires.id, rowId));
        }
      }

      const cleanReason = cancelReason ? String(cancelReason).trim().slice(0, 300) : null;
      const now = new Date();
      const [updatedSaleRow] = await tx
        .update(sales)
        .set({
          status: 'anulada',
          cancelReason: cleanReason,
          cancelledAt: now,
          cancelledBy: author || 'Admin',
        })
        .where(eq(sales.id, saleId))
        .returning();

      let updatedShift: CashRegisterShift | null = null;
      if (updatedSaleRow.shiftId) {
        const shiftRows = await tx
          .select()
          .from(cashShifts)
          .where(eq(cashShifts.id, updatedSaleRow.shiftId))
          .limit(1);
        if (shiftRows[0]) {
          updatedShift = await recalculateShiftTotalsInTx(tx, shiftRows[0]);
        }
      } else {
        const openShiftRows = await tx
          .select()
          .from(cashShifts)
          .where(eq(cashShifts.isClosed, false))
          .orderBy(desc(cashShifts.openedAt))
          .limit(1);
        if (openShiftRows[0]) {
          updatedShift = mapRowToCashShift(openShiftRows[0]);
        }
      }

      const allRows = await tx
        .select()
        .from(tires)
        .orderBy(asc(tires.sortOrder), asc(tires.id));
      const updatedTires = allRows.map(mapRowToTire);

      const revision = await recordRevisionInTx(
        tx,
        updatedTires,
        author,
        `Venta ${updatedSaleRow.receiptNumber} anulada (+${updatedSaleRow.totalUnits} un reintegradas)`
      );

      return {
        sale: mapRowsToSale(updatedSaleRow, items),
        tires: updatedTires,
        revision,
        activeShift: updatedShift,
      };
    });
  } catch (error) {
    if (error instanceof SaleValidationError) {
      throw error;
    }
    console.error('Database error in cancelSaleTransaction:', error);
    throw new Error('No se pudo anular la venta en base de datos.', { cause: error });
  }
}

export async function setSaleDeliveryTransaction(
  saleId: string,
  delivered: boolean,
  author: string
): Promise<{ sale: Sale }> {
  try {
    return await db.transaction(async (tx) => {
      const lockedSales = await tx.execute(
        sql`SELECT * FROM sales WHERE id = ${saleId} FOR UPDATE`
      );
      const existingSaleRaw = lockedSales.rows[0] as any;
      if (!existingSaleRaw) {
        throw new SaleValidationError('Venta no encontrada.', 'SALE_NOT_FOUND', 404);
      }
      if (existingSaleRaw.status === 'anulada') {
        throw new SaleValidationError(
          'No se puede modificar la entrega de una venta anulada.',
          'SALE_CANCELLED',
          400
        );
      }

      const now = new Date();
      const [updatedSaleRow] = await tx
        .update(sales)
        .set({
          delivered: Boolean(delivered),
          deliveredAt: delivered ? now : null,
          deliveredBy: delivered ? author || 'Admin' : null,
        })
        .where(eq(sales.id, saleId))
        .returning();

      const items = await tx
        .select()
        .from(saleItems)
        .where(eq(saleItems.saleId, saleId))
        .orderBy(asc(saleItems.id));

      return {
        sale: mapRowsToSale(updatedSaleRow, items),
      };
    });
  } catch (error) {
    if (error instanceof SaleValidationError) {
      throw error;
    }
    console.error('Database error in setSaleDeliveryTransaction:', error);
    throw new Error('No se pudo actualizar el estado de entrega en base de datos.', { cause: error });
  }
}

export async function listAllCashShifts(): Promise<{
  shifts: CashRegisterShift[];
  activeShift: CashRegisterShift | null;
}> {
  try {
    const rows = await db
      .select()
      .from(cashShifts)
      .orderBy(desc(cashShifts.openedAt))
      .limit(100);

    const shifts = rows.map(mapRowToCashShift);
    const activeShift = shifts.find((s) => !s.isClosed) || null;
    return { shifts, activeShift };
  } catch (error) {
    console.error('Database error in listAllCashShifts:', error);
    throw new Error('No se pudieron cargar los turnos de caja.', { cause: error });
  }
}

export async function openCashShiftTransaction(params: {
  initialCash: number;
  branch?: 'local' | 'santaRosa' | 'america' | 'all';
  notes?: string;
  author: string;
}): Promise<{ shift: CashRegisterShift; shifts: CashRegisterShift[] }> {
  try {
    return await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(982452)`);

      const existingOpen = await tx
        .select()
        .from(cashShifts)
        .where(eq(cashShifts.isClosed, false))
        .limit(1);

      if (existingOpen.length > 0) {
        throw new SaleValidationError(
          `Ya existe un turno de caja abierto (${existingOpen[0].id}). Cerralo antes de abrir uno nuevo.`,
          'SHIFT_ALREADY_OPEN',
          400
        );
      }

      const initialCash = Math.max(0, Math.round(Number(params.initialCash || 0)));
      if (!Number.isFinite(initialCash)) {
        throw new SaleValidationError('El fondo inicial de caja es inválido.', 'INVALID_CASH');
      }

      const branch = params.branch || 'all';
      const branchName =
        branch === 'all'
          ? 'Todas las Sucursales'
          : BRANCH_LABELS[branch] || 'Sucursal';

      const now = new Date();
      const shiftId = `CAJA-${now.toISOString().slice(0, 10).replace(/-/g, '')}-${crypto
        .randomBytes(2)
        .toString('hex')
        .toUpperCase()}`;

      const [inserted] = await tx
        .insert(cashShifts)
        .values({
          id: shiftId,
          date: now.toISOString().slice(0, 10),
          branch,
          branchName,
          openedAt: now,
          openedBy: params.author || 'Admin',
          initialCash,
          expectedCash: initialCash,
          totalCashSales: 0,
          totalCardSales: 0,
          totalTransferSales: 0,
          totalChequeSales: 0,
          totalOtherSales: 0,
          totalSalesCount: 0,
          notes: params.notes?.trim() || null,
          isClosed: false,
        })
        .returning();

      const allRows = await tx
        .select()
        .from(cashShifts)
        .orderBy(desc(cashShifts.openedAt))
        .limit(100);

      return {
        shift: mapRowToCashShift(inserted),
        shifts: allRows.map(mapRowToCashShift),
      };
    });
  } catch (error) {
    if (error instanceof SaleValidationError) throw error;
    console.error('Database error in openCashShiftTransaction:', error);
    throw new Error('No se pudo abrir el turno de caja.', { cause: error });
  }
}

export async function closeCashShiftTransaction(params: {
  shiftId: string;
  actualCash: number;
  notes?: string;
  author: string;
}): Promise<{ shift: CashRegisterShift; shifts: CashRegisterShift[] }> {
  try {
    return await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(982452)`);

      const rows = await tx
        .select()
        .from(cashShifts)
        .where(eq(cashShifts.id, params.shiftId))
        .limit(1);

      const current = rows[0];
      if (!current) {
        throw new SaleValidationError('Turno de caja no encontrado.', 'SHIFT_NOT_FOUND', 404);
      }
      if (current.isClosed) {
        throw new SaleValidationError('Este turno de caja ya se encuentra cerrado.', 'SHIFT_ALREADY_CLOSED', 400);
      }

      const actualCash = Math.max(0, Math.round(Number(params.actualCash || 0)));
      if (!Number.isFinite(actualCash)) {
        throw new SaleValidationError('El efectivo contado es inválido.', 'INVALID_CASH');
      }

      const recalculated = await recalculateShiftTotalsInTx(tx, current);
      const difference = Math.round(actualCash - recalculated.expectedCash);
      const mergedNotes = [current.notes, params.notes?.trim()].filter(Boolean).join(' | ') || null;

      const [closedRow] = await tx
        .update(cashShifts)
        .set({
          closedAt: new Date(),
          closedBy: params.author || 'Admin',
          actualCash,
          difference,
          notes: mergedNotes,
          isClosed: true,
        })
        .where(eq(cashShifts.id, params.shiftId))
        .returning();

      const allRows = await tx
        .select()
        .from(cashShifts)
        .orderBy(desc(cashShifts.openedAt))
        .limit(100);

      return {
        shift: mapRowToCashShift(closedRow),
        shifts: allRows.map(mapRowToCashShift),
      };
    });
  } catch (error) {
    if (error instanceof SaleValidationError) throw error;
    console.error('Database error in closeCashShiftTransaction:', error);
    throw new Error('No se pudo cerrar el turno de caja.', { cause: error });
  }
}

// ==========================================
// LEGACY BACKUP -> POSTGRESQL AUTO-MIGRATION
// ==========================================

let migrationAttempted = false;

export async function migrateLegacyBackupsIfEmpty(): Promise<{
  migratedTires: number;
  migratedRevisions: number;
  migratedSales: number;
}> {
  if (migrationAttempted) {
    return { migratedTires: 0, migratedRevisions: 0, migratedSales: 0 };
  }
  migrationAttempted = true;

  try {
    const [{ count }] = await db
      .select({ count: sql<number>`COUNT(*)::int` })
      .from(tires);

    if (Number(count) > 0) {
      return { migratedTires: 0, migratedRevisions: 0, migratedSales: 0 };
    }

    const cwd = process.cwd();
    const invPath = path.join(cwd, 'shared_inventory.json');
    const histPath = path.join(cwd, 'shared_history.json');
    const salesPath = path.join(cwd, 'shared_sales.json');

    let legacyTires: Tire[] = [];
    let legacyRevisions: CatalogRevision[] = [];
    let legacySales: Sale[] = [];

    if (fs.existsSync(histPath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(histPath, 'utf-8'));
        if (Array.isArray(parsed)) legacyRevisions = parsed;
      } catch {}
    }

    if (fs.existsSync(invPath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(invPath, 'utf-8'));
        if (Array.isArray(parsed) && parsed.length > 0) legacyTires = parsed;
      } catch {}
    }

    // Use newest revision snapshot from shared_history.json if shared_inventory.json does not exist
    if (legacyTires.length === 0 && legacyRevisions.length > 0) {
      const sorted = [...legacyRevisions].sort(
        (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
      );
      const newestWithTires = sorted.find((r) => Array.isArray(r.tires) && r.tires.length > 0);
      if (newestWithTires) {
        legacyTires = newestWithTires.tires;
      }
    }

    if (fs.existsSync(salesPath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(salesPath, 'utf-8'));
        if (Array.isArray(parsed)) legacySales = parsed;
      } catch {}
    }

    if (legacyTires.length === 0 && legacyRevisions.length === 0 && legacySales.length === 0) {
      return { migratedTires: 0, migratedRevisions: 0, migratedSales: 0 };
    }

    return await db.transaction(async (tx) => {
      const [{ count: insideCount }] = await tx
        .select({ count: sql<number>`COUNT(*)::int` })
        .from(tires);

      let migratedTires = 0;
      if (Number(insideCount) === 0 && legacyTires.length > 0) {
        await insertTiresBatched(tx, legacyTires);
        migratedTires = legacyTires.length;
      }

      let migratedRevisions = 0;
      for (const rev of legacyRevisions) {
        if (!rev || !rev.id) continue;
        const ts = rev.timestamp ? new Date(rev.timestamp) : new Date();
        await tx
          .insert(catalogRevisions)
          .values({
            id: rev.id,
            timestamp: isNaN(ts.getTime()) ? new Date() : ts,
            dateDisplay: rev.dateDisplay || formatDateDisplayEsAr(ts),
            author: rev.author || 'Admin',
            action: rev.action || 'Respaldo migrado a PostgreSQL',
            details: rev.details ?? null,
            tiresCount: rev.tiresCount ?? (Array.isArray(rev.tires) ? rev.tires.length : 0),
            snapshot: Array.isArray(rev.tires) && rev.tires.length > 0 ? rev.tires : null,
          })
          .onConflictDoNothing();
        migratedRevisions++;
      }

      let migratedSales = 0;
      for (const s of legacySales) {
        if (!s || !s.id) continue;
        const ts = s.createdAt ? new Date(s.createdAt) : new Date();
        const [inserted] = await tx
          .insert(sales)
          .values({
            id: s.id,
            receiptNumber: s.receiptNumber || s.id,
            createdAt: isNaN(ts.getTime()) ? new Date() : ts,
            dateDisplay: s.dateDisplay || '',
            timeDisplay: s.timeDisplay || '',
            clientName: s.clientName || 'Consumidor Final',
            clientDoc: s.clientDoc ?? null,
            clientPhone: s.clientPhone ?? null,
            clientVehicle: s.clientVehicle ?? null,
            branch: s.branch || 'local',
            branchName: s.branchName || 'Local',
            totalUnits: s.totalUnits || 0,
            totalAmount: s.totalAmount || 0,
            paymentDetails: s.paymentDetails,
            operatorUsername: s.operatorUsername || 'Admin',
            notes: s.notes ?? null,
            status: s.status || 'completada',
            delivered: Boolean(s.delivered),
          })
          .onConflictDoNothing()
          .returning();

        if (inserted && Array.isArray(s.items) && s.items.length > 0) {
          await tx.insert(saleItems).values(
            s.items.map((it) => ({
              saleId: s.id,
              tireId: it.tireId,
              marca: it.marca,
              modelo: it.modelo,
              dimensiones: it.dimensiones,
              indice: it.indice ?? null,
              quantity: it.quantity,
              unitPrice: it.unitPrice,
              subtotal: it.subtotal,
              branch: it.branch || s.branch || 'local',
              priceType: it.priceType ?? null,
            }))
          );
        }
        migratedSales++;
      }

      return { migratedTires, migratedRevisions, migratedSales };
    });
  } catch (error) {
    migrationAttempted = false;
    console.error('Error migrating legacy JSON backups to PostgreSQL:', error);
    return { migratedTires: 0, migratedRevisions: 0, migratedSales: 0 };
  }
}

export async function importClientLegacyCache(params: {
  tires?: Tire[];
  revisions?: CatalogRevision[];
  sales?: Sale[];
  commercialConfig?: CommercialConfig | null;
  author: string;
}): Promise<{ importedTires: number; importedRevisions: number; importedSales: number }> {
  try {
    return await db.transaction(async (tx) => {
      let importedTires = 0;
      const [{ count }] = await tx
        .select({ count: sql<number>`COUNT(*)::int` })
        .from(tires);

      if (Number(count) === 0 && Array.isArray(params.tires) && params.tires.length > 0) {
        await insertTiresBatched(tx, params.tires);
        importedTires = params.tires.length;
      }

      let importedRevisions = 0;
      if (Array.isArray(params.revisions)) {
        for (const rev of params.revisions.slice(0, 50)) {
          if (!rev || !rev.id) continue;
          const ts = rev.timestamp ? new Date(rev.timestamp) : new Date();
          const inserted = await tx
            .insert(catalogRevisions)
            .values({
              id: rev.id,
              timestamp: isNaN(ts.getTime()) ? new Date() : ts,
              dateDisplay: rev.dateDisplay || formatDateDisplayEsAr(ts),
              author: rev.author || params.author,
              action: rev.action || 'Sincronización desde caché local',
              details: rev.details ?? null,
              tiresCount: rev.tiresCount ?? (Array.isArray(rev.tires) ? rev.tires.length : 0),
              snapshot: Array.isArray(rev.tires) && rev.tires.length > 0 ? rev.tires : null,
            })
            .onConflictDoNothing()
            .returning();
          if (inserted.length > 0) importedRevisions++;
        }
      }

      let importedSales = 0;
      if (Array.isArray(params.sales)) {
        for (const s of params.sales.slice(0, 500)) {
          if (!s || !s.id) continue;
          const ts = s.createdAt ? new Date(s.createdAt) : new Date();
          const inserted = await tx
            .insert(sales)
            .values({
              id: s.id,
              receiptNumber: s.receiptNumber || s.id,
              createdAt: isNaN(ts.getTime()) ? new Date() : ts,
              dateDisplay: s.dateDisplay || '',
              timeDisplay: s.timeDisplay || '',
              clientName: s.clientName || 'Consumidor Final',
              clientDoc: s.clientDoc ?? null,
              clientPhone: s.clientPhone ?? null,
              clientVehicle: s.clientVehicle ?? null,
              branch: s.branch || 'local',
              branchName: s.branchName || 'Local',
              totalUnits: s.totalUnits || 0,
              totalAmount: s.totalAmount || 0,
              paymentDetails: s.paymentDetails,
              operatorUsername: s.operatorUsername || params.author,
              notes: s.notes ?? null,
              status: s.status || 'completada',
              delivered: Boolean(s.delivered),
            })
            .onConflictDoNothing()
            .returning();

          if (inserted.length > 0) {
            importedSales++;
            if (Array.isArray(s.items) && s.items.length > 0) {
              await tx.insert(saleItems).values(
                s.items.map((it) => ({
                  saleId: s.id,
                  tireId: it.tireId,
                  marca: it.marca,
                  modelo: it.modelo,
                  dimensiones: it.dimensiones,
                  indice: it.indice ?? null,
                  quantity: it.quantity,
                  unitPrice: it.unitPrice,
                  subtotal: it.subtotal,
                  branch: it.branch || s.branch || 'local',
                  priceType: it.priceType ?? null,
                }))
              );
            }
          }
        }
      }

      if (params.commercialConfig) {
        const currentCfg = await tx.select().from(adminConfig).where(eq(adminConfig.id, 1)).limit(1);
        if (!currentCfg[0]?.commercialConfig) {
          await tx
            .update(adminConfig)
            .set({ commercialConfig: params.commercialConfig, updatedAt: new Date() })
            .where(eq(adminConfig.id, 1));
        }
      }

      return { importedTires, importedRevisions, importedSales };
    });
  } catch (error) {
    console.error('Database error in importClientLegacyCache:', error);
    throw new Error('Error al migrar datos locales hacia PostgreSQL.', { cause: error });
  }
}
