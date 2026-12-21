import fs from 'fs';
import path from 'path';
import zlib from 'zlib';

// Minimal pure Node.js PNG generator
function createPng(width, height, rgbaBuffer) {
  // PNG signature
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  // CRC32 table
  const crcTable = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    crcTable[i] = c >>> 0;
  }

  function crc32(buf) {
    let crc = 0xffffffff;
    for (let i = 0; i < buf.length; i++) {
      crc = (crcTable[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8)) >>> 0;
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function makeChunk(type, data) {
    const len = data.length;
    const buf = Buffer.alloc(12 + len);
    buf.writeUInt32BE(len, 0);
    buf.write(type, 4, 4, 'ascii');
    data.copy(buf, 8);
    const crc = crc32(buf.subarray(4, 8 + len));
    buf.writeUInt32BE(crc, 8 + len);
    return buf;
  }

  // IHDR chunk
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // 8 bits per channel
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0; // Deflate
  ihdr[11] = 0; // Filter
  ihdr[12] = 0; // No interlace
  const ihdrChunk = makeChunk('IHDR', ihdr);

  // Scanlines with filter byte 0 (None)
  const rowSize = 1 + width * 4;
  const rawScanlines = Buffer.alloc(height * rowSize);
  for (let y = 0; y < height; y++) {
    const rowOffset = y * rowSize;
    rawScanlines[rowOffset] = 0; // filter None
    rgbaBuffer.copy(rawScanlines, rowOffset + 1, y * width * 4, (y + 1) * width * 4);
  }

  const compressed = zlib.deflateSync(rawScanlines, { level: 9 });
  const idatChunk = makeChunk('IDAT', compressed);
  const iendChunk = makeChunk('IEND', Buffer.alloc(0));

  return Buffer.concat([signature, ihdrChunk, idatChunk, iendChunk]);
}

// Generate PWA Icon RGBA pixels
function renderPwaIcon(size, isMaskable = false) {
  const buf = Buffer.alloc(size * size * 4);
  const cx = size / 2;
  const cy = size / 2;
  // Maskable needs safe zone (within 80% circle, i.e. radius <= size * 0.40)
  const maxR = isMaskable ? size * 0.38 : size * 0.46;
  const innerR = maxR * 0.72;
  const coreR = maxR * 0.38;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const angle = Math.atan2(dy, dx);

      // Default background: Dark slate #18181b
      let r = 24;
      let g = 24;
      let b = 27;
      let a = 255;

      // Rounded background for non-maskable icons
      if (!isMaskable) {
        // Corner radius = 22% of size
        const cr = size * 0.22;
        const qx = Math.max(0, Math.abs(x - cx) - (cx - cr));
        const qy = Math.max(0, Math.abs(y - cy) - (cy - cr));
        const cdist = Math.sqrt(qx * qx + qy * qy);
        if (cdist > cr) {
          // Transparent outside squircle
          buf[idx] = 0;
          buf[idx + 1] = 0;
          buf[idx + 2] = 0;
          buf[idx + 3] = 0;
          continue;
        }
      }

      // Outer Tire Tread Ring (Yellow #facc15 and Black treads)
      if (dist <= maxR && dist >= innerR) {
        // Tread blocks: 16 tread lugs around perimeter
        const numLugs = 16;
        const sector = (angle + Math.PI) / (2 * Math.PI) * numLugs;
        const frac = sector - Math.floor(sector);
        const isLug = frac > 0.22;

        if (dist > maxR - (maxR - innerR) * 0.28) {
          // Outer tread edge
          if (isLug) {
            r = 250; g = 204; b = 21; // Yellow #facc15
          } else {
            r = 30; g = 30; b = 34; // Tire black groove
          }
        } else {
          // Main tire sidewall ring
          r = 250; g = 204; b = 21; // Golden yellow
        }
      }
      // Sidewall groove line
      else if (dist < innerR && dist >= innerR - 3) {
        r = 20; g = 20; b = 24;
      }
      // Alloy rim ring (Steel / White #f8fafc)
      else if (dist < innerR - 3 && dist >= coreR + (innerR - coreR) * 0.5) {
        r = 248; g = 250; b = 252; // Crisp white rim
      }
      // Wheel spokes
      else if (dist < innerR - 3 && dist >= coreR) {
        // 5 double-spokes
        const numSpokes = 5;
        const spokeSector = (angle + Math.PI) / (2 * Math.PI) * numSpokes;
        const spokeFrac = Math.abs((spokeSector - Math.floor(spokeSector)) - 0.5);
        if (spokeFrac < 0.16) {
          r = 250; g = 204; b = 21; // Yellow spoke
        } else {
          r = 15; g = 15; b = 18; // Void
        }
      }
      // Center wheel hub
      else if (dist < coreR && dist >= coreR * 0.3) {
        r = 24; g = 24; b = 27; // Center cap dark
      }
      // Center Golden "C" / Emblem
      else if (dist < coreR * 0.3) {
        // Center bolt / accent
        r = 250; g = 204; b = 21;
      }

      buf[idx] = r;
      buf[idx + 1] = g;
      buf[idx + 2] = b;
      buf[idx + 3] = a;
    }
  }

  return buf;
}

