# Архитектура и глобальные связи

Срез: 2026-12-25, commit `42d93bc`. Это описание текущего устройства;
предлагаемые исправления находятся в [backlog](audit/backlog.md).

## Масштаб и границы

Один frontend-пакет, без монорепозитория: 210 файлов в `src`, из них 142 TS/TSX и
60 CSS/SCSS. Заявлены Next.js 15.5.29, React 18.3.1, React Query 5, Zustand 5.
Backend Express, база данных, reverse proxy и основной runbook находятся вне
репозитория. Добавление сложной системы генераторов или отдельного набора правил
для каждого компонента этому масштабу не требуется.

| Слой                         | Ответственность и важные зависимости                                                     |
| ---------------------------- | ---------------------------------------------------------------------------------------- |
| `src/app`                    | Страницы, layouts, metadata, sitemap/robots и локальные HTTP handlers                    |
| `src/components`             | Header/Footer, sliderMain, ClientProviders, WebVitalsReporter                            |
| `src/shared/components`      | Карточки, корзина, OrderModal, фильтры, SEO, InfoPageLayout, UI                          |
| `src/shared/api`             | Категории для браузера; серверная загрузка витрин                                        |
| `src/app/api/*.ts`           | Смешение клиентского auth helper, DTO и старых mock-функций; не отдельные HTTP endpoints |
| `src/context`                | Аналитика, авторизация, auth-модалка, индикатор переходов                                |
| `src/stores`                 | Корзина и избранное с persist; общий store фильтров без persist                          |
| `src/types`, `src/constants` | DTO и доменные типы, каталоги, feature flags, контент, настройки SEO/телеметрии          |
| `src/styles`, `src/utils`    | Общие SCSS-переменные; глобальный custom image loader                                    |

## Дерево провайдеров

```mermaid
flowchart TD
  Layout[StorefrontRootLayout: metadata и шрифт] --> Consent[AnalyticsConsentProvider]
  Consent --> Analytics[AnalyticsProvider и counters]
  Analytics --> Vitals[WebVitalsReporter]
  Analytics --> Query[ClientProviders: QueryClientProvider]
  Query --> Auth[AuthProvider]
  Auth --> Modal[AuthModalProvider и AuthModal]
  Modal --> Nav[NavProgressProvider и RouteListener]
  Nav --> Shell[Header + main children + Footer + MobileBottomNavigation]
  Query --> Tools[ReactQueryDevtools + ToastContainer]
```

QueryClient создаётся через useState отдельно для экземпляра ClientProviders
с `staleTime=0`, `retry=2`; серверные запросы не разделяют singleton cache.
Публичные queries используют общую политику AC-20: 25 секунд, focus/reconnect,
ошибки обновления и no-store. Полная карта кэшей и проверок —
[catalog-freshness.md](catalog-freshness.md).
AuthProvider и AuthModalProvider подключены даже при выключенной кнопке входа.
AnalyticsProvider охватывает страницы магазина; хуки отслеживания требуют этот контекст.
Vitals reporter использует тот же consent-контекст; admin layout его не монтирует.

Публичные страницы находятся в `src/app/(storefront)`, URL сохранены.
Корневой layout `(storefront)` содержит прежнюю оболочку; `global-not-found.tsx`
с experimental.globalNotFound сохраняет её также для общего HTTP 404.
`src/app/(admin)/layout.tsx` — отдельный root с тем же шрифтом/глобальными стилями,
noindex, force-dynamic, без аналитики и магазинных провайдеров. Между root layouts
Next выполняет document navigation, поэтому трекеры не остаются в admin.
`(admin)/admin/layout.tsx` подключает только AdminSessionProvider. Buyer auth flag
остаётся выключенным. Поток staff session и правила расширения: [admin-access.md](admin-access.md).

`/admin/catalog` управляет категориями и определениями характеристик через
staff API AC-04. CatalogReferences загружает проверенный согласованный registry
в память после gate; формы используют стабильные IDs/revision, mutation + reload,
без статических enum. Поток, ограничения и fixtures: [AC-16](admin-catalog-references.md).

`/admin` загружает последний import job и число неопубликованных карточек после
staff gate. `/admin/imports?job=ID` → AdminImports → adminImports.ts → staff imports
API: multipart upload, polling, версионированный report/review/apply, recalculate,
cancel и серверная пагинированная история. URL восстанавливает job; review credentials
живут только в памяти. Потеря upload response оставляет маркер для сверки истории.
Контракт, ограничения и проверки: [AC-14](admin-imports.md).

