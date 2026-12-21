import express from "express";
import http from "http";
import path from "path";
import fs from "fs";
import crypto from "crypto";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI, Type } from "@google/genai";
import dotenv from "dotenv";
import dns from "dns/promises";
import net from "net";
import { parseDimension, canonicalizeBrand, areBrandsCompatible } from "./src/utils/tireMatcher.ts";
import { requireAuth, type AuthRequest } from "./src/middleware/auth.ts";
import { adminAuth } from "./src/lib/firebase-admin.ts";
import { getOrCreateUser } from "./src/db/users.ts";
import {
  adjustSingleTireStock,
  cancelSaleTransaction,
  claimInitialAdminPin,
  cleanupExpiredSessions,
  closeCashShiftTransaction,
  createSaleTransaction,
  createSessionRecord,
  createSingleTire,
  deleteSingleTire,
  executeRollbackToRevision,
  getAuthSetupStatus,
  getCommercialConfigFromDb,
  getNextReceiptNumberPreview,
  getRevisionWithSnapshot,
  importClientLegacyCache,
  listAllCashShifts,
  listAllSales,
  listAllTires,
  listRevisionsMeta,
  migrateLegacyBackupsIfEmpty,
  openCashShiftTransaction,
  replaceAllTires,
  revokeAllSessions,
  SaleValidationError,
  saveCommercialConfigToDb,
  setSaleDeliveryTransaction,
  updateAdminCredentials,
  updateSingleTire,
  validateSessionToken,
  verifyAdminMasterKey,
  verifyAdminPin,
} from "./src/db/repository.ts";

const requireAdminAuth = requireAuth;

dotenv.config();

const app = express();

const getPort = (): number => {
  const portArgIdx = process.argv.indexOf("--port");
  if (portArgIdx !== -1 && process.argv[portArgIdx + 1]) {
    const p = parseInt(process.argv[portArgIdx + 1], 10);
    if (!isNaN(p)) return p;
  }
  if (process.env.DEFAULT_APP_PORT) {
    const p = parseInt(process.env.DEFAULT_APP_PORT, 10);
    if (!isNaN(p)) return p;
  }
  if (process.env.PORT && process.env.PORT !== "8080") {
    const p = parseInt(process.env.PORT, 10);
    if (!isNaN(p)) return p;
  }
  return 3000;
};

const PORT = getPort();
const httpServer = http.createServer(app);

// Increase payload limit for Excel sample rows and catalog history backups
app.use(express.json({ limit: "50mb" }));

// Lazy initialization of GoogleGenAI to prevent startup failures if key is missing
let aiClient: GoogleGenAI | null = null;
function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return null;
  }
  if (!aiClient) {
    aiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return aiClient;
}

// Check for rate-limiting (429), high demand (503), or quota exhaustion
function isQuotaOrUnavailable(err: any): boolean {
  if (!err) return false;
  const status = err.status || err.code;
  const msg = String(err.message || err);
  return (
    status === 429 ||
    status === 503 ||
    msg.includes("429") ||
    msg.includes("503") ||
    msg.includes("RESOURCE_EXHAUSTED") ||
    msg.includes("UNAVAILABLE") ||
    msg.includes("high demand") ||
    msg.includes("quota")
  );
}

// In-memory cache for dynamic story styles to avoid redundant Gemini calls
const storyStyleCache = new Map<string, { style: any; timestamp: number }>();

function synthesizeServerStoryStyle(userPrompt: string, brand?: string, model?: string) {
  const p = (userPrompt || "").toLowerCase().trim();
  const brandName = (brand || "Cotta").toUpperCase();

  // 0. PRIMAVERA / FLORES / JARDÍN / CAMPO DE FLORES
  if (
    p.includes("flor") ||
    p.includes("primavera") ||
    p.includes("petalo") ||
    p.includes("jardin") ||
    p.includes("jardín") ||
    p.includes("tulipan") ||
    p.includes("amapola") ||
    p.includes("pradera") ||
    p.includes("margarita") ||
    p.includes("girasol") ||
    p.includes("rosa") ||
    p.includes("molino") ||
    (p.includes("campo") && !p.includes("4x4") && !p.includes("tierra") && !p.includes("barro") && !p.includes("duna") && !p.includes("offroad"))
  ) {
    const isGarden = p.includes("jardin") || p.includes("jardín") || p.includes("cantero") || p.includes("tulipan") || p.includes("orden") || p.includes("parque");
    const themeTitle = isGarden ? "🌷 Jardín Floral Primaveral (Onda Jardín)" : "🌸 Campo de Flores Silvestres (Onda Campo)";
    return {
      themeName: themeTitle,
      bgGradient: "from-[#032e16] via-[#064e3b] to-[#022c22]",
      accentColor: isGarden ? "#ec4899" : "#f43f5e",
      secondaryColor: "#22c55e",
      glowColor: "rgba(244, 63, 94, 0.5)",
      tireAnimationType: "float-drift",
      particles: "smoke",
      tagline: isGarden ? `JARDÍN DE OFERTAS EN PRIMAVERA • ${brandName}` : `DISFRUTÁ LA RUTA EN PRIMAVERA • ${brandName}`,
      badgeStyle: "pill",
      storyMood: isGarden ? "Jardín botánico armónico con canteros curvos y tulipanes" : "Relieve de colinas primaverales con molino al fondo y flores silvestres",
      motionBackground: "generative-prompt",
      customMotionConfig: {
        prompt: userPrompt,
        themeName: themeTitle,
        skyColors: ["#0284c7", "#38bdf8", "#fef08a"],
        horizonYRatio: 0.38,
        groundStyle: isGarden ? "flower-garden" : "flower-wildfield",
        groundReflection: false,
        lightingStyle: "sunlight",
        ambientLightColor: "#fde047",
        particlesType: "flower-petals",
        particleColor: isGarden ? "#f472b6" : "#fb7185",
        particleSecondaryColor: "#ffffff",
        particleDensity: 70,
        speedMultiplier: 0.75,
        cameraBobbing: true,
        pulseWaveIntensity: 0.3,
      },
    };
  }

  // 1. LLUVIA / TOKIO / MOJADO
  if (p.includes("lluvia") || p.includes("mojado") || p.includes("rain") || p.includes("agua") || p.includes("tormenta")) {
    return {
      themeName: "🌧️ Lluvia & Asfalto Neón Tokio",
      bgGradient: "from-[#030712] via-[#0a0f1d] to-[#010409]",
      accentColor: "#38bdf8",
      secondaryColor: "#c084fc",
      glowColor: "rgba(56, 189, 248, 0.5)",
      tireAnimationType: "float-drift",
      particles: "sparks",
      tagline: `MÁXIMA ADHERENCIA EN MOJADO • ${brandName}`,
      badgeStyle: "neon",
      storyMood: "Lluvia cinematográfica con asfalto mojado y reflejos neón",
      motionBackground: "generative-prompt",
      customMotionConfig: {
        prompt: userPrompt,
        themeName: "🌧️ Lluvia & Asfalto Neón Tokio",
        skyColors: ["#020617", "#0f172a", "#050b14"],
        horizonYRatio: 0.37,
        groundStyle: "wet-asphalt",
        groundReflection: true,
        lightingStyle: "neon-lasers",
        ambientLightColor: "#38bdf8",
        particlesType: "rain",
        particleColor: "#38bdf8",
        particleSecondaryColor: "#c084fc",
        particleDensity: 90,
        speedMultiplier: 1.4,
        cameraBobbing: true,
        pulseWaveIntensity: 0.6,
      },
    };
  }

  // 2. DESIERTO / DUNAS / OFFROAD 4X4
  if (p.includes("desierto") || p.includes("duna") || p.includes("sahara") || p.includes("arena") || p.includes("4x4") || p.includes("offroad") || p.includes("off-road") || p.includes("barro") || p.includes("tierra") || p.includes("hilux") || p.includes("ranger")) {
    return {
      themeName: "🏜️ Dunas & Desierto 4x4",
      bgGradient: "from-[#1c120c] via-[#140b05] to-[#080402]",
      accentColor: "#f97316",
      secondaryColor: "#eab308",
      glowColor: "rgba(249, 115, 22, 0.45)",
      tireAnimationType: "offroad-bounce",
      particles: "smoke",
      tagline: `FUERZA TODO TERRENO • ${brandName}`,
      badgeStyle: "pill",
      storyMood: "Tracción salvaje sobre dunas, arena y relieve agreste",
      motionBackground: "generative-prompt",
      customMotionConfig: {
        prompt: userPrompt,
        themeName: "🏜️ Dunas & Desierto 4x4",
        skyColors: ["#29150b", "#180c05", "#0c0602"],
        horizonYRatio: 0.42,
        groundStyle: "sand-dunes",
        groundReflection: false,
        lightingStyle: "god-rays",
        ambientLightColor: "#f97316",
        particlesType: "dust-sand",
        particleColor: "#eab308",
        particleSecondaryColor: "#f97316",
        particleDensity: 55,
        speedMultiplier: 0.9,
        cameraBobbing: true,
        pulseWaveIntensity: 0.4,
      },
    };
  }

  // 3. FUEGO / VOLCÁN / CALOR
  if (p.includes("fuego") || p.includes("lava") || p.includes("volcan") || p.includes("calor") || p.includes("llama")) {
    return {
      themeName: "🔥 Furia Volcánica & Magma",
      bgGradient: "from-[#1f0606] via-[#140303] to-[#060000]",
      accentColor: "#ef4444",
      secondaryColor: "#f97316",
      glowColor: "rgba(239, 68, 68, 0.55)",
      tireAnimationType: "speed-zoom",
      particles: "embers",
      tagline: `POTENCIA EXPLOSIVA • ${brandName}`,
      badgeStyle: "skew",
      storyMood: "Asfalto incandescente y brasas ardientes",
      motionBackground: "generative-prompt",
      customMotionConfig: {
        prompt: userPrompt,
        themeName: "🔥 Furia Volcánica & Magma",
        skyColors: ["#280808", "#180404", "#080000"],
        horizonYRatio: 0.38,
        groundStyle: "volcanic-magma",
        groundReflection: true,
        lightingStyle: "strobe-flashes",
        ambientLightColor: "#ef4444",
        particlesType: "embers",
        particleColor: "#f97316",
        particleSecondaryColor: "#ef4444",
        particleDensity: 65,
        speedMultiplier: 1.3,
        cameraBobbing: true,
        pulseWaveIntensity: 0.7,
      },
    };
  }

  // 4. NIEVE / HIELO / PATAGONIA
  if (p.includes("nieve") || p.includes("hielo") || p.includes("polar") || p.includes("glaciar") || p.includes("patagonia") || p.includes("frio")) {
    return {
      themeName: "❄️ Glaciar & Nieve Austral",
      bgGradient: "from-[#08121e] via-[#050c14] to-[#020508]",
      accentColor: "#7dd3fc",
      secondaryColor: "#e0f2fe",
      glowColor: "rgba(125, 211, 252, 0.5)",
      tireAnimationType: "float-drift",
      particles: "smoke",
      tagline: `SEGURIDAD BAJO CERO • ${brandName}`,
      badgeStyle: "pill",
      storyMood: "Hielo ártico con auroras boreales y nieve en suspensión",
      motionBackground: "generative-prompt",
      customMotionConfig: {
        prompt: userPrompt,
        themeName: "❄️ Glaciar & Nieve Austral",
        skyColors: ["#0f172a", "#1e293b", "#08121e"],
        horizonYRatio: 0.39,
        groundStyle: "snow-ice",
        groundReflection: true,
        lightingStyle: "aurora-borealis",
        ambientLightColor: "#7dd3fc",
        particlesType: "snow-flakes",
        particleColor: "#e0f2fe",
        particleSecondaryColor: "#7dd3fc",
        particleDensity: 70,
        speedMultiplier: 0.8,
        cameraBobbing: false,
        pulseWaveIntensity: 0.3,
      },
    };
  }

  // 5. HIPERESPACIO / GALAXIA / COSMOS
  if (p.includes("espacio") || p.includes("galaxia") || p.includes("estrella") || p.includes("cosmos") || p.includes("warp")) {
    return {
      themeName: "🌌 Hiperespacio & Galaxia Warp",
      bgGradient: "from-[#0a0518] via-[#05020c] to-[#010003]",
      accentColor: "#a855f7",
      secondaryColor: "#38bdf8",
      glowColor: "rgba(168, 85, 247, 0.5)",
      tireAnimationType: "spin-3d",
      particles: "speed-lines",
      tagline: `VELOCIDAD DE LA LUZ • ${brandName}`,
      badgeStyle: "neon",
      storyMood: "Viaje estelar cósmico con estrellas en aceleración hiperespacial",
      motionBackground: "generative-prompt",
      customMotionConfig: {
        prompt: userPrompt,
        themeName: "🌌 Hiperespacio & Galaxia Warp",
        skyColors: ["#120524", "#0a0214", "#000000"],
        horizonYRatio: 0.5,
        groundStyle: "starfield-warp",
        groundReflection: false,
        lightingStyle: "god-rays",
        ambientLightColor: "#c084fc",
        particlesType: "starfield",
        particleColor: "#ffffff",
        particleSecondaryColor: "#a855f7",
        particleDensity: 80,
        speedMultiplier: 1.8,
        cameraBobbing: false,
        pulseWaveIntensity: 0.8,
      },
    };
  }

  // 6. F1 / PISTA / MONACO / RACING
  if (p.includes("f1") || p.includes("carrera") || p.includes("sport") || p.includes("pista") || p.includes("velocidad") || p.includes("monaco") || p.includes("drift")) {
    return {
      themeName: "🏎️ Pista de Carrera F1",
      bgGradient: "from-[#110505] via-[#1a0808] to-[#0a0000]",
      accentColor: "#ef4444",
      secondaryColor: "#facc15",
      glowColor: "rgba(239, 68, 68, 0.45)",
      tireAnimationType: "speed-zoom",
      particles: "speed-lines",
      tagline: `MÁXIMA ADHERENCIA • ${brandName}`,
      badgeStyle: "skew",
      storyMood: "Adrenalina, asfalto caliente y alta competición",
      motionBackground: "generative-prompt",
      customMotionConfig: {
        prompt: userPrompt,
        themeName: "🏎️ Pista de Carrera F1",
        skyColors: ["#140707", "#0f0404", "#040000"],
        horizonYRatio: 0.36,
        groundStyle: "racing-circuit",
        groundReflection: true,
        lightingStyle: "tunnel-lights",
        ambientLightColor: "#ef4444",
        particlesType: "sparks",
        particleColor: "#facc15",
        particleSecondaryColor: "#ef4444",
        particleDensity: 60,
        speedMultiplier: 1.5,
        cameraBobbing: true,
        pulseWaveIntensity: 0.6,
      },
    };
  }

  // 7. CYBERPUNK / SYNTHWAVE / NEON
  if (p.includes("neon") || p.includes("cyber") || p.includes("futur") || p.includes("violeta") || p.includes("cyan") || p.includes("azul") || p.includes("synth")) {
    return {
      themeName: "🌃 Synthwave Cyberpunk",
      bgGradient: "from-[#0d0718] via-[#160b2e] to-[#05020c]",
      accentColor: "#a855f7",
      secondaryColor: "#06b6d4",
      glowColor: "rgba(168, 85, 247, 0.45)",
      tireAnimationType: "cyber-pulse",
      particles: "sparks",
      tagline: `TECNOLOGÍA RADIAL • ${brandName}`,
      badgeStyle: "neon",
      storyMood: "Futurismo tecnológico y luces de neón",
      motionBackground: "generative-prompt",
      customMotionConfig: {
        prompt: userPrompt,
        themeName: "🌃 Synthwave Cyberpunk",
        skyColors: ["#19082c", "#0f031b", "#030006"],
        horizonYRatio: 0.38,
        groundStyle: "neon-grid",
        groundReflection: true,
        lightingStyle: "neon-lasers",
        ambientLightColor: "#a855f7",
        particlesType: "neon-dots",
        particleColor: "#ec4899",
        particleSecondaryColor: "#06b6d4",
        particleDensity: 50,
        speedMultiplier: 1.3,
        cameraBobbing: false,
        pulseWaveIntensity: 0.7,
      },
    };
  }

  // DEFAULT DYNAMIC PROCEDURAL THEME
  return {
    themeName: "🎨 Estilo Motion Cinemático",
    bgGradient: "from-[#141414] via-[#0d0d0d] to-[#040404]",
    accentColor: "#facc15",
    secondaryColor: "#ef4444",
    glowColor: "rgba(250, 204, 21, 0.45)",
    tireAnimationType: "spin-3d",
    particles: "speed-lines",
    tagline: userPrompt && userPrompt.length < 35 ? userPrompt.toUpperCase() : `EDICIÓN ESPECIAL • ${brandName}`,
    badgeStyle: "skew",
    storyMood: userPrompt || "Alto impacto visual",
    motionBackground: "generative-prompt",
    customMotionConfig: {
      prompt: userPrompt,
      themeName: "🎨 Estilo Motion Cinemático",
      skyColors: ["#0a0a0a", "#171717", "#000000"],
      horizonYRatio: 0.38,
      groundStyle: "wet-asphalt",
      groundReflection: true,
      lightingStyle: "tunnel-lights",
      ambientLightColor: "#facc15",
      particlesType: "speed-streaks",
      particleColor: "#facc15",
      particleSecondaryColor: "#ef4444",
      particleDensity: 45,
      speedMultiplier: 1.2,
      cameraBobbing: true,
      pulseWaveIntensity: 0.5,
    },
  };
}

