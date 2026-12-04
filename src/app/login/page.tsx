import React, { Suspense } from "react";
import { getDemoPersonasAction } from "@/features/auth/actions/auth-actions";
import { LoginForm } from "@/features/auth/ui/login-form";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const res = await getDemoPersonasAction();
  const initialDemoPersonas = res.success ? res.data : [];

  return (
    <Suspense fallback={<div className="p-10 text-center text-white">Đang tải...</div>}>
      <LoginForm initialDemoPersonas={initialDemoPersonas} />
    </Suspense>
  );
}
