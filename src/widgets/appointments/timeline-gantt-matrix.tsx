"use client";

import React, { useMemo, useState } from "react";
import { Sparkles, Crown, AlertCircle, AlertTriangle, Building2, Clock } from "lucide-react";
import {
  buildVNDateTime,
  formatDateVN,
  formatTimeVN,
  getVNDateString,
  getVNMinutesFromMidnight,
  isPastVNDate,
  isPastVNDateTime,
} from "@/shared/lib/utils";
import { useVNClockMs } from "@/shared/lib/use-vn-clock";

interface TimelineRoom {
  id: string;
  code: string;
  name: string;
  type: string;
  status: string;
  branchId?: string;
  branch?: {
    id: string;
    code: string;
    name: string;
  } | null;
}

interface TimelineGanttProps {
  rooms: TimelineRoom[];
  appointments: Array<any>;
  selectedAppointmentId: string | null;
  selectedDate: string;
  activeInProgressRoomIds?: string[];
  onSelectAppointment: (apt: any) => void;
  onQuickBookSlot?: (room: TimelineRoom, timeStr: string) => void;
}

const START_HOUR = 9;
const END_HOUR = 22; // 09:00 to 22:00 covers evening sessions ending 21:30
const TOTAL_HOURS = END_HOUR - START_HOUR; // 13
const TOTAL_MINUTES = TOTAL_HOURS * 60; // 780
const START_MINUTES = START_HOUR * 60; // 540
const END_MINUTES = END_HOUR * 60; // 1320
const LANE_HEIGHT = 54;
const ROW_PADDING_Y = 12;

interface PackedApt {
  apt: any;
  leftPct: number;
  widthPct: number;
  lane: number;
  isOutOfHours?: boolean;
}

function getClippedIntervalMinutes(startTime: Date | string, endTime: Date | string) {
  const startMin = getVNMinutesFromMidnight(startTime);
  let endMin = getVNMinutesFromMidnight(endTime);
  if (endMin <= startMin) {
    endMin += 24 * 60;
  }
  const clampedStart = Math.max(START_MINUTES, Math.min(END_MINUTES, startMin));
  const clampedEnd = Math.max(clampedStart, Math.min(END_MINUTES, endMin));
  return { startMin, endMin, clampedStart, clampedEnd };
}

/**
 * Greedily packs overlapping appointments in a room into non-overlapping horizontal lanes.
 */
