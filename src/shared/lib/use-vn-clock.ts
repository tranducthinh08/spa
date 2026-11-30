"use client";

import { useSyncExternalStore } from "react";

let currentNowMs = Date.now();
const listeners = new Set<() => void>();
let intervalId: ReturnType<typeof setInterval> | null = null;

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1 && typeof window !== "undefined") {
    currentNowMs = Date.now();
    intervalId = setInterval(() => {
      currentNowMs = Date.now();
      listeners.forEach((fn) => fn());
    }, 15_000);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && intervalId !== null) {
      clearInterval(intervalId);
      intervalId = null;
    }
  };
}

function getSnapshot(): number {
  return currentNowMs;
}

function getServerSnapshot(): number | null {
  return null;
}

/**
 * Subscribes to a client-side clock (15s resolution) safe for Next.js SSR hydration.
 * Returns null on the server and a live epoch ms timestamp on the client.
 */
export function useVNClockMs(): number | null {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
