export function formatAmount(value: number | null | undefined): string {
  const amount = Number(value || 0);
  const absolute = Math.abs(amount);
  if (absolute >= 1e12) return `${(amount / 1e12).toFixed(2)} 万亿`;
  if (absolute >= 1e8) return `${(amount / 1e8).toFixed(2)} 亿`;
  if (absolute >= 1e4) return `${(amount / 1e4).toFixed(2)} 万`;
  return amount.toFixed(0);
}

export function formatPct(value: number | null | undefined, digits = 2, signed = true): string {
  const number = Number(value || 0);
  return `${signed && number >= 0 ? "+" : ""}${number.toFixed(digits)}%`;
}

export function formatPrice(value: number | null | undefined): string {
  return Number(value || 0).toFixed(2);
}

export function formatNumber(value: number | null | undefined): string {
  return new Intl.NumberFormat("zh-CN").format(Number(value || 0));
}

export function formatCompactNumber(value: number | null | undefined): string {
  const number = Number(value || 0);
  if (Math.abs(number) >= 1e8) return `${(number / 1e8).toFixed(1)} 亿`;
  if (Math.abs(number) >= 1e4) return `${(number / 1e4).toFixed(1)} 万`;
  return formatNumber(number);
}

export function formatDate(value: string | null | undefined): string {
  return value ? value.slice(5) : "--";
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return "--";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

export function exchangeSuffix(exchange: string): string {
  return exchange === "SH" ? "SH" : "SZ";
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
