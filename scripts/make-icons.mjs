// Makes the app icons (run once: node scripts/make-icons.mjs). Needs "sharp" (comes with Next.js).
import sharp from "sharp";

const shop = `
  <g fill="none" stroke="#fff" stroke-width="22" stroke-linecap="round" stroke-linejoin="round" transform="translate(256 256) scale(14) translate(-12 -12)" >
    <path d="M4 9.5 5.5 4h13L20 9.5" stroke-width="1.6"/>
    <path d="M4 9.5a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.7 2.7 0 0 0 5.3 0" stroke-width="1.6"/>
    <path d="M5.5 12.5V20h13v-7.5" stroke-width="1.6"/>
    <path d="M10 20v-4.5h4V20" stroke-width="1.6"/>
  </g>`;

const svg = (radius, scale = 1) => `
<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1e3a8a"/><stop offset="1" stop-color="#2563eb"/></linearGradient></defs>
  <rect width="512" height="512" rx="${radius}" fill="url(#g)"/>
  <g transform="translate(256 256) scale(${scale}) translate(-256 -256)">${shop}</g>
</svg>`;

const out = async (name, size, s) => sharp(Buffer.from(s)).resize(size, size).png().toFile(`public/icons/${name}`);

await out("icon-192.png", 192, svg(96));
await out("icon-512.png", 512, svg(96));
await out("maskable-512.png", 512, svg(0, 0.72)); // full-bleed square, symbol kept in the safe middle
await out("apple-touch-icon.png", 180, svg(0, 0.85));
console.log("icons done");
