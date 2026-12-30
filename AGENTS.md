# Разработка Store New

Интернет-магазин «Гелион»: Next.js App Router, React, TypeScript, SCSS Modules,
React Query и Zustand. Backend Express находится в другом репозитории.

## Локальный backend

В текущей среде checkout backend находится в `C:\store-new-backNode`; чтение
проверено. При работе с API сверяй frontend с фактическим кодом этого checkout:
`app.js` подключает маршруты из `routes/`, обработчики находятся в `controllers/`,
модели — в `models/`. Директории `src/` в backend нет.

Инфраструктура и runbook находятся в `deploy/`, включая `deploy/RUNBOOK.md`,
`deploy/compose.yml` и `deploy/nginx/`. Команды backend из package.json:
`npm run check`, `npm test`; запуск — `npm run dev` или `npm start`.
Перед запуском проверь требования среды и зависимости тестов.

При необходимости прочитай действующие инструкции backend, если они появятся.
Право чтения не означает право записи: при изменении backend проверь разрешения
текущей сессии. Путь является локальной настройкой, на другой машине уточни checkout.

## Перед изменениями

- Прочитай [проектные правила](.agents/rules/project.md).
- Перед первой правкой прочитай [порядок код-ревью](.agents/rules/code-review.md)
  и зафиксируй исходное состояние изменений для ревью текущей задачи.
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
| [playwright-browser](.agents/skills/playwright-browser/SKILL.md) | Тестирование в браузере и взаимодействие с браузером через Playwright MCP в рамках задачи |

`.agents/rules/` не имеет гарантированного автоматического подключения в каждом
клиенте. Входом служит этот `AGENTS.md`; skills также доступны по прямым ссылкам.
Не требуется синхронизация с пустой `.cursor/rules/`.

## Код-ревью перед завершением

После изменений файлов проекта и доступных проверок запусти отдельного агента
`code_reviewer` по [порядку код-ревью](.agents/rules/code-review.md), дождись его
отчёта и обработай замечания перед итоговым ответом и переводом задачи в `In review`.
Это явное поручение делегировать ревью; оно действует и для изменений инструкций
и конфигурации. Сам ревьюер не запускает других ревьюеров. Ответы без изменений
файлов не требуют этого шага.

Модель и reasoning ревьюера задаются в
[конфиге агента](.codex/agents/code_reviewer.toml). Не подменяй недоступную модель
другой молча и не объявляй непроведённое ревью успешным.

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
