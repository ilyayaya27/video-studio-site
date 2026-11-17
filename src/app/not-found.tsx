import Link from "next/link";

export default function NotFound() {
  return (
    <main className="section">
      <span className="tiny">404 / СТРАНИЦА НЕ НАЙДЕНА</span>
      <h1>
        Этот кадр
        <br />
        не найден.
      </h1>
      <p>Вернись на главную, чтобы выбрать формат съёмки.</p>
      <Link href="/" className="text-button">
        На главную ↗
      </Link>
    </main>
  );
}
