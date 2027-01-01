# AC-14: импорт ERP, отчёт, история и сводка

Задача [backend #57](https://github.com/logos722/store-new-backNode/issues/57).
Контракт сверяется с routes/admin-imports.routes.js и services/import-\* из
локального C:\store-new-backNode. Backend в рамках AC-14 не меняется.

## Поток и восстановление

`/admin` → AdminDashboard: последний job из GET imports?page=1&limit=20 и число
неопубликованных карточек из GET products?publication=draft&page=1&limit=1.
«Неподготовленные» здесь означает ещё не опубликованные карточки: API не даёт
отдельного фильтра готовности всех черновиков. Это число не включает опубликованные
товары с новыми неопубликованными изменениями.

`/admin/imports?job=ID` → AdminImports после staff gate → same-origin staff API.
Upload: один multipart field `file`, непустой .7z до 50 МиБ (backend может задавать
меньший лимит). Content-Type/boundary устанавливает браузер. ID из ответа 202
попадает в URL, откуда GET job восстанавливает состояние после reload. ID можно
ввести вручную или открыть из пагинированной истории; история читается с backend,
а не из локального списка. Сервер хранит авторов, время, события и итог. createdByName/actorName — дополнительные
поля DTO с именами сотрудников; ID сохраняются для аудита. Старые ответы без имён
поддерживаются: для текущего сотрудника используется имя сессии, иначе ID.

Перед upload сохраняется только маркер неопределённости в localStorage с ID сотрудника.
После подтверждённого 202 маркер удаляется. При потере ответа/reload/unmount новый upload
блокируется до явной сверки истории сотрудником. Backend не предоставляет ключа
идемпотентности upload или lookup по такому ключу: автоматически повторять архив нельзя.
Если localStorage недоступен, POST не начинается. Архив/имя файла, сессия и токены
в хранилище не записываются. Маркер — UX-защита текущего браузера, не серверная
блокировка параллельных вкладок или устройств.

GET job выполняется раз в 4 секунды без перекрытия с действиями. UI показывает
phase/processed/total, heartbeat и состояние; backend сейчас не предоставляет
побайтовый прогресс upload. Во время POST форма показывает индикатор без процента,
время ожидания и кнопку «Загрузка архива…»; маркер неопределённости показывается
только после завершения/прерывания попытки, если ответ не подтверждён. Автоматически повторяются только чтения. После ошибки
mutation снимаются review credentials и разрешение действий до следующего GET.
Применение могло продолжиться после HTTP timeout: отслеживать тот же ID.

## Просмотр и применение

GET report постраничный (50 элементов), summary new/changed/missing/unchanged,
ошибки/предупреждения, поля before/after и наименование рядом с externalId. При переходе
между страницами фокус и прокрутка возвращаются к заголовку отчёта. Обычный review
требует открыть все страницы одной reportVersion; пустой отчёт тоже требует явного открытия.
Красная кнопка «Пропуск просмотра отчёта» после предупреждения позволяет подтвердить
текущую версию без открытия остальных страниц. Это тот же серверный review; ошибки,
устаревшая версия и база блокируют действие. Статус становится «Просмотрен»,
apply остаётся отдельной кнопкой. POST review отправляет
только reportVersion. Сервер возвращает reviewId/reportVersion/baseImportId; frontend
перечитывает job/report перед разрешением apply. POST apply отправляет ровно
reportVersion/reviewId. Применение требует ready, совпадения ID/версии/базы, нуля
errors, stale=false, серверных canApply и локального review. Warnings не скрываются.
Сервер остаётся окончательным CAS boundary при изменениях между GET и POST.

Review credentials живут только в памяти. Reload, уход со страницы, новая версия,
переход из ready, потеря прав или ошибка действия требуют нового просмотра/подтверждения.
REPORT_STALE блокирует применение; пересчёт POST recalculate с текущей revision
создаёт новую версию, которую нужно открыть заново. Cancel допускается только
uploaded/ready и отправляет revision; lease может отклонить действие на сервере.
Повторные клики блокируются синхронным request ref. Server error.message и внутренние
пути не выводятся. 401/403 очищают private UI через AdminSessionProvider.

## Транспорт и проверки

Локальные Next handlers: imports, imports/:id, report/review/apply/recalculate/cancel,
GET products. proxyAdmin сохраняет cookies, Origin, CSRF, multipart stream, query,
статусы и private/no-store. POST imports имеет transport timeout 660 секунд,
покрывающий максимум backend IMPORT_TIMEOUT_MS=600000; остальные запросы — 15 секунд.
В production API обслуживает Express/Nginx, их лимиты/таймауты надо сверять в AC-21.

- `node --test scripts/admin-imports.test.mjs`: DTO, pagination, apply gates,
  CSRF/multipart, отсутствие слепых повторов, сетевые/HTTP/JSON ошибки.
- `npm run build` → `npm run smoke:admin`: Next production + AC-06–09-shaped fixture,
  upload/report pagination/review, CSRF, stale/recalculate, потеря apply response,
  последующее чтение applied job и серверной истории, draft count.
- `ADMIN_SMOKE_HOLD=1 npm run smoke:admin`: тот же браузерный стенд и тестовый вход
  из [admin-access.md](admin-access.md). Import fixture принимает искусственный
  export.7z; не проверяет реальную распаковку. Control URL из stdout поддерживает
  `/imports/stale`, `/imports/drop-upload`, `/imports/drop-apply`. Это только
  loopback fault injection, не маршруты приложения.
- Playwright MCP: upload → ready → все страницы отчёта → review → apply;
  reload по ID, stale/recalculate, потеря upload/apply ответа, повторный клик,
  dashboard/history, keyboard/mobile и отсутствие private API до gate.

Fixture хранит данные в памяти тестового процесса. Сохранность MongoDB/jobs после
перезапуска backend проверяется backend AC-07/09 suite; frontend её не подменяет
localStorage. Production HTTPS/Nginx и реальный импорт требуют отдельного стенда.
