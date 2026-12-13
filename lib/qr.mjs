/**
 * Minimal pure-JS ISO 18004 QR Code SVG Generator (Byte mode, ECC Level L, Versions 1..6).
 * Capacity (ECC L):
 *   V1: 17 bytes | V2: 32 bytes | V3: 53 bytes | V4: 78 bytes | V5: 106 bytes | V6: 134 bytes
 * Completely self-contained with zero dependencies so phones can scan teacher check-in QR codes.
 */

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
})();

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree) {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array(poly.length + 1).fill(0);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsRemainder(data, ecCount) {
  const gen = rsGeneratorPoly(ecCount);
  const res = new Uint8Array(data.length + ecCount);
  res.set(data);
  for (let i = 0; i < data.length; i++) {
    const coef = res[i];
    if (coef !== 0) {
      for (let j = 0; j < gen.length; j++) {
        res[i + j] ^= gfMul(gen[j], coef);
      }
    }
  }
  return res.slice(data.length);
}

// Version specs for ECC Level L (single or multi-block EC layouts, Versions 1..8)
const VERSION_SPECS = [
  null,
  { size: 21, totalCodewords: 26, ecPerBlock: 7, blocks: [[1, 19]], align: [] },
  { size: 25, totalCodewords: 44, ecPerBlock: 10, blocks: [[1, 34]], align: [6, 18] },
  { size: 29, totalCodewords: 70, ecPerBlock: 15, blocks: [[1, 55]], align: [6, 22] },
  { size: 33, totalCodewords: 100, ecPerBlock: 20, blocks: [[1, 80]], align: [6, 26] },
  { size: 37, totalCodewords: 134, ecPerBlock: 26, blocks: [[1, 108]], align: [6, 30] },
  { size: 41, totalCodewords: 172, ecPerBlock: 18, blocks: [[2, 68]], align: [6, 34] },
  { size: 45, totalCodewords: 196, ecPerBlock: 20, blocks: [[2, 78]], align: [6, 22, 38] },
  { size: 49, totalCodewords: 242, ecPerBlock: 24, blocks: [[2, 97]], align: [6, 24, 42] },
];

function chooseVersion(byteLen) {
  for (let v = 1; v < VERSION_SPECS.length; v++) {
    const spec = VERSION_SPECS[v];
    const dataCap = spec.blocks.reduce((acc, [cnt, cw]) => acc + cnt * cw, 0);
    const overheadBits = 4 + 8; // 4-bit mode + 8-bit length (versions 1..9)
    if (overheadBits + byteLen * 8 <= dataCap * 8) {
      return v;
    }
  }
  throw new Error('QR payload exceeds supported length');
}

function encodeDataBits(bytes, version) {
  const spec = VERSION_SPECS[version];
  const dataCap = spec.blocks.reduce((acc, [cnt, cw]) => acc + cnt * cw, 0);
  const bits = [];
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
  };

  pushBits(0b0100, 4); // Byte mode
  pushBits(bytes.length, 8);
  for (const b of bytes) pushBits(b, 8);

  const maxBits = dataCap * 8;
  const termLen = Math.min(4, maxBits - bits.length);
  pushBits(0, termLen);
  while (bits.length % 8 !== 0) bits.push(0);

  const padBytes = [0xec, 0x11];
  let padIdx = 0;
  while (bits.length < maxBits) {
    pushBits(padBytes[padIdx % 2], 8);
    padIdx += 1;
  }

  const codewords = new Uint8Array(dataCap);
  for (let i = 0; i < dataCap; i++) {
    let val = 0;
    for (let b = 0; b < 8; b++) val = (val << 1) | bits[i * 8 + b];
    codewords[i] = val;
  }

  // Split into blocks & compute RS EC
  const dataBlocks = [];
  const ecBlocks = [];
  let offset = 0;
  for (const [count, cw] of spec.blocks) {
    for (let i = 0; i < count; i++) {
      const slice = codewords.slice(offset, offset + cw);
      offset += cw;
      dataBlocks.push(slice);
      ecBlocks.push(rsRemainder(slice, spec.ecPerBlock));
    }
  }

  const finalBytes = [];
  const maxDataLen = Math.max(...dataBlocks.map((b) => b.length));
  for (let i = 0; i < maxDataLen; i++) {
    for (const blk of dataBlocks) if (i < blk.length) finalBytes.push(blk[i]);
  }
  for (let i = 0; i < spec.ecPerBlock; i++) {
    for (const blk of ecBlocks) finalBytes.push(blk[i]);
  }
  return finalBytes;
}

