// Fast, low-CPU native OOXML (.xlsx) workbook reader for Node.js & Cloudflare Workers.
// Uses node:zlib inflateRawSync (native C++ in workerd) and parses ONLY the requested
// worksheets' cell values — skipping styles, themes, formulas, empty cells, and lookup
// sheets like "TRA CỨU" so a 400KB styled template parses in ~1-2ms CPU (well under
// Cloudflare Workers' 10ms Free-plan CPU budget).

import { inflateRawSync } from 'node:zlib';

function decodeXmlEntities(str) {
  if (!str || !str.includes('&')) return str || '';
  return str.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (m, code) => {
    switch (code) {
      case 'amp': return '&';
      case 'lt': return '<';
      case 'gt': return '>';
      case 'quot': return '"';
      case 'apos': return "'";
      default: {
        const cp = code.startsWith('#x')
          ? parseInt(code.slice(2), 16)
          : parseInt(code.slice(1), 10);
        return Number.isFinite(cp) ? String.fromCodePoint(cp) : m;
      }
    }
  });
}

function colLettersToIndex(letters) {
  let col = 0;
  for (let i = 0; i < letters.length; i += 1) {
    col = col * 26 + (letters.charCodeAt(i) - 64);
  }
  return col - 1;
}

function parseCellRef(ref) {
  let i = 0;
  while (i < ref.length && ref.charCodeAt(i) >= 65) i += 1;
  if (i === 0 || i === ref.length) return null;
  const col = colLettersToIndex(ref.slice(0, i));
  const row = parseInt(ref.slice(i), 10) - 1;
  if (!Number.isFinite(col) || !Number.isFinite(row) || col < 0 || row < 0) return null;
  return { row, col };
}

function indexZipEntries(zipBuf) {
  const buf = Buffer.isBuffer(zipBuf) ? zipBuf : Buffer.from(zipBuf);
  if (buf.length < 22 || buf[0] !== 0x50 || buf[1] !== 0x4b) {
    return null; // Not a ZIP/XLSX file (e.g. legacy .xls)
  }
  let eocdOffset = -1;
  const minPos = Math.max(0, buf.length - 65557);
  for (let i = buf.length - 22; i >= minPos; i -= 1) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) return null;

  const totalEntries = buf.readUInt16LE(eocdOffset + 10);
  const cdOffset = buf.readUInt32LE(eocdOffset + 16);
  const entries = new Map();

  let pos = cdOffset;
  for (let i = 0; i < totalEntries; i += 1) {
    if (pos + 46 > buf.length || buf.readUInt32LE(pos) !== 0x02014b50) break;
    const method = buf.readUInt16LE(pos + 10);
    const compSize = buf.readUInt32LE(pos + 20);
    const nameLen = buf.readUInt16LE(pos + 28);
    const extraLen = buf.readUInt16LE(pos + 30);
    const commentLen = buf.readUInt16LE(pos + 32);
    const localHeaderOffset = buf.readUInt32LE(pos + 42);
    const name = buf.subarray(pos + 46, pos + 46 + nameLen).toString('utf8');
    entries.set(name, { method, compSize, localHeaderOffset });
    pos += 46 + nameLen + extraLen + commentLen;
  }

  const readEntryUtf8 = (name) => {
    const clean = name.replace(/^\/+/, '');
    const meta = entries.get(clean);
    if (!meta) return null;
    const lh = meta.localHeaderOffset;
    if (lh + 30 > buf.length) return null;
    const localNameLen = buf.readUInt16LE(lh + 26);
    const localExtraLen = buf.readUInt16LE(lh + 28);
    const dataStart = lh + 30 + localNameLen + localExtraLen;
    const raw = buf.subarray(dataStart, dataStart + meta.compSize);
    if (meta.method === 0) return raw.toString('utf8');
    if (meta.method === 8) return inflateRawSync(raw).toString('utf8');
    throw new Error(`Unsupported ZIP compression method ${meta.method}`);
  };

  return { entries, readEntryUtf8 };
}

function getAttr(tag, attrName) {
  const re = new RegExp(`(?:^|\\s)${attrName}=(?:"([^"]*)"|'([^']*)')`);
  const m = tag.match(re);
  if (!m) return '';
  return decodeXmlEntities(m[1] !== undefined ? m[1] : m[2]);
}

function parseSharedStrings(xml) {
  if (!xml) return [];
  const out = [];
  const siRe = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
  const tRe = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g;
  let m;
  while ((m = siRe.exec(xml)) !== null) {
    const inner = m[1];
    let text = '';
    tRe.lastIndex = 0;
    let tm;
    while ((tm = tRe.exec(inner)) !== null) {
      text += decodeXmlEntities(tm[1]);
    }
    out.push(text);
  }
  return out;
}