// Interface for AI Analysis request
interface SheetPayload {
  sheetName: string;
  headers: string[];
  sampleRows: any[][];
  sampleRowsTop?: any[][];
  sampleRowsMid?: any[][];
  sampleRowsEnd?: any[][];
  columnProfiles?: Array<{
    colIndex: number;
    headerName: string;
    samples: string[];
    detectedPattern?: string;
  }>;
  totalRows: number;
  detectedBrandCandidate?: string;
  detectedBranchCandidate?: string;
}

interface AnalyzeExcelRequest {
  fileName?: string;
  sheetNames?: string[];
  headers?: string[];
  sampleRows?: any[][];
  totalRows?: number;
  sheetsData?: SheetPayload[];
}

// Fallback heuristic analyzer when Gemini API is unavailable or offline
function fallbackContextualAnalysis(
  headers: string[],
  sampleRows: any[][],
  sheetName?: string
) {
  const norm = (s: any) =>
    String(s || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]/g, "")
      .trim();

  let marcaCol: string | undefined;
  let modeloCol: string | undefined;
  let dimensionesCol: string | undefined;
  let rodadoCol: string | undefined;
  let categoriaCol: string | undefined;
  let indiceCol: string | undefined;
  let precioContadoCol: string | undefined;
  let precioCuota4Col: string | undefined;
  let precioCuota20Col: string | undefined;
  let stockCol: string | undefined;
  let codigoCol: string | undefined;
  let descripcionCol: string | undefined;

  const detectedInstallments: Array<{
    header: string;
    installmentCount: number;
    label: string;
    suggestedFor?: "precioCuota4" | "precioCuota20";
  }> = [];

  // Check installment columns
  for (const h of headers) {
    const n = norm(h);
    // 4 cuotas variants
    if (
      n === "4" ||
      n === "c4" ||
      n === "4c" ||
      n === "4ctas" ||
      n === "4cta" ||
      n === "cuota4" ||
      n === "cuotas4" ||
      n === "plan4" ||
      n === "4fijas" ||
      n.includes("cuota4") ||
      n.includes("4cuota") ||
      n.includes("4cta") ||
      n.includes("c4")
    ) {
      if (!precioCuota4Col) {
        precioCuota4Col = h;
        detectedInstallments.push({
          header: h,
          installmentCount: 4,
          label: "4 Cuotas",
          suggestedFor: "precioCuota4",
        });
      }
    } else if (
      n === "20" ||
      n === "c20" ||
      n === "20c" ||
      n === "20ctas" ||
      n === "20cta" ||
      n === "cuota20" ||
      n === "cuotas20" ||
      n === "plan20" ||
      n === "20fijas" ||
      n.includes("cuota20") ||
      n.includes("20cuota") ||
      n.includes("20cta") ||
      n.includes("c20")
    ) {
      if (!precioCuota20Col) {
        precioCuota20Col = h;
        detectedInstallments.push({
          header: h,
          installmentCount: 20,
          label: "20 Cuotas",
          suggestedFor: "precioCuota20",
        });
      }
    } else if (n.includes("cuota") || n.includes("cta") || n.includes("plan")) {
      const matchNum = n.match(/\d+/);
      const count = matchNum ? parseInt(matchNum[0], 10) : 0;
      detectedInstallments.push({
        header: h,
        installmentCount: count,
        label: `${count > 0 ? count : ""} Cuotas`.trim(),
      });
    }
  }

  // Check cash price (excluding detected cuotas)
  for (const h of headers) {
    if (h === precioCuota4Col || h === precioCuota20Col) continue;
    const n = norm(h);
    if (
      n === "precio" ||
      n === "contado" ||
      n === "pcontado" ||
      n === "efectivo" ||
      n === "lista" ||
      n === "preciolista" ||
      n === "mayorista" ||
      n === "unitario" ||
      n === "total" ||
      n.includes("contado") ||
      n.includes("efectivo") ||
      n.includes("precio")
    ) {
      if (!precioContadoCol) precioContadoCol = h;
    }
  }

  // Helper: check if text is a tire dimension (e.g. "215/55r16xl", "205/55 R16", "LT245/75R16", "31x10.50R15")
  const isDimLike = (val: any): boolean => {
    const str = String(val || "").trim();
    if (!str) return false;
    return (
      /(?:^|[^0-9A-Z])(?:LT|ST|P)?\s*[1-3]\d{2}\s*[\/\-_.\s]\s*\d{2}(?:\.\d)?(?:\s*(?:ZR|R|-)?\s*\d{2}(?:\.5)?(?:C|XL|RF)?)?/i.test(str) ||
      /\b[2-4]\d\s*[xX\*]\s*\d{1,2}(?:\.\d{1,2})?\s*R?\s*\d{2}\b/i.test(str) ||
      /\b\d{1,2}\.\d{2}\s*(?:R|-)?\s*\d{2}(?:\.5)?\b/i.test(str)
    );
  };

  // Helper: check if column values in sampleRows are compatible with role
  const isColCompatible = (headerName: string, role: "marca" | "dimensiones" | "modelo" | "precio" | "stock"): boolean => {
    const colIdx = headers.indexOf(headerName);
    if (colIdx < 0 || !sampleRows || sampleRows.length === 0) return true;
    const vals = sampleRows.map((r) => String(r?.[colIdx] || "").trim()).filter(Boolean);
    if (vals.length === 0) return true;
    const dimCount = vals.filter(isDimLike).length;
    const numCount = vals.filter((v) => !isDimLike(v) && /^[\$\s\d.,-]+$/.test(v)).length;
    if (role === "marca") {
      if (dimCount / vals.length >= 0.1 || numCount / vals.length >= 0.4) return false;
    }
    if (role === "dimensiones") {
      if (numCount / vals.length >= 0.6 && dimCount === 0) return false;
    }
    if (role === "precio") {
      if (dimCount / vals.length >= 0.15) return false;
    }
    if (role === "stock") {
      if (dimCount / vals.length >= 0.1) return false;
    }
    return true;
  };

  // Check dimensiones FIRST so dimension columns are never misclassified as marca or modelo
  for (const h of headers) {
    if (h === precioCuota4Col || h === precioCuota20Col || h === precioContadoCol) continue;
    const n = norm(h);
    if (!dimensionesCol && (n === "medida" || n === "medidas" || n === "dimensiones" || n === "dimension" || n === "size" || n === "med")) {
      if (isColCompatible(h, "dimensiones")) dimensionesCol = h;
    }
  }
  // Content fallback for dimensionesCol
  if (!dimensionesCol && sampleRows && sampleRows.length > 0) {
    let bestIdx = -1;
    let bestDims = 0;
    headers.forEach((h, idx) => {
      if (h === precioCuota4Col || h === precioCuota20Col || h === precioContadoCol) return;
      const count = sampleRows.filter((r) => isDimLike(r?.[idx])).length;
      if (count > bestDims) {
        bestDims = count;
        bestIdx = idx;
      }
    });
    if (bestIdx >= 0 && bestDims >= 1) {
      dimensionesCol = headers[bestIdx];
    }
  }

  // Check marca, modelo, stock, codigo, descripcion (strictly excluding dimensionesCol and checking cell values)
  for (const h of headers) {
    if (h === precioCuota4Col || h === precioCuota20Col || h === precioContadoCol || h === dimensionesCol) continue;
    const n = norm(h);
    if (!marcaCol && (n === "marca" || n === "brand" || n === "fabr" || n === "fabricante" || n === "m" || (n.length >= 4 && n.includes("marca")))) {
      if (isColCompatible(h, "marca")) marcaCol = h;
    }
    if (!modeloCol && (n === "modelo" || n === "model" || n === "diseno" || n === "linea")) {
      if (isColCompatible(h, "modelo")) modeloCol = h;
    }
    if (!stockCol && (n === "stock" || n === "cant" || n === "cantidad" || n === "disp" || n === "unidades" || n === "existencia")) {
      if (isColCompatible(h, "stock")) stockCol = h;
    }
    if (!codigoCol && (n === "codigo" || n === "cod" || n === "sku" || n === "art" || n === "articulo")) {
      codigoCol = h;
    }
    if (!descripcionCol && (n === "descripcion" || n === "desc" || n === "producto" || n === "detalle" || n === "item")) {
      descripcionCol = h;
    }
  }

  // Detect brand in sheet name if available
  let detectedBrand: string | undefined;
  if (sheetName) {
    const snLower = sheetName.toLowerCase();
    const commonBrands = [
      "michelin", "pirelli", "bridgestone", "goodyear", "firestone", "dunlop",
      "continental", "fate", "hankook", "yokohama", "kumho", "bfgoodrich",
      "westlake", "pace", "zmax", "onyx", "fortune", "triangle", "linglong",
      "roadstone", "maxxis", "toyo", "nexen", "cooper", "falken", "sailun",
      "royal black", "general tire", "gt radial", "aptany", "grenlander"
    ];
    for (const b of commonBrands) {
      if (snLower.includes(b.replace(/\s+/g, ""))) {
        detectedBrand = b.charAt(0).toUpperCase() + b.slice(1);
        break;
      }
    }
  }

  const snNorm = norm(sheetName || "");
  const headersJoined = headers.map((h) => norm(h)).join(" ");
  let archetype: string = "generic";
  let segmento: "calle" | "camion" = "calle";

  if (headersJoined.includes("cai") && (headersJoined.includes("1530") || headersJoined.includes("060") || headersJoined.includes("0300"))) {
    archetype = "camion_pirelli_michelin_list";
    segmento = "camion";
  } else if (headersJoined.includes("10pagos") && headersJoined.includes("12pagos") && !headersJoined.includes("0180")) {
    archetype = "camion_alt_mixto";
    segmento = "camion";
  } else if (headersJoined.includes("0180") || (headersJoined.includes("0300") && headersJoined.includes("10pagos"))) {
    archetype = "camion_matriz";
    segmento = "camion";
  } else if (headersJoined.includes("cai") && headersJoined.includes("gama") && headersJoined.includes("tecno")) {
    archetype = headersJoined.includes("3cuotas") || headersJoined.includes("nacion")
      ? "calle_michelin_nacion"
      : "calle_michelin_pampa";
    segmento = "calle";
  } else if (headersJoined.includes("menonita") || headersJoined.includes("diseno")) {
    archetype = headersJoined.includes("3cuotas") || headersJoined.includes("nacion")
      ? "calle_alt_nacion"
      : "calle_alt_pampa";
    segmento = "calle";
  } else if (snNorm.includes("camion") || detectedBrand === "Onyx" || detectedBrand === "Evergreen" || detectedBrand === "Zmax") {
    segmento = "camion";
  }

  return {
    detectedBrand,
    archetype,
    segmento,
    mapping: {
      marcaCol,
      modeloCol,
      dimensionesCol,
      rodadoCol,
      categoriaCol,
      indiceCol,
      precioContadoCol,
      precioCuota4Col,
      precioCuota20Col,
      stockCol,
      codigoCol,
      descripcionCol,
    },
    detectedInstallmentHeaders: detectedInstallments,
    hasCompoundDescription: Boolean(descripcionCol && (!dimensionesCol || !marcaCol)),
    compoundColumn: descripcionCol,
    insights: sheetName
      ? `Página "${sheetName}": se identificaron ${headers.length} columnas (${segmento.toUpperCase()}). ${detectedBrand ? `Marca detectada: ${detectedBrand}.` : ""}`
      : "Detección contextual heurística: se identificaron las columnas según nomenclatura automotriz y financiera.",
    cuotasPolicy: "use_detected_columns",
    confidence: "medium",
  };
}

