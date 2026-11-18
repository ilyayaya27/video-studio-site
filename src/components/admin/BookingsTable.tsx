"use client";

import { useMemo, useState } from "react";
import type { StudioBooking, StudioService } from "@/lib/contracts";
import { adminRequest, displayMoscow, requestMessage } from "./api";

const statusLabels = {
  pending: "Ожидает подтверждения",
  confirmed: "Подтверждена",
  cancelled: "Отменена",
} satisfies Record<StudioBooking["status"], string>;

type BookingAction = "confirmed" | "cancelled";

/** Compare a UTC booking timestamp to the date filter using the studio's local day. */
function dayMoscow(value: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Moscow",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(value));
  const get = (type: string) => parts.find((part) => part.type === type)?.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

export default function BookingsTable({
  bookings,
  services,
  onSaved,
}: {
  bookings: StudioBooking[];
  services: StudioService[];
  onSaved: () => Promise<void>;
}) {
  const [status, setStatus] = useState("all");
  const [service, setService] = useState("");
  const [date, setDate] = useState("");
  const [search, setSearch] = useState("");
  const [updating, setUpdating] = useState<{
    id: string;
    action: BookingAction;
  } | null>(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const query = search.trim().toLocaleLowerCase("ru-RU");
  const shown = useMemo(
    () =>
      bookings.filter(
        (booking) =>
          (status === "all" || booking.status === status) &&
          (!service || booking.serviceId === service) &&
          (!date || dayMoscow(booking.startsAt) === date) &&
          (!query ||
            [
              booking.customerName,
              booking.customerPhone ?? "",
              booking.customerTelegram ? `@${booking.customerTelegram}` : "",
              booking.reference,
            ].some((value) => value.toLocaleLowerCase("ru-RU").includes(query))),
      ),
    [bookings, status, service, date, query],
  );
  async function updateBooking(booking: StudioBooking, action: BookingAction) {
    const time = displayMoscow(booking.startsAt);
    const question =
      action === "confirmed"
        ? `Подтвердить заявку ${booking.reference} на ${time} МСК? Время будет забронировано.`
        : booking.status === "pending"
          ? `Отклонить заявку ${booking.reference} на ${time} МСК?`
          : `Отменить бронь ${booking.reference} на ${time} МСК? Отмена освободит время.`;
    if (!window.confirm(question)) return;

    setUpdating({ id: booking.id, action });
    setError("");
    setSuccess("");
    try {
      await adminRequest<{ booking: StudioBooking }>(
        `/api/admin/bookings/${encodeURIComponent(booking.id)}`,
        { method: "PATCH", body: JSON.stringify({ status: action }) },
      );
      setSuccess(
        action === "confirmed"
          ? `Заявка ${booking.reference} подтверждена.`
          : booking.status === "pending"
            ? `Заявка ${booking.reference} отклонена.`
            : `Бронь ${booking.reference} отменена.`,
      );
      await onSaved();
    } catch (cause) {
      setError(requestMessage(cause));
    } finally {
      setUpdating(null);
    }
  }
  return (
    <>
      <p className="admin-muted">
        Ближайшие и недавние заявки и брони. Фильтры работают внутри загруженного списка.
        Время указано по Москве. Заявки занимают время только после подтверждения.
      </p>
      <div className="admin-filters">
        <label>
          Статус
          <select
            value={status}
            onChange={(event) => setStatus(event.target.value)}
          >
            <option value="all">Все статусы</option>
            <option value="pending">Ожидают подтверждения</option>
            <option value="confirmed">Подтверждены</option>
            <option value="cancelled">Отменены</option>
          </select>
        </label>
        <label>
          Услуга
          <select
            value={service}
            onChange={(event) => setService(event.target.value)}
          >
            <option value="">Все услуги</option>
            {services.map((item) => (
              <option value={item.id} key={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Дата, МСК
          <input
            type="date"
            value={date}
            onChange={(event) => setDate(event.target.value)}
          />
        </label>
        <label>
          Поиск по брони
          <input
            type="search"
            name="booking-search"
            autoComplete="off"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Имя, телефон, @ник, номер"
          />
        </label>
      </div>
      <p className="admin-error" role="alert">
        {error}
      </p>
      <p className="admin-success" role="status">
        {success}
      </p>
      <p className="admin-table-hint">
        ↔ Прокрути таблицу вправо, чтобы увидеть клиента и действия.
      </p>
      <p className="admin-small admin-muted" role="status">
        Показано {shown.length} из {bookings.length} загруженных записей.
      </p>
      {shown.length === 0 ? (
        <p className="admin-empty">
          Подходящих записей в загруженном списке нет.
        </p>
      ) : (
        <div
          className="admin-table-scroll"
          role="region"
          aria-label="Бронирования, таблица с горизонтальной прокруткой"
          tabIndex={0}
        >
          <table className="admin-bookings-table">
            <caption className="admin-visually-hidden">
              Бронирования студии по московскому времени
            </caption>
            <thead>
              <tr>
                <th scope="col">Запись</th>
                <th scope="col">Дата и время, МСК</th>
                <th scope="col">Клиент</th>
                <th scope="col">Статус</th>
                <th scope="col">Действия</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((booking) => (
                <tr key={booking.id}>
                  <td>
                    <strong>{booking.reference}</strong>
                    <span>{booking.serviceName}</span>
                    {booking.priceRub !== null && (
                      <span className="admin-muted">
                        Тариф {" "}
                        {new Intl.NumberFormat("ru-RU", {
                          style: "currency",
                          currency: "RUB",
                          maximumFractionDigits: 2,
                        }).format(booking.priceRub)}
                      </span>
                    )}
                  </td>
                  <td>
                    <span>{displayMoscow(booking.startsAt)}</span>
                    <span>до {displayMoscow(booking.endsAt)}</span>
                  </td>
                  <td>
                    <strong>{booking.customerName}</strong>
                    {booking.customerPhone && (
                      <span>{booking.customerPhone}</span>
                    )}
                    {booking.customerTelegram && (
                      <span className="admin-telegram">
                        @{booking.customerTelegram}
                      </span>
                    )}
                  </td>
                  <td>
                    <span
                      className={`admin-status admin-status-${booking.status}`}
                    >
                      {statusLabels[booking.status]}
                    </span>
                  </td>
                  <td>
                    {booking.status === "cancelled" ? (
                      <span className="admin-muted">Отменена</span>
                    ) : (
                      <div className="admin-booking-actions">
                        {booking.status === "pending" && (
                          <button
                            type="button"
                            className="admin-secondary"
                            disabled={updating !== null}
                            onClick={() => updateBooking(booking, "confirmed")}
                          >
                            {updating?.id === booking.id &&
                            updating.action === "confirmed"
                              ? "Подтверждаем…"
                              : "Подтвердить"}
                          </button>
                        )}
                        <button
                          type="button"
                          className="admin-danger"
                          disabled={updating !== null}
                          onClick={() => updateBooking(booking, "cancelled")}
                        >
                          {updating?.id === booking.id &&
                          updating.action === "cancelled"
                            ? "Отменяем…"
                            : booking.status === "pending"
                              ? "Отклонить"
                              : "Отменить"}
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