`/admin/products` и `/admin/products/[id]` — список, draft editor, gallery,
отдельные Save/Publish и staff-only preview по AC-12 v1. ProductPresentation
делится с витриной без её analytics/cart провайдеров. Конфликт revision сохраняет
локальные поля и требует явного сравнения. API-зависимость и проверки:
[AC-15](admin-products.md).

`LinkTrack` запускает NavProgress; RouteListener останавливает его при изменении
pathname/search params. Обычный Next Link и router.push этот запуск не используют.
Клик по тому же адресу может запустить overlay без изменения URL (A-18).

## Загрузка данных и границы окружений

```mermaid
flowchart LR
  Browser[Browser] -->|same-origin /api| Proxy{Маршрутизация}
  Proxy -->|локально| Handlers[Next route.ts]
  Proxy -->|production по DEPLOYMENT.md| Express[Внешний Express backend]
  Handlers -->|API_BASE_URL| Express
  Server[Next SSR: страницы и metadata] -->|getApiUrl: API_BASE_URL| Express
  Server -->|initialData / product props| Browser
  Browser -->|изображения /images| Proxy
```

Production-маршрутизация известна из `DEPLOYMENT.md`, конфигурация Nginx здесь
отсутствует. Особенно важно проверить судьбу `/api/web-vitals`: при общем proxy
этот запрос может вообще не попасть в Next handler (A-07).

| Поток             | Источники и потребители                                                                                                                                                 |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Главная           | `fetchHomePageShowcases` → getCatalogTree → корневые узлы → fetchShowcase → backend `/api/catalog/{id}` → CatalogShowcaseList → карточки                                |
| Категория         | catalog-tree resolve ID/slug/alias → canonical redirect → getCategoryProducts по ID → JSON-LD и `initialData` → CategoryPageClient → useCategoryProducts                |
| Фильтры           | ProductFilters + сортировка → useFilterStore → snapshot `debounced` через 300 ms → query key → `/api/catalog/{selectedId или parentId}` с поддеревом и price/stock/sort |
| Пагинация         | useInfiniteQuery; PAGE_SIZE=20; page/totalPages определяют следующую страницу; список объединяет `pages[].products`                                                     |
| Категории фильтра | useCatalogTree → `/api/catalog-tree`; потомки текущего узла, выбор стабильного ID задаёт endpoint каталога                                                              |
| Поиск             | Два отдельных поля header, debounce 500 ms → `/api/search?query=`; категории ищутся в общем API-дереве                                                                  |
| Товар             | декодирование params.id → getProduct → backend `/api/product/{id или slug}` → metadata/canonical + JSON-LD + ProductPageClient; ID перенаправляется на slug при наличии |
| Изображения       | next/image → loader из next.config.js; SEO использует отдельный normalizeImageUrl                                                                                       |
| Sitemap           | catalog-tree → backend по ID, все страницы по 500 без фильтров → encodeURIComponent(slug или id) → дедупликация по URL; статические маршруты в sitemap.ts               |

Серверный getProduct вызывается из metadata и страницы; metadata категории используют productCount дерева.
Product endpoint DTO проходит `shared/api/parseProduct.ts` до metadata и UI:
проверяются id/name и контракт доступности ниже, необязательные поля
нормализуются. ProductPageClient строит breadcrumbs по текущему categoryId (legacy groupId только
при совпадении с публичным ID/slug/alias); ancestry берётся из дерева, а не
устаревающего product.categoryPath. При отказе дерева товар остаётся читаемым,
цепочка ограничивается главная → каталог → товар.
Не считать их автоматически одним backend-запросом: в локальном smoke для обычного
товара наблюдались два обращения. Это измерение Next 14, не доказательство
поведения зафиксированного Next 15 (A-19).

### Единое публичное дерево (AC-18)

`shared/api/catalogTree.ts` валидирует contractVersion=1/catalogVersion и плоские
узлы id/name/slug/aliases/parentId/sortOrder/productCount из `/api/catalog-tree`.
Вызовы serverCatalogTree используют no-store и request-scoped React cache;
локальный Next proxy сохраняет отказ как 503. В production API обслуживает Express.
Backend persistent reader должен быть включён и наполнен: legacy reader возвращает
503 для дерева. Статического fallback PVC нет.

