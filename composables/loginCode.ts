export function normalizeLoginCode(value: string): string {
  return value.toUpperCase().replace(/[\s-]/g, "");
}
