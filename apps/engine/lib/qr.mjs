/** A small QR encoder: byte mode, error correction M, versions 1 to 10. Enough for a pairing link. */

// [error-correction bytes per block, blocks in group 1, data bytes each, blocks in group 2, data bytes each]
const BLOCKS = [
  [10, 1, 16, 0, 0], [16, 1, 28, 0, 0], [26, 1, 44, 0, 0], [18, 2, 32, 0, 0], [24, 2, 43, 0, 0],
  [16, 4, 27, 0, 0], [18, 4, 31, 0, 0], [22, 2, 38, 2, 39], [22, 3, 36, 2, 37], [26, 4, 43, 1, 44],
];
const ALIGN = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];

const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i += 1) {
  EXP[i] = x; EXP[i + 255] = x; LOG[x] = i;
  x = x & 128 ? (x << 1) ^ 0x11d : x << 1;
}
const mul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);

function errorBytes(data, count) {
  let gen = [1];
  for (let i = 0; i < count; i += 1) {
    const next = new Array(gen.length + 1).fill(0);
    gen.forEach((g, j) => { next[j] ^= g; next[j + 1] ^= mul(g, EXP[i]); });
    gen = next;
  }
  const rest = [...data, ...new Array(count).fill(0)];
  for (let i = 0; i < data.length; i += 1) {
    const lead = rest[i];
    if (lead) gen.forEach((g, j) => { rest[i + j] ^= mul(g, lead); });
  }
  return rest.slice(data.length);
}

function codewords(text) {
  const bytes = Buffer.from(text, 'utf8');
  for (let v = 1; v <= BLOCKS.length; v += 1) {
    const [ec, n1, d1, n2, d2] = BLOCKS[v - 1];
    const capacity = n1 * d1 + n2 * d2;
    const lengthBits = v < 10 ? 8 : 16;
    if (4 + lengthBits + bytes.length * 8 > capacity * 8) continue;

    let bits = `0100${bytes.length.toString(2).padStart(lengthBits, '0')}`;
    for (const b of bytes) bits += b.toString(2).padStart(8, '0');
    bits += '0'.repeat(Math.min(4, capacity * 8 - bits.length));
    bits += '0'.repeat((8 - (bits.length % 8)) % 8);
    const data = bits.match(/.{8}/g).map((b) => parseInt(b, 2));
    for (let i = 0; data.length < capacity; i += 1) data.push(i % 2 ? 0x11 : 0xec);

    const blocks = [];
    for (let i = 0, at = 0; i < n1 + n2; i += 1) {
      const size = i < n1 ? d1 : d2;
      blocks.push(data.slice(at, at + size));
      at += size;
    }
    const checks = blocks.map((b) => errorBytes(b, ec));
    const out = [];
    for (let i = 0; i < Math.max(d1, d2); i += 1) for (const b of blocks) if (i < b.length) out.push(b[i]);
    for (let i = 0; i < ec; i += 1) for (const c of checks) out.push(c[i]);
    return { v, out };
  }
  throw new Error('text too long for a QR code');
}