Каталог, оба меню, оба поиска, sidebar, filters, product/category breadcrumbs,
главная и sitemap используют этот справочник. Клиенты делят React Query key
`catalog-tree`: refetch при mount/focus и каждые 60 секунд в активной вкладке.
Категории в constants/catalogs.ts больше не определяются (остались размеры страниц).
Серверные запросы получают новое дерево без rebuild; клиентские списки обновляются
по polling/focus. Category query key включает catalogVersion, чтобы перенос не
оставлял старый состав товаров в кэше. Статический SSR snapshot не засевает новую revision.

Публичные ссылки используют encoded canonical slug; ID/aliases разрешаются в 308
с сохранением query. Изменяемый parentId задаёт текущую ancestry. Выбор фильтра
категории использует стабильный ID в `/api/catalog/:id`: backend включает потомков,
одноимённые разделы не смешиваются. Старый `?category=` разрешается по ID, slug,
alias или точному имени внутри текущего поддерева. Новые ссылки используют slug.
Пустое дерево отличается от ошибки; каталог показывает пустое состояние, API/JSON
отказ вызывает error boundary, sitemap завершается HTTP 500 без частичного XML.
Пустая persistent категория (total=0,totalPages=0) допустима в sitemap.

Проверки: `node --test scripts/catalog-tree.test.mjs`, `npm run smoke:catalog`,
`npm run smoke:sitemap`, `npm run smoke:product`. Режим `smoke:catalog -- --browser`
оставляет fixture для Playwright MCP, выводит URL и loopback control endpoint;
строка в stdin останавливает процессы. Проверки fixtures не подтверждают production.

### Публичный Product DTO (AC-17)

`shared/api/parseProduct.ts` нормализует legacy и persistent DTO из detail,
категории (SSR/React Query), витрин и обоих поисков; sitemap использует ту же
проверку товара. `types/product.ts` описывает nullable price, доступность,
артикул, галерею, categoryId/categoryPath, типизированные attributes и готовые
подписи characteristics из backend. Главное фото — первый элемент gallery.
Backend reader возвращает только published content; frontend дополнительно
отклоняет явные draft DTO, не запрашивая staff/preview API.

`shared/utils/productAvailability.ts` задаёт общее правило покупки. Состояние
unavailable скрывает цену и покупку, сохраняя страницу/URL. Нулевой остаток
доступного товара отображается как заявка менеджеру. QuantityToggleButton и
addItem защищены от добавления недоступного товара; CartItem сохраняет числовую
цену. Избранное сохраняет полный снимок Product, старые записи без новых полей
поддерживаются. Обновление persisted snapshots и серверная проверка нового
каталога в заказе относятся к AC-19 и здесь не реализованы.

Генераторы Product/Collection JSON-LD делегируют `structuredDataUtils.ts`:
недоступный товар без Offer, нулевой остаток с BackOrder; metadata не публикуют
цену unavailable. Галерея используется в Product JSON-LD, первое фото — в OG.
Регрессии: `scripts/product-contract.test.mjs`, `npm run smoke:product`;
`node scripts/smoke-product.mjs --browser` оставляет локальные fixture-серверы
для Playwright MCP, выводит URL и завершает их после строки в stdin.

### Кэширование

| Место                                 | Что записано в коде                                         | Ограничение                                                             |
| ------------------------------------- | ----------------------------------------------------------- | ----------------------------------------------------------------------- |
| `/`, sitemap                          | `force-dynamic`; у главной `revalidate=0`                  | AC-20 запрещает ISR/public cache без durable invalidation               |
| Витрины                               | `cache: 'no-store'`, timeout 10 s                           | Дерево и товары обновляются при серверном запросе без rebuild           |
| Категория/товар SSR и их proxy, поиск | `cache: 'no-store'`, timeout 10 s                            | Ошибки API/DTO не считаются отсутствием товара                          |
| Catalog-tree proxy                    | no-store, timeout 10 s, ошибка 503                          | Legacy /api/categories больше не используется витриной                  |
| Sitemap fetch                         | no-store + AbortSignal.timeout 30 s на запрос               | Ошибка API/пагинации → HTTP 500 без частичного XML; CDN-кэш не настроен |
| React Query                           | staleTime 0, public retry 1, interval 25s/focus/reconnect    | initialData только для defaults и той же версии; version switch → page 1 |

## Состояние магазина и заказ

```mermaid
flowchart LR
  Cards[Grid/List/Product] --> Qty[QuantityToggleButton]
  Qty --> Cart[useCartStore]
  Cards --> Fav[useFavoritesStore]
  Cart <-->|cart-storage| LS[localStorage]
  Fav <-->|favorites-storage| LS
  Cart --> Views[Header Cart + CartPage + Mobile badges]
  Fav --> Favs[FavoritesPage + heart + badges]
  Views --> Form[OrderModal: валидация и нормализация]
  Form --> Submit[CartPage: payload и isSubmitting]
  Submit --> API[POST /api/orders]
  API --> Success[trackPurchase + clearCart + уведомление + redirect]
```

