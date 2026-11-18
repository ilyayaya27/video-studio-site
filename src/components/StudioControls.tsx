"use client";

import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type MouseEvent,
} from "react";

type Format = "blog" | "podcast" | "interview" | "shorts";

/** Both calendar modes listen for card selections. The anchor still works without JavaScript. */
export function FormatLink({
  format,
  children,
}: {
  format: Format;
  children: ReactNode;
}) {
  return (
    <a
      href="#booking"
      onClick={() =>
        window.dispatchEvent(
          new CustomEvent("studio:format", { detail: format }),
        )
      }
    >
      {children}
    </a>
  );
}

export function InquiryButton({
  topic,
  children,
  className = "text-button",
}: {
  topic: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <button
      type="button"
      className={className}
      onClick={() =>
        window.dispatchEvent(
          new CustomEvent("studio:inquiry", { detail: topic }),
        )
      }
    >
      {children}
    </button>
  );
}

export function ThemeToggle() {
  const [light, setLight] = useState(false);
  const [loaded, setLoaded] = useState(false);
  // Keep the original storage key so existing visitors keep their theme.
  useEffect(() => {
    try {
      setLight(localStorage.getItem("signal-theme") === "light");
    } catch {
      /* Storage is optional. */
    }
    setLoaded(true);
  }, []);
  useEffect(() => {
    if (!loaded) return;
    document.body.classList.toggle("light", light);
    document.documentElement.style.colorScheme = light ? "light" : "dark";
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute("content", light ? "#e6e7dc" : "#252723");
    try {
      localStorage.setItem("signal-theme", light ? "light" : "dark");
    } catch {
      /* Private browsing can deny storage. */
    }
  }, [light, loaded]);
  return (
    <button
      type="button"
      id="theme"
      aria-label="Переключить цветовую тему"
      aria-pressed={light}
      onClick={() => setLight((value) => !value)}
    >
      СВЕТ / ТЬМА ◐
    </button>
  );
}

/** All inquiry buttons share one preview dialog. It does not submit a booking. */
export function InquiryDialog() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [topic, setTopic] = useState("Обсудим твой проект");
  useEffect(() => {
    const open = (event: Event) => {
      const detail = (event as CustomEvent<unknown>).detail;
      setTopic(typeof detail === "string" ? detail : "Обсудим твой проект");
      if (!dialog.current?.open) dialog.current?.showModal();
    };
    window.addEventListener("studio:inquiry", open);
    return () => window.removeEventListener("studio:inquiry", open);
  }, []);
  function closeOutside(event: MouseEvent<HTMLDialogElement>) {
    const element = dialog.current;
    if (!element || event.target !== element) return;
    const bounds = element.getBoundingClientRect();
    if (
      event.clientX < bounds.left ||
      event.clientX > bounds.right ||
      event.clientY < bounds.top ||
      event.clientY > bounds.bottom
    )
      element.close();
  }
  return (
    <dialog
      ref={dialog}
      id="inquiry-dialog"
      aria-labelledby="inquiry-title"
      onClick={closeOutside}
    >
      <button
        type="button"
        className="close"
        aria-label="Закрыть"
        onClick={() => dialog.current?.close()}
      >
        ×
      </button>
      <span className="tiny">СНАЧАЛА РАЗБЕРЁМСЯ В ЗАДАЧЕ</span>
      <h2 id="inquiry-title">
        ЕСТЬ
        <br />
        ИДЕЯ<span>↗</span>
      </h2>
      <p>{topic}</p>
      <label htmlFor="project-brief">Что хочешь снять или смонтировать?</label>
      <textarea
        id="project-brief"
        name="project-brief"
        rows={4}
        placeholder="Например, интервью с гостем для моего блога…"
      />
      <p className="dialog-note">
        Пример обсуждения проекта. Текст никуда не отправляется. Контакт студии
        добавим после согласования.
      </p>
      <button
        type="button"
        className="button close-dialog"
        onClick={() => dialog.current?.close()}
      >
        Вернуться на сайт <span aria-hidden="true">↗</span>
      </button>
    </dialog>
  );
}
