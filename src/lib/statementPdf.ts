import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  BillingCycleItem,
  CustomTypeItem,
  CycleEntryItem,
  TypeNature,
  UserPreferences,
  UserProfile,
} from '../shared/types';
import {
  formatCurrency,
  formatDisplayDate,
  formatTimestampInTimezone,
} from './formatters';

export type StatementPeriodPreset =
  | 'day'
  | 'week'
  | 'month'
  | 'quarter'
  | 'year'
  | 'custom';

export interface StatementLedgerLine {
  id: number;
  date: string;
  formattedDate: string;
  cycleTitle: string;
  name: string;
  note: string;
  categoryName: string;
  kind: TypeNature;
  signedAmount: number;
  amount: number;
  runningBalance: number;
}

export interface StatementCategorySummary {
  typeId: number;
  name: string;
  kind: TypeNature;
  count: number;
  amount: number;
  sharePct: number;
}

export interface StatementReportData {
  statementId: string;
  periodLabel: string;
  startDate: string;
  endDate: string;
  generatedAtText: string;
  timezone: string;
  country: string;
  accountHolder: string;
  accountEmail: string;
  currencyCode: string;
  totalIncome: number;
  totalExpenses: number;
  totalSavings: number;
  totalOutflow: number;
  netCashflow: number;
  savingsRatePct: number;
  transactionCount: number;
  coveredCycles: string[];
  categorySummaries: StatementCategorySummary[];
  lines: StatementLedgerLine[];
}

function addDaysToIso(iso: string, deltaDays: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + deltaDays));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function subtractMonthsStartIso(iso: string, monthsBack: number): string {
  const [y, m] = iso.split('-').map(Number);
  const total = y * 12 + ((m || 1) - 1) - monthsBack;
  const targetY = Math.floor(total / 12);
  const targetM = ((total % 12) + 12) % 12;
  return `${targetY}-${String(targetM + 1).padStart(2, '0')}-01`;
}

