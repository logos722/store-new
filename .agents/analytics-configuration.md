# Конфигурация аналитики

Frontend использует публичные build-time параметры. Репозиторий не содержит
настоящих ID в исходниках или .env.example. В GitHub Settings → Secrets and variables
→ Actions → Variables задаются переменные уровня репозитория (publish job не использует
production Environment). Изменение NEXT_PUBLIC параметров требует нового build/deploy.

| GitHub Variable | Параметр Docker build | Default |
| --- | --- | --- |
| ANALYTICS_ENABLED | NEXT_PUBLIC_ANALYTICS_ENABLED | false |
| ANALYTICS_REQUIRE_CONSENT | NEXT_PUBLIC_ANALYTICS_REQUIRE_CONSENT | true |
| YANDEX_METRIKA_ID | NEXT_PUBLIC_YANDEX_METRIKA_ID | пусто |
| GA_MEASUREMENT_ID | NEXT_PUBLIC_GA_MEASUREMENT_ID | пусто |
| WEB_VITALS_ENABLED | NEXT_PUBLIC_WEB_VITALS_ENABLED | false |
| WEB_VITALS_CORE_ONLY | NEXT_PUBLIC_WEB_VITALS_CORE_ONLY | true |
| GOOGLE_SITE_VERIFICATION | GOOGLE_SITE_VERIFICATION | пусто |
| YANDEX_VERIFICATION | YANDEX_VERIFICATION | пусто |

Dockerfile принимает verification-токены в builder и сохраняет их как публичные ENV
runner: static HTML и динамические metadata получают одинаковые значения.
Сами токены не являются паролями. Пустое значение не создаёт verification meta.
Аналитика без явного enabled=true выключена, отсутствие ID отключает соответствующий
провайдер. Непустой некорректный ID при включённой аналитике останавливает build.

## Согласие и отказ

AnalyticsConsentProvider оборачивает счётчики и WebVitalsReporter только в storefront.
При requireConsent=true ни SDK, ни события, ни Vitals не загружаются/отправляются
до явного выбора «Разрешить аналитику». Политика требует согласия во всех поддерживаемых конфигурациях: значение false
или другое непустое значение REQUIRE_CONSENT останавливает build. Конфигурация
не может отключить выбранное требование согласия.

Выбор version=1 хранится в localStorage gelion-analytics-consent:v1. Старое
cookie-notice-acknowledged не считается согласием. Повреждённая или неизвестная
версия записи требует нового выбора. При недоступном storage сбор выключен;
магазин продолжает работать. «Настройки аналитики» в footer позволяют изменить
выбор; Escape закрывает панель, после явного открытия возвращается фокус.

Отказ после разрешения вызывает ga-disable для GA4, destruct для Метрики и
перезагрузку документа с сохранённым denied. Это останавливает автоматические SDK
обработчики; ранее отправленные события не удаляются. Изменение выбора в соседней
вкладке также применяется. Страницы admin/preview имеют другой root layout,
не подключают эти провайдеры и не загружают магазинные счётчики.

## Web Vitals

WEB_VITALS_ENABLED=false выключает reporter и collector также в production.
Reporter проверяет общее разрешение, не создаёт повторных подписок и не включает
query/hash URL в отправляемый report. Ошибка sessionStorage не ломает страницу.

Необязательный Next POST /api/web-vitals уже направляется Nginx в frontend.
При выключенном сборе либо отсутствии measurement ID/GA_API_SECRET отвечает 204
и не обращается к Google. GA_API_SECRET — только server runtime secret; его нельзя
передавать через NEXT_PUBLIC, build args, Variables или коммитить. Текущий Compose
не передаёт этот секрет frontend: включение коллектора требует отдельной защищённой
runtime-настройки. Обычным клиентским счётчикам GA4/Метрики GA_API_SECRET не нужен.

Collector ограничивает body 8 KiB, принимает нулевые значения метрик, проверяет
имя/value/rating/sessionId и передаёт только ограниченную проекцию. Upstream timeout
5 секунд, ошибки возвращаются как 502 без URL с секретом. Успех HTTP collector
не доказывает появление события в отчётах Google.

## Выпуск и проверка

