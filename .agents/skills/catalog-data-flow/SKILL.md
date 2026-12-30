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

Публичный category slug — ключ `CatalogId`, например `PVC`; значение enum — UUID
backend. CatalogInfo индексируется UUID и содержит публичный slug. Подкатегория
передаётся через `?category=...`, API получает повторяемые `categories`.
У товара URL строится из `slug || id`, а сервер может перенаправить id на slug.
Не используй UUID как публичный slug категории. При новом каталоге проверь также
локальные массивы категорий поиска и product.groupId; они не выводятся все из
одного реестра автоматически.

Для фильтров сверяй одну и ту же семантику в query key, URLSearchParams, серверной
первой странице и API. Текущие defaults: min=0, max=100000, inStock=false,
sort=name-asc, PAGE_SIZE=20. `initialData` допускается только для совпадающего
начального запроса. Для URL с фильтром нельзя выдавать default-список за результат
этого фильтра. У store пока нет reset при удалении query-параметра (A-10).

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
Неизвестный/отсутствующий groupId допустим: breadcrumbs пропускают группу и
подкатегорию; CatalogInfo разрешается только по собственным ключам реестра.
При изменении контракта расширяй `scripts/product-contract.test.mjs` и
`npm run smoke:product` после build. Состояния и границы AC-17/19 описаны в
[архитектуре](../../architecture.md#публичный-product-dto-ac-17).

Не расширяй небезопасные допущения: сбой backend маскируется как 404,
image loader неправильно соединяет относительные пути. Если изменение касается
этих веток, используй задачи A-05, A-06 из [backlog](../../audit/backlog.md).

## Проверка результата

Проверь с локальным backend fixture: валидный slug; неизвестную категорию/товар;
неизвестный groupId; 404 отдельно от 503/таймаута; пустой список; первую/следующую/
последнюю страницу; быструю смену фильтров/поиска; отсутствие stale-response;
прямую ссылку с category и возврат назад; grid/list и мобильные фильтры.
Изменения данных товара проверь также в metadata, JSON-LD и изображениях.
Выполни lint/typecheck, а для маршрутов и SSR — build на версиях из lockfile.
