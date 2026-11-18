"use client";

import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type MouseEvent,
} from "react";
import type {
  Availability,
  BookingInput,
  BookingReceipt,
  Catalog,
  StudioService,
} from "@/lib/contracts";
import { calendarDate, formatMonthRange, moscowToday } from "@/lib/booking";
import "./live-booking.css";

const DAYS_PER_PAGE = 7;
const BOOKING_DAYS = 60;
const LAST_PAGE = Math.floor((BOOKING_DAYS - 1) / DAYS_PER_PAGE);
const TIME_ZONE = "Europe/Moscow";
type Slot = Availability["slots"][number];
export type BookingSelection = {
  serviceId: string;
  durationMinutes: number;
  startsAt: string;
};

type ApiFailure = Error & { status: number; code?: string };

function addDays(day: string, count: number) {
  const value = calendarDate(day);
  value.setUTCDate(value.getUTCDate() + count);
  return value.toISOString().slice(0, 10);
}

function clock(value: string) {
  return new Intl.DateTimeFormat("ru-RU", {
    timeZone: TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

function longDate(value: string) {
  return new Intl.DateTimeFormat("ru-RU", {
    timeZone: TIME_ZONE,
    weekday: "short",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date(value));
}

function durationLabel(minutes: number) {
  if (minutes % 60 === 0)
    return new Intl.NumberFormat("ru-RU", {
      style: "unit",
      unit: "hour",
      unitDisplay: "long",
    }).format(minutes / 60);
  return new Intl.NumberFormat("ru-RU", {
    style: "unit",
    unit: "minute",
    unitDisplay: "long",
  }).format(minutes);
}

function serviceDurations(service: StudioService | null): number[] {
  if (
    !service ||
    service.stepMinutes <= 0 ||
    service.maxDurationMinutes < service.minDurationMinutes
  )
    return [];
  const result: number[] = [];
  for (
    let value = service.minDurationMinutes;
    value <= service.maxDurationMinutes && result.length < 100;
    value += service.stepMinutes
  )
    result.push(value);
  return result;
}

async function jsonResponse<T>(response: Response): Promise<T> {
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    body = null;
  }
  if (!response.ok) {
    const known =
      body && typeof body === "object"
        ? (body as { error?: unknown; code?: unknown })
        : {};
    const message =
      response.status >= 500
        ? "Сервис записи временно недоступен. Попробуй ещё раз позже."
        : typeof known.error === "string"
          ? known.error.slice(0, 300)
          : "Не удалось выполнить запрос. Проверь выбор и попробуй ещё раз.";
    const error = new Error(message) as ApiFailure;
    error.status = response.status;
    if (typeof known.code === "string") error.code = known.code;
    throw error;
  }
  return body as T;
}

function userError(error: unknown, fallback: string) {
  return error instanceof Error && "status" in error ? error.message : fallback;
}

export default function LiveBooking({
  requestPolicyUrl,
  requestPreview = false,
  availabilityOnly = false,
  initialSelection,
}: {
  requestPolicyUrl?: string;
  requestPreview?: boolean;
  availabilityOnly?: boolean;
  initialSelection?: BookingSelection;
}) {
  const requestMode = requestPreview || Boolean(requestPolicyUrl);
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [catalogRevision, setCatalogRevision] = useState(0);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [serviceId, setServiceId] = useState("");
  const [duration, setDuration] = useState(initialSelection?.durationMinutes ?? 0);
  const [today, setToday] = useState<string | null>(null);
  const [day, setDay] = useState<string | null>(null);
  const [pageIndex, setPageIndex] = useState(0);
  const [availability, setAvailability] = useState<Availability | null>(null);
  const [availabilityError, setAvailabilityError] = useState<string | null>(
    null,
  );
  const [availabilityLoading, setAvailabilityLoading] = useState(false);
  const [availabilityRevision, setAvailabilityRevision] = useState(0);
  const [selectedSlot, setSelectedSlot] = useState<Slot | null>(null);
  const [customerName, setCustomerName] = useState(requestPreview ? "Борис Доу" : "");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerTelegram, setCustomerTelegram] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<BookingReceipt | null>(null);
  const pendingFormat = useRef<string | null>(initialSelection?.serviceId ?? null);
  const selectionToRestore = useRef(initialSelection);
  const [handoffToken, setHandoffToken] = useState<string | null>(null);
  const [handoffError, setHandoffError] = useState("");
  const [handoffLoading, setHandoffLoading] = useState(false);
  const submittingRef = useRef(false);
  const idempotencyRef = useRef<{ fingerprint: string; key: string } | null>(
    null,
  );
  const dialogRef = useRef<HTMLDialogElement>(null);

  const service =
    catalog?.services.find((item) => item.id === serviceId) ?? null;
  const durations = serviceDurations(service);
  const firstDayIndex = pageIndex * DAYS_PER_PAGE;
  const days = today
    ? Array.from(
        { length: Math.min(DAYS_PER_PAGE, BOOKING_DAYS - firstDayIndex) },
        (_, index) => addDays(today, firstDayIndex + index),
      )
    : [];
  const lastBookableDay = today ? addDays(today, BOOKING_DAYS - 1) : null;
  // A selected slot is usable only while the latest response still lists it as free.
  const validSelection = Boolean(
    selectedSlot &&
      !availabilityLoading &&
      !availabilityError &&
      availability?.slots.some(
        (slot) => slot.startsAt === selectedSlot.startsAt && slot.available,
      ),
  );

  // Resolve today's Moscow date after hydration to keep initial renders aligned.
  useEffect(() => {
    const date = moscowToday(new Date());
    const selection = selectionToRestore.current;
    const selectedDay = selection ? moscowToday(new Date(selection.startsAt)) : date;
    const offset = (calendarDate(selectedDay).getTime() - calendarDate(date).getTime()) / 86_400_000;
    setToday(date);
    if (offset >= 0 && offset < BOOKING_DAYS) {
      setDay(selectedDay);
      setPageIndex(Math.floor(offset / DAYS_PER_PAGE));
    } else {
      selectionToRestore.current = undefined;
      setDay(date);
    }
  }, []);

  useEffect(() => {
    if (!availabilityOnly) return;
    const token = window.location.hash.match(/^#booking-preview=([a-f0-9]{64})$/)?.[1];
    if (token) {
      setHandoffToken(token);
      window.history.replaceState(window.history.state, "", "#booking");
      document.getElementById("booking")?.scrollIntoView();
    }
  }, [availabilityOnly]);

  useEffect(() => {
    const controller = new AbortController();
    setCatalogLoading(true);
    setCatalogError(null);
    fetch("/api/catalog", {
      cache: "no-store",
      credentials: "same-origin",
      signal: controller.signal,
    })
      .then((response) => jsonResponse<Catalog>(response))
      .then((data) => {
        if (controller.signal.aborted) return;
        if (
          !data ||
          !Array.isArray(data.services) ||
          !Array.isArray(data.hours) ||
          data.isTest !== true
        )
          throw new Error("Invalid catalog");
        setCatalog(data);
        setServiceId((current) => {
          if (
            pendingFormat.current &&
            data.services.some((item) => item.id === pendingFormat.current)
          )
            return pendingFormat.current;
          return data.services.some((item) => item.id === current)
            ? current
            : (data.services[0]?.id ?? "");
        });
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          setCatalog(null);
          setCatalogError(
            userError(
              error,
              "Не удалось загрузить форматы съёмки. Проверь подключение и попробуй снова.",
            ),
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setCatalogLoading(false);
      });
    return () => controller.abort();
  }, [catalogRevision]);

  // A format card can be clicked before the catalog arrives. Remember the ID and
  // let the catalog decide whether that service is currently bookable.
  useEffect(() => {
    const onFormat = (event: Event) => {
      const requested = (event as CustomEvent<unknown>).detail;
      if (typeof requested !== "string") return;
      pendingFormat.current = requested;
      if (catalog?.services.some((item) => item.id === requested)) {
        setServiceId(requested);
        setSelectedSlot(null);
      }
    };
    window.addEventListener("studio:format", onFormat);
    return () => window.removeEventListener("studio:format", onFormat);
  }, [catalog]);

  useEffect(() => {
    if (!service) return;
    const choices = serviceDurations(service);
    setDuration((current) =>
      choices.includes(current)
        ? current
        : choices.includes(120)
          ? 120
          : (choices[0] ?? 0),
    );
    setSelectedSlot(null);
  }, [service]);

  // Availability is tied to this service, date and duration. Abort the previous
  // request when any of these changes, so stale results can't restore old slots.
  useEffect(() => {
    setSelectedSlot(null);
    setAvailability(null);
    setAvailabilityError(null);
    if (!service || !day || !serviceDurations(service).includes(duration)) {
      setAvailabilityLoading(false);
      return;
    }
    const controller = new AbortController();
    setAvailabilityLoading(true);
    const query = new URLSearchParams({
      serviceId: service.id,
      date: day,
      durationMinutes: String(duration),
    });
    fetch(`/api/availability?${query}`, {
      cache: "no-store",
      credentials: "same-origin",
      signal: controller.signal,
    })
      .then((response) => jsonResponse<Availability>(response))
      .then((data) => {
        if (controller.signal.aborted) return;
        if (
          !data ||
          data.date !== day ||
          data.isTest !== true ||
          !Array.isArray(data.slots)
        )
          throw new Error("Invalid availability");
        setAvailability(data);
        const selection = selectionToRestore.current;
        if (selection) {
          selectionToRestore.current = undefined;
          if (selection.serviceId === service.id && selection.durationMinutes === duration) {
            const slot = data.slots.find(
              (candidate) => candidate.available && candidate.startsAt === selection.startsAt,
            );
            if (slot) {
              setSelectedSlot(slot);
              dialogRef.current?.showModal();
            }
          }
        }
      })
      .catch((error) => {
        if (!controller.signal.aborted)
          setAvailabilityError(
            userError(
              error,
              "Не удалось загрузить свободное время. Попробуй обновить расписание.",
            ),
          );
      })
      .finally(() => {
        if (!controller.signal.aborted) setAvailabilityLoading(false);
      });
    return () => controller.abort();
  }, [service, duration, day, availabilityRevision]);

  function chooseDay(value: string) {
    setDay(value);
    setSelectedSlot(null);
    if (today) {
      const difference = Math.round(
        (calendarDate(value).getTime() - calendarDate(today).getTime()) /
          86_400_000,
      );
      setPageIndex(
        Math.max(
          0,
          Math.min(LAST_PAGE, Math.floor(difference / DAYS_PER_PAGE)),
        ),
      );
    }
  }

  function changePage(value: number) {
    if (!today || value < 0 || value > LAST_PAGE) return;
    setPageIndex(value);
    setDay(addDays(today, value * DAYS_PER_PAGE));
    setSelectedSlot(null);
  }

  function openDialog() {
    if (!validSelection || submittingRef.current) return;
    setSubmitError(null);
    setReceipt(null);
    dialogRef.current?.showModal();
  }

  async function continueInPreview() {
    if (!handoffToken || !validSelection || !selectedSlot || handoffLoading) return;
    setHandoffLoading(true);
    setHandoffError("");
    try {
      const response = await fetch("/api/booking-preview-link", {
        headers: { Authorization: `Bearer ${handoffToken}` },
        credentials: "omit",
        cache: "no-store",
      });
      const { href } = await jsonResponse<{ href: string }>(response);
      const target = new URL(href);
      if (target.protocol !== "https:" || target.pathname !== "/book")
        throw new Error("Invalid preview URL");
      target.search = new URLSearchParams({
        serviceId,
        durationMinutes: String(duration),
        startsAt: selectedSlot.startsAt,
      }).toString();
      window.location.assign(target);
    } catch {
      setHandoffError("Не удалось открыть форму. Обнови ссылку для проверки и попробуй снова.");
      setHandoffLoading(false);
    }
  }

  function closeDialog() {
    if (!submittingRef.current) dialogRef.current?.close();
  }

  // Keep the contacts when a visitor closes the form to choose another slot.
  function onDialogClosed() {
    if (receipt) {
      setReceipt(null);
      setCustomerName(requestPreview ? "Борис Доу" : "");
      setCustomerPhone("");
      setCustomerTelegram("");
      idempotencyRef.current = null;
    }
  }

  function closeOnBackdrop(event: MouseEvent<HTMLDialogElement>) {
    if (event.target !== event.currentTarget || submittingRef.current) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    if (
      event.clientX < bounds.left ||
      event.clientX > bounds.right ||
      event.clientY < bounds.top ||
      event.clientY > bounds.bottom
    )
      closeDialog();
  }

  async function submitBooking(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submittingRef.current || !service || !selectedSlot || !validSelection)
      return;
    submittingRef.current = true;
    setSubmitting(true);
    setSubmitError(null);
    const draft = {
      serviceId: service.id,
      durationMinutes: duration,
      startsAt: selectedSlot.startsAt,
      customerName: customerName.trim(),
      customerPhone: customerPhone.trim(),
      customerTelegram: customerTelegram.trim(),
    };
    // Reuse the key when retrying the same submission after a timeout. A changed
    // slot or contact creates a new attempt.
    const fingerprint = JSON.stringify(draft);
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 20_000);
    try {
      if (idempotencyRef.current?.fingerprint !== fingerprint)
        idempotencyRef.current = { fingerprint, key: crypto.randomUUID() };
      const input: BookingInput = {
        ...draft,
        idempotencyKey: idempotencyRef.current.key,
      };
      const response = await fetch(
        requestPreview
          ? "/api/booking-preview"
          : requestMode
            ? "/api/public/requests"
            : "/api/bookings",
        {
          method: "POST",
          credentials: requestMode ? "omit" : "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(input),
          signal: controller.signal,
        },
      );
      const result = await jsonResponse<{ booking: BookingReceipt }>(response);
      if (
        !result.booking?.reference ||
        result.booking.isTest !== (requestPreview || !requestMode)
      )
        throw new Error("Invalid receipt");
      setReceipt(result.booking);
      setAvailabilityRevision((value) => value + 1);
    } catch (error) {
      const status = (error as Partial<ApiFailure> | null)?.status;
      if (status === 409) {
        // Another request can take the slot after it was shown. Refresh the
        // calendar and keep the form values for the next selection.
        setSubmitError(
          "Это время уже занято или выбор изменился. Закрой окно и выбери другое время. Введённые контакты останутся в форме.",
        );
        setSelectedSlot(null);
        setAvailabilityRevision((value) => value + 1);
      } else {
        setSubmitError(
          userError(
            error,
            "Подтверждение не получено. Попробуй отправить тот же выбор ещё раз: повторный запрос не создаст вторую бронь.",
          ),
        );
      }
    } finally {
      window.clearTimeout(timeout);
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  const availabilityNote = availabilityLoading
    ? "Проверяем расписание…"
    : selectedSlot && validSelection
      ? `Сессия до ${clock(selectedSlot.endsAt)}. Время подготовки и условия услуги уточняются отдельно.`
      : availability?.slots.some((slot) => slot.available)
        ? "Зачёркнутое время недоступно для выбранной длительности."
        : availability
          ? "На эту дату свободного времени нет. Выбери другой день."
          : "Выбери формат, длительность и дату.";

  return (
    <>
      <section
        id="booking"
        className="booking section live-booking"
        aria-labelledby="booking-title"
      >
        <div className="section-kicker">
          <span>[ 04 / ЗАПЛАНИРУЕМ СЪЁМКУ ]</span>
          <span>
            <i className="led" aria-hidden="true" />{" "}
            {availabilityOnly ? "РАСПИСАНИЕ" : "БРОНИРОВАНИЕ"}
          </span>
        </div>
        <div className="section-heading">
          <h2 id="booking-title">
            ТВОЁ ВРЕМЯ
            <br />
            <span>БЫТЬ В КАДРЕ.</span>
          </h2>
          <p>Выбери формат, длительность и свободное время.</p>
        </div>
        {catalogLoading ? (
          <p className="booking-help" role="status">
            Загружаем форматы съёмки…
          </p>
        ) : catalogError ? (
          <div className="live-error" role="alert">
            <p>{catalogError}</p>
            <button
              type="button"
              className="text-button"
              onClick={() => setCatalogRevision((value) => value + 1)}
            >
              Загрузить снова ↻
            </button>
          </div>
        ) : catalog && catalog.services.length === 0 ? (
          <p className="booking-help" role="status">
            Пока нет доступных форматов съёмки. Администратор может добавить или
            включить услуги.
          </p>
        ) : (
          <div className="booking-panel">
            <div className="booking-choice">
              <h3 className="booking-step" id="format-label">
                01 / Формат съёмки
              </h3>
              <div
                className="service-buttons"
                role="group"
                aria-labelledby="format-label"
              >
                {catalog?.services.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    data-service={item.id}
                    className={item.id === serviceId ? "selected" : undefined}
                    aria-pressed={item.id === serviceId}
                    onClick={() => {
                      setServiceId(item.id);
                      setSelectedSlot(null);
                    }}
                  >
                    {item.name}
                  </button>
                ))}
              </div>
              <p id="format-hint" className="booking-help">
                {service?.description}
              </p>
              <h3 className="booking-step" id="duration-label">
                02 / Длительность сессии
              </h3>
              {durations.length <= 6 ? (
                <div
                  className="durations"
                  role="group"
                  aria-labelledby="duration-label"
                >
                  {durations.map((value) => (
                    <button
                      key={value}
                      type="button"
                      data-duration={value}
                      className={value === duration ? "selected" : undefined}
                      aria-pressed={value === duration}
                      onClick={() => {
                        setDuration(value);
                        setSelectedSlot(null);
                      }}
                    >
                      {durationLabel(value)}
                    </button>
                  ))}
                </div>
              ) : (
                <label className="live-duration-select">
                  Время в студии
                  <select
                    aria-labelledby="duration-label"
                    value={duration}
                    onChange={(event) => {
                      setDuration(Number(event.target.value));
                      setSelectedSlot(null);
                    }}
                  >
                    {durations.map((value) => (
                      <option key={value} value={value}>
                        {durationLabel(value)}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <p className="booking-help">
                Длительность готового видео и состав пакета согласуем отдельно.
                {availabilityOnly
                  ? " Здесь можно посмотреть свободное время."
                  : requestMode
                  ? " Студия закрепит выбранное время после подтверждения."
                  : " Бронируется выбранный интервал в студии."}
              </p>
              {!requestMode && (
                <button
                  type="button"
                  className="text-button"
                  onClick={() =>
                    window.dispatchEvent(
                      new CustomEvent("studio:inquiry", {
                        detail: "Помощь с форматом съёмки",
                      }),
                    )
                  }
                >
                  Не знаю, что выбрать <span aria-hidden="true">↗</span>
                </button>
              )}
            </div>
            <div className="booking-dates" aria-busy={availabilityLoading}>
              <h3 className="booking-step" id="date-label">
                03 / Дата и время
              </h3>
              <div className="calendar-heading">
                <span id="calendar-month">
                  {days.length ? formatMonthRange(days) : "Календарь съёмки"}
                </span>
                <div>
                  <button
                    id="prev-week"
                    type="button"
                    aria-label="Предыдущие семь дней"
                    disabled={!today || pageIndex === 0}
                    onClick={() => changePage(pageIndex - 1)}
                  >
                    ←
                  </button>
                  <button
                    id="next-week"
                    type="button"
                    aria-label="Следующие семь дней"
                    disabled={!today || pageIndex === LAST_PAGE}
                    onClick={() => changePage(pageIndex + 1)}
                  >
                    →
                  </button>
                </div>
              </div>
              <div className="days" role="group" aria-label="Дата съёмки">
                {days.map((value) => (
                  <button
                    key={value}
                    type="button"
                    data-day={value}
                    aria-label={longDate(`${value}T12:00:00Z`)}
                    aria-pressed={value === day}
                    className={value === day ? "selected" : undefined}
                    onClick={() => chooseDay(value)}
                  >
                    <span>
                      {new Intl.DateTimeFormat("ru-RU", {
                        timeZone: TIME_ZONE,
                        weekday: "short",
                      }).format(calendarDate(value))}
                    </span>
                    <b>
                      {new Intl.DateTimeFormat("ru-RU", {
                        timeZone: TIME_ZONE,
                        day: "numeric",
                      }).format(calendarDate(value))}
                    </b>
                  </button>
                ))}
              </div>
              <label className="live-date-picker" htmlFor="booking-date">
                Или выбери дату в календаре
                <input
                  id="booking-date"
                  type="date"
                  name="booking-date"
                  min={today ?? undefined}
                  max={lastBookableDay ?? undefined}
                  value={day ?? ""}
                  disabled={!today}
                  onChange={(event) => {
                    const value = event.target.value;
                    if (
                      today &&
                      lastBookableDay &&
                      value >= today &&
                      value <= lastBookableDay
                    )
                      chooseDay(value);
                  }}
                />
              </label>
              <span className="slots-label">
                Начало сессии · время студии (МСК, UTC+3)
              </span>
              <div
                className="slots"
                role="group"
                aria-label="Время начала съёмки"
              >
                {availability?.slots.map((slot) => (
                  <button
                    key={slot.startsAt}
                    type="button"
                    data-time={slot.startsAt}
                    disabled={!slot.available || availabilityLoading}
                    aria-label={`${clock(slot.startsAt)}, ${slot.available ? "свободно" : "занято или недостаточно времени"}`}
                    aria-pressed={selectedSlot?.startsAt === slot.startsAt}
                    className={
                      selectedSlot?.startsAt === slot.startsAt
                        ? "selected"
                        : undefined
                    }
                    onClick={() => setSelectedSlot(slot)}
                  >
                    {clock(slot.startsAt)}
                  </button>
                ))}
              </div>
              <p
                id="availability-note"
                className="booking-help availability-note"
                role="status"
              >
                {availabilityNote}
              </p>
              {availabilityError && (
                <div className="live-error" role="alert">
                  <p>{availabilityError}</p>
                  <button
                    type="button"
                    className="text-button"
                    onClick={() =>
                      setAvailabilityRevision((value) => value + 1)
                    }
                  >
                    Обновить расписание ↻
                  </button>
                </div>
              )}
              <div
                className="booking-summary"
                aria-live="polite"
                aria-atomic="true"
              >
                <span className="tiny">ТВОЯ СЕССИЯ</span>
                <span className="tiny">{catalog?.resourceLabel}</span>
                <strong id="session-format">
                  {service?.name ?? "Выбери формат"}
                  {duration > 0 ? ` · ${durationLabel(duration)}` : ""}
                </strong>
                <span id="session-time">
                  {day ? longDate(`${day}T12:00:00Z`) : "Выбери дату"} ·{" "}
                  {selectedSlot && validSelection
                    ? `${clock(selectedSlot.startsAt)}–${clock(selectedSlot.endsAt)} МСК`
                    : "выбери начало сессии"}
                </span>
                <span className="price-note">
                  {service?.priceRub == null
                    ? "Стоимость уточняется · тарифы ещё согласуются"
                    : `Стоимость: ${new Intl.NumberFormat("ru-RU", { style: "currency", currency: "RUB", maximumFractionDigits: 0 }).format(service.priceRub)}`}
                </span>
              </div>
              <button
                id="book"
                type="button"
                className="button"
                disabled={(availabilityOnly && !handoffToken) || !validSelection || handoffLoading}
                aria-describedby={availabilityOnly ? "booking-disclaimer" : undefined}
                onClick={availabilityOnly ? continueInPreview : openDialog}
              >
                {availabilityOnly
                  ? handoffLoading ? "Открываем форму…" : "Забронировать"
                  : validSelection
                    ? "Продолжить"
                    : "Выбери свободное время"}
                {!availabilityOnly && (
                  <span aria-hidden="true">{validSelection ? " ↗" : " ↑"}</span>
                )}
              </button>
              <span id="booking-disclaimer" className="booking-disclaimer">
                {availabilityOnly
                  ? handoffToken
                    ? "Форма для проверки откроется через Tailscale."
                    : "Онлайн-запись пока закрыта."
                  : requestMode
                  ? "Студия свяжется с тобой, чтобы подтвердить время."
                  : "Онлайн-оплата пока недоступна."}
              </span>
              {handoffError && <p className="live-error" role="alert">{handoffError}</p>}
            </div>
          </div>
        )}
      </section>
      {!availabilityOnly && <dialog
        ref={dialogRef}
        id="booking-dialog"
        className="live-booking-dialog"
        aria-labelledby="booking-dialog-title"
        onClick={closeOnBackdrop}
        onCancel={(event) => {
          if (submittingRef.current) event.preventDefault();
        }}
        onClose={onDialogClosed}
      >
        <button
          type="button"
          className="close"
          aria-label="Закрыть"
          disabled={submitting}
          onClick={closeDialog}
        >
          ×
        </button>
        {receipt ? (
          <>
            <span className="tiny">
              {requestMode ? "ЗАЯВКА ПОЛУЧЕНА" : "ЗАПИСЬ СОХРАНЕНА"}
            </span>
            <h2 id="booking-dialog-title">
              ЕСТЬ
              <br />
              ПЛАН<span aria-hidden="true">↗</span>
            </h2>
            <p className="live-receipt-reference">
              Номер: <strong>{receipt.reference}</strong>
            </p>
            <p>
              {receipt.serviceName}
              <br />
              {longDate(receipt.startsAt)}
              <br />
              {clock(receipt.startsAt)}–{clock(receipt.endsAt)} МСК
            </p>
            <p className="dialog-note">
              {requestMode
                ? "Студия свяжется с тобой, чтобы подтвердить время."
                : "Время сохранено в закрытом календаре. Съёмку нужно согласовать со студией."}
            </p>
            <button
              type="button"
              className="button close-dialog"
              onClick={closeDialog}
            >
              Вернуться к расписанию <span aria-hidden="true">↗</span>
            </button>
          </>
        ) : (
          <>
            <span className="tiny">БРОНИРОВАНИЕ СТУДИИ</span>
            <h2 id="booking-dialog-title">
              ТВОЙ
              <br />
              ПЛАН<span aria-hidden="true">↗</span>
            </h2>
            <p id="selection">
              {service?.name}
              <br />
              {selectedSlot
                ? `${longDate(selectedSlot.startsAt)} · ${clock(selectedSlot.startsAt)}–${clock(selectedSlot.endsAt)} МСК`
                : "Выбери другое время в расписании."}
            </p>
            <form onSubmit={submitBooking}>
              <fieldset disabled={submitting}>
                <label htmlFor="booking-customer-name">Имя</label>
                <input
                  id="booking-customer-name"
                  name="customerName"
                  type="text"
                  autoComplete="name"
                  required
                  maxLength={120}
                  value={customerName}
                  onChange={(event) => setCustomerName(event.target.value)}
                  placeholder={requestPreview ? "Борис Доу" : "Как к тебе обращаться"}
                />
                <label htmlFor="booking-customer-phone">Телефон</label>
                <input
                  id="booking-customer-phone"
                  name="customerPhone"
                  type="tel"
                  autoComplete="tel"
                  required
                  maxLength={40}
                  value={customerPhone}
                  onChange={(event) => setCustomerPhone(event.target.value)}
                  placeholder="+7 (900) 000-00-00"
                />
                <label htmlFor="booking-customer-telegram">Ник в Telegram</label>
                <input
                  id="booking-customer-telegram"
                  name="customerTelegram"
                  type="text"
                  autoCapitalize="none"
                  autoComplete="off"
                  spellCheck={false}
                  required
                  maxLength={33}
                  value={customerTelegram}
                  onChange={(event) => setCustomerTelegram(event.target.value)}
                  placeholder="@username"
                />
                <p className="dialog-note" id="booking-contact-note">
                  {requestPolicyUrl ? (
                    <>
                      Студия использует контакты, чтобы ответить на заявку.{" "}
                      <a href={requestPolicyUrl} target="_blank" rel="noreferrer">
                        Политика обработки персональных данных
                      </a>
                    </>
                  ) : requestPreview ? (
                    "Для проверки используй вымышленные контакты."
                  ) : (
                    "Контакты будут доступны администратору студии."
                  )}
                </p>
              </fieldset>
              {submitError && (
                <p className="live-error" role="alert">
                  {submitError}
                </p>
              )}
              <button
                type="submit"
                className="button"
                disabled={submitting || !validSelection}
                aria-describedby="booking-contact-note"
              >
                {submitting
                  ? "Сохраняем…"
                  : requestMode
                    ? "Отправить заявку"
                    : "Забронировать"}
                <span aria-hidden="true">↗</span>
              </button>
              <button
                type="button"
                className="text-button close-dialog"
                disabled={submitting}
                onClick={closeDialog}
              >
                Вернуться к выбору
              </button>
            </form>
          </>
        )}
      </dialog>}
    </>
  );
}
