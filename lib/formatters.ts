export function cn(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(" ");
}

export function formatCurrency(amount: number, currency = "INR", locale = "en-IN"): string {
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatDate(
  date: string,
  options: Intl.DateTimeFormatOptions = {
    day: "2-digit",
    month: "short",
    year: "numeric",
  },
  locale = "en-IN"
): string {
  if (!date) return "";
  const parsed = new Date(date.includes("T") ? date : `${date}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return date;
  return parsed.toLocaleDateString(locale, options);
}

export function getTodayIsoLocal(): string {
  return new Date().toLocaleDateString("en-CA");
}

/**
 * Generates the next sequential code (e.g., INV-004, PAY-004) based on the
 * maximum existing numeric suffix rather than array length, preventing
 * duplicate codes after deleting items.
 */
export function getNextSequentialCode(existingCodes: string[], prefix: string, pad = 3): string {
  const maxNumber = existingCodes.reduce((max, code) => {
    const match = code.match(/(\d+)$/);
    const value = match ? Number.parseInt(match[1], 10) : 0;
    return Number.isFinite(value) && value > max ? value : max;
  }, 0);

  return `${prefix}-${String(maxNumber + 1).padStart(pad, "0")}`;
}