function getMonthEndIso(iso: string): string {
  const [y, m] = iso.split('-').map(Number);
  const lastDay = new Date(Date.UTC(y, m || 1, 0)).getUTCDate();
  return `${y}-${String(m || 1).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
}

export function resolveStatementRange(
  preset: StatementPeriodPreset,
  todayIso: string,
  customStart?: string,
  customEnd?: string,
): { startDate: string; endDate: string; label: string } {
  const safeToday = /^\d{4}-\d{2}-\d{2}$/.test(todayIso)
    ? todayIso
    : new Date().toISOString().slice(0, 10);

  switch (preset) {
    case 'day':
      return {
        startDate: safeToday,
        endDate: safeToday,
        label: 'Daily Statement',
      };
    case 'week':
      return {
        startDate: addDaysToIso(safeToday, -6),
        endDate: safeToday,
        label: '7-Day Weekly Statement',
      };
    case 'month':
      return {
        startDate: `${safeToday.slice(0, 7)}-01`,
        endDate: getMonthEndIso(safeToday),
        label: 'Monthly Statement',
      };
    case 'quarter':
      return {
        startDate: subtractMonthsStartIso(safeToday, 2),
        endDate: getMonthEndIso(safeToday),
        label: '3-Month Quarterly Statement',
      };
    case 'year':
      return {
        startDate: `${safeToday.slice(0, 4)}-01-01`,
        endDate: `${safeToday.slice(0, 4)}-12-31`,
        label: 'Annual Financial Statement',
      };
    case 'custom': {
      const s =
        customStart && /^\d{4}-\d{2}-\d{2}$/.test(customStart)
          ? customStart
          : `${safeToday.slice(0, 7)}-01`;
      const e =
        customEnd && /^\d{4}-\d{2}-\d{2}$/.test(customEnd)
          ? customEnd
          : safeToday;
      return s <= e
        ? { startDate: s, endDate: e, label: 'Custom Period Statement' }
        : { startDate: e, endDate: s, label: 'Custom Period Statement' };
    }
  }
}

export function buildStatementReport(params: {
  entries: CycleEntryItem[];
  cycles: BillingCycleItem[];
  types: CustomTypeItem[];
  preferences: UserPreferences;
  user: Pick<UserProfile, 'name' | 'email'>;
  startDate: string;
  endDate: string;
  periodLabel: string;
}): StatementReportData {
  const {
    entries,
    cycles,
    types,
    preferences,
    user,
    startDate,
    endDate,
    periodLabel,
  } = params;

  const typeMap = new Map(types.map((t) => [t.id, t]));
  const cycleMap = new Map(cycles.map((c) => [c.id, c]));

  const filtered = entries
    .filter((e) => e.date >= startDate && e.date <= endDate)
    .sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);

  let totalIncome = 0;
  let totalExpenses = 0;
  let totalSavings = 0;
  let runningBalance = 0;

  const cycleTitlesSet = new Set<string>();
  const catAccum = new Map<number, { name: string; kind: TypeNature; count: number; amount: number }>();

  const lines: StatementLedgerLine[] = filtered.map((e) => {
    const t = typeMap.get(e.typeId);
    const c = cycleMap.get(e.cycleId);
    const cycleTitle = c?.title || `Cycle #${e.cycleId}`;
    cycleTitlesSet.add(cycleTitle);

    const signedAmount = e.entryKind === 'INCOME' ? e.value : -e.value;
    runningBalance = Math.round((runningBalance + signedAmount) * 100) / 100;

    if (e.entryKind === 'INCOME') {
      totalIncome += e.value;
    } else if (e.entryKind === 'SAVINGS') {
      totalSavings += e.value;
    } else {
      totalExpenses += e.value;
    }

    const existingCat = catAccum.get(e.typeId) || {
      name: t?.name || 'Other',
      kind: e.entryKind,
      count: 0,
      amount: 0,
    };
    existingCat.count += 1;
    existingCat.amount += e.value;
    catAccum.set(e.typeId, existingCat);

    return {
      id: e.id,
      date: e.date,
      formattedDate: formatDisplayDate(e.date, preferences.dateFormat),
      cycleTitle,
      name: e.name,
      note: e.note || '',
      categoryName: t?.name || 'Other',
      kind: e.entryKind,
      signedAmount,
      amount: e.value,
      runningBalance,
    };
  });

  const round2 = (n: number) => Math.round(n * 100) / 100;
  totalIncome = round2(totalIncome);
  totalExpenses = round2(totalExpenses);
  totalSavings = round2(totalSavings);
  const totalOutflow = round2(totalExpenses + totalSavings);
  const netCashflow = round2(totalIncome - totalOutflow);
  const savingsRatePct =
    totalIncome > 0 ? Math.round((totalSavings / totalIncome) * 1000) / 10 : 0;

  const categorySummaries: StatementCategorySummary[] = Array.from(catAccum.entries())
    .map(([typeId, info]) => {
      const denom = info.kind === 'INCOME' ? totalIncome : totalOutflow;
      return {
        typeId,
        name: info.name,
        kind: info.kind,
        count: info.count,
        amount: round2(info.amount),
        sharePct: denom > 0 ? Math.round((info.amount / denom) * 1000) / 10 : 0,
      };
    })
    .sort((a, b) => {
      if (a.kind !== b.kind) {
        const rank = (k: TypeNature) => (k === 'INCOME' ? 0 : k === 'SAVINGS' ? 1 : 2);
        return rank(a.kind) - rank(b.kind);
      }
      return b.amount - a.amount;
    });

  const now = new Date();
  const compactDate = startDate.replace(/-/g, '') + '-' + endDate.replace(/-/g, '');
  const hashNum = Math.abs(
    filtered.reduce((acc, row) => acc + row.id * 31 + Math.round(row.value), 104729),
  )
    .toString(36)
    .toUpperCase()
    .slice(0, 5);

  return {
    statementId: `FP-${compactDate}-${hashNum}`,
    periodLabel,
    startDate,
    endDate,
    generatedAtText: formatTimestampInTimezone(now, preferences.timezone),
    timezone: preferences.timezone || 'Asia/Colombo',
    country: preferences.country || 'Sri Lanka',
    accountHolder: user.name?.trim() || user.email?.split('@')[0] || 'Account Holder',
    accountEmail: user.email || '',
    currencyCode: preferences.currencyCode || 'LKR',
    totalIncome,
    totalExpenses,
    totalSavings,
    totalOutflow,
    netCashflow,
    savingsRatePct,
    transactionCount: lines.length,
    coveredCycles: Array.from(cycleTitlesSet),
    categorySummaries,
    lines,
  };
}

