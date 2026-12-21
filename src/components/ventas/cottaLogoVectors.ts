import QRCode from 'qrcode';

// Authentic vector paths extracted directly from /public/cotta_logo.svg (viewBox 0 0 600 246)
const COTTA_LOGO_PATHS: Array<{ color: string; d: string }> = [
  // C
  {
    color: '#016bcc',
    d: 'm107 22.9c-1.4 0.5-4.8 0.9-7.7 1-2.8 0.1-5.5 0.5-5.8 1.1-0.3 0.5-1.5 1-2.7 1-2.6 0-15.2 4.2-15.6 5.2-0.2 0.5-1 0.8-1.7 0.8-1.6 0-14.5 6.8-16.3 8.7-0.7 0.7-1.7 1.3-2.2 1.3-1.2 0-10.6 8.5-16 14.6-4.4 4.8-10 12.9-10 14.3 0 0.6-0.3 1.1-0.8 1.1-1.4 0-7.2 14.9-9.3 23.9-0.6 3-1.2 11.2-1.1 18.2 0 10.8 0.4 14 2.7 21.5 2.9 9.4 6.4 17.7 7.7 18.2 0.4 0.2 0.8 0.9 0.8 1.5 0 2.8 12.1 17.1 20.1 23.9 7.6 6.4 21.5 14.8 24.5 14.8 0.8 0 1.4 0.3 1.4 0.7 0 0.5 3.5 1.8 7.8 3.1 4.2 1.3 9.1 2.7 10.8 3.3 1.7 0.5 4.3 0.9 5.9 0.9 1.5 0 5.6 0.5 9.1 1.2 8.5 1.5 23.8-0.2 38.4-4.3 1.9-0.6 4.5-1.5 5.8-2 1.2-0.5 3.4-1.4 5-2 9.1-3.7 21.2-11.1 21.2-12.8 0-0.4-1.2-1.4-2.7-2.1-1.6-0.8-7-5.6-12.1-10.7l-9.2-9.4-7.3 3.5c-12.8 6-22.1 8-33.7 7.2-11.2-0.7-16.9-1.6-17.6-2.7-0.3-0.5-1.2-0.9-2.1-0.9-0.9 0-4.8-1.5-8.7-3.4-6.4-3.1-8.9-5-17.5-12.9-3-2.7-10.1-13.5-10.1-15.4 0-0.7-0.4-1.3-1-1.3-0.5 0-1-1.1-1-2.4 0-1.4-0.4-2.7-0.9-3-2.9-1.8-2.9-29.4 0-31.2 0.5-0.3 0.9-1.4 0.9-2.4 0-3.5 7.7-15.7 13.2-20.8 7.3-6.8 9.6-8.5 17.3-12.1 20.5-9.9 43.6-9.3 63.5 1.5l4.8 2.6 9.5-9.6c5.1-5.3 9.9-9.6 10.5-9.6 0.7 0 1.2-0.5 1.2-1 0-0.6 0.7-1 1.5-1 6.6 0-11.8-11.7-26-16.5-13.3-4.6-38.3-7.7-44.5-5.6z',
  },
  // Top Line
  {
    color: '#016bcc',
    d: 'm174.5 30c-0.3 0.6 0.2 1.3 1.2 1.7 1 0.4 2.3 1.1 2.8 1.5 0.6 0.5 3.1 2.4 5.7 4.3l4.7 3.5h173c95.8 0 173.2-0.4 173.5-0.9 0.7-1-2.4-9.3-3.9-10.3-1.6-1.2-356.3-1-357 0.2z',
  },
  // O
  {
    color: '#016bcc',
    d: 'm210.5 48c-0.3 0.5-1.9 1-3.6 1-1.6 0-3.7 0.4-4.7 0.9-0.9 0.5-4.2 1.9-7.2 3.2-6.9 3-14.1 7.9-19.4 13.3-4.6 4.5-10.6 12.8-10.6 14.5 0 0.6-0.4 1.1-1 1.1-0.5 0-1 0.5-1 1 0 0.6-0.9 2.9-1.9 5.3-3.3 7.4-4.5 13.9-4.5 24.7-0.1 14.4 2.7 24.2 9.6 34.7 1.5 2.3 2.8 4.4 2.8 4.8 0 0.3 2.6 3.2 5.8 6.4 6.3 6.3 12.1 10.5 19.7 14 2.8 1.3 5.8 2.7 6.7 3.2 1 0.5 3 0.9 4.6 0.9 1.5 0 3.3 0.5 3.9 1.1 1.1 1.1 22.5 0.7 27.8-0.5 5.7-1.4 19.6-7.9 23.5-11.1 3.9-3.2 12.3-11.7 14.5-14.8 3.4-4.8 8.5-14.8 8.5-16.6 0-1 0.3-2.1 0.7-2.5 1.3-1.3 3.2-11.9 3.2-18.5 0.1-6.9-1.7-19-3.1-20.6-0.4-0.5-0.8-1.5-0.8-2.3 0-2.1-5.7-13.3-8.8-17.2-3.9-5-10.2-11.3-14.2-14.2-4.9-3.7-14.8-8.8-17-8.8-1.1 0-2.2-0.5-2.5-1-0.3-0.6-2.2-1-4.1-1-1.9 0-3.4-0.5-3.4-1 0-0.6-4.5-1-11.4-1-6.6 0-11.7 0.4-12.1 1zm25.7 34.8c6.1 3 12.9 9.7 15.4 15.2 2.9 6.4 3.4 8.6 3.4 15 0 6.4-0.5 8.6-3.4 15-2.8 6.3-10.7 13.5-17.5 16.1-7.6 2.8-19.4 2.3-26.4-1-5.2-2.6-13.7-10.4-13.7-12.7 0-0.8-0.4-1.4-0.8-1.4-3.1 0-5.2-24.4-2.4-27.2 0.7-0.7 1.2-2 1.2-3 0-1 0.5-1.8 1-1.8 0.6 0 1-0.6 1-1.4 0-3.5 11.1-12.1 19-14.7 4.8-1.6 18.2-0.5 23.2 1.9z',
  },
  // T1
  {
    color: '#147c99',
    d: 'm248 47.7c0 0.5 2.4 1.9 5.3 3.2 2.8 1.4 5.4 2.7 5.7 3 0.3 0.4 2.3 1.9 4.5 3.5 4.3 3.1 15.5 14.3 15.5 15.6 0 0.4 0.8 1.6 1.8 2.8 1.7 1.9 3.1 2.2 13.8 2.4l11.9 0.3 0.3 48.8c0.2 40.6 0.5 49.1 1.6 50.3 2.1 2 25.1 2 27.2 0 1.2-1.2 1.4-9.3 1.4-50.5v-49.1h15.3c10.6 0 15.7-0.4 16.5-1.2 1.3-1.3 1.8-25.2 0.6-28.2-0.6-1.4-6.9-1.6-61-1.6-33.2 0-60.4 0.3-60.4 0.7z',
  },
  // T2
  {
    color: '#147c99',
    d: 'm375.2 48.2c-0.8 0.8-1.2 5.4-1.2 14.1 0 11.2 0.2 13.2 1.8 14.3 1.2 1 5.9 1.3 17 1.4h15.2v49.3c0 37 0.3 49.6 1.2 50.5 0.8 0.8 5.3 1.2 13.8 1.2 12.1 0 12.7-0.1 13.8-2.3 0.9-1.6 1.3-15.7 1.5-50.2l0.2-48 22-0.5c12.1-0.4 22.1-0.7 22.3-0.8 0.1-0.1 0.2-0.9 0.2-1.7 0-0.8 0.4-2.3 0.9-3.3 1.1-1.8 7.6-19.3 8.6-23l0.6-2.2h-58.3c-44.1 0-58.7 0.3-59.6 1.2z',
  },
  // A
  {
    color: '#016bcc',
    d: 'm497.3 48.5c-0.7 0.8-1.3 1.9-1.3 2.5 0 0.6-0.4 1.8-0.9 2.8-1.4 2.7-2.6 5.9-7.6 19.7-4.7 13.3-6.1 16.7-7.6 19.7-0.5 1-0.9 2.5-0.9 3.3 0 0.8-0.4 2.3-0.9 3.3-1.6 3.2-4.1 9.3-6.1 15.2-0.7 1.9-1.6 4.4-2 5.5-0.5 1.1-2 5.4-3.5 9.5-5.8 16.2-8 22-9.6 25.2-0.5 1-0.9 2.7-0.9 3.8 0 1.1-0.4 2-1 2-0.5 0-1 0.9-1 2 0 1.1-0.5 3-1.2 4.3-2.5 4.9-2.8 5.8-2.8 8.7v3h17.1c19.5 0 18.8 0.3 22.3-8.8l2.2-5.7 24.7-0.3c22.9-0.2 24.8-0.1 25.3 1.5 0.3 1 1 2.6 1.5 3.5 0.5 1 0.9 2.5 0.9 3.3 0 0.9 1.1 2.7 2.5 4 2.4 2.5 2.7 2.5 18.8 2.5 12.2 0 16.7-0.3 17.5-1.3 0.8-0.9-0.3-5.1-4-15.7-2.7-8-5.2-15.5-5.5-16.8-0.3-1.2-0.9-2.5-1.4-2.8-0.5-0.3-0.9-1.6-0.9-2.9 0-1.3-0.4-2.7-1-3-0.5-0.3-1-1.7-1-3 0-1.3-0.4-2.6-0.8-2.9-0.4-0.3-1.4-2.8-2.2-5.6-0.8-2.8-1.8-5.3-2.2-5.6-0.4-0.3-0.8-1.6-0.8-2.9 0-1.3-0.4-2.6-0.9-2.9-0.5-0.3-1.1-1.6-1.4-2.8-0.5-2.5-8.3-25.1-9.7-28.3-0.5-1.1-1.4-3.8-2.1-6-0.7-2.2-1.7-4.4-2.1-5-0.4-0.5-0.8-1.9-0.8-3.1 0-1.3-0.4-2.6-1-2.9-0.5-0.3-1-1.7-1-3 0-1.3-0.4-2.7-1-3-0.5-0.3-1-1.3-1-2.1 0-0.8-0.9-3.4-2.1-5.9l-2.1-4.5h-19.7c-15.6 0.1-19.9 0.4-20.8 1.5zm20.5 43.2c0.6 1.5 1.2 3.7 1.2 5 0 1.3 0.5 2.3 1 2.3 0.6 0 1 1.1 1 2.5 0 1.4 0.4 3.3 1 4.3 1.8 3.3 7 20 7 22.6v2.6h-12.9c-10.4 0-13-0.3-13.4-1.5-0.4-0.8-0.2-1.7 0.3-2 0.6-0.4 1-1.5 1-2.6 0-1 0.4-2.7 0.9-3.7 0.5-0.9 3.1-8.6 5.7-17 2.7-8.3 5.1-15.2 5.4-15.2 0.3 0 1.1 1.2 1.8 2.7z',
  },
  // Bottom Line
  {
    color: '#016bcc',
    d: 'm184.5 188.2c-3.3 2.3-6.1 4.6-6.3 5-0.2 0.5-1 0.8-1.8 0.8-0.8 0-1.4 0.4-1.4 1 0 0.7 69.8 1 207.5 1 165.3 0 207.5-0.3 207.5-1.3 0-1.5-2.2-7.7-3.3-9.5-0.7-0.9-41.5-1.2-198.5-1.2h-197.7z',
  },
  // NEUMÁTICOS paths
  {
    color: '#026ac9',
    d: 'm354.1 200.1c-1.3 1.7-2.1 3.3-1.8 3.6 1.1 1 5.2-0.7 8.7-3.7l3.5-2.9h-4c-3.2 0-4.5 0.6-6.4 3z',
  },
  {
    color: '#026ac9',
    d: 'm422.3 205.7c-3.5 0.7-8.1 5.9-9.4 10.6-1.5 5.4 0.2 14.1 3.3 17.4 2.9 3.1 8.8 4.6 14.1 3.6 3.5-0.7 4.2-1.3 4.5-3.5 0.3-2.6 0.3-2.6-5.5-2.1-7.9 0.7-9.8-1.3-9.8-10.2 0-8.7 1.9-10.8 9.4-10.3 4.8 0.3 5.4 0.1 6.2-1.9 0.7-2 0.4-2.4-2.9-3.3-3.8-1-5.9-1.1-9.9-0.3z',
  },
  {
    color: '#026ac9',
    d: 'm449.6 206c-6.1 1.9-9.6 7.6-9.6 15.5 0 12.6 10.1 19.6 21.2 14.7 5.6-2.5 8-7 7.9-15.2 0-6.6-1.8-10.9-5.5-13.4-3.2-2-10.1-2.8-14-1.6zm10.3 6.9c4.1 4.1 3.5 15.7-0.9 18.1-6.5 3.5-12-0.9-12-9.5 0-6.8 2.6-10.5 7.6-10.5 2 0 4.2 0.8 5.3 1.9z',
  },
  {
    color: '#026ac9',
    d: 'm479.4 206.4c-3.6 1.6-5.8 6.1-4.8 10 0.6 2.6 4.3 5.9 9.6 8.5 5.9 3 4 7.6-2.7 6.8-2.2-0.3-4.8-0.8-5.7-1.2-1.5-0.6-1.8-0.2-1.8 2.4 0 2.7 0.4 3.1 4.2 4.1 8.4 2.3 15.8-1.6 15.8-8.3 0-4.2-2.1-6.8-8-10-3.4-1.9-4.5-3.1-4.5-4.9 0-2.1 0.4-2.3 5.3-2.3 3.6 0 5.6-0.5 6.2-1.5 1.5-2.4 1.2-2.8-2.7-3.9-4.9-1.4-7.1-1.3-10.9 0.3z',
  },
  {
    color: '#026ac9',
    d: 'm211 221.4v15.6h3.1 3.1l-0.3-11.4c-0.2-6.3-0.2-11.2 0.1-11 0.2 0.3 3.2 5.3 6.6 11.2 6.1 10.7 6.2 10.7 10.3 11l4.1 0.3v-15.5-15.6h-2.5-2.5v11.2c0 8-0.3 10.9-1.1 10.1-0.6-0.6-3.6-5.5-6.8-10.9-5.7-9.9-5.7-9.9-9.9-10.2l-4.2-0.3z',
  },
  {
    color: '#026ac9',
    d: 'm246 221.5v15.5h9.1 9l-0.3-2.7c-0.3-2.6-0.7-2.8-5.5-3.1l-5.3-0.3v-3.5-3.4h5c4.9 0 5-0.1 5-3 0-2.9-0.1-3-5.1-3h-5l0.3-3.3c0.2-1.7 0.9-3.3 1.6-3.3 0.6-0.1 3-0.2 5.2-0.3 3.6-0.1 4-0.4 4-2.6 0-2.5-0.1-2.5-9-2.5h-9z',
  },
  {
    color: '#026ac9',
    d: 'm270 216.9c0 11.9 1 16.2 4.3 18.4 5.7 3.7 14.4 2.8 18.8-1.9 2.2-2.4 2.4-3.4 2.8-15l0.3-12.4h-3.6-3.6v11.4c0 12.9-0.8 14.6-6.4 14.6-5.1 0-5.6-1.2-5.6-14.2v-11.8h-3.5-3.5z',
  },
  {
    color: '#026ac9',
    d: 'm304 221.5v15.5h2.5 2.5l0.1-11.8 0.1-11.7 3.7 11.5c3.6 11.2 3.8 11.5 6.9 11.8l3.1 0.3 3.8-11.8 3.8-11.8 0.3 11.7 0.3 11.8h2.9 3v-15.6-15.5l-4.7 0.3-4.7 0.3-3.4 10.7c-1.9 6-3.7 10.8-4.2 10.8-0.4 0-2.2-5-4-11l-3.4-11h-4.3-4.3z',
  },
  {
    color: '#026ac9',
    d: 'm346.2 220.8c-2.8 8.1-5.2 15.1-5.2 15.5 0 0.4 1.5 0.7 3.4 0.7 3.1 0 3.5-0.3 4.3-3.7l0.9-3.8h5.9 5.9l0.9 3.7c0.8 3.5 1.2 3.8 4.3 3.8 1.9 0 3.4-0.3 3.4-0.8 0-0.4-2.3-7.3-5.2-15.5l-5.2-14.7h-4.1-4zm12.5 0.3c0.5 2.8 0.4 2.9-3.1 2.9-4.2 0-4.1 0.1-2-7.1l1.7-5.4 1.4 3.4c0.8 1.8 1.7 4.6 2 6.2z',
  },
  {
    color: '#026ac9',
    d: 'm371 208.5c0 2.5 0.5 2.7 6 2.9l2.5 0.1 0.3 12.7 0.3 12.8h2.9 2.9l0.3-12.8 0.3-12.7 4.3-0.3c3.7-0.3 4.2-0.6 4.2-2.8v-2.4h-12-12z',
  },
  {
    color: '#026ac9',
    d: 'm400 221.5v15.5h3 3v-15.5-15.5h-3-3z',
  },
];

