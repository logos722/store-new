# Техническое состояние Store New

Аудит: **2026-12-25**, commit **42d93bc**. Исходное рабочее дерево чистое.
Повторная проверка A-01/A-02 на Node 24 / Next 15 приведена в конце отчёта;
исходные измерения ниже сохранены как история аудита.
Результат: [29 приоритетных задач](backlog.md),
[карта архитектуры](../architecture.md),
[правила](../rules/project.md) и три проектных skills через [AGENTS.md](../../AGENTS.md).

## Основной вывод

Для текущего масштаба архитектура достаточно проста: один Next.js frontend,
внешний Express backend, React Query для каталога и Zustand для состояния
магазина. Перевод в монорепозиторий или введение отдельного framework внутренних
правил не обоснованы. Главный долг — в согласованности границ: slug/UUID,
SSR/client state, API DTO, обработка ошибок и конфигурация телеметрии.

Линтер, типы и сборка локально проходят, но установленные зависимости расходятся
с lockfile. Изолированная HTTP-проверка подтвердила падение товара при неизвестной
группе, подмену backend 503 ответом 404, неправильное наличие и битые ссылки.
Формы обратной связи не подключены к отправке. Исполняемых тестов нет.

Подтверждённых critical-задач в исследованных границах нет; 12 задач major,
14 normal и 3 minor. Уязвимости dev-цепочки и незащищённое HTML-встраивание
JSON-LD требуют приоритетной доработки, но факт эксплуатации не установлен.
Неиспользуемые возможности следует выбирать по пользе, а не включать все сразу:
готовые серверные metadata полезны уже сейчас; авторизация требует отдельной
подготовки; дубли фильтров/каталога увеличивают долг.

## Область и методика

Проанализированы структура всего `src`, импорты и реэкспорты всех TS/TSX-файлов,
маршруты, manifest/lock/config, workflow, Dockerfile, DEPLOYMENT, public-ресурсы и
доступные локальные инструкции. Углублённо прослежены основные потоки магазина,
провайдеры, SEO и телеметрия. Историческая документация сверялась с действующими
entrypoints, а не принималась за доказательство реализации.

| Подсистема | Что проверено | Результат / задачи |
| --- | --- | --- |
| Toolchain | Node, manifest/lock/installed, TS/ESLint, сборка | Несовпадение среды A-01; strict=false A-24; тесты A-11 |
| Маршруты | Все page/route entrypoints, metadata routes, ссылки | 20 страниц, 7 route handlers; slug/UUID и отсутствующие страницы A-15 |
| Каталог/поиск | SSR, initialData, query keys, debounce, infinite pages | URL/store не синхронизированы A-10; race поиска и кэширование A-19/A-23 |
| Товар | Группа, slug redirect, ошибки backend, stock | 500 неизвестной группы A-02, ложный 404 A-05, stock=0 A-14 |
| Корзина/заказ | Actions, totals, persist, форма, success flow | Нет валидации количества A-14; неподтверждённый success A-04; миграции A-20 |
| Избранное/auth | Снимки товаров, ids, feature flags, провайдеры | Не удалять как мёртвое; миграции A-20, подготовка auth A-22 |
| SEO/контент | Raw HTML, generators, JSON-LD, sitemap/robots | Неиспользуемые metadata A-13; сериализация A-09; дубли и контент A-25 |
| Аналитика/Vitals | Флаги, scripts, event callers, отправка collector | Неисполняемые настройки A-07/A-08, неполное подключение A-21 |
| UI/стили/ресурсы | Mobile variants, формы/модалки, loader, module imports | Формы A-03, images A-06, keyboard-пробелы ниже, очистка A-27/A-28 |
| Связность | AST-импорты, alias, barrel/runtime cycles | A-17; кандидаты на удаление/переиспользование A-23 |
| CI/CD | Jobs, audit gate, image/digest/SSH, liveness | Хорошая базовая изоляция выпуска; dev audit A-12; функциональный smoke A-11 |
| Документация | Git-видимость, версии, ссылки, существующие rules | docs игнорируется, Cursor rules пусты; A-26 и новые инструкции |

