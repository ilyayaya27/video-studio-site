import type { Metadata } from "next";
import { headers } from "next/headers";
import LiveBooking from "@/components/LiveBooking";
import { publicBookingConfig } from "@/server/public-booking";
import { identifier, instant, integer } from "@/server/validation";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Бронирование студии — eyecatcher",
};

type Query = Record<string, string | string[] | undefined>;

function previewSelection(query: Query) {
  if (typeof query.durationMinutes !== "string") return undefined;
  try {
    return {
      serviceId: identifier(query.serviceId),
      durationMinutes: integer(Number(query.durationMinutes), 15, 720),
      startsAt: instant(query.startsAt).toISOString(),
    };
  } catch {
    return undefined;
  }
}

export default async function BookPage({ searchParams }: { searchParams: Promise<Query> }) {
  const config = publicBookingConfig();
  const privateOrigin = process.env.APP_ORIGIN;
  const host = (await headers()).get("host");
  const preview =
    process.env.BOOKING_MODE === "database" &&
    Boolean(privateOrigin) &&
    host === URL.parse(privateOrigin ?? "")?.host;
  return (
    <>
      <header className="nav">
        <span className="brand">eyecatcher</span>
      </header>
      <main>
        {preview ? (
          <LiveBooking requestPreview initialSelection={previewSelection(await searchParams)} />
        ) : config ? (
          <LiveBooking requestPolicyUrl={config.policyUrl} />
        ) : (
          <section className="section" aria-labelledby="booking-closed">
            <h1 id="booking-closed">Онлайн-запись пока закрыта</h1>
          </section>
        )}
      </main>
    </>
  );
}
