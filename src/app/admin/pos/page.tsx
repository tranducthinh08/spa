import React from "react";
import { getPosTerminalDataAction } from "@/features/pos/actions/pos-terminal-actions";
import { getCurrentSessionAction } from "@/features/auth/actions/auth-actions";
import { PosClientView } from "./pos-client-view";

export const dynamic = "force-dynamic";

export default async function PosPage(props: {
  searchParams?: Promise<{
    appointmentId?: string;
    tab?: string;
    invoiceId?: string;
  }>;
}) {
  const searchParams = props.searchParams ? await props.searchParams : {};
  const focusAppointmentId = searchParams.appointmentId;
  const initialTab =
    searchParams.tab === "packages" || searchParams.tab === "history"
      ? searchParams.tab
      : searchParams.invoiceId
      ? "history"
      : "checkout";

  const session = await getCurrentSessionAction();
  const branchFilter =
    session && session.role !== "SUPER_ADMIN" && session.branchId
      ? session.branchId
      : "ALL";

  const res = await getPosTerminalDataAction(branchFilter, focusAppointmentId);
  const data = res.success && res.data ? res.data : {
    appointments: [],
    packageServices: [],
    customers: [],
    branches: [],
    todayInvoices: [],
  };

  return (
    <PosClientView
      initialAppointments={data.appointments}
      initialPackageServices={data.packageServices}
      initialCustomers={data.customers}
      initialBranches={data.branches}
      initialInvoices={data.todayInvoices}
      initialAppointmentId={focusAppointmentId}
      initialTab={initialTab}
      initialInvoiceId={searchParams.invoiceId}
    />
  );
}
