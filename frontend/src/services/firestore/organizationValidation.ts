export function assertUnique(values: string[], candidate: string, message: string): void {
  if (values.some((value) => value.toLowerCase() === candidate.toLowerCase())) throw new Error(message);
}

export function assertBelongs(condition: boolean, message: string): void {
  if (!condition) throw new Error(message);
}

export function assertUniqueForYear(values: Array<{ name: string; academicYear: string }>, name: string, academicYear: string, message: string): void {
  if (values.some((value) => value.name.toLowerCase() === name.toLowerCase() && value.academicYear === academicYear)) throw new Error(message);
}
