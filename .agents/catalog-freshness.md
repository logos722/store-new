# Актуальность каталога AC-20

Общая задача: [backend #63](https://github.com/logos722/store-new-backNode/issues/63).
Сверено с локальным backend `feat/ac-20-backend-freshness`, HEAD `4f4fde6`.
Это не подтверждает rollout в production или включение persistent reader.

## Карта кэшей

| Поверхность | Политика |
| --- | --- |
| Главная, категория, detail, metadata | force-dynamic, server fetch no-store; React cache только внутри SSR request |
| Sitemap | app/sitemap.xml/route.ts → shared/api/buildSitemap.ts, force-dynamic, no-store; разные версии между деревом/страницами завершают генерацию ошибкой, следующий GET повторяет чтение |
| Локальные Next GET proxies | proxyPublicCatalog: no-store fetch/timeout, upstream status/body/cache/version/pagination headers; битый success JSON/transport → 503/no-store |
| Production `/api/` | Nginx → Express; изменения Next proxy не заменяют backend policy |
| Дерево и фильтры, каталог, detail, открытый поиск, витрины | React Query, staleTime=0, polling 25s только foreground, refetch при focus/visibility/reconnect |
| Корзина/избранное | Совместимый persisted snapshot; useSavedProductsRefresh на открытых поверхностях, 25s/focus/visibility/online и mutation signal; заказ повторяет серверную проверку перед POST |
| Staff preview/session/diagnostics | private no-store, отдельный root без публичного QueryClient |
| Медиа | Новый asset URL для нового изображения; TTL immutable и legacy images не меняются |

`catalogFreshness.ts` содержит interval/options и same-document event + storage signal
между вкладками. Успешные publish, category/definition create/update/delete, applied
import (включая восстановленный GET job) сигналят сразу, даже при pending.
Draft save, review, upload, ошибки и ещё applying job не считаются публичной mutation.
Повторные чтения одного applied job не генерируют постоянных invalidations.
Storefront listener инвалидирует public queries и обновляет SSR router payload;
без storage остаются polling и focus/reconnect. В admin публичный QueryClient не нужен.

Публичный catalogVersion — opaque token. Ключ каталога содержит его целиком.
Ключи home showcases, search и detail также содержат public token; их ответы
другой версии вызывают обновление дерева и новый query, не заполняя старый key.
Product сохраняет optional catalogVersion; legacy DTO без metadata совместим.
Ответ страницы другой версии не добавляется к накопленным страницам: перечитывается
дерево, новый query начинает с page=1. SSR initialData используется лишь для той же
версии и default фильтра. Legacy ответы без version поддерживаются существующими
парсерами, а дерево требует persistent контракт. Tokens reference mutation, import
result и public response не сравниваются и не подставляются друг вместо друга.
Версия не гарантирует multi-document snapshot при конкурентных операциях.

Detail при refetch error помечает сохранённые данные и блокирует покупку до успешного
обновления. Каталог/витрины показывают ошибку вместо выдачи старых карточек за свежие;
поиск показывает ошибку вместо «ничего не найдено». Меню/фильтры используют общий
query дерева со своими состояниями ошибки. Неуспешный server detail даёт 500;
только upstream 404 означает отсутствие товара. Изменения DTO не превращаются в 404.

Online foreground обнаруживает изменение за 25 секунд плюс запрос/повтор при ошибке;
background/offline не имеет SLA. Ошибка сети требует успешного повторного чтения,
а не повторной бизнес-операции. Открытые metadata/JSON-LD сами по себе не являются
кэшем бизнес-данных; следующий SSR получает текущий публичный каталог.

## Диагностика и восстановление

`/admin` показывает GET `/api/admin/catalog-freshness` каждые 5s и по кнопке.
Проверяются contractVersion=1, policy=no-store, scope=backend и nonnegative counts.
pending означает оставшиеся серверные intents; complete означает серверную обработку
при no-store, без обещания обновить все браузеры. Ошибка диагностики видна отдельно.
При длительном pending проверяют worker/Mongo по backend runbook. Автоматический
повтор durable intents выполняет backend; frontend не повторяет apply/publish.

Включение ISR/CDN/public response cache требует отдельного согласованного durable
invalidation. Текущий backend consumer не очищает старый FE ISR. Для общего rollout
сначала выключить старые FE caches этим изменением, затем пройти сквозную приёмку;
deploy/persistent cutover не выполняются локальными тестами.

## Проверки

- `node --test scripts/catalog-freshness.test.mjs`: реальный InfiniteQueryObserver,
  смена версии между страницами, no-store proxy/status/version headers, диагностика,
  event/storage и недоступность localStorage.
- admin-products/references/imports tests: сигнал при pending, DELETE, applied job,
  отсутствие сигналов от draft/error и отсутствие повторной mutation.
- После build `npm run smoke:freshness`: loopback fixture проверяет следующий SSR,
  metadata/sitemap/API/errors, version headers raw array, private diagnostics,
  смену immutable image URL. `--browser` оставляет fixture до ввода в stdin.
- `smoke:catalog`, `smoke:sitemap`, `smoke:product`, `smoke:checkout`, `smoke:admin`
  дополняют интеграционную проверку. Для UI применяй Playwright MCP: interval,
  focus/reconnect, поиск desktop/mobile, reset страниц, ошибка и восстановление.

Fixtures не доказывают работу production Nginx, Mongo consumer recovery или фактический
ERP apply/publish. Backend имеет отдельные Mongo acceptance suites; общую задачу
нельзя считать принятой на production только по локальным frontend проверкам.

Локальная браузерная проверка 2026-12-31 (Playwright MCP, production build,
loopback fixture): открытый detail обновился по interval за 12.6s вместе с ценой,
остатком и immutable URL; focus, refetch error/disabled purchase, retry и reconnect
прошли. Накопленные 40 карточек сменились первой страницей новой версии (20),
старых карточек не осталось. Desktop/mobile поиск обновился при focus, показал
ошибку API и восстановился; Escape и ширина 390px без horizontal overflow.
Storage signal из другой вкладки обновил home showcases за 154ms. Staff diagnostics
прошли pending → complete → error → complete, без POST. Staff session и summary
в этой UI-проверке были mock; diagnostics/public API — локальные fixture endpoints.
Браузерные вкладки, моки и fixture-процессы после проверки убраны.
