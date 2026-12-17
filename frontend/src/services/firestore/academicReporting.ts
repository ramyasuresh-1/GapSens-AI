export type AcademicExportValue = string | number;

export function formatAcademicPercentage(marksObtained: number, maxMarks: number): string {
  if (!Number.isFinite(marksObtained) || !Number.isFinite(maxMarks) || maxMarks <= 0) return "-";
  return `${((marksObtained / maxMarks) * 100).toFixed(2)}%`;
}

export function academicCsv(headers: string[], rows: AcademicExportValue[][]): string {
  const escape = (value: AcademicExportValue) => `"${String(value).replace(/"/g, '""')}"`;
  return [headers, ...rows].map((row) => row.map(escape).join(",")).join("\n");
}