Статический граф: **142 TS/TSX-модуля, 31 framework entrypoint, 518 деклараций
import/export/dynamic import**; разрешение alias через TypeScript и tsconfig.
Всего `src`: **210 файлов**, из них **60 CSS/SCSS**. Граф учитывает type imports
и barrel reexports, поэтому для выводов о runtime дополнительно проверялась
транспиляция и конкретные потребители. Полный каталог маршрутов и точки изменения
даны в архитектуре; недостижимость в графе не приравнивалась к мёртвому коду.

## Проверки и фактические результаты

### E-01. Среда и исходное состояние

Команды: `git status --short`, `git rev-parse --short HEAD`, `node --version`,
`npm --version`; сравнение package.json / package-lock / установленных package.json.
Git вызывался с process-local `-c safe.directory=C:/store-new` из-за ownership
репозитория; глобальная конфигурация Git не изменялась.

| Компонент | Manifest / lockfile | Локальная установка |
| --- | --- | --- |
| Node | `.nvmrc`: 24.22.2, engines >=24 <25 | 22.22.2 |
| npm | Явно не закреплён | 10.9.7 |
| Next | 15.5.29 / 15.5.29 | 14.2.30 |
| React / React DOM | 18.3.1 / 18.3.1 | 18.3.1 |
| TypeScript | ^5.5.3 / 5.5.3 | 5.5.3 |
| sharp | 0.35.5 / 0.35.5 | 0.34.3 |
| swiper | ^12.0.3 / 12.2.0 | 12.0.3 |

Это локальное отклонение, а не доказанный дефект lockfile или CI. Чистый `npm ci`
и смена локального Node в рамках документационного аудита не выполнялись, чтобы
не заменять пользовательскую установленную среду. Для проверки release требуется
A-01. Никаких обновлений manifest/lockfile в этом аудите не сделано.

### E-02. Lint, типы и build

| Команда | Результат | Ограничение |
| --- | --- | --- |
| `npm run lint` | Exit 0 | На существующих node_modules |
| `npm run typecheck -- --incremental false` | Exit 0 | strict=false, на существующей установке |
| `npm run build` | Exit 0, static generation 26/26 | Реально Next 14.2.30, не целевой Next 15 |
| Docker server info | Не выполнено успешно | Docker CLI есть, daemon pipe отсутствует; доступ к локальному Docker config также ограничен |

Build выдал warning `Unrecognized key(s): outputFileTracingRoot`, предупреждение
об устаревшем caniuse-lite и два `fetch failed / ECONNREFUSED` при генерации,
но завершился успешно. Не приписывать warning о конфигурации целевому Next 15:
сборка использовала старый Next. Возможность build без живого backend подтверждена
только на этой установке; сохранённое `/api/categories` отображалось как статическое
в Next 14 — это тоже не характеристика целевой версии.

Ориентировочная First Load JS из этой сборки: общий 87.3 kB; категория 173 kB,
главная/избранное 162 kB, товар 159 kB. Это не Lighthouse baseline и не измерение
полевых LCP/INP/CLS. Документационные изменения не меняют bundle приложения.

### E-03. Зависимости и известные advisory

`npm audit --omit=dev --json`: **exit 0, 0 уязвимостей**.
`npm audit --json`: **exit 1, 32 затронутых пакета**: 16 critical, 12 high,
4 moderate. Lockfile v3 содержит 423 package entries, включая root; audit
сообщил 422 dependency nodes. Результат относится к графу зависимостей проекта
на дату проверки; он не доказывает безопасность старого установленного Next 14.

Первичные advisory затрагивают cross-spawn (включая command injection на Windows),
minimatch, semver, css-what и domutils. Остальные записи включают распространение
severity по цепочкам ESLint/Babel и build tooling. Это не 32 независимых бага и
не свидетельство выполнения произвольного кода в работающем магазине.

CI запускает только `npm audit --omit=dev --audit-level=high`; dev-пакеты
устанавливаются в builder. В overrides закреплён minimatch 11.0.4, который входит
в диапазон проверенного advisory. Исправлять следует по A-12, проверяя совместимость
tooling и достижимость, а не обновляя всё принудительно.

