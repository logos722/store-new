---
name: seo-analytics
description: Изменение Metadata API, JSON-LD, sitemap, robots, ecommerce-аналитики и Web Vitals Store New с проверкой SSR и конфигурации окружений.
---

# SEO и наблюдаемость

Используй для изменений поисковых метаданных, структурированных данных или
телеметрии. Изолированная стилизация cookie banner не требует проверки всего SEO.
Карта связей — [architecture.md](../../architecture.md), известный долг —
[backlog](../../audit/backlog.md).

## Найти действующий путь

- `src/shared/utils/seo.ts`: серверные metadata и normalizeImageUrl; генераторы
  catalog подключён серверно; генераторы cart/favorites пока не подключены к маршрутам.
- `src/shared/utils/structuredDataUtils.ts`: категория/товар;
  `structuredData.ts`: главная/статьи; клиентский `StructuredData.tsx`: Breadcrumbs
  и избранное. Не добавляй четвёртый параллельный генератор.
- `SEOHead.tsx` меняет DOM после mount; это не замена Metadata API и raw HTML.
- sitemap, robots, ссылки UI и canonical должны использовать одни публичные URL.

Root layouts `(storefront)` и `(admin)` изолируют магазинную аналитику полной
навигацией между разделами. Admin metadata noindex; X-Robots-Tag/private-no-store
на admin/preview префиксах задаёт next.config, robots запрещает их, sitemap
оставляет публичный allowlist. Не добавляй private данные в общий SSR/metadata.
Проверка изоляции и proxy — `npm run smoke:admin`, детали: [admin-access.md](../../admin-access.md).

## Метаданные и JSON-LD

Проверяй исходный HTTP HTML: title, description, canonical, robots, Open Graph,
JSON-LD. Клиентский DOM может скрывать отсутствие серверного результата.
Для private cart/favorites noindex нужно проверять отдельно от robots.txt.

Данные backend попадают в JSON-LD. Корректный JSON не гарантирует безопасное
встраивание в HTML script: оба StructuredData renderer и generateJSONLD используют
общую serializeJsonLd, экранирующую < как JSON Unicode escape. DOM textContent
в SEOHead остаётся отдельным контекстом. Регрессия: scripts/json-ld.test.mjs
и product smoke с опасным описанием из fixture backend. Учитывай рекомендации по
[JSON-LD](https://nextjs.org/docs/app/guides/json-ld).

У metadata и видимого товара должны совпадать slug, price, currency, наличие,
изображение. Проверяй string URL и StaticImageData; type assertion не преобразует
изображение в строку. Убедись, что локальный ресурс существует, а внешний адрес
не содержит внутренний Docker hostname.

Product и Collection JSON-LD используют общий `structuredDataUtils.ts`, включая
обёртки legacy/client генераторов. При unavailable/price=null Offer отсутствует;
для доступного товара stock=0 используется BackOrder. Metadata не должны
содержать price amount/currency или обещание покупки недоступного товара.
Product schema включает опубликованную gallery, metadata используют главное
фото. Сверяй эти состояния через product-contract tests и raw HTML smoke.

Sitemap загружает публичное API-дерево и все страницы каждой категории по ID по 500 товаров,
без фильтров цены и наличия. URL товара использует encodeURIComponent(slug || id),
как canonical в seo.ts; дедупликация по URL.
Страница товара декодирует params.id один раз перед запросом API
и сравнением со slug: smoke проверяет кириллицу, спецсимволы и буквальный `%25`
на установленном Next.js 15.5.29. Статические маршруты перечислены
в shared/api/buildSitemap.ts: при добавлении страниц сверяй состав с App Router. Не включай
`/help`, `/articles/[slug]`, cart/favorites и параметры фильтров.
lastmod отсутствует: текущий catalog DTO не содержит дат изменения.
Ошибки API/JSON/пагинации прерывают генерацию с HTTP 500, без частичного XML;
Пустая persistent категория (total=0,totalPages=0) допустима; 404 остаётся ошибкой генерации.
Sitemap обслуживает явный app/sitemap.xml/route.ts с force-dynamic/no-store:
стандартный Metadata Route Next отдаёт public/must-revalidate, поэтому здесь не используется.
AC-20 проверяет совпадение opaque version дерева и страниц, при изменении генерация
завершается ошибкой до отправки XML. Политика и проверки —
[catalog-freshness.md](../../catalog-freshness.md).
Ограничение одного файла — 50 000 URL; при росте потребуется индекс Sitemap.
После build запускай `npm run smoke:sitemap`: fixture проверяет XML, реальные
статические маршруты, >5000 товаров, ID fallback, кодирование и отказы API.
Инструкция для Яндекса и скачивания XML: [sitemap-operations.md](../../sitemap-operations.md).

## Аналитика и Web Vitals

Сверяй constants, provider, `.env.example`, Dockerfile и workflow. Публичная
конфигурация встраивается при build, GA_API_SECRET должен оставаться серверным.
AnalyticsConsentProvider управляет SDK, events и Vitals. Политика по умолчанию
требует явного согласия; false/неверное значение REQUIRE_CONSENT блокирует build. Настройки, storage,
выключение и порядок выпуска — в [конфигурации](../../analytics-configuration.md).

WEB_VITALS_ENABLED=false отключает reporter/collector в production. Collector
ограничивает body, принимает 0, проверяет поля, credentials/ответ и timeout.
GA_API_SECRET остаётся runtime-only; отсутствие настройки даёт no-op 204.
Проверяй scripts/analytics.test.mjs и production Nginx proxy; внешних отправок
из fixtures быть не должно.

Для tracking проверь момент готовности и быстрые действия до lazyOnload. Функция
trackPageView существует, но router listener её не вызывает. Избранное и два
поиска также не используют все готовые tracking-функции (A-21). Не обещай полноту
событий без проверки route transitions, повторного mount и ошибок скриптов.

## Приёмка

Raw HTML при первом запросе и переходах; 404 отдельно от 503; безопасные JSON-LD
строки; доступные OG/images; sitemap без битых адресов; metadata private страниц;
analytics on/off, отсутствие ID, задержанная загрузка; одна ожидаемая запись
page/product/purchase; Vitals 0/некорректный ввод и недоступный collector.
Выполни lint/typecheck/build для затронутых серверных страниц. LCP/INP/CLS оценивай
измерением в подготовленной среде; цифры из комментариев не являются baseline.