// ----------------------------------------------------
// API ENDPOINT: POST /api/analyze-excel
// AGENTE ESPECIALISTA EN INTELIGENCIA DE NEUMÁTICOS Y CATÁLOGOS MULTI-PÁGINA
// ----------------------------------------------------
app.post("/api/analyze-excel", requireAdminAuth, async (req, res) => {
  try {
    const { fileName, sheetNames, headers, sampleRows, totalRows, sheetsData } =
      req.body as AnalyzeExcelRequest & {
        sheetsData?: Array<{
          sheetName: string;
          headers: string[];
          headerRowIndex?: number;
          sampleRows?: any[][];
          sampleRowsTop?: any[][];
          sampleRowsMid?: any[][];
          sampleRowsEnd?: any[][];
          columnProfiles?: Array<{
            colIndex: number;
            headerName: string;
            samples: string[];
            detectedPattern?: string;
          }>;
          totalRows: number;
          detectedBrandCandidate?: string;
          detectedBranchCandidate?: string;
        }>;
      };

    const sheetsToAnalyze = sheetsData && Array.isArray(sheetsData) && sheetsData.length > 0
      ? sheetsData
      : [
          {
            sheetName: (sheetNames && sheetNames[0]) || "Hoja1",
            headers: headers || [],
            sampleRows: sampleRows || [],
            sampleRowsTop: (sampleRows || []).slice(0, 5),
            sampleRowsMid: [],
            sampleRowsEnd: [],
            totalRows: totalRows || (sampleRows ? sampleRows.length : 0),
          },
        ];

    const ai = getAiClient();

    // If Gemini API is not configured or offline, run enhanced multi-sheet tire heuristic engine
    if (!ai) {
      console.log("GEMINI_API_KEY no configurada. Usando motor contextual heurístico especializado en neumáticos.");
      const sheetsAnalysis = sheetsToAnalyze.map((s) => {
        const sampleRows = s.sampleRowsTop && s.sampleRowsTop.length > 0 ? s.sampleRowsTop : (s.sampleRows || []);
        const singleAnalysis = fallbackContextualAnalysis(s.headers, sampleRows, s.sheetName);
        return {
          sheetName: s.sheetName,
          detectedBrand: s.detectedBrandCandidate || singleAnalysis.detectedBrand,
          detectedBranch: s.detectedBranchCandidate,
          mapping: singleAnalysis.mapping,
          detectedInstallmentHeaders: singleAnalysis.detectedInstallmentHeaders,
          compoundColumn: singleAnalysis.compoundColumn,
          insights: singleAnalysis.insights,
        };
      });

      const firstAnalysis = fallbackContextualAnalysis(
        sheetsToAnalyze[0]?.headers || [],
        sheetsToAnalyze[0]?.sampleRowsTop || sheetsToAnalyze[0]?.sampleRows || [],
        sheetsToAnalyze[0]?.sheetName
      );

      res.json({
        success: true,
        source: "heuristic",
        analysis: {
          ...firstAnalysis,
          insights: `Agente Local de Neumáticos: se analizaron ${sheetsToAnalyze.length} página(s). Estructuras identificadas según marcas, medidas estándar (13" a 22"), cuotas y precios de catálogo automotriz.`,
          sheets: sheetsAnalysis,
        },
      });
      return;
    }

    // Build comprehensive multi-section prompt for Gemini 3.8 Flash
    const formattedSheetsSummary = sheetsToAnalyze.map((s, idx) => {
      const topRows = (s.sampleRowsTop || s.sampleRows || []).slice(0, 6);
      const midRows = (s.sampleRowsMid || []).slice(0, 4);
      const endRows = (s.sampleRowsEnd || []).slice(0, 4);

      const formatRowBlock = (rows: any[][], label: string) => {
        if (!rows || rows.length === 0) return `    (${label}: sin datos)`;
        return rows
          .map((row, rIdx) => {
            const rowObj: Record<string, any> = {};
            s.headers.forEach((h, cIdx) => {
              if (row[cIdx] !== undefined && String(row[cIdx]).trim() !== "") {
                rowObj[h || `Col_${cIdx + 1}`] = row[cIdx];
              }
            });
            return `    [${label} #${rIdx + 1}] ${JSON.stringify(rowObj)}`;
          })
          .join("\n");
      };

      const profilesStr = (s.columnProfiles || [])
        .map((cp) => `  * Columna ${cp.colIndex + 1} ("${cp.headerName}"): Muestras: [${cp.samples.slice(0, 4).map(v => JSON.stringify(v)).join(", ")}]${cp.detectedPattern ? ` | Patrón detectado: ${cp.detectedPattern}` : ""}`)
        .join("\n");

      return `========================================================
PÁGINA ${idx + 1}/${sheetsToAnalyze.length}: "${s.sheetName}"
========================================================
- Metadatos: Total filas estimadas: ${s.totalRows} | Total columnas: ${s.headers.length}
- Marca sugerida por metadatos de hoja: ${s.detectedBrandCandidate || "No explícita en nombre de hoja"}
- Sucursal sugerida por metadatos de hoja: ${s.detectedBranchCandidate || "Todas las sucursales"}
- Encabezados detectados: ${JSON.stringify(s.headers)}

PERFIL DE CONTENIDO POR COLUMNA:
${profilesStr || "  (Perfil automático generado en base a muestras)"}

MUESTRAS ESTRATIFICADAS A LO LARGO DE LA HOJA:
- Filas iniciales:
${formatRowBlock(topRows, "Inicio")}
${midRows.length > 0 ? `- Filas medias (inspección intermedia):\n${formatRowBlock(midRows, "Medio")}` : ""}
${endRows.length > 0 ? `- Filas finales (inspección profunda):\n${formatRowBlock(endRows, "Final")}` : ""}`;
    });

    const prompt = `Actúa como el AGENTE ESPECIALISTA EN INTELIGENCIA DE DATOS DE NEUMÁTICOS Y CATÁLOGOS AUTOMOTRICES en Argentina y Mercosur.

Tu objetivo es analizar un archivo Excel completo (incluyendo archivos grandes y con múltiples páginas/hojas), interpretar exhaustivamente qué representa cada dato, columna, metadato y fila, sin limitarte solo a la primera fila, y devolver el esquema unificado de importación.

ARCHIVO A ANALIZAR:
- Nombre de archivo: "${fileName || "catalogo_neumaticos.xlsx"}"
- Total de páginas / pestañas: ${sheetsToAnalyze.length}
- Lista de pestañas: ${JSON.stringify(sheetsToAnalyze.map(s => s.sheetName))}

DETALLE EXHAUSTIVO DE TODAS LAS PÁGINAS DEL ARCHIVO:
${formattedSheetsSummary.join("\n\n")}

CONOCIMIENTO ESPECIALIZADO DE NEUMÁTICOS (DEBES APLICARLO ESTRICTAMENTE):
1. MEDIDAS Y DIMENSIONES DE CUBIERTAS:
   - Formato Métrico de Auto/Pasajero (PCR): [ancho]/[perfil] R[rodado] (ej: 205/55R16, 175/65R14, 185/60 R15, 225/45ZR17, 195/55 R16, 215/65R16).
   - Formato Utilitario / Furgón / Carga Liviana: Letra 'C' al final del rodado (ej: 195/70R15C, 225/70R15C, 205/75R16C) o prefijo 'LT' (ej: LT245/75R16, LT235/85R16). Categoría: "Utilitario".
   - Formato Camioneta / SUV / Pick-up / 4x4 (AT/MT/HT): Medidas altas como 265/70R16, 265/65R17, 265/60R18, 275/65R18, o Flotación en pulgadas (31X10.50R15, 33X12.50R15, 35X12.50R17). Categoría: "Camioneta".
   - Agrícola / Vial: 18.4-38, 12.4-24, 7.50-16.

2. MARCAS AUTOMOTRICES:
   - Principales e Históricas: Michelin, BFGoodrich, Pirelli, Bridgestone, Firestone, Goodyear, Continental, Fate, Dunlop, Hankook, Yokohama, Kumho, Maxxis, Nexen, Toyo, Cooper, Falken.
   - Importadas / Emergentes: Westlake, Pace, Zmax, Onyx, Centara, Aplus, Compasal, Habilead, Kapsen, Royal Black, Roadcruza, Hifly, Sunfull, Triangle, Linglong, Double King, Tourador, Chaoyang, Aptany, Grenlander.
   - METADATOS DE PÁGINA: Si el nombre de la página es "PIRELLI", "MICHELIN", "PACE", "FATE AUTO", etc., la marca pertenece a TODA la página y debe figurar en "detectedBrand" si las filas no tienen columna de marca explícita.
   - Si una página contiene múltiples marcas en filas internas (subtítulos o sección), indícalo en "notes" e identifica la columna que contiene la marca.
   - REGLA CRÍTICA ANTI-CONFUSIÓN (PROHIBIDO CONFUNDIR MEDIDAS CON MARCAS):
     * Cadenas como "215/55r16xl", "215/55R16", "205/55 R16", "175/65R14", "LT245/75R16", "31X10.50R15", "195/70R15C", "185R14C", "7.50R16" son SIEMPRE MEDIDAS DE NEUMÁTICOS (dimensionesCol), ¡JAMÁS una marca!
     * Índices como "91V", "97W", "XL", "RF", "8PR", "109/107R" son índices de carga/velocidad (indiceCol), ¡JAMÁS una marca!
     * Precios, números puros o códigos SKU son precios/stock/código, ¡JAMÁS una marca!
     * Si la hoja NO tiene columna explícita de marcas (y por ejemplo empieza con columna "MEDIDA" o "M" con valores "215/55r16xl"), deja "marcaCol": null y deduce la marca desde "detectedBrand" (nombre de hoja / título) o desde texto de marca real dentro de filas. ¡NUNCA asignes una columna de medidas a "marcaCol"!

3. MODELOS Y DISEÑOS DE PISADA:
   - Reconoce modelos como: Primacy 4, Cinturato P7, Turanza ER300, Wrangler Workhorse, Maxisport 2, Dueler A/T, Scorpion ATR, Agilis, Chrono, Cargo, Zephyr, PC50, All-Terrain KO2, etc.
   - Si en el Excel viene una celda compuesta con "MEDIDA + MODELO + ÍNDICE" (ej: "205/55R16 91V PRIMACY 4" o "175/65R14 PACE PC50"), indícalo en "compoundColumn" para que el extractor descomponga cada fila limpiamente.

4. ÍNDICES DE CARGA Y VELOCIDAD:
   - Códigos alfanuméricos como 91V, 91W, 88T, 82H, 94H, 109/107R, 112S, 120/116Q. Indicar cuál columna lo contiene si está separado, o marcarlo como parte de la celda compuesta.

5. POLÍTICA DE PRECIOS Y CUOTAS EN ARGENTINA:
   - Identifica con precisión:
     * Contado / Efectivo / Transferencia (precioContadoCol)
     * Mayorista / Distribuidor / Neto (precioMayoristaCol)
     * Cuotas fijas: 4 cuotas (precioCuota4Col), 20 cuotas (precioCuota20Col), 3/6/12 cuotas Banco Nación (BNA), cheques diferidos (30/60/90/120 días), plan Menonita.
     * Analiza si las cuotas del Excel ya son el valor de la cuota individual o si son el total financiado.

6. METADATOS DE SUCURSAL Y STOCK:
   - Si el nombre de la página dice "SANTA ROSA", "AMERICA", "LOCAL", o "DEP_CENTRAL", mapea el stock a esa sucursal en "detectedBranch" ("local" | "santaRosa" | "america" | "all").
   - Identifica columnas de stock existentes.

Responde ÚNICAMENTE con un objeto JSON válido con esta estructura:
{
  "insights": "Resumen técnico ejecutivo de la estructura global del catálogo, marcas detectadas en hojas, páginas analizadas y cómo se consolida el catálogo unificado.",
  "confidence": "high" | "medium" | "low",
  "totalSheets": number,
  "mapping": {
    "marcaCol": string or null,
    "modeloCol": string or null,
    "dimensionesCol": string or null,
    "rodadoCol": string or null,
    "categoriaCol": string or null,
    "indiceCol": string or null,
    "precioContadoCol": string or null,
    "precioMayoristaCol": string or null,
    "precioCuota4Col": string or null,
    "precioCuota20Col": string or null,
    "stockCol": string or null,
    "codigoCol": string or null,
    "descripcionCol": string or null
  },
  "detectedInstallmentHeaders": [
    {
      "header": string,
      "installmentCount": number,
      "label": string,
      "suggestedFor": "precioCuota4" | "precioCuota20" | null
    }
  ],
  "compoundColumn": string or null,
    "archetype": "camion_pirelli_michelin_list" | "camion_matriz" | "calle_alt_pampa" | "calle_alt_nacion" | "calle_michelin_pampa" | "calle_michelin_nacion" | "camion_alt_mixto" | "generic",
    "segmento": "calle" | "camion",
    "sheets": [
    {
      "sheetName": string,
      "archetype": "camion_pirelli_michelin_list" | "camion_matriz" | "calle_alt_pampa" | "calle_alt_nacion" | "calle_michelin_pampa" | "calle_michelin_nacion" | "camion_alt_mixto" | "generic",
      "segmento": "calle" | "camion",
      "detectedBrand": string or null,
      "detectedBranch": "all" | "local" | "santaRosa" | "america",
      "defaultCategory": "Auto" | "Camioneta" | "Utilitario" | "Camión" | null,
      "headerRowIndex": number,
      "mapping": {
        "marcaCol": string or null,
        "modeloCol": string or null,
        "dimensionesCol": string or null,
        "rodadoCol": string or null,
        "categoriaCol": string or null,
        "indiceCol": string or null,
        "precioContadoCol": string or null,
        "precioMayoristaCol": string or null,
        "precioCuota4Col": string or null,
        "precioCuota20Col": string or null,
        "stockCol": string or null,
        "codigoCol": string or null,
        "descripcionCol": string or null
      },
      "detectedInstallmentHeaders": [
        {
          "header": string,
          "installmentCount": number,
          "label": string,
          "suggestedFor": "precioCuota4" | "precioCuota20" | null
        }
      ],
      "compoundColumn": string or null,
      "notes": "Detalles específicos de esta hoja y qué reglas aplicar a sus filas (incluye si mezcla Michelin/BFGoodrich, si tiene filas en blanco intermedias o si A combina medida + modelo)"
    }
  ]
}`;

    const response = await ai.models.generateContent({
      model: "gemini-4-hydrogen",
      contents: prompt,
      config: {
        responseMimeType: "application/json",
      },
    });

    const responseText = response.text || "{}";
    let parsedAnalysis: any;

    try {
      parsedAnalysis = JSON.parse(responseText);
    } catch (parseErr) {
      const jsonMatch = responseText.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        parsedAnalysis = JSON.parse(jsonMatch[0]);
      } else {
        throw new Error("No se pudo obtener una respuesta JSON válida del modelo.");
      }
    }

    // Post-validate AI mappings against actual column profiles & samples so dimensions/prices/indices never enter marcaCol
    const isDimSample = (val: any): boolean => {
      const s = String(val || "").trim();
      if (!s) return false;
      return (
        /(?:^|[^0-9A-Z])(?:LT|ST|P)?\s*[1-3]\d{2}\s*[\/\-_.\s]\s*\d{2}(?:\.\d)?(?:\s*(?:ZR|R|-)?\s*\d{2}(?:\.5)?(?:C|XL|RF)?)?/i.test(s) ||
        /\b[2-4]\d\s*[xX\*]\s*\d{1,2}(?:\.\d{1,2})?\s*R?\s*\d{2}\b/i.test(s) ||
        /\b\d{1,2}\.\d{2}\s*(?:R|-)?\s*\d{2}(?:\.5)?\b/i.test(s)
      );
    };
    const isNumericOrIndexSample = (val: any): boolean => {
      const s = String(val || "").trim();
      if (!s) return false;
      return /^[\$\s\d.,-]+$/.test(s) || /^\d{2,3}(?:\/\d{2,3})?[A-Z]{1,2}$/i.test(s) || /^(?:XL|RF|TL|TT|\d+PR)$/i.test(s);
    };

    const sanitizeSheetResult = (sheetResult: any, sourceSheet: any) => {
      if (!sheetResult || !sourceSheet) return sheetResult;
      const map = sheetResult.mapping || {};
      const profiles = sourceSheet.columnProfiles || [];

      if (sheetResult.detectedBrand && (isDimSample(sheetResult.detectedBrand) || isNumericOrIndexSample(sheetResult.detectedBrand))) {
        sheetResult.detectedBrand = sourceSheet.detectedBrandCandidate || null;
      }

      if (map.marcaCol) {
        const colProf = profiles.find((p: any) => p.headerName === map.marcaCol);
        const samples = colProf?.samples || [];
        const hasDim = colProf?.detectedPattern === "TIRE_DIMENSION" || samples.some(isDimSample);
        const mostlyNumOrIdx = samples.length > 0 && samples.filter(isNumericOrIndexSample).length / samples.length >= 0.4;
        if (hasDim || mostlyNumOrIdx) {
          if (hasDim && !map.dimensionesCol) {
            map.dimensionesCol = map.marcaCol;
          }
          map.marcaCol = null;
        }
      }

      if (map.precioContadoCol) {
        const colProf = profiles.find((p: any) => p.headerName === map.precioContadoCol);
        if (colProf?.detectedPattern === "TIRE_DIMENSION" || (colProf?.samples || []).some(isDimSample)) {
          map.precioContadoCol = null;
        }
      }

      sheetResult.mapping = map;
      return sheetResult;
    };

    if (Array.isArray(parsedAnalysis.sheets)) {
      parsedAnalysis.sheets = parsedAnalysis.sheets.map((aiSheet: any) => {
        const srcSheet = sheetsToAnalyze.find((s) => s.sheetName === aiSheet.sheetName) || sheetsToAnalyze[0];
        return sanitizeSheetResult(aiSheet, srcSheet);
      });
    }

    if (parsedAnalysis.mapping && sheetsToAnalyze[0]) {
      const wrapped = sanitizeSheetResult({ mapping: parsedAnalysis.mapping }, sheetsToAnalyze[0]);
      parsedAnalysis.mapping = wrapped.mapping;
    }

    // Ensure mapping exists on top-level
    if (!parsedAnalysis.mapping && parsedAnalysis.sheets && parsedAnalysis.sheets.length > 0) {
      parsedAnalysis.mapping = parsedAnalysis.sheets[0].mapping;
    }

    res.json({
      success: true,
      source: "gemini",
      analysis: parsedAnalysis,
    });
  } catch (err: any) {
    if (!isQuotaOrUnavailable(err)) {
      console.warn("Aviso en Agente Especialista /api/analyze-excel (usando motor contextual de respaldo):", err.message || err);
    }
    // Graceful multi-sheet fallback to specialized heuristic analysis
    const sheetsToAnalyze = req.body?.sheetsData || [
      {
        sheetName: "Hoja1",
        headers: req.body?.headers || [],
        sampleRows: req.body?.sampleRows || [],
        totalRows: (req.body?.sampleRows || []).length,
      },
    ];

    const sheetsAnalysis = sheetsToAnalyze.map((s: any) => {
      const sampleRows = s.sampleRowsTop && s.sampleRowsTop.length > 0 ? s.sampleRowsTop : (s.sampleRows || []);
      const single = fallbackContextualAnalysis(s.headers, sampleRows, s.sheetName);
      return {
        sheetName: s.sheetName,
        archetype: single.archetype,
        segmento: single.segmento,
        detectedBrand: s.detectedBrandCandidate || single.detectedBrand,
        detectedBranch: s.detectedBranchCandidate || "all",
        mapping: single.mapping,
        detectedInstallmentHeaders: single.detectedInstallmentHeaders,
        compoundColumn: single.compoundColumn,
        insights: single.insights,
      };
    });

    const fallbackResult = fallbackContextualAnalysis(
      sheetsToAnalyze[0]?.headers || [],
      sheetsToAnalyze[0]?.sampleRowsTop || sheetsToAnalyze[0]?.sampleRows || [],
      sheetsToAnalyze[0]?.sheetName
    );

    res.json({
      success: true,
      source: "fallback",
      analysis: {
        ...fallbackResult,
        insights: `Agente Especialista (Motor Local): Se auditaron ${sheetsToAnalyze.length} página(s). Columnas estructuradas contextualmente por marcas y dimensiones de neumáticos.`,
        sheets: sheetsAnalysis,
      },
      notice: "Análisis completado mediante motor contextual local.",
    });
  }
});