function packAppointmentLanes(apts: any[]): { packed: PackedApt[]; laneCount: number } {
  const sorted = [...apts].sort(
    (a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime()
  );

  const laneVisualEnds: number[] = [];
  const packed: PackedApt[] = [];

  for (const apt of sorted) {
    const { startMin, endMin, clampedStart, clampedEnd } = getClippedIntervalMinutes(
      apt.startTime,
      apt.endTime
    );
    const isOutOfHours = startMin < START_MINUTES || endMin > END_MINUTES;
    const rawLeftPct = ((clampedStart - START_MINUTES) / TOTAL_MINUTES) * 100;
    const rawWidthPct = ((clampedEnd - clampedStart) / TOTAL_MINUTES) * 100;
    const leftPct = rawWidthPct === 0 && rawLeftPct >= 96.5 ? 96.5 : rawLeftPct;
    // Enforce minimal clickable width (3.5% ~ 27min) without spilling past 100%
    const widthPct = Math.min(Math.max(0, 100 - leftPct), Math.max(3.5, rawWidthPct));
    const visualEndMin = clampedStart + (widthPct / 100) * TOTAL_MINUTES;

    let assignedLane = laneVisualEnds.findIndex((endMin) => endMin <= clampedStart + 1);
    if (assignedLane === -1) {
      assignedLane = laneVisualEnds.length;
      laneVisualEnds.push(visualEndMin);
    } else {
      laneVisualEnds[assignedLane] = visualEndMin;
    }

    packed.push({
      apt,
      leftPct,
      widthPct,
      lane: assignedLane,
      isOutOfHours,
    });
  }

  return { packed, laneCount: Math.max(1, laneVisualEnds.length) };
}

function getCardStyleClasses(status: string, isSelected: boolean) {
  const selectionRing = isSelected
    ? "ring-2 ring-[#C5A059] ring-offset-1 shadow-lg z-20"
    : "z-10";

  switch (status) {
    case "IN_PROGRESS":
      return `${selectionRing} bg-[#1B3B2B] text-white border border-[#C5A059]/70 hover:bg-[#142D20]`;
    case "CHECKED_IN":
      return `${selectionRing} bg-sky-50 text-sky-950 border border-sky-400 hover:bg-sky-100`;
    case "COMPLETED":
      return `${selectionRing} bg-[#EAE7E1] text-[#424843] border border-[#C9C4BC] hover:bg-[#E1DDD5]`;
    case "CANCELLED":
      return `${selectionRing} bg-red-50/85 text-red-700/80 border border-red-200 opacity-75 line-through`;
    default: // CONFIRMED / PENDING
      return `${selectionRing} bg-amber-50 text-amber-950 border border-amber-400/70 hover:bg-amber-100`;
  }
}

export function TimelineGanttMatrix({
  rooms,
  appointments,
  selectedAppointmentId,
  selectedDate,
  activeInProgressRoomIds = [],
  onSelectAppointment,
  onQuickBookSlot,
}: TimelineGanttProps) {
  const hours = useMemo(
    () => Array.from({ length: TOTAL_HOURS }, (_, i) => START_HOUR + i),
    []
  );

  const inProgressSet = useMemo(
    () => new Set(activeInProgressRoomIds),
    [activeInProgressRoomIds]
  );

  const nowMs = useVNClockMs();
  const [pastSlotNoticeState, setPastSlotNoticeState] = useState<{
    date: string;
    message: string;
  } | null>(null);
  const pastSlotNotice =
    pastSlotNoticeState?.date === selectedDate ? pastSlotNoticeState.message : null;

  const nowDate = nowMs !== null ? new Date(nowMs) : null;
  const todayVN = nowDate ? getVNDateString(nowDate) : null;
  const isPastDay = todayVN !== null && isPastVNDate(selectedDate, nowDate!);
  const isToday = todayVN !== null && selectedDate === todayVN;
  const nowMinutes = isToday && nowDate ? getVNMinutesFromMidnight(nowDate) : -1;
  const nowPercent =
    isToday && nowMinutes >= START_MINUTES && nowMinutes <= END_MINUTES
      ? ((nowMinutes - START_MINUTES) / TOTAL_MINUTES) * 100
      : null;
  const pastOverlayPercent = isPastDay
    ? 100
    : isToday && nowMinutes > START_MINUTES
    ? Math.min(100, ((nowMinutes - START_MINUTES) / TOTAL_MINUTES) * 100)
    : 0;

  // Group rooms by branch when showing multiple branches
  const branchGroups = useMemo(() => {
    const groups: Array<{ branchId: string; branchName: string; rooms: TimelineRoom[] }> = [];
    const byBranch = new Map<string, { branchName: string; rooms: TimelineRoom[] }>();

    for (const r of rooms) {
      const bId = r.branch?.id || r.branchId || "DEFAULT";
      const bName = r.branch?.name || "Cơ sở Plumeria";
      const existing = byBranch.get(bId);
      if (existing) {
        existing.rooms.push(r);
      } else {
        const entry = { branchName: bName, rooms: [r] };
        byBranch.set(bId, entry);
        groups.push({ branchId: bId, ...entry });
      }
    }
    return groups;
  }, [rooms]);

  const showBranchGroupHeaders = branchGroups.length > 1;

  // Detect any appointments whose roomBedId is not in the currently displayed rooms
  const roomIdsSet = useMemo(() => new Set(rooms.map((r) => r.id)), [rooms]);
  const orphanedAppointments = useMemo(
    () => appointments.filter((a) => !roomIdsSet.has(a.roomBedId)),
    [appointments, roomIdsSet]
  );

  const renderRoomRow = (room: TimelineRoom) => {
    const roomApts = appointments.filter((a) => a.roomBedId === room.id);
    const { packed, laneCount } = packAppointmentLanes(roomApts);
    const rowHeight = Math.max(68, laneCount * LANE_HEIGHT + ROW_PADDING_Y);
    const isOccupied =
      room.status === "OCCUPIED" ||
      inProgressSet.has(room.id) ||
      roomApts.some((a) => a.status === "IN_PROGRESS");
    const isMaintenance = room.status === "MAINTENANCE";

    return (
      <div
        key={room.id}
        style={{ minHeight: `${rowHeight}px` }}
        className="flex hover:bg-[#FCF9F4] transition"
      >
        {/* Room Metadata Column */}
        <div className="w-48 shrink-0 p-2.5 px-3 border-r border-[#E5E2DD] flex flex-col justify-center bg-[#FAF7F2]/40">
          <div className="text-xs font-bold text-[#032517] flex items-center gap-1.5">
            {room.type === "AI_CABIN" ? (
              <Sparkles className="w-3.5 h-3.5 text-purple-700 shrink-0" />
            ) : (
              <Crown className="w-3.5 h-3.5 text-[#C5A059] shrink-0" />
            )}
            <span className="truncate" title={room.name}>
              {room.name}
            </span>
          </div>
          <div className="flex items-center gap-1.5 mt-1 flex-wrap">
            <span
              className={`text-[9px] font-semibold px-1.5 py-0.2 rounded-full uppercase ${
                isMaintenance
                  ? "bg-red-100 text-red-700"
                  : isOccupied
                  ? "bg-emerald-100 text-emerald-800"
                  : "bg-stone-200 text-stone-700"
              }`}
            >
              {isMaintenance ? "Bảo trì" : isOccupied ? "Đang có ca" : "Sẵn sàng"}
            </span>
            <span className="text-[10px] text-[#775A19] truncate">{room.code}</span>
          </div>
        </div>

        {/* Timeline Track Grid */}
        <div
          style={{
            height: `${rowHeight}px`,
            gridTemplateColumns: `repeat(${TOTAL_HOURS}, minmax(0, 1fr))`,
          }}
          className="flex-1 relative grid divide-x divide-[#F0EDE9]"
          onClick={(e) => {
            if (!onQuickBookSlot || isMaintenance) return;
            if (e.target !== e.currentTarget && !(e.target as HTMLElement).dataset.slotCell) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const relX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
            const rawMinutes = START_MINUTES + relX * TOTAL_MINUTES;
            const snappedMinutes = Math.min(
              END_MINUTES - 30,
              Math.floor(rawMinutes / 30) * 30
            );
            const hh = String(Math.floor(snappedMinutes / 60)).padStart(2, "0");
            const mm = String(snappedMinutes % 60).padStart(2, "0");
            const slotStr = `${hh}:${mm}`;
            if (isPastVNDateTime(buildVNDateTime(selectedDate, slotStr), Date.now())) {
              setPastSlotNoticeState({
                date: selectedDate,
                message: `Khung giờ ${slotStr} ngày ${formatDateVN(`${selectedDate}T12:00:00+07:00`)} đã trôi qua, không thể xếp lịch mới.`,
              });
              return;
            }
            setPastSlotNoticeState(null);
            onQuickBookSlot(room, slotStr);
          }}
        >
          {hours.map((h) => {
            const isHourBlocked =
              isPastDay || (isToday && nowMinutes >= h * 60 + 30);
            const isHourPartiallyPast =
              !isHourBlocked && isToday && nowMinutes >= h * 60;

            return (
              <div
                key={h}
                data-slot-cell="true"
                className={`h-full ${
                  !onQuickBookSlot || isMaintenance
                    ? "pointer-events-none"
                    : isHourBlocked
                    ? "cursor-not-allowed"
                    : "cursor-crosshair hover:bg-[#FED488]/10"
                }`}
                title={
                  !onQuickBookSlot || isMaintenance
                    ? undefined
                    : isHourBlocked
                    ? `Khung giờ ${String(h).padStart(2, "0")}:00 đã qua, không thể xếp lịch mới`
                    : isHourPartiallyPast
                    ? `Nhấp nửa sau ô để xếp lịch nhanh vào ${room.name} lúc ${String(h).padStart(2, "0")}:30`
                    : `Nhấp để xếp lịch nhanh vào ${room.name} lúc ${String(h).padStart(2, "0")}:00`
                }
              />
            );
          })}

          {/* Past Time Shaded Overlay */}
          {pastOverlayPercent > 0 && (
            <div
              style={{ width: `${pastOverlayPercent}%` }}
              className="absolute inset-y-0 left-0 bg-stone-200/45 pointer-events-none z-0"
            />
          )}

          {/* Current Time Indicator */}
          {nowPercent !== null && (
            <div
              style={{ left: `${nowPercent}%` }}
              className="absolute top-0 bottom-0 w-px bg-red-500/80 pointer-events-none z-15"
            />
          )}

          {/* Appointment Blocks */}
          {packed.map(({ apt, leftPct, widthPct, lane, isOutOfHours }) => {
            const isSelected = selectedAppointmentId === apt.id;
            const isInProgress = apt.status === "IN_PROGRESS";
            const isCheckedIn = apt.status === "CHECKED_IN";
            const timeLabel = `${formatTimeVN(apt.startTime)}-${formatTimeVN(apt.endTime)}`;
            const therapistShort = apt.therapist?.name?.split(" ").slice(-2).join(" ") || "";

            return (
              <button
                key={apt.id}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectAppointment(apt);
                }}
                title={`${apt.customer?.name} • ${apt.service?.name} • KTV: ${apt.therapist?.name} • ${timeLabel} (${apt.status})${isOutOfHours ? " • Ngoài giờ (09:00-22:00)" : ""}`}
                style={{
                  left: `${leftPct}%`,
                  width: `${widthPct}%`,
                  top: `${lane * LANE_HEIGHT + 6}px`,
                  height: `${LANE_HEIGHT - 8}px`,
                }}
                className={`absolute rounded-xl px-1.5 py-1 text-left transition-all flex flex-col justify-between shadow-2xs overflow-hidden ${getCardStyleClasses(
                  apt.status,
                  isSelected
                )}`}
              >
                <div className="flex items-center justify-between gap-1 w-full min-w-0">
                  <span className="text-[10.5px] font-bold truncate leading-tight">
                    {apt.customer?.name}
                  </span>
                  <div className="flex items-center gap-1 shrink-0">
                    {isOutOfHours && (
                      <span
                        className="inline-flex items-center gap-0.5 px-1 py-0.5 rounded bg-amber-100 text-amber-800 text-[8.5px] font-semibold shrink-0"
                        title="Ngoài khung giờ 09:00-22:00"
                      >
                        <Clock className="w-2.5 h-2.5" />
                        {widthPct >= 12 ? "Ngoài giờ" : null}
                      </span>
                    )}
                    {isInProgress && (
                      <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
                    )}
                    {isCheckedIn && (
                      <span className="w-2 h-2 rounded-full bg-sky-500 shrink-0" />
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-1 text-[9.5px] opacity-90 w-full min-w-0">
                  {widthPct >= 10 && <span className="truncate">{therapistShort}</span>}
                  <span className="shrink-0 font-mono text-[9px]">{timeLabel}</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div className="bg-white rounded-2xl border border-[#E5E2DD] shadow-xs overflow-hidden flex flex-col w-full min-w-0">
      <div className="overflow-x-auto w-full">
        <div className="min-w-[1040px] flex flex-col">
          {/* Header Axis */}
          <div className="flex border-b border-[#E5E2DD] bg-[#FAF7F2] text-[11px] font-semibold text-[#775A19]">
            <div className="w-48 shrink-0 p-3 border-r border-[#E5E2DD] flex items-center justify-between">
              <span>Phòng / Cabin Trị Liệu</span>
              <span className="text-[10px] text-stone-400 font-normal">{rooms.length} buồng</span>
            </div>
            <div
              style={{ gridTemplateColumns: `repeat(${TOTAL_HOURS}, minmax(0, 1fr))` }}
              className="flex-1 grid divide-x divide-[#E5E2DD]/70 relative"
            >
              {hours.map((h) => (
                <div key={h} className="pl-1.5 py-2.5 text-left font-mono text-[10.5px]">
                  {`${String(h).padStart(2, "0")}:00`}
                </div>
              ))}
              {nowPercent !== null && (
                <div
                  style={{ left: `${nowPercent}%` }}
                  className="absolute bottom-0 w-2 h-2 -translate-x-1/2 rounded-full bg-red-500 pointer-events-none"
                  title="Thời điểm hiện tại"
                />
              )}
            </div>
          </div>

          {/* Rows */}
          <div className="divide-y divide-[#E5E2DD]/70">
            {rooms.length === 0 ? (
              <div className="py-12 text-center text-[#775A19] text-xs flex flex-col items-center justify-center">
                <p className="font-semibold text-[#032517]">
                  Cơ sở này chưa có buồng trị liệu nào được thiết lập
                </p>
                <p className="text-[11px] text-stone-500 mt-1">
                  Vui lòng vào Quản lý Chi nhánh để cấu hình buồng phòng
                </p>
              </div>
            ) : showBranchGroupHeaders ? (
              branchGroups.map((group) => (
                <React.Fragment key={group.branchId}>
                  <div className="bg-[#F5F1EA] px-3 py-1.5 text-[11px] font-bold text-[#1B3B2B] flex items-center justify-between border-t border-[#E5E2DD]">
                    <span className="flex items-center gap-1.5">
                      <Building2 className="w-3.5 h-3.5 text-[#775A19]" />
                      <span>{group.branchName}</span>
                    </span>
                    <span className="text-[10px] font-medium text-[#775A19]">
                      {group.rooms.length} buồng
                    </span>
                  </div>
                  {group.rooms.map(renderRoomRow)}
                </React.Fragment>
              ))
            ) : (
              rooms.map(renderRoomRow)
            )}

            {/* Orphaned / Cross-branch appointments fallback */}
            {orphanedAppointments.length > 0 && (() => {
              const { packed, laneCount } = packAppointmentLanes(orphanedAppointments);
              const rowHeight = Math.max(68, laneCount * LANE_HEIGHT + ROW_PADDING_Y);
              return (
                <div style={{ minHeight: `${rowHeight}px` }} className="flex bg-amber-50/40">
                  <div className="w-48 shrink-0 p-2.5 px-3 border-r border-[#E5E2DD] flex flex-col justify-center">
                    <div className="text-xs font-bold text-amber-800 flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                      <span>Ca lệch phòng chi nhánh</span>
                    </div>
                    <span className="text-[10px] text-amber-700 mt-0.5">
                      Cần điều phối lại phòng đúng cơ sở ({orphanedAppointments.length})
                    </span>
                  </div>
                  <div
                    style={{
                      height: `${rowHeight}px`,
                      gridTemplateColumns: `repeat(${TOTAL_HOURS}, minmax(0, 1fr))`,
                    }}
                    className="flex-1 relative grid divide-x divide-[#F0EDE9]"
                  >
                    {hours.map((h) => (
                      <div key={h} className="h-full pointer-events-none" />
                    ))}
                    {packed.map(({ apt, leftPct, widthPct, lane }) => {
                      const isSelected = selectedAppointmentId === apt.id;
                      const timeLabel = `${formatTimeVN(apt.startTime)}-${formatTimeVN(apt.endTime)}`;
                      return (
                        <button
                          key={apt.id}
                          type="button"
                          onClick={() => onSelectAppointment(apt)}
                          style={{
                            left: `${leftPct}%`,
                            width: `${widthPct}%`,
                            top: `${lane * LANE_HEIGHT + 6}px`,
                            height: `${LANE_HEIGHT - 8}px`,
                          }}
                          className={`absolute rounded-xl px-2 py-1 text-left transition-all flex flex-col justify-between shadow-2xs overflow-hidden bg-amber-100 text-amber-950 border border-amber-500 ${
                            isSelected ? "ring-2 ring-[#C5A059] ring-offset-1 shadow-lg z-20" : "z-10"
                          }`}
                        >
                          <span className="text-[11px] font-bold truncate">{apt.customer?.name}</span>
                          <span className="text-[9.5px] font-mono truncate">
                            {apt.roomBed?.name} • {timeLabel}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      </div>

      {/* Legend sub-footer */}
      {pastSlotNotice && (
        <div className="px-3 py-2 bg-amber-50 border-t border-amber-200 text-[11px] font-medium text-amber-900 flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
            <span>{pastSlotNotice}</span>
          </span>
          <button
            type="button"
            onClick={() => setPastSlotNoticeState(null)}
            className="text-amber-700 hover:text-amber-950 font-semibold shrink-0"
          >
            Đóng
          </button>
        </div>
      )}
      <div className="p-3 bg-[#FAF7F2] border-t border-[#E5E2DD] flex flex-wrap items-center justify-between gap-2 text-xs text-[#424843]">
        <div className="flex flex-wrap items-center gap-3.5">
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded bg-[#1B3B2B] border border-[#C5A059]" />
            <span>Đang trị liệu</span>
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded bg-sky-100 border border-sky-400" />
            <span>Đã Check-in</span>
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded bg-amber-100 border border-amber-400" />
            <span>Đã đặt / Chờ đón</span>
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded bg-[#EAE7E1] border border-[#C9C4BC]" />
            <span>Đã hoàn tất</span>
          </span>
        </div>
        <div className="text-[11px] text-[#775A19] font-medium flex items-center gap-1">
          <AlertCircle className="w-3.5 h-3.5" />
          <span>Nhấp ô trống trên lịch để xếp ca Walk-in nhanh</span>
        </div>
      </div>
    </div>
  );
}
