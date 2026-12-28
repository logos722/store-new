# Dev/build dependency audit — A-12

Проверено 2026-12-27 на Node 24.22.2, Windows, Next 15.5.29, с чистым npm ci.
Исходный снимок аудита 2026-12-25 не описывает текущий lockfile. Повторный аудит
перед изменениями: 20 затронутых пакетов (1 critical, 17 high, 2 moderate).
Это записи пакетов и распространение риска по dependency graph, а не число
независимых уязвимостей. Exploit на production не проверялся.

## Изменения

- Удалены прямые @babel/core и @babel/eslint-parser: нет конфигурации Babel,
  ESLint использует @typescript-eslint/parser, прямых callers не найдено.
- Удалён глобальный override minimatch 11.0.4. Он принудительно заменял major API
  старых потребителей и сам попадал под advisory. Теперь ESLint/plugins получают
  совместимый callable minimatch 3.1.5, typescript-estree — 9.0.9.
- cross-spawn обновлён 7.0.6 → 7.1.2 по существующему диапазону ESLint;
  semver 6.3.1 → 6.3.2 в совместимых транзитивных зависимостях.
- Необслуживаемый Critters заменён `critters: npm:beasties@0.5.7`. Имя alias
  необходимо: Next 15 post-process требует `require('critters')` и конструктор
  напрямую. Beasties имеет CommonJS entrypoint; optimizeCss остаётся включённым.
  Его цепочка использует css-select 7.0.0, css-what 8.1.0, domutils 4.1.2,
  htmlparser2 12.0.0 вместо прежних уязвимых major-веток.
- Override postcss 8.5.32 сохранён; его удаление не относится к обнаруженным путям.
- CI запускает `npm run audit:all` (`npm audit --audit-level=high`) после npm ci,
  дополнительно к production audit. Ошибки registry и новые high/critical
  останавливают job. Нет allowlist, отключения audit или автоматического fix.
- `scripts/css-tooling.test.mjs` проверяет Next-compatible CommonJS-конструктор,
  сохранение used/responsive CSS и удаление unused selector; запускается в CI.
  Production build компилирует SCSS, HTTP smoke использует только fixture backend.

## Оставшиеся замечания

Полный audit после чистой установки: 6 moderate, 0 high, 0 critical.
Production audit: проверяется отдельно. Шесть записей возникают из minimatch
9.0.9 и зависимых @typescript-eslint пакетов, а не из шести независимых дефектов.
Advisories: [globparts amplification](https://github.com/advisories/GHSA-g3hv-75wg-m249),
[escape correctness](https://github.com/advisories/GHSA-c859-jr93-m5j4).

В текущем lint glob-шаблоны задаются конфигурацией репозитория, не HTTP-вводом.
Это ограничивает ожидаемую достижимость извне, но не доказывает невозможность
эксплуатации при недоверенной конфигурации/PR. Сейчас они ниже порога high;
это не исключение для high/critical. Пересмотреть до 2027-01-10 вместе с миграцией
@typescript-eslint v8 и проверкой совместимости ESLint/Next. Не применять force.

Источники: [cross-spawn advisory](https://github.com/advisories/GHSA-ghv9-86vm-4v8m),
[minimatch 11 regression](https://github.com/advisories/GHSA-cf2h-pxjq-68xw),
[поддерживаемый Beasties](https://github.com/made-in-common/beasties).

Docker/standalone и Linux проверяются workflow; локальная Windows-проверка
не заменяет CI и не подтверждает метрики CSS/LCP на production.
