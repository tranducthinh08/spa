import React from "react";
import { getDispatchBoardDataAction } from "@/features/appointments/actions/appointment-actions";
import { getCurrentSessionAction } from "@/features/auth/actions/auth-actions";
import { getVNDateString } from "@/shared/lib/utils";
import { AppointmentsClientView } from "./appointments-client-view";

export const dynamic = "force-dynamic";

export default async function AppointmentsPage(props: {
  searchParams?: Promise<{
    date?: string;
    view?: string;
    appointmentId?: string;
  }>;
}) {
  const searchParams = props.searchParams ? await props.searchParams : {};
  const session = await getCurrentSessionAction();
  const branchFilter =
    session && session.role !== "SUPER_ADMIN" && session.branchId
      ? session.branchId
      : "ALL";

  const rawDate = searchParams.date;
  const initialDate =
    rawDate && /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : getVNDateString();
  const initialViewMode: "day" | "week" =
    searchParams.view === "week" ? "week" : "day";

  const dispatchRes = await getDispatchBoardDataAction({
    branchId: branchFilter,
    date: initialDate,
    viewMode: initialViewMode,
  });

  const data = dispatchRes.success && dispatchRes.data
    ? dispatchRes.data
    : {
        appointments: [],
        rooms: [],
        therapists: [],
        activeInProgressRoomIds: [],
        activeInProgressCount: 0,
        branches: [],
        categories: [],
        dateCounts: {},
        nearestScheduledDate: null,
      };

  return (
    <AppointmentsClientView
      initialDate={initialDate}
      initialViewMode={initialViewMode}
      initialAppointmentId={searchParams.appointmentId}
      initialBranch={
        session && session.role !== "SUPER_ADMIN"
          ? session.branchCode || session.branchId || "LANG_HA"
          : "ALL"
      }
      initialAppointments={data.appointments}
      initialRooms={data.rooms}
      initialTherapists={data.therapists}
      initialActiveInProgressRoomIds={data.activeInProgressRoomIds}
      initialBranches={data.branches}
      initialCategories={data.categories}
      initialDateCounts={data.dateCounts}
      initialNearestScheduledDate={data.nearestScheduledDate}
    />
  );
}