// Health check endpoint
app.get("/api/health", (req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
});

function isPrivateOrBlockedIp(ip: string): boolean {
  if (!ip) return true;
  const clean = ip.replace(/^::ffff:/i, "").toLowerCase();
  if (clean === "::1" || clean === "localhost" || clean.startsWith("fe80:") || clean.startsWith("fc") || clean.startsWith("fd")) {
    return true;
  }
  const parts = clean.split(".").map((n) => parseInt(n, 10));
  if (parts.length === 4 && parts.every((n) => !isNaN(n) && n >= 0 && n <= 255)) {
    const [a, b] = parts;
    if (a === 10) return true;
    if (a === 127) return true;
    if (a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }
  return false;
}

async function validateExternalImageUrl(raw: string): Promise<URL | null> {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    const hostname = parsed.hostname.toLowerCase();
    if (!hostname || hostname === "localhost" || hostname.endsWith(".local") || hostname.endsWith(".internal")) {
      return null;
    }
    if (net.isIP(hostname) && isPrivateOrBlockedIp(hostname)) {
      return null;
    }
    const resolved = await dns.lookup(hostname, { all: true });
    if (!resolved.length || resolved.some((r) => isPrivateOrBlockedIp(r.address))) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

// Image proxy endpoint to bypass CORS and hotlink protection so images can be drawn onto flyer canvas/PDF
app.get("/api/image-proxy", async (req, res) => {
  try {
    const rawUrl = req.query.url as string;
    if (!rawUrl || rawUrl.length > 2048) {
      return res.status(400).send("Valid URL parameter is required");
    }

    const decodedUrl = decodeURIComponent(rawUrl);
    const safeUrl = await validateExternalImageUrl(decodedUrl);
    if (!safeUrl) {
      return res.status(400).send("URL not allowed");
    }

    const imageRes = await fetch(safeUrl.toString(), {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        Accept: "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
      },
      redirect: "manual",
      signal: AbortSignal.timeout(8000),
    });

    if (!imageRes.ok) {
      return res.status(imageRes.status).send("Failed to fetch upstream image");
    }

    const contentType = imageRes.headers.get("content-type") || "";
    if (!contentType.toLowerCase().startsWith("image/")) {
      return res.status(415).send("Upstream resource is not an image");
    }

    const buffer = await imageRes.arrayBuffer();
    if (buffer.byteLength > 10 * 1024 * 1024) {
      return res.status(413).send("Image too large");
    }

    res.set("Access-Control-Allow-Origin", "*");
    res.set("Access-Control-Allow-Methods", "GET, OPTIONS");
    res.set("Cache-Control", "public, max-age=86400");
    res.set("Content-Type", contentType);
    res.send(Buffer.from(buffer));
  } catch (err: any) {
    res.status(500).send("Proxy error");
  }
});

// Endpoint to search the internet in real time for tire product photos
app.post("/api/search-tire-image", async (req, res) => {
  try {
    const { brand = "", model = "", dimensions = "", customQuery = "" } = req.body || {};

    const cleanBrand = (brand || "").trim();
    const cleanModel = (model || "").trim();
    const cleanDim = (dimensions || "").trim();

    const query =
      customQuery && customQuery.trim()
        ? customQuery.trim()
        : `${cleanBrand} ${cleanModel} ${cleanDim} tire neumatico`.trim();

    const searchCandidates = [
      query,
      `${cleanBrand} ${cleanModel} ${cleanDim} tire`,
      `${cleanBrand} ${cleanModel} cubierta`,
      `${cleanBrand} ${cleanDim} neumatico`,
    ].filter((q, idx, arr) => q.length > 2 && arr.indexOf(q) === idx);

    let foundImages: any[] = [];
    let usedQuery = query;

    for (const q of searchCandidates) {
      try {
        const pageRes = await fetch(`https://duckduckgo.com/?q=${encodeURIComponent(q)}`, {
          headers: {
            "User-Agent":
              "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
            "Accept-Language": "es-ES,es;q=0.9,en;q=0.8",
          },
          signal: AbortSignal.timeout(5000),
        });

        const html = await pageRes.text();
        const vqdMatch = html.match(/vqd=([0-9-]+)/) || html.match(/"vqd":"([^"]+)"/);
        if (!vqdMatch) continue;
        const vqd = vqdMatch[1];

        const imgRes = await fetch(
          `https://duckduckgo.com/i.js?q=${encodeURIComponent(q)}&o=json&vqd=${vqd}&f=,,,type:photo,,&p=1`,
          {
            headers: {
              "User-Agent":
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
              Referer: "https://duckduckgo.com/",
            },
            signal: AbortSignal.timeout(6000),
          }
        );

        const data = await imgRes.json();
        if (Array.isArray(data.results) && data.results.length > 0) {
          usedQuery = q;
          foundImages = data.results
            .filter(
              (item: any) =>
                item &&
                item.image &&
                typeof item.image === "string" &&
                !item.image.includes(".svg") &&
                (item.image.startsWith("http://") || item.image.startsWith("https://"))
            )
            .map((item: any) => {
              let domain = "";
              try {
                domain = new URL(item.url || item.image).hostname.replace(/^www\./, "");
              } catch {}
              return {
                url: item.image,
                proxiedUrl: `/api/image-proxy?url=${encodeURIComponent(item.image)}`,
                thumbnail: item.thumbnail || item.image,
                title: item.title || `${cleanBrand} ${cleanModel}`,
                sourceDomain: domain,
                width: item.width || 800,
                height: item.height || 800,
              };
            });

          if (foundImages.length > 0) break;
        }
      } catch (searchErr) {
        console.warn("Online search candidate failed:", q, searchErr);
      }
    }

    if (foundImages.length > 0) {
      return res.json({
        success: true,
        source: "online_web_search",
        queryUsed: usedQuery,
        totalFound: foundImages.length,
        bestImage: foundImages[0],
        images: foundImages.slice(0, 16),
      });
    }

    res.json({
      success: false,
      source: "no_results",
      message: "No se encontraron fotos en internet en tiempo real para esta consulta.",
      images: [],
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Failed to search images online" });
  }
});

// Endpoint to find the top 3 best-selling cars in Argentina for a tire size
app.post("/api/suggest-vehicles", async (req, res) => {
  try {
    const { dimensions, brand, model } = req.body || {};
    if (!dimensions) {
      return res.status(400).json({ error: "Dimension is required" });
    }

    const ai = getAiClient();
    if (ai) {
      try {
        const prompt = `Actúa como un experto en el mercado automotor argentino y estadísticas de patentamiento de ACARA.
Para el neumático de medida EXACTA: "${dimensions}" (Marca: "${brand || 'Neumático'}", Modelo: "${model || ''}"):
Indica los 3 modelos de autos o camionetas MÁS VENDIDOS y populares en Argentina que REALMENTE CALZAN o usan esa medida exacta de fábrica.

REGLAS ESTRICTAS DE FILTRADO:
1. NUNCA menciones un auto que NO calce esa medida.
2. Si el auto más vendido en general de Argentina (ej. Fiat Cronos, Peugeot 208, Toyota Hilux o Toyota Yaris) NO calza esa medida, DESCÁRTALO INMEDIATAMENTE y busca en el ranking de ventas de ACARA el siguiente auto que SÍ calce esa medida.
Ejemplos de rigor:
- Medida 205/55 R16: Toyota Yaris NO la calza (Yaris usa 185/60 R15). Hilux tampoco. Los más vendidos que sí la calzan son: Fiat Cronos Precision, Peugeot 208 Feline, Toyota Corolla XEi, Chevrolet Cruze.
- Medida 185/60 R15: Fiat Cronos Drive, Toyota Yaris XLS, Toyota Etios XLS.
- Medida 265/65 R17: Toyota Hilux SRV/SR, Ford Ranger XLT, Chevrolet S10 LTZ.
- Medida 195/65 R15: Renault Kangoo Stepway, Toyota Corolla XLi, Ford Focus.

Responde ÚNICAMENTE un objeto JSON válido:
{
  "cars": ["Modelo 1 (Versión)", "Modelo 2 (Versión)", "Modelo 3 (Versión)"],
  "alternatives": ["Modelo 4", "Modelo 5"],
  "description": "Explicación del filtrado por medida para flyer"
}`;

        const response = await ai.models.generateContent({
          model: "gemini-4-hydrogen",
          contents: prompt,
          config: {
            responseMimeType: "application/json",
          },
        });

        const text = response.text?.trim() || "";
        if (text) {
          const parsed = JSON.parse(text);
          if (Array.isArray(parsed.cars) && parsed.cars.length >= 3) {
            return res.json({
              success: true,
              source: "gemini",
              cars: parsed.cars.slice(0, 3),
              alternatives: parsed.alternatives || [],
              description: parsed.description || "",
            });
          }
        }
      } catch (geminiErr: any) {
        if (!isQuotaOrUnavailable(geminiErr)) {
          console.warn("Aviso al consultar vehículos en Gemini:", geminiErr.message || geminiErr);
        }
      }
    }

    // Fallback response if Gemini is unavailable or rate limited
    res.json({
      success: true,
      source: "fallback",
      message: "Ready for client local database resolution",
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Failed to query vehicles" });
  }
});



// Endpoint to analyze and match tire brand, model, and marketing attributes using Gemini
app.post("/api/resolve-tire-image", async (req, res) => {
  try {
    const { brand, model, dimensions, category } = req.body || {};
    const ai = getAiClient();

    if (ai) {
      try {
        const prompt = `Actúa como Director de Marketing de Neumáticos y experto en catálogos de cubiertas en Argentina.
Analiza este neumático exacto:
- Marca: "${brand || 'Neumático'}"
- Modelo: "${model || ''}"
- Medida: "${dimensions || ''}"
- Categoría: "${category || ''}"

Determina:
1. ¿A qué marca y familia de pisada oficial pertenece?
2. Preset más adecuado entre: ["michelin-primacy", "bfgoodrich-ko2", "pirelli-cinturato", "bridgestone-turanza", "goodyear-wrangler", "fate-maxisport", "continental-suv", "zmax-zephyr", "onyx-pace-fortinr", "photo-at-45", "photo-sport-45", "photo-suv-45", "photo-van-45", "photo-tour-45"]
3. Razón técnica y comercial que certifica por qué la pisada y el diseño corresponden con este modelo y marca.
4. Gancho de marketing de alta conversión ("marketingHook") para vender en La Pampa / Buenos Aires.

Responde ÚNICAMENTE un objeto JSON válido:
{
  "matchedPresetId": "string",
  "technicalReason": "string",
  "marketingHook": "string",
  "brandOfficialLabel": "string"
}`;

        const response = await ai.models.generateContent({
          model: "gemini-4-hydrogen",
          contents: prompt,
          config: {
            responseMimeType: "application/json",
          },
        });

        const text = response.text?.trim() || "";
        if (text) {
          const parsed = JSON.parse(text);
          return res.json({
            success: true,
            source: "gemini",
            ...parsed,
          });
        }
      } catch (geminiErr: any) {
        if (!isQuotaOrUnavailable(geminiErr)) {
          console.warn("Aviso al resolver neumático en Gemini:", geminiErr.message || geminiErr);
        }
      }
    }

    res.json({
      success: true,
      source: "fallback",
      message: "Ready for client local resolution",
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Failed to resolve tire" });
  }
});

// Endpoint to match tires using Gemini AI for ultimate semantic accuracy
app.post("/api/match-tires-ai", requireAdminAuth, async (req, res) => {
  try {
    const { batch, catalog } = req.body || {};
    if (!Array.isArray(batch) || batch.length === 0) {
      return res.status(400).json({ success: false, error: "Se requiere un lote (batch) de neumáticos importados." });
    }

    const ai = getAiClient();
    if (!ai) {
      return res.status(500).json({ success: false, error: "El cliente de IA no está configurado." });
    }

    // Filter catalog candidates to avoid overloading prompt (keep only candidates that share some rim size or brand in the batch)
    const candidatesSet = new Set<any>();

    for (const imp of batch) {
      const impDimSig = parseDimension(imp.dimensiones || imp.modelo || imp.descripcion || "");
      const impBrand = canonicalizeBrand(imp.marca || "").toLowerCase();
      const impDimKey = impDimSig?.key;

      const matches = (catalog || []).filter((cat: any) => {
        const catDimSig = parseDimension(cat.dimensiones || cat.modelo || cat.descripcion || "");
        const catBrand = canonicalizeBrand(cat.marca || "").toLowerCase();
        
        // Match 1: Exact dimension match
        if (impDimKey && catDimSig?.key === impDimKey) {
          return true;
        }
        
        // Match 2: Fallback if dimension is missing on either, check if brand is compatible AND model is similar
        if (!impDimKey || !catDimSig?.key) {
          if (areBrandsCompatible(impBrand, catBrand)) {
            const impModelWords = String(imp.modelo || "").toLowerCase().split(/\s+/).filter(w => w.length > 2);
            const catModel = String(cat.modelo || "").toLowerCase();
            return impModelWords.some(word => catModel.includes(word));
          }
        }
        
        return false;
      });

      matches.forEach(m => candidatesSet.add(m));
    }

    const candidates = Array.from(candidatesSet);

    const prompt = `Actúa como un experto en sistemas de inventario de neumáticos y catálogos de cubiertas (marcas, modelos, medidas, etc.) en Argentina.
Tu tarea es emparejar una lista de neumáticos importados desde un Excel con neumáticos que ya existen en nuestro catálogo actual.

REGLAS DE NEGOCIO:
1. El emparejamiento debe ser EXTREMADAMENTE preciso. Dos neumáticos son equivalentes si representan exactamente el mismo producto (marca similar/idéntica, medida idéntica y modelo similar/idéntica).
2. Si la medida difiere (ej: 205/55 R16 vs 215/55 R16, o 185/65 R15 vs 185/60 R15), NO son equivalentes (es un "no match", score = 0.0). Las medidas deben representar exactamente el mismo tamaño físico. Atiende a que "205 55 16", "205/55R16", "205-55-16", "205/55 R 16" son semánticamente IDENTICAS.
3. Si la marca difiere sustancialmente (ej: Michelin vs Pirelli, Goodyear vs Firestone), NO son equivalentes (score = 0.0). Pero atiende a variaciones, errores tipográficos o abreviaturas (ej: "Mich" o "MICH" es Michelin, "Pireli" es Pirelli, "B.F. Goodrich" o "BF-Goodrich" es BFGoodrich, "Good-year" o "GY" es Goodyear).
4. El nombre del modelo puede tener variaciones de escritura o abreviaturas (ej: "Primacy 4" ≈ "Primacy 4+", "Wrangler Workhorse" ≈ "Wrangler Workhorse AT", "Cinturato P7" ≈ "P7 Cinturato", "Pilot Sport 4" ≈ "PS4"). Evalúa semánticamente si representan el mismo neumático.
5. El código/SKU (si existe) es un indicador fuerte pero no obligatorio. Si marca, modelo y medida coinciden perfectamente, son la misma equivalencia (score >= 0.85), incluso si uno tiene código y el otro no.
6. Si hay una coincidencia CLARA e INDUDABLE (misma marca, misma medida y el modelo es el mismo o representa una variación directa como Primacy 4 vs Primacy 4+), devuelve el 'id' del neumático existente del catálogo y un score de confianza entre 0.85 y 1.0 (auto-unificar).
7. Si hay una coincidencia PARCIAL o DUDA (misma medida y marca, pero el modelo difiere o requiere revisión manual del operario, por ejemplo Primacy 4 vs Pilot Sport 4), devuelve el 'id' de la sugerencia más cercana y un score entre 0.70 y 0.79 para sugerirlo como equivalencia manual en la interfaz de confirmación manual.
8. Si no hay ningún neumático en el catálogo existente que coincida razonablemente, devuelve null para el 'matchedId' y un score de 0.0.

NEUMÁTICOS IMPORTADOS DESDE EXCEL:
${JSON.stringify(batch.map(t => ({ id: t.id, marca: t.marca, modelo: t.modelo, dimensiones: t.dimensiones, rodado: t.rodado, codigo: t.codigo, descripcion: t.descripcion })))}

NEUMÁTICOS CANDIDATOS EN NUESTRO CATÁLOGO ACTUAL:
${JSON.stringify(candidates.slice(0, 150).map(t => ({ id: t.id, marca: t.marca, modelo: t.modelo, dimensiones: t.dimensiones, rodado: t.rodado, codigo: t.codigo, descripcion: t.descripcion })))}

Responde ÚNICAMENTE con un objeto JSON con esta estructura exacta:
{
  "matches": [
    {
      "importedId": "id_del_neumatico_importado",
      "matchedId": "id_del_catalogo_coincidente_o_null_si_no_hay",
      "score": number, // score de confianza entre 0.0 y 1.0
      "reason": "breve explicación técnica en español de la coincidencia o descarte"
    }
  ]
}`;

    const response = await ai.models.generateContent({
      model: "gemini-4-hydrogen",
      contents: prompt,
      config: {
        responseMimeType: "application/json",
      },
    });

    const responseText = response.text || "{}";
    let parsed: any;
    try {
      parsed = JSON.parse(responseText);
    } catch (err) {
      const jsonMatch = responseText.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        parsed = JSON.parse(jsonMatch[0]);
      } else {
        throw new Error("No se pudo obtener una respuesta JSON válida de Gemini.");
      }
    }

    res.json({
      success: true,
      matches: parsed.matches || [],
    });
  } catch (err: any) {
    console.error("Error in /api/match-tires-ai:", err);
    res.status(500).json({ success: false, error: err.message || "Error al emparejar por IA" });
  }
});

// Endpoint for AI normalization (brand deduction Michelin vs BFGoodrich, compound split)
// and flexible semantic/orthographic Desc reconciliation across paired Pampa & Nación sheets
app.post("/api/ai-normalize-and-reconcile", requireAdminAuth, async (req, res) => {
  try {
    const {
      brandDeductions = [],
      reconciliationPairs = [],
    } = req.body || {};

    if ((!Array.isArray(brandDeductions) || brandDeductions.length === 0) &&
        (!Array.isArray(reconciliationPairs) || reconciliationPairs.length === 0)) {
      return res.json({
        success: true,
        source: "noop",
        brandResults: [],
        reconcileResults: [],
      });
    }

    const ai = getAiClient();
    if (!ai) {
      return res.json({
        success: true,
        source: "fallback",
        brandResults: [],
        reconcileResults: [],
      });
    }

    const prompt = `Eres un experto técnico en catálogos de neumáticos de Argentina (Michelin, BFGoodrich, Fortune, Fate, Pirelli, Onyx, Evergreen, Zmax, etc.).
Realiza DOS tareas con criterio semántico y ortográfico flexible:

TAREA 1 — DEDUCCIÓN DE MARCA Y MODELO/MEDIDA ("brandDeductions"):
- Aunque el encabezado de la hoja diga "MICHELIN", las filas con gama "ST250", "DR550", "DH550", "ALL-TERRAIN KO2/KO3", "MUD-TERRAIN KM3", "TRAIL-TERRAIN", "ADVANTAGE TOURING", "B/F GOODRCICH" pertenecen a "BFGoodrich".
- Las filas con gama "X MULTI Z/D/T/WAY", "AGILIS 3/HD", "PRIMACY", "ENERGY XM2", "PILOT SPORT", "LTX FORCE" pertenecen a "Michelin".
- Normaliza errores de tipeo ("BF GOODRCICH" -> "BFGoodrich", "ONYN TBR"/"ONYX TBR" -> "Onyx", "Z MAX" -> "Zmax", "FORTINR" -> "Fortune").

TAREA 2 — COMPARACIÓN FLEXIBLE DE DESCRIPCIÓN ("reconciliationPairs"):
Cada candidato compara un neumático de hoja PAMPA contra uno de hoja NACIÓN que podrían ser el mismo producto aunque tengan diferencias ortográficas, abreviaturas, símbolos o distinto orden de palabras en la columna "Desc" (ej: "155/70R12 73T M+S FSR-801" vs "155/70 R12 FSR 801 73T MS", o "205/55 R16 91V PRIMACY 4+" vs "205/55R16 PRIMACY4 91V").
Devuelve isSameTire: true si representan exactamente el mismo neumático físico (misma medida real, misma marca equivalente y mismo modelo/diseño aunque cambie la escritura), o false si difieren en diseño, versión o medida.

DATOS TAREA 1 (brandDeductions):
${JSON.stringify((brandDeductions as any[]).slice(0, 120))}

DATOS TAREA 2 (reconciliationPairs):
${JSON.stringify((reconciliationPairs as any[]).slice(0, 180))}`;

    const response = await ai.models.generateContent({
      model: "gemini-4-hydrogen",
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            brandResults: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  id: { type: Type.STRING },
                  marca: { type: Type.STRING },
                  segmento: { type: Type.STRING },
                },
              },
            },
            reconcileResults: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  pairId: { type: Type.STRING },
                  isSameTire: { type: Type.BOOLEAN },
                  confidence: { type: Type.NUMBER },
                  reason: { type: Type.STRING },
                },
              },
            },
          },
        },
      },
    });

    const text = (response.text || "{}").trim();
    let parsed: any = {};
    try {
      parsed = JSON.parse(text);
    } catch {
      const m = text.match(/\{[\s\S]*\}/);
      if (m) parsed = JSON.parse(m[0]);
    }

    return res.json({
      success: true,
      source: "gemini",
      brandResults: Array.isArray(parsed.brandResults) ? parsed.brandResults : [],
      reconcileResults: Array.isArray(parsed.reconcileResults) ? parsed.reconcileResults : [],
    });
  } catch (err: any) {
    if (!isQuotaOrUnavailable(err)) {
      console.warn("Aviso en /api/ai-normalize-and-reconcile:", err?.message || err);
    }
    return res.json({
      success: true,
      source: "fallback",
      brandResults: [],
      reconcileResults: [],
    });
  }
});

