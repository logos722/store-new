# Sitemap (A-001 / #76)

Публичный адрес: https://gelionaqua.ru/sitemap.xml, а не `/sitemap`.
`src/app/sitemap.xml/route.ts` сериализует результат `src/shared/api/buildSitemap.ts`
в XML и явно возвращает `Cache-Control: no-store` (AC-20). Копия в public не нужна:
она устаревала бы при изменении каталога. Домен — NEXT_PUBLIC_BASE_URL при сборке.

## Результат проверки кода

16 существующих статических маршрутов (включая /privacy), категории публичного API-дерева catalog-tree
и все страницы товаров по 500, без фильтров цены и наличия. При одной категории
базовых URL 17. Удалены /help (нет маршрута) и персональное /favorites.
Карточки статей /articles/[slug] не реализованы и не включаются. Корзина, поиск,
служебные страницы и параметры фильтров тоже не включаются.

Товар использует закодированный slug или id при отсутствии slug. Серверные
metadata товара теперь выводят canonical, совпадающий с этим адресом.
Дедупликация по URL. lastmod отсутствует: catalog.controller.js локального backend
не передаёт даты обновления; текущее время запроса не является датой изменения.
Необязательные changefreq/priority удалены. robots.txt использует общие правила,
разрешает XML и ресурсы Next.js, запрещает персональные и служебные страницы.

Ошибки API/JSON/DTO/пагинации дают HTTP 500 без частичного XML. Persistent backend возвращает пустую категорию с total=0/totalPages=0:
это допустимое состояние. HTTP 404 считается ошибкой генерации. После восстановления следующий запрос повторяет загрузку.
force-dynamic/no-store: CDN-кэш не настроен. Проверить скорость на production.
При росте нужен стабильный снимок/кэш и индекс Sitemap: лимит одного файла
50000 URL (генератор прерывается при превышении) и 50 МБ.

## Получить файл и добавить в Яндекс

После выкладки открыть /sitemap.xml и сохранить исходный XML, либо скачать:

```powershell
Invoke-WebRequest -Uri 'https://gelionaqua.ru/sitemap.xml' -OutFile './sitemap.xml'
[xml]$sitemapXml = Get-Content -Raw -Encoding utf8 './sitemap.xml'
$sitemapXml.urlset.url.Count
```

В Яндекс Вебмастере выбрать соответствующий HTTPS-сайт и в разделе
«Индексирование → Файлы Sitemap» указать https://gelionaqua.ru/sitemap.xml.
Локальный файл можно загрузить в «Анализ файлов Sitemap»; для регулярного обхода
нужен публичный URL. Директива Sitemap уже есть в robots.txt.
Добавление в Вебмастер и deploy автоматически не выполняются.

Официальные инструкции:
[формат и требования](https://yandex.ru/support/webmaster/ru/controlling-robot/sitemap),
[добавление URL](https://yandex.ru/support/webmaster/ru/indexing-options/sitemap),
[анализ файла или URL](https://yandex.ru/support/webmaster/ru/indexing-options/tool-sitemap).

## Приёмка

После npm run build выполнить npm run smoke:sitemap. Production Next и fixture
backend работают на временных локальных портах. Проверки: 5002 товара/11 страниц,
дорогие и отсутствующие в наличии товары, fallback id, кириллица/спецсимволы,
дубликаты, HTTP 200 статических маршрутов, товарные URL без редиректа с совпадающим
canonical, robots, ошибки API/JSON/пагинации (в том числе после первой страницы)
и восстановление. Без реального backend и заказов.

На production проверить HTTP 200 и XML Content-Type, свой домен, полноту
относительно каталога и выборочные товарные URL без редиректа с совпадающим canonical.
Прогнать URL через анализатор Яндекса и «Проверку ответа сервера»; Яндекс указывает
10 секунд для загрузки анализатором. Sitemap не гарантирует индексацию.
2026-12-29 веб-инструмент не смог прочитать production Sitemap/robots:
это ограничение проверки, а не доказательство недоступности сайта.