Проверены первичные источники: [cross-spawn](https://github.com/advisories/GHSA-ghv9-86vm-4v8m),
[minimatch](https://github.com/advisories/GHSA-cf2h-pxjq-68xw).
Вывод об уровне задачи учитывает доступность входов в проекте, а не только метку
severity из реестра. Повторный аудит нужен при изменении lockfile и перед выпуском.

### E-04. Изолированный HTTP smoke

После локального build запущен Next на `127.0.0.1:3117`; `API_BASE_URL` только
дочернего процесса направлен на временный HTTP fixture backend на loopback.
Fixture возвращал товар с известной группой PVC и stock=0, товар с неизвестной
группой, backend 503, одну страницу каталога/категории и пустой search result.
Запросы выполнялись серверным HTTP-клиентом, без исполнения browser scripts.
Оба временных сервера завершены. Реальные backend, заказы и analytics не вызывались.

| Запрос / сценарий | Наблюдение |
| --- | --- |
| `/health`, `/` | 200 |
| `/catalog` | 200, raw title = корневой «Гелион - Интернет-магазин сантехники» |
| `/catalog/PVC` | 200 |
| `/catalog/936a16d1-79a7-11e6-ab15-d017c2d57ada` | 404; такой UUID использует breadcrumb категории |
| `/product/fixture-good` | 200, текст stock=0 попал в «В наличии (…)» |
| `/product/fixture-unknown` | 500; server error о чтении title у undefined |
| `/product/fixture-error`, backend 503 | Frontend 404 |
| `/articles/how-to-choose-perfect-product` | 404; такой адрес генерирует текущая карточка статьи |
| `/help` | 404 |
| `/sitemap.xml` | 200, включает отсутствующий `/help` |
| `/robots.txt` | 200 |
| `/api/search?query=fixture` | 200 |
| `/api/web-vitals` GET | 200; POST с реальной отправкой не запускался |

Fixture backend получил два одинаковых обращения первой страницы категории и
два запроса обычного товара. Для ошибки/SSR retry число может отличаться; проверка
не используется как гарантия количества fetch на Next 15.

Для воспроизведения после A-01: запустить аналогичный изолированный fixture;
использовать product DTO с id/slug/name/description/price/image/category/groupId/
stock/quantity; известный groupId взять из CatalogId.PVC. Повторить таблицу на
production build, не на dev server. Внешние scripts/POST использовать только с mocks.

### E-05. Изолированные проверки утилит и stores

Текущие TS-модули imageLoader/useCartStore транспилированы в памяти TypeScript,
выполнены с подставным storage; файлы приложения и storage браузера не менялись.

| Проверка | Фактический результат |
| --- | --- |
| imageLoader: `import_files/example.jpg` | `https://gelionaqua.ruimport_files/example.jpg?w=320&q=75` |
| imageLoader: `https://example.test/a.jpg?token=sample` | Второй `?w=320&q=75` внутри существующего query |
| imageLoader: `/images/example.jpg` | Возвращается исходный URL без width/quality |
| cart.addItem с qty=-2 и price=10 | quantity=-2, totalPrice=-20 |
| cart.updateQuantity с NaN | В состоянии NaN, totalPrice не конечное число |
| cart.addItem с stock=1, qty=3 | Количество 3 принимается |
| JSON.stringify строки с литералом закрывающего script-тега | Литерал сохраняется; HTML-контекст не экранирован |

Последняя проверка доказывает свойство сериализации, а не возможность управления
товарными данными внешним атакующим. Для исправления JSON-LD сопоставлены
[рекомендации Next.js](https://nextjs.org/docs/app/guides/json-ld).

## Неиспользуемые возможности и кандидаты на очистку

| Кандидат и основание | Полезность / готовность | Рекомендация и задача |
| --- | --- | --- |
| generateCatalogMetadata, generateCartMetadata, generateFavoritesMetadata: экспортированы в seo.ts, нет вызовов | Готовая основа server metadata | Подключить, проверить raw HTML; A-13 |
| IS_CATEGORY_MULTISELECT_ENABLED=false; UI branch и repeated `categories` уже реализованы | Полезно для подбора; backend semantics не проверена | Сохранить выключенным, протестировать multiple selection и URL перед включением; A-23 |
| IS_AUTH_ENABLED=false; provider/helper/modal всё ещё подключены | База входа есть, законченного кабинета здесь нет | Доработать только при потребности; исправить ошибки/сессии/backend routing; A-22 |
| OptimizedImage.tsx: нет импортов из entrypoints | Loader/error/fallback UI может пригодиться | Сначала reset при смене src и существующий fallback; затем выборочное внедрение; A-06/A-23 |
| useFilters.ts: нет импортов; дублирует активный Zustand store | Альтернативный локальный подход, не дополнительная функция | Выбрать один источник; по умолчанию удалить дубль после переноса нужного; A-10/A-23 |
| app/api/catalog.ts, products.ts, images.ts: mock GET без consumers и route.ts | Устаревшие примеры, не HTTP handlers | Удалить после проверки типов-потребителей; A-23. auth.ts здесь используется и не является сиротой |
| shared/components/catalog/CatalogPage.tsx и components/Catalog.tsx | Старый ручной paging; достижимы через barrel, но нет JSX-потребителя CatalogPage | Удалить старую цепочку/реэкспорт после проверки; не включать поверх infinite query; A-17/A-23 |
| shared/components/articles/Articles.tsx (+ stylesheet): нет импортов | Дублирует действующий ArticleList | Удалить дубль, реальные страницы статей — отдельное продуктовое решение; A-15/A-23 |
| SEO examples ProductWithSEO/CatalogWithSEO | Только примеры, не production | Сохранить как актуальные примеры или убрать устаревшие; не включать в статистику потерянной функции; A-23 |
| stores/index.ts, shared/hooks/index.ts, Tooltip/index.ts и types/cart.ts | Неиспользуемые barrels/типовой контракт | Оценить public-interface пользу; не объявлять функциональными багами; A-23/A-24 |
| trackSearch/trackAddToFavorites/trackPageView и готовые hooks | Реальная аналитическая польза, отсутствуют нужные callers | Подключать по ожидаемой матрице событий; A-21 |
| public site.webmanifest/favicon/apple-icon | Ресурсы уже есть, layout содержит старый TODO | Подключить существующие имена; A-27 |
| page.module.css, WarningsPanel.module.scss | Нет найденных ссылок | Удалить подтверждённые сироты; A-28 |
| @babel/eslint-parser и sass.config.js | Явных потребителей в конфигурации не найдено; активен TS parser, sassOptions в next.config | Проверить npm/dependency paths и tooling перед удалением; A-12/A-23 |

**Исключения статического графа:** imageLoader недостижим из route-import graph,
но подключён `next.config.js` через loaderFile. CookieConsent.module.scss выглядит
неиспользуемым при поиске только относительных imports, однако активно импортируется
через alias в AnalyticsProvider. Type imports из app/api/types используются даже
при неиспользуемых mock-функциях. Эти файлы нельзя удалять автоматически по списку
«orphan». Все прямые runtime-библиотеки manifest имеют найденное использование;
гипотеза о массово лишних production dependencies не подтвердилась.

## Дополнительные наблюдения

- У двух полей поиска почти одинаковая async-логика без AbortSignal/защиты от
  старого ответа. Объединение в общий hook целесообразно при A-23, с регрессией
  «медленный старый запрос завершается после быстрого нового».
- OrderModal не реализует focus trap, Escape и возврат фокуса; в автокомплите
  городов нет управления стрелками/Enter. Search results — clickable div без
  клавиатурного выбора; tooltip открывается hover/click, не focus. Эти статические
  пробелы входят в acceptance A-11 и доработки A-03/A-04/A-23; фактическая
  доступность со screen reader и на устройствах не измерялась.
- Sidebar и mobile drawer дублируют ProductFilters и фиксированные IDs minPrice/
  maxPrice/inStock; при одновременном присутствии DOM IDs дублируются. Проверить
  уникальность IDs/labels и focus при A-10/A-11.
- Доказаны runtime-циклы вокруг общего shared barrel; обратный type import
  RecursiveCategory → Category стирается. Нет основания считать его тем же
  runtime-дефектом. Новое правило прямых внутренних imports предотвращает
  повторение, не требует массового переезда каталогов.
- Положительные элементы: частичное разделение server/client, initialData каталога,
  no-store для цены/товара, phone/email validation, состояния отправки заказа,
  пагинация и error/retry UI, non-root Docker runner, image digest и проверка SSH
  host key. Наличие этих элементов не устраняет перечисленные расхождения.

## Ограничения и внешние проверки

| Не подтверждено | Что требуется для закрытия |
| --- | --- |
| Build/runtime на Node 24 + чистом lockfile | A-01: подготовленная среда, npm ci, повтор команд и smoke |
| Реальная production-маршрутизация API/Vitals/images | Nginx/Compose и runbook backend; проверить адрес назначения каждого запроса |
| Заказ: пересчёт цен/наличия, запись, ID и идемпотентность | Код/контракт Express, тестовый backend; A-04 |
| Auth, refresh/expiry и необходимость личного кабинета | Backend contract и решение продукта; A-22 |
| Фактическая модель согласия и правовые требования | Решение владельца; аудит фиксирует техническое несоответствие A-08 без юридического заключения |
| Полнота sitemap и реальные API limits | Размер ассортимента, пагинация/feeds backend; A-16 |
| Поведение гидратации, keyboard, search race и navigation overlay в браузере | Mock backend + browser regression в A-11, заполненный storage и mobile viewport |
| Performance и доставка событий в production | Подготовленный production build, измерения, тестовые counters/collector; A-07/A-21/A-29 |
| GitHub Secrets/Variables, текущий deploy, откат, ротация старого ключа | Внешний runbook/доступ к infrastructure; DEPLOYMENT содержит напоминание о бывшем debug key, сама история/состояние ротации не проверялись |

Реальный production не сканировался; `.env.local` не читался и не включался в
вывод. Локальный build стандартно загрузил его, что отражено в логах Next; значения
не публиковались. Полная история Git на секреты и внешний backend не аудировались.
Нет постоянных новых тестовых серверов, зависимостей или генераторов.

## Состав выполненных изменений

Добавлены только AGENTS.md и материалы `.agents`: архитектура, правила, три
самостоятельных SKILL.md, этот отчёт и backlog. Директория находится под Git,
в отличие от существующей игнорируемой `docs/`. Rules открываются через AGENTS.md,
а skills имеют YAML name/description для discovery и ограниченную область применения.
Генераторы и вспомогательные scripts не добавлены: трёх коротких workflow достаточно.

Прикладной код, настройки, manifest/lock, README и старые docs не исправлялись.
Исправления описаны как задачи с evidence, зависимостями и приёмкой. Рекомендуемый
порядок выполнения дан в конце backlog; A-26 помечена частично выполненной новыми
инструкциями, чтобы не выдавать документирование за исправление runtime-дефектов.

## Проверка самих материалов

- Все три skills прошли штатный `skill-creator/scripts/quick_validate.py`:
  `Skill is valid!` для каждого.
- Проверены 24 локальные Markdown-ссылки: отсутствующих целей нет.
- В backlog 29 уникальных ID A-01…A-29; распределение: 12 major, 14 normal, 3 minor.
- AST-проверка обоих существующих файлов тестов показала 0 исполняемых statements.
- Git status/список неигнорируемых новых файлов содержит ровно 8 созданных файлов:
  AGENTS.md и 7 материалов `.agents`. Tracked diff пуст: исходники, настройки,
  package.json/lockfile и старые документы не изменены.
- Skills и правила сопоставлены с действующими потоками: imageLoader и cookie
  stylesheet сохранены как используемые; type-цикл не назван runtime-циклом;
  известные недостатки описаны как задачи, а не рекомендуемые паттерны.

Финальные команды валидации выполнены после инфраструктурной ошибки обычного
shell runner; повторный разрешённый запуск завершился успешно. Сам audit не
добавляет исполняемых скриптов и не меняет права/глобальные настройки среды.

## Повторная проверка A-01 / A-02 — 2026-12-25

Ветка `fix/a-01-a-02` от `master` (`eda2835`), совпадение с `remote/master`
подтверждено после fetch. Задачи: [A-01 / #39](https://github.com/logos722/store-new/issues/39),
[A-02 / #40](https://github.com/logos722/store-new/issues/40).

Node **24.22.2** установлен локально в игнорируемой `.tools/node-v24.22.2-win-x64`.
Официальный ZIP сверен с SHASUMS256.txt (SHA-256
`ca1bff5d8ead13c9f2ea404a176db46bd430704d5b5113734049fa365e7799e2`).
Глобальный NVM/PATH не переключался. Для повторения в PowerShell из корня проекта:

```powershell
$env:PATH = "$PWD/.tools/node-v24.22.2-win-x64;$env:PATH"
$env:npm_config_cache = "$PWD/.tools/npm-cache"
node --version
npm run check:environment
```

На другой машине установить Node из `.nvmrc` обычным менеджером версий.
`.tools` исключена также из Docker context. Manifest/lockfile версий не менялись;
`npm ci` завершился успешно (npm 11.19.1, 387 установленных пакетов).

| Проверка | Результат |
| --- | --- |
| `npm run check:environment` | Node 24.22.2; все 31 прямые зависимости совпадают с lockfile |
| `npm ls --depth=0` | Exit 0; нет missing/invalid/extraneous; Next 15.5.29, sharp 0.35.5, swiper 12.2.0 |
| `npm run lint` | Exit 0 |
| `npm run build` | Exit 0; Next 15.5.29, 25/25 статических страниц |
| `npm run typecheck` | Exit 0 после сборки |
| `npm run smoke:product` | Exit 0; /health и 9 product fixtures |
| `npm audit --omit=dev` | 0 уязвимостей |
| `npm audit` | Exit 1; 20 записей: 2 moderate, 17 high, 1 critical; отдельный объём A-12 |
| Docker server info | CLI доступен, daemon pipe отсутствует; контейнер не собран/не запущен |

Smoke запускает production Next и локальный HTTP backend на временных loopback
портах, останавливает оба процесса. Известная, отсутствующая, неизвестная, null,
объект вместо groupId, `__proto__`, `constructor` и отсутствующая category:
HTTP 200, товар/цена, metadata, Product JSON-LD и точные назначения breadcrumbs
проверены. Некорректный price (строка) отклонён до рендера товара.
Проверки environment и smoke добавлены в CI, новых зависимостей нет.

DTO сверялся с `C:/store-new-backNode/controllers/product.controller.js` и
`models/product.model.js`: группа/описание/category необязательны, image может
быть null, остаток приходит как stock. Backend не изменялся.
Глобальный Product по-прежнему требует quantity; parser задаёт 0 как отсутствие
позиции корзины, store при добавлении назначает собственное количество.
Общее разделение типов остаётся в A-24. Ошибки загрузки/DTO пока используют
существующий notFound; различение ошибок остаётся в A-05.

Ограничения этой повторной проверки: HTTP SSR, без браузерной проверки гидратации,
реального backend/production и Docker. Успешная локальная сборка подтверждает
Node 24 / Next 15, но не прохождение контейнерного CI gate.

### Исправление сборки CI — 2026-12-26

В job `160169516931` (run `51809043622`) Node 24.22.2 и проверка зависимостей
прошли. Build упал в Google Fonts loader Next 15.5.29: извлечение расширения
URL регулярным выражением вернуло null (`loader.js:122`). Локальная успешная
сборка не гарантировала повторяемость ответа внешнего Google Fonts API в CI.

Montserrat теперь загружается через `next/font/local` из `src/app/fonts`.
Неизменённый variable TTF из google/fonts, OFL и сведения об источнике включены
в репозиторий. Сохраняются swap/preload и CSS variable. Сборка больше не обращается
к Google Fonts за шрифтом. Локально на Node 24.22.2 / Next 15.5.29 прошли build,
lint, typecheck и все 9 product smoke fixtures. Удалённый CI не перезапускался.
Предупреждение о Node 20 относится к runtime закреплённых Actions v4 и не является
причиной данного падения; версии Actions в этом исправлении не менялись.
