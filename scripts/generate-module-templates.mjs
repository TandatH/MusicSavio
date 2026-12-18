#!/usr/bin/env node
/**
 * Generates separated per-module Excel (.xlsx) import templates into excel-mau/
 * (each with Calendar Date Picker validation dd/mm/yyyy and Time Slot dropdowns).
 * Usage: node scripts/generate-module-templates.mjs
 */

import fs from 'node:fs';
import path from 'node:path';
import {
  EXCEL_IMPORT_MODULES,
  buildTemplateWorkbookBuffer,
  closeDb,
} from '../src/lib/center-service.mjs';

const outDir = path.resolve(process.cwd(), 'excel-mau');
fs.mkdirSync(outDir, { recursive: true });

try {
  const keys = ['students', 'courses', 'teachers', 'curriculums', 'holidays', 'leads'];
  for (const key of keys) {
    const meta = EXCEL_IMPORT_MODULES[key];
    const buf = await buildTemplateWorkbookBuffer(key);
    const outPath = path.join(outDir, meta.filename);
    fs.writeFileSync(outPath, buf);
    console.log(`Generated ${outPath} (${buf.length} bytes)`);
  }

  // Also refresh legacy multi-sheet template in root & excel-mau
  const allBuf = await buildTemplateWorkbookBuffer('all');
  fs.writeFileSync(path.resolve(process.cwd(), 'Mau-Import-Happy-Days.xlsx'), allBuf);
  fs.writeFileSync(path.join(outDir, 'Mau-Import-Happy-Day.xlsx'), allBuf);
  console.log(`Updated Mau-Import-Happy-Days.xlsx (${allBuf.length} bytes)`);
} finally {
  closeDb();
}
