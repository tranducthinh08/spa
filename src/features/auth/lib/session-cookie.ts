import { cookies } from "next/headers";
import { SESSION_COOKIE_NAME, SessionPayload, signSession } from "./auth-session";

export async function issueSessionCookie(
  payload: Omit<SessionPayload, "exp">
): Promise<void> {
  const token = await signSession(payload);
  try {
    const cookieStore = await cookies();
    cookieStore.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 86400,
      sameSite: "lax",
    });
  } catch {
    // Ignore outside HTTP request context (e.g. standalone CLI scripts)
  }
}
