'use client';

import { Printer } from 'lucide-react';
import { printCurrentPage } from '../lib/print';

export function PrintPageButton({ label = 'In trang / Lưu PDF', docTitle = 'Happy Days', className = 'btn btn-sm no-print' }) {
  return (
    <button type="button" className={className} onClick={() => printCurrentPage(docTitle)}>
      <Printer size={15} /> {label}
    </button>
  );
}
