import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

// Minimal PNG encoder (RGBA, 8-bit) so PWA & iOS/Android icons are valid PNG binaries
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}

function createIconPng(size) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const cx = size / 2;
  const cy = size / 2;
  const rOuter = size * 0.34;
  const rInner = size * 0.27;

  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0; // filter none
    for (let x = 0; x < size; x++) {
      const t = (x + y) / (2 * size);
      // Deep teal (#0f766e) to ocean cyan (#0ea5e9) gradient
      let r = Math.round(15 + (14 - 15) * t);
      let g = Math.round(118 + (165 - 118) * t);
      let b = Math.round(110 + (233 - 110) * t);

      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.hypot(dx, dy);
      if (dist <= rOuter && dist >= rInner) {
        const angle = Math.atan2(dy, dx);
        const bright = angle < 2.2 && angle > -2.5;
        const alpha = bright ? 0.94 : 0.25;
        r = Math.round(r * (1 - alpha) + 255 * alpha);
        g = Math.round(g * (1 - alpha) + 255 * alpha);
        b = Math.round(b * (1 - alpha) + 255 * alpha);
      }

      // Stylized pulse bar in center
      const nx = x / size;
      const ny = y / size;
      const inPulse =
        (nx > 0.32 && nx < 0.42 && Math.abs(ny - 0.52) < 0.028) ||
        (nx >= 0.42 && nx < 0.48 && Math.abs(ny - (0.52 - (nx - 0.42) * 2.1)) < 0.03) ||
        (nx >= 0.48 && nx < 0.55 && Math.abs(ny - (0.39 + (nx - 0.48) * 3.1)) < 0.03) ||
        (nx >= 0.55 && nx < 0.61 && Math.abs(ny - (0.61 - (nx - 0.55) * 1.9)) < 0.03) ||
        (nx >= 0.61 && nx < 0.69 && Math.abs(ny - 0.5) < 0.028);

      if (inPulse) {
        r = 255;
        g = 255;
        b = 255;
      }

      const idx = rowStart + 1 + x * 4;
      raw[idx] = r;
      raw[idx + 1] = g;
      raw[idx + 2] = b;
      raw[idx + 3] = 255;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    sig,
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const outDir = path.resolve(process.cwd(), 'public', 'icons');
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'icon-192.png'), createIconPng(192));
fs.writeFileSync(path.join(outDir, 'icon-512.png'), createIconPng(512));
fs.writeFileSync(path.join(outDir, 'apple-touch-icon.png'), createIconPng(180));
console.log('Generated PNG app icons in public/icons/');
