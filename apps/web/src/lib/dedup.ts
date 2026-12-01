export function normalizeText(value: string | null | undefined): string {
  return (value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export function normalizeDigits(value: string | null | undefined): string | null {
  const digits = (value || "").replace(/\D/g, "");
  return digits.length > 0 ? digits : null;
}

export function formatCpfCnpj(digits: string): string {
  if (digits.length === 11) {
    return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`;
  }
  if (digits.length === 14) {
    return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8, 12)}-${digits.slice(12)}`;
  }
  return digits;
}

export function buildDocumentVariants(doc: string | null | undefined): string[] {
  const raw = (doc || "").trim();
  const digits = normalizeDigits(raw);
  const variants = new Set<string>();
  if (raw) variants.add(raw);
  if (digits) {
    variants.add(digits);
    const formatted = formatCpfCnpj(digits);
    if (formatted !== digits) variants.add(formatted);
  }
  return Array.from(variants);
}

export async function acquireAdvisoryLock(
  tx: { $executeRawUnsafe: (query: string, ...values: unknown[]) => Promise<unknown> },
  lockKey: string
): Promise<void> {
  await tx.$executeRawUnsafe(`SELECT pg_advisory_xact_lock(hashtext($1))`, lockKey);
}
