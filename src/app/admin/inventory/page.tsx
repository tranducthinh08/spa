import React from "react";
import { getInventoryWorkspaceAction } from "@/features/inventory/actions/inventory-actions";
import { getCurrentSessionAction } from "@/features/auth/actions/auth-actions";
import { InventoryClientView } from "./inventory-client-view";

export const dynamic = "force-dynamic";

export default async function InventoryPage() {
  const session = await getCurrentSessionAction();
  const branchFilter =
    session && session.role !== "SUPER_ADMIN" && session.branchId
      ? session.branchId
      : "ALL";

  const res = await getInventoryWorkspaceAction(branchFilter);
  const initialData = res.success && res.data ? res.data : null;

  return <InventoryClientView initialData={initialData} />;
}