// Endpoint to generate dynamic Story Animation styling based on user's natural language prompt
app.post("/api/generate-story-style", async (req, res) => {
  try {
    const { userPrompt, brand, model, dimensions } = req.body || {};
    const promptKey = `${(userPrompt || "").toLowerCase().trim()}_${(brand || "").toLowerCase()}_${(model || "").toLowerCase()}`;

    // Check in-memory cache first
    const cached = storyStyleCache.get(promptKey);
    if (cached && Date.now() - cached.timestamp < 1000 * 60 * 60) {
      return res.json({
        success: true,
        source: "cache",
        style: cached.style,
      });
    }

    const ai = getAiClient();

    if (ai && userPrompt) {
      try {
        const systemPrompt = `Eres un Director de Arte y Motion Designer de historias para redes sociales (Instagram Reels, TikTok, WhatsApp Status) especializado en el rubro automotor y neumáticos.
El usuario quiere crear un diseño animado en formato historia (9:16 vertical) para una gomería ("COTTA NEUMÁTICOS") vendiendo el neumático:
- Marca: "${brand || 'Neumático'}"
- Modelo: "${model || ''}"
- Medida: "${dimensions || ''}"
- Prompt de estilo del usuario: "${userPrompt}"

Reglas:
1. Siempre debes conservar la autenticidad de la marca de neumático y el profesionalismo comercial.
2. Adapta la paleta, efectos visuales de fondo y dinamismo de animación fielmente al prompt del usuario. Si el usuario pide flores, primavera, jardín, pradera o naturaleza, DEBES usar groundStyle: "flower-garden" (si pide onda jardín, canteros o tulipanes) o "flower-wildfield" (si pide campo de flores silvestres, relieve, colinas o amapolas), lightingStyle: "sunlight" y particlesType: "flower-petals", con colores primaverales vibrantes (rosas, verdes vivos, sol dorado, cielo celeste).
3. Elige el tipo de animación de cubierta más adecuado:
   - "spin-3d" (giro y perspectiva 3D)
   - "float-drift" (flotación con deriva y pulso)
   - "speed-zoom" (zoom acelerado con entrada de pista)
   - "cyber-pulse" (latido de neón con brillo rítmico)
   - "offroad-bounce" (impacto firme con fuerza de suspensión)
4. Elige los efectos de partículas/fondo: "sparks" | "smoke" | "speed-lines" | "embers" | "none"
5. Genera un gancho o frase corta de 2 a 5 palabras para la historia ("tagline").
6. Configura el ambiente de movimiento generativo dinámico ("customMotionConfig") para que el motor visual dibuje en tiempo real el escenario según el prompt del usuario:
   - skyColors: 3 colores hexadecimales [arriba, medio, horizonte] acordes al clima/ambiente
   - groundStyle: "flower-wildfield" | "flower-garden" | "flower-field" | "spring-meadow" | "wet-asphalt" | "neon-grid" | "sand-dunes" | "starfield-warp" | "racing-circuit" | "dark-studio" | "snow-ice" | "volcanic-magma" | "matrix-data" | "autumn-forest" | "sunset-highway"
   - groundReflection: boolean (true si el piso refleja luces o agua)
   - lightingStyle: "sunlight" | "sunbeams" | "tunnel-lights" | "neon-lasers" | "thunder-bolts" | "god-rays" | "strobe-flashes" | "volumetric-fog" | "aurora-borealis"
   - particlesType: "flower-petals" | "petals" | "leaves" | "fireflies" | "embers" | "sparks" | "rain" | "speed-streaks" | "dust-sand" | "starfield" | "smoke-puffs" | "neon-dots" | "snow-flakes"
   - speedMultiplier: número entre 0.7 y 2.0
   - cameraBobbing: boolean

Responde ÚNICAMENTE un objeto JSON válido con esta estructura exacta:
{
  "themeName": "string",
  "bgGradient": "string (degradado tailwind o css)",
  "accentColor": "string (hexadecimal)",
  "secondaryColor": "string (hexadecimal)",
  "glowColor": "string (rgba o hex)",
  "tireAnimationType": "spin-3d | float-drift | speed-zoom | cyber-pulse | offroad-bounce",
  "particles": "sparks | smoke | speed-lines | embers | none",
  "tagline": "string",
  "badgeStyle": "skew | neon | pill | metallic",
  "storyMood": "string",
  "motionBackground": "generative-prompt",
  "customMotionConfig": {
    "themeName": "string",
    "skyColors": ["#hex1", "#hex2", "#hex3"],
    "horizonYRatio": 0.38,
    "groundStyle": "flower-wildfield | flower-garden | flower-field | spring-meadow | wet-asphalt | neon-grid | sand-dunes | starfield-warp | racing-circuit | dark-studio | snow-ice | volcanic-magma | matrix-data",
    "groundReflection": true,
    "lightingStyle": "sunlight | sunbeams | tunnel-lights | neon-lasers | thunder-bolts | god-rays | strobe-flashes | volumetric-fog | aurora-borealis",
    "ambientLightColor": "#hex",
    "particlesType": "flower-petals | petals | leaves | fireflies | embers | sparks | rain | speed-streaks | dust-sand | starfield | smoke-puffs | neon-dots | snow-flakes",
    "particleColor": "#hex",
    "particleSecondaryColor": "#hex",
    "particleDensity": 50,
    "speedMultiplier": 1.2,
    "cameraBobbing": true,
    "pulseWaveIntensity": 0.5
  }
}`;

        const response = await ai.models.generateContent({
          model: "gemini-4-hydrogen",
          contents: systemPrompt,
          config: {
            responseMimeType: "application/json",
          },
        });

        const text = response.text?.trim() || "";
        if (text) {
          const parsed = JSON.parse(text);
          storyStyleCache.set(promptKey, { style: parsed, timestamp: Date.now() });
          return res.json({
            success: true,
            source: "gemini",
            style: parsed,
          });
        }
      } catch (geminiErr: any) {
        if (!isQuotaOrUnavailable(geminiErr)) {
          console.warn("Aviso al consultar estilo en Gemini:", geminiErr.message || geminiErr);
        }
        // Seamlessly synthesize style when rate-limited or busy
        const fallbackStyle = synthesizeServerStoryStyle(userPrompt, brand, model);
        storyStyleCache.set(promptKey, { style: fallbackStyle, timestamp: Date.now() });
        return res.json({
          success: true,
          source: "synthesizer",
          style: fallbackStyle,
        });
      }
    }

    const fallbackStyle = synthesizeServerStoryStyle(userPrompt, brand, model);
    storyStyleCache.set(promptKey, { style: fallbackStyle, timestamp: Date.now() });
    res.json({
      success: true,
      source: "fallback",
      style: fallbackStyle,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Failed to generate story style" });
  }
});

// ==========================================
// ADMIN AUTHENTICATION & POSTGRESQL PERSISTENCE
// ==========================================

// Rate limiting and brute-force protection
interface RateLimitRecord {
  failedAttempts: number;
  lockedUntil: number;
  lastAttempt: number;
}
const pinRateLimitMap = new Map<string, RateLimitRecord>();
const MAX_PIN_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 15 * 60 * 1000;
const ATTEMPT_RESET_WINDOW_MS = 30 * 60 * 1000;

function getClientIp(req: express.Request): string {
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string") {
    return forwarded.split(",")[0].trim();
  }
  return req.ip || req.socket.remoteAddress || "unknown_client";
}

// Store active OTP codes: key = username (lowercase)
const activeAuthCodes = new Map<string, { code: string; expiresAt: number; attempts: number }>();

// First-run security setup check (never leaks credentials)
app.get("/api/auth/setup-status", async (_req, res) => {
  try {
    const status = await getAuthSetupStatus();
    return res.json({
      success: true,
      needsInitialPinSetup: status.needsInitialPinSetup,
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      error: err.message || "Error consultando estado de seguridad.",
    });
  }
});

// One-time atomic PIN setup when no env var or DB PIN exists yet
app.post("/api/auth/setup-initial-pin", async (req, res) => {
  try {
    const { pin, masterKey } = req.body || {};
    const cleanPin = String(pin || "").trim();
    if (!/^\d{6}$/.test(cleanPin)) {
      return res.status(400).json({
        success: false,
        error: "El PIN inicial debe tener exactamente 6 dígitos numéricos.",
      });
    }

    const result = await claimInitialAdminPin(cleanPin, typeof masterKey === "string" ? masterKey : undefined);
    if (!result.claimed) {
      return res.status(409).json({
        success: false,
        error: result.reason || "El PIN de seguridad ya fue configurado.",
      });
    }

    const ip = getClientIp(req);
    const { token, sessionVersion } = await createSessionRecord({
      username: "Operador Autorizado",
      role: "Administrador / Operador",
      ip,
    });

    const status = await getAuthSetupStatus();
    return res.json({
      success: true,
      token,
      sessionVersion,
      user: {
        username: "Operador Autorizado",
        role: "Administrador / Operador",
        phone: status.adminPhoneFormatted,
        authenticatedAt: Date.now(),
      },
      message: "¡PIN de seguridad configurado y sesión iniciada!",
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      error: err.message || "Error al configurar PIN inicial.",
    });
  }
});

// Firebase Auth Google Sign-In Verification + User Sync in PostgreSQL
app.post("/api/auth/firebase-login", async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    const bodyToken = req.body?.idToken;
    const idToken = authHeader?.startsWith("Bearer ")
      ? authHeader.slice(7).trim()
      : String(bodyToken || "").trim();

    if (!idToken) {
      return res.status(401).json({ success: false, error: "Token de Google requerido." });
    }

    const decoded = await adminAuth.verifyIdToken(idToken);
    const email = decoded.email || `${decoded.uid}@cotta.local`;
    const dbUser = await getOrCreateUser(decoded.uid, email, decoded.name);
    const ip = getClientIp(req);
    const username = decoded.name || email.split("@")[0] || "Admin";
    const { token, sessionVersion } = await createSessionRecord({
      username,
      role: dbUser?.role || "Administrador",
      ip,
      userUid: decoded.uid,
    });
    const status = await getAuthSetupStatus();

    return res.json({
      success: true,
      token,
      sessionVersion,
      user: {
        username,
        role: "Administrador (Google)",
        phone: status.adminPhoneFormatted,
        authenticatedAt: Date.now(),
      },
      message: `¡Sesión iniciada como ${username}!`,
    });
  } catch (err: any) {
    console.error("Error in /api/auth/firebase-login:", err?.message || err);
    return res.status(401).json({
      success: false,
      error: "No se pudo verificar el inicio de sesión con Google.",
    });
  }
});

