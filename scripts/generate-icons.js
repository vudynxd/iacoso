import fs from 'fs';
import path from 'path';
import sharp from 'sharp';

const logoSvgPath = path.resolve('public/assets/aistudio/cotta_color_1b519a6b.svg');
const rawSvg = fs.readFileSync(logoSvgPath, 'utf8');

// Extract paths and styles from rawSvg
const contentMatch = rawSvg.match(/<style>([\s\S]*?)<\/style>[\s\S]*?<g>([\s\S]*?)<\/g>/);
const styles = contentMatch ? contentMatch[1] : '';
const paths = contentMatch ? contentMatch[2] : '';

// 1. Standard Square Icon SVG (512x512)
const standardIconSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <defs>
    <style>${styles}</style>
    <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#0a0e14"/>
      <stop offset="100%" stop-color="#111827"/>
    </linearGradient>
  </defs>
  <rect width="512" height="512" rx="96" fill="url(#bg)"/>
  <rect width="504" height="504" x="4" y="4" rx="92" fill="none" stroke="#016bcc" stroke-width="4" opacity="0.35"/>
  <g transform="translate(36, 166) scale(0.7333)">
    ${paths}
  </g>
</svg>`;

// 2. Maskable Icon SVG (512x512) - slightly smaller logo to stay inside safe circle (radius 204px)
const maskableIconSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <defs>
    <style>${styles}</style>
  </defs>
  <rect width="512" height="512" fill="#0b0f17"/>
  <g transform="translate(68, 178) scale(0.6266)">
    ${paths}
  </g>
</svg>`;

async function generate() {
  console.log('Writing public/icon.svg...');
  fs.writeFileSync(path.resolve('public/icon.svg'), standardIconSvg, 'utf8');
  fs.copyFileSync(logoSvgPath, path.resolve('public/cotta_logo.svg'));

  console.log('Generating pwa-512x512.png...');
  await sharp(Buffer.from(standardIconSvg))
    .resize(512, 512)
    .png()
    .toFile(path.resolve('public/pwa-512x512.png'));

  console.log('Generating pwa-192x192.png...');
  await sharp(Buffer.from(standardIconSvg))
    .resize(192, 192)
    .png()
    .toFile(path.resolve('public/pwa-192x192.png'));

  console.log('Generating pwa-maskable-512x512.png...');
  await sharp(Buffer.from(maskableIconSvg))
    .resize(512, 512)
    .png()
    .toFile(path.resolve('public/pwa-maskable-512x512.png'));

  console.log('Generating apple-touch-icon.png (180x180)...');
  await sharp(Buffer.from(standardIconSvg))
    .resize(180, 180)
    .png()
    .toFile(path.resolve('public/apple-touch-icon.png'));

  console.log('Generating favicon.ico (64x64 PNG format)...');
  await sharp(Buffer.from(standardIconSvg))
    .resize(64, 64)
    .png()
    .toFile(path.resolve('public/favicon.ico'));

  console.log('All icons generated successfully!');
}

generate().catch(console.error);
