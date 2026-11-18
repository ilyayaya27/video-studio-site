"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { adminRequest, requestMessage } from "./api";

export default function AdminSetup() {
  const tokenRef = useRef("");
  const initialized = useRef(false);
  const [phase, setPhase] = useState<
    "loading" | "ready" | "missing" | "complete" | "unavailable"
  >("loading");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;
    // Keep the one-time token in a fragment so it stays out of the page request,
    // then remove the fragment from browser history and hold it in memory only.
    const hash = window.location.hash.slice(1);
    window.history.replaceState(
      null,
      "",
      window.location.pathname + window.location.search,
    );
    const params = new URLSearchParams(hash);
    let token = params.get("token") || params.get("setupToken") || "";
    if (!token && !hash.includes("=")) {
      try {
        token = decodeURIComponent(hash);
      } catch {
        token = "";
      }
    }
    tokenRef.current = token;
    if (!token) {
      setPhase("missing");
      return;
    }
    adminRequest<{ authenticated: boolean; setupRequired: boolean }>(
      "/api/admin/session",
      {},
      false,
    )
      .then((session) => {
        if (session.authenticated) {
          tokenRef.current = "";
          window.location.replace("/admin");
          return;
        }
        setPhase(session.setupRequired ? "ready" : "complete");
        if (!session.setupRequired) tokenRef.current = "";
      })
      .catch(() => {
        setPhase("unavailable");
      });
  }, []);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (password.length < 12) {
      setError("Выбери пароль длиной не менее 12 символов.");
      return;
    }
    if (password !== repeat) {
      setError("Пароли не совпадают. Проверь повтор пароля.");
      return;
    }
    if (!tokenRef.current) {
      setPhase("missing");
      return;
    }
    setPending(true);
    try {
      await adminRequest<{ ok: boolean }>(
        "/api/admin/setup",
        {
          method: "POST",
          body: JSON.stringify({
            username: username.trim(),
            password,
            setupToken: tokenRef.current,
          }),
        },
        false,
      );
      tokenRef.current = "";
      setPassword("");
      setRepeat("");
      window.location.replace("/admin");
    } catch (cause) {
      setError(requestMessage(cause));
      setPending(false);
    }
  }
  return (
    <section className="admin-auth admin-card">
      <span className="admin-eyebrow">ОДНОРАЗОВАЯ НАСТРОЙКА</span>
      <h1>Твой доступ</h1>
      <p className="admin-muted">
        Создай личный вход администратора тестовой студии. Данные входа и ссылка
        настройки не сохраняются в браузерном хранилище.
      </p>
      {phase === "loading" && (
        <p role="status">Проверяем возможность настройки…</p>
      )}
      {phase === "missing" && (
        <p className="admin-notice">
          Нужна одноразовая защищённая ссылка настройки. Она передаётся
          владельцу отдельно. Если ссылка уже открывалась, открой исходную
          ссылку из защищённого сообщения ещё раз.
        </p>
      )}
      {phase === "complete" && (
        <p className="admin-notice">
          Администратор уже настроен. Используй существующий вход.
        </p>
      )}
      {phase === "unavailable" && (
        <p className="admin-error" role="alert">
          Не удалось связаться с сервером. Открой исходную защищённую ссылку
          позже.
        </p>
      )}
      {phase === "ready" && (
        <form onSubmit={submit}>
          <label>
            Имя пользователя
            <input
              name="username"
              autoComplete="username"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              required
              minLength={3}
              maxLength={64}
              autoCapitalize="none"
              spellCheck={false}
              pattern="[A-Za-z0-9][A-Za-z0-9._-]{2,63}"
            />
          </label>
          <label>
            Новый пароль
            <input
              name="new-password"
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
              minLength={12}
              maxLength={128}
            />
          </label>
          <span className="admin-field-hint">Не менее 12 символов.</span>
          <label>
            Повтор пароля
            <input
              name="repeat-password"
              type="password"
              autoComplete="new-password"
              value={repeat}
              onChange={(event) => setRepeat(event.target.value)}
              required
              minLength={12}
              maxLength={128}
            />
          </label>
          <p className="admin-error" role="alert">
            {error}
          </p>
          <button className="admin-primary" type="submit" disabled={pending}>
            {pending ? "Сохраняем доступ…" : "Создать доступ"}
            <span aria-hidden="true">↗</span>
          </button>
        </form>
      )}
      <a className="admin-link" href="/admin/login">
        Ко входу →
      </a>
    </section>
  );
}
