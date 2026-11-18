"use client";

import { useCallback, useEffect, useState } from "react";
import type { AdminSnapshot } from "@/lib/contracts";
import { adminRequest, requestMessage } from "./api";
import ServiceEditor from "./ServiceEditor";
import HoursEditor from "./HoursEditor";
import BlocksEditor from "./BlocksEditor";
import BookingsTable from "./BookingsTable";

export default function AdminDashboard() {
  const [snapshot, setSnapshot] = useState<AdminSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    setRefreshing(true);
    setError("");
    try {
      const result = await adminRequest<AdminSnapshot>("/api/admin/snapshot");
      if (
        !Array.isArray(result.services) ||
        !Array.isArray(result.hours) ||
        !Array.isArray(result.blocks) ||
        !Array.isArray(result.bookings)
      ) {
        setError(
          "Сервер вернул неполный список. Попробуй загрузить данные ещё раз.",
        );
        return;
      }
      setSnapshot(result);
    } catch (cause) {
      setError(requestMessage(cause));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  // Reload the shared snapshot so a mutation is reflected in every affected editor.
  const onSaved = () => {
    void load();
  };
  async function logout() {
    setLoggingOut(true);
    setError("");
    try {
      await adminRequest<{ ok: boolean }>("/api/admin/logout", {
        method: "POST",
        body: JSON.stringify({}),
      });
      window.location.replace("/admin/login");
    } catch (cause) {
      setError(requestMessage(cause));
      setLoggingOut(false);
    }
  }
  return (
    <>
      <div className="admin-heading">
        <div>
          <span className="admin-eyebrow">РАСПИСАНИЕ И ЗАПИСИ · МСК</span>
          <h1>Пульт студии</h1>
          <p className="admin-muted">
            {snapshot?.resourceLabel || "Загрузка данных студии"}
          </p>
        </div>
        <div className="admin-header-actions">
          <button
            type="button"
            className="admin-secondary"
            disabled={refreshing}
            onClick={() => void load()}
          >
            {refreshing ? "Обновляем…" : "Обновить список"}
          </button>
          <button
            type="button"
            className="admin-secondary"
            disabled={loggingOut}
            onClick={logout}
          >
            {loggingOut ? "Выходим…" : "Выйти"}
          </button>
        </div>
      </div>
      <p className="admin-notice">
        Приватный тест. Изменения здесь сохраняются в тестовой базе и влияют на
        тестовое расписание. Реальной оплаты, списаний и автоматической отправки
        сообщений нет.
      </p>
      <div className="admin-error" role="alert">
        {error}
        {error && !snapshot && (
          <p>
            <a className="admin-link" href="/admin/login">
              Вернуться ко входу →
            </a>
          </p>
        )}
      </div>
      {loading && (
        <p role="status" className="admin-loading">
          Загружаем услуги и расписание…
        </p>
      )}
      {snapshot && (
        <>
          <nav className="admin-section-nav" aria-label="Разделы управления">
            <a href="#admin-bookings">
              Записи{" "}
              <span>
                {
                  snapshot.bookings.filter(
                    (booking) => booking.status === "confirmed",
                  ).length
                }
              </span>
            </a>
            <a href="#admin-services">
              Услуги <span>{snapshot.services.length}</span>
            </a>
            <a href="#admin-hours">Часы работы</a>
            <a href="#admin-blocks">
              Блокировки <span>{snapshot.blocks.length}</span>
            </a>
          </nav>
          <section className="admin-card" id="admin-bookings">
            <div className="admin-card-heading">
              <span className="admin-eyebrow">01 / КЛИЕНТЫ</span>
              <h2>Тестовые записи</h2>
            </div>
            <BookingsTable
              bookings={snapshot.bookings}
              services={snapshot.services}
              onSaved={onSaved}
            />
          </section>
          <section className="admin-card" id="admin-services">
            <div className="admin-card-heading">
              <span className="admin-eyebrow">02 / ЧТО СНИМАЕМ</span>
              <h2>Услуги и длительность</h2>
            </div>
            <p className="admin-muted">
              Редактируй каждую услугу отдельно. Снятие активности скрывает её
              для новых записей, сохраняя историю.
            </p>
            <div className="admin-services-list">
              {snapshot.services.map((service) => (
                <details key={service.id} className="admin-service">
                  <summary>
                    <span>{service.name}</span>
                    <span className="admin-small">
                      {service.active ? "Активна" : "Скрыта"}
                      <span aria-hidden="true"> +</span>
                    </span>
                  </summary>
                  <ServiceEditor service={service} onSaved={onSaved} />
                </details>
              ))}
            </div>
            <details className="admin-service admin-new-service">
              <summary>
                Добавить услугу<span aria-hidden="true">+</span>
              </summary>
              <ServiceEditor onSaved={onSaved} />
            </details>
          </section>
          <section className="admin-card" id="admin-hours">
            <div className="admin-card-heading">
              <span className="admin-eyebrow">03 / НЕДЕЛЯ</span>
              <h2>Часы работы</h2>
            </div>
            <HoursEditor hours={snapshot.hours} onSaved={onSaved} />
          </section>
          <section className="admin-card" id="admin-blocks">
            <div className="admin-card-heading">
              <span className="admin-eyebrow">04 / ПАУЗЫ</span>
              <h2>Закрыть интервал</h2>
            </div>
            <BlocksEditor blocks={snapshot.blocks} onSaved={onSaved} />
          </section>
        </>
      )}
    </>
  );
}