export function drawCottaVectorLogoOnCanvas(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  monochrome = false
): void {
  const scaleX = width / 600;
  const scaleY = height / 246;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scaleX, scaleY);
  for (const seg of COTTA_LOGO_PATHS) {
    if (monochrome) {
      ctx.fillStyle = seg.color === '#147c99' ? '#3a3a3a' : '#111111';
    } else {
      ctx.fillStyle = seg.color;
    }
    ctx.fill(new Path2D(seg.d));
  }
  ctx.restore();
}

interface PartnerBrandAsset {
  name: string;
  src: string;
  fallbackLabel: string;
}

const PARTNER_BRAND_ASSETS: PartnerBrandAsset[] = [
  { name: 'Michelin', src: '/assets/aistudio/Michelin-Logo_d7d308e9.png', fallbackLabel: 'MICHELIN' },
  { name: 'Pace Tyres', src: '/assets/aistudio/images_1d98cc07.png', fallbackLabel: 'PACE' },
  { name: 'BFGoodrich', src: '/assets/aistudio/BFGoodrich_logo.svg__1__e18f0f11.webp', fallbackLabel: 'BFGoodrich' },
  { name: 'ZMAX Tires', src: '/assets/aistudio/Zmax-Tires_27a7e9f1.png', fallbackLabel: 'ZMAX' },
  { name: 'ONYX Tires', src: '/assets/aistudio/banner_20e89ad2.png', fallbackLabel: 'ONYX' },
  { name: 'Fortune Tires', src: '/assets/aistudio/FORTUNE-PNG_2e911194.png', fallbackLabel: 'FORTUNE' },
];

