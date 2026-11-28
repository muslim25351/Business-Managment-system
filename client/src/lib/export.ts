import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

type Cell = string | number | null | undefined;

export function downloadCsv(filename: string, headers: string[], rows: Cell[][]) {
  const esc = (v: Cell) => {
    const s = v == null ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [headers, ...rows].map((r) => r.map(esc).join(',')).join('\r\n');
  const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

export interface PdfSection {
  title: string;
  head: string[];
  body: Cell[][];
  /** column indexes to right-align */
  numeric?: number[];
}

/** Builds a multi-section tabular PDF report. */
export function downloadPdfReport(opts: {
  filename: string;
  title: string;
  subtitle?: string;
  shopName: string;
  summary?: [string, string][];
  sections: PdfSection[];
}) {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text(opts.shopName, 40, 48);
  doc.setFontSize(12);
  doc.text(opts.title, 40, 68);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(100);
  if (opts.subtitle) doc.text(opts.subtitle, 40, 84);
  doc.text(`Generated ${new Date().toLocaleString()}`, pageWidth - 40, 48, { align: 'right' });
  doc.setTextColor(0);

  let y = 100;
  if (opts.summary?.length) {
    autoTable(doc, {
      startY: y,
      body: opts.summary,
      theme: 'plain',
      styles: { fontSize: 10, cellPadding: 3 },
      columnStyles: { 0: { fontStyle: 'bold', cellWidth: 180 }, 1: { halign: 'right' } },
      tableWidth: 360,
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 20;
  }

  for (const s of opts.sections) {
    if (!s.body.length) continue;
    if (y > doc.internal.pageSize.getHeight() - 120) {
      doc.addPage();
      y = 48;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text(s.title, 40, y);
    autoTable(doc, {
      startY: y + 8,
      head: [s.head],
      body: s.body.map((r) => r.map((c) => (c == null ? '' : String(c)))),
      styles: { fontSize: 9, cellPadding: 4 },
      headStyles: { fillColor: [111, 70, 42] },
      columnStyles: Object.fromEntries((s.numeric ?? []).map((i) => [i, { halign: 'right' as const }])),
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 24;
  }
  doc.save(opts.filename);
}
