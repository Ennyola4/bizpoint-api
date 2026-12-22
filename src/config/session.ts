export const SESSION_COOKIE_NAME = "bizpoint_session";
export const SESSION_DURATION_MS = 10 * 60 * 1000;

export function getSessionCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: process.env.NODE_ENV === "production" ? ("none" as const) : ("lax" as const),
    path: "/",
  };
}
