# Проверка перед коммитом

`npm run validate` выполняет сверку Node с .nvmrc и зависимостей с lockfile,
Prettier изменённых файлов (включая SCSS), ESLint всего src без warnings,
production build с компиляцией SCSS, TypeScript без incremental cache,
тест guard, order regression, 9 HTTP product smoke fixtures и HTTP checkout/contact
smoke (в том числе таймаут proxy). Ошибка останавливает цепочку.
`npm test` запускает те же тесты/smoke (предварительно нужен build).
Других действующих тестов приложения сейчас нет; новые suites добавляй в test и validate.

Установка: `npm run hooks:install`; автоматически выполняется prepare после
npm install/ci вне CI. Локальный core.hooksPath указывает на .githooks.
Существующий сторонний hooksPath или pre-commit не перезаписывается.
В Docker без .git установка пропускается.

Перед git commit подготовь все изменения через git add. При unstaged/untracked
файлах hook откажет: сборка должна проверять содержимое будущего коммита.
Автоматических stash, исправлений и staging нет. Если файлы/index изменятся
во время проверки, коммит остановится. Игнорируемые .env.local/node_modules/.next
не входят в эту гарантию: локальная среда влияет на сборку.

На Windows hook использует Node из .tools, если установлен, иначе активный Node
в PATH. На остальных машинах нужен Node из .nvmrc в PATH. Коммит занимает время
полной сборки и smoke. Проверку можно запустить заранее через npm run validate;
для ручного запуска staging не требуется.

GitHub также использует validate. Форматирование в CI проверяется относительно
первого родителя HEAD (checkout fetch-depth: 2), локально — относительно HEAD,
включая untracked файлы. Docker build/liveness и production audit остаются в CI.
Локальный hook можно обойти средствами Git, поэтому обязательный CI сохраняется.
Guard снижает число ошибок, но не гарантирует прохождение merge с новым master,
другой ОС, Docker или внешними сервисами.
