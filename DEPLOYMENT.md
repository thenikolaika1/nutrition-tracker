# Публикация Nutrition Tracker и защита ветки main

Документ описывает, как перевести публикацию сайта на схему
«сначала все тесты, потом публикация» и как защитить ветку `main`.
**Ничего из этого не включается само**: пока владелец не выполнит шаги ниже,
сайт публикуется так же, как раньше (GitHub Pages «Deploy from a branch»).

## Что уже подготовлено в репозитории

| Файл | Что делает |
|---|---|
| `.github/workflows/tests.yml` | Задания **Unit tests** (`npm test`) и **Browser tests** (все браузерные наборы, `npm run test:browser`). Запускается на каждый push в любую ветку, кроме `main`, на каждый pull request и вручную. Скриншоты и логи сохраняются как артефакт `browser-test-results` (14 дней). |
| `.github/workflows/deploy-pages.yml` | На push в `main`: сначала вызывает `tests.yml` (оба задания), и **только если оба прошли** — публикует сайт. Задание публикации выполняется лишь при переменной `PAGES_DEPLOY_MODE = actions`; без неё оно пропускается (серым), и ничего не меняется. |
| `scripts/build-site.mjs` | Собирает в `_site` только файлы сайта (`index.html`, `manifest.json`, `sw.js`, `.nojekyll`, `assets`, `css`, `icons`, `js`) — без тестов и служебных файлов — и проверяет, что на месте каждый файл, который кэширует service worker. |

Все сторонние Actions закреплены по полному SHA коммита (защита от подмены тега).
Адрес сайта, а значит и данные пользователей в localStorage, при переходе
**не меняются**: публикуется та же папка по тому же адресу.

## Порядок перехода

Выполнять строго по порядку. Каждый шаг обратим (см. «Откат»).

### Шаг 0. Предварительные условия

1. V64 (с папкой `.github/workflows`, `scripts/build-site.mjs`) влита в `main`
   — только с вашего разрешения.
2. Откройте **Actions → Deploy to GitHub Pages** и убедитесь, что последний
   запуск на `main` зелёный: задания `tests / Unit tests` и
   `tests / Browser tests` прошли, задание **Deploy** — серое «skipped».
   Это нормально: публикация ещё выключена, сайт по-прежнему обновляет
   встроенный «pages build and deployment».

### Шаг 1. Защита ветки main

Settings → **Rules → Rulesets** → **New ruleset → New branch ruleset**:

1. **Ruleset name:** `main`.
2. **Enforcement status:** `Active`.
3. **Bypass list:** оставить пустым. (Если хотите аварийную лазейку — добавьте
   `Repository admin` с режимом **For pull requests only**, тогда даже вы
   сможете обойти проверки только осознанно, через PR.)
4. **Target branches → Add target → Include default branch.**
5. Включить правила:
   - **Restrict deletions** — запрет удаления `main`;
   - **Block force pushes** — запрет force push;
   - **Require a pull request before merging** — `Required approvals: 0`
     (вы единственный разработчик; PR нужен, чтобы тесты прошли до слияния);
   - **Require status checks to pass** → **Add checks** → найти и добавить
     `Unit tests` и `Browser tests` (источник — GitHub Actions). Включить
     **Require branches to be up to date before merging**.
     Если в поиске их нет — они появятся после первого запуска `tests.yml`
     на любой ветке или PR (например, на `claude/v64-reliability`).
6. **Create.**

Проверка: в Settings → Rules → Rulesets правило `main` в состоянии Active;
кнопка «Merge» в PR неактивна, пока проверки не зелёные.

### Шаг 2. Переключение публикации на GitHub Actions

Делается за один подход, примерно за 10–15 минут (основное время — тесты).

1. Settings → **Pages → Build and deployment → Source** → выбрать
   **GitHub Actions**. Опубликованный сейчас сайт **остаётся доступен**: он
   не снимается, пока не опубликована новая версия.
2. Settings → **Secrets and variables → Actions → вкладка Variables →
   New repository variable**: `Name: PAGES_DEPLOY_MODE`, `Value: actions`.
   (Это переменная, не секрет; в ней нет ничего конфиденциального.)
3. Settings → **Environments → github-pages** (GitHub создаёт его
   сам после пункта 1): в **Deployment branches and tags** должно быть
   только `main`. Если там «No restriction» — выбрать **Selected branches and
   tags → Add rule → `main`**.
4. **Actions → Deploy to GitHub Pages → Run workflow → Branch: main → Run.**
5. Дождаться: `tests / Unit tests` ✅, `tests / Browser tests` ✅,
   `Deploy` ✅. В задании Deploy будет ссылка на сайт.

### Шаг 3. Проверка после переключения

1. Открыть сайт в обычном браузере, где уже есть данные: все привычки и
   история на месте (адрес тот же, данные не затрагиваются).
2. Открыть `…/nutrition-tracker/sw.js` — в начале файла версия кэша
   совпадает с версией в `main` (для V64 — `64`).
3. Установленное PWA: закрыть и открыть заново — приложение обновилось,
   данные на месте.
4. С этого момента любой push в `main` публикуется **только после** зелёных
   тестов; при красных тестах сайт остаётся на предыдущей версии.

## Откат (вернуть всё как было)

Любой из шагов можно отменить независимо, данные пользователей не
затрагиваются, так как адрес сайта не меняется.

- **Публикация:** Settings → Pages → Source → **Deploy from a branch** →
  Branch `main`, папка `/ (root)` → Save. Затем удалить переменную
  `PAGES_DEPLOY_MODE` (Settings → Secrets and variables → Actions →
  Variables) — workflow снова станет «спящим». GitHub пересоберёт сайт из
  `main` встроенным процессом за 1–3 минуты.
- **Защита ветки:** Settings → Rules → Rulesets → `main` →
  Enforcement status: `Disabled` (или удалить правило).
- **Откат версии приложения** (если опубликованная версия оказалась плохой):
  через PR с `git revert` нужного коммита. Force push не используется.
  Старые версии с тем же форматом данных корректно читают сохранение
  (это проверяет набор `update`: откат V64 → V63 без потерь).

## Ограничения

- Из рабочего окружения Claude нет доступа к настройкам Pages, Rulesets и
  Environments (API возвращает 403), поэтому текущие значения этих настроек
  не проверены — инструкция исходит из того, что сейчас Pages публикуется из
  `main`, папка `/ (root)`.
- Браузерные тесты в CI идут в Chromium на Linux; Safari/iOS и реальные
  Android-устройства проверяются вручную по чек-листу.
- Полный прогон браузерных тестов занимает ~10 минут.
