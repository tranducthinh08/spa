"use client";

import React from "react";
import { ChevronLeft, ChevronRight, CalendarCheck2 } from "lucide-react";
import {
  formatDateVN,
  getVNDateString,
  getVNWeekDays,
  shiftVNDateString,
} from "@/shared/lib/utils";
import type { DaySummaryCount } from "@/features/appointments/actions/appointment-actions";

interface DispatchDateStripProps {
  selectedDate: string;
  onSelectDate: (dateStr: string) => void;
  dateCounts: Record<string, DaySummaryCount>;
  nearestScheduledDate?: string | null;
}

export function DispatchDateStrip({
  selectedDate,
  onSelectDate,
  dateCounts,
  nearestScheduledDate,
}: DispatchDateStripProps) {
  const weekDays = getVNWeekDays(selectedDate);
  const todayVN = getVNDateString();
  const currentDayTotal = dateCounts[selectedDate]?.total || 0;

  return (
    <div className="bg-white rounded-2xl border border-[#E5E2DD] shadow-xs p-3 space-y-2.5">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => onSelectDate(shiftVNDateString(selectedDate, -7))}
          title="Tuần trước"
          className="p-2 rounded-xl border border-[#E5E2DD] bg-[#FAF7F2] hover:bg-[#F0EDE9] text-[#424843] transition shrink-0"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>

        <div className="flex-1 flex sm:grid sm:grid-cols-7 gap-1.5 overflow-x-auto min-w-0 pb-0.5 sm:pb-0">
          {weekDays.map((day) => {
            const count = dateCounts[day.dateStr] || {
              total: 0,
              active: 0,
              inProgress: 0,
            };
            const isSelected = day.dateStr === selectedDate;
            const isToday = day.dateStr === todayVN;

            return (
              <button
                key={day.dateStr}
                type="button"
                onClick={() => onSelectDate(day.dateStr)}
                className={`shrink-0 w-[72px] sm:w-auto sm:min-w-0 px-2 py-2 rounded-xl border text-center transition-all flex flex-col items-center justify-center gap-1 ${
                  isSelected
                    ? "bg-[#1B3B2B] text-[#FED488] border-[#C5A059] shadow-sm"
                    : isToday
                    ? "bg-[#FAF7F2] text-[#032517] border-[#C5A059]/60 hover:bg-[#FED488]/20"
                    : "bg-white text-[#424843] border-[#E5E2DD] hover:bg-[#FAF7F2]"
                }`}
              >
                <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide">
                  <span>{day.dayShort}</span>
                  {isToday && (
                    <span
                      className={`px-1 py-0.2 rounded text-[8.5px] font-bold ${
                        isSelected
                          ? "bg-[#FED488] text-[#1B3B2B]"
                          : "bg-emerald-100 text-emerald-800"
                      }`}
                    >
                      Nay
                    </span>
                  )}
                </div>

                <div className="text-xs font-serif font-bold leading-none">
                  {day.dayMonth}
                </div>

                <div className="flex items-center justify-center gap-1 mt-0.5">
                  {count.inProgress > 0 && (
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse shrink-0" />
                  )}
                  <span
                    className={`text-[10px] font-bold px-1.5 py-0.2 rounded-full ${
                      count.total > 0
                        ? isSelected
                          ? "bg-[#FED488]/20 text-[#FED488]"
                          : "bg-[#FED488]/40 text-[#775A19]"
                        : isSelected
                        ? "text-white/60"
                        : "text-stone-400 font-normal"
                    }`}
                  >
                    {count.total > 0 ? `${count.total} ca` : "Trống"}
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => onSelectDate(shiftVNDateString(selectedDate, 7))}
          title="Tuần sau"
          className="p-2 rounded-xl border border-[#E5E2DD] bg-[#FAF7F2] hover:bg-[#F0EDE9] text-[#424843] transition shrink-0"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      {currentDayTotal === 0 && nearestScheduledDate && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-amber-50/80 border border-amber-200 text-xs text-amber-950">
          <span className="flex items-center gap-1.5">
            <CalendarCheck2 className="w-4 h-4 text-amber-700 shrink-0" />
            <span>
              Ngày <strong>{formatDateVN(`${selectedDate}T12:00:00+07:00`)}</strong> chưa có lịch hẹn nào. Ngày có lịch gần nhất:{" "}
              <strong>{formatDateVN(`${nearestScheduledDate}T12:00:00+07:00`)}</strong>.
            </span>
          </span>
          <button
            type="button"
            onClick={() => onSelectDate(nearestScheduledDate)}
            className="px-3 py-1 rounded-lg bg-[#1B3B2B] text-[#FED488] text-[11px] font-bold hover:bg-[#032517] transition shrink-0"
          >
            Xem ngày {formatDateVN(`${nearestScheduledDate}T12:00:00+07:00`)}
          </button>
        </div>
      )}
    </div>
  );
}
