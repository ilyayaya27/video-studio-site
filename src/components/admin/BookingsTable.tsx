"use client";

import { useMemo, useState } from "react";
import type { StudioBooking, StudioService } from "@/lib/contracts";
import { adminRequest, displayMoscow, requestMessage } from "./api";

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
  onSaved: () => void;
}) {
  const [status, setStatus] = useState("all");
  const [service, setService] = useState("");
  const [date, setDate] = useState("");
  const [search, setSearch] = useState("");
  const [pending, setPending] = useState<string | null>(null);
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
  async function cancel(booking: StudioBooking) {
    if (
      !window.confirm(
        `Отменить тестовую запись ${booking.reference} на ${displayMoscow(booking.startsAt)} МСК? Отмена освободит время. Оплаты и возврата денег в тесте нет.`,
      )
    )
      return;
    setPending(booking.id);
    setError("");
    setSuccess("");
    try {
      await adminRequest<{ booking: StudioBooking }>(
        `/api/admin/bookings/${encodeURIComponent(booking.id)}`,
        { method: "PATCH", body: JSON.stringify({ status: "cancelled" }) },
      );
      setSuccess(`Тестовая запись ${booking.reference} отменена.`);
      onSaved();
    } catch (cause) {
      setError(requestMessage(cause));
    } finally {
      setPending(null);
    }
  }
  return (
    <>
      <p className="admin-muted">
        Ближайшие и недавние тестовые записи из ограниченной серверной выборки.
        Фильтры ниже работают внутри загруженного списка. Все даты — МСК.
      </p>
      <div className="admin-filters">
        <label>
          Статус
          <select
            value={status}
            onChange={(event) => setStatus(event.target.value)}
          >
            <option value="all">Все статусы</option>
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
          aria-label="Тестовые записи, таблица с горизонтальной прокруткой"
          tabIndex={0}
        >
          <table className="admin-bookings-table">
            <caption className="admin-visually-hidden">
              Тестовые записи студии; время московское
            </caption>
            <thead>
              <tr>
                <th scope="col">Запись</th>
                <th scope="col">Дата и время, МСК</th>
                <th scope="col">Клиент</th>
                <th scope="col">Статус</th>
                <th scope="col">Действие</th>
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
                        Тестовый тариф:{" "}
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
                      {booking.status === "confirmed"
                        ? "Подтверждена"
                        : "Отменена"}
                    </span>
                  </td>
                  <td>
                    {booking.status === "confirmed" ? (
                      <button
                        type="button"
                        className="admin-danger"
                        disabled={pending !== null}
                        onClick={() => cancel(booking)}
                      >
                        {pending === booking.id ? "Отменяем…" : "Отменить"}
                      </button>
                    ) : (
                      <span className="admin-muted">Отменена</span>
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
