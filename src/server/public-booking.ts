import { ApiError } from "./http";

function parseUrl(value: string | undefined): URL | null {
  try {
    const url = new URL(value ?? "");
    const localHttp = url.protocol === "http:" && url.hostname === "127.0.0.1";
    if ((!localHttp && url.protocol !== "https:") || url.username || url.password)
      return null;
    return url;
  } catch {
    return null;
  }
}

/** Public booking needs a separate HTTPS origin and the operator's policy. */
export function publicBookingConfig() {
  const origin = parseUrl(process.env.PUBLIC_BOOKING_ORIGIN);
  const policy = parseUrl(process.env.PUBLIC_BOOKING_POLICY_URL);
  const privateOrigin = parseUrl(process.env.APP_ORIGIN);
  if (
    process.env.BOOKING_MODE !== "database" ||
    !origin ||
    origin.pathname !== "/" ||
    origin.search ||
    origin.hash ||
    (origin.hostname !== "127.0.0.1" &&
      origin.hostname === privateOrigin?.hostname) ||
    !policy
  )
    return null;
  return { origin: origin.origin, policyUrl: policy.href };
}

export function requirePublicBooking() {
  const config = publicBookingConfig();
  if (!config)
    throw new ApiError(404, "NOT_FOUND", "Онлайн-запись пока недоступна.");
  return config;
}