const MASKS = [
  (r, c) => (r + c) % 2 === 0, (r) => r % 2 === 0, (r, c) => c % 3 === 0, (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0, (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0, (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
];

function bch(value, poly, bits) {
  const top = poly.toString(2).length;
  let rest = value << bits;
  while (rest.toString(2).length >= top && rest) rest ^= poly << (rest.toString(2).length - top);
  return (value << bits) | rest;
}

function penalty(m) {
  const n = m.length;
  let score = 0;
  let dark = 0;
  const lines = [...m, ...m.map((_, c) => m.map((row) => row[c]))];
  for (const line of lines) {
    const s = line.map((x) => (x ? 1 : 0)).join('');
    for (const run of s.match(/0{5,}|1{5,}/g) || []) score += run.length - 2;
    for (let i = 0; i + 11 <= n; i += 1) if (['10111010000', '00001011101'].includes(s.slice(i, i + 11))) score += 40;
  }
  for (let r = 0; r < n; r += 1) {
    for (let c = 0; c < n; c += 1) {
      if (m[r][c]) dark += 1;
      if (r && c && m[r][c] === m[r - 1][c] && m[r][c] === m[r][c - 1] && m[r][c] === m[r - 1][c - 1]) score += 3;
    }
  }
  return score + Math.floor(Math.abs((dark * 100) / (n * n) - 50) / 5) * 10;
}

export function qrMatrix(text) {
  const { v, out } = codewords(text);
  const n = 17 + 4 * v;
  const base = Array.from({ length: n }, () => new Array(n).fill(null));
  const set = (r, c, on) => { if (r >= 0 && c >= 0 && r < n && c < n) base[r][c] = Boolean(on); };

  for (const [r0, c0] of [[0, 0], [0, n - 7], [n - 7, 0]]) {
    for (let r = -1; r <= 7; r += 1) {
      for (let c = -1; c <= 7; c += 1) {
        const ring = Math.max(Math.abs(r - 3), Math.abs(c - 3));
        set(r0 + r, c0 + c, ring !== 2 && ring < 4);
      }
    }
  }
  for (const r of ALIGN[v - 1]) {
    for (const c of ALIGN[v - 1]) {
      if (base[r][c] !== null) continue;
      for (let y = -2; y <= 2; y += 1) for (let x = -2; x <= 2; x += 1) set(r + y, c + x, Math.max(Math.abs(y), Math.abs(x)) !== 1);
    }
  }
  for (let i = 8; i < n - 8; i += 1) { base[6][i] = i % 2 === 0; base[i][6] = i % 2 === 0; }

  const formatCells = (mask) => {
    const f = bch(mask, 0x537, 10) ^ 0x5412; // level M is 00
    const cells = [];
    for (let i = 0; i < 15; i += 1) {
      const on = Boolean((f >> i) & 1);
      cells.push([i < 6 ? i : i < 8 ? i + 1 : n - 15 + i, 8, on]);
      cells.push([8, i < 8 ? n - 1 - i : i === 8 ? 7 : 14 - i, on]);
    }
    cells.push([n - 8, 8, true]);
    return cells;
  };
  for (const [r, c] of formatCells(0)) base[r][c] = false;
  if (v >= 7) {
    const info = bch(v, 0x1f25, 12);
    for (let i = 0; i < 18; i += 1) {
      const on = Boolean((info >> i) & 1);
      set(Math.floor(i / 3), n - 11 + (i % 3), on);
      set(n - 11 + (i % 3), Math.floor(i / 3), on);
    }
  }

  const bits = out.map((b) => b.toString(2).padStart(8, '0')).join('');
  const slots = [];
  for (let c = n - 1, up = true; c > 0; c -= 2, up = !up) {
    if (c === 6) c -= 1;
    for (let i = 0; i < n; i += 1) {
      const r = up ? n - 1 - i : i;
      for (const x of [c, c - 1]) if (base[r][x] === null) slots.push([r, x]);
    }
  }

  let best = null;
  MASKS.forEach((mask, k) => {
    const m = base.map((row) => [...row]);
    slots.forEach(([r, c], i) => { m[r][c] = (bits[i] === '1') !== mask(r, c); });
    for (const [r, c, on] of formatCells(k)) m[r][c] = on;
    const score = penalty(m);
    if (!best || score < best.score) best = { m, score };
  });
  return best.m;
}

/** Always dark on white with a quiet zone, whatever the page theme: scanners need both. */
export function qrSvg(text) {
  const m = qrMatrix(text);
  const size = m.length + 8;
  const path = m.flatMap((row, r) => row.map((on, c) => (on ? `M${c + 4} ${r + 4}h1v1h-1z` : ''))).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h${size}v${size}H0z"/><path fill="#06282a" d="${path}"/></svg>`;
}
