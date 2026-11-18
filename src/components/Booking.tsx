"use client";

import { useEffect, useRef, useState, type MouseEvent } from "react";
import {
  FORMATS,
  MAX_WEEK_OFFSET,
  calendarDate,
  demoSlots,
  formatClock,
  formatDay,
  formatDuration,
  formatMonthRange,
  isFormatId,
  moscowToday,
  nextMonday,
  weekDays,
  type Duration,
  type FormatId,
} from "../lib/booking";

type BookingProps = {
  /** Optional server-provided calendar date, useful for deterministic previews. */
  initialToday?: string;
};

const durationChoices: Duration[] = [1, 2, 3];
const formatChoices = Object.entries(FORMATS) as [
  FormatId,
  (typeof FORMATS)[FormatId],
][];

/** Design preview with synthetic slots and local state. See LiveBooking for persistence. */
export default function Booking({ initialToday }: BookingProps) {
  const [baseMonday, setBaseMonday] = useState<string | null>(() =>
    initialToday ? nextMonday(initialToday) : null,
  );
  const [service, setService] = useState<FormatId>("blog");
  const [duration, setDuration] = useState<Duration>(2);
  const [week, setWeek] = useState(0);
  const [dayIndex, setDayIndex] = useState(0);
  const [time, setTime] = useState<number | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (!initialToday) setBaseMonday(nextMonday(moscowToday(new Date())));
  }, [initialToday]);

  useEffect(() => {
    const onFormat = (event: Event) => {
      const requested = (event as CustomEvent<unknown>).detail;
      if (isFormatId(requested)) setService(requested);
    };
    window.addEventListener("studio:format", onFormat);
    return () => window.removeEventListener("studio:format", onFormat);
  }, []);

  const days = baseMonday ? weekDays(baseMonday, week) : [];
  const day = days[dayIndex];
  const slots = day ? demoSlots(day, duration) : [];
  const validTime =
    time !== null && slots.some((slot) => slot.hour === time && slot.available);
  const timeRange = validTime
    ? `${formatClock(time)}–${formatClock(time + duration)} МСК`
    : null;
  const availabilityNote = !day
    ? "Загружаем демонстрационный календарь…"
    : timeRange
      ? `Сессия до ${formatClock(time! + duration)}. Время на подготовку входит в выбранную длительность.`
      : slots.some((slot) => slot.available)
        ? "Зачёркнутое время недоступно для выбранной длительности."
        : "На этот день нет подходящего времени. Выбери другой день.";

  function changeWeek(offset: number) {
    setWeek(offset);
    setDayIndex(0);
    setTime(null);
  }

  function closeOnBackdrop(event: MouseEvent<HTMLDialogElement>) {
    if (event.target !== event.currentTarget) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    if (
      event.clientX < bounds.left ||
      event.clientX > bounds.right ||
      event.clientY < bounds.top ||
      event.clientY > bounds.bottom
    ) {
      event.currentTarget.close();
    }
  }

  return (
    <>
      <section
        id="booking"
        className="booking section"
        aria-labelledby="booking-title"
      >
        <div className="section-kicker">
          <span>[ 04 / ЗАПЛАНИРУЕМ СЪЁМКУ ]</span>
          <span>
            <i className="led" aria-hidden="true" /> ДЕМОНСТРАЦИЯ ЗАПИСИ
          </span>
        </div>
        <div className="section-heading">
          <h2 id="booking-title">
            ТВОЁ ВРЕМЯ
            <br />
            <span>БЫТЬ В КАДРЕ.</span>
          </h2>
          <p>
            Формат → длительность → время.
            <br />
            Проверь выбор перед следующим шагом.
          </p>
        </div>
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
              {formatChoices.map(([id, format]) => (
                <button
                  key={id}
                  type="button"
                  data-service={id}
                  className={service === id ? "selected" : undefined}
                  aria-pressed={service === id}
                  onClick={() => setService(id)}
                >
                  {format.name}
                </button>
              ))}
            </div>
            <p id="format-hint" className="booking-help">
              {FORMATS[service].hint}
            </p>
            <h3 className="booking-step" id="duration-label">
              02 / Длительность сессии
            </h3>
            <div
              className="durations"
              role="group"
              aria-labelledby="duration-label"
            >
              {durationChoices.map((choice) => (
                <button
                  key={choice}
                  type="button"
                  data-duration={choice}
                  className={duration === choice ? "selected" : undefined}
                  aria-pressed={duration === choice}
                  onClick={() => {
                    setDuration(choice);
                    setTime(null);
                  }}
                >
                  {formatDuration(choice)}
                </button>
              ))}
            </div>
            <p className="booking-help">
              Это время в студии, включая подготовку. Длительность готового
              видео зависит от формата.
            </p>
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
          </div>
          <div className="booking-dates" aria-busy={!baseMonday}>
            <h3 className="booking-step" id="date-label">
              03 / Дата и время
            </h3>
            <div className="calendar-heading">
              <span id="calendar-month">
                {baseMonday
                  ? formatMonthRange(days)
                  : "Демонстрационный календарь"}
              </span>
              <div>
                <button
                  id="prev-week"
                  type="button"
                  aria-label="Предыдущая неделя"
                  disabled={!baseMonday || week === 0}
                  onClick={() => changeWeek(week - 1)}
                >
                  ←
                </button>
                <button
                  id="next-week"
                  type="button"
                  aria-label="Следующая неделя"
                  disabled={!baseMonday || week === MAX_WEEK_OFFSET}
                  onClick={() => changeWeek(week + 1)}
                >
                  →
                </button>
              </div>
            </div>
            <div className="days" role="group" aria-label="Дата съёмки">
              {days.map((value, index) => (
                <button
                  key={value}
                  type="button"
                  data-day={value}
                  aria-label={formatDay(value)}
                  aria-pressed={index === dayIndex}
                  className={index === dayIndex ? "selected" : undefined}
                  onClick={() => {
                    setDayIndex(index);
                    setTime(null);
                  }}
                >
                  <span>
                    {new Intl.DateTimeFormat("ru-RU", {
                      timeZone: "Europe/Moscow",
                      weekday: "short",
                    }).format(calendarDate(value))}
                  </span>
                  <b>
                    {new Intl.DateTimeFormat("ru-RU", {
                      timeZone: "Europe/Moscow",
                      day: "numeric",
                    }).format(calendarDate(value))}
                  </b>
                </button>
              ))}
            </div>
            <span className="slots-label">
              Начало сессии · время студии (МСК)
            </span>
            <div
              className="slots"
              role="group"
              aria-label="Время начала съёмки"
            >
              {slots.map((slot) => (
                <button
                  key={slot.hour}
                  type="button"
                  data-time={slot.hour}
                  disabled={!slot.available}
                  aria-label={`${formatClock(slot.hour)}, ${slot.available ? "свободно" : "занято или недостаточно времени"}`}
                  aria-pressed={slot.hour === time}
                  className={slot.hour === time ? "selected" : undefined}
                  onClick={() => setTime(slot.hour)}
                >
                  {formatClock(slot.hour)}
                </button>
              ))}
            </div>
            <p
              id="availability-note"
              className="booking-help availability-note"
            >
              {availabilityNote}
            </p>
            <div
              className="booking-summary"
              aria-live="polite"
              aria-atomic="true"
            >
              <span className="tiny">ТВОЯ СЕССИЯ</span>
              <strong id="session-format">
                {FORMATS[service].name} · {formatDuration(duration)}
              </strong>
              <span id="session-time">
                {day
                  ? `${formatDay(day)} · ${timeRange ?? "выбери начало сессии"}`
                  : "Выбери день после загрузки календаря"}
              </span>
              <span className="price-note">
                Стоимость уточняется · тарифы ещё согласуются
              </span>
            </div>
            <button
              id="book"
              type="button"
              className="button"
              disabled={!validTime}
              onClick={() => dialogRef.current?.showModal()}
            >
              {validTime ? "Проверить выбор" : "Выбери время выше"}{" "}
              <span aria-hidden="true">{validTime ? "↗" : "↑"}</span>
            </button>
            <span className="booking-disclaimer">
              Демонстрационные слоты. Запись и оплата не подключены.
            </span>
          </div>
        </div>
      </section>
      <dialog
        ref={dialogRef}
        id="booking-dialog"
        aria-labelledby="booking-dialog-title"
        onClick={closeOnBackdrop}
      >
        <button
          type="button"
          className="close"
          aria-label="Закрыть"
          onClick={() => dialogRef.current?.close()}
        >
          ×
        </button>
        <span className="tiny">ПРЕДПРОСМОТР ЗАПИСИ</span>
        <h2 id="booking-dialog-title">
          ТВОЙ
          <br />
          ПЛАН<span aria-hidden="true">↗</span>
        </h2>
        <p id="selection">
          {day && timeRange
            ? `${FORMATS[service].name} · ${formatDuration(duration)} · ${formatDay(day)} · ${timeRange}. Стоимость ещё не определена.`
            : "Выбери дату и время сессии."}
        </p>
        <p className="dialog-note">
          Это проверка выбранной сессии в макете. В рабочем сайте здесь появятся
          состав пакета, точная стоимость и условия переноса — до ввода
          контактов и оплаты. Сейчас время не резервируется.
        </p>
        <button
          type="button"
          className="button close-dialog"
          onClick={() => dialogRef.current?.close()}
        >
          Вернуться к выбору <span aria-hidden="true">↗</span>
        </button>
      </dialog>
    </>
  );
}