// Update PIN or Master Key (authenticated admin only)
app.post("/api/auth/update-credentials", requireAuth, async (req, res) => {
  try {
    const { newPin, newMasterKey } = req.body || {};
    if (newPin && !/^\d{6}$/.test(String(newPin).trim())) {
      return res.status(400).json({ success: false, error: "El PIN debe tener 6 dígitos." });
    }
    if (newMasterKey && String(newMasterKey).trim().length < 6) {
      return res.status(400).json({ success: false, error: "La clave maestra debe tener al menos 6 caracteres." });
    }
    await updateAdminCredentials({ newPin, newMasterKey });
    return res.json({ success: true, message: "Credenciales actualizadas con éxito." });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message || "Error al actualizar credenciales." });
  }
});

// Generate and send WhatsApp verification code
app.post("/api/auth/send-whatsapp-code", async (req, res) => {
  try {
    const { username } = req.body || {};
    const normalizedUser = String(username || "").trim().toLowerCase();

    if (!normalizedUser) {
      return res.status(400).json({
        success: false,
        error: "Por favor ingresa un nombre de usuario.",
      });
    }

    if (normalizedUser !== "admin") {
      return res.status(403).json({
        success: false,
        error: "Usuario no autorizado. El acceso restringido está reservado para el usuario 'admin'.",
      });
    }

    const config = await getAuthSetupStatus();
    const code = crypto.randomInt(100000, 1000000).toString();
    const expiresAt = Date.now() + 10 * 60 * 1000;

    activeAuthCodes.set(normalizedUser, {
      code,
      expiresAt,
      attempts: 0,
    });

    const messageText = `🔐 *COTTA NEUMÁTICOS - CÓDIGO DE ACCESO*\n\nTu código de verificación para ingresar como *admin* es:\n\n👉 *${code}*\n\n(Válido por 10 minutos. No compartas este código).`;
    const whatsappUrl = `https://api.whatsapp.com/send?phone=${config.adminPhoneE164}&text=${encodeURIComponent(messageText)}`;

    return res.json({
      success: true,
      message: `Código enviado por WhatsApp a ${config.adminPhoneFormatted}`,
      phone: config.adminPhoneRaw,
      formattedPhone: config.adminPhoneFormatted,
      whatsappUrl,
      expiresAt,
    });
  } catch (err: any) {
    console.error("Error in /api/auth/send-whatsapp-code:", err);
    return res.status(500).json({
      success: false,
      error: "Error interno al generar código de WhatsApp",
    });
  }
});

