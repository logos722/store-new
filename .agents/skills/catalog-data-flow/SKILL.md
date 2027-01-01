---
name: catalog-data-flow
description: Изменение каталога, поиска, карточки товара, фильтров, SSR-загрузки и API-прокси Store New с проверкой связанных URL и query keys.
---

# Каталог и потоки данных

Используй при изменении загрузки товаров, категорий, поиска или пагинации.
Для изолированной правки цвета/отступа этот workflow не нужен.
Общие границы описаны в [правилах](../../rules/project.md), полная схема —
в [архитектуре](../../architecture.md).

## Найти всю цепочку изменения

- Admin импорт: `/admin/imports?job=ID` → AdminImports → adminImports.ts → staff
  imports API AC-06–09. Версии report/review/apply и восстановление:
  [AC-14](../../admin-imports.md). Пропуск просмотра — явное подтверждение текущей
  версии с предупреждением; применение остаётся отдельным действием. Историю читать с backend; upload после потери
  ответа автоматически не повторять. `/admin` использует imports и draft products count.

- Admin товары: `/admin/products` → AdminProducts/ProductEditor → adminProducts.ts →
  staff products/media API. Save и Publish раздельны, preview использует сохранённый
  draft + текущий ERP, staff attributes не содержат derived unit. При конфликте
  сохраняй локальную форму и блокируй слепой повтор. Контракт/fixture/границы AC-12:
  [AC-15](../../admin-products.md). Запускай admin-products.test.mjs и smoke:admin.

- Admin справочники: `/admin/catalog` → CatalogReferences → adminReferences.ts →
  staff categories/attribute-definitions API AC-04. Стабильные IDs/revision,
  согласованная пагинация и ошибки ссылок: [AC-16](../../admin-catalog-references.md).
  Не заменяй admin registry публичным catalog-tree: inactive узлы тоже нужны редактору.

- Категория: `src/app/(storefront)/catalog/[category]/page.tsx` → CategoryPageClient →
  useCategoryProducts → локальный Next proxy / внешний backend.
- Фильтры: `src/stores/useFilterStore.ts` → snapshot `debounced` → query key;
  ProductFilters рендерится и в sidebar, и в mobile drawer.
- Товар: `src/app/(storefront)/product/[id]/page.tsx` → ProductPageClient; карточки Grid/List,
  поиск и sitemap формируют входящие ссылки.
- Витрины: `src/shared/api/fetchCatalogShowcases.ts` → главная и showcase-компоненты.
- Поиск: desktop и mobile header имеют отдельную реализацию. Меняй общий контракт
  согласованно в обеих; debounce сам по себе не защищает от устаревшего ответа.

## Сохранить соответствие данных и URL

Публичный реестр — `/api/catalog-tree` через shared/api/catalogTree.ts:
валидация contractVersion/catalogVersion, стабильные IDs, canonical slug, aliases,
parentId, sortOrder, productCount. serverCatalogTree использует request-scoped cache
и no-store; useCatalogTree делит query key и обновляется при mount/focus/reconnect/раз в 25 секунд.
Все разделы витрины, поиск, меню, фильтры, breadcrumbs, sitemap и главная используют
дерево. CatalogId/CatalogInfo удалены; constants/catalogs.ts содержит размеры страниц.
Backend должен работать в persistent mode; legacy tree даёт 503, fallback отсутствует.

Категория разрешает ID/slug/alias и перенаправляет на encoded canonical slug с query.
Товары запрашиваются по стабильному ID: backend возвращает всё поддерево. Фильтр
выбирает ID узла для endpoint, а не имя для categories (иначе одноимённые узлы
смешивались бы). Legacy ?category= разрешается внутри поддерева по ID/slug/alias/имени.
Query key товаров включает catalogVersion; initialData предыдущей revision не
используется для новой. Breadcrumbs товара выводят текущий путь categoryId из дерева,
legacy groupId разрешается только при совпадении с публичными ID/slug/alias.

Для фильтров сверяй одну и ту же семантику в query key, URLSearchParams, серверной
первой странице и API. Текущие defaults: min=0, max=100000, inStock=false,
sort=name-asc, PAGE_SIZE=20. `initialData` допускается только для совпадающего
начального запроса. Для URL с фильтром нельзя выдавать default-список за результат
этого фильтра. При смене поддерева/удалении category выбранные IDs сбрасываются; цены/stock/sort сохраняются.

## Проверить границы

Обычный `.ts` с экспортом GET внутри `app/api` не регистрирует маршрут.
В production `/api/` может обрабатываться Express напрямую; изменение контракта
проверяй и там. Сохраняй server `API_BASE_URL` и browser same-origin.
Выбирай кэширование на основании актуальности цены/остатка; проверяй реальные
cache headers и количество запросов на целевой версии Next. Существующие
комментарии про ISR не подтверждают выбранную стратегию.

Все публичные загрузчики Product используют `shared/api/parseProduct.ts`:
parseProduct (detail/sitemap), parseProductPage (SSR, React Query, витрины),
parseProductSearch (desktop/mobile). Legacy optional/null поля поддерживаются;
новые gallery/attributes/categoryPath валидируются до UI. Отсутствие цены
сохраняется как null. Публичный backend обязан исключать draft; явный draft DTO
также отклоняется парсером. Не используй staff DTO для публичного SSR.
Неизвестный/отсутствующий categoryId/groupId допустим: breadcrumbs пропускают категорию.
При изменении контракта расширяй `scripts/product-contract.test.mjs` и
`npm run smoke:product` после build. Состояния и границы AC-17/19 описаны в
[архитектуре](../../architecture.md#публичный-product-dto-ac-17).

Не расширяй небезопасные допущения: сбой backend маскируется как 404,
image loader неправильно соединяет относительные пути. Если изменение касается
этих веток, используй задачи A-05, A-06 из [backlog](../../audit/backlog.md).

## Проверка результата

AC-20: при изменении свежести/API transport сверяй
[карту кэшей и приёмку](../../catalog-freshness.md). Она описывает общий interval,
сигналы apply/publish/reference mutation, opaque public versions, reset страниц,
диагностику pending и ограничения no-store. Не включай ISR/public caching без
durable invalidation на backend.

Проверь с локальным backend fixture: валидный slug; неизвестную категорию/товар;
неизвестный groupId; 404 отдельно от 503/таймаута; пустой список; первую/следующую/
последнюю страницу; быструю смену фильтров/поиска; отсутствие stale-response;
прямую ссылку с category и возврат назад; grid/list и мобильные фильтры.
Изменения данных товара проверь также в metadata, JSON-LD и изображениях.
Для дерева выполни node --test scripts/catalog-tree.test.mjs и npm run smoke:catalog
(создание/rename/move/aliases/пустота/отказ без rebuild). Выполни lint/typecheck, а для маршрутов и SSR — build на версиях из lockfile.

AC-24: начальный/reset диапазон цены 0–100000 не отправляет minPrice/maxPrice.
SSR и клиент используют catalogPriceParams; явный изменённый диапазон сохраняет
ценовой фильтр. Это оставляет price=null карточки в обычном каталоге.
