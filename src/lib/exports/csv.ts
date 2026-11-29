function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  const str = String(value ?? '');
  // Guard against spreadsheet formula injection
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export interface CsvAttendanceRow {
  employeeCode: string;
  employeeName: string;
  department: string;
  dateKey: string;
  dayStatus: string;
  punches: number;
  workedHours: string;
  unavailableHours: string;
  missingPunchFlag: boolean;
  correctionNote: string;
}

export function generateAttendanceCsv(rows: CsvAttendanceRow[]): string {
  const headers = [
    'Employee Code',
    'Employee Name',
    'Department',
    'Date',
    'Day Status',
    'Punches',
    'Worked Hours',
    'Unavailable Hours',
    'Missing Punch Flag',
    'Correction Note',
  ];

  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) =>
      [
        r.employeeCode,
        r.employeeName,
        r.department,
        r.dateKey,
        r.dayStatus,
        r.punches,
        r.workedHours,
        r.unavailableHours,
        r.missingPunchFlag ? 'YES' : 'NO',
        r.correctionNote,
      ]
        .map(escapeCsvCell)
        .join(',')
    ),
  ];

  // UTF-8 BOM for Excel compatibility
  return '\uFEFF' + lines.join('\r\n');
}