// Verify OTP code and login
app.post("/api/auth/verify-code", async (req, res) => {
  try {
    const { username, code } = req.body || {};
    const normalizedUser = String(username || "").trim().toLowerCase();
    const inputCode = String(code || "").trim();

    if (normalizedUser !== "admin") {
      return res.status(403).json({
        success: false,
        error: "Usuario incorrecto. Solo el usuario 'admin' tiene permisos de acceso.",
      });
    }

    const authData = activeAuthCodes.get(normalizedUser);
    if (!authData) {
      return res.status(400).json({
        success: false,
        error: "No hay un código activo. Haz clic en 'Enviar código por WhatsApp' primero.",
      });
    }

    if (Date.now() > authData.expiresAt) {
      activeAuthCodes.delete(normalizedUser);
      return res.status(400).json({
        success: false,
        error: "El código ha expirado. Por favor solicita uno nuevo.",
      });
    }

    if (authData.attempts >= 5) {
      activeAuthCodes.delete(normalizedUser);
      return res.status(429).json({
        success: false,
        error: "Demasiados intentos fallidos. Solicita un nuevo código.",
      });
    }

    const config = await getAuthSetupStatus();
    if (authData.code !== inputCode) {
      authData.attempts += 1;
      return res.status(401).json({
        success: false,
        error: `Código incorrecto. Revisa el WhatsApp recibido en ${config.adminPhoneRaw}.`,
      });
    }

    activeAuthCodes.delete(normalizedUser);
    const ip = getClientIp(req);
    const { token, sessionVersion } = await createSessionRecord({
      username: "admin",
      role: "Administrador",
      ip,
    });

    return res.json({
      success: true,
      token,
      sessionVersion,
      user: {
        username: "admin",
        role: "Administrador",
        phone: config.adminPhoneFormatted,
        authenticatedAt: Date.now(),
      },
      message: "¡Sesión iniciada correctamente!",
    });
  } catch (err: any) {
    console.error("Error in /api/auth/verify-code:", err);
    return res.status(500).json({
      success: false,
      error: "Error interno al verificar código de acceso",
    });
  }
});

// Master Key Login (rate-limited + scrypt verified)
app.post("/api/auth/master-key-login", async (req, res) => {
  try {
    const ip = getClientIp(req);
    const now = Date.now();
    let record = pinRateLimitMap.get(ip);
    if (!record) {
      record = { failedAttempts: 0, lockedUntil: 0, lastAttempt: now };
      pinRateLimitMap.set(ip, record);
    }
    if (record.lockedUntil > now) {
      const remainingSeconds = Math.ceil((record.lockedUntil - now) / 1000);
      return res.status(429).json({
        success: false,
        error: "Demasiados intentos fallidos. Intenta más tarde.",
        locked: true,
        retryAfterSeconds: remainingSeconds,
      });
    }

    const { masterKey } = req.body || {};
    const inputKey = String(masterKey || "").trim();
    if (!inputKey) {
      return res.status(400).json({ success: false, error: "Por favor ingresa la Clave Maestra." });
    }

    await new Promise((resolve) => setTimeout(resolve, 350));
    const check = await verifyAdminMasterKey(inputKey);
    if (!check.valid) {
      record.failedAttempts += 1;
      record.lastAttempt = now;
      if (record.failedAttempts >= MAX_PIN_ATTEMPTS) {
        record.lockedUntil = now + LOCKOUT_DURATION_MS;
      }
      return res.status(401).json({ success: false, error: "Clave Maestra incorrecta o no configurada." });
    }

    pinRateLimitMap.delete(ip);
    const { token, sessionVersion } = await createSessionRecord({
      username: "admin",
      role: "Administrador (Clave Maestra)",
      ip,
    });

    return res.json({
      success: true,
      token,
      sessionVersion,
      user: {
        username: "admin",
        role: "Administrador (Clave Maestra)",
        phone: check.adminPhoneFormatted,
        authenticatedAt: now,
      },
      message: "¡Acceso concedido mediante Clave Maestra!",
    });
  } catch (err: any) {
    console.error("Error in /api/auth/master-key-login:", err);
    return res.status(500).json({
      success: false,
      error: "Error interno al validar Clave Maestra",
    });
  }
});

// Check Session Validity across all devices (PostgreSQL + Firebase ID Token)
app.get("/api/auth/check-session", async (req, res) => {
  const authHeader = req.headers.authorization;
  const token = authHeader?.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  const clientVersion = req.query.sessionVersion ? String(req.query.sessionVersion) : undefined;

  if (!token) {
    return res.json({ valid: false, message: "No se proporcionó token de sesión." });
  }

  try {
    const session = await validateSessionToken(token, clientVersion);
    if (session) {
      const status = await getAuthSetupStatus();
      return res.json({
        valid: true,
        sessionVersion: status.globalSessionVersion,
        user: { username: session.username, role: session.role },
      });
    }

    const decoded = await adminAuth.verifyIdToken(token);
    if (decoded?.uid) {
      const status = await getAuthSetupStatus();
      return res.json({
        valid: true,
        sessionVersion: status.globalSessionVersion,
        user: { username: decoded.name || decoded.email || "Admin", role: "Administrador" },
      });
    }
  } catch {
    // Invalid or expired
  }

  return res.json({ valid: false, message: "Sesión inválida o expirada." });
});

// Global Logout: Revokes ALL active sessions in PostgreSQL across ALL devices
app.post("/api/auth/logout-all", requireAuth, async (_req, res) => {
  try {
    const newVersion = await revokeAllSessions();
    activeAuthCodes.clear();
    return res.json({
      success: true,
      message: "Se han cerrado todas las sesiones en todos los dispositivos.",
      sessionVersion: newVersion,
    });
  } catch (err: any) {
    console.error("Error in /api/auth/logout-all:", err);
    return res.status(500).json({
      success: false,
      error: "Error al cerrar sesiones globales.",
    });
  }
});

// PIN Verification Login with Rate Limiting, Lockout & scrypt Timing-Safe Verification
app.post("/api/auth/verify-pin", async (req, res) => {
  try {
    const ip = getClientIp(req);
    const now = Date.now();

    let record = pinRateLimitMap.get(ip);
    if (!record) {
      record = { failedAttempts: 0, lockedUntil: 0, lastAttempt: now };
      pinRateLimitMap.set(ip, record);
    }

    if (record.lockedUntil > now) {
      const remainingSeconds = Math.ceil((record.lockedUntil - now) / 1000);
      const remainingMinutes = Math.ceil(remainingSeconds / 60);
      return res.status(429).json({
        success: false,
        error: `Acceso bloqueado por seguridad tras múltiples intentos fallidos. Intente de nuevo en ${remainingMinutes} minuto(s).`,
        locked: true,
        retryAfterSeconds: remainingSeconds,
      });
    }

    if (now - record.lastAttempt > ATTEMPT_RESET_WINDOW_MS) {
      record.failedAttempts = 0;
      record.lockedUntil = 0;
    }
    record.lastAttempt = now;

    const { pin } = req.body || {};
    const cleanPin = String(pin || "").trim();

    await new Promise((resolve) => setTimeout(resolve, 400));

    if (!cleanPin || cleanPin.length !== 6 || !/^\d{6}$/.test(cleanPin)) {
      record.failedAttempts += 1;
      const remaining = Math.max(0, MAX_PIN_ATTEMPTS - record.failedAttempts);
      if (record.failedAttempts >= MAX_PIN_ATTEMPTS) {
        record.lockedUntil = now + LOCKOUT_DURATION_MS;
        return res.status(429).json({
          success: false,
          error: "Demasiados intentos fallidos. El sistema se ha bloqueado durante 15 minutos.",
          locked: true,
          retryAfterSeconds: Math.ceil(LOCKOUT_DURATION_MS / 1000),
        });
      }
      return res.status(401).json({
        success: false,
        error: `Formato de PIN inválido. Intentos restantes: ${remaining}.`,
        remainingAttempts: remaining,
        locked: false,
      });
    }

    const pinResult = await verifyAdminPin(cleanPin);
    if (pinResult.needsInitialSetup) {
      return res.status(428).json({
        success: false,
        needsInitialSetup: true,
        error: "Aún no se ha configurado un PIN de seguridad inicial.",
      });
    }

    if (!pinResult.valid) {
      record.failedAttempts += 1;
      const remaining = Math.max(0, MAX_PIN_ATTEMPTS - record.failedAttempts);
      if (record.failedAttempts >= MAX_PIN_ATTEMPTS) {
        record.lockedUntil = now + LOCKOUT_DURATION_MS;
        return res.status(429).json({
          success: false,
          error: "Demasiados intentos erróneos. El sistema se ha bloqueado durante 15 minutos.",
          locked: true,
          retryAfterSeconds: Math.ceil(LOCKOUT_DURATION_MS / 1000),
        });
      }
      return res.status(401).json({
        success: false,
        error: `PIN de seguridad incorrecto. Intentos restantes: ${remaining}.`,
        remainingAttempts: remaining,
        locked: false,
      });
    }

    pinRateLimitMap.delete(ip);
    void cleanupExpiredSessions();

    const { token, sessionVersion } = await createSessionRecord({
      username: "Operador Autorizado",
      role: "Administrador / Operador",
      ip,
    });

    return res.json({
      success: true,
      token,
      sessionVersion,
      user: {
        username: "Operador Autorizado",
        role: "Administrador / Operador",
        phone: pinResult.adminPhoneFormatted,
        authenticatedAt: now,
      },
      message: "¡PIN verificado con éxito! Acceso concedido.",
    });
  } catch (err: any) {
    console.error("Error in /api/auth/verify-pin:", err);
    return res.status(500).json({
      success: false,
      error: "Error interno al verificar PIN de seguridad.",
    });
  }
});

// Download Windows 1-Click Installer
app.get("/api/download/windows-installer", (_req, res) => {
  const filePath = path.join(process.cwd(), "instalar-windows.bat");
  res.download(filePath, "Instalar-COTTA-Neumaticos-Win11.bat");
});

// Download Tauri Builder script
app.get("/api/download/tauri-builder", (_req, res) => {
  const filePath = path.join(process.cwd(), "compilar-instalador-tauri.bat");
  res.download(filePath, "Compilar-Instalador-Tauri.bat");
});

// ==========================================
// POSTGRESQL RELATIONAL API ROUTES (PROTECTED)
// ==========================================

// 1. Tires Catalog (Row-level + Atomic Bulk Operations)
app.get("/api/tires", requireAuth, async (_req: AuthRequest, res) => {
  try {
    await migrateLegacyBackupsIfEmpty();
    const list = await listAllTires();
    return res.json({ success: true, tires: list });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message || "Error al cargar neumáticos." });
  }
});

app.post("/api/tires", requireAuth, async (req: AuthRequest, res) => {
  try {
    const { tire } = req.body || {};
    if (!tire || typeof tire !== "object") {
      return res.status(400).json({ success: false, error: "Datos de neumático inválidos." });
    }
    const author = req.user?.username || "Admin";
    const result = await createSingleTire(tire, author);
    return res.json({ success: true, ...result });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message || "Error al crear neumático." });
  }
});

