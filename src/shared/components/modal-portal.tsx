"use client";

import React, { useSyncExternalStore } from "react";
import { createPortal } from "react-dom";

const emptySubscribe = () => () => {};

function getClientSnapshot() {
  return true;
}

function getServerSnapshot() {
  return false;
}

/**
 * Renders overlays directly into document.body so parent stacking contexts
 * (e.g., position: sticky, overflow-hidden, transform) never clip or overlap modals.
 */
export function ModalPortal({ children }: { children: React.ReactNode }) {
  const isClient = useSyncExternalStore(
    emptySubscribe,
    getClientSnapshot,
    getServerSnapshot
  );

  if (!isClient) return null;
  return createPortal(children, document.body);
}
