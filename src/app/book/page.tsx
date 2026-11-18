import type { Metadata } from "next";
import { headers } from "next/headers";
import LiveBooking from "@/components/LiveBooking";
import { publicBookingConfig } from "@/server/public-booking";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Бронирование студии — eyecatcher",
};

export default async function BookPage() {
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
          <LiveBooking requestPreview />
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