app.put("/api/tires/bulk", requireAuth, async (req: AuthRequest, res) => {
  try {
    const { tires: nextTires, action, details } = req.body || {};
    if (!Array.isArray(nextTires)) {
      return res.status(400).json({ success: false, error: "El arreglo de neumáticos es inválido." });
    }
    const author = req.user?.username || "Admin";
    const result = await replaceAllTires(
      nextTires,
      author,
      action || "Actualización masiva de catálogo",
      details
    );
    return res.json({ success: true, ...result });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message || "Error en guardado masivo." });
  }
});

app.put("/api/tires/:id", requireAuth, async (req: AuthRequest, res) => {
  try {
    const { id } = req.params;
    const { updates } = req.body || {};
    if (!id || !updates || typeof updates !== "object") {
      return res.status(400).json({ success: false, error: "Datos de actualización inválidos." });
    }
    const author = req.user?.username || "Admin";
    const result = await updateSingleTire(id, updates, author);
    return res.json({ success: true, ...result });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message || "Error al actualizar neumático." });
  }
});

app.patch("/api/tires/:id/stock", requireAuth, async (req: AuthRequest, res) => {
  try {
    const { id } = req.params;
    const { branch = "total", mode = "delta", value, actionDescription } = req.body || {};
    const numValue = Number(value);
    if (!id || isNaN(numValue)) {
      return res.status(400).json({ success: false, error: "Parámetros de stock inválidos." });
    }
    if (!["local", "santaRosa", "america", "total"].includes(branch)) {
      return res.status(400).json({ success: false, error: "Sucursal inválida." });
    }
    if (!["delta", "set"].includes(mode)) {
      return res.status(400).json({ success: false, error: "Modo de ajuste inválido." });
    }
    const author = req.user?.username || "Admin";
    const result = await adjustSingleTireStock({
      id,
      branch,
      mode,
      value: numValue,
      author,
      actionDescription,
    });
    return res.json({ success: true, ...result });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message || "Error al ajustar stock." });
  }
});

app.delete("/api/tires/:id", requireAuth, async (req: AuthRequest, res) => {
  try {
    const { id } = req.params;
    if (!id) {
      return res.status(400).json({ success: false, error: "ID inválido." });
    }
    const author = req.user?.username || "Admin";
    const result = await deleteSingleTire(id, author);
    return res.json({ success: true, ...result });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message || "Error al eliminar neumático." });
  }
});

// 2. Version History & Atomic Rollback (Metadata list + On-Demand Snapshot)
app.get("/api/revisions", requireAuth, async (_req: AuthRequest, res) => {
  try {
    await migrateLegacyBackupsIfEmpty();
    const revisions = await listRevisionsMeta(200);
    return res.json({ success: true, revisions });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message || "Error al cargar historial." });
  }
});

app.get("/api/revisions/:id", requireAuth, async (req: AuthRequest, res) => {
  try {
    const revision = await getRevisionWithSnapshot(req.params.id);
    if (!revision) {
      return res.status(404).json({ success: false, error: "Revisión no encontrada." });
    }
    return res.json({ success: true, revision });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message || "Error al cargar revisión." });
  }
});

app.post("/api/revisions/:id/rollback", requireAuth, async (req: AuthRequest, res) => {
  try {
    const author = req.user?.username || "Admin";
    const result = await executeRollbackToRevision(req.params.id, author);
    return res.json({ success: true, ...result });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message || "Error al ejecutar rollback." });
  }
});

// 3. Sales, Atomic Stock Deductions/Restorations & Cash Shifts (Rebuilt)
app.get("/api/sales", requireAuth, async (_req: AuthRequest, res) => {
  try {
    const [list, nextReceiptNumber] = await Promise.all([
      listAllSales(),
      getNextReceiptNumberPreview(),
    ]);
    return res.json({ success: true, sales: list, nextReceiptNumber });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message || "Error al cargar ventas." });
  }
});

app.get("/api/sales/next-receipt", requireAuth, async (_req: AuthRequest, res) => {
  try {
    const nextReceiptNumber = await getNextReceiptNumberPreview();
    return res.json({ success: true, nextReceiptNumber });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message || "Error al consultar próximo comprobante." });
  }
});

app.post("/api/sales", requireAuth, async (req: AuthRequest, res) => {
  try {
    const { sale } = req.body || {};
    if (!sale || typeof sale !== "object" || !sale.id || !Array.isArray(sale.items)) {
      return res.status(400).json({ success: false, error: "Datos de venta inválidos." });
    }
    const author = req.user?.username || "Admin";
    const result = await createSaleTransaction(sale, author);
    return res.json({ success: true, ...result });
  } catch (err: any) {
    if (err instanceof SaleValidationError) {
      return res.status(err.statusCode).json({
        success: false,
        code: err.code,
        error: err.message,
      });
    }
    return res.status(500).json({ success: false, error: err.message || "Error al registrar venta." });
  }
});

app.patch("/api/sales/:id/cancel", requireAuth, async (req: AuthRequest, res) => {
  try {
    const saleId = String(req.params.id || "").trim();
    if (!saleId) {
      return res.status(400).json({ success: false, error: "Identificador de venta inválido." });
    }
    const reason = typeof req.body?.reason === "string" ? req.body.reason : undefined;
    const author = req.user?.username || "Admin";
    const result = await cancelSaleTransaction(saleId, author, reason);
    return res.json({ success: true, ...result });
  } catch (err: any) {
    if (err instanceof SaleValidationError) {
      return res.status(err.statusCode).json({
        success: false,
        code: err.code,
        error: err.message,
      });
    }
    return res.status(500).json({ success: false, error: err.message || "Error al anular venta." });
  }
});

app.patch("/api/sales/:id/delivery", requireAuth, async (req: AuthRequest, res) => {
  try {
    const saleId = String(req.params.id || "").trim();
    if (!saleId) {
      return res.status(400).json({ success: false, error: "Identificador de venta inválido." });
    }
    const delivered = req.body?.delivered;
    if (typeof delivered !== "boolean") {
      return res.status(400).json({ success: false, error: "El estado de entrega debe ser booleano." });
    }
    const author = req.user?.username || "Admin";
    const result = await setSaleDeliveryTransaction(saleId, delivered, author);
    return res.json({ success: true, ...result });
  } catch (err: any) {
    if (err instanceof SaleValidationError) {
      return res.status(err.statusCode).json({
        success: false,
        code: err.code,
        error: err.message,
      });
    }
    return res.status(500).json({ success: false, error: err.message || "Error al actualizar entrega." });
  }
});

// 3b. Cash Register Shifts (Caja Diaria & Arqueo en PostgreSQL)
app.get("/api/cash-shifts", requireAuth, async (_req: AuthRequest, res) => {
  try {
    const result = await listAllCashShifts();
    return res.json({ success: true, ...result });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message || "Error al cargar turnos de caja." });
  }
});

app.post("/api/cash-shifts/open", requireAuth, async (req: AuthRequest, res) => {
  try {
    const { initialCash, branch, notes } = req.body || {};
    const parsedInitial = Number(initialCash ?? 0);
    if (!Number.isFinite(parsedInitial) || parsedInitial < 0) {
      return res.status(400).json({ success: false, error: "El fondo inicial debe ser un número mayor o igual a 0." });
    }
    const validBranch = ["local", "santaRosa", "america", "all"].includes(branch) ? branch : "all";
    const author = req.user?.username || "Admin";
    const result = await openCashShiftTransaction({
      initialCash: parsedInitial,
      branch: validBranch,
      notes: typeof notes === "string" ? notes : undefined,
      author,
    });
    return res.json({ success: true, ...result });
  } catch (err: any) {
    if (err instanceof SaleValidationError) {
      return res.status(err.statusCode).json({ success: false, code: err.code, error: err.message });
    }
    return res.status(500).json({ success: false, error: err.message || "Error al abrir turno de caja." });
  }
});

app.post("/api/cash-shifts/:id/close", requireAuth, async (req: AuthRequest, res) => {
  try {
    const shiftId = String(req.params.id || "").trim();
    const { actualCash, notes } = req.body || {};
    const parsedActual = Number(actualCash);
    if (!shiftId || !Number.isFinite(parsedActual) || parsedActual < 0) {
      return res.status(400).json({ success: false, error: "Monto de arqueo inválido." });
    }
    const author = req.user?.username || "Admin";
    const result = await closeCashShiftTransaction({
      shiftId,
      actualCash: parsedActual,
      notes: typeof notes === "string" ? notes : undefined,
      author,
    });
    return res.json({ success: true, ...result });
  } catch (err: any) {
    if (err instanceof SaleValidationError) {
      return res.status(err.statusCode).json({ success: false, code: err.code, error: err.message });
    }
    return res.status(500).json({ success: false, error: err.message || "Error al cerrar turno de caja." });
  }
});

// 4. Commercial Config Sync
app.get("/api/commercial-config", requireAuth, async (_req: AuthRequest, res) => {
  try {
    const config = await getCommercialConfigFromDb();
    return res.json({ success: true, config });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message || "Error al leer configuración." });
  }
});

app.put("/api/commercial-config", requireAuth, async (req: AuthRequest, res) => {
  try {
    const { config } = req.body || {};
    if (!config || typeof config !== "object") {
      return res.status(400).json({ success: false, error: "Configuración inválida." });
    }
    await saveCommercialConfigToDb(config);
    return res.json({ success: true });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message || "Error al guardar configuración." });
  }
});

// 5. Idempotent Client Cache Reconciliation (imports any offline localStorage items once into PostgreSQL)
app.post("/api/migrate-client-cache", requireAuth, async (req: AuthRequest, res) => {
  try {
    const { tires: clientTires, revisions, sales: clientSales, commercialConfig } = req.body || {};
    const author = req.user?.username || "Admin";
    const result = await importClientLegacyCache({
      tires: Array.isArray(clientTires) ? clientTires : undefined,
      revisions: Array.isArray(revisions) ? revisions : undefined,
      sales: Array.isArray(clientSales) ? clientSales : undefined,
      commercialConfig: commercialConfig || undefined,
      author,
    });
    return res.json({ success: true, ...result });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message || "Error al migrar caché local." });
  }
});

// Backward-compatible protected aliases backed by PostgreSQL
app.get("/api/inventory", requireAuth, async (_req: AuthRequest, res) => {
  try {
    await migrateLegacyBackupsIfEmpty();
    const list = await listAllTires();
    return res.json({ success: true, tires: list });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: "Error reading inventory" });
  }
});

app.post("/api/inventory", requireAuth, async (req: AuthRequest, res) => {
  try {
    const { tires: nextTires, action, details } = req.body || {};
    if (!Array.isArray(nextTires)) {
      return res.status(400).json({ success: false, error: "Invalid tires array" });
    }
    const author = req.user?.username || "Admin";
    const result = await replaceAllTires(
      nextTires,
      author,
      action || "Guardado manual de inventario",
      details
    );
    return res.json({ success: true, ...result, message: "Inventory synced to PostgreSQL successfully" });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: "Error saving inventory" });
  }
});

app.get("/api/history", requireAuth, async (_req: AuthRequest, res) => {
  try {
    await migrateLegacyBackupsIfEmpty();
    const revisions = await listRevisionsMeta(200);
    return res.json({ success: true, revisions });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: "Error reading history" });
  }
});

function resolveAndroidApkPath(): string | null {
  const candidates = [
    path.resolve(process.cwd(), "public", "cotta-neumaticos.apk"),
    path.resolve(process.cwd(), "dist", "cotta-neumaticos.apk"),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

app.get("/api/apk-status", (_req, res) => {
  const apkPath = resolveAndroidApkPath();
  if (!apkPath) {
    return res.json({ available: false });
  }
  try {
    const stat = fs.statSync(apkPath);
    return res.json({ available: stat.size > 0, sizeBytes: stat.size });
  } catch {
    return res.json({ available: false });
  }
});

app.head("/cotta-neumaticos.apk", (_req, res) => {
  const apkPath = resolveAndroidApkPath();
  if (!apkPath) {
    return res.status(404).end();
  }
  try {
    const stat = fs.statSync(apkPath);
    res.set({
      "Content-Type": "application/vnd.android.package-archive",
      "Content-Length": String(stat.size),
      "Content-Disposition": 'attachment; filename="COTTA-Neumaticos.apk"',
      "Cache-Control": "no-cache",
    });
    return res.status(200).end();
  } catch {
    return res.status(404).end();
  }
});

app.get("/cotta-neumaticos.apk", (_req, res) => {
  const apkPath = resolveAndroidApkPath();
  if (!apkPath) {
    return res.status(404).send("APK not found");
  }
  res.set({
    "Content-Type": "application/vnd.android.package-archive",
    "Content-Disposition": 'attachment; filename="COTTA-Neumaticos.apk"',
    "Cache-Control": "no-cache",
  });
  return res.sendFile(apkPath);
});

// Vite middleware setup
async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: { server: httpServer },
      },
      appType: "spa",
    });
    app.use(vite.middlewares);
    // Explicit HTML fallback in dev mode for client-side routing
    app.use("*", async (req, res, next) => {
      // Skip API routes
      if (req.originalUrl.startsWith("/api/")) {
        return next();
      }
      try {
        const indexPath = path.resolve(process.cwd(), "index.html");
        let template = fs.readFileSync(indexPath, "utf-8");
        template = await vite.transformIndexHtml(req.originalUrl, template);
        res.status(200).set({ "Content-Type": "text/html" }).end(template);
      } catch (e) {
        next(e);
      }
    });
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  httpServer.on("error", (err: any) => {
    console.error("HTTP Server error:", err);
  });

  httpServer.listen(PORT, "0.0.0.0", () => {
    console.log(`COTTA Neumáticos Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