function buildMatrix(version, codewords) {
  const spec = VERSION_SPECS[version];
  const size = spec.size;
  const modules = Array.from({ length: size }, () => new Int8Array(size).fill(-1));
  const reserved = Array.from({ length: size }, () => new Uint8Array(size));

  const setFixed = (r, c, val) => {
    modules[r][c] = val;
    reserved[r][c] = 1;
  };

  const drawFinder = (tr, tc) => {
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        const rr = tr + r;
        const cc = tc + c;
        if (rr < 0 || rr >= size || cc < 0 || cc >= size) continue;
        const on =
          r >= 0 &&
          r <= 6 &&
          c >= 0 &&
          c <= 6 &&
          (r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4));
        setFixed(rr, cc, on ? 1 : 0);
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  // Alignment patterns
  const align = spec.align;
  for (const ar of align) {
    for (const ac of align) {
      if (reserved[ar][ac]) continue;
      for (let r = -2; r <= 2; r++) {
        for (let c = -2; c <= 2; c++) {
          const on = Math.max(Math.abs(r), Math.abs(c)) !== 1;
          setFixed(ar + r, ac + c, on ? 1 : 0);
        }
      }
    }
  }

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    if (!reserved[6][i]) setFixed(6, i, i % 2 === 0 ? 1 : 0);
    if (!reserved[i][6]) setFixed(i, 6, i % 2 === 0 ? 1 : 0);
  }

  // Dark module & reserve format info areas
  setFixed(size - 8, 8, 1);
  for (let i = 0; i < 9; i++) {
    if (!reserved[8][i]) reserved[8][i] = 1;
    if (!reserved[i][8]) reserved[i][8] = 1;
  }
  for (let i = size - 8; i < size; i++) {
    if (!reserved[8][i]) reserved[8][i] = 1;
    if (!reserved[i][8]) reserved[i][8] = 1;
  }

  // Place data bits in zigzag
  const bitStream = [];
  for (const cw of codewords) {
    for (let b = 7; b >= 0; b--) bitStream.push((cw >> b) & 1);
  }

  let bitIdx = 0;
  let up = true;
  for (let col = size - 1; col >= 1; col -= 2) {
    if (col === 6) col = 5;
    for (let i = 0; i < size; i++) {
      const row = up ? size - 1 - i : i;
      for (let dc = 0; dc < 2; dc++) {
        const cc = col - dc;
        if (!reserved[row][cc]) {
          const bit = bitIdx < bitStream.length ? bitStream[bitIdx++] : 0;
          modules[row][cc] = bit;
        }
      }
    }
    up = !up;
  }

  // Apply Mask Pattern 0: (r + c) % 2 === 0 (or evaluate best mask 0..7)
  let bestMatrix = null;
  let bestPenalty = Infinity;
  for (let mask = 0; mask < 8; mask++) {
    const candidate = modules.map((row, r) =>
      row.map((val, c) => {
        if (reserved[r][c]) return val;
        let invert = false;
        if (mask === 0) invert = (r + c) % 2 === 0;
        else if (mask === 1) invert = r % 2 === 0;
        else if (mask === 2) invert = c % 3 === 0;
        else if (mask === 3) invert = (r + c) % 3 === 0;
        else if (mask === 4) invert = (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
        else if (mask === 5) invert = ((r * c) % 2) + ((r * c) % 3) === 0;
        else if (mask === 6) invert = (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
        else invert = (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
        return invert ? val ^ 1 : val;
      })
    );

    writeFormatInfo(candidate, size, mask);
    const penalty = evaluatePenalty(candidate, size);
    if (penalty < bestPenalty) {
      bestPenalty = penalty;
      bestMatrix = candidate;
    }
  }

  return bestMatrix;
}

function writeFormatInfo(matrix, size, mask) {
  // ECC Level L = 01, format data = (01 << 3) | mask
  const data = (0b01 << 3) | mask;
  let rem = data << 10;
  const poly = 0b10100110111;
  for (let i = 4; i >= 0; i--) {
    if (rem & (1 << (i + 10))) rem ^= poly << i;
  }
  const bits = ((data << 10) | rem) ^ 0b101010000010010;

  const getBit = (idx) => (bits >> idx) & 1;
  // Top-left around finder
  const coords1 = [
    [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8],
    [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8],
  ];
  for (let i = 0; i < 15; i++) {
    const [r, c] = coords1[i];
    matrix[r][c] = getBit(14 - i);
  }
  // Bottom-left and top-right
  for (let i = 0; i < 7; i++) {
    matrix[size - 1 - i][8] = getBit(i);
  }
  for (let i = 0; i < 8; i++) {
    matrix[8][size - 8 + i] = getBit(7 + i);
  }
}

function evaluatePenalty(m, n) {
  let penalty = 0;
  for (let r = 0; r < n; r++) {
    let run = 1;
    for (let c = 1; c < n; c++) {
      if (m[r][c] === m[r][c - 1]) run++;
      else {
        if (run >= 5) penalty += 3 + (run - 5);
        run = 1;
      }
    }
    if (run >= 5) penalty += 3 + (run - 5);
  }
  for (let c = 0; c < n; c++) {
    let run = 1;
    for (let r = 1; r < n; r++) {
      if (m[r][c] === m[r - 1][c]) run++;
      else {
        if (run >= 5) penalty += 3 + (run - 5);
        run = 1;
      }
    }
    if (run >= 5) penalty += 3 + (run - 5);
  }
  for (let r = 0; r < n - 1; r++) {
    for (let c = 0; c < n - 1; c++) {
      const s = m[r][c] + m[r + 1][c] + m[r][c + 1] + m[r + 1][c + 1];
      if (s === 0 || s === 4) penalty += 3;
    }
  }
  return penalty;
}

export function generateQrSvg(text, { sizePx = 220, margin = 2 } = {}) {
  const bytes = Buffer.from(String(text), 'utf8');
  const version = chooseVersion(bytes.length);
  const codewords = encodeDataBits(bytes, version);
  const matrix = buildMatrix(version, codewords);
  const dim = matrix.length;
  const total = dim + margin * 2;

  let path = '';
  for (let r = 0; r < dim; r++) {
    for (let c = 0; c < dim; c++) {
      if (matrix[r][c] === 1) {
        path += `M${c + margin},${r + margin}h1v1h-1z`;
      }
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${sizePx}" height="${sizePx}" shape-rendering="crispEdges" role="img" aria-label="Mã QR điểm danh giáo viên"><rect width="100%" height="100%" fill="#ffffff"/><path d="${path}" fill="#111827"/></svg>`;
}
