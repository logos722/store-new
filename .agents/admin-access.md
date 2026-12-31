# AC-13: оболочка админки и вход сотрудников

Задача [AC-13 / backend #56](https://github.com/logos722/store-new-backNode/issues/56).
Контракт сверялся с AC-10 в локальном backend ref `feat/AC-10`:
`routes/admin.routes.js`, `controllers/admin-session.controller.js`,
`services/staff-session.js`, `.agents/staff-access.md`. Backend master на момент
разработки ещё не содержал эту реализацию. Backend файлы AC-13 не меняет.

## Сессия и граница доступа

`AdminSessionProvider` проверяет GET `/api/admin/me` после mount. Cookie имеет
Path=/api/admin: браузер не отправляет её на HTML `/admin`, и SSR не получает
сессию. До подтверждения показывается только проверка, без private data.
POST `/api/admin/session` принимает только email/password, DELETE того же пути
отзывает сессию с X-CSRF-Token. DTO v1 проверяется до помещения в React state:
user id/name/role staff|admin, expiresAt, csrfToken. Ни password, ни cookie/session
secret, ни CSRF не сохраняются в localStorage, URL или логах. Buyer JWT не используется.

401 очищает state и направляет на `/admin/login`; неверный пароль показывает
общую ошибку. 403/CSRF не превращаются в успешный logout: private content скрыт,
пользователь видит причину и может перечитать сессию или перейти ко входу.
429 предлагает подождать; сетевые/HTML/JSON ошибки дают повтор проверки.
Mutation не повторяется автоматически. Успешный logout только 204.
Текущий запрос отменяется при новой операции/unmount; запоздалый результат
не восстанавливает уже очищенную сессию. expiresAt ставит таймер, return-to-tab
и периодическая проверка раз в минуту обнаруживают отзыв/смену роли.

Client gate — только UI. **Каждый новый private endpoint проверяет доступ в backend**
после requireStaff/requireStaffCsrf AC-10. Не загружай данные в Server Components
под клиентским gate: их RSC payload всё равно доступен клиенту. Будущие private
страницы загружают данные после подтверждения сессии, используют same-origin
cookies/no-store, передают CSRF на mutations и очищают private state при 401/403.
Справочники `/admin/catalog` реализованы в [AC-16](admin-catalog-references.md).
Импорт и сводка `/admin`, `/admin/imports` реализованы в [AC-14](admin-imports.md).
Редактор товара и preview реализованы в [AC-15](admin-products.md) по контракту AC-12.

## Маршруты, кэш и телеметрия

Два root layouts `(storefront)` и `(admin)` автоматически дают полную навигацию
между магазином и админкой. Это удаляет из документа загруженные GA/Метрику и
Web Vitals магазина. Не объединяй корни без эквивалентной изоляции трекеров.
Admin metadata noindex/nofollow, dynamic rendering; next.config добавляет
X-Robots-Tag и private/no-store на `/admin` и `/preview` со всеми потомками,
включая ошибки. `/preview` не реализован как отдельная страница; будущий preview
следует помещать под `/admin` и защищать тем же backend boundary. Robots запрещает
оба префикса, sitemap включает только публичный allowlist и public product DTO.
Директивы robots не заменяют авторизацию.

## Локальный proxy и production

`proxyAdmin.ts` обслуживает me/session, CRUD categories/attribute-definitions и products/media AC-15; пересылает Cookie, Set-Cookie
(каждый заголовок отдельно), Origin, X-CSRF-Token, Sec-Fetch-Site, Content-Type,
query и статусы/Retry-After, multipart upload и binary media preview. Origin не переписывается, Bearer/forwarded headers
не копируются. Redirect upstream не следует, ошибки gateway — 502/504.
Все ответы proxy private/no-store/noindex; fetch no-store с таймаутом 15 секунд (media upload — 45 секунд).
Исключение для долгих POST imports (upload/apply): 660 секунд; детали в AC-14.

Для локального HTTP backend: NODE_ENV=development, PUBLIC_URL должен точно
совпадать с browser origin (`http://localhost:3000` при стандартном запуске),
frontend API_BASE_URL указывает на backend (`http://localhost:5000`). Cookie
`gelion-staff`, HttpOnly, SameSite=Lax, Path=/api/admin, без Secure в development.
Не меняй Path на / и не ослабляй backend Origin ради proxy.

Production `/api/` идёт напрямую в Express по `deploy/nginx/https.conf` backend.
Этот config сохраняет Cookie/Origin/CSRF/Set-Cookie; PUBLIC_URL — HTTPS origin
витрины, cookie `__Secure-gelion-staff`, Secure/HttpOnly/SameSite=Lax/Path=/api/admin.
AC-13 не меняет Nginx и не подтверждает доступность AC-10 на production.
На целевом HTTPS стенде отдельно проверить login → reload/me → mutation с/без
CSRF → logout → старую cookie/expiry/revoke; проверить Secure attrs и no-store.

## Проверки

- `node --test scripts/admin-session.test.mjs`: DTO, cookie fetch options, CSRF,
  пустой/невалидный ответ, 401/403/429, gateway HTML, abort и network failure.
- `npm run build` → `npm run smoke:admin`: production Next + локальный AC-10-shaped
  fixture, raw HTML/headers, магазин и 404, sitemap/robots, proxy login/me/logout,
  Origin/CSRF/cookie и ошибки. Smoke не доказывает правильность самого backend.
- `ADMIN_SMOKE_HOLD=1 npm run smoke:admin` оставляет fixture для браузера. Только
  тестовые email `fixture@example.com`, `expiry@example.com` (8 секунд) и
  `rate@example.com` (429), password `fixture-only`. Control URL в stdout меняет
  только fixture: `/forbidden`, `/unavailable`, `/malformed`, `/revoke`, `/reset`.
  Завершать SIGINT; никакие реальные accounts/orders не затрагиваются.
- UI: anonymous redirect, пароль/Enter/Tab, login, reload, logout, expiry,
  роль/отзыв/недоступность, mobile layout, переходы между root layouts.

Проверки включены в validate. Production Nginx/HTTPS требует отдельного стенда.
