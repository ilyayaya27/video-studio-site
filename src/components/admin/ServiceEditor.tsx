"use client";

import { useEffect, useState, type FormEvent } from "react";
import type { StudioService } from "@/lib/contracts";
import { adminRequest, requestMessage } from "./api";

type Draft = {
  name: string;
  description: string;
  active: boolean;
  priceRub: string;
  minDurationMinutes: string;
  maxDurationMinutes: string;
  stepMinutes: string;
  bufferMinutes: string;
};
const draftFrom = (service?: StudioService): Draft => ({
  name: service?.name ?? "",
  description: service?.description ?? "",
  active: service?.active ?? true,
  priceRub:
    service?.priceRub === null || service?.priceRub === undefined
      ? ""
      : String(service.priceRub),
  minDurationMinutes: String(service?.minDurationMinutes ?? 60),
  maxDurationMinutes: String(service?.maxDurationMinutes ?? 180),
  stepMinutes: String(service?.stepMinutes ?? 30),
  bufferMinutes: String(service?.bufferMinutes ?? 0),
});

export default function ServiceEditor({
  service,
  onSaved,
}: {
  service?: StudioService;
  onSaved: () => void;
}) {
  const [draft, setDraft] = useState<Draft>(() => draftFrom(service));
  const [dirty, setDirty] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const prefix = service ? `service-${service.id}` : "service-new";
  // Keep unsaved edits if a different dashboard section refreshes the catalog.
  useEffect(() => {
    if (!dirty) setDraft(draftFrom(service));
  }, [service]);
  const set = (field: keyof Draft, value: string | boolean) => {
    setDirty(true);
    setDraft((previous) => ({ ...previous, [field]: value }));
    setSuccess("");
  };
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");
    const min = Number(draft.minDurationMinutes),
      max = Number(draft.maxDurationMinutes),
      step = Number(draft.stepMinutes),
      buffer = Number(draft.bufferMinutes);
    // null leaves the price unannounced. Zero is an explicit price.
    const price = draft.priceRub.trim() === "" ? null : Number(draft.priceRub);
    if (
      ![min, max, step, buffer].every(Number.isInteger) ||
      min < 15 ||
      max > 720 ||
      min > max ||
      step < 15 ||
      step > 240 ||
      buffer < 0 ||
      buffer > 180 ||
      (max - min) % step !== 0 ||
      (price !== null &&
        (!Number.isSafeInteger(price) || price < 0 || price > 10000000))
    ) {
      setError(
        "Проверь длительность 15–720 минут, шаг 15–240 минут, подготовку 0–180 минут и тариф. Минимальная длительность не должна превышать максимальную.",
      );
      return;
    }
    setPending(true);
    try {
      const body = {
        name: draft.name.trim(),
        description: draft.description.trim(),
        active: draft.active,
        priceRub: price,
        minDurationMinutes: min,
        maxDurationMinutes: max,
        stepMinutes: step,
        bufferMinutes: buffer,
      };
      const response = await adminRequest<{ service: StudioService }>(
        service
          ? `/api/admin/services/${encodeURIComponent(service.id)}`
          : "/api/admin/services",
        { method: service ? "PATCH" : "POST", body: JSON.stringify(body) },
      );
      setDraft(service ? draftFrom(response.service) : draftFrom());
      setDirty(false);
      setSuccess(service ? "Услуга сохранена." : "Услуга добавлена.");
      onSaved();
    } catch (cause) {
      setError(requestMessage(cause));
    } finally {
      setPending(false);
    }
  }
  return (
    <form onSubmit={submit} className="admin-service-form">
      <div className="admin-form-grid">
        <label htmlFor={`${prefix}-name`}>
          Название
          <input
            id={`${prefix}-name`}
            name="service-name"
            required
            maxLength={120}
            value={draft.name}
            onChange={(event) => set("name", event.target.value)}
          />
        </label>
        <label htmlFor={`${prefix}-price`}>
          Тестовый тариф, ₽{" "}
          <span className="admin-field-hint">
            Необязательно. Не цена за час.
          </span>
          <input
            id={`${prefix}-price`}
            name="price-rub"
            type="number"
            min="0"
            step="1"
            inputMode="numeric"
            placeholder="Не задан"
            value={draft.priceRub}
            onChange={(event) => set("priceRub", event.target.value)}
          />
        </label>
        <label className="admin-span-all" htmlFor={`${prefix}-description`}>
          Описание
          <textarea
            id={`${prefix}-description`}
            name="service-description"
            rows={3}
            maxLength={2000}
            value={draft.description}
            onChange={(event) => set("description", event.target.value)}
          />
        </label>
      </div>
      <div className="admin-form-grid admin-form-four">
        <label htmlFor={`${prefix}-min`}>
          Мин. длительность, мин
          <input
            id={`${prefix}-min`}
            name="min-duration-minutes"
            type="number"
            min="15"
            max="720"
            step="1"
            required
            value={draft.minDurationMinutes}
            onChange={(event) => set("minDurationMinutes", event.target.value)}
          />
        </label>
        <label htmlFor={`${prefix}-max`}>
          Макс. длительность, мин
          <input
            id={`${prefix}-max`}
            name="max-duration-minutes"
            type="number"
            min="15"
            max="720"
            step="1"
            required
            value={draft.maxDurationMinutes}
            onChange={(event) => set("maxDurationMinutes", event.target.value)}
          />
        </label>
        <label htmlFor={`${prefix}-step`}>
          Шаг длительности, мин
          <input
            id={`${prefix}-step`}
            name="step-minutes"
            type="number"
            min="15"
            max="240"
            step="1"
            required
            value={draft.stepMinutes}
            onChange={(event) => set("stepMinutes", event.target.value)}
          />
        </label>
        <label htmlFor={`${prefix}-buffer`}>
          Подготовка после, мин
          <input
            id={`${prefix}-buffer`}
            name="buffer-minutes"
            type="number"
            min="0"
            max="180"
            step="1"
            required
            value={draft.bufferMinutes}
            onChange={(event) => set("bufferMinutes", event.target.value)}
          />
        </label>
      </div>
      <label className="admin-checkbox">
        <input
          type="checkbox"
          checked={draft.active}
          onChange={(event) => set("active", event.target.checked)}
        />
        Доступна для новых записей
      </label>
      <p className="admin-muted admin-small">
        Тариф используется только в тестовой записи. Изменение услуги не
        отменяет существующие брони.
      </p>
      <div className="admin-form-actions">
        <button type="submit" className="admin-primary" disabled={pending}>
          {pending
            ? "Сохраняем…"
            : service
              ? "Сохранить услугу"
              : "Добавить услугу"}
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