function parseWorksheetMatrix(sheetXml, sharedStrings) {
  if (!sheetXml) return [];
  const rowsMap = new Map();
  let maxRow = -1;
  let maxCol = -1;

  const sdStart = sheetXml.indexOf('<sheetData');
  if (sdStart < 0) return [];
  const sdOpenEnd = sheetXml.indexOf('>', sdStart);
  if (sdOpenEnd < 0 || sheetXml[sdOpenEnd - 1] === '/') return [];
  const sdEnd = sheetXml.indexOf('</sheetData>', sdOpenEnd);
  const endBound = sdEnd >= 0 ? sdEnd : sheetXml.length;

  let pos = sdOpenEnd + 1;
  let fallbackRowIdx = 0;
  let nextV = sheetXml.indexOf('<v', pos);
  if (nextV >= endBound) nextV = -1;
  let nextIs = sheetXml.indexOf('<is', pos);
  if (nextIs >= endBound) nextIs = -1;

  while (pos < endBound) {
    // If no more <v or <is anywhere in the remaining sheetData, stop immediately!
    if (nextV < 0 && nextIs < 0) break;

    const rowStart = sheetXml.indexOf('<row', pos);
    if (rowStart < 0 || rowStart >= endBound) break;
    const rowTagEnd = sheetXml.indexOf('>', rowStart + 4);
    if (rowTagEnd < 0 || rowTagEnd >= endBound) break;

    if (sheetXml[rowTagEnd - 1] === '/') {
      pos = rowTagEnd + 1;
      fallbackRowIdx += 1;
      continue;
    }

    const rowClose = sheetXml.indexOf('</row>', rowTagEnd + 1);
    if (rowClose < 0 || rowClose > endBound) break;
    pos = rowClose + 6;

    // Advance cached pointers only if they fell behind this row
    while (nextV >= 0 && nextV < rowTagEnd + 1) {
      nextV = sheetXml.indexOf('<v', rowTagEnd + 1);
      if (nextV >= endBound) nextV = -1;
    }
    while (nextIs >= 0 && nextIs < rowTagEnd + 1) {
      nextIs = sheetXml.indexOf('<is', rowTagEnd + 1);
      if (nextIs >= endBound) nextIs = -1;
    }

    const hasV = nextV >= 0 && nextV < rowClose;
    const hasIs = nextIs >= 0 && nextIs < rowClose;
    if (!hasV && !hasIs) {
      fallbackRowIdx += 1;
      continue;
    }

    const rowAttrs = sheetXml.slice(rowStart + 4, rowTagEnd);
    const rAttr = getAttr(rowAttrs, 'r');
    const rowIdx = rAttr ? parseInt(rAttr, 10) - 1 : fallbackRowIdx;
    fallbackRowIdx = rowIdx + 1;

    let rowArr = rowsMap.get(rowIdx);
    let cPos = rowTagEnd + 1;
    let fallbackColIdx = 0;

    while (cPos < rowClose) {
      const cStart = sheetXml.indexOf('<c', cPos);
      if (cStart < 0 || cStart >= rowClose) break;
      const nextCh = sheetXml[cStart + 2];
      if (nextCh !== ' ' && nextCh !== '>' && nextCh !== '/') {
        cPos = cStart + 2;
        continue;
      }
      const cTagEnd = sheetXml.indexOf('>', cStart + 2);
      if (cTagEnd < 0 || cTagEnd >= rowClose) break;

      if (sheetXml[cTagEnd - 1] === '/') {
        cPos = cTagEnd + 1;
        fallbackColIdx += 1;
        continue;
      }

      const cClose = sheetXml.indexOf('</c>', cTagEnd + 1);
      if (cClose < 0 || cClose > rowClose) break;
      cPos = cClose + 4;

      const cAttrs = sheetXml.slice(cStart + 2, cTagEnd);
      let colIdx = fallbackColIdx;
      const refAttr = getAttr(cAttrs, 'r');
      if (refAttr) {
        const parsed = parseCellRef(refAttr);
        if (parsed) colIdx = parsed.col;
      }
      fallbackColIdx = colIdx + 1;

      const type = getAttr(cAttrs, 't');
      let value = '';

      if (type === 'inlineStr') {
        let tPos = cTagEnd + 1;
        let txt = '';
        while (tPos < cClose) {
          const tStart = sheetXml.indexOf('<t', tPos);
          if (tStart < 0 || tStart >= cClose) break;
          const tEnd = sheetXml.indexOf('>', tStart + 2);
          if (tEnd < 0 || tEnd >= cClose) break;
          if (sheetXml[tEnd - 1] === '/') {
            tPos = tEnd + 1;
            continue;
          }
          const tClose = sheetXml.indexOf('</t>', tEnd + 1);
          if (tClose < 0 || tClose > cClose) break;
          txt += decodeXmlEntities(sheetXml.slice(tEnd + 1, tClose));
          tPos = tClose + 4;
        }
        value = txt;
      } else {
        let vPos = cTagEnd + 1;
        let vStart = -1;
        while (vPos < cClose) {
          const idx = sheetXml.indexOf('<v', vPos);
          if (idx < 0 || idx >= cClose) break;
          const after = sheetXml[idx + 2];
          if (after === '>' || after === ' ' || after === '/') {
            vStart = idx;
            break;
          }
          vPos = idx + 2;
        }
        if (vStart < 0) continue;
        const vEnd = sheetXml.indexOf('>', vStart + 2);
        if (vEnd < 0 || vEnd >= cClose || sheetXml[vEnd - 1] === '/') continue;
        const vClose = sheetXml.indexOf('</v>', vEnd + 1);
        if (vClose < 0 || vClose > cClose) continue;
        const rawVal = sheetXml.slice(vEnd + 1, vClose);
        if (rawVal === '') continue;

        if (type === 's') {
          const idx = parseInt(rawVal, 10);
          value = sharedStrings[idx] ?? '';
        } else if (type === 'str') {
          value = decodeXmlEntities(rawVal);
        } else if (type === 'b') {
          value = rawVal === '1' || rawVal === 'true';
        } else if (type === 'e') {
          value = '';
        } else {
          const num = Number(rawVal);
          value = Number.isNaN(num) ? decodeXmlEntities(rawVal) : num;
        }
      }

      if (value === '' || value === null || value === undefined) continue;
      if (!rowArr) {
        rowArr = [];
        rowsMap.set(rowIdx, rowArr);
      }
      rowArr[colIdx] = value;
      if (rowIdx > maxRow) maxRow = rowIdx;
      if (colIdx > maxCol) maxCol = colIdx;
    }
  }

  if (maxRow < 0) return [];
  const matrix = new Array(maxRow + 1);
  for (let r = 0; r <= maxRow; r += 1) {
    const src = rowsMap.get(r);
    const outRow = new Array(maxCol + 1).fill('');
    if (src) {
      for (let c = 0; c <= maxCol; c += 1) {
        if (src[c] !== undefined) outRow[c] = src[c];
      }
    }
    matrix[r] = outRow;
  }
  return matrix;
}