// Generate files
const publicDir = path.resolve(process.cwd(), 'public');
if (!fs.existsSync(publicDir)) {
  fs.mkdirSync(publicDir, { recursive: true });
}

console.log('Generating PWA icons in /public...');

// 1. 192x192 PNG
const png192 = createPng(192, 192, renderPwaIcon(192, false));
fs.writeFileSync(path.join(publicDir, 'pwa-192x192.png'), png192);
console.log('✓ Created public/pwa-192x192.png');

// 2. 512x512 PNG
const png512 = createPng(512, 512, renderPwaIcon(512, false));
fs.writeFileSync(path.join(publicDir, 'pwa-512x512.png'), png512);
console.log('✓ Created public/pwa-512x512.png');

// 3. 512x512 Maskable PNG
const pngMaskable = createPng(512, 512, renderPwaIcon(512, true));
fs.writeFileSync(path.join(publicDir, 'pwa-maskable-512x512.png'), pngMaskable);
console.log('✓ Created public/pwa-maskable-512x512.png');

// 4. apple-touch-icon.png (180x180)
const pngApple = createPng(180, 180, renderPwaIcon(180, false));
fs.writeFileSync(path.join(publicDir, 'apple-touch-icon.png'), pngApple);
console.log('✓ Created public/apple-touch-icon.png');

// 5. favicon.ico / favicon.png
fs.writeFileSync(path.join(publicDir, 'favicon.ico'), png192);
console.log('✓ Created public/favicon.ico');

// 6. SVG Icon for desktop browser tabs
const svgContent = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <rect width="512" height="512" rx="112" fill="#18181b"/>
  <!-- Outer Tire -->
  <circle cx="256" cy="256" r="210" fill="none" stroke="#facc15" stroke-width="36" stroke-dasharray="32 14" stroke-linecap="round"/>
  <!-- Tire Sidewall -->
  <circle cx="256" cy="256" r="172" fill="#27272a" stroke="#facc15" stroke-width="8"/>
  <!-- Alloy Rim -->
  <circle cx="256" cy="256" r="126" fill="#18181b" stroke="#ffffff" stroke-width="12"/>
  <!-- 5 Sport Spokes -->
  <g stroke="#facc15" stroke-width="18" stroke-linecap="round">
    <line x1="256" y1="256" x2="256" y2="135"/>
    <line x1="256" y1="256" x2="371" y2="218"/>
    <line x1="256" y1="256" x2="327" y2="353"/>
    <line x1="256" y1="256" x2="185" y2="353"/>
    <line x1="256" y1="256" x2="141" y2="218"/>
  </g>
  <!-- Center Cap -->
  <circle cx="256" cy="256" r="46" fill="#18181b" stroke="#facc15" stroke-width="8"/>
  <circle cx="256" cy="256" r="22" fill="#facc15"/>
</svg>`;
fs.writeFileSync(path.join(publicDir, 'icon.svg'), svgContent, 'utf-8');
console.log('✓ Created public/icon.svg');

console.log('All PWA assets generated successfully!');
