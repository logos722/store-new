# AC-16: категории и определения характеристик

Задача: [backend #59](https://github.com/logos722/store-new-backNode/issues/59),
frontend реализация `/admin/catalog`. API сверен с локальными
`routes/admin-catalog-references.routes.js`, `services/catalog-references.js`
и `.agents/catalog-references.md` backend AC-04. Backend не изменяется.

## Поток редактора

Страница содержит только клиентский CatalogReferences под staff gate AC-13.
После подтверждения сессии `loadAdminReferences` запрашивает все категории и
все страницы определений (limit=100, до 1000 записей), включая inactive узлы.
DTO проверяются, циклы/отсутствующие родители отклоняются. Все страницы должны
иметь один непрозрачный catalogVersion; смешанный снимок требует перечитывания.
Данные находятся только в памяти компонента, без React Query/localStorage.

Категории создаются и меняются по стабильному ID. Родитель выбирается из API,
собственная ветка недоступна (защита от цикла); порядок — sortOrder 0..1000000.
Отображаются полный путь, inactive, aliases и legacyGroupIds. Старый slug сохраняет
backend как alias. ERP mapping показан для диагностики и не редактируется этой формой.
PATCH включает revision, DELETE включает только revision и требует подтверждения.

Определения поддерживают text, number с unit, enum со стабильными option IDs и
подписями, bool; filterable и область categoryIds (пусто — весь каталог, иначе
выбранные узлы с потомками). Для остальных типов unit=null, options=[].
Новые записи появляются после перечитывания API, без enum/rebuild frontend.

Сервер проверяет оба draft/published снимка: занятый узел, детей/старые ссылки,
переезд со scoped attributes, деактивацию published ветки, удаление used enum
option, изменение used type/unit. UI сообщает соответствующие ограничения и
предлагает перенос связей/деактивацию. Массовый перенос товаров не имитируется:
он относится к редактору товаров AC-12/15. Контракт товара содержит одну конечную
categoryId; предки вычисляются backend, пользователь не вводит их вручную.
Этот экран управляет справочниками, не сохраняет draft товара.

## Ошибки и безопасность

Same-origin cookies, no-store, timeout 15s, CSRF на каждой mutation. Нет
автоматического повтора. Успех требует ожидаемый HTTP статус, валидный DTO и
успешное перечитывание всего справочника. Даже при потере ответа операция могла
сохраниться: форма блокируется до явного перечитывания. Оно сбрасывает форму.
409 и ошибки API не превращаются в успешное сохранение. 401/403 очищают staff
state через rejectAccess и скрывают private UI; unmount отменяет запросы.

Локальные Next handlers разрешают только categories/attribute-definitions CRUD,
передают PATCH/DELETE JSON body, Cookie/Origin/CSRF и исходные статусы через
proxyAdmin. Production обслуживается Express через Nginx. Pending invalidation
не объявляется завершённым обновлением публичного каталога (AC-20).

## Проверки

- `node --test scripts/admin-references.test.mjs`: четыре типа, malformed DTO,
  пути/циклы, все страницы, смешанные версии, CSRF/revision, статусы и потеря ответа.
- `npm run build` → `npm run smoke:admin`: gated HTML `/admin/catalog`, proxy
  pagination/POST/PATCH/DELETE, JSON body, CSRF и конфликт. Fixture не проверяет Mongo.
- `ADMIN_SMOKE_HOLD=1 npm run smoke:admin`: локальный браузерный стенд из
  [admin-access.md](admin-access.md), дополненный in-memory AC-04-shaped registry
  (3 категории, 101 определение). Только фиктивные данные, реальные товары не меняются.
  `occupied` запрещает удаление/деактивацию, `definition-0` — смену использованного
  enum типа/удаление option. Реальные backend CAS/ссылки покрыты backend AC-04 suite.
- Playwright MCP: create/rename/move/order/deactivate/delete, сохранённый ID,
  цикл, занятый узел, четыре типа, used option/type conflict, mobile/keyboard.
  Production HTTPS/Nginx и общий релиз persistent каталога требуют отдельного стенда.
