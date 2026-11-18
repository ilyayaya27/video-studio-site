"use client";

import { useState, type FormEvent } from "react";
import type { StudioBlock } from "@/lib/contracts";
import {
  adminRequest,
  displayMoscow,
  moscowInputToIso,
  requestMessage,
} from "./api";

export default function BlocksEditor({
  blocks,
  onSaved,
}: {
  blocks: StudioBlock[];
  onSaved: () => void;
}) {
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const [note, setNote] = useState("");
  const [pending, setPending] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");
    // The form accepts Moscow wall time and sends the API absolute timestamps.
    const start = moscowInputToIso(startsAt),
      end = moscowInputToIso(endsAt);
    if (!start || !end || start >= end) {
      setError(
        "Укажи корректные даты: окончание блокировки должно быть позже начала. Время вводится по МСК.",
      );
      return;
    }
    setPending(true);
    try {
      await adminRequest<{ block: StudioBlock }>("/api/admin/blocks", {
        method: "POST",
        body: JSON.stringify({
          startsAt: start,
          endsAt: end,
          note: note.trim(),
        }),
      });
      setStartsAt("");
      setEndsAt("");
      setNote("");
      setSuccess("Интервал закрыт для новых записей.");
      onSaved();
    } catch (cause) {
      setError(requestMessage(cause));
    } finally {
      setPending(false);
    }
  }
  async function remove(block: StudioBlock) {
    if (
      !window.confirm(
        `Снять блокировку ${displayMoscow(block.startsAt)} — ${displayMoscow(block.endsAt)} МСК? Этот интервал снова сможет участвовать в записи.`,
      )
    )
      return;
    setError("");
    setSuccess("");
    setRemoving(block.id);
    try {
      await adminRequest<{ ok: boolean }>(
        `/api/admin/blocks/${encodeURIComponent(block.id)}`,
        { method: "DELETE", body: JSON.stringify({}) },
      );
      setSuccess("Блокировка снята.");
      onSaved();
    } catch (cause) {
      setError(requestMessage(cause));
    } finally {
      setRemoving(null);
    }
  }
  return (
    <>
      <p className="admin-muted">
        Закрой конкретное время для уборки, обслуживания или личной задачи. Все
        даты и часы — МСК (UTC+3). Существующие брони автоматически не
        отменяются.
      </p>
      <form onSubmit={submit}>
        <div className="admin-form-grid">
          <label htmlFor="block-start">
            Начало, МСК
            <input
              id="block-start"
              name="starts-at"
              type="datetime-local"
              value={startsAt}
              onChange={(event) => setStartsAt(event.target.value)}
              required
            />
          </label>
          <label htmlFor="block-end">
            Окончание, МСК
            <input
              id="block-end"
              name="ends-at"
              type="datetime-local"
              value={endsAt}
              onChange={(event) => setEndsAt(event.target.value)}
              required
            />
          </label>
          <label className="admin-span-all" htmlFor="block-note">
            Причина, необязательно
            <input
              id="block-note"
              name="block-note"
              maxLength={500}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="Например, обслуживание студии…"
            />
          </label>
        </div>
        <button className="admin-primary" type="submit" disabled={pending}>
          {pending ? "Закрываем интервал…" : "Добавить блокировку"}
        </button>
      </form>
      <p className="admin-error" role="alert">
        {error}
      </p>
      <p className="admin-success" role="status">
        {success}
      </p>
      <h3>Закрытые интервалы</h3>
      {blocks.length === 0 ? (
        <p className="admin-empty">В текущем списке блокировок нет.</p>
      ) : (
        <ul className="admin-block-list">
          {blocks.map((block) => (
            <li key={block.id}>
              <div>
                <strong>
                  {displayMoscow(block.startsAt)} —{" "}
                  {displayMoscow(block.endsAt)} МСК
                </strong>
                <p>{block.note || "Без примечания"}</p>
              </div>
              <button
                className="admin-secondary"
                type="button"
                disabled={removing !== null}
                onClick={() => remove(block)}
              >
                {removing === block.id ? "Снимаем…" : "Снять блокировку"}
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
