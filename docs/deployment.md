# Публичная витрина и закрытая версия eyecatcher

## Публичная витрина

Короткое объяснение с адресами и порядком обновления находится в [руководстве по публичному сайту](public-site.md).

[Витрина eyecatcher](https://eyecatcher-studio.glowingflame1.chatgpt.site/) размещена на Sites. Проект `appgprj_6afd0f9266d48191a4dde4fae1fe0dda`. В локальном каталоге `../eyecatcher-public` сохранены манифест, статические файлы и обработчик календаря. Обновление дизайна витрины выпускается отдельно от ARM64-приложения.

Sites отдаёт главную страницу и свободное время. У проекта отсутствуют приватные туннели и подключение к PostgreSQL. Бронирование с сохранением контактов и админка работают внутри Tailscale. Прежние маршруты Serve, состояние Funnel и музыкальные службы проверены отдельно. Правила проброса портов на роутере в эту проверку не входили.

### Обновление расписания

На банке служба `eyecatcher-public-calendar.service` считывает только каталог, часы и интервалы занятости из PostgreSQL. Ключ хранится в `/etc/eyecatcher/public-calendar.token` и в переменной `CALENDAR_SYNC_TOKEN` на Sites. Витрина хранит один снимок в R2 и выдаёт из него свободные слоты. Через четыре минуты без обновления витрина показывает сообщение о недоступности расписания.

```bash
systemctl status eyecatcher-public-calendar.timer
systemctl start eyecatcher-public-calendar.service
journalctl -u eyecatcher-public-calendar.service -n 30 --no-pager
```

Выгрузка идёт по HTTPS через уже настроенный на банке исходящий прокси `127.0.0.1:7890`. Прямые подключения снаружи к банке для синхронизации отсутствуют.

Тем же исходящим соединением банка примерно каждые 12 секунд забирает запросы с витрины и отвечает номером заявки. В запросе только идентификатор услуги, время, длительность и ключ повтора. Банка подставляет «Борис Доу» и вымышленные контакты. Временные записи очереди удаляются через 10 минут, заявки остаются в админке. Время занимается при подтверждении администратором.

### Публикация страницы записи

Страница `/book` использует тот же календарь и PostgreSQL, что и закрытая версия. На отправку она создаёт заявку со статусом `pending`. Контакты видны в админке. Подтверждение повторно проверяет расписание и пересечения. Окно становится занятым после успешного подтверждения.

1. Согласуйте отдельное публичное HTTPS-имя для страницы записи, место обработки данных и адрес опубликованной политики оператора. Публичный и приватный хосты разделены, в том числе для браузерных cookies. Банка находится в России.
2. На банке настройте выделенный прокси по [шаблону](../deploy/nginx-public-booking.conf.example). Он слушает только `127.0.0.1:3111` и пропускает страницу, статические файлы и три нужных маршрута. Публичный HTTPS направьте на этот прокси. Закрытый Tailscale на 8447 продолжает вести к приложению напрямую.
3. Добавьте в файл окружения приложения `PUBLIC_BOOKING_ORIGIN=https://<домен записи>` и `PUBLIC_BOOKING_POLICY_URL=https://<адрес политики>`. Затем выпустите приложение с миграцией 005. Если любую из этих переменных убрать и перезапустить приложение, отправка заявок закроется.
4. Из браузера без Tailscale проверьте загрузку страницы и отправку заявки с вымышленными контактами. Проверьте в админке подтверждение, отмену и повторный выбор времени. Публичный хост должен возвращать ошибку для `/admin`, `/api/admin/snapshot` и `/api/bookings`.
5. После этих проверок направьте кнопку на публичной витрине на `https://<домен записи>/book` и выпустите её новую версию на Sites.

## Закрытая версия на music-pi

Закрытая версия доступна через Tailscale по адресу https://music-pi.tailc44843.ts.net:8447. PostgreSQL хранит записи с именем, телефоном и ником в Telegram. Услуги и расписание меняются в админке. Для проверки используйте вымышленные данные. Брони из прежней формы остаются в базе после миграции 003. Новые контакты для этих броней отсутствуют.

## Как размещено

- GitHub Actions проверяет типы, модульные проверки, миграции PostgreSQL, конкуренцию записей и HTTP API. Ручной запуск с `publish_image=true` собирает приватный OCI-архив для ARM64.
- На банке отдельные системные Podman Quadlet для приложения и PostgreSQL. Приложение работает от непривилегированного пользователя контейнера. Лимиты памяти составляют 768 МиБ для приложения и 384 МиБ для базы.
- Приложение слушает `127.0.0.1:3100`. Tailscale Serve направляет на него только HTTPS на порту 8447. PostgreSQL доступен по отдельной сети Podman без опубликованного порта. На music-pi используется выделенный bridge: режим Podman `Internal=true` препятствовал маршруту через loopback. Обычный bridge проверен на самой банке. Данные хранятся в `/srv/music/eyecatcher/postgres`, конфигурация окружения в закрытом каталоге `/etc/eyecatcher`.
- Одноразовая ссылка настройки администратора создаётся на ноутбуке. Пользователь открывает защищённый файл `~/.local/share/eyecatcher/admin-setup.html` и выбирает пароль. Ссылка действует 24 часа и перестаёт работать после создания первого администратора. После этого используется `/admin/login`.

## Выпуск

Установка с нуля использует `deploy/install-test.py`. На работающей банке для правок кода используйте обычное обновление приложения ниже. История админки, каталог и расписание находятся в отдельной базе.

### Первая установка

Откройте успешный ручной запуск GitHub Actions для нужного SHA и скачайте артефакт `eyecatcher-arm64`.

```bash
python3 deploy/install-test.py --archive /path/to/eyecatcher-arm64.tar --release FULL_COMMIT_SHA
```

Установщик сверяет контрольную сумму, проверяет архитектуру образа, сохраняет прежние Quadlet, окружение и состояние Tailscale Serve в закрытом каталоге на банке. Затем применяет миграции, добавляет отсутствующие услуги из исходного каталога и проверяет HTTPS и текущие службы. Первый выпуск добавляет маршрут Serve с автоматическим снятием нового маршрута при ошибке или обрыве установки. Для повторного выпуска сохраните предыдущий образ до завершения проверки.

### Обновление работающего сайта

1. После проверки и отправки правок в `main` запустите в GitHub Actions **Check and prepare studio image → Run workflow**, выберите `main` и включите `publish_image`. Дождитесь двух успешных задач. Скачайте и распакуйте артефакт `eyecatcher-arm64`. Запишите полный SHA коммита со страницы запуска.
2. С ноутбука отправьте архив на банку. В первой строке укажите SHA из запуска. Команды рассчитаны на то, что текущий каталог содержит `eyecatcher-arm64.tar`.

```bash
release='ПОЛНЫЙ_SHA_КОММИТА'
release_dir="/srv/music/eyecatcher/releases/$release"
sha256sum eyecatcher-arm64.tar
ssh -i ~/.ssh/id_ed25519_orangepi root@100.97.1.111 "install -d -m 700 '$release_dir'"
scp -i ~/.ssh/id_ed25519_orangepi eyecatcher-arm64.tar +  "root@100.97.1.111:$release_dir/application.oci.tar"
ssh -i ~/.ssh/id_ed25519_orangepi root@100.97.1.111
```

3. На банке укажите тот же SHA и SHA-256 архива с ноутбука. Проверьте совпадение контрольной суммы и `arm64`. Создайте резервную копию и запустите миграции из нового образа с действующей конфигурацией приложения. При ошибке любой из команд остановитесь до переключения контейнера.

```bash
release='ПОЛНЫЙ_SHA_КОММИТА'
archive_sha='КОНТРОЛЬНАЯ_СУММА_ИЗ_SHA256SUM'
release_dir="/srv/music/eyecatcher/releases/$release"
image="localhost/eyecatcher:sha-$release"
printf '%s  %s\n' "$archive_sha" "$release_dir/application.oci.tar" | sha256sum -c
podman load -i "$release_dir/application.oci.tar"
podman image inspect --format '{{.Architecture}}' "$image"
systemctl start eyecatcher-backup.service
podman run --rm --network eyecatcher-internal +  --env-file /etc/eyecatcher/application.env "$image" node scripts/migrate.mjs
```

4. Сохраните резервную копию Quadlet перед переключением. В `Image=` поставьте строку, которую напечатает первая команда. Перезагрузите определение службы и перезапустите приложение. База продолжает работать.

```bash
printf 'Image=%s\n' "$image"
unit=/etc/containers/systemd/eyecatcher-app.container
cp -n -- "$unit" "$release_dir/previous-app.container"
${EDITOR:-vi} "$unit"
systemctl daemon-reload
systemctl restart eyecatcher-app.service
curl -fsS --retry 5 --retry-connrefused --retry-delay 2 http://127.0.0.1:3100/api/health
curl -fsS https://music-pi.tailc44843.ts.net:8447/api/health
```

5. Откройте сайт, календарь и админку через Tailscale. Создайте бронь с вымышленными данными и отмените её. В обоих запросах проверки ожидается `{"status":"ok","mode":"test"}`. При ошибке используйте откат из предыдущего файла Quadlet.

## Откат

После обновления приложения на банке верните Quadlet из каталога выпуска, который откатываете. В каталоге должна быть копия `previous-app.container`, сохранённая перед переключением. Миграции 001–003 обратно не применяются. Миграция 003 совместима с предыдущим приложением на период отката. Для будущей несовместимой миграции сначала проверьте восстановление в отдельной базе.

```bash
cp -- "$release_dir/previous-app.container" /etc/containers/systemd/eyecatcher-app.container
systemctl daemon-reload
systemctl restart eyecatcher-app.service
curl -fsS --retry 5 --retry-connrefused --retry-delay 2 http://127.0.0.1:3100/api/health
```

Первый выпуск можно выключить, сохранив БД. Команды ниже выполняются на банке.

```bash
tailscale serve --https=8447 off
systemctl disable --now eyecatcher-backup.timer
systemctl stop eyecatcher-app.service eyecatcher-db.service
```

Чтобы эти контейнеры не запускались при следующей загрузке, после остановки переместите только `eyecatcher-app.container`, `eyecatcher-db.container` и `eyecatcher.network` из `/etc/containers/systemd` в закрытый каталог и выполните `systemctl daemon-reload`. Остальные маршруты Tailscale Serve сохраняются. Команда `tailscale serve reset` сняла бы и их.

## Диагностика на банке

```bash
systemctl status eyecatcher-app.service eyecatcher-db.service
journalctl -u eyecatcher-app.service -u eyecatcher-db.service -n 100 --no-pager
systemctl list-timers eyecatcher-backup.timer
grep '^Image=' /etc/containers/systemd/eyecatcher-app.container
curl -fsS http://127.0.0.1:3100/api/health
curl -fsS http://127.0.0.1:3100/api/catalog
tailscale serve status
```

Если локальный `/api/health` работает, а HTTPS недоступен, проверьте Tailscale на клиенте и маршрут 8447 на банке. Этот маршрут проверяет соединение с БД: HTTP 503 означает ошибку соединения или запроса. Если проверка доступности проходит, а каталог возвращает ошибку, проверьте установленные миграции и наличие данных. Держите содержимое `/etc/eyecatcher`, SQL-дампы и данные клиентов в закрытых каталогах.

## Резервное копирование

Отдельный таймер делает `pg_dump` в зашифрованный архив age ежедневно около 03:45 по времени сервера. На банке хранятся копии за 14 дней в `/srv/music/eyecatcher/backups`. Скрипт `bash deploy/backup-pull.sh` переносит зашифрованные файлы в `~/Backups/eyecatcher` на ноутбуке. Для проверки восстановления расшифруйте копию через существующий ключ age и импортируйте SQL в отдельную PostgreSQL. Ключ хранится на ноутбуке. Первую копию с сервера синхронизировали и восстановили в отдельный PostgreSQL 16. Проверены обе миграции, четыре услуги, семь дней расписания, таблица доступа и ограничение пересечений. [Результат восстановления](verification/restore.json).

Создать копию вручную можно на банке командой `systemctl start eyecatcher-backup.service`. Для проверки восстановления на ноутбуке выберите архив и запустите отдельный PostgreSQL. Этот контейнер предназначен для чтения восстановленных данных и удаляется после остановки.

```bash
set -o pipefail
backup="$HOME/Backups/eyecatcher/ИМЯ_КОПИИ.sql.age"
podman run --rm -d --name eyecatcher-restore +  -e POSTGRES_USER=studio -e POSTGRES_DB=eyecatcher_restore_test +  -e POSTGRES_PASSWORD=isolated-restore-test postgres:16-alpine
podman exec eyecatcher-restore pg_isready -h 127.0.0.1 -U studio -d eyecatcher_restore_test
age -d -i "$HOME/.config/age/music-pi-backup.key" "$backup" |
  podman exec -i eyecatcher-restore psql -Xq -v ON_ERROR_STOP=1 -U studio -d eyecatcher_restore_test
podman exec eyecatcher-restore psql -XAt -U studio -d eyecatcher_restore_test +  -c "SELECT kind, status, count(*) FROM studio_reservations GROUP BY kind, status;"
# После проверки
podman stop eyecatcher-restore
```

Состояние приложения проверяется по `/api/health`, а состав услуг по `/api/catalog`. Для проверки самой записи создайте бронь с вымышленными данными и отмените её в админке. Реальные платежи и публичный домен относятся к следующему этапу.

### Очистка записей из закрытой формы

Для освобождения отдельного слота отмените бронь через админку. Отмена оставляет запись в истории. Для полной очистки записей из закрытой формы оператор базы предварительно сохраняет зашифрованную копию. Удаляются только строки с `kind='booking' AND is_test IS TRUE`. Для согласования с запросами бронирования очистка берёт транзакционную блокировку `pg_advisory_xact_lock(823713061)`, которую использует приложение. Расписание и закрытые интервалы можно проверить через админку после очистки.

18 ноября 2026 удалены две записи с вымышленными данными. Копия перед очисткой называется `eyecatcher-20261118T022739Z-before-booking-cleanup.sql.age`. Она синхронизирована на ноутбук, обе записи восстановлены для проверки в отдельном контейнере PostgreSQL.

### Журнал выпусков

Выпуск с телефоном и Telegram `04826b8` собран в [GitHub Actions](https://github.com/ilyayaya27/video-studio-site/actions/runs/44222440858). Для него на банке сохранены `previous-app.container` и `app-update.json` в каталоге выпуска. Результаты первоначальной установки `99b3e53` находятся в [квитанции](verification/deployment.json) и [проверке на банке](verification/music-pi-runtime.json).
