"use client";

import { useEffect, useState, type FormEvent } from "react";
import { adminRequest, requestMessage } from "./api";

export default function AdminLogin() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [setupRequired, setSetupRequired] = useState(false);
  const [error, setError] = useState("");
  // An existing session can go straight to the dashboard. The API also signals
  // when the first account still needs to be set up.
  useEffect(() => {
    const controller = new AbortController();
    adminRequest<{ authenticated: boolean; setupRequired: boolean }>(
      "/api/admin/session",
      { signal: controller.signal },
      false,
    )
      .then((session) => {
        if (controller.signal.aborted) return;
        if (session.authenticated) window.location.replace("/admin");
        setSetupRequired(session.setupRequired);
      })
      .catch(() => {
        /* Login remains available if the session check fails. */
      });
    return () => controller.abort();
  }, []);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setPending(true);
    try {
      await adminRequest<{ ok: boolean }>(
        "/api/admin/login",
        {
          method: "POST",
          body: JSON.stringify({ username: username.trim(), password }),
        },
        false,
      );
      setPassword("");
      window.location.replace("/admin");
    } catch (cause) {
      setError(requestMessage(cause));
      setPending(false);
    }
  }
  return (
    <section className="admin-auth admin-card">
      <span className="admin-eyebrow">ДОСТУП К УПРАВЛЕНИЮ</span>
      <h1>Вход в студию</h1>
      <p className="admin-muted">
        Услуги, расписание и тестовые записи. Доступ только для администратора.
      </p>
      {setupRequired && (
        <p className="admin-notice">
          Администратор ещё не настроен. Одноразовая ссылка передаётся отдельно
          через защищённый канал. Публичной регистрации здесь нет.
        </p>
      )}
      <form onSubmit={submit}>
        <label>
          Имя пользователя
          <input
            name="username"
            autoComplete="username"
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            required
            maxLength={64}
            autoCapitalize="none"
            spellCheck={false}
          />
        </label>
        <label>
          Пароль
          <input
            name="password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
          />
        </label>
        <p className="admin-error" role="alert">
          {error}
        </p>
        <button className="admin-primary" type="submit" disabled={pending}>
          {pending ? "Входим…" : "Войти"}
          <span aria-hidden="true">↗</span>
        </button>
      </form>
      <a className="admin-link" href="/">
        ← На сайт студии
      </a>
    </section>
  );
}