const trimmedPartnerCanvases: Array<HTMLCanvasElement | null> = PARTNER_BRAND_ASSETS.map(() => null);
let partnerLogosLoaded = false;
let partnerLogosPromise: Promise<void> | null = null;
let cachedLogoDataUrl: string | null = null;
let cachedLogoBwDataUrl: string | null = null;
let cachedBrandStripDataUrl: string | null = null;
let cachedBrandStripBwDataUrl: string | null = null;

function trimImageToTightCanvas(img: HTMLImageElement): HTMLCanvasElement {
  const natW = img.naturalWidth || img.width || 1;
  const natH = img.naturalHeight || img.height || 1;
  const maxDim = 960;
  const scale = Math.min(1, maxDim / Math.max(natW, natH));
  const w = Math.max(1, Math.round(natW * scale));
  const h = Math.max(1, Math.round(natH * scale));

  const work = document.createElement('canvas');
  work.width = w;
  work.height = h;
  const wCtx = work.getContext('2d');
  if (!wCtx) return work;

  wCtx.drawImage(img, 0, 0, w, h);

  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;

  try {
    const { data } = wCtx.getImageData(0, 0, w, h);
    for (let y = 0; y < h; y++) {
      const rowOffset = y * w * 4;
      for (let x = 0; x < w; x++) {
        const i = rowOffset + x * 4;
        const a = data[i + 3];
        if (a <= 14) continue;
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        // Ignore pure white background margin (e.g. non-transparent PNGs)
        if (r > 246 && g > 246 && b > 246) continue;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  } catch {
    return work;
  }

  if (maxX < minX || maxY < minY) {
    return work;
  }

  const cropW = maxX - minX + 1;
  const cropH = maxY - minY + 1;
  const trimmed = document.createElement('canvas');
  trimmed.width = cropW;
  trimmed.height = cropH;
  const tCtx = trimmed.getContext('2d');
  if (tCtx) {
    tCtx.drawImage(work, minX, minY, cropW, cropH, 0, 0, cropW, cropH);
  }
  return trimmed;
}

export function ensurePartnerLogosLoaded(): Promise<void> {
  if (typeof window === 'undefined' || typeof Image === 'undefined') {
    return Promise.resolve();
  }
  if (partnerLogosLoaded) {
    return Promise.resolve();
  }
  if (partnerLogosPromise) {
    return partnerLogosPromise;
  }

  partnerLogosPromise = Promise.all(
    PARTNER_BRAND_ASSETS.map(
      (asset, index) =>
        new Promise<void>((resolve) => {
          const img = new Image();
          img.crossOrigin = 'anonymous';
          img.onload = () => {
            try {
              trimmedPartnerCanvases[index] = trimImageToTightCanvas(img);
            } catch {
              trimmedPartnerCanvases[index] = null;
            }
            resolve();
          };
          img.onerror = () => {
            resolve();
          };
          img.src = asset.src;
        })
    )
  ).then(() => {
    partnerLogosLoaded = true;
    cachedBrandStripDataUrl = null;
    cachedBrandStripBwDataUrl = null;
  });

  return partnerLogosPromise;
}

if (typeof window !== 'undefined') {
  void ensurePartnerLogosLoaded();
}

export function drawCottaBrandStripOnCanvas(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  pxPerMm: number,
  monochrome = false
): void {
  const fontStack =
    '"Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';

  ctx.save();
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(x, y, width, height);

  // Subtle top and bottom hairline dividers only (no per-logo boxes)
  ctx.strokeStyle = monochrome ? '#999999' : '#dcd9d0';
  ctx.lineWidth = Math.max(0.9, 0.22 * pxPerMm);
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + width, y);
  ctx.moveTo(x, y + height);
  ctx.lineTo(x + width, y + height);
  ctx.stroke();

  const count = PARTNER_BRAND_ASSETS.length;
  const outerPadX = Math.max(2, 1.5 * pxPerMm);
  const outerPadY = Math.max(1.5, 1.1 * pxPerMm);
  const gap = Math.max(3, 3.4 * pxPerMm);
  const slotW = (width - outerPadX * 2 - gap * (count - 1)) / count;
  const slotH = height - outerPadY * 2;

  for (let i = 0; i < count; i++) {
    const tx = x + outerPadX + i * (slotW + gap);
    const ty = y + outerPadY;

    const logoCanvas = trimmedPartnerCanvases[i];
    if (logoCanvas && logoCanvas.width > 0 && logoCanvas.height > 0) {
      const availW = slotW * 0.94;
      const availH = slotH * 0.88;
      const scale = Math.min(availW / logoCanvas.width, availH / logoCanvas.height);
      const drawW = logoCanvas.width * scale;
      const drawH = logoCanvas.height * scale;
      const dx = tx + (slotW - drawW) / 2;
      const dy = ty + (slotH - drawH) / 2;

      if (monochrome) {
        const tmp = document.createElement('canvas');
        tmp.width = Math.max(1, Math.round(drawW));
        tmp.height = Math.max(1, Math.round(drawH));
        const tCtx = tmp.getContext('2d');
        if (tCtx) {
          tCtx.imageSmoothingEnabled = true;
          tCtx.imageSmoothingQuality = 'high';
          tCtx.drawImage(logoCanvas, 0, 0, tmp.width, tmp.height);
          try {
            const imgData = tCtx.getImageData(0, 0, tmp.width, tmp.height);
            const d = imgData.data;
            for (let p = 0; p < d.length; p += 4) {
              const alpha = d[p + 3];
              if (alpha <= 10) continue;
              const lum = 0.2126 * d[p] + 0.7152 * d[p + 1] + 0.0722 * d[p + 2];
              if (lum >= 246) {
                d[p + 3] = 0;
                continue;
              }
              const darkened = lum > 155 ? Math.round(lum * 0.55) : Math.round(lum * 0.82);
              const gray = Math.max(15, Math.min(180, darkened));
              d[p] = gray;
              d[p + 1] = gray;
              d[p + 2] = gray;
            }
            tCtx.putImageData(imgData, 0, 0);
            ctx.drawImage(tmp, dx, dy, drawW, drawH);
          } catch {
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(logoCanvas, dx, dy, drawW, drawH);
          }
        }
      } else {
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(logoCanvas, dx, dy, drawW, drawH);
      }
    } else {
      ctx.fillStyle = monochrome ? '#111111' : '#142316';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `800 ${Math.max(8, Math.round(slotH * 0.34))}px ${fontStack}`;
      ctx.fillText(PARTNER_BRAND_ASSETS[i].fallbackLabel, tx + slotW / 2, ty + slotH / 2);
    }
  }

  ctx.restore();
}

export function getCottaLogoPngDataUrl(): string {
  if (cachedLogoDataUrl) return cachedLogoDataUrl;
  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  canvas.height = 492;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    drawCottaVectorLogoOnCanvas(ctx, 0, 0, canvas.width, canvas.height, false);
    cachedLogoDataUrl = canvas.toDataURL('image/png');
  }
  return cachedLogoDataUrl || '';
}