Корзина хранит снимки полных товаров с количеством заявки, отдельно от stock.
Избранное хранит одновременно `products` и `ids`. AC-19: useSavedProductsRefresh
обновляет сохранённые товары при открытии страницы корзины/избранного, dropdown
корзины и возврате фокуса. refreshSavedProducts читает публичный detail по ID
(same-origin, no-store, timeout 10 s, до 6 запросов одновременно), проверяет DTO/ID
и обновляет обе коллекции без восстановления удалённых строк и потери количества.
404 и canPurchase=false сохраняют недоступную строку с удалением; сетевые/5xx/DTO
ошибки сохраняют прежние данные и показываются отдельно. Nullable price не
подменяется нулём; недоступные строки исключены из предварительной суммы.
previousPrice сохраняет предыдущее числовое значение для сообщения об изменении.
Перед новым заказом prepareNewCartOrder повторяет обновление и блокирует POST
при ошибке, недоступности, изменении состава или новой цене (нужно повторное
подтверждение). Проверка выполняется внутри Web Lock до создания pending marker;
существующий marker идёт прежним lookup/replay без проверки текущего каталога.
Stock=0/quantity>stock разрешены, quantity ограничено контрактом заказа
(0.001–1 000 000, до трёх десятичных знаков), а не остатком.
Backend AC-19 реализован в feat/ac-19-backend-orders; это не подтверждает rollout production.
OrderModal проверяет имя/email/телефон/город/согласие. CartPage через
`shared/api/submitOrder.ts` отправляет whitelist DTO из `orderContract.ts`:
Контракт v2: items id/quantity + контакты, обязательный Idempotency-Key UUID v4.
Сервер возвращает снимок items/total и notification status. Lookup по заголовку,
повтор того же payload с тем же ключом после timeout. Pending marker хранит только
ключ и fingerprint; старый marker без ключа требует ручной сверки. Web Lock и
полная валидация ответа перед clearCart/purchase сохраняются. Аналитика использует
server items/total. Подробности и rollout — [orders-contract.md](orders-contract.md).

## SEO, контент и телеметрия

JSON-LD HTML-renderers ServerStructuredData/StructuredData и generateJSONLD
используют общую shared/utils/serializeJsonLd.ts (экранирование <). Генераторы
Schema.org остаются прежними; SEOHead записывает JSON через DOM textContent.

- Основные серверные metadata: `shared/utils/seo.ts`; категория/товар используют
  `structuredDataUtils.ts`. Главная/статьи используют класс из `structuredData.ts`.
- Breadcrumbs и избранное используют третий генератор из клиентского
  `StructuredData.tsx`. `/catalog` подключает серверный generateCatalogMetadata;
  `/favorites` пока полагается на SEOHead с DOM-эффектом.
- Информационные страницы берут sections из `FOOTER_PAGES` и используют
  InfoPageLayout; metadata читают `SEO_META`. На contact/feedback вместо формы
  показано явное сообщение о недоступности отправки и mailto/tel из COMPANY_INFO
  (includeContactOptions). Сервиса обращений в текущем Express нет.
  Карта загружается внешним Yandex Maps script.
- AnalyticsConsentProvider хранит отдельный versioned выбор и управляет SDK/events/
  Vitals. До согласия scripts не монтируются; старое notice не является согласием.
  Footer открывает настройки, отказ останавливает counters с reload. Конфигурация
  CI/Docker/verification и приёмка — [analytics-configuration.md](analytics-configuration.md).
- useAnalyticsTracking оборачивает ecommerce/UI events; не все события подключены
  к UI. RouteListener управляет только навигационным overlay, не page views.
- WebVitalsReporter динамически импортирует web-vitals, отправляет beacon/fetch
  на `/api/web-vitals`; Next handler пересылает в GA Measurement Protocol.
  SQL-примеры в старых docs не означают, что база метрик реализована.

## Полная поверхность маршрутов

