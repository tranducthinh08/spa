import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export const VN_TIMEZONE = "Asia/Ho_Chi_Minh";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatVND(amount: number): string {
  return new Intl.NumberFormat("vi-VN", {
    style: "currency",
    currency: "VND",
  }).format(amount);
}

export function formatCompactVND(amount: number): string {
  if (amount >= 1_000_000_000) {
    return `${(amount / 1_000_000_000).toFixed(1)} Tỷ`;
  }
  if (amount >= 1_000_000) {
    return `${(amount / 1_000_000).toFixed(1)} Tr`;
  }
  if (amount >= 1_000) {
    return `${(amount / 1_000).toFixed(0)}k`;
  }
  return `${amount}`;
}

function toDateObj(date: Date | string): Date {
  return typeof date === "string" ? new Date(date) : date;
}

/**
 * Returns YYYY-MM-DD in Vietnam timezone (UTC+7).
 */
export function getVNDateString(date: Date | string = new Date()): string {
  const d = toDateObj(date);
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: VN_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

/**
 * Builds an exact Date from YYYY-MM-DD and HH:mm in Vietnam timezone (+07:00).
 */
export function buildVNDateTime(dateStr: string, timeStr: string): Date {
  const cleanTime = timeStr.length === 5 ? `${timeStr}:00` : timeStr;
  return new Date(`${dateStr}T${cleanTime}+07:00`);
}

/**
 * Returns true if YYYY-MM-DD is strictly before today in Vietnam timezone (UTC+7).
 */
export function isPastVNDate(dateStr: string, now: Date | number = new Date()): boolean {
  const nowDate = typeof now === "number" ? new Date(now) : now;
  return dateStr < getVNDateString(nowDate);
}

/**
 * Returns true if the target instant is at or before (now + minLeadMinutes).
 */
export function isPastVNDateTime(
  dateTime: Date | string,
  now: Date | number = new Date(),
  minLeadMinutes: number = 0
): boolean {
  const targetMs = toDateObj(dateTime).getTime();
  const nowMs = typeof now === "number" ? now : now.getTime();
  if (Number.isNaN(targetMs)) return true;
  return targetMs <= nowMs + minLeadMinutes * 60_000;
}

/**
 * Returns the first HH:mm slot on dateStr that has not passed, or "" if none remain.
 */
export function pickFirstFutureSlot(
  dateStr: string,
  slots: string[],
  now: Date | number = new Date(),
  minLeadMinutes: number = 0
): string {
  return (
    slots.find((slot) => !isPastVNDateTime(buildVNDateTime(dateStr, slot), now, minLeadMinutes)) ||
    ""
  );
}

/**
 * Returns minutes from midnight (0..1439) in Vietnam timezone (UTC+7).
 */
export function getVNMinutesFromMidnight(date: Date | string): number {
  const d = toDateObj(date);
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: VN_TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(d);
  const hour = Number(parts.find((p) => p.type === "hour")?.value || "0") % 24;
  const minute = Number(parts.find((p) => p.type === "minute")?.value || "0");
  return hour * 60 + minute;
}

/**
 * Shifts a YYYY-MM-DD date string by deltaDays and returns YYYY-MM-DD.
 */
export function shiftVNDateString(dateStr: string, deltaDays: number): string {
  const base = new Date(`${dateStr}T12:00:00+07:00`);
  base.setUTCDate(base.getUTCDate() + deltaDays);
  return getVNDateString(base);
}

/**
 * Returns the Monday (YYYY-MM-DD) of the week containing dateStr in Vietnam time.
 */
export function getVNWeekStart(dateStr: string): string {
  const base = new Date(`${dateStr}T12:00:00+07:00`);
  const weekday = base.getUTCDay(); // 0=Sun, 1=Mon, ..., 6=Sat
  const diffToMonday = weekday === 0 ? -6 : 1 - weekday;
  return shiftVNDateString(dateStr, diffToMonday);
}

/**
 * Returns the 7 days (Mon..Sun) for the week containing dateStr in Vietnam time.
 */
export function getVNWeekDays(dateStr: string): Array<{
  dateStr: string;
  dayShort: string;
  dayMonth: string;
}> {
  const monday = getVNWeekStart(dateStr);
  const shortLabels = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];
  return shortLabels.map((dayShort, i) => {
    const dStr = shiftVNDateString(monday, i);
    const [, m, d] = dStr.split("-");
    return {
      dateStr: dStr,
      dayShort,
      dayMonth: `${d}/${m}`,
    };
  });
}

export function formatDateTimeVN(date: Date | string): string {
  const d = toDateObj(date);
  return `${formatDateVN(d)} ${formatTimeVN(d)}`;
}

export function formatTimeVN(date: Date | string): string {
  const d = toDateObj(date);
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: VN_TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(d);
}

export function formatDateVN(date: Date | string): string {
  const d = toDateObj(date);
  return new Intl.DateTimeFormat("vi-VN", {
    timeZone: VN_TIMEZONE,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(d);
}
