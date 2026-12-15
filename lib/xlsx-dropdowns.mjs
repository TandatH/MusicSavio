// Lightweight pure-JS OOXML (.xlsx) DataValidation (dropdown) injector.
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
  // Locate End of Central Directory (EOCD) signature 0x06054b50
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
      flags: flags & ~0x0008, // clear data descriptor bit since we write exact sizes/CRC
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
    // Note: in OOXML, omitting showDropDown displays the dropdown button in Excel.
    return `<dataValidation ${attrs.join(' ')}><formula1>${escapeXml(v.formula1)}</formula1></dataValidation>`;
  });
  return `<dataValidations count="${items.length}">${items.join('')}</dataValidations>`;
}

/**
 * Injects native Excel dropdown lists (<dataValidations>) and optional freeze-pane views
 * into a SheetJS-generated .xlsx Buffer.
 * @param {Buffer|Uint8Array} xlsxBuffer
 * @param {Record<string, Array<{ sqref: string, formula1: string, errorStyle?: string, promptTitle?: string, prompt?: string }>>} sheetValidations
 *   Keys are worksheet entry paths like 'xl/worksheets/sheet1.xml'.
 * @param {Record<string, { ySplit?: number, xSplit?: number }>} [sheetFreeze]
 */
export function injectXlsxDropdowns(xlsxBuffer, sheetValidations = {}, sheetFreeze = {}) {
  const entries = readZipEntries(xlsxBuffer);

  for (const entry of entries) {
    const validations = sheetValidations[entry.name];
    const freeze = sheetFreeze[entry.name];
    if (!validations && !freeze) continue;

    let xml = entry.data.toString('utf8');

    if (freeze && (freeze.ySplit || freeze.xSplit)) {
      const ySplit = freeze.ySplit || 0;
      const xSplit = freeze.xSplit || 0;
      const colLetter = String.fromCharCode(65 + xSplit);
      const topLeft = `${colLetter}${ySplit + 1}`;
      const paneXml = `<pane${xSplit ? ` xSplit="${xSplit}"` : ''}${ySplit ? ` ySplit="${ySplit}"` : ''} topLeftCell="${topLeft}" activePane="bottomLeft" state="frozen"/>`;
      if (xml.includes('<sheetViews>')) {
        xml = xml.replace(
          /<sheetView([^>]*)\/>/,
          `<sheetView$1>${paneXml}</sheetView>`
        );
      } else {
        xml = xml.replace(
          /<sheetData>/,
          `<sheetViews><sheetView workbookViewId="0">${paneXml}</sheetView></sheetViews><sheetData>`
        );
      }
    }

    if (validations && validations.length) {
      // Remove any existing <dataValidations> block before inserting
      xml = xml.replace(/<dataValidations\b[^>]*>[\s\S]*?<\/dataValidations>/g, '');
      const dvXml = buildDataValidationsXml(validations);

      // ECMA-376 strict element ordering: insert before first post-validation tag or </worksheet>
      const insertAnchor = /<(?:hyperlinks|printOptions|pageMargins|pageSetup|headerFooter|rowBreaks|colBreaks|customProperties|cellWatches|ignoredErrors|smartTags|drawing|legacyDrawing|extLst)\b|<\/worksheet>/;
      const match = xml.match(insertAnchor);
      if (match && match.index !== undefined) {
        xml = xml.slice(0, match.index) + dvXml + xml.slice(match.index);
      } else {
        xml = xml.replace('</worksheet>', `${dvXml}</worksheet>`);
      }
    }

    entry.data = Buffer.from(xml, 'utf8');
  }

  return writeZipEntries(entries);
}