ID и policy можно сохранить заранее при ANALYTICS_ENABLED=false. Сначала выпустить
consent-код с выключенными счётчиками и дождаться завершения старых publish/deploy
runs. Проверить, что default branch содержит новый код. Затем
включить ANALYTICS_ENABLED и выполнить новый workflow build/deploy. До поставки
consent-кода старую production-версию нельзя включать этим флагом.

Локально: Node из .nvmrc, npm run validate (включает scripts/analytics.test.mjs).
В Playwright MCP использовать isolated context и тестовые IDs, перехватывая запросы
к провайдерам. Проверить grant/deny/reload/withdrawal, старое уведомление, blocked
storage, keyboard/mobile и admin isolation. Не отправлять fixture purchase/events
в настоящие счётчики. Verification проверять в сыром HTML статической и динамической
страницы; фактическое получение статистики проверяется отдельно после выпуска.

Полнота всех ecommerce/UI событий и отдельный SPA page-view listener остаются
за пределами конфигурации: существующие useAnalyticsTracking callers сохранены.

## Проверки настройки, 02.01.2027

Пользователь выбрал загрузку только после согласия с возможностью отказа.
Предоставленные публичные IDs сохранены в GitHub repository Variables:
YANDEX_METRIKA_ID, GA_MEASUREMENT_ID, ANALYTICS_REQUIRE_CONSENT=true.
ANALYTICS_ENABLED оставлен false; запись всех четырёх Variables подтверждена
повторным чтением. До начала настройки список repository Variables был пуст.
Настоящие SDK пока не включались; merge/push/deploy этой ветки не выполнялись.
Verification-коды пользователь не предоставил, соответствующие Variables не заданы.

Node 24.22.2: npm run validate прошёл с выключенными счётчиками и без ID, а также
с включёнными тестовыми ID и consent=true. Окончательный enabled validate включает
8 analytics/collector/storage regression tests, lint, production build, types и
общие HTTP/контрактные smokes. Новых зависимостей нет.

Playwright MCP, изолированные контексты и production Next + локальная product fixture:

- Сохранённое старое notice не разрешает tracking; до выбора запросов к SDK/Vitals 0.
- Denied сохраняется после reload; SDK/Vitals запросов 0. Grant загружает по одному
  SDK каждого провайдера; в mocks зафиксированы один YM init и один GA config.
- Повторное открытие, фокус первой кнопки, Escape и возврат фокуса работают.
- Withdrawal после grant перезагружает документ с denied: SDK scripts отсутствуют,
  новых SDK запросов нет. Зафиксированные beacon-вызовы имели choice=granted.
- Реальная смена localStorage из второй вкладки применяет grant/deny в первой.
- При полном запрете localStorage счётчики не загружаются, показана ошибка
  сохранения выбора; каталог показывает 3 fixture товара, необработанных ошибок 0.
  Проверка нашла прежнее незащищённое чтение jwt в AuthProvider; добавлен только
  guard начального чтения и regression-test без buyer API вызовов.
- На 390 px scrollWidth=390; screenshot панели просмотрен.
- Google/Yandex verification meta с тестовыми токенами есть в raw HTML /about
  (static) и /catalog/PVC (dynamic).
- Актуальный Vitals request для страницы с fixture_private query не содержит
  query, raw entries или attribution; реальных SDK/GA пересылок не было.

Все SDK-запросы перехватывались локальными mocks, GA_API_SECRET на стендах пуст.
Получение событий настоящими счётчиками и итоговый production HTML после выпуска
этими тестами не подтверждены. Локальный Docker build/lifecycle не выполнялся:
dockerDesktopLinuxEngine pipe отсутствует. Production Nginx routing прочитан;
его конфигурация не изменялась. Тестовые вкладки и fixture-процессы остановлены.

Для остановки SDK используются документированные механизмы:
[Google ga-disable](https://developers.google.com/tag-platform/security/guides/privacy)
и [Yandex destruct](https://yandex.com/support/metrica/ru/code/counter-spa-setup).

После первого ревью устранён конфигурационный обход согласия: false/неверное
значение REQUIRE_CONSENT теперь останавливает build, тип policy допускает только
true, provider/helper не имеют режима без явного grant. Повторный полный validate
и 8 regression tests прошли. После отдельной правки контраста кнопки выполнены
lint и production build. Финальный Playwright smoke: SDK requests до выбора и
после deny/reload — 0; после grant — по одному SDK; после withdrawal новых SDK
requests нет, choice=denied. Текст кнопки настроек белый на синем footer.
