import LiveBooking from "@/components/LiveBooking";
import Booking from "@/components/Booking";
import {
  FormatLink,
  InquiryButton,
  InquiryDialog,
  ThemeToggle,
} from "@/components/StudioControls";

// The server selects the booking mode at runtime, so one image can run either mode.
export const dynamic = "force-dynamic";

export default function Home() {
  const useDatabase = process.env.BOOKING_MODE === "database";
  return (
    <>
      <a href="#main" className="skip-link">
        Перейти к содержимому
      </a>
      <div className="concept">
        <span>ДИЗАЙН-КОНЦЕПЦИЯ / 02</span>
        <span>
          {useDatabase
            ? "Тестовая запись · реальные оплаты отключены"
            : "Проекты и расписание — примеры"}
        </span>
        <ThemeToggle />
      </div>
      <header className="nav">
        <a href="#" className="brand" aria-label="eyecatcher — главная">
          <svg viewBox="0 0 38 38" aria-hidden="true">
            <path d="M2 23h6l4-15 7 26 7-30 5 19h5"></path>
          </svg>
          eyecatcher
          <span className="brand-small">
            ВИДЕОСТУДИЯ
            <br />
            ДЛЯ БЛОГЕРОВ
          </span>
        </a>
        <nav aria-label="Основная навигация">
          <a href="#services">Форматы</a>
          <a href="#projects">Работы</a>
          <a href="#space">Студия</a>
          <a href="#questions">Вопросы</a>
        </nav>
        <a className="nav-book" href="#booking">
          Выбрать время ↗
        </a>
      </header>
      <main id="main">
        <section className="hero">
          <div className="hero-top">
            <span>
              <i className="led"></i> REC / ТВОЯ ИДЕЯ В ЭФИРЕ
            </span>
            <span>СЪЁМКА · ВИДЕОПОДКАСТЫ · МОНТАЖ</span>
            <span className="mono">CAM 01 / SIGNAL IN</span>
          </div>
          <h1>
            ТЫ В КАДРЕ.
            <br />
            <span className="orange">МЫ ЗА</span> КАДРОМ
            <span className="period">.</span>
          </h1>
          <div className="hero-bottom">
            <p>
              Видеостудия для блогеров и авторов.
              <br />
              Съёмка роликов, интервью и подкастов.
              <br />
              Монтаж — когда нужно собрать всё в историю.
            </p>
            <div className="hero-actions">
              <a href="#booking" className="button">
                Выбрать время съёмки <span aria-hidden="true">↗</span>
              </a>
              <a href="#services" className="secondary-link">
                Какой формат мне подойдёт? ↓
              </a>
            </div>
            <span className="hero-index">
              [ 01 — 04 ]<br />
              SCROLL TO EXPLORE ↓
            </span>
          </div>
          <div className="studio-visual">
            <img
              src="/assets/video-edit.jpg"
              width="1800"
              height="1200"
              fetchPriority="high"
              alt="Видеодорожки и монтажная последовательность на экране"
            />
            <div className="photo-label">
              <span>
                <i className="led"></i> VIDEO / FROM IDEA TO FRAME
              </span>
              <span>СЪЁМКА → МОНТАЖ → ТВОЙ КАНАЛ ↗</span>
            </div>
            <div className="photo-stamp">
              e<span>↗</span>
              <small>
                MAKE
                <br />
                YOUR FRAME.
              </small>
            </div>
          </div>
          <div className="signal-strip">
            <span>
              INPUT <b>ТВОЯ ИДЕЯ</b>
            </span>
            <div className="wave" aria-hidden="true"></div>
            <span>
              OUTPUT <b>ГОТОВЫЙ ПРОЕКТ ↗</b>
            </span>
          </div>
        </section>
        {/* Edit these landing-page cards here and bookable services in /admin. */}
        <section id="services" className="services section">
          <div className="section-kicker">
            <span>[ 01 / ЧТО ДЕЛАЕМ ]</span>
            <span>ОТ СЫРОГО МАТЕРИАЛА ДО РЕЛИЗА</span>
          </div>
          <div className="section-heading">
            <h2>
              ТВОЙ ФОРМАТ.
              <br />
              НАША СТУДИЯ.
            </h2>
            <p>
              Не нужно разбираться в оборудовании,
              <br />
              чтобы начать. Сначала выбери,
              <br />
              что хочешь снять.
            </p>
          </div>
          <div className="service-list">
            <details open>
              <summary>
                <span className="num">01</span>
                <h3>Видео для блога</h3>
                <span className="tags">ВЫПУСКИ / ЭКСПЕРТНЫЕ РОЛИКИ</span>
                <span className="plus" aria-hidden="true">
                  +
                </span>
              </summary>
              <div className="detail">
                <p>
                  Когда есть тема и хочется рассказать её в кадре.
                  <br />
                  Формат для авторских выпусков, обзоров и обучающих видео.
                </p>
                <FormatLink format="blog">Выбрать время съёмки ↗</FormatLink>
              </div>
            </details>
            <details>
              <summary>
                <span className="num">02</span>
                <h3>Видеоподкасты и интервью</h3>
                <span className="tags">ДИАЛОГ / ГОСТИ / ИСТОРИИ</span>
                <span className="plus" aria-hidden="true">
                  +
                </span>
              </summary>
              <div className="detail">
                <p>
                  Когда главное — разговор. Количество участников и план съёмки
                  обсудим заранее.
                </p>
                <FormatLink format="podcast">
                  Запланировать подкаст ↗
                </FormatLink>
              </div>
            </details>
            <details>
              <summary>
                <span className="num">03</span>
                <h3>Короткие видео</h3>
                <span className="tags">REELS / SHORTS / КЛИПЫ</span>
                <span className="plus" aria-hidden="true">
                  +
                </span>
              </summary>
              <div className="detail">
                <p>
                  Вертикальные ролики, короткие истории и серии контента для
                  соцсетей.
                </p>
                <FormatLink format="shorts">Выбрать время съёмки ↗</FormatLink>
              </div>
            </details>
            <details>
              <summary>
                <span className="num">04</span>
                <h3>Монтаж и работа со звуком</h3>
                <span className="tags">
                  ПОСТПРОДАКШЕН / СВЕДЕНИЕ / МАСТЕРИНГ
                </span>
                <span className="plus" aria-hidden="true">
                  +
                </span>
              </summary>
              <div className="detail">
                <p>
                  Уже есть материал? Обсудим монтаж видео.
                  <br />
                  Сведение и мастеринг — дополнительные направления студии.
                </p>
                <InquiryButton
                  className="text-button"
                  topic="Монтаж и работа со звуком"
                >
                  Обсудить материал ↗
                </InquiryButton>
              </div>
            </details>
          </div>
        </section>
        <section id="projects" className="projects section">
          <div className="section-kicker">
            <span>[ 02 / ВЫХОДНОЙ СИГНАЛ ]</span>
            <span>ПРИМЕР ПОДАЧИ ПОРТФОЛИО</span>
          </div>
          <div className="projects-title">
            <h2>
              КОНТЕНТ,
              <br />
              КОТОРЫЙ ВИДНО.
            </h2>
            <span className="tiny">
              МЕСТО ДЛЯ НАСТОЯЩИХ РАБОТ СТУДИИ
              <br />
              ОБЛОЖКИ НИЖЕ — ВИЗУАЛЬНЫЕ ПРИМЕРЫ
            </span>
          </div>
          <div className="project-grid">
            <article>
              <div className="cover cover-one">
                <div className="viewfinder" aria-hidden="true">
                  <span>REC</span>
                  <i></i>
                </div>
                <span className="cover-caption">DEMO PODCAST / 001</span>
                <strong>
                  БЕЗ
                  <br />
                  СЦЕНАРИЯ<span>↗</span>
                </strong>
              </div>
              <div className="project-caption">
                <h3>Видеоподкаст</h3>
                <span>СЪЁМКА / МОНТАЖ</span>
              </div>
            </article>
            <article>
              <div className="cover cover-two">
                <div className="frame-lines"></div>
                <span className="cover-caption">DEMO FILM / 002</span>
                <strong>
                  ВНЕ
                  <br />
                  КАДРА<span aria-hidden="true">↗</span>
                </strong>
                <div className="timecode">00:01:24:08</div>
              </div>
              <div className="project-caption">
                <h3>Видеоистория</h3>
                <span>МОНТАЖ / ЗВУК</span>
              </div>
            </article>
          </div>
        </section>
        <section id="space" className="space">
          <div className="space-copy">
            <div className="section-kicker">
              <span>[ 03 / НАШЕ МЕСТО ]</span>
            </div>
            <h2>
              МЕСТО,
              <br />
              ГДЕ ТЫ
              <br />В ФОКУСЕ<span>.</span>
            </h2>
            <p>
              Пространство для твоих выпусков, разговоров и новых идей. От
              первого «камера, мотор» до последней склейки.
            </p>
            <div className="space-note">
              ПРОСТРАНСТВО ДЛЯ ТВОЕГО СЛЕДУЮЩЕГО ПРОЕКТА ↗
            </div>
          </div>
          <div className="space-image">
            <img
              src="/assets/video-workspace.jpg"
              width="1400"
              height="939"
              alt="Рабочее место видеомонтажёра"
              loading="lazy"
            />
            <span>STUDIO / DETAIL 001</span>
          </div>
        </section>
        <section id="questions" className="questions section">
          <div className="section-kicker">
            <span>[ ПЕРЕД СЪЁМКОЙ ]</span>
            <span>БЕЗ НЕОЖИДАННОСТЕЙ</span>
          </div>
          <div className="questions-layout">
            <h2>
              ПОНЯТНО
              <br />
              ДО REC.
            </h2>
            <div className="faq-list">
              <details>
                <summary>
                  Что входит в съёмку?<span aria-hidden="true">+</span>
                </summary>
                <p>
                  Перед бронированием здесь будет состав каждого пакета: студия,
                  оборудование, работа команды и результат. Сейчас тарифы и
                  комплектация ещё согласуются.
                </p>
              </details>
              <details>
                <summary>
                  Монтаж входит в стоимость?<span aria-hidden="true">+</span>
                </summary>
                <p>
                  Монтаж — отдельная задача. В финальной записи будет видно,
                  включён ли он в выбранный пакет, какой результат и сроки
                  предусмотрены.
                </p>
              </details>
              <details>
                <summary>
                  Можно прийти со своим материалом?
                  <span aria-hidden="true">+</span>
                </summary>
                <p>
                  Для монтажа, сведения и мастеринга не нужно выбирать время
                  съёмки. Начни с обсуждения задачи: формата файлов, объёма и
                  желаемого результата.
                </p>
                <InquiryButton
                  className="text-button"
                  topic="Работа с готовым материалом"
                >
                  Обсудить материал ↗
                </InquiryButton>
              </details>
            </div>
          </div>
        </section>
        {useDatabase ? <LiveBooking /> : <Booking />}
        <section className="outro">
          <div className="outro-top">
            <span>ХОЧЕШЬ ОБСУДИТЬ ИДЕЮ?</span>
            <span>СНАЧАЛА РАЗГОВОР. ПОТОМ — REC.</span>
          </div>
          <a href="#booking">
            ДАВАЙ СНИМЕМ<span>↗</span>
          </a>
        </section>
      </main>
      <footer>
        <a className="brand" href="#">
          ↯ eyecatcher
        </a>
        <span>ВИДЕОСТУДИЯ ДЛЯ БЛОГЕРОВ</span>
        <span>КОНЦЕПЦИЯ / 2026</span>
        <a href="#">НАВЕРХ ↑</a>
      </footer>
      <a className="mobile-book" href="#booking">
        Выбрать время съёмки <span aria-hidden="true">↗</span>
      </a>

      <InquiryDialog />
    </>
  );
}
