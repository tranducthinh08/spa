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
