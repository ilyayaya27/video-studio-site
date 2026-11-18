export type StudioService = {
  id: string;
  name: string;
  description: string;
  active: boolean;
  priceRub: number | null;
  minDurationMinutes: number;
  maxDurationMinutes: number;
  stepMinutes: number;
  bufferMinutes: number;
};
/** weekday: 0=Sunday through 6=Saturday; hours are local Moscow time. */
export type WeeklyHours = {
  weekday: number;
  opensAt: string | null;
  closesAt: string | null;
};
export type StudioBlock = {
  id: string;
  startsAt: string;
  endsAt: string;
  note: string;
};
export type StudioBooking = {
  id: string;
  reference: string;
  serviceId: string;
  serviceName: string;
  customerName: string;
  // Bookings created before the contact migration have neither field.
  customerPhone: string | null;
  customerTelegram: string | null;
  startsAt: string;
  endsAt: string;
  status: "pending" | "confirmed" | "cancelled";
  priceRub: number | null;
  createdAt: string;
  isTest: boolean;
};
/** Public booking response. Keep contact details in the authenticated admin API. */
export type BookingReceipt = Pick<
  StudioBooking,
  | "id"
  | "reference"
  | "serviceName"
  | "startsAt"
  | "endsAt"
  | "status"
  | "isTest"
>;
export type Catalog = {
  services: StudioService[];
  hours: WeeklyHours[];
  resourceLabel: string;
  timeZone: "Europe/Moscow";
  isTest: true;
};
export type Availability = {
  // date is a Moscow calendar date. Slot boundaries are ISO timestamps.
  date: string;
  timeZone: "Europe/Moscow";
  slots: { startsAt: string; endsAt: string; available: boolean }[];
  isTest: true;
};
export type BookingInput = {
  serviceId: string;
  durationMinutes: number;
  startsAt: string;
  customerName: string;
  customerPhone: string;
  customerTelegram: string;
  idempotencyKey: string;
};
export type AdminSnapshot = {
  services: StudioService[];
  hours: WeeklyHours[];
  blocks: StudioBlock[];
  bookings: StudioBooking[];
  resourceLabel: string;
  isTest: true;
};
export type ApiErrorBody = { error: string; code?: string };
