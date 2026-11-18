import type { Metadata } from "next";
import "./admin.css";

export const metadata: Metadata = {
  title: "eyecatcher — тестовое управление студией",
  robots: { index: false, follow: false },
};

/** Shared shell for dashboard, login and setup. Admin API routes enforce access. */
export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="admin-shell">
      <a className="admin-skip" href="#admin-main">
        К содержимому
      </a>
      <header className="admin-header">
        <a href="/" className="admin-brand">
          eyecatcher<span>УПРАВЛЕНИЕ СТУДИЕЙ</span>
        </a>
        <span className="admin-test-badge">ПРИВАТНЫЙ ТЕСТ · БЕЗ ОПЛАТЫ</span>
      </header>
      <main id="admin-main" className="admin-main">
        {children}
      </main>
    </div>
  );
}