| Группа                | Маршруты                                                                                                                                                                                                                                                                                                              |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Магазин               | `/`, `/catalog`, `/catalog/[category]`, `/product/[id]`, `/cart`, `/favorites`                                                                                                                                                                                                                                        |
| Компания              | `/about`, `/team`, `/careers`, `/news`, `/partners`                                                                                                                                                                                                                                                                   |
| Поддержка/контакты    | `/faq`, `/support`, `/contact`, `/feedback`, `/location`                                                                                                                                                                                                                                                              |
| Условия/контент       | `/shipping`, `/returns`, `/privacy`, `/articles`                                                                                                                                                                                                                                                                      |
| Служебные             | `/health`, `/robots.txt`, `/sitemap.xml`, not-found                                                                                                                                                                                                                                                                   |
| Сотрудники            | `/admin/login`, защищённые `/admin`, `/admin/imports`, `/admin/products`, `/admin/products/[id]` и `/admin/catalog`; неизвестные admin paths — noindex fallback                                                                                                                                                       |
| Next staff API        | GET `/api/admin/me`, POST/DELETE `/api/admin/session`, CRUD `/api/admin/categories` и `/api/admin/attribute-definitions`, GET/POST imports, GET imports/:id/report, POST review/apply/recalculate/cancel, products list/detail/PATCH/publish/preview и media upload/preview; production Nginx отправляет их в Express |
| Next API GET          | `/api/catalog-tree`, `/api/categories`, `/api/catalog/[category]`, `/api/product/[id]`, `/api/search`, `/api/web-vitals`                                                                                                                                                                                              |
| Next API POST         | `/api/orders`, `/api/web-vitals`                                                                                                                                                                                                                                                                                      |
| Внешние ожидаемые API | `/api/auth/register`, `/api/auth/login`, `/api/auth/me`, `/images/...`; локальных handlers для них нет                                                                                                                                                                                                                |
| Ссылки без реализации | `/articles/[slug]`, `/help`, `/search?q=...` в SearchAction                                                                                                                                                                                                                                                           |

## Связность и точки изменения

Статический граф построен TypeScript AST и разрешением alias из tsconfig: 142
модуля, 31 framework entrypoint, 518 import/export/dynamic-import деклараций.
Граф включает type imports и reexports: достижимость файла не означает рендер
компонента, недостижимость не доказывает бесполезность.

Общий barrel `shared/components/index.ts` реэкспортирует 20 модулей. Подтверждены
runtime-циклы через
`CatalogPage → Catalog → GridProductCard → LinkTrack → NavProgress → barrel`.
Цикл `InfoPageLayout → barrel → InfoPageLayout` устранён прямым импортом Container.
В отличие от них обратный импорт `Category` из RecursiveCategory стирается при
транспиляции: это типовая связь, не runtime-цикл (A-17).

Для изменения категории сверяй одновременно catalogTree, header search,
дерево dropdown, URL страницы, product.groupId, metadata и sitemap. Для изменения
Product проверяй обе карточки, product client, persisted stores, order payload,
поиск и JSON-LD. Для конфигурации — `.env.example`, Dockerfile, workflow,
constants и внешнюю production-маршрутизацию. Эти связи отражены в трёх
[skills](../AGENTS.md).

## Сборка и выпуск

GitHub Actions: npm ci → production npm audit → lint → build → typecheck → Docker
build и liveness `/health`. Затем публикуется GHCR-образ, deploy использует digest,
SSH с проверкой host key, production Environment. Docker собирает standalone,
runner работает от `node`. `/health` проверяет только живость процесса.
Полноценная проверка API/заказов в workflow отсутствует; полный dev audit не входит
в исходный gate. После A-12 CI дополнительно выполняет полный npm audit
с порогом high (включая dev/build), а optimizeCss использует npm alias
critters → beasties@0.5.7. Babel parser/core как прямые неиспользуемые зависимости
удалены; minimatch больше не принуждается к несовместимой общей major-версии.
Подробности: [tooling audit](tooling-audit.md). Реальные secrets, наличие Variables, состояние сервера и ротация старого
ключа из замечания DEPLOYMENT здесь не проверены.

Pre-commit и CI используют npm run validate; подробности: [guard](commit-guard.md).

AC-24: admin import показывает ожидание POST рядом с формой, имена товаров/авторов
и возвращает фокус к началу отчёта при пагинации. Пропуск просмотра требует явного
предупреждения, подтверждает текущую версию через review и не вызывает apply.
Подробности и совместимость дополнительных DTO полей — в [AC-14](admin-imports.md).

AC-24: начальный/reset диапазон цены 0–100000 не отправляет minPrice/maxPrice.
SSR и клиент используют catalogPriceParams; явный изменённый диапазон сохраняет
ценовой фильтр. Это оставляет price=null карточки в обычном каталоге.