export function getCottaLogoBwPngDataUrl(): string {
  if (cachedLogoBwDataUrl) return cachedLogoBwDataUrl;
  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  canvas.height = 492;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    drawCottaVectorLogoOnCanvas(ctx, 0, 0, canvas.width, canvas.height, true);
    cachedLogoBwDataUrl = canvas.toDataURL('image/png');
  }
  return cachedLogoBwDataUrl || '';
}

export function getCottaBrandStripPngDataUrl(): string {
  if (partnerLogosLoaded && cachedBrandStripDataUrl) {
    return cachedBrandStripDataUrl;
  }
  const PX_PER_MM = 10;
  const wMm = 182;
  const hMm = 13.5;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(wMm * PX_PER_MM);
  canvas.height = Math.round(hMm * PX_PER_MM);
  const ctx = canvas.getContext('2d');
  if (ctx) {
    drawCottaBrandStripOnCanvas(ctx, 0, 0, canvas.width, canvas.height, PX_PER_MM, false);
    const dataUrl = canvas.toDataURL('image/png');
    if (partnerLogosLoaded) {
      cachedBrandStripDataUrl = dataUrl;
    }
    return dataUrl;
  }
  return '';
}

export function getCottaBrandStripBwPngDataUrl(): string {
  if (partnerLogosLoaded && cachedBrandStripBwDataUrl) {
    return cachedBrandStripBwDataUrl;
  }
  const PX_PER_MM = 10;
  const wMm = 182;
  const hMm = 13.5;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(wMm * PX_PER_MM);
  canvas.height = Math.round(hMm * PX_PER_MM);
  const ctx = canvas.getContext('2d');
  if (ctx) {
    drawCottaBrandStripOnCanvas(ctx, 0, 0, canvas.width, canvas.height, PX_PER_MM, true);
    const dataUrl = canvas.toDataURL('image/png');
    if (partnerLogosLoaded) {
      cachedBrandStripBwDataUrl = dataUrl;
    }
    return dataUrl;
  }
  return '';
}

