import React, { Suspense } from "react";
import { RoleProvider } from "@/shared/components/role-switcher-bar";
import { AdminShell } from "@/widgets/admin-layout/admin-shell";
import {
  getCurrentSessionAction,
  getDemoPersonasAction,
} from "@/features/auth/actions/auth-actions";
import { getBranchOptionsAction } from "@/features/branches/actions/branch-actions";

export const dynamic = "force-dynamic";

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [session, branchesRes, demoPersonasRes] = await Promise.all([
    getCurrentSessionAction(),
    getBranchOptionsAction(),
    getDemoPersonasAction(),
  ]);

  const initialBranches = branchesRes.success && branchesRes.data
    ? branchesRes.data.map((b: { code: string; name: string }) => ({
        code: b.code,
        name: b.name,
      }))
    : [];

  const initialDemoPersonas =
    demoPersonasRes.success && demoPersonasRes.data.length > 0
      ? demoPersonasRes.data
      : undefined;

  return (
    <Suspense fallback={<div className="min-h-screen bg-[#FCF9F4] flex items-center justify-center text-xs text-[#775A19]">Đang tải...</div>}>
      <RoleProvider
        initialSession={session}
        initialDemoPersonas={initialDemoPersonas}
      >
        <AdminShell initialBranches={initialBranches}>{children}</AdminShell>
      </RoleProvider>
    </Suspense>
  );
}
