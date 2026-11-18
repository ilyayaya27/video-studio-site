import type { Metadata } from "next";
import LiveBooking from "@/components/LiveBooking";
import { publicBookingConfig } from "@/server/public-booking";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Бронирование студии — eyecatcher",
};

export default function BookPage() {
  const config = publicBookingConfig();
  return (
    <>
      <header className="nav">
        <span className="brand">eyecatcher</span>
      </header>
      <main>
        {config ? (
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
