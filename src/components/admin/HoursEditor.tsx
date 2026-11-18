"use client";

import { useEffect, useState, type FormEvent } from "react";
import type { WeeklyHours } from "@/lib/contracts";
import { adminRequest, requestMessage } from "./api";

const weekdays = [
  { id: 1, name: "Понедельник" },
  { id: 2, name: "Вторник" },
  { id: 3, name: "Среда" },
  { id: 4, name: "Четверг" },
  { id: 5, name: "Пятница" },
  { id: 6, name: "Суббота" },
  { id: 0, name: "Воскресенье" },
];
type HoursDraft = {
  weekday: number;
  closed: boolean;
  opensAt: string;
  closesAt: string;
};
function toDraft(hours: WeeklyHours[]): HoursDraft[] {
  return weekdays.map(({ id }) => {
    const row = hours.find((item) => item.weekday === id);
    return {
      weekday: id,
      closed: !row?.opensAt || !row?.closesAt,
      opensAt: row?.opensAt ?? "10:00",
      closesAt: row?.closesAt ?? "20:00",
    };
  });
}
export default function HoursEditor({
  hours,
  onSaved,
}: {
  hours: WeeklyHours[];
  onSaved: () => void;
}) {
  const [draft, setDraft] = useState(() => toDraft(hours));
  const [dirty, setDirty] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  // A dashboard refresh must not overwrite unsaved hours.
  useEffect(() => {
    if (!dirty) setDraft(toDraft(hours));
  }, [hours]);
  function update(weekday: number, patch: Partial<HoursDraft>) {
    setDirty(true);
    setDraft((previous) =>
      previous.map((row) =>
        row.weekday === weekday ? { ...row, ...patch } : row,
      ),
    );
    setSuccess("");
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");
    if (
      draft.some(
        (row) =>
          !row.closed &&
          (!row.opensAt || !row.closesAt || row.opensAt >= row.closesAt),
      )
    ) {
      setError(
        "В каждом рабочем дне окончание должно быть позже начала. Для круглосуточных и ночных смен нужна отдельная настройка.",
      );
      return;
    }
    setPending(true);
    try {
      // The API replaces the entire week. A closed day has both boundaries null.
      const response = await adminRequest<{ hours: WeeklyHours[] }>(
        "/api/admin/hours",
        {
          method: "PUT",
          body: JSON.stringify({
            hours: draft.map((row) => ({
              weekday: row.weekday,
              opensAt: row.closed ? null : row.opensAt,
              closesAt: row.closed ? null : row.closesAt,
            })),
          }),
        },
      );
      setDraft(toDraft(response.hours));
      setDirty(false);
      setSuccess("Часы работы сохранены.");
      onSaved();
    } catch (cause) {
      setError(requestMessage(cause));
    } finally {
      setPending(false);
    }
  }
  return (
    <form onSubmit={submit}>
      <p className="admin-muted">
        Все часы ниже — московские, МСК (UTC+3), независимо от часового пояса
        устройства. Изменения сохраняются только кнопкой внизу.
      </p>
      <div className="admin-hours-list">
        {weekdays.map(({ id, name }) => {
          const row = draft.find((item) => item.weekday === id)!;
          return (
            <div className="admin-hours-row" key={id}>
              <strong>{name}</strong>
              <label className="admin-checkbox">
                <input
                  type="checkbox"
                  checked={row.closed}
                  onChange={(event) =>
                    update(id, { closed: event.target.checked })
                  }
                />
                Закрыто
              </label>
              <label>
                С
                <input
                  type="time"
                  aria-label={`${name}: открытие, МСК`}
                  value={row.opensAt}
                  disabled={row.closed}
                  required={!row.closed}
                  onChange={(event) =>
                    update(id, { opensAt: event.target.value })
                  }
                />
              </label>
              <label>
                До
                <input
                  type="time"
                  aria-label={`${name}: закрытие, МСК`}
                  value={row.closesAt}
                  disabled={row.closed}
                  required={!row.closed}
                  onChange={(event) =>
                    update(id, { closesAt: event.target.value })
                  }
                />
              </label>
            </div>
          );
        })}
      </div>
      <div className="admin-form-actions">
        <button type="submit" className="admin-primary" disabled={pending}>
          {pending ? "Сохраняем…" : "Сохранить часы работы"}
        </button>
        <span className="admin-success" role="status">
          {success}
        </span>
      </div>
      <p className="admin-error" role="alert">
        {error}
      </p>
    </form>
  );
}