export function downloadStatementPdf(
  report: StatementReportData,
  preferences: UserPreferences,
): void {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 14;

  // Top Header Strip
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 32, 'F');

  // Emerald Accent Bar
  doc.setFillColor(16, 185, 129);
  doc.rect(0, 32, pageWidth, 1.4, 'F');

  doc.setTextColor(16, 185, 129);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text('FinPulse', marginX, 13);

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(11);
  doc.text('OFFICIAL FINANCIAL & CASHFLOW STATEMENT', marginX, 20);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(203, 213, 225);
  doc.text(`Statement Ref: ${report.statementId}`, pageWidth - marginX, 12, {
    align: 'right',
  });
  doc.text(`Issued: ${report.generatedAtText}`, pageWidth - marginX, 17.5, {
    align: 'right',
  });
  doc.text(`Timezone: ${report.timezone}`, pageWidth - marginX, 23, {
    align: 'right',
  });

  // Account & Period Metadata Box
  let curY = 40;
  doc.setDrawColor(226, 232, 240);
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(marginX, curY, pageWidth - marginX * 2, 24, 2, 2, 'FD');

  doc.setTextColor(100, 116, 139);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.text('ACCOUNT HOLDER', marginX + 4, curY + 5.5);
  doc.text('STATEMENT PERIOD', marginX + 74, curY + 5.5);
  doc.text('REGION & CURRENCY', marginX + 136, curY + 5.5);

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text(report.accountHolder.slice(0, 32), marginX + 4, curY + 11.5);
  doc.text(report.periodLabel.slice(0, 28), marginX + 74, curY + 11.5);
  doc.text(`${report.country} · ${report.currencyCode}`, marginX + 136, curY + 11.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text(report.accountEmail.slice(0, 38), marginX + 4, curY + 17.5);
  doc.text(
    `${formatDisplayDate(report.startDate, preferences.dateFormat)} to ${formatDisplayDate(
      report.endDate,
      preferences.dateFormat,
    )}`,
    marginX + 74,
    curY + 17.5,
  );
  doc.text(`${report.transactionCount} Verified Transactions`, marginX + 136, curY + 17.5);

  // Executive Summary Cards (4 boxes)
  curY += 29;
  const boxGap = 3;
  const boxWidth = (pageWidth - marginX * 2 - boxGap * 3) / 4;
  const summaryBoxes = [
    {
      label: 'TOTAL CREDITS (INCOME)',
      value: formatCurrency(report.totalIncome, preferences),
      color: [5, 150, 105] as [number, number, number],
    },
    {
      label: 'TOTAL DEBITS (EXPENSES)',
      value: formatCurrency(report.totalExpenses, preferences),
      color: [220, 38, 38] as [number, number, number],
    },
    {
      label: 'TOTAL SAVINGS',
      value: formatCurrency(report.totalSavings, preferences),
      color: [37, 99, 235] as [number, number, number],
    },
    {
      label: 'NET CASHFLOW BALANCE',
      value: formatCurrency(report.netCashflow, preferences),
      color:
        report.netCashflow >= 0
          ? ([15, 23, 42] as [number, number, number])
          : ([220, 38, 38] as [number, number, number]),
    },
  ];

  summaryBoxes.forEach((box, idx) => {
    const x = marginX + idx * (boxWidth + boxGap);
    doc.setDrawColor(226, 232, 240);
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(x, curY, boxWidth, 16, 1.5, 1.5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(100, 116, 139);
    doc.text(box.label, x + 3, curY + 5.2);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(box.color[0], box.color[1], box.color[2]);
    doc.text(box.value, x + 3, curY + 12.2);
  });

  curY += 22;

  // Category Breakdown Table
  if (report.categorySummaries.length > 0) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text('CATEGORY SUMMARY BREAKDOWN', marginX, curY);
    curY += 2.5;

    autoTable(doc, {
      startY: curY,
      margin: { left: marginX, right: marginX },
      head: [['Category', 'Nature', 'Entries', 'Total Amount', 'Share %']],
      body: report.categorySummaries.map((c) => [
        c.name,
        c.kind,
        String(c.count),
        formatCurrency(c.amount, preferences),
        `${c.sharePct}%`,
      ]),
      theme: 'grid',
      headStyles: {
        fillColor: [241, 245, 249],
        textColor: [30, 41, 59],
        fontSize: 7.5,
        fontStyle: 'bold',
      },
      styles: {
        fontSize: 7.5,
        cellPadding: 2,
        textColor: [30, 41, 59],
      },
      columnStyles: {
        2: { halign: 'right' },
        3: { halign: 'right' },
        4: { halign: 'right' },
      },
    });

    const lastY =
      (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ??
      curY + 20;
    curY = lastY + 8;
  }

  // Itemized Statement Ledger Table
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text('ITEMIZED TRANSACTION STATEMENT', marginX, curY);
  curY += 2.5;

  autoTable(doc, {
    startY: curY,
    margin: { left: marginX, right: marginX, bottom: 24 },
    head: [['Date', 'Particulars / Description', 'Category', 'Type', 'Amount', 'Running Balance']],
    body:
      report.lines.length > 0
        ? report.lines.map((line) => [
            line.formattedDate,
            line.note ? `${line.name}\n(${line.note})` : line.name,
            line.categoryName,
            line.kind,
            `${line.signedAmount >= 0 ? '+' : '-'}${formatCurrency(
              Math.abs(line.signedAmount),
              preferences,
            )}`,
            formatCurrency(line.runningBalance, preferences),
          ])
        : [['—', 'No transactions recorded in selected period', '—', '—', '—', '—']],
    theme: 'striped',
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontSize: 7.5,
      fontStyle: 'bold',
    },
    styles: {
      fontSize: 7.5,
      cellPadding: 2.2,
      textColor: [30, 41, 59],
      overflow: 'linebreak',
    },
    columnStyles: {
      0: { cellWidth: 24 },
      2: { cellWidth: 30 },
      3: { cellWidth: 18 },
      4: { halign: 'right', cellWidth: 28 },
      5: { halign: 'right', cellWidth: 30 },
    },
  });

  // Verification Attestation Block after table
  const finalY =
    (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ??
    curY + 25;
  if (finalY + 22 < pageHeight - 18) {
    doc.setDrawColor(203, 213, 225);
    doc.setFillColor(248, 250, 252);
    doc.roundedRect(marginX, finalY + 6, pageWidth - marginX * 2, 14, 1.5, 1.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(15, 23, 42);
    doc.text('STATEMENT VERIFICATION', marginX + 4, finalY + 11.2);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(71, 85, 105);
    doc.text(
      `This official financial statement (${report.statementId}) reflects recorded ledger entries from ${report.startDate} to ${report.endDate} (${report.timezone}).`,
      marginX + 4,
      finalY + 16.2,
    );
  }

  // Footer on every page ("Generated by FinPulse")
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.line(marginX, pageHeight - 13, pageWidth - marginX, pageHeight - 13);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(15, 23, 42);
    doc.text('Generated by FinPulse', marginX, pageHeight - 8);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Ref: ${report.statementId} · ${report.generatedAtText}`,
      pageWidth / 2,
      pageHeight - 8,
      { align: 'center' },
    );
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - marginX, pageHeight - 8, {
      align: 'right',
    });
  }

  const filename = `FinPulse-Statement-${report.startDate}-to-${report.endDate}.pdf`;
  doc.save(filename);
}

export function downloadStatementCsv(
  report: StatementReportData,
  preferences: UserPreferences,
): void {
  const esc = (val: string | number) => {
    let s = String(val ?? '');
    if (typeof val === 'string' && /^[=+\-@\t\r]/.test(s) && !/^-\d+(\.\d+)?$/.test(s)) {
      s = `'${s}`;
    }
    if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  };

  const rows: string[] = [
    ['Official FinPulse Financial Statement', report.statementId].map(esc).join(','),
    ['Account Holder', report.accountHolder, 'Email', report.accountEmail].map(esc).join(','),
    ['Period', `${report.startDate} to ${report.endDate}`, 'Timezone', report.timezone].map(esc).join(','),
    ['Currency', report.currencyCode, 'Generated At', report.generatedAtText].map(esc).join(','),
    '',
    ['Total Income', report.totalIncome, 'Total Expenses', report.totalExpenses, 'Total Savings', report.totalSavings, 'Net Cashflow', report.netCashflow].map(esc).join(','),
    '',
    ['Date', 'Pay Cycle', 'Description', 'Category', 'Type', 'Signed Amount', 'Running Balance', 'Note'].map(esc).join(','),
    ...report.lines.map((l) =>
      [
        l.date,
        l.cycleTitle,
        l.name,
        l.categoryName,
        l.kind,
        l.signedAmount.toFixed(preferences.decimalPlaces),
        l.runningBalance.toFixed(preferences.decimalPlaces),
        l.note,
      ]
        .map(esc)
        .join(','),
    ),
    '',
    ['Generated by FinPulse', report.generatedAtText].map(esc).join(','),
  ];

  const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `FinPulse-Statement-${report.startDate}-to-${report.endDate}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
