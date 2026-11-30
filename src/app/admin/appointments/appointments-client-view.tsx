"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useRoleContext } from "@/shared/components/role-switcher-bar";
import {
  DaySummaryCount,
  getDispatchBoardDataAction,
} from "@/features/appointments/actions/appointment-actions";
import { TimelineKpiBar } from "@/widgets/appointments/timeline-kpi-bar";
import { TimelineGanttMatrix } from "@/widgets/appointments/timeline-gantt-matrix";
import { WeeklyScheduleGrid } from "@/widgets/appointments/weekly-schedule-grid";
import { DispatchDateStrip } from "@/widgets/appointments/dispatch-date-strip";
import { AppointmentInspector } from "@/widgets/appointments/appointment-inspector";
import { QuickDispatchModal } from "@/widgets/appointments/quick-dispatch-modal";
import { getVNDateString, shiftVNDateString } from "@/shared/lib/utils";
import {
  RefreshCw,
  PlusCircle,
  ChevronLeft,
  ChevronRight,
  Calendar,
  CalendarDays,
  CalendarRange,
  Search,
  ExternalLink,
  Receipt,
} from "lucide-react";
import Link from "next/link";

interface AppointmentsClientViewProps {
  initialDate: string;
  initialViewMode?: "day" | "week";
  initialAppointmentId?: string;
  initialBranch: string;
  initialAppointments: any[];
  initialRooms: any[];
  initialTherapists: any[];
  initialActiveInProgressRoomIds: string[];
  initialBranches: any[];
  initialCategories: any[];
  initialDateCounts?: Record<string, DaySummaryCount>;
  initialNearestScheduledDate?: string | null;
}

function pickBestAppointment(list: any[], preferredId?: string): any | null {
  if (list.length === 0) return null;
  if (preferredId) {
    const matched = list.find((a) => a.id === preferredId);
    if (matched) return matched;
  }
  return (
    list.find((a) => a.status === "IN_PROGRESS") ||
    list.find((a) => a.status === "CHECKED_IN") ||
    list.find((a) => a.status === "CONFIRMED" || a.status === "PENDING") ||
    list[0]
  );
}

