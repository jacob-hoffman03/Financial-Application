// Draws the app icon (three stacked cards on black) and writes it as PNGs. No dependencies.
// Run: npm run icons
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'icons');
mkdirSync(out, { recursive: true });

const CRC = new Int32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});
const crc32 = (buf) => {
  let c = -1;
  for (const b of buf) c = CRC[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
};
function png(w, h, rgba) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0)),
  ]);
}

// signed distance to a rounded rectangle centred at (cx, cy)
const sdRound = (x, y, cx, cy, hw, hh, r) => {
  const qx = Math.abs(x - cx) - hw + r, qy = Math.abs(y - cy) - hh + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
};
const mix = (a, b, t) => a + (b - a) * t;
const lerp3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

// back to front; each card is a diagonal gradient, like the wallet's
const CARDS = [
  { y: 0.19, c0: hex('#5440b4'), c1: hex('#215f93'), scale: 0.86 },
  { y: 0.285, c0: hex('#14806a'), c1: hex('#0f5e50'), scale: 0.93 },
  { y: 0.395, c0: hex('#3a3d46'), c1: hex('#17181c'), scale: 1, gold: true },
];

function draw(S) {
  const px = Buffer.alloc(S * S * 4);
  const W = 0.74, H = W / 1.586, R = 0.07;
  for (let j = 0; j < S; j++) {
    for (let i = 0; i < S; i++) {
      let acc = [0, 0, 0];
      const SS = 3; // 3x3 supersampling for smooth edges
      for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
        const x = (i + (sx + 0.5) / SS) / S, y = (j + (sy + 0.5) / SS) / S;
        // background: black with a faint top glow
        let col = lerp3([18, 20, 32], [0, 0, 0], Math.min(1, Math.hypot(x - 0.5, y + 0.1) / 0.9));
        for (const c of CARDS) {
          const hw = (W * c.scale) / 2, hh = (H * c.scale) / 2, cy = c.y + hh;
          // shadow under each card
          const ds = sdRound(x, y - 0.018, 0.5, cy, hw, hh, R * c.scale);
          if (ds < 0.05) col = lerp3(col, [0, 0, 0], 0.55 * Math.min(1, (0.05 - ds) / 0.05));
          const d = sdRound(x, y, 0.5, cy, hw, hh, R * c.scale);
          const a = Math.max(0, Math.min(1, 0.5 - d * S));
          if (a <= 0) continue;
          const t = Math.max(0, Math.min(1, ((x - 0.5 + hw) / (2 * hw)) * 0.6 + ((y - cy + hh) / (2 * hh)) * 0.4));
          let cc = lerp3(c.c0, c.c1, t);
          // top-edge highlight
          const edge = y - (cy - hh);
          if (edge < 0.012) cc = lerp3(cc, [255, 255, 255], 0.22 * (1 - edge / 0.012));
          if (c.gold) {
            // chip
            const dc = sdRound(x, y, 0.5 - hw + 0.11, cy - 0.01, 0.045, 0.034, 0.012);
            if (dc < 0) cc = lerp3(hex('#f6dc95'), hex('#b98b3b'), Math.min(1, (y - cy + 0.04) / 0.08));
            // three stacked bars, the Stack mark
            for (let k = 0; k < 3; k++) {
              const db = sdRound(x, y, 0.5 + hw - 0.11 + k * 0.012, cy - hh + 0.075 + k * 0.03, 0.05 - k * 0.012, 0.009, 0.009);
              if (db < 0) cc = lerp3(cc, [250, 236, 205], 0.95 - k * 0.25);
            }
          }
          col = lerp3(col, cc, a);
        }
        acc = [acc[0] + col[0], acc[1] + col[1], acc[2] + col[2]];
      }
      const o = (j * S + i) * 4, n = SS * SS;
      px[o] = Math.round(acc[0] / n); px[o + 1] = Math.round(acc[1] / n); px[o + 2] = Math.round(acc[2] / n); px[o + 3] = 255;
    }
  }
  return png(S, S, px);
}

for (const s of [180, 192, 512]) {
  writeFileSync(join(out, `icon-${s}.png`), draw(s));
  console.log(`icons/icon-${s}.png`);
}
