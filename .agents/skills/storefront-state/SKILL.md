---
name: storefront-state
description: Изменение корзины, избранного, оформления заказа и провайдеров Store New с учётом persist, SSR-гидратации и связей с аналитикой.
---

# Состояние магазина

Используй при изменениях доменного состояния, оформления заказа, авторизации или
подключения провайдеров. Схема зависимостей — в [архитектуре](../../architecture.md),
базовые соглашения — в [правилах](../../rules/project.md).

## Определить источник состояния

Корзина: `src/stores/useCartStore.ts`, localStorage `cart-storage`, сохраняются
items. Потребители: QuantityToggleButton, Header Cart, CartItem, CartPage,
OrderModal, mobile badges. Количество обновляется из разных UI, а не только
через один компонент. `totalItems()` и `totalPrice()` вычисляются из items;
поле `total` пока не синхронизируется с ними.

Избранное: `src/stores/useFavoritesStore.ts`, localStorage `favorites-storage`.
`products` и `ids` дублируют информацию; проверь их согласованность при изменении
actions и сохранённого формата. Снимки товаров могут содержать старые цены и остатки.

AC-17 сохраняет полный Product в избранном и поддерживает старые записи без
новых полей. AC-19 добавляет nullable price корзины, previousPrice сохранённых
товаров и обновление по ID через refreshSavedProducts/useSavedProductsRefresh.
При проверке UI учитывай открытие обеих страниц, header dropdown и focus;
404/ERP missing сохраняют удаляемую строку, а 5xx/timeout/DTO error не означают
отсутствие товара. Все quantity callers допускают stock=0/quantity>stock,
проверяют доступность и числовые границы контракта заказа. Детали —
[архитектура](../../architecture.md#публичный-product-dto-ac-17).

Фильтры: отдельный неперсистентный store, snapshot через 300 ms. Для его query keys
и URL используй [catalog-data-flow](../catalog-data-flow/SKILL.md).

## Изменить и проверить контракт

При изменении persisted формата определи миграцию/совместимость старых данных,
а также поведение при повреждённом JSON и недоступном storage. При проверке
гидратации используй уже заполненные корзину и избранное, а не только пустой профиль.
Существующие mount guards применены не во всех потребителях одинаково.

Количество позиции должно иметь согласованную политику для 0, отрицательного,
дробного, NaN и превышающего остаток значения. Не принимай frontend totals и
persisted price как серверное подтверждение заказа. Поддержка заказа отсутствующего
товара — отдельное бизнес-решение; не выводи её из того, что кнопка сейчас активна.

Для заказа проследи: OrderModal (валидация, согласие, phoneMask, города) →
CartPage (payload и isSubmitting) → `/api/orders` → подтверждение backend →
clearCart, notification, redirect и purchase event. При сбое корзина должна
сохраняться. Общий DTO/проверки — `shared/api/orderContract.ts`, отправка и guard —
`shared/api/submitOrder.ts`. Подтверждение — полный server snapshot с реальным Mongo ObjectId,
201 при POST/200 при lookup. Отправляются только id/quantity и контакты, с UUID v4
Idempotency-Key. Pending marker хранит ключ/fingerprint без контактов. После timeout
lookup и повтор того же payload с тем же ключом; изменённый payload или старый
marker без ключа не разрешают новый POST. UI и purchase используют server items/total.
Согласованный rollout/rollback описан в [orders-contract.md](../../orders-contract.md).
Проверки: scripts/order.test.mjs и npm run smoke:checkout включены в validate.
Перед новым POST prepareNewCartOrder проверяет свежие данные внутри lock до
pending marker. Проверка не вызывается при существующей попытке: новый каталог
не должен блокировать lookup/replay. Проверяй scripts/saved-products.test.mjs
вместе с order.test.mjs, включая изменившуюся цену, недоступность и сбой обновления.
HTTP smoke не заменяет проверку клавиатуры и гидратации в браузере.

## Учесть провайдеры и побочные эффекты

Публичные страницы теперь в `src/app/(storefront)`, прежние URL сохранены.
Админка имеет отдельный root `(admin)`: не подключай в неё ClientProviders,
AnalyticsProvider или buyer JWT. Staff session/CSRF, UI gate и расширение private
страниц описаны в [admin-access.md](../../admin-access.md). Клиентский gate не защищает
RSC payload; каждый private endpoint обязан проверять cookie/роль в backend.

ClientProviders подключает QueryClient, AuthProvider, AuthModalProvider,
NavProgress, ToastContainer и Devtools. Его директория `сlientProviders`
начинается кириллической буквой. Сохрани корректный порядок: auth-modal использует
useAuth, LinkTrack — useNavProgress, хуки tracking — внешний AnalyticsProvider.

`IS_AUTH_ENABLED=false` скрывает кнопки, но не останавливает восстановление jwt
в AuthProvider. Перед отдельным включением авторизации проверь внешние auth API,
модель сессии, ошибки login/register и закрытие модалки: provider перехватывает
ошибку, а форма читает старый `error` из render (A-22). Одного переключения флага мало.

Изменение количества и удаление должны давать согласованные ecommerce events
во всех UI. Сейчас CartItem и карточки избранного обходят часть tracking-хуков.
Проверяй события через mocks, без отправки реальных purchase.

## Приёмка

Добавление/увеличение/уменьшение/удаление, reload и старая storage-схема;
согласованные totals и badges; известный и изменившийся stock/price; пустая корзина;
невалидная форма; успешное подтверждение, 4xx/5xx, не-JSON и таймаут заказа;
повторная отправка; Tab/Escape/возврат фокуса в модалке. Выполни lint/typecheck,
а при изменении providers/SSR — build и проверку первого рендера.