/**
 * Fast lazy-loading OOXML (.xlsx) workbook reader.
 * Returns { sheetNames: string[], getSheetMatrix(name): any[][] } or null if not an OOXML zip.
 */
export function openFastXlsxWorkbook(buffer) {
  const zip = indexZipEntries(buffer);
  if (!zip) return null;

  const wbXml = zip.readEntryUtf8('xl/workbook.xml');
  if (!wbXml) return null;

  const relsXml = zip.readEntryUtf8('xl/_rels/workbook.xml.rels') || '';
  const relMap = new Map();
  const relRe = /<Relationship\b([^>]*?)\/?>/g;
  let relM;
  while ((relM = relRe.exec(relsXml)) !== null) {
    const id = getAttr(relM[1], 'Id');
    const target = getAttr(relM[1], 'Target');
    if (id && target) {
      const normalized = target.startsWith('/')
        ? target.slice(1)
        : target.startsWith('xl/')
          ? target
          : `xl/${target.replace(/^\.\//, '')}`;
      relMap.set(id, normalized);
    }
  }

  const sheetNames = [];
  const sheetTargetByName = new Map();
  const sheetRe = /<sheet\b([^>]*?)\/?>/g;
  let sm;
  while ((sm = sheetRe.exec(wbXml)) !== null) {
    const name = getAttr(sm[1], 'name');
    const rId = getAttr(sm[1], 'r:id');
    const target = relMap.get(rId);
    if (name && target) {
      sheetNames.push(name);
      sheetTargetByName.set(name, target);
    }
  }
  if (!sheetNames.length) return null;

  let sharedStringsCache = null;
  const getSharedStrings = () => {
    if (sharedStringsCache === null) {
      sharedStringsCache = parseSharedStrings(zip.readEntryUtf8('xl/sharedStrings.xml'));
    }
    return sharedStringsCache;
  };

  const matrixCache = new Map();
  const getSheetMatrix = (name) => {
    if (!sheetTargetByName.has(name)) return null;
    if (!matrixCache.has(name)) {
      const sheetXml = zip.readEntryUtf8(sheetTargetByName.get(name));
      matrixCache.set(name, parseWorksheetMatrix(sheetXml, getSharedStrings()));
    }
    return matrixCache.get(name);
  };

  return { sheetNames, getSheetMatrix };
}
