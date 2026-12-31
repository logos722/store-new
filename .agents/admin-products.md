# AC-15: список и редактор товара

Задача [backend #58](https://github.com/logos722/store-new-backNode/issues/58).
Frontend использует v1 из backend `.agents/contracts/admin-catalog-admin-v1.md`.
Backend AC-12 проверен на локальном `master`, commit `7fe6873` (2026-12-31).
Products routes, media AC-11 и validation AC-04 сверены с фактическим кодом.
Backend этой задачей не изменён.

## Поток

`/admin/products` и `/admin/products/[id]` читают данные только после staff gate.
Список ищет по q (name/ID/article), categoryId, publication, erp; страницы по 20.
Summary v1 не содержит categoryId: для текущей ограниченной страницы клиент
читает detail и показывает редакторскую категорию, не ERP groupId. Это до 20
дополнительных запросов; при расширении summary можно убрать их. Смена запроса
и unmount отменяют загрузку; устаревшие ответы не отображаются.

Форма в памяти, без localStorage. Draft содержит только name/description/categoryId,
typed attributes и ordered gallery (assetId/alt). ERP отдельно read-only.
Definitions/categories из admin registry, включая inactive. Один конечный узел,
область attributes учитывает предков. Text <=1000, number finite, enum option ID,
bool; unit только в отображении из definition, не в staff mutation. Optional content
пустым допустим; незавершённое название/category допустимы в draft по контракту.
Publish требует непустое название и активный конечный узел. Backend повторяет validation.

Upload multipart `file` + `productExternalId`, JPEG/PNG/WebP до 10 МиБ, до 20 фото.
Upload сам не меняет draft: новая привязка требует Save. Первое фото главное,
порядок/alt/удаление меняют только форму. Bytes идут через staff-only media preview;
Next Image использует unoptimized, чтобы браузер передавал cookie напрямую,
без публичного optimizer. Публичный `/api/media/:id` тоже отдаёт исходные bytes
и запрещает query: imageLoader сохраняет его абсолютные URL без `w`/`q`, иначе
галерея и thumbnails получают HTTP 400. Legacy image URLs сохраняют прежнее поведение.

Save PATCH передаёт `{revision,draft}` и не публикует. Publish POST отдельно
передаёт только `{revision}`, требует сохранённую форму и явное подтверждение.
Pending invalidation не объявляется завершённым обновлением витрины.
Preview GET требует сохранённый draft и совпадение revision. Отдельная boundary
допускает неполное имя; media URLs обязаны быть staff-only. ProductPresentation
переиспользует отображение витрины без аналитики, SEO, Query и покупки.

При 409/неоднозначном результате mutation кнопки записи блокируются. Клиент читает
актуальную карточку и показывает локальный draft, серверный draft и published.
Локальная форма сохраняется даже при отказе повторного чтения. Пользователь явно
выбирает заменить форму серверной либо принять новую revision с локальными полями;
автоматического merge/overwrite/retry нет. Background /me сохраняет mounted editor
при успешной перепроверке; 401/403 скрывают private UI как и раньше.
Навигация по ссылке списка/закрытие документа предупреждает о потере формы.

## Проверки и границы

`node --test scripts/admin-products.test.mjs`: staff DTO/пустые optional поля/четыре
типа, ошибки, разделение mutation payload, revision, CSRF, malformed JSON,
preview revision/private URLs, multipart и pagination. Включено в test/validate.
`npm run build` → `npm run smoke:admin`: gated HTML, no-store/noindex, proxy
pagination, Save/Publish, 409, anonymous preview/media, multipart/binary delivery.

`ADMIN_SMOKE_HOLD=1 npm run smoke:admin` — браузерный стенд из
[admin-access.md](admin-access.md). Список 22 fixture товаров, вторая запись missing;
enum definition-0, number definition-1 (мм), bool definition-2, остальные text.
Fixture не выполняет настоящий decode, Mongo CAS, public projection и ERP imports.

## Интеграционная проверка с AC-12, 2026-12-31

Node 24.22.2, MongoDB 8.0, production Next и настоящий Express на loopback;
пустой временный dbpath/media root, отдельный тестовый сотрудник. Рабочая БД,
реальные учётные записи и production не использовались. Public reader явно
скомпонован в persistent mode только внутри тестового процесса (default legacy
в backend не переключается этой проверкой).

Backend: с MONGOD_BINARY выполнены admin-products.test.cjs,
admin-products.integration.test.cjs, media.integration.test.cjs и
catalog-storage.integration.test.cjs — 29 tests passed, 0 skipped.

Playwright MCP через Next proxy: настоящий login, upload/decode двух PNG, порядок
и главное фото, все четыре типа attributes, Save, protected draft preview и Publish.
До Publish public product и public media дают 404. Save после первой публикации
оставляет public DTO неизменным, preview показывает новый draft. Следующий Publish
меняет public content; invalidation остаётся pending и так показывается в UI.

Два последовательных ERP-прохода использовали настоящий parseCommerceMl,
ensureProductCard, insertErpRow и CAS activeImportId на изолированной БД. В XML менялись
имя 1С, цена, остаток и Картинка. После каждого прохода весь ProductCard (draft,
published, revision, IDs/slug) совпадал с исходным; сохранялись четыре attributes,
два фото с порядком/alt и байты публичных изображений. Цена/остаток обновились
12.5/2.125 → 21/11 → 22/12; после reconnect данные также сохранились.

При проверке public страницы обнаружено и исправлено добавление `w`/`q` к media
URL. Регрессия покрыта product-contract.test.mjs. После rebuild два ERP-прохода
повторены на новом изолированном стенде: главное изображение и две миниатюры
имеют naturalWidth=24, URL без query, ошибок console на public странице нет.
На странице видны значения text/number с unit/enum label/bool. Editor reload
сохраняет форму из API; после logout product preview и private media дают 401.
Проверки frontend: product-contract 9/9, lint, typecheck, production build,
smoke:product, format:check и git diff --check прошли.

Это проверка parser/storage/persistent reader, а не всего archive/job apply:
AC-09 apply endpoint/оркестрация в проверенном checkout отсутствуют. Полная приёмка
двух импортов через upload/report/review/apply и production HTTPS/Nginx остаётся
отдельной проверкой. Не считать изолированный CAS заменой AC-09.


## Полный apply с AC-09, 2026-12-31

Прежнее ограничение отсутствия AC-09 выше относится к проверке backend `7fe6873`.
После появления AC-09 проверен backend `master` commit `c988a5b`, без изменений
его файлов. Изолированные MongoDB 8.0, временные media/uploads, Node 24.22.2,
production Next и настоящий Express; реальные БД и production не затрагивались.

С MONGOD_BINARY и TEST_7Z_PATH выполнены import-apply.integration.test.cjs,
import-preparation.integration.test.cjs и admin-products.integration.test.cjs:
24 tests passed, 0 skipped. Включены реальные SIGKILL/recovery, fencing,
конкурирующие jobs, replay, сохранность content/URL и public/draft isolation.

Дополнительно временный интеграционный harness создал настоящего тестового staff,
категорию, четыре typed definitions, загрузил и декодировал два PNG через HTTP,
сохранил и опубликовал ручной content через AC-12. Далее два настоящих 7z с
изменёнными именем 1С, ценой, остатком и XML Картинка прошли каждый весь путь:
HTTP upload → runImportOnce с настоящим parser/распаковкой → HTTP report → review →
apply. Pointer вручную не менялся, продуктовые/media/import handlers не мокировались.
Worker вызван явно по одному циклу, без фонового polling и main-only служб.

После каждого apply весь ProductCard оставался deepEqual исходному: draft,
published, revision=3, ID/slug. Два фото сохранили порядок/alt и байты, четыре
характеристики — типы/значения и public characteristics. Цена/остаток обновились
12.5/2.125 → 21/11 → 22/12; ERP sourceName изменился, ручное имя сохранилось.
Повтор каждого apply вернул прежний result. После disconnect/connect Mongo
public content сохранился; оба media HTTP 200, anonymous preview 401, production
Next SSR показывает ручное имя и media URL без resize query. Временные процессы,
БД и файлы данных удалены. Эта проверка HTTP/SSR дополняет прежнюю Playwright
проверку интерфейса; нового браузерного сценария здесь не выполнялось.

Ограничение AC-09 для локальной приёмки снято. Production HTTPS/Nginx, cutover,
нагрузка и обработка pending invalidation AC-20 этой проверкой не подтверждены.
