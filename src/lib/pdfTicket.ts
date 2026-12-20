import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  CalculatedResult,
  EntriesMap,
  MachineConfig,
  PalletType,
  ShiftType,
  calculateTypeTotal,
  createEmptyEntry,
  fmt,
} from './productionData';

function cleanPdfText(value: string): string {
  return value.replace(/[\u00a0\u202f]/g, ' ');
}

export function getTicketPdfFilename(
  machine: string,
  product: string,
  shift: ShiftType,
  activeTypes: readonly PalletType[]
): string {
  const safeName = [machine, product, shift, activeTypes.join('_')]
    .filter(Boolean)
    .join('_')
    .replace(/[^a-z0-9]+/gi, '_')
    .replace(/^_|_$/g, '');
  return `ticket_${safeName || 'production'}.pdf`;
}

/**
 * Generates a vector-sharp 100mm × 160mm portrait PDF ticket
 * with one dedicated page per selected pallet format (STANDARD / EURO),
 * including shift (Matin / Après-midi / Nuit) and operator traceability.
 */
export function buildTicketPdf(
  machine: string,
  product: string,
  shift: ShiftType,
  operator: string,
  config: MachineConfig,
  entries: EntriesMap,
  lines: CalculatedResult,
  dateLabel: string,
  activeTypes: readonly PalletType[]
): jsPDF {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [100, 160],
    compress: true,
  });

  const pageWidth = 100;
  const marginX = 4;
  const contentWidth = pageWidth - marginX * 2; // 92mm

  activeTypes.forEach((type, pageIdx) => {
    if (pageIdx > 0) {
      doc.addPage([100, 160], 'portrait');
    }

    const entry = entries[type] ?? createEmptyEntry();
    const totalUnits = calculateTypeTotal(config, type, entry);
    const items = lines[type] ?? [];

    let y = 8.5;

    // Header
    doc.setTextColor(0, 0, 0);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.text('PRODUCTION', pageWidth / 2, y, { align: 'center' });
    y += 4.8;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.8);
    const machineLine = cleanPdfText(
      product ? `${machine} — ${product}` : machine
    );
    doc.text(machineLine, pageWidth / 2, y, {
      align: 'center',
      maxWidth: contentWidth,
    });
    y += 5.2;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text(type.toUpperCase(), pageWidth / 2, y, { align: 'center' });
    y += 3.8;

    // Shift + Operator traceability line
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    const traceLine = cleanPdfText(
      `Poste : ${shift}   |   Opérateur : ${operator.trim() || '—'}`
    );
    doc.text(traceLine, pageWidth / 2, y, {
      align: 'center',
      maxWidth: contentWidth,
    });
    y += 2.6;

    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(0.35);
    doc.line(marginX, y, pageWidth - marginX, y);
    y += 3.2;

    // 2×2 Summary Metrics Grid
    const gap = 1.8;
    const boxW = (contentWidth - gap) / 2;
    const boxH = 10;
    const metrics: Array<{ label: string; value: string }> = [
      { label: 'Palettes', value: cleanPdfText(fmt(entry.pallets)) },
      { label: 'Perte', value: cleanPdfText(fmt(entry.perte)) },
      { label: 'Fraction', value: cleanPdfText(fmt(entry.fraction)) },
      { label: 'Total fabrication', value: cleanPdfText(fmt(totalUnits)) },
    ];

    doc.setDrawColor(110, 110, 110);
    doc.setLineWidth(0.25);

    metrics.forEach((metric, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const bx = marginX + col * (boxW + gap);
      const by = y + row * (boxH + gap);

      doc.rect(bx, by, boxW, boxH);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.8);
      doc.text(metric.label, bx + 2, by + 3.4);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.text(metric.value, bx + 2, by + 8);
    });

    y += boxH * 2 + gap + 4.8;

    // Table heading
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.8);
    doc.text('Consommation des matières', marginX, y);
    y += 1.8;

    // Exact material consumption table
    autoTable(doc, {
      startY: y,
      margin: { left: marginX, right: marginX, bottom: 8 },
      tableWidth: contentWidth,
      theme: 'grid',
      head: [
        ["Numéro d'article", "Nom d'article", 'Consommation', 'Unité'],
      ],
      body: items.map((item) => [
        cleanPdfText(item.code),
        cleanPdfText(item.name),
        cleanPdfText(fmt(item.qty, item.decimals)),
        cleanPdfText(item.unit),
      ]),
      styles: {
        font: 'helvetica',
        fontSize: 6.3,
        textColor: [0, 0, 0],
        lineColor: [119, 119, 119],
        lineWidth: 0.2,
        cellPadding: { top: 1.3, right: 0.9, bottom: 1.3, left: 0.9 },
        valign: 'top',
        overflow: 'linebreak',
      },
      headStyles: {
        fillColor: [242, 244, 247],
        textColor: [0, 0, 0],
        fontStyle: 'bold',
        fontSize: 5.9,
      },
      columnStyles: {
        0: { cellWidth: 19.5 },
        1: { cellWidth: 39.5 },
        2: { cellWidth: 20, halign: 'right' },
        3: { cellWidth: 13 },
      },
    });

    const finalY =
      (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable
        ?.finalY ?? y + 30;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.2);
    doc.setTextColor(60, 60, 60);
    doc.text(
      cleanPdfText(`Date : ${dateLabel}`),
      pageWidth - marginX,
      Math.min(finalY + 4, 155),
      { align: 'right' }
    );
  });

  return doc;
}

export function downloadTicketPdf(
  machine: string,
  product: string,
  shift: ShiftType,
  operator: string,
  config: MachineConfig,
  entries: EntriesMap,
  lines: CalculatedResult,
  dateLabel: string,
  activeTypes: readonly PalletType[]
): string {
  const doc = buildTicketPdf(
    machine,
    product,
    shift,
    operator,
    config,
    entries,
    lines,
    dateLabel,
    activeTypes
  );
  const filename = getTicketPdfFilename(machine, product, shift, activeTypes);
  doc.save(filename);
  return filename;
}

export function buildTicketPdfFile(
  machine: string,
  product: string,
  shift: ShiftType,
  operator: string,
  config: MachineConfig,
  entries: EntriesMap,
  lines: CalculatedResult,
  dateLabel: string,
  activeTypes: readonly PalletType[]
): File {
  const doc = buildTicketPdf(
    machine,
    product,
    shift,
    operator,
    config,
    entries,
    lines,
    dateLabel,
    activeTypes
  );
  const filename = getTicketPdfFilename(machine, product, shift, activeTypes);
  const blob = doc.output('blob');
  return new File([blob], filename, { type: 'application/pdf' });
}
