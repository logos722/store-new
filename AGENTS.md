# Разработка Store New

Интернет-магазин «Гелион»: Next.js App Router, React, TypeScript, SCSS Modules,
React Query и Zustand. Backend Express находится в другом репозитории.

## Перед изменениями

- Прочитай [проектные правила](.agents/rules/project.md).
- Для изменений, затрагивающих несколько подсистем, используй
  [карту архитектуры](.agents/architecture.md).
- Версии и команды сверяй с `package.json`, `package-lock.json`, `.nvmrc`,
  `next.config.js` и `DEPLOYMENT.md`. README и старые `docs/` могут расходиться с кодом.
- Известные проблемы: [отчёт аудита](.agents/audit/report.md) и
  [приоритетный backlog](.agents/audit/backlog.md). Это состояние на дату аудита,
  а не запрет исправлять перечисленные недостатки.

## Проектные skills

Если пользователь просит «возьми задачу X из бэклога», «сделай A-02» или
«исправь issue #40», используй [work-backlog-task](.agents/skills/work-backlog-task/SKILL.md).
Бэклог по умолчанию — [GitHub Project №1 пользователя logos722](https://github.com/users/logos722/projects/1),
для работы здесь выбирай Issues репозитория `logos722/store-new`.
`A-xx` — ID аудита; `#N` или число без префикса — номер GitHub Issue.

Открывай подходящий `SKILL.md` при работе с соответствующим сценарием:

| Skill | Когда применять |
| --- | --- |
| [work-backlog-task](.agents/skills/work-backlog-task/SKILL.md) | Найти и взять в работу задачу из GitHub backlog Store New по A-xx, номеру Issue, ссылке или названию |
| [catalog-data-flow](.agents/skills/catalog-data-flow/SKILL.md) | Категории, поиск, товары, фильтры, SSR, пагинация и API-прокси |
| [storefront-state](.agents/skills/storefront-state/SKILL.md) | Корзина, избранное, оформление заказа, localStorage и провайдеры |
| [seo-analytics](.agents/skills/seo-analytics/SKILL.md) | Метаданные, JSON-LD, sitemap, robots, аналитика и Web Vitals |

`.agents/rules/` не имеет гарантированного автоматического подключения в каждом
клиенте. Входом служит этот `AGENTS.md`; skills также доступны по прямым ссылкам.
Не требуется синхронизация с пустой `.cursor/rules/`.

## Команды проверки

```sh
node --version
npm ls --depth=0
npm run lint
npm run build
npm run typecheck
npm audit --omit=dev
npm audit
```

Используй Node.js из `.nvmrc` (ветка 24) и зависимости из lockfile. При расхождении
установки восстанови её через `npm ci` перед релизной проверкой. Не называй сборку
на других версиях подтверждением готовности релиза. Скрипта `test` пока нет;
файлы `__tests__` полностью закомментированы. Проверяй затронутые сценарии явно.

Новые поддерживаемые инструкции размещай в `.agents/`: `docs/` исключён из Git.
При изменении потоков данных обновляй соответствующий раздел архитектуры и skill,
не копируя одинаковые сведения во все инструкции.