export function AppointmentsClientView({
  initialDate,
  initialViewMode = "day",
  initialAppointmentId,
  initialBranch,
  initialAppointments,
  initialRooms,
  initialTherapists,
  initialActiveInProgressRoomIds,
  initialBranches,
  initialCategories,
  initialDateCounts = {},
  initialNearestScheduledDate = null,
}: AppointmentsClientViewProps) {
  const { currentPersona, selectedBranch } = useRoleContext();
  const [loading, setLoading] = useState(false);
  const [selectedDate, setSelectedDate] = useState(initialDate);
  const [viewMode, setViewMode] = useState<"day" | "week">(initialViewMode);
  const [appointments, setAppointments] = useState<any[]>(initialAppointments);
  const [rooms, setRooms] = useState<any[]>(initialRooms);
  const [therapists, setTherapists] = useState<any[]>(initialTherapists);
  const [activeInProgressRoomIds, setActiveInProgressRoomIds] = useState<string[]>(
    initialActiveInProgressRoomIds
  );
  const [branches, setBranches] = useState<any[]>(initialBranches);
  const [categories, setCategories] = useState<any[]>(initialCategories);
  const [dateCounts, setDateCounts] =
    useState<Record<string, DaySummaryCount>>(initialDateCounts);
  const [nearestScheduledDate, setNearestScheduledDate] = useState<string | null>(
    initialNearestScheduledDate
  );

  const [selectedAppointment, setSelectedAppointment] = useState<any | null>(() =>
    pickBestAppointment(initialAppointments, initialAppointmentId)
  );
  const [statusFilter, setStatusFilter] = useState<"ALL" | "ACTIVE" | "COMPLETED">("ALL");
  const [showCancelled, setShowCancelled] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [quickModal, setQuickModal] = useState<{
    open: boolean;
    date?: string;
    roomId?: string;
    time?: string;
    branchId?: string;
  }>({ open: false });

  const lastLoadedRef = useRef({
    branch: initialBranch,
    date: initialDate,
    viewMode: initialViewMode,
  });

  const loadData = async (
    branch: string,
    date: string,
    mode: "day" | "week"
  ) => {
    setLoading(true);
    lastLoadedRef.current = { branch, date, viewMode: mode };
    const res = await getDispatchBoardDataAction({
      branchId: branch,
      date,
      viewMode: mode,
    });

    if (res.success && res.data) {
      const nextApts = res.data.appointments;
      setAppointments(nextApts);
      setRooms(res.data.rooms);
      setTherapists(res.data.therapists);
      setActiveInProgressRoomIds(res.data.activeInProgressRoomIds);
      setBranches(res.data.branches);
      setCategories(res.data.categories);
      setDateCounts(res.data.dateCounts || {});
      setNearestScheduledDate(res.data.nearestScheduledDate ?? null);

      setSelectedAppointment((prev: any) =>
        pickBestAppointment(nextApts, prev?.id)
      );
    }
    setLoading(false);
  };

  useEffect(() => {
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("date", selectedDate);
      url.searchParams.set("view", viewMode);
      window.history.replaceState(null, "", `${url.pathname}?${url.searchParams.toString()}`);
    }

    if (
      lastLoadedRef.current.branch === selectedBranch &&
      lastLoadedRef.current.date === selectedDate &&
      lastLoadedRef.current.viewMode === viewMode
    ) {
      return;
    }
    loadData(selectedBranch, selectedDate, viewMode);
  }, [selectedBranch, selectedDate, viewMode]);

  // Filter appointments for Timeline display
  const cancelledCount = useMemo(
    () => appointments.filter((a) => a.status === "CANCELLED").length,
    [appointments]
  );

  const filteredAppointments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return appointments.filter((apt) => {
      if (!showCancelled && apt.status === "CANCELLED") return false;
      if (statusFilter === "ACTIVE") {
        if (!["PENDING", "CONFIRMED", "CHECKED_IN", "IN_PROGRESS"].includes(apt.status)) {
          return false;
        }
      } else if (statusFilter === "COMPLETED") {
        if (apt.status !== "COMPLETED") return false;
      }
      if (q) {
        const matchCust = apt.customer?.name?.toLowerCase().includes(q);
        const matchPhone = apt.customer?.phone?.includes(q);
        const matchCode = apt.bookingCode?.toLowerCase().includes(q);
        const matchKtv = apt.therapist?.name?.toLowerCase().includes(q);
        if (!matchCust && !matchPhone && !matchCode && !matchKtv) return false;
      }
      return true;
    });
  }, [appointments, showCancelled, statusFilter, searchQuery]);

  // Compute accurate live KPIs
  const liveInProgressSet = useMemo(() => {
    const s = new Set(activeInProgressRoomIds);
    for (const a of appointments) {
      if (a.status === "IN_PROGRESS") s.add(a.roomBedId);
    }
    return s;
  }, [activeInProgressRoomIds, appointments]);

  const aiCabins = rooms.filter((r) => r.type === "AI_CABIN");
  const occupiedAiCabins = aiCabins.filter(
    (r) => r.status === "OCCUPIED" || liveInProgressSet.has(r.id)
  ).length;

  const vipRooms = rooms.filter((r) => r.type !== "AI_CABIN");
  const occupiedVip = vipRooms.filter(
    (r) => r.status === "OCCUPIED" || liveInProgressSet.has(r.id)
  ).length;

  const scheduledTherapistCount = useMemo(() => {
    const ids = new Set(
      appointments
        .filter((a) => a.status !== "CANCELLED")
        .map((a) => a.therapistId)
    );
    return ids.size;
  }, [appointments]);

  const waitingConfirmedCount = appointments.filter(
    (a) => a.status === "CONFIRMED" || a.status === "PENDING"
  ).length;
  const checkedInCount = appointments.filter((a) => a.status === "CHECKED_IN").length;
  const todayVN = getVNDateString();
  const scopeUnitLabel = viewMode === "week" ? "trong tuần" : "trong ngày";

  return (
    <div className="space-y-4">
      {/* Top Header & Matrix Controls */}
      <div className="bg-white p-5 rounded-2xl border border-[#E5E2DD] shadow-xs space-y-4">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="font-serif font-bold text-xl text-[#032517]">
                Smart Dispatch & Timeline Matrix
              </h1>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-semibold">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 animate-pulse" />
                Live Grid
              </span>
              <span className="text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-[#FAF7F2] border border-[#E5E2DD] text-[#775A19]">
                {filteredAppointments.length} ca {scopeUnitLabel}
              </span>
            </div>
            <p className="text-xs text-[#424843] mt-0.5">
              Điều phối thời gian thực Cabin Từ Trường AI, Phòng VIP Đông Y & Kỹ Thuật Viên Ngự Y
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Day / Week View Switcher */}
            <div className="inline-flex p-0.5 rounded-xl bg-[#FAF7F2] border border-[#E5E2DD]">
              <button
                type="button"
                onClick={() => setViewMode("day")}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition ${
                  viewMode === "day"
                    ? "bg-[#1B3B2B] text-[#FED488] shadow-2xs"
                    : "text-[#424843] hover:text-[#032517]"
                }`}
              >
                <CalendarDays className="w-3.5 h-3.5" />
                <span>Theo Ngày</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode("week")}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition ${
                  viewMode === "week"
                    ? "bg-[#1B3B2B] text-[#FED488] shadow-2xs"
                    : "text-[#424843] hover:text-[#032517]"
                }`}
              >
                <CalendarRange className="w-3.5 h-3.5" />
                <span>Theo Tuần</span>
              </button>
            </div>

            {/* Date Stepper */}
            <div className="inline-flex items-center bg-[#FAF7F2] border border-[#E5E2DD] rounded-xl p-0.5">
              <button
                type="button"
                onClick={() => setSelectedDate((d) => shiftVNDateString(d, -1))}
                className="p-1.5 rounded-lg hover:bg-white text-[#424843] transition"
                title="Ngày trước"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <div className="flex items-center gap-1.5 px-2">
                <Calendar className="w-3.5 h-3.5 text-[#775A19]" />
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => e.target.value && setSelectedDate(e.target.value)}
                  aria-label="Chọn ngày xem lịch"
                  className="bg-transparent text-xs font-bold text-[#032517] focus:outline-none cursor-pointer"
                />
              </div>
              <button
                type="button"
                onClick={() => setSelectedDate((d) => shiftVNDateString(d, 1))}
                className="p-1.5 rounded-lg hover:bg-white text-[#424843] transition"
                title="Ngày sau"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {selectedDate !== todayVN && (
              <button
                type="button"
                onClick={() => setSelectedDate(todayVN)}
                className="px-2.5 py-2 rounded-xl border border-[#C5A059]/50 bg-[#FED488]/30 text-[#775A19] text-xs font-bold hover:bg-[#FED488]/50 transition"
              >
                Hôm nay
              </button>
            )}

            <button
              type="button"
              onClick={() => loadData(selectedBranch, selectedDate, viewMode)}
              disabled={loading}
              className="p-2 rounded-xl border border-[#E5E2DD] hover:bg-[#FAF7F2] text-[#424843] transition disabled:opacity-50"
              title="Làm mới lịch"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
            </button>

            <button
              type="button"
              onClick={() =>
                setQuickModal({
                  open: true,
                  date: selectedDate < todayVN ? todayVN : selectedDate,
                  branchId: selectedBranch,
                })
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1B3B2B] hover:bg-[#032517] text-[#FED488] text-xs font-semibold shadow-xs transition"
            >
              <PlusCircle className="w-3.5 h-3.5" />
              <span>Xếp Lịch Trị Liệu Mới</span>
            </button>

            {currentPersona.role !== "THERAPIST" && (
              <Link
                href="/admin/pos"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#C5A059] hover:bg-[#b08c46] text-[#032517] text-xs font-bold shadow-xs transition"
              >
                <Receipt className="w-3.5 h-3.5" />
                <span>Thu Ngân POS</span>
              </Link>
            )}

            <Link
              href="/booking"
              title="Mở trang đặt lịch dành cho khách hàng"
              className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl border border-[#E5E2DD] hover:bg-[#FAF7F2] text-[#424843] text-xs font-medium transition"
            >
              <ExternalLink className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>

        {/* Search & Status Filters Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-[#F0EDE9]">
          <div className="relative flex-1 max-w-xs">
            <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Tìm tên khách, SĐT, mã lịch, KTV..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-[#E5E2DD] bg-[#FAF7F2] text-xs focus:outline-none focus:ring-1 focus:ring-[#C5A059]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="inline-flex p-0.5 rounded-xl bg-[#FAF7F2] border border-[#E5E2DD]">
              {[
                { id: "ALL", label: "Tất cả" },
                { id: "ACTIVE", label: "Chờ & Đang làm" },
                { id: "COMPLETED", label: "Đã hoàn tất" },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id as any)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition ${
                    statusFilter === tab.id
                      ? "bg-[#1B3B2B] text-[#FED488]"
                      : "text-[#424843] hover:text-[#032517]"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {cancelledCount > 0 && (
              <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border border-[#E5E2DD] bg-white text-[11px] text-[#424843] cursor-pointer">
                <input
                  type="checkbox"
                  checked={showCancelled}
                  onChange={(e) => setShowCancelled(e.target.checked)}
                  className="accent-[#1B3B2B]"
                />
                <span>Hiện ca hủy ({cancelledCount})</span>
              </label>
            )}
          </div>
        </div>
      </div>

      {/* 7-Day Date Strip with per-day appointment counts */}
      <DispatchDateStrip
        selectedDate={selectedDate}
        onSelectDate={(dStr) => setSelectedDate(dStr)}
        dateCounts={dateCounts}
        nearestScheduledDate={viewMode === "day" ? nearestScheduledDate : null}
      />

      {/* KPI Bar */}
      <TimelineKpiBar
        cabinOccupancy={`${occupiedAiCabins}/${aiCabins.length} Buồng hoạt động`}
        vipRoomOccupancy={`${occupiedVip}/${vipRooms.length} Phòng có khách`}
        activeTherapists={`${scheduledTherapistCount}/${therapists.length}`}
        therapistsSubtext={
          selectedBranch === "ALL"
            ? `Có lịch ${scopeUnitLabel} / Toàn chuỗi`
            : `Có lịch ${scopeUnitLabel} / Cơ sở`
        }
        waitingCheckin={waitingConfirmedCount}
        waitingSubtext={
          checkedInCount > 0
            ? `+${checkedInCount} khách đã Check-in`
            : `Chờ tiếp đón ${scopeUnitLabel}`
        }
      />

      {/* Main Split Layout: Timeline or Weekly View + Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-8 xl:col-span-8">
          {viewMode === "week" ? (
            <WeeklyScheduleGrid
              selectedDate={selectedDate}
              appointments={filteredAppointments}
              selectedAppointmentId={selectedAppointment?.id || null}
              onSelectAppointment={(apt) => setSelectedAppointment(apt)}
              onOpenDayTimeline={(dStr) => {
                setSelectedDate(dStr);
                setViewMode("day");
              }}
              onQuickBookDate={(dStr) =>
                setQuickModal({
                  open: true,
                  date: dStr,
                  branchId: selectedBranch,
                })
              }
            />
          ) : (
            <TimelineGanttMatrix
              rooms={rooms}
              appointments={filteredAppointments}
              selectedAppointmentId={selectedAppointment?.id || null}
              selectedDate={selectedDate}
              activeInProgressRoomIds={Array.from(liveInProgressSet)}
              onSelectAppointment={(apt) => setSelectedAppointment(apt)}
              onQuickBookSlot={(room, timeStr) =>
                setQuickModal({
                  open: true,
                  date: selectedDate,
                  branchId: room.branch?.id || room.branchId || selectedBranch,
                  roomId: room.id,
                  time: timeStr,
                })
              }
            />
          )}
        </div>

        <div className="lg:col-span-4 xl:col-span-4 sticky top-24">
          <AppointmentInspector
            key={`${selectedAppointment?.id || "empty"}-${selectedAppointment?.updatedAt || ""}`}
            appointment={selectedAppointment}
            rooms={rooms}
            therapists={therapists}
            canReassign={currentPersona.role !== "THERAPIST"}
            onRefresh={() => loadData(selectedBranch, selectedDate, viewMode)}
          />
        </div>
      </div>

      {/* In-Page Quick Dispatch Booking Modal */}
      {quickModal.open && (
        <QuickDispatchModal
          key={`${quickModal.branchId || selectedBranch}-${quickModal.date || selectedDate}-${quickModal.roomId || "any"}-${quickModal.time || "default"}`}
          isOpen={quickModal.open}
          onClose={() => setQuickModal({ open: false })}
          onSuccess={() => loadData(selectedBranch, selectedDate, viewMode)}
          branches={branches}
          categories={categories}
          rooms={rooms}
          therapists={therapists}
          defaultBranchCodeOrId={quickModal.branchId || selectedBranch}
          defaultDate={quickModal.date || selectedDate}
          defaultRoomId={quickModal.roomId}
          defaultTime={quickModal.time}
          canAccessPos={currentPersona.role !== "THERAPIST"}
        />
      )}
    </div>
  );
}
