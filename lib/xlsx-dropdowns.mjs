// Lightweight pure-JS OOXML (.xlsx) Styling, Merges, Row Heights & DataValidation (dropdown) enhancer.
// Works identically in Node.js and Cloudflare Workers (with nodejs_compat) without external dependencies.

import { deflateRawSync, inflateRawSync } from 'node:zlib';

const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i += 1) {
  let c = i;
  for (let k = 0; k < 8; k += 1) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[i] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function readZipEntries(zipBuf) {
  const buf = Buffer.isBuffer(zipBuf) ? zipBuf : Buffer.from(zipBuf);
  let eocdOffset = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i -= 1) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) throw new Error('Invalid ZIP/XLSX buffer: EOCD not found');

  const totalEntries = buf.readUInt16LE(eocdOffset + 10);
  const cdOffset = buf.readUInt32LE(eocdOffset + 16);

  const entries = [];
  let pos = cdOffset;
  for (let i = 0; i < totalEntries; i += 1) {
    if (buf.readUInt32LE(pos) !== 0x02014b50) {
      throw new Error('Invalid ZIP/XLSX central directory header');
    }
    const versionMadeBy = buf.readUInt16LE(pos + 4);
    const versionNeeded = buf.readUInt16LE(pos + 6);
    const flags = buf.readUInt16LE(pos + 8);
    const method = buf.readUInt16LE(pos + 10);
    const modTime = buf.readUInt16LE(pos + 12);
    const modDate = buf.readUInt16LE(pos + 14);
    const crc = buf.readUInt32LE(pos + 16);
    const compSize = buf.readUInt32LE(pos + 20);
    const uncompSize = buf.readUInt32LE(pos + 24);
    const nameLen = buf.readUInt16LE(pos + 28);
    const extraLen = buf.readUInt16LE(pos + 30);
    const commentLen = buf.readUInt16LE(pos + 32);
    const extAttrs = buf.readUInt32LE(pos + 38);
    const localHeaderOffset = buf.readUInt32LE(pos + 42);
    const name = buf.subarray(pos + 46, pos + 46 + nameLen).toString('utf8');

    const localNameLen = buf.readUInt16LE(localHeaderOffset + 26);
    const localExtraLen = buf.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const rawCompressed = buf.subarray(dataStart, dataStart + compSize);

    let data;
    if (method === 0) {
      data = Buffer.from(rawCompressed);
    } else if (method === 8) {
      data = inflateRawSync(rawCompressed);
    } else {
      throw new Error(`Unsupported ZIP compression method ${method} for ${name}`);
    }

    entries.push({
      name,
      versionMadeBy,
      versionNeeded,
      flags: flags & ~0x0008,
      method,
      modTime,
      modDate,
      crc,
      uncompSize,
      extAttrs,
      data,
    });

    pos += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

function writeZipEntries(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8');
    const uncompressed = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(entry.data);
    const crc = crc32(uncompressed);
    const method = entry.method === 0 ? 0 : 8;
    const compressed = method === 8 ? deflateRawSync(uncompressed) : uncompressed;

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(entry.flags || 0, 6);
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt16LE(entry.modTime || 0, 10);
    localHeader.writeUInt16LE(entry.modDate || 0, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(uncompressed.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, compressed);

    const cdHeader = Buffer.alloc(46);
    cdHeader.writeUInt32LE(0x02014b50, 0);
    cdHeader.writeUInt16LE(entry.versionMadeBy || 20, 4);
    cdHeader.writeUInt16LE(20, 6);
    cdHeader.writeUInt16LE(entry.flags || 0, 8);
    cdHeader.writeUInt16LE(method, 10);
    cdHeader.writeUInt16LE(entry.modTime || 0, 12);
    cdHeader.writeUInt16LE(entry.modDate || 0, 14);
    cdHeader.writeUInt32LE(crc, 16);
    cdHeader.writeUInt32LE(compressed.length, 20);
    cdHeader.writeUInt32LE(uncompressed.length, 24);
    cdHeader.writeUInt16LE(nameBuf.length, 28);
    cdHeader.writeUInt16LE(0, 30);
    cdHeader.writeUInt16LE(0, 32);
    cdHeader.writeUInt16LE(0, 34);
    cdHeader.writeUInt16LE(0, 36);
    cdHeader.writeUInt32LE(entry.extAttrs || 0, 38);
    cdHeader.writeUInt32LE(offset, 42);

    centralParts.push(cdHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + compressed.length;
  }

  const cdBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, cdBuf, eocd]);
}

function escapeXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function colLettersToIndex(letters) {
  let n = 0;
  for (let i = 0; i < letters.length; i += 1) {
    n = n * 26 + (letters.charCodeAt(i) - 64);
  }
  return n; // 1-based: A=1, Z=26, AA=27
}

function indexToColLetters(idx) {
  let n = idx;
  let s = '';
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

// Style palette indices matching buildHappyDaysStylesXml()
export const XLSX_STYLES = {
  DEFAULT: 0,
  TITLE_BANNER: 1,       // Deep Navy #1E3A8A, white bold 14pt
  SUBTITLE_BAR: 2,       // Soft Indigo #EEF2FF, italic slate 10pt
  HEADER_INDIGO: 3,      // Royal Indigo #2D4FE0, white bold 10pt, center wrap
  HEADER_TEAL: 4,        // Emerald Teal #0F766E, white bold 10pt (Dropdown inputs!)
  HEADER_AMBER: 5,       // Warm Amber #B45309, white bold 10pt (Auto-formula cols!)
  BODY_LEFT: 6,          // White bg, thin border, left
  BODY_CENTER: 7,        // White bg, thin border, center
  BODY_MONEY: 8,         // White bg, thin border, right #,##0 "đ"
  BODY_BOLD_LEFT: 9,     // White bg, thin border, bold left
  ZEBRA_LEFT: 10,        // Slate #F8FAFC bg, thin border, left
  ZEBRA_CENTER: 11,      // Slate #F8FAFC bg, thin border, center
  ZEBRA_MONEY: 12,       // Slate #F8FAFC bg, thin border, right #,##0 "đ"
  ZEBRA_BOLD_LEFT: 13,   // Slate #F8FAFC bg, thin border, bold left
  INPUT_LEFT: 14,        // Soft Ice Blue #EFF6FF (dropdown cell), left
  INPUT_CENTER: 15,      // Soft Ice Blue #EFF6FF (dropdown cell), center
  INPUT_BOLD_CENTER: 16, // Soft Ice Blue #EFF6FF, bold teal center
  AUTO_CENTER: 17,       // Soft Cream #FEFCE8 (auto-formula cell), bold center
  AUTO_BOLD_LEFT: 18,    // Soft Cream #FEFCE8 (auto course name), bold navy left
  AUTO_MONEY: 19,        // Soft Cream #FEFCE8, right #,##0 "đ"
  AUTO_MONEY_BOLD: 20,   // Soft Mint #ECFDF5, bold navy right #,##0 "đ" (MỨC HP!)
  TEXT_PHONE: 21,        // White bg, thin border, left text '@'
  ZEBRA_PHONE: 22,       // Slate #F8FAFC bg, thin border, left text '@'
};

export function buildHappyDaysStylesXml() {
  const solidFill = (rgb) =>
    `<fill><patternFill patternType="solid"><fgColor rgb="FF${rgb}"/><bgColor indexed="64"/></patternFill></fill>`;

  const fonts = [
    // 0: default body
    `<font><sz val="10"/><color rgb="FF0F172A"/><name val="Calibri"/></font>`,
    // 1: title banner white bold 14
    `<font><b/><sz val="14"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>`,
    // 2: subtitle italic slate 10
    `<font><i/><sz val="10"/><color rgb="FF334155"/><name val="Calibri"/></font>`,
    // 3: header white bold 10
    `<font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>`,
    // 4: bold dark body
    `<font><b/><sz val="10"/><color rgb="FF0F172A"/><name val="Calibri"/></font>`,
    // 5: bold navy accent
    `<font><b/><sz val="10"/><color rgb="FF1E3A8A"/><name val="Calibri"/></font>`,
    // 6: bold teal accent
    `<font><b/><sz val="10"/><color rgb="FF0F766E"/><name val="Calibri"/></font>`,
  ];

  // Fill 0 (none) & Fill 1 (gray125) are mandatory per ECMA-376
  const fills = [
    `<fill><patternFill patternType="none"/></fill>`,
    `<fill><patternFill patternType="gray125"/></fill>`,
    solidFill('1E3A8A'), // 2: Navy banner
    solidFill('EEF2FF'), // 3: Soft indigo subtitle
    solidFill('2D4FE0'), // 4: Royal indigo header
    solidFill('0F766E'), // 5: Teal dropdown header
    solidFill('B45309'), // 6: Amber auto-formula header
    solidFill('FFFFFF'), // 7: White
    solidFill('F8FAFC'), // 8: Zebra slate
    solidFill('EFF6FF'), // 9: Soft ice blue (dropdown cells)
    solidFill('FEFCE8'), // 10: Soft warm cream (auto-formula cells)
    solidFill('ECFDF5'), // 11: Soft mint green (auto tuition total)
  ];

  const borders = [
    `<border><left/><right/><top/><bottom/><diagonal/></border>`, // 0: none
    // 1: crisp slate thin grid border
    `<border><left style="thin"><color rgb="FFCBD5E1"/></left><right style="thin"><color rgb="FFCBD5E1"/></right><top style="thin"><color rgb="FFCBD5E1"/></top><bottom style="thin"><color rgb="FFCBD5E1"/></bottom><diagonal/></border>`,
    // 2: header border with stronger bottom line
    `<border><left style="thin"><color rgb="FF93C5FD"/></left><right style="thin"><color rgb="FF93C5FD"/></right><top style="thin"><color rgb="FF1E3A8A"/></top><bottom style="medium"><color rgb="FF1E3A8A"/></bottom><diagonal/></border>`,
  ];

  const xf = ({ numFmtId = 0, fontId = 0, fillId = 0, borderId = 0, h = 'left', v = 'center', wrap = true, indent = 0 }) => {
    const attrs = [
      `numFmtId="${numFmtId}"`,
      `fontId="${fontId}"`,
      `fillId="${fillId}"`,
      `borderId="${borderId}"`,
      'xfId="0"',
      numFmtId ? 'applyNumberFormat="1"' : '',
      fontId ? 'applyFont="1"' : '',
      fillId ? 'applyFill="1"' : '',
      borderId ? 'applyBorder="1"' : '',
      'applyAlignment="1"',
    ].filter(Boolean);
    const alignAttrs = [
      `horizontal="${h}"`,
      `vertical="${v}"`,
      wrap ? 'wrapText="1"' : '',
      indent ? `indent="${indent}"` : '',
    ].filter(Boolean);
    return `<xf ${attrs.join(' ')}><alignment ${alignAttrs.join(' ')}/></xf>`;
  };

  const cellXfs = [
    // 0: DEFAULT
    xf({ fontId: 0, fillId: 0, borderId: 0, wrap: false }),
    // 1: TITLE_BANNER
    xf({ fontId: 1, fillId: 2, borderId: 0, h: 'left', indent: 1, wrap: false }),
    // 2: SUBTITLE_BAR
    xf({ fontId: 2, fillId: 3, borderId: 1, h: 'left', indent: 1, wrap: true }),
    // 3: HEADER_INDIGO
    xf({ fontId: 3, fillId: 4, borderId: 2, h: 'center', wrap: true }),
    // 4: HEADER_TEAL
    xf({ fontId: 3, fillId: 5, borderId: 2, h: 'center', wrap: true }),
    // 5: HEADER_AMBER
    xf({ fontId: 3, fillId: 6, borderId: 2, h: 'center', wrap: true }),
    // 6: BODY_LEFT
    xf({ fontId: 0, fillId: 7, borderId: 1, h: 'left' }),
    // 7: BODY_CENTER
    xf({ fontId: 0, fillId: 7, borderId: 1, h: 'center' }),
    // 8: BODY_MONEY
    xf({ numFmtId: 164, fontId: 0, fillId: 7, borderId: 1, h: 'right', wrap: false }),
    // 9: BODY_BOLD_LEFT
    xf({ fontId: 4, fillId: 7, borderId: 1, h: 'left' }),
    // 10: ZEBRA_LEFT
    xf({ fontId: 0, fillId: 8, borderId: 1, h: 'left' }),
    // 11: ZEBRA_CENTER
    xf({ fontId: 0, fillId: 8, borderId: 1, h: 'center' }),
    // 12: ZEBRA_MONEY
    xf({ numFmtId: 164, fontId: 0, fillId: 8, borderId: 1, h: 'right', wrap: false }),
    // 13: ZEBRA_BOLD_LEFT
    xf({ fontId: 4, fillId: 8, borderId: 1, h: 'left' }),
    // 14: INPUT_LEFT
    xf({ fontId: 6, fillId: 9, borderId: 1, h: 'left' }),
    // 15: INPUT_CENTER
    xf({ fontId: 6, fillId: 9, borderId: 1, h: 'center' }),
    // 16: INPUT_BOLD_CENTER
    xf({ fontId: 6, fillId: 9, borderId: 1, h: 'center' }),
    // 17: AUTO_CENTER
    xf({ fontId: 5, fillId: 10, borderId: 1, h: 'center' }),
    // 18: AUTO_BOLD_LEFT
    xf({ fontId: 5, fillId: 10, borderId: 1, h: 'left' }),
    // 19: AUTO_MONEY
    xf({ numFmtId: 164, fontId: 0, fillId: 10, borderId: 1, h: 'right', wrap: false }),
    // 20: AUTO_MONEY_BOLD
    xf({ numFmtId: 164, fontId: 5, fillId: 11, borderId: 1, h: 'right', wrap: false }),
    // 21: TEXT_PHONE
    xf({ numFmtId: 49, fontId: 0, fillId: 7, borderId: 1, h: 'center', wrap: false }),
    // 22: ZEBRA_PHONE
    xf({ numFmtId: 49, fontId: 0, fillId: 8, borderId: 1, h: 'center', wrap: false }),
  ];

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0&quot; đ&quot;"/></numFmts>
<fonts count="${fonts.length}">${fonts.join('')}</fonts>
<fills count="${fills.length}">${fills.join('')}</fills>
<borders count="${borders.length}">${borders.join('')}</borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="${cellXfs.length}">${cellXfs.join('')}</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;
}

function buildDataValidationsXml(validations) {
  if (!validations || !validations.length) return '';
  const items = validations.map((v) => {
    const attrs = [
      'type="list"',
      'allowBlank="1"',
      'showInputMessage="1"',
      'showErrorMessage="1"',
      `sqref="${escapeXml(v.sqref)}"`,
    ];
    if (v.errorStyle) attrs.push(`errorStyle="${escapeXml(v.errorStyle)}"`);
    if (v.promptTitle) attrs.push(`promptTitle="${escapeXml(v.promptTitle)}"`);
    if (v.prompt) attrs.push(`prompt="${escapeXml(v.prompt)}"`);
    if (v.errorTitle) attrs.push(`errorTitle="${escapeXml(v.errorTitle)}"`);
    if (v.error) attrs.push(`error="${escapeXml(v.error)}"`);
    return `<dataValidation ${attrs.join(' ')}><formula1>${escapeXml(v.formula1)}</formula1></dataValidation>`;
  });
  return `<dataValidations count="${items.length}">${items.join('')}</dataValidations>`;
}

function applyStylesToWorksheetXml(xml, config) {
  const {
    validations = [],
    freeze = null,
    merges = [],
    rowHeights = null,      // (rowNum) => height | null
    cellStyle = null,       // (rowNum, colIdx, colLetters) => styleIdx | null
    ensureEmptyGrid = null, // { fromRow, toRow, fromCol, toCol } to ensure blank cells still get borders/fills
    landscape = true,
  } = config || {};

  // 1. Apply row heights & cell styles inside <sheetData>...</sheetData>
  if (rowHeights || cellStyle || ensureEmptyGrid) {
    xml = xml.replace(/<sheetData>([\s\S]*?)<\/sheetData>/, (_full, inner) => {
      // Parse existing rows by row number
      const rowMap = new Map();
      const rowRegex = /<row\b([^>]*)>([\s\S]*?)<\/row>/g;
      let m;
      while ((m = rowRegex.exec(inner)) !== null) {
        const attrs = m[1];
        const body = m[2];
        const rMatch = attrs.match(/\br="(\d+)"/);
        if (rMatch) {
          rowMap.set(Number(rMatch[1]), { attrs, body });
        }
      }

      const minRow = ensureEmptyGrid ? Math.min(ensureEmptyGrid.fromRow, ...rowMap.keys()) : Math.min(...rowMap.keys());
      const maxRow = ensureEmptyGrid ? Math.max(ensureEmptyGrid.toRow, ...rowMap.keys()) : Math.max(...rowMap.keys());
      const outRows = [];

      for (let r = minRow; r <= maxRow; r += 1) {
        const existing = rowMap.get(r);
        if (!existing && (!ensureEmptyGrid || r < ensureEmptyGrid.fromRow || r > ensureEmptyGrid.toRow)) {
          continue;
        }

        // Parse existing cells in this row
        const cellMap = new Map();
        if (existing) {
          const cellRegex = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
          let cm;
          while ((cm = cellRegex.exec(existing.body)) !== null) {
            const cAttrs = cm[1];
            const cInner = cm[2];
            const refMatch = cAttrs.match(/\br="([A-Z]+)\d+"/);
            if (refMatch) {
              const colIdx = colLettersToIndex(refMatch[1]);
              cellMap.set(colIdx, { cAttrs, cInner, colLetters: refMatch[1] });
            }
          }
        }

        // Ensure styled empty cells for banner / grid rows
        if (ensureEmptyGrid && r >= ensureEmptyGrid.fromRow && r <= ensureEmptyGrid.toRow) {
          for (let c = ensureEmptyGrid.fromCol; c <= ensureEmptyGrid.toCol; c += 1) {
            if (!cellMap.has(c)) {
              const colLetters = indexToColLetters(c);
              cellMap.set(c, { cAttrs: ` r="${colLetters}${r}"`, cInner: undefined, colLetters });
            }
          }
        }

        const sortedCols = Array.from(cellMap.keys()).sort((a, b) => a - b);
        const outCells = [];
        for (const cIdx of sortedCols) {
          const cell = cellMap.get(cIdx);
          let nextAttrs = cell.cAttrs;
          if (cellStyle) {
            const sIdx = cellStyle(r, cIdx, cell.colLetters);
            if (sIdx !== null && sIdx !== undefined) {
              if (/\bs="\d+"/.test(nextAttrs)) {
                nextAttrs = nextAttrs.replace(/\bs="\d+"/, `s="${sIdx}"`);
              } else {
                nextAttrs = `${nextAttrs} s="${sIdx}"`;
              }
            }
          }
          if (cell.cInner === undefined) {
            outCells.push(`<c${nextAttrs}/>`);
          } else {
            outCells.push(`<c${nextAttrs}>${cell.cInner}</c>`);
          }
        }

        let rowAttrs = existing ? existing.attrs : ` r="${r}"`;
        const ht = rowHeights ? rowHeights(r) : null;
        if (ht) {
          rowAttrs = rowAttrs.replace(/\s+ht="[^"]*"/g, '').replace(/\s+customHeight="[^"]*"/g, '');
          rowAttrs = `${rowAttrs} ht="${ht}" customHeight="1"`;
        }
        outRows.push(`<row${rowAttrs}>${outCells.join('')}</row>`);
      }

      return `<sheetData>${outRows.join('')}</sheetData>`;
    });
  }

  // 2. Freeze panes in <sheetViews>
  if (freeze && (freeze.ySplit || freeze.xSplit)) {
    const ySplit = freeze.ySplit || 0;
    const xSplit = freeze.xSplit || 0;
    const colLetter = indexToColLetters(xSplit + 1);
    const topLeft = `${colLetter}${ySplit + 1}`;
    const activePane = xSplit && ySplit ? 'bottomRight' : ySplit ? 'bottomLeft' : 'topRight';
    const paneXml = `<pane${xSplit ? ` xSplit="${xSplit}"` : ''}${ySplit ? ` ySplit="${ySplit}"` : ''} topLeftCell="${topLeft}" activePane="${activePane}" state="frozen"/>`;
    if (xml.includes('<sheetViews>')) {
      if (/<sheetView\b[^>]*\/>/.test(xml)) {
        xml = xml.replace(/<sheetView\b([^>]*)\/>/, `<sheetView$1>${paneXml}</sheetView>`);
      } else {
        xml = xml.replace(/<sheetView\b([^>]*)>[\s\S]*?<\/sheetView>/, `<sheetView$1>${paneXml}</sheetView>`);
      }
    } else {
      const svXml = `<sheetViews><sheetView tabSelected="0" workbookViewId="0">${paneXml}</sheetView></sheetViews>`;
      const svAnchor = /<(?:sheetFormatPr|cols|sheetData)\b/;
      const svm = xml.match(svAnchor);
      if (svm && svm.index !== undefined) {
        xml = xml.slice(0, svm.index) + svXml + xml.slice(svm.index);
      } else {
        xml = xml.replace('<sheetData>', `${svXml}<sheetData>`);
      }
    }
  }

  // 3. Merge cells (strict ECMA-376 CT_Worksheet order: after customSheetViews/autoFilter, before phoneticPr/conditionalFormatting/dataValidations/ignoredErrors)
  if (merges.length) {
    xml = xml.replace(/<mergeCells\b[^>]*>[\s\S]*?<\/mergeCells>/g, '');
    const mergeXml = `<mergeCells count="${merges.length}">${merges.map((ref) => `<mergeCell ref="${escapeXml(ref)}"/>`).join('')}</mergeCells>`;
    const mergeAnchor = /<(?:phoneticPr|conditionalFormatting|dataValidations|hyperlinks|printOptions|pageMargins|pageSetup|headerFooter|rowBreaks|colBreaks|customProperties|cellWatches|ignoredErrors|smartTags|drawing|legacyDrawing|extLst)\b|<\/worksheet>/;
    const mm = xml.match(mergeAnchor);
    if (mm && mm.index !== undefined) {
      xml = xml.slice(0, mm.index) + mergeXml + xml.slice(mm.index);
    } else {
      xml = xml.replace('</worksheet>', `${mergeXml}</worksheet>`);
    }
  }

  // 4. Data validations (dropdowns — after mergeCells/conditionalFormatting, before hyperlinks/printOptions/pageMargins/pageSetup/ignoredErrors)
  if (validations.length) {
    xml = xml.replace(/<dataValidations\b[^>]*>[\s\S]*?<\/dataValidations>/g, '');
    const dvXml = buildDataValidationsXml(validations);
    const dvAnchor = /<(?:hyperlinks|printOptions|pageMargins|pageSetup|headerFooter|rowBreaks|colBreaks|customProperties|cellWatches|ignoredErrors|smartTags|drawing|legacyDrawing|extLst)\b|<\/worksheet>/;
    const dm = xml.match(dvAnchor);
    if (dm && dm.index !== undefined) {
      xml = xml.slice(0, dm.index) + dvXml + xml.slice(dm.index);
    } else {
      xml = xml.replace('</worksheet>', `${dvXml}</worksheet>`);
    }
  }

  // 5. Landscape fit-to-1-page-wide print setup (strict ECMA-376: pageMargins -> pageSetup BEFORE headerFooter/ignoredErrors)
  if (landscape) {
    if (!xml.includes('<sheetPr>')) {
      xml = xml.replace(/<worksheet([^>]*)>/, `<worksheet$1><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>`);
    }
    if (!xml.includes('<pageMargins')) {
      const pmXml = `<pageMargins left="0.4" right="0.4" top="0.6" bottom="0.6" header="0.3" footer="0.3"/>`;
      const pmAnchor = /<(?:pageSetup|headerFooter|rowBreaks|colBreaks|customProperties|cellWatches|ignoredErrors|smartTags|drawing|legacyDrawing|extLst)\b|<\/worksheet>/;
      const m = xml.match(pmAnchor);
      if (m && m.index !== undefined) {
        xml = xml.slice(0, m.index) + pmXml + xml.slice(m.index);
      } else {
        xml = xml.replace('</worksheet>', `${pmXml}</worksheet>`);
      }
    }
    if (!xml.includes('<pageSetup')) {
      const psXml = `<pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/>`;
      const psAnchor = /<(?:headerFooter|rowBreaks|colBreaks|customProperties|cellWatches|ignoredErrors|smartTags|drawing|legacyDrawing|extLst)\b|<\/worksheet>/;
      const pm = xml.match(psAnchor);
      if (pm && pm.index !== undefined) {
        xml = xml.slice(0, pm.index) + psXml + xml.slice(pm.index);
      } else {
        xml = xml.replace('</worksheet>', `${psXml}</worksheet>`);
      }
    }
  }

  return xml;
}

/**
 * Enhances a SheetJS-generated .xlsx Buffer with full executive styling (colors, borders,
 * fonts, money formats, row heights, merges, freeze panes) and native Excel dropdowns.
 */
export function enhanceXlsxWorkbook(xlsxBuffer, sheetConfigs = {}, { applyThemeStyles = true } = {}) {
  const entries = readZipEntries(xlsxBuffer);

  if (applyThemeStyles) {
    const stylesXml = Buffer.from(buildHappyDaysStylesXml(), 'utf8');
    const existingStyles = entries.find((e) => e.name === 'xl/styles.xml');
    if (existingStyles) {
      existingStyles.data = stylesXml;
    } else {
      entries.push({
        name: 'xl/styles.xml',
        versionMadeBy: 20,
        versionNeeded: 20,
        flags: 0,
        method: 8,
        modTime: 0,
        modDate: 0,
        extAttrs: 0,
        data: stylesXml,
      });
    }
  }

  for (const entry of entries) {
    const cfg = sheetConfigs[entry.name];
    if (!cfg) continue;
    const updatedXml = applyStylesToWorksheetXml(entry.data.toString('utf8'), cfg);
    entry.data = Buffer.from(updatedXml, 'utf8');
  }

  return writeZipEntries(entries);
}

/**
 * Backwards-compatible wrapper for injecting dropdowns & freeze panes only.
 */
export function injectXlsxDropdowns(xlsxBuffer, sheetValidations = {}, sheetFreeze = {}) {
  const configs = {};
  const allSheets = new Set([...Object.keys(sheetValidations), ...Object.keys(sheetFreeze)]);
  for (const name of allSheets) {
    configs[name] = {
      validations: sheetValidations[name] || [],
      freeze: sheetFreeze[name] || null,
      landscape: false,
    };
  }
  return enhanceXlsxWorkbook(xlsxBuffer, configs, { applyThemeStyles: false });
}