export interface QrMatrixData {
  size: number;
  matrix: boolean[][];
}

const qrMatrixCache = new Map<string, QrMatrixData>();

export function getQrCodeMatrix(value: string): QrMatrixData {
  const cached = qrMatrixCache.get(value);
  if (cached) return cached;

  const qr = QRCode.create(value, { errorCorrectionLevel: 'M' });
  const size = qr.modules.size;
  const matrix: boolean[][] = [];
  for (let r = 0; r < size; r++) {
    const row: boolean[] = [];
    for (let c = 0; c < size; c++) {
      row.push(Boolean(qr.modules.get(r, c)));
    }
    matrix.push(row);
  }
  const result = { size, matrix };
  qrMatrixCache.set(value, result);
  return result;
}

export function drawQrCodeOnCanvas(
  ctx: CanvasRenderingContext2D,
  value: string,
  x: number,
  y: number,
  boxSize: number,
  fgColor = '#142316'
): void {
  const { size, matrix } = getQrCodeMatrix(value);
  const quietModules = 2;
  const totalModules = size + quietModules * 2;
  const cell = boxSize / totalModules;

  ctx.save();
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(x, y, boxSize, boxSize);

  ctx.fillStyle = fgColor;
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (matrix[r][c]) {
        const mx = x + (c + quietModules) * cell;
        const my = y + (r + quietModules) * cell;
        // Slight +0.35px overlap avoids hairline anti-aliasing gaps between adjacent cells
        ctx.fillRect(mx, my, cell + 0.35, cell + 0.35);
      }
    }
  }
  ctx.restore();
}

export function drawInstagramIconOnCanvas(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  color = '#142316'
): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = Math.max(1.4, size * 0.12);
  const r = size * 0.24;
  ctx.beginPath();
  ctx.roundRect(x + size * 0.08, y + size * 0.08, size * 0.84, size * 0.84, r);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(x + size * 0.5, y + size * 0.5, size * 0.21, 0, Math.PI * 2);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(x + size * 0.72, y + size * 0.28, size * 0.055, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

