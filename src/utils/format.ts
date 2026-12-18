const IST_TIMEZONE = "Asia/Kolkata";

const inrFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
});

const dateFormatterIN = new Intl.DateTimeFormat("en-IN", {
  timeZone: IST_TIMEZONE,
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

const timeFormatterIN = new Intl.DateTimeFormat("en-IN", {
  timeZone: IST_TIMEZONE,
  hour: "2-digit",
  minute: "2-digit",
  hour12: true,
});

const dateTimeFormatterIN = new Intl.DateTimeFormat("en-IN", {
  timeZone: IST_TIMEZONE,
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: true,
});

function normalizeAmPm(text: string): string {
  return text.replace(/\b(am|pm)\b/gi, (match) => match.toUpperCase());
}

/** Format a numeric amount in Indian Rupees (INR / ₹) using en-IN grouping. */
export function formatINR(value: number | string | null | undefined): string {
  const numeric = Number(value ?? 0);
  return inrFormatter.format(Number.isFinite(numeric) ? numeric : 0);
}

/** Format an ISO date (YYYY-MM-DD) or timestamp as DD/MM/YYYY in Asia/Kolkata. */
export function formatDateIN(value: string | null | undefined): string {
  if (!value) return "";
  const isoDateOnly = value.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoDateOnly) {
    const parsed = new Date(`${isoDateOnly[1]}-${isoDateOnly[2]}-${isoDateOnly[3]}T12:00:00+05:30`);
    return Number.isNaN(parsed.getTime()) ? value : dateFormatterIN.format(parsed);
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : dateFormatterIN.format(parsed);
}

/** Format a timestamp as 12-hour AM/PM time in Asia/Kolkata. */
export function formatTimeIN(value: string | null | undefined): string {
  if (!value) return "";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime())
    ? value
    : normalizeAmPm(timeFormatterIN.format(parsed));
}

/** Format a timestamp as DD/MM/YYYY, hh:mm AM/PM in Asia/Kolkata. */
export function formatDateTimeIN(value: string | null | undefined): string {
  if (!value) return "";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime())
    ? value
    : normalizeAmPm(dateTimeFormatterIN.format(parsed));
}
