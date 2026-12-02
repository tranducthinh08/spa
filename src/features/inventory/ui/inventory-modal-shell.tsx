"use client";

import React, { useEffect } from "react";
import { AlertCircle, X } from "lucide-react";
import { ModalPortal } from "@/shared/components/modal-portal";

interface InventoryModalShellProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  icon: React.ReactNode;
  variant?: "emerald" | "danger";
  maxWidthClass?: string;
  error?: string | null;
  disabled?: boolean;
  children: React.ReactNode;
}

/** Shared accessible modal wrapper matching Plumeria Spa's admin dialog system. */
export function InventoryModalShell({
  isOpen,
  onClose,
  title,
  subtitle,
  icon,
  variant = "emerald",
  maxWidthClass = "max-w-lg",
  error,
  disabled = false,
  children,
}: InventoryModalShellProps) {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !disabled) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, disabled, onClose]);

  if (!isOpen) return null;

  const headerBg =
    variant === "danger"
      ? "bg-red-900 border-red-800"
      : "bg-[#1B3B2B] border-[#C5A059]/30";

  return (
    <ModalPortal>
      <div
        className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in"
        role="dialog"
        aria-modal="true"
        onClick={() => {
          if (!disabled) onClose();
        }}
      >
        <div
          className={`bg-[#FAF7F2] w-full ${maxWidthClass} rounded-3xl border border-[#C5A059]/40 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]`}
          onClick={(e) => e.stopPropagation()}
        >
          <div className={`px-6 py-4 text-white flex items-center justify-between border-b ${headerBg}`}>
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-black/25 text-[#FED488] flex items-center justify-center border border-white/15 shrink-0">
                {icon}
              </div>
              <div className="min-w-0">
                <h3 className="font-serif font-bold text-base text-[#FAF7F2] truncate">
                  {title}
                </h3>
                {subtitle && (
                  <p className="text-[11px] text-white/75 truncate">{subtitle}</p>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              disabled={disabled}
              aria-label="Đóng hộp thoại"
              className="p-1.5 rounded-full hover:bg-white/10 text-white/80 transition disabled:opacity-50"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-5 overflow-y-auto space-y-4 text-xs text-[#1C1C19]">
            {error && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                <span>{error}</span>
              </div>
            )}
            {children}
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
