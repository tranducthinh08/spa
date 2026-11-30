import React from "react";
import { getDispatchBoardDataAction } from "@/features/appointments/actions/appointment-actions";
import { getCurrentSessionAction } from "@/features/auth/actions/auth-actions";
import { getVNDateString } from "@/shared/lib/utils";
import { AppointmentsClientView } from "./appointments-client-view";

export const dynamic = "force-dynamic";

export default async function AppointmentsPage() {
  const session = await getCurrentSessionAction();
  const branchFilter =
    session && session.role !== "SUPER_ADMIN" && session.branchId
      ? session.branchId
      : "ALL";
  const initialDate = getVNDateString();

  const dispatchRes = await getDispatchBoardDataAction({
    branchId: branchFilter,
    date: initialDate,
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
      };

  return (
    <AppointmentsClientView
      initialDate={initialDate}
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
    />
  );
}
