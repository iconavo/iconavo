// Команды конвейера: pnpm sources fetch [id…] | pnpm sources pin <id> [версия|коммит] | pnpm sanitize [id…]
// | pnpm normalize [id…] | pnpm data [id…] [--accept-changes] | pnpm pr <id> [--run-url=… …] [--no-auto-merge] [--state]
// | pnpm enrich [id…] [--limit=N] [--max-cost=USD] [--dry-run] [--no-wait]
// | pnpm embed [id…] [--model=…] [--max-rub=N] [--dry-run] | pnpm nearest [запрос…] [--model=…]
// | pnpm judge [--limit=N] [--max-rub=N] [--dry-run] [--service]
// | pnpm eval [--model=…] [--baseline] [--service | --service-only]
// | pnpm search-page [--port=N] [--model=…] | pnpm search-index [--dry-run] [--max-rub=N] [--reembed]
// | pnpm cdn build | pnpm cdn upload [--dry-run]
// | pnpm cdn verify | pnpm cdn check [--with-search] | pnpm packages prepare [id…] [--new] [--force]
// | pnpm packages verify [id…] [--wait=N] [--plan=…] | pnpm api build | pnpm api preview [--port=N]
// | pnpm api check [--expect-build=…] | pnpm api bench [--batches] [--base=…] [--seed=N] | pnpm icon build
// | pnpm mcp build | pnpm mcp preview [--port=N] | pnpm mcp check [--expect-build=…] [--base=…] | pnpm mcp bench [--base=…]
// | pnpm mcp clients [--only=1,2…] [--model=…] [--limits] [--keep]
// | pnpm sandbox [--port=N] [--browser=chrome|firefox|webkit | --check]
// | pnpm example [--port=N] [--prod] [--webpack] | pnpm example --check [--browser=…] [--webpack]
// | pnpm visual [id…] [--browser=…] [--part=i/n]
// | pnpm starters <пример> [--browser=…] | pnpm starters [пример…] --check [--browser=…] [--npm]
// | pnpm starters [пример…] --lock
// | pnpm site [--port=N] [--prod] [--account] | pnpm site --check [--browser=…] [--only=…|--skip=…] | pnpm site --live [--expect-build=…] [--base=…]
// | pnpm site --refresh [--all] [--base=…] | pnpm site --refresh --wait=N --since=… --sets=… [--base=…]
// | pnpm release bump [версия] | pnpm release prepare [--first] | pnpm release verify --plan=… [--wait=N]
// | pnpm analytics [--weeks=N] [--base=…] | pnpm account build | pnpm account preview [--port=N] | pnpm account check [--expect-build=…] [--base=…]
import { randomInt } from "node:crypto";
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { basename, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { buildAccount } from "./account/build.js";
import {
  accountCheckFailed,
  checkAccount,
  formatAccountCheck,
} from "./account/check.js";
import {
  ACCOUNT_OUT_DIR,
  ACCOUNT_PREVIEW_API,
  ACCOUNT_PREVIEW_PORT,
} from "./account/config.js";
import { startAccountPreview } from "./account/preview.js";
import { formatAnalytics, renderAnalyticsPage } from "./analytics/page.js";
import { apiReader } from "./analytics/reader.js";
import { buildReport, DEFAULT_WEEKS } from "./analytics/report.js";
import {
  BATCH_SIZE,
  batchBenchFailed,
  benchBatches,
  fetchTransport,
  formatBatchBench,
  http2Transport,
  renderBatchBenchPage,
} from "./api/batch-bench.js";
import { benchSearch, formatBench, renderBenchPage } from "./api/bench.js";
import { buildApi } from "./api/build.js";
import { type ApiCheckReport, apiCheckFailed, checkApi } from "./api/check.js";
import {
  formatApiCheckSummary,
  formatApiCheckTable,
} from "./api/check-report.js";
import {
  API_HOST,
  API_OUT_DIR,
  PREVIEW_PORT,
  WORKER_FILE,
} from "./api/config.js";
import {
  checkIcon,
  formatIconCheck,
  iconCheckFailed,
} from "./api/icon-check.js";
import { startApiPreview } from "./api/preview.js";
import {
  checkSearch,
  formatSearchCheck,
  searchCheckFailed,
} from "./api/search-check.js";
import { canonicalJson } from "./build/json.js";
import { formatBuildReport, renderBuildGallery } from "./build/report.js";
import { buildSet, type SetBuildReport, writeSetData } from "./build/run.js";
import { bunnyClient } from "./cdn/bunny.js";
import {
  type CheckReport,
  checkCdn,
  checkFailed,
  compareHostManifests,
} from "./cdn/check.js";
import {
  formatCheckSummary,
  formatCheckTable,
  formatCheckTotal,
} from "./cdn/check-report.js";
import {
  BUNNY_ENV,
  BUNNY_STORAGE_ZONE,
  CDN_HOSTS,
  type CdnProvider,
  OUT_DIR,
  R2_BUCKET,
  R2_ENV,
} from "./cdn/config.js";
import { type CdnSet, loadCdnSet } from "./cdn/load.js";
import {
  formatCdnReport,
  formatCdnSummary,
  formatCdnTable,
  renderCdnPage,
} from "./cdn/report.js";
import { buildCdn, cdnStop } from "./cdn/run.js";
import { r2Client } from "./cdn/s3.js";
import type { StorageClient } from "./cdn/storage.js";
import { uploadCdn, uploadStop, verifyFailed } from "./cdn/upload.js";
import {
  formatHostTitle,
  formatUploadReport,
  formatUploadSummary,
  formatUploadTable,
  formatVerifyVerdict,
  hostRows,
  renderUploadPage,
} from "./cdn/upload-report.js";
import { polzaEmbeddingClient } from "./embed/client.js";
import {
  DEFAULT_MAX_RUB,
  type EmbeddingModel,
  MODELS,
  NEAREST_PAIRS,
} from "./embed/config.js";
import { nearestQueries, nearestStop } from "./embed/nearest.js";
import {
  formatEmbedReport,
  formatEmbedTable,
  formatNearest,
  renderEmbedPage,
  renderNearestPage,
} from "./embed/report.js";
import { embedSets, embedStatus, hasStop, loadTexts } from "./embed/run.js";
import { DEFAULT_MAX_COST } from "./enrich/config.js";
import {
  formatEnrichReport,
  formatEnrichTable,
  renderEnrichPage,
} from "./enrich/report.js";
import { countBases, enrichSets } from "./enrich/run.js";
import { polzaChatClient } from "./eval/client.js";
import { DEFAULT_MAX_RUB as JUDGE_MAX_RUB } from "./eval/config.js";
import { readOverrides, readQueries } from "./eval/golden.js";
import { judgeEval, judgeStop } from "./eval/judge.js";
import {
  baselineJson,
  formatEvalReport,
  formatJudgeReport,
  renderEvalPage,
  renderJudgePage,
  renderWorstPage,
} from "./eval/report.js";
import { evalStop, evaluate } from "./eval/run.js";
import {
  checkExample,
  type ExampleNames,
  type ExampleResult,
  exampleCheckFailed,
  MODE_TITLES,
  MODES,
} from "./example/check.js";
import {
  formatExampleCheck,
  markdownExampleCheck,
  renderExampleCheckPage,
} from "./example/check-report.js";
import { EXAMPLE_DIR, EXAMPLE_PORT, NAMES_FILE } from "./example/config.js";
import { buildNext, freePort, startNext } from "./example/next.js";
import { REACT18, startReact18 } from "./example/react18.js";
import { buildIconScript, SCRIPT_FILE } from "./icon/build.js";
import { benchMcp, formatMcpBench } from "./mcp/bench.js";
import { buildMcp, readUsage } from "./mcp/build.js";
import { checkMcp, mcpCheckFailed } from "./mcp/check.js";
import {
  formatMcpCheck,
  renderMcpCheckMarkdown,
  renderMcpCheckPage,
} from "./mcp/check-report.js";
import {
  DEFAULT_MODEL as CLIENTS_MODEL,
  clientsFailed,
  runClients,
} from "./mcp/clients.js";
import { checkLimits } from "./mcp/clients-limits.js";
import { formatClients, markdownClients } from "./mcp/clients-report.js";
import { CLIENT_SCENARIOS } from "./mcp/clients-scenarios.js";
import {
  MCP_ORIGIN,
  MCP_OUT_DIR,
  MCP_PREVIEW_PORT,
  PICKER_PORT,
} from "./mcp/config.js";
import { checkPicker, pickerCheckFailed } from "./mcp/picker-check.js";
import {
  formatPickerCheck,
  markdownPickerCheck,
  renderPickerCheckPage,
} from "./mcp/picker-check-report.js";
import { pickerScenarios } from "./mcp/picker-fixtures.js";
import { startPickerHost } from "./mcp/picker-host.js";
import { liveScenarios } from "./mcp/picker-live.js";
import { startMcpPreview } from "./mcp/preview.js";
import { type MeiliClient, meiliClient } from "./meili/client.js";
import {
  DEFAULT_SEARCH_MAX_RUB,
  SEARCH_BUCKET,
  SEARCH_ENV,
  SEARCH_R2_RUN_STOPS,
} from "./meili/config.js";
import { loadSearchDocuments } from "./meili/docs.js";
import { startLocalMeili } from "./meili/local.js";
import {
  formatSearchIndexReport,
  formatSetsTable,
  renderSearchIndexPage,
} from "./meili/report.js";
import { fetchLiveManifest, searchIndex } from "./meili/run.js";
import { formatMetadataTable } from "./metadata/report.js";
import { formatNormalizeReport, renderGallery } from "./normalize/gallery.js";
import { normalizeSet, type SetNormalizeReport } from "./normalize/run.js";
import { NPM_OUT_DIR } from "./npm/config.js";
import { preparePackages, prepareStop } from "./npm/prepare.js";
import { registryClient } from "./npm/registry.js";
import {
  formatNpmVerdict,
  formatNpmVerifyEntry,
  formatNpmVerifyTable,
  formatPrepareReport,
  formatPrepareSummary,
  formatPrepareTable,
  renderNpmVerifyPage,
  renderPreparePage,
} from "./npm/report.js";
import { npmVerifyFailed, readPlan, verifyPackages } from "./npm/verify.js";
import { gitHistory, loadBaseline } from "./qc/baseline.js";
import { bumpRelease } from "./release/bump.js";
import {
  CHANGELOG_FILE,
  RELEASE_OUT_DIR,
  RELEASE_PLAN_FILE,
} from "./release/config.js";
import {
  prepareRelease,
  readReleasePlan,
  releaseStop,
} from "./release/prepare.js";
import {
  formatReleasePrepare,
  formatReleaseVerify,
  markdownReleasePrepare,
  markdownReleaseVerify,
  renderReleasePreparePage,
  renderReleaseVerifyPage,
} from "./release/report.js";
import { releaseVerifyFailed, verifyRelease } from "./release/verify.js";
import { markdownTable, textTable } from "./report/table.js";
import {
  BROWSER_TITLES,
  BROWSERS,
  type BrowserName,
  isBrowserName,
  launchBrowser,
} from "./sandbox/browser.js";
import { checkSandbox, sandboxCheckFailed } from "./sandbox/check.js";
import {
  formatSandboxCheck,
  markdownSandboxCheck,
  renderSandboxCheckPage,
} from "./sandbox/check-report.js";
import { LIVE_API, MANY_PER_SET, SANDBOX_PORT } from "./sandbox/config.js";
import {
  type SandboxContext,
  startSandbox,
  visibleNames,
} from "./sandbox/server.js";
import {
  formatFixtures,
  formatSanitizeReport,
  renderSanitizeHtml,
} from "./sanitize/report.js";
import {
  type SetSanitizeReport,
  sanitizeFixtures,
  sanitizeSet,
} from "./sanitize/run.js";
import { loadCatalog } from "./search/catalog.js";
import { MODEL_SEARCH, PAGE_PORT } from "./search/config.js";
import { startSearchServer } from "./search/server.js";
import { buildTextIndex } from "./search/text.js";
import { loadModelVectors, type ModelVectors } from "./search/vectors.js";
import {
  checkSite,
  readCacheTags,
  SITE_STEPS,
  siteCheckFailed,
} from "./site/check.js";
import {
  formatSiteCheck,
  markdownSiteCheck,
  renderSiteCheckPage,
} from "./site/check-report.js";
import {
  CACHE_TAG_PAGES,
  CRAWL_EXTRAS,
  CRAWL_ICONS,
  DOC_SOURCES,
  followLink,
  LIVE_SITE,
  REFRESH_WAIT_S,
  SITE_DIR,
  SITE_PORT,
} from "./site/config.js";
import { crawl, readmeSections } from "./site/crawl.js";
import { checkLiveSite, liveFailed } from "./site/live.js";
import {
  catalogSets,
  compareSite,
  describePage,
  invalidateGroups,
  waitRefreshed,
} from "./site/refresh.js";
import { pickSteps, unknownSteps } from "./site/steps.js";
import {
  cachedSourceDir,
  fetchSource,
  pinEntry,
  sourceLabel,
} from "./sources/fetch.js";
import {
  baseRevision,
  gitShow,
  releaseTagsByCommit,
  remoteTags,
} from "./sources/git.js";
import { lockFileSchema, readLock, writeLock } from "./sources/lock.js";
import { loadRegistry } from "./sources/registry.js";
import { fetchStop, formatBytes, formatReport } from "./sources/report.js";
import { startersCheckFailed } from "./starters/check.js";
import {
  formatStartersCheck,
  markdownStartersCheck,
  renderStartersCheckPage,
} from "./starters/check-report.js";
import {
  isStarterId,
  STARTER_IDS,
  STARTER_TITLES,
  STARTERS_DIR,
  type StarterId,
} from "./starters/config.js";
import {
  checkStarters,
  lockStarters,
  openStarter,
  unpublished,
} from "./starters/run.js";
import { type PrLinks, prMarker, prText } from "./update/pr.js";
import { factsSchema, robotState } from "./update/state.js";
import {
  buildSummarySchema,
  type SetSummary,
  SUMMARY_FILE,
  setSummary,
  summaryText,
} from "./update/summary.js";
import { parsePart, partLabel, type VisualPart } from "./visual/part.js";
import {
  formatVisual,
  markdownVisual,
  renderVisualReport,
} from "./visual/report.js";
import { checkVisual, loadReact, visualFailed } from "./visual/run.js";
import { startVisualServer } from "./visual/server.js";

const USAGE = `Использование:
  pnpm sources fetch [id…]            скачать все наборы или указанные
  pnpm sources pin <id> [версия|коммит]   закрепить версию (по умолчанию последнюю)
  pnpm sanitize [id…]                 очистить SVG скачанных наборов и показать отчёт
  pnpm normalize [id…]                нормализовать иконки и собрать галерею
  pnpm data [id…]                     собрать наборы в data/{набор}/: icons.json (SVGO, алиасы,
                                      контроль качества, скрытые иконки), info.json, metadata.json,
                                      search.json, LICENSE, changelog.json и CHANGELOG.md; галерея,
                                      страницы qc.html, metadata.html и changelog.html
  pnpm data [id…] --accept-changes    то же, но изменения иконок без новой версии источника
                                      приняты: вы проверили их в отчёте qc.html. Сравнение идёт
                                      с версией в main: на ветке флаг нужен до слияния
  pnpm pr <id>                        решение и текст PR робота обновления по сводке последней
                                      сборки (summary.json): .cache/update/{id}/pr.json и body.md
      --run-url=… --changelog-url=… --qc-url=… --metadata-url=… --reports-url=…
                                      ссылки на запуск и отчёты в описании PR (https://)
      --no-auto-merge                 не включать автослияние: PR ждёт владельца
  pnpm pr <id> --state                что робот делает с PR набора: сведения GitHub из
                                      .cache/update/{id}/facts.json (их пишет update.yml) →
                                      .cache/update/{id}/state.json
  pnpm enrich [id…]                   описания и синонимы ru/en для базовых иконок без описаний:
                                      PNG → Claude (Message Batches) → data/{набор}/search.json;
                                      нужен ANTHROPIC_API_KEY в .env; отчёт .cache/reports/enrich/
      --limit=N                       постоянная случайная выборка из N базовых иконок: повторный
                                      запуск с тем же N ничего не отправляет
      --max-cost=USD                  лимит стоимости прогона (по умолчанию $${DEFAULT_MAX_COST}): оценка выше —
                                      новое не отправляется, оплаченные раньше пакеты забираются
      --dry-run                       только посчитать и оценить стоимость, ничего не отправлять
      --no-wait                       отправить пакет и выйти; результаты заберёт следующий запуск,
                                      готовые пакеты прошлых запусков забираются сразу
  pnpm embed [id…]                    векторы смысла для базовых иконок с описаниями тремя моделями
                                      через Polza AI → .cache/embeddings/{модель}/; кэш по хэшу
                                      текста; нужен POLZA_API_KEY в .env; отчёт .cache/reports/embed/
      ${`--model=${MODELS.map((m) => m.key).join("|")}`.padEnd(32)}только эта модель (флаг можно повторить)
      --max-rub=N                     лимит стоимости прогона в рублях (по умолчанию ${DEFAULT_MAX_RUB}): оценка
                                      выше — ничего не отправляется
      --dry-run                       только посчитать и оценить стоимость, ничего не отправлять
  pnpm nearest [запрос…]              ближайшие по смыслу иконки к запросам по каждой модели;
                                      без запросов — пары ru/en из конфига; запросы сравниваются
                                      парами; страница .cache/reports/embed/nearest.html
      --model=…                       только эта модель (флаг можно повторить)
  pnpm judge                          разметка эталона ИИ-судьёй: всё неразмеченное в первых
                                      десятках вариантов замера → docs/eval/judgments.json; нужен
                                      POLZA_API_KEY; страница .cache/reports/eval/judge.html
      --limit=N                       пилот: N запросов, по ячейкам «язык × тип»
      --max-rub=N                     лимит стоимости запуска в рублях (по умолчанию ${JUDGE_MAX_RUB})
      --dry-run                       только посчитать пары и оценить стоимость
      --service                       и поисковый сервис (ADR-0049): его десятки из Meilisearch;
                                      нужны ${SEARCH_ENV.url} и ${SEARCH_ENV.readKey}
      --service-only                  только сервис и «Текст», без моделей прототипа (шаг 8 фазы 4);
                                      и места 11–30 сервиса у худших запросов рабочей части
      --explore                       с --service или --service-only: опыт этапа 2 — слияние слов и
                                      смысла (ADR-0053), только рабочая часть
  pnpm eval                           замер поиска по эталону: Hit@5, MRR@10, P@5 по моделям,
                                      языкам и частям; страница .cache/reports/eval/index.html,
                                      с сервисом — и худшие запросы рабочей части eval/worst.html
      --model=…                       только эта модель (флаг можно повторить)
      --baseline                      записать docs/eval/baseline.json — итог для фазы 2
      --service                       и поисковый сервис (ADR-0049): доля смысла по рабочей части
                                      и сравнение с гибридом Gemini прототипа
      --service-only                  только сервис и «Текст»: векторы иконок не нужны (для CI);
                                      неразмеченные пары — заметка, а не «СТОП»
      --explore                       с --service или --service-only: опыт этапа 2 (ADR-0053)
  pnpm search-page                    страница поиска для ручной проверки на 127.0.0.1;
                                      там же отчёты из .cache/reports
      --port=N                        порт (по умолчанию ${PAGE_PORT})
      --model=…                       только эта модель — меньше памяти (флаг можно повторить)
  pnpm search-index                   поисковый индекс Meilisearch из data/ (ADR-0049): карточки,
                                      векторы иконок и фраз каталога в закрытом бакете ${SEARCH_BUCKET},
                                      только изменившиеся документы, версия индекса — последней;
                                      «СТОП», если data/ не совпадает с манифестом раздачи; нужны
                                      ${SEARCH_ENV.url}, ${SEARCH_ENV.adminKey}, R2_ACCOUNT_ID,
                                      ${SEARCH_ENV.r2AccessKeyId}, ${SEARCH_ENV.r2SecretAccessKey} и POLZA_API_KEY
                                      в .env; отчёт .cache/reports/search/index.html
      --dry-run                       только сравнить и показать (хватит ${SEARCH_ENV.readKey}); без
                                      ключей — план с нуля без сети
      --max-rub=N                     лимит стоимости прогона в рублях (по умолчанию ${DEFAULT_SEARCH_MAX_RUB})
      --reembed                       сменить эмбеддер индекса: векторы всех документов уйдут заново
  pnpm cdn build                      папка раздачи dist-cdn/ из data/ (ADR-0022): на каждую иконку
                                      и алиас v/{версия}/{набор}/{имя}.json и .svg, контрольные суммы
                                      v/{версия}/{набор}.checksums.json и manifest.json; без изменений
                                      ничего не перезаписывает; отчёт .cache/reports/cdn/
  pnpm cdn upload                     собрать раздачу и выгрузить недостающие файлы на оба хоста —
                                      бакет R2 (cdn.iconavo.dev), затем хранилище Bunny
                                      (cdn2.iconavo.dev), ADR-0022, ADR-0025: файл сумм набора —
                                      последним, сверка по списку; манифесты — в конце, когда файлы
                                      есть на обоих хостах, и только при отличии; в v/ ничего не
                                      перезаписывается и не удаляется; нужны R2_ACCOUNT_ID,
                                      R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY и BUNNY_STORAGE_PASSWORD
                                      в .env; отчёт .cache/reports/cdn/upload.html
      --dry-run                       только сравнить с хранилищами и показать, что будет выгружено
  pnpm cdn verify                     сверка хостов: сравнить оба хранилища со сборкой, ничего не
                                      записывая; код 1, если чего-то недостаёт или что-то отличается;
                                      ключи те же; отчёт .cache/reports/cdn/verify.html
  pnpm cdn check                      проверить живые адреса обоих хостов (ADR-0023, ADR-0025):
                                      манифест, файл сумм, lucide:heart (.json и .svg) и ответ 404 —
                                      тип, кэш браузера и CDN, CORS, защита, сжатие br и gzip,
                                      содержимое; затем — что манифесты хостов совпадают; и edge API
                                      (pnpm api check); ключи не нужны
      --with-search                   ещё поиск /search и сведения об иконке /icon, как pnpm api check:
                                      так их каждый день проверяет «Сверка хостов»; «Выкладка» —
                                      без флага: индекс обновляется после неё
  pnpm api build                      собрать функцию edge API (ADR-0024) в ${API_OUT_DIR}/: ${WORKER_FILE} — один
                                      модуль для Cloudflare Workers, metadata.json — тело запроса
                                      загрузки, build.json — метка сборки; без изменений ничего не пишет
  pnpm api preview                    превью функции на 127.0.0.1 с данными из dist-cdn/ и страница
                                      для глаз: SVG с параметрами, CSS, пачка, ошибки
      --port=N                        порт (по умолчанию ${PREVIEW_PORT})
  pnpm api check                      проверить живой https://${API_HOST}: ответы сходятся со
                                      статикой той же версии, повтор — из кэша, заголовки, сжатие;
                                      затем поиск /search (ADR-0049) и сведения об иконке /icon —
                                      в pnpm cdn check только с --with-search
      --expect-build=…                ждать и проверять эту сборку (после выкладки в CI)
  pnpm api bench                      скорость поиска: 100 запросов контрольной части эталона к
                                      /search, холодный проход и повтор, не чаще 46 в минуту;
                                      цель — 95% ответов не дольше 0,3 с (ADR-0040, ADR-0049);
                                      страница .cache/reports/api/bench.html
      --batches                       скорость пачек (шаг 6 фазы 3, ADR-0030): пачки по ${BATCH_SIZE} имён,
                                      которых нет в кэше ответов, — новые иконки, знакомые в новой
                                      пачке, повтор, по 4 сразу; одно соединение HTTP/2; страница
                                      .cache/reports/api/bench-batches.html и .json
      --base=…                        другой адрес API: https://… или http://127.0.0.1:порт (превью)
      --seed=N                        номер случая для --batches: те же пачки, что в прошлом замере
  pnpm account build                  собрать сервис аккаунтов (ADR-0055) в ${ACCOUNT_OUT_DIR}/: ${WORKER_FILE},
                                      metadata.json, schedules.json и build.json; без изменений ничего не пишет
  pnpm account preview                превью сервиса аккаунтов на 127.0.0.1: база node:sqlite в памяти, письма —
                                      на /__preview/mail (четыре для примера), Turnstile — тестовый ответ
      --port=N                        другой порт (по умолчанию ${ACCOUNT_PREVIEW_PORT})
  pnpm account check                  живой account.iconavo.dev: страница и сборка, CORS, отказы без Turnstile
                                      и с чужой страницы, закрытые адреса, Google, переход с http; без ключей
      --expect-build=…                ждать до 3 минут эту сборку
      --base=…                        другой адрес: https://… или http://127.0.0.1:порт (превью)
  pnpm mcp build                      собрать MCP-сервер (ADR-0044) в ${MCP_OUT_DIR}/: ${WORKER_FILE}, модуль
                                      resvg.wasm, metadata.json и build.json; без изменений ничего не пишет
  pnpm mcp preview                    превью MCP-сервера на 127.0.0.1/mcp в отдельном процессе Node с
                                      запретами Workers (eval, компиляция wasm из байтов); данные —
                                      из dist-cdn/, поиск — Meilisearch и Polza из .env
      --port=N                        порт (по умолчанию ${MCP_PREVIEW_PORT})
  pnpm mcp picker                     страница просмотра сетки выбора в чате (MCP Apps, шаг 11 фазы 4):
                                      сценарии из data/ в рамке со строгой политикой, что получил ассистент
      --port=N                        порт (по умолчанию ${PICKER_PORT})
      --check                         проверить сетку в Chrome, Firefox и WebKit: рисунки, тема, стиль,
                                      цвет, «Выбрать», клавиатура, политика рамки, axe, контрольный
                                      запуск; .cache/reports/mcp/picker.html и picker.md
      --browser=…                     только этот браузер: chrome, firefox или webkit
      --base=…                        с --check: страница и ответы живого MCP-сервера
  pnpm mcp check                      проверить живой ${MCP_ORIGIN} клиентом SDK на обоих протоколах:
                                      HTTP, список инструментов, вызовы search_icons с картинкой и
                                      лицензиями; страница .cache/reports/mcp/check.html и check.md
      --expect-build=…                ждать и проверять эту сборку (после выкладки в CI)
      --base=…                        другой адрес: https://… или http://127.0.0.1:порт (превью)
  pnpm mcp bench                      замер: поиски контрольной части эталона с картинкой и без,
                                      время ответа и окна UTC для процессора в панели Cloudflare
      --base=…                        другой адрес: https://… или http://127.0.0.1:порт (превью)
  pnpm icon build                     скрипт тега для страниц без сборщика (ADR-0032): ${SCRIPT_FILE} —
                                      один сжатый ES-модуль с ядром внутри; без изменений не пишет
  pnpm sandbox                        песочница пакета на 127.0.0.1 (фаза 3): иконки грузит
                                      @iconavo-ui/core — пачки с api.iconavo.dev, при сбое по одной
                                      со статики (или всё с превью API); имитация сбоев хостов и
                                      журнал запросов для сверки с DevTools; /render — сетка
                                      вариантов рендера; /tag — тег <iconavo-icon>; /many — 5000 иконок;
                                      /net — сбои сети для --check
      --port=N                        порт (по умолчанию ${SANDBOX_PORT})
      --browser=…                     открыть /many в окне chrome, firefox или webkit (Playwright)
      --check                         проверить тег в Chrome, Firefox и WebKit без интернета: превью
                                      API на этом компьютере; отчёт .cache/reports/sandbox/check.html
  pnpm example                        пример на Next.js (${EXAMPLE_DIR}, фаза 3, шаг 7): next dev на
                                      127.0.0.1 с живыми хостами иконок; остановить — Ctrl+C
      --port=N                        порт (по умолчанию ${EXAMPLE_PORT})
      --prod                          продакшен-сборка: next build, затем next start
      --webpack                       сборщик webpack вместо Turbopack
      --check                         проверить пример в Chrome, Firefox и WebKit — в режиме
                                      разработки и в продакшене, без интернета: превью API на этом
                                      компьютере; отчёт .cache/reports/example/check.html
      --browser=…                     с --check: только chrome, firefox или webkit
  pnpm visual [id…]                   визуальное сравнение (фаза 3, шаг 9; ADR-0035): каждое имя набора
                                      через тег и React рядом с SVG статики, в Chrome, Firefox и WebKit;
                                      допуск — 0,5% пикселей иконки, больше — расхождение и код 1;
                                      отчёт .cache/reports/visual/index.html и summary.md для CI
      --browser=…                     только chrome, firefox или webkit
      --part=i/n                      только i-я из n частей страниц: каждая n-я страница всех
                                      наборов, начиная с i-й (в CI половины Chrome — на двух машинах)
  pnpm starters <пример>              живой пример (${STARTERS_DIR}, фаза 3, шаг 10; ADR-0050): html, react
                                      или next на пакетах этой ветки (pnpm pack) в окне браузера
                                      Playwright; иконки — с живых хостов; закрыть окно — остановить
      --browser=…                     окно chrome (по умолчанию), firefox или webkit
  pnpm starters [пример…] --check     примеры в Chrome, Firefox и WebKit: архивы пакетов этой ветки,
                                      npm install в копию, сборка, разработка и продакшен; хосты
                                      иконок — превью API; отчёт .cache/reports/starters/check.html
      --browser=…                     только chrome, firefox или webkit
      --npm                           после публикации: пример как есть — npm ci из lock-файла,
                                      живые хосты, jsDelivr, npm audit signatures
  pnpm starters [пример…] --lock      после публикации: package-lock.json примеров по реестру npm
  pnpm site                           сайт (${SITE_DIR}, фаза 3, шаг 10; ADR-0050): next dev на 127.0.0.1
                                      с живыми хостами иконок; документация /docs — из README
      --port=N                        порт (по умолчанию ${SITE_PORT})
      --prod                          продакшен-сборка: next build, затем next start
      --account                       ещё и превью сервиса аккаунтов на 127.0.0.1:${ACCOUNT_PREVIEW_PORT}: окно
                                      входа, подставной Turnstile, письма — /__preview/mail; интерфейс
                                      аккаунтов включает адрес /?accounts=on (шаг 3 фазы 5)
      --check                         проверить сайт: продакшен-сборка, хосты иконок — превью API;
                                      обход страниц, заголовки, ссылки, разделы README; Chrome,
                                      Firefox и WebKit; отчёт .cache/reports/site/check.html
      --browser=…                     с --check: только chrome, firefox или webkit
      --only=шаг,…                    с --check: только эти шаги браузерной части — ${SITE_STEPS.join(", ")};
                                      строки остальных — «не проверялось» (для отладки)
      --skip=шаг,…                    с --check: все шаги, кроме этих (в CI — --skip=canary, а
                                      контрольный запуск — своей задачей с --only=canary)
      --live                          живой ${LIVE_SITE}: страницы, заголовки, noindex, переходы
      --expect-build=…                с --live: ждать до 3 минут сборку с этой меткой
      --base=…                        с --live и --refresh: другой адрес, https://…
      --refresh                       сброс по наборам (шаг 4 фазы 4, ADR-0039): отпечатки наборов на
                                      живых страницах против оглавления каталога раздачи; устаревшие,
                                      новые и метки для vercel cache invalidate — .cache/reports/site/
                                      refresh.json; только чтение, ключи не нужны
      --all                           с --refresh: все наборы со страницей — устаревшие; с --wait —
                                      свежесть ещё и по времени сборки страниц
      --wait=N --since=… --sets=…     с --refresh: после сброса ждать до N секунд (по умолчанию
                                      ${REFRESH_WAIT_S}), пока страницы этих наборов покажут свежий
                                      отпечаток (since — время сброса, UTC, ISO); код 1 — нет
  pnpm packages prepare [id…]       пакеты npm @iconavo-ui/icons-{набор} в ${NPM_OUT_DIR}/ (ADR-0026):
                                      данные, LICENSE, README, типы; версия — по реестру npm (только
                                      чтение, ключи не нужны); план для CI ${NPM_OUT_DIR}/plan.json;
                                      сама ничего не публикует; отчёт .cache/reports/npm/index.html
      --new                           новый пакет тоже: первая версия (ручной запуск в CI)
      --force                         новая патч-версия даже без изменений
  pnpm packages verify [id…]          проверка по реестру npm: под тегом — версия с отпечатком сборки
                                      из data/, файлы те же, provenance из main, доверенная
                                      публикация; отчёт .cache/reports/npm/verify.html
      --wait=N                        ждать до N секунд, пока реестр покажет новую версию и её подпись
      --plan=…                        план подготовки (dist-npm/plan.json): ждать ровно выпущенные версии
  pnpm release bump [версия]          выпуск пакетов для разработчиков (ADR-0051): версия ядра, тега и
                                      React и примеров, раздел журнала с датой и заготовкой TODO,
                                      адрес и хэш скрипта тега в README и HTML-примере; устаревшие
                                      lock-файлы примеров удаляются; без версии — только хэш и дата
  pnpm release prepare                проверка выпуска и архивы для CI в ${RELEASE_OUT_DIR}/: одна версия, поля
                                      package.json, журнал, хэш скрипта, состав архивов, реестр npm
                                      (только чтение); план ${RELEASE_OUT_DIR}/${RELEASE_PLAN_FILE}; отчёт
                                      .cache/reports/release/prepare.html
      --first                         пакетов нет в npm — первая публикация (ручной запуск в CI)
  pnpm release verify --plan=…        после публикации: версия под тегом next, архив из плана,
                                      provenance из release.yml, доверенная публикация, jsDelivr,
                                      чистый проект с иконкой; отчёт .cache/reports/release/verify.html
      --wait=N                        ждать до N секунд, пока npm и jsDelivr покажут новую версию
  pnpm analytics                      отчёт аналитики сайта (ADR-0043): успех поиска по неделям ru и en,
                                      неудачные запросы за неделю, места, форматы, страны, отклонённое;
                                      база — через edge API ключом ANALYTICS_REPORT_KEY из .env (ADR-0055);
                                      отчёт .cache/reports/analytics/index.html; только локально
      --weeks=N                       недель в таблице успеха (по умолчанию ${DEFAULT_WEEKS}); старше 30 дней —
                                      из итогов дня
      --base=…                        другой адрес edge API: https://… или http://127.0.0.1:порт (превью)`;

/** Флаги pnpm pr со ссылками: флаг → поле PrLinks. */
const LINK_FLAGS: Record<string, keyof PrLinks> = {
  "--run-url": "run",
  "--changelog-url": "changelog",
  "--qc-url": "qc",
  "--metadata-url": "metadata",
  "--reports-url": "reports",
};

// packages/pipeline/dist/cli.js -> корень репозитория
const root = fileURLToPath(new URL("../../../", import.meta.url));
const lockPath = join(root, "sources.lock.json");
const cacheDir = join(root, ".cache", "sources");
const dataDir = join(root, "data");
const reportsDir = join(root, ".cache", "reports");
const distCdnDir = join(root, "dist-cdn");
const distNpmDir = join(root, NPM_OUT_DIR);
const distApiDir = join(root, API_OUT_DIR);
const distMcpDir = join(root, MCP_OUT_DIR);
const distAccountDir = join(root, ACCOUNT_OUT_DIR);
const embeddingsDir = join(root, ".cache", "embeddings");
const evalDir = join(root, "docs", "eval");
const queriesPath = join(evalDir, "queries.csv");
const judgmentsPath = join(evalDir, "judgments.json");
const overridesPath = join(evalDir, "overrides.json");
const queryDir = join(root, ".cache", "search", "queries");
const fixturesDir = join(
  root,
  "packages",
  "pipeline",
  "fixtures",
  "harmful-svg",
);

const [command, ...params] = process.argv.slice(2);
// Флаги отдельно от остальных слов — имён наборов, а у nearest запросов: иначе «--accept-changes»
// искали бы как набор.
const flags = params.filter((a) => a.startsWith("--"));
const args = params.filter((a) => !a.startsWith("--"));

/** JSON-файл или undefined, если файла нет или он не читается: так берётся журнал из data/. */
async function readJson(path: string): Promise<unknown> {
  try {
    return JSON.parse(await readFile(path, "utf8"));
  } catch {
    return undefined;
  }
}

function usageError(message: string): never {
  console.error(`${message}\n\n${USAGE}`);
  process.exit(2);
}

/**
 * Поисковый сервис для замера (ADR-0049): клиент Meilisearch из окружения — ключа только для чтения
 * хватает, админский тоже подойдёт.
 */
/** --explore — только вместе с сервисом: опыт идёт на его списках (ADR-0053). */
function requireServiceForExplore(): void {
  if (
    flags.includes("--explore") &&
    !flags.includes("--service") &&
    !flags.includes("--service-only")
  ) {
    usageError("--explore работает только с --service или --service-only.");
  }
}

function readService(): { client: MeiliClient } {
  const url = process.env[SEARCH_ENV.url]?.trim() ?? "";
  const key =
    process.env[SEARCH_ENV.readKey]?.trim() ||
    process.env[SEARCH_ENV.adminKey]?.trim() ||
    "";
  if (url === "" || key === "") {
    throw new Error(
      `нет ключей поискового сервиса: ${SEARCH_ENV.url} и ${SEARCH_ENV.readKey} — впишите их в .env (имена — в .env.example)`,
    );
  }
  return { client: meiliClient({ url, apiKey: key }) };
}

/** Таблица и итог проверки edge API. */
function printApiCheck(report: ApiCheckReport) {
  console.log("");
  console.log(formatApiCheckTable(report));
  for (const line of formatApiCheckSummary(report)) console.log(line);
}

/**
 * Поиск /search (ADR-0049) и сведения об иконке /icon (ADR-0041) на живом edge API — оба через индекс
 * поиска, поэтому отдельно от раздачи. Их запускают pnpm api check («Edge API») и pnpm cdn check
 * --with-search («Сверка хостов»); «Выкладка» — нет: индекс обновляется после неё. Итог — есть ли
 * проблемы.
 */
async function checkSearchAndIcon(): Promise<boolean> {
  console.log(`\nПроверяю поиск https://${API_HOST}/search…`);
  const search = await checkSearch({
    log: (line) => console.log(`  ${line}`),
  });
  console.log("");
  for (const line of formatSearchCheck(search)) console.log(line);
  console.log(`\nПроверяю сведения об иконке https://${API_HOST}/icon…`);
  const icon = await checkIcon({
    log: (line) => console.log(`  ${line}`),
  });
  console.log("");
  for (const line of formatIconCheck(icon)) console.log(line);
  return searchCheckFailed(search) || iconCheckFailed(icon);
}

// У каждой команды свои флаги; ссылки pnpm pr — в виде --флаг=https://…
const links: PrLinks = {};
let limit: number | undefined;
let maxCost = DEFAULT_MAX_COST;
let maxRub = DEFAULT_MAX_RUB;
let judgeMaxRub = JUDGE_MAX_RUB;
let searchMaxRub = DEFAULT_SEARCH_MAX_RUB;
let port =
  command === "api"
    ? PREVIEW_PORT
    : command === "account"
      ? ACCOUNT_PREVIEW_PORT
      : command === "mcp"
        ? MCP_PREVIEW_PORT
        : command === "sandbox"
          ? SANDBOX_PORT
          : command === "example"
            ? EXAMPLE_PORT
            : command === "site"
              ? SITE_PORT
              : PAGE_PORT;
let waitSeconds = 0;
let planPath: string | undefined;
let expectBuild: string | undefined;
let benchBase: string | undefined;
let benchBatchesMode = false;
let benchSeed: number | undefined;
let checkBrowsers = false;
let browserName: BrowserName | undefined;
let exampleProd = false;
let exampleWebpack = false;
let startersNpm = false;
let startersLock = false;
let siteLive = false;
let siteBase: string | undefined;
let siteRefresh = false;
let siteAccount = false;
let refreshAll = false;
let refreshWait: number | undefined;
let refreshSince: number | undefined;
let refreshSets: string[] | undefined;
let siteOnly: string[] | undefined;
let siteSkip: string[] | undefined;
// pnpm visual --part=i/n (ускорение CI, 9 декабря 2026): i-я из n частей страниц сравнения.
let visualPart: VisualPart | undefined;
let analyticsWeeks = DEFAULT_WEEKS;
let analyticsBase: string | undefined;
// pnpm mcp clients (шаг 12 фазы 4): сценарии, модель Claude Code, проверка лимитов, папки для разбора.
let clientsOnly: number[] | undefined;
let clientsModel: string | undefined;
let clientsLimits = false;
let clientsKeep = false;
const modelKeys = new Set<string>();
for (const flag of flags) {
  const eq = flag.indexOf("=");
  const name = eq === -1 ? flag : flag.slice(0, eq);
  const value = eq === -1 ? undefined : flag.slice(eq + 1);
  const link = LINK_FLAGS[name];
  if (command === "data" && flag === "--accept-changes") continue;
  if (
    command === "analytics" &&
    name === "--weeks" &&
    /^[1-9][0-9]?$/.test(value ?? "")
  ) {
    analyticsWeeks = Number(value);
    continue;
  }
  if (
    command === "analytics" &&
    name === "--base" &&
    /^(https:\/\/[a-z0-9.-]+|http:\/\/127\.0\.0\.1:[0-9]{2,5})$/.test(
      value ?? "",
    )
  ) {
    analyticsBase = value;
    continue;
  }
  if (command === "pr" && flag === "--no-auto-merge") continue;
  if (command === "pr" && flag === "--state") continue;
  if (command === "pr" && link && value?.startsWith("https://")) {
    links[link] = value;
    continue;
  }
  if (command === "enrich") {
    if (flag === "--dry-run" || flag === "--no-wait") continue;
    if (name === "--limit" && /^[1-9][0-9]*$/.test(value ?? "")) {
      limit = Number(value);
      continue;
    }
    if (name === "--max-cost" && /^[0-9]+(\.[0-9]+)?$/.test(value ?? "")) {
      maxCost = Number(value);
      continue;
    }
  }
  if (command === "judge") {
    if (flag === "--dry-run") continue;
    if (name === "--limit" && /^[1-9][0-9]*$/.test(value ?? "")) {
      limit = Number(value);
      continue;
    }
    if (name === "--max-rub" && /^[0-9]+(\.[0-9]+)?$/.test(value ?? "")) {
      judgeMaxRub = Number(value);
      continue;
    }
  }
  if (command === "eval" && flag === "--baseline") continue;
  if (
    (command === "eval" || command === "judge") &&
    (flag === "--service" || flag === "--service-only" || flag === "--explore")
  ) {
    continue;
  }
  if (command === "search-index") {
    if (flag === "--dry-run" || flag === "--reembed") continue;
    if (name === "--max-rub" && /^[0-9]+(\.[0-9]+)?$/.test(value ?? "")) {
      searchMaxRub = Number(value);
      continue;
    }
  }
  if (command === "cdn" && (flag === "--dry-run" || flag === "--with-search")) {
    continue;
  }
  if (command === "release") {
    if (flag === "--first") continue;
    if (name === "--plan" && value !== undefined && value !== "") {
      planPath = value;
      continue;
    }
    if (name === "--wait" && /^(0|[1-9][0-9]{0,4})$/.test(value ?? "")) {
      waitSeconds = Number(value);
      continue;
    }
  }
  if (command === "packages") {
    if (flag === "--new" || flag === "--force") continue;
    if (name === "--plan" && value !== undefined && value !== "") {
      planPath = value;
      continue;
    }
    if (name === "--wait" && /^(0|[1-9][0-9]{0,4})$/.test(value ?? "")) {
      waitSeconds = Number(value);
      continue;
    }
  }
  if (command === "site") {
    if (flag === "--prod") {
      exampleProd = true;
      continue;
    }
    if (flag === "--account") {
      siteAccount = true;
      continue;
    }
    if (flag === "--check") {
      checkBrowsers = true;
      continue;
    }
    if (flag === "--live") {
      siteLive = true;
      continue;
    }
    if (flag === "--refresh") {
      siteRefresh = true;
      continue;
    }
    if (flag === "--all") {
      refreshAll = true;
      continue;
    }
    if (name === "--wait" && /^[1-9][0-9]{0,3}$/.test(value ?? "")) {
      refreshWait = Number(value);
      continue;
    }
    if (
      name === "--since" &&
      /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/.test(value ?? "") &&
      Number.isFinite(Date.parse(value ?? ""))
    ) {
      refreshSince = Date.parse(value ?? "");
      continue;
    }
    if (
      name === "--sets" &&
      /^[a-z0-9]+(-[a-z0-9]+)*(,[a-z0-9]+(-[a-z0-9]+)*)*$/.test(value ?? "")
    ) {
      refreshSets = (value ?? "").split(",");
      continue;
    }
    if (name === "--browser" && value !== undefined && isBrowserName(value)) {
      browserName = value;
      continue;
    }
    if (name === "--expect-build" && /^[0-9a-f]{8}$/.test(value ?? "")) {
      expectBuild = value;
      continue;
    }
    if (name === "--base" && /^https:\/\/[a-z0-9.-]+$/.test(value ?? "")) {
      siteBase = value;
      continue;
    }
    if (name === "--only" && /^[a-z]+(,[a-z]+)*$/.test(value ?? "")) {
      siteOnly = (value ?? "").split(",");
      continue;
    }
    if (name === "--skip" && /^[a-z]+(,[a-z]+)*$/.test(value ?? "")) {
      siteSkip = (value ?? "").split(",");
      continue;
    }
  }
  if (command === "visual" && name === "--part") {
    const part = parsePart(value ?? "");
    if (part === undefined) {
      usageError(
        `--part=${value ?? ""}: нужно i/n — i-я из n частей, 1 ≤ i ≤ n ≤ 99, например --part=1/2.`,
      );
    }
    visualPart = part;
    continue;
  }
  if (
    (command === "search-page" ||
      command === "api" ||
      command === "account" ||
      command === "mcp" ||
      command === "sandbox" ||
      command === "example" ||
      command === "site") &&
    name === "--port" &&
    /^[1-9][0-9]{3,4}$/.test(value ?? "") &&
    Number(value) <= 65535
  ) {
    port = Number(value);
    continue;
  }
  if (command === "starters") {
    if (flag === "--npm") {
      startersNpm = true;
      continue;
    }
    if (flag === "--lock") {
      startersLock = true;
      continue;
    }
  }
  if (
    command === "sandbox" ||
    command === "example" ||
    command === "visual" ||
    command === "starters" ||
    command === "mcp"
  ) {
    if (flag === "--check" && command !== "visual") {
      checkBrowsers = true;
      continue;
    }
    if (name === "--browser" && value !== undefined && isBrowserName(value)) {
      browserName = value;
      continue;
    }
  }
  if (command === "example") {
    if (flag === "--prod") {
      exampleProd = true;
      continue;
    }
    if (flag === "--webpack") {
      exampleWebpack = true;
      continue;
    }
  }
  if (
    (command === "api" || command === "mcp" || command === "account") &&
    name === "--base" &&
    /^(https:\/\/[a-z0-9.-]+|http:\/\/127\.0\.0\.1:[0-9]{2,5})$/.test(
      value ?? "",
    )
  ) {
    benchBase = value;
    continue;
  }
  if (command === "api" && flag === "--batches") {
    benchBatchesMode = true;
    continue;
  }
  if (
    command === "api" &&
    name === "--seed" &&
    /^[1-9][0-9]{0,8}$/.test(value ?? "")
  ) {
    benchSeed = Number(value);
    continue;
  }
  if (
    (command === "api" || command === "mcp" || command === "account") &&
    name === "--expect-build" &&
    /^[0-9a-f]{8}$/.test(value ?? "")
  ) {
    expectBuild = value;
    continue;
  }
  if (command === "mcp") {
    if (name === "--only" && /^[1-9][0-9]?(,[1-9][0-9]?)*$/.test(value ?? "")) {
      clientsOnly = (value ?? "").split(",").map(Number);
      continue;
    }
    if (name === "--model" && /^[a-z0-9][a-z0-9.-]*$/.test(value ?? "")) {
      clientsModel = value;
      continue;
    }
    if (flag === "--limits") {
      clientsLimits = true;
      continue;
    }
    if (flag === "--keep") {
      clientsKeep = true;
      continue;
    }
  }
  if (
    command === "embed" ||
    command === "nearest" ||
    command === "eval" ||
    command === "search-page"
  ) {
    if (name === "--model" && value !== undefined) {
      if (!MODELS.some((m) => m.key === value)) {
        usageError(
          `Модель «${value}» не найдена. Есть: ${MODELS.map((m) => m.key).join(", ")}.`,
        );
      }
      modelKeys.add(value);
      continue;
    }
    if (command === "embed" && flag === "--dry-run") continue;
    if (
      command === "embed" &&
      name === "--max-rub" &&
      /^[0-9]+(\.[0-9]+)?$/.test(value ?? "")
    ) {
      maxRub = Number(value);
      continue;
    }
  }
  usageError(`Неизвестный флаг «${flag}».`);
}
const acceptChanges = flags.includes("--accept-changes");
// Модели эмбеддингов в порядке конфига; без --model — все.
const models: readonly EmbeddingModel[] =
  modelKeys.size > 0 ? MODELS.filter((m) => modelKeys.has(m.key)) : MODELS;

try {
  const configs = await loadRegistry(join(root, "sources"));
  const pick = (ids: string[]) => {
    for (const id of ids) {
      if (!configs.some((c) => c.id === id)) {
        usageError(
          `Набор «${id}» не найден. Есть: ${configs.map((c) => c.id).join(", ")}.`,
        );
      }
    }
    return ids.length ? configs.filter((c) => ids.includes(c.id)) : configs;
  };

  if (command === "fetch") {
    let lock = await readLock(lockPath);
    let failed = 0;
    for (const config of pick(args)) {
      try {
        const result = await fetchSource(config, lock, { cacheDir });
        lock = result.lock;
        await writeLock(lockPath, lock); // сохраняем сразу: следующий набор может упасть
        console.log(`${formatReport(result.report)}\n`);
        // Имена не по правилу или конфликт имён: собирать набор нельзя (ADR-0001) — код выхода 1.
        if (fetchStop(result.report).length > 0) failed++;
      } catch (e) {
        failed++;
        console.error(`${config.id}: ошибка — ${(e as Error).message}\n`);
      }
    }
    process.exit(failed > 0 ? 1 : 0);
  } else if (command === "pin") {
    const [id, requested, ...rest] = args;
    if (!id || rest.length > 0) usageError("Нужно указать набор.");
    const [config] = pick([id]);
    if (!config) usageError(`Набор «${id}» не найден.`);
    const lock = await readLock(lockPath);
    const entry = await pinEntry(config, requested);
    await writeLock(lockPath, { ...lock, [config.id]: entry });
    const value = entry.type === "npm" ? entry.version : entry.commit;
    console.log(
      `${config.id}: закреплено ${value}. Скачайте: pnpm sources fetch ${config.id}`,
    );
  } else if (command === "sanitize") {
    const lock = await readLock(lockPath);
    const reports: SetSanitizeReport[] = [];
    let failed = 0;
    for (const config of pick(args)) {
      try {
        const { dir, entry } = await cachedSourceDir(config, lock, cacheDir);
        const report = await sanitizeSet(
          config,
          dir,
          sourceLabel(config, entry),
        );
        reports.push(report);
        if (report.stop.length > 0) failed++;
        console.log(`${formatSanitizeReport(report)}\n`);
      } catch (e) {
        failed++;
        console.error(`${config.id}: ошибка — ${(e as Error).message}\n`);
      }
    }
    const fixtures = await sanitizeFixtures(fixturesDir);
    console.log(`${formatFixtures(fixtures)}\n`);
    const total = reports.reduce((n, r) => n + r.total, 0);
    const cleaned = reports.reduce((n, r) => n + r.cleaned, 0);
    const excluded = reports.reduce((n, r) => n + r.excluded.length, 0);
    console.log(
      `Итого: ${total} иконок · очищено ${cleaned} · исключено ${excluded} · остановлено наборов: ${failed}`,
    );
    await mkdir(reportsDir, { recursive: true });
    const htmlPath = join(reportsDir, "sanitize.html");
    await writeFile(htmlPath, renderSanitizeHtml(reports, fixtures), "utf8");
    console.log(`Отчёт с картинками: ${htmlPath}`);
    process.exit(failed > 0 ? 1 : 0);
  } else if (command === "normalize") {
    const lock = await readLock(lockPath);
    const reports: SetNormalizeReport[] = [];
    let failed = 0;
    for (const config of pick(args)) {
      try {
        const { dir, entry } = await cachedSourceDir(config, lock, cacheDir);
        const report = await normalizeSet(
          config,
          dir,
          sourceLabel(config, entry),
        );
        reports.push(report);
        if (report.stop.length > 0) failed++;
        console.log(`${formatNormalizeReport(report)}\n`);
      } catch (e) {
        failed++;
        console.error(`${config.id}: ошибка — ${(e as Error).message}\n`);
      }
    }
    const total = reports.reduce((n, r) => n + r.total, 0);
    const excluded = reports.reduce((n, r) => n + r.excluded.length, 0);
    console.log(
      `Итого: ${total} иконок · нормализовано ${total - excluded} · исключено ${excluded} · остановлено наборов: ${failed}`,
    );
    // Старые страницы удаляются: число страниц могло измениться.
    const galleryDir = join(reportsDir, "normalize");
    await rm(galleryDir, { recursive: true, force: true });
    await mkdir(galleryDir, { recursive: true });
    let files = 0;
    for (const file of renderGallery(reports)) {
      await writeFile(join(galleryDir, file.name), file.html, "utf8");
      files++;
    }
    console.log(
      `Галерея (файлов: ${files}): ${join(galleryDir, "index.html")}`,
    );
    process.exit(failed > 0 ? 1 : 0);
  } else if (command === "data") {
    const lock = await readLock(lockPath);
    // Прошлая версия — версия набора в main (ADR-0016, ADR-0018): все изменения ветки попадают в один
    // выпуск журнала. Git недоступен — прошлая версия не прочитается, и наборы остановятся.
    const base = await baseRevision(root).catch((e: Error) => ({
      commit: "HEAD",
      label: `git недоступен — ${e.message}`,
    }));
    console.log(`Прошлая версия наборов: ${base.label}
`);
    const history = gitHistory(root, base.commit);
    // Одно время на весь запуск — дата новых выпусков журнала.
    const now = Math.floor(Date.now() / 1000);
    const reports: SetBuildReport[] = [];
    // Сводка для робота обновления (ADR-0019); наборы, которые не собрались вовсе, — отдельно.
    const summaries: SetSummary[] = [];
    const errors: { id: string; message: string }[] = [];
    let failed = 0;
    for (const config of pick(args)) {
      try {
        const { dir, entry } = await cachedSourceDir(config, lock, cacheDir);
        const started = performance.now();
        const previous = await loadBaseline(history, config, entry);
        const report = await buildSet(config, dir, entry, {
          ...previous,
          acceptChanges,
          now,
          pending: await readJson(join(dataDir, config.id, "changelog.json")),
          // Описания переходят из search.json на диске (ADR-0046); нет файла — набор новый.
          previousSearch: await readJson(
            join(dataDir, config.id, "search.json"),
          ),
        });
        reports.push(report);
        // Набор со «СТОП» свои файлы не перезаписывает.
        const written = await writeSetData(dataDir, report);
        if (written === undefined) failed++;
        summaries.push(
          setSummary(config, report, entry, written !== undefined),
        );
        const seconds = ((performance.now() - started) / 1000).toFixed(1);
        const result =
          written === undefined
            ? "файлы не записаны"
            : `записано в ${relative(root, join(dataDir, config.id)).replaceAll("\\", "/")}/: ${written
                .map((path) => basename(path))
                .join(", ")}`;
        console.log(
          `${formatBuildReport(report)}\n  ${result} · ${seconds} с\n`,
        );
      } catch (e) {
        failed++;
        errors.push({ id: config.id, message: (e as Error).message });
        console.error(`${config.id}: ошибка — ${(e as Error).message}\n`);
      }
    }
    const sum = (value: (r: SetBuildReport) => number) =>
      reports.reduce((n, r) => n + value(r), 0);
    console.log(
      `Итого: ${sum((r) => r.normalize.total)} иконок · в наборах ${sum((r) => r.icons.length)} · скрытых ${sum((r) => r.changelog.state.icons.size - r.icons.length)} · алиасов ${sum((r) => r.changelog.state.aliases.size)} · остановлено наборов: ${failed}`,
    );
    if (reports.length > 0) {
      console.log(`\nМетаданные и лицензии:\n${formatMetadataTable(reports)}`);
    }
    const galleryDir = join(reportsDir, "data");
    await rm(galleryDir, { recursive: true, force: true });
    await mkdir(galleryDir, { recursive: true });
    let files = 0;
    for (const file of renderBuildGallery(reports)) {
      await writeFile(join(galleryDir, file.name), file.html, "utf8");
      files++;
    }
    await writeFile(
      join(galleryDir, SUMMARY_FILE),
      summaryText({ base: base.label, sets: summaries, errors }),
      "utf8",
    );
    console.log(
      `Галерея (файлов: ${files}): ${join(galleryDir, "index.html")}`,
    );
    console.log(`Контроль качества: ${join(galleryDir, "qc.html")}`);
    console.log(`Метаданные и лицензии: ${join(galleryDir, "metadata.html")}`);
    console.log(`Журнал изменений: ${join(galleryDir, "changelog.html")}`);
    console.log(
      `Сводка для робота обновления: ${join(galleryDir, SUMMARY_FILE)}`,
    );
    process.exit(failed > 0 ? 1 : 0);
  } else if (command === "pr" && flags.includes("--state")) {
    // Что робот делает с PR набора (ADR-0019): сведения у GitHub собрал update.yml, решает robotState.
    const [id, ...rest] = args;
    if (!id || rest.length > 0) usageError("Нужно указать один набор.");
    const [config] = pick([id]);
    if (!config) usageError(`Набор «${id}» не найден.`);
    const outDir = join(root, ".cache", "update", id);
    const factsPath = join(outDir, "facts.json");
    const text = await readFile(factsPath, "utf8").catch(() => {
      throw new Error(
        `нет сведений ${factsPath} — их пишет шаг «PR набора» в update.yml`,
      );
    });
    const facts = factsSchema.parse(JSON.parse(text));
    const entry = (await readLock(lockPath))[id];
    if (!entry) {
      throw new Error(
        `в sources.lock.json нет набора ${id} — запустите pnpm sources pin ${id}`,
      );
    }
    const state = robotState(facts, prMarker(id, entry), `auto/${id}`);
    await writeFile(
      join(outDir, "state.json"),
      `${JSON.stringify(state, null, 2)}\n`,
      "utf8",
    );
    const pr = [
      state.open === undefined ? "" : ` (PR #${state.open})`,
      state.rejected === undefined ? "" : ` (закрыт PR #${state.rejected})`,
    ].join("");
    console.log(`${id}: ${state.action}${pr}`);
    if (state.problem !== undefined) console.log(`  ${state.problem}`);
  } else if (command === "pr") {
    const [id, ...rest] = args;
    if (!id || rest.length > 0) usageError("Нужно указать один набор.");
    const [config] = pick([id]);
    if (!config) usageError(`Набор «${id}» не найден.`);
    const summaryPath = join(reportsDir, "data", SUMMARY_FILE);
    const text = await readFile(summaryPath, "utf8").catch(() => {
      throw new Error(`нет сводки ${summaryPath} — запустите pnpm data ${id}`);
    });
    const summary = buildSummarySchema.parse(JSON.parse(text));
    const error = summary.errors.find((e) => e.id === id);
    if (error) throw new Error(`${id} не собрался: ${error.message}`);
    const set = summary.sets.find((s) => s.id === id);
    if (!set) {
      throw new Error(`в сводке нет набора ${id} — запустите pnpm data ${id}`);
    }
    const lock = await readLock(lockPath);
    if (JSON.stringify(lock[id]) !== JSON.stringify(set.entry)) {
      throw new Error(
        `сводка собрана не для той версии ${id}, что в sources.lock.json, — запустите pnpm data ${id}`,
      );
    }
    // Версия до обновления — запись в sources.lock.json в main (ADR-0018).
    const base = await baseRevision(root);
    const mainLock = await gitShow(base.commit, "sources.lock.json", root);
    const before =
      mainLock === undefined
        ? undefined
        : lockFileSchema.parse(JSON.parse(mainLock))[id];
    // Имена выпусков git-источника на тегах; сеть недоступна — версии останутся хэшами.
    let tags: Map<string, string> | undefined;
    if (config.source.type === "git" && config.source.latest === "tag") {
      try {
        tags = releaseTagsByCommit(await remoteTags(config.source.repo));
      } catch (e) {
        console.warn(
          `${id}: теги не прочитаны, версии будут хэшами — ${(e as Error).message}`,
        );
      }
    }
    const pr = prText({
      config,
      summary: set,
      before,
      tags,
      links,
      autoMerge: !flags.includes("--no-auto-merge"),
    });
    const outDir = join(root, ".cache", "update", id);
    await mkdir(outDir, { recursive: true });
    const { body, ...meta } = pr;
    await writeFile(
      join(outDir, "pr.json"),
      `${JSON.stringify(meta, null, 2)}\n`,
      "utf8",
    );
    await writeFile(join(outDir, "body.md"), body, "utf8");
    console.log(`${id}: ${pr.verdict} — ${pr.title}`);
    for (const reason of pr.reasons) console.log(`  ${reason}`);
    console.log(`Описание PR: ${join(outDir, "body.md")}`);
  } else if (command === "enrich") {
    const dryRun = flags.includes("--dry-run");
    const picked = pick(args);
    // Ключ — только из окружения (pnpm enrich подхватывает .env); в вывод он не попадает.
    const key = process.env.ANTHROPIC_API_KEY;
    if (!dryRun && !key) {
      throw new Error(
        "нет ключа ANTHROPIC_API_KEY: впишите его в .env (имена ключей — в .env.example) или запустите с --dry-run",
      );
    }
    // SDK загружается только здесь: остальным командам он не нужен.
    const client =
      key && !dryRun
        ? (await import("./enrich/client.js")).anthropicBatchClient(key)
        : undefined;
    const reports = await enrichSets(picked, dataDir, {
      ...(client ? { client } : {}),
      stateDir: join(root, ".cache", "enrich"),
      ...(limit === undefined ? {} : { limit }),
      maxCost,
      dryRun,
      wait: !flags.includes("--no-wait"),
      log: (line) => console.log(line),
    });
    console.log("");
    for (const r of reports) console.log(`${formatEnrichReport(r)}\n`);
    console.log(formatEnrichTable(reports));
    const catalog = await countBases(configs, dataDir);
    console.log(
      `В каталоге описания есть у ${catalog.enriched} из ${catalog.bases} базовых иконок.`,
    );
    const reportDir = join(reportsDir, "enrich");
    await mkdir(reportDir, { recursive: true });
    const htmlPath = join(reportDir, "index.html");
    await writeFile(htmlPath, renderEnrichPage(reports, catalog), "utf8");
    console.log(`Отчёт: ${htmlPath}`);
    process.exit(reports.some((r) => r.stop.length > 0) ? 1 : 0);
  } else if (command === "embed") {
    const dryRun = flags.includes("--dry-run");
    const picked = pick(args);
    // Ключ — только из окружения (pnpm embed подхватывает .env); в вывод он не попадает.
    const key = process.env.POLZA_API_KEY;
    if (!dryRun && !key) {
      throw new Error(
        "нет ключа POLZA_API_KEY: впишите его в .env (имена ключей — в .env.example) или запустите с --dry-run",
      );
    }
    const client =
      key && !dryRun ? polzaEmbeddingClient({ apiKey: key }) : undefined;
    const report = await embedSets(picked, dataDir, {
      ...(client ? { client } : {}),
      storeDir: embeddingsDir,
      models,
      maxRub,
      dryRun,
      log: (line) => console.log(line),
    });
    console.log(`\n${formatEmbedReport(report)}`);
    // Готовность — по всему каталогу и всем моделям, а не только по выбранным.
    const { texts } = await loadTexts(configs, dataDir);
    const status = await embedStatus(texts, embeddingsDir, MODELS);
    console.log(
      `\nВекторов по текущему тексту / базовых иконок с описаниями:\n${formatEmbedTable(status)}`,
    );
    // Папка общая с pnpm nearest, поэтому не удаляется.
    const reportDir = join(reportsDir, "embed");
    await mkdir(reportDir, { recursive: true });
    const htmlPath = join(reportDir, "index.html");
    await writeFile(htmlPath, renderEmbedPage(report, status), "utf8");
    console.log(`Отчёт: ${htmlPath}`);
    process.exit(hasStop(report) ? 1 : 0);
  } else if (command === "nearest") {
    const key = process.env.POLZA_API_KEY;
    if (!key) {
      throw new Error(
        "нет ключа POLZA_API_KEY: впишите его в .env (имена ключей — в .env.example)",
      );
    }
    const queries = args.length > 0 ? args : NEAREST_PAIRS.flat();
    // Запросы печатаются, чтобы было видно, что кириллица дошла целой.
    console.log(`Запросы: ${queries.map((q) => `«${q}»`).join(", ")}`);
    const report = await nearestQueries(configs, dataDir, {
      client: polzaEmbeddingClient({ apiKey: key }),
      storeDir: embeddingsDir,
      queries,
      models,
      log: (line) => console.log(line),
    });
    console.log(`\n${formatNearest(report)}`);
    const reportDir = join(reportsDir, "embed");
    await mkdir(reportDir, { recursive: true });
    const htmlPath = join(reportDir, "nearest.html");
    await writeFile(htmlPath, renderNearestPage(report), "utf8");
    console.log(`\nСтраница: ${htmlPath}`);
    process.exit(nearestStop(report) ? 1 : 0);
  } else if (command === "judge") {
    if (args.length > 0) usageError("pnpm judge принимает только флаги.");
    requireServiceForExplore();
    const dryRun = flags.includes("--dry-run");
    // Ключ — только из окружения (pnpm judge подхватывает .env); в вывод он не попадает.
    const key = process.env.POLZA_API_KEY;
    if (!dryRun && !key) {
      throw new Error(
        "нет ключа POLZA_API_KEY: впишите его в .env (имена ключей — в .env.example) или запустите с --dry-run",
      );
    }
    const report = await judgeEval(configs, dataDir, {
      ...(key && !dryRun ? { client: polzaChatClient({ apiKey: key }) } : {}),
      ...(key ? { embedClient: polzaEmbeddingClient({ apiKey: key }) } : {}),
      queriesPath,
      judgmentsPath,
      overridesPath,
      storeDir: embeddingsDir,
      queryDir,
      ...(limit === undefined ? {} : { limit }),
      maxRub: judgeMaxRub,
      dryRun,
      ...(flags.includes("--service") || flags.includes("--service-only")
        ? {
            service: {
              ...readService(),
              only: flags.includes("--service-only"),
              explore: flags.includes("--explore"),
            },
          }
        : {}),
      log: (line) => console.log(line),
    });
    console.log(`\n${formatJudgeReport(report)}`);
    const reportDir = join(reportsDir, "eval");
    await mkdir(reportDir, { recursive: true });
    const htmlPath = join(reportDir, "judge.html");
    await writeFile(
      htmlPath,
      renderJudgePage(report, await readOverrides(overridesPath)),
      "utf8",
    );
    console.log(`Страница: ${htmlPath}`);
    process.exit(judgeStop(report) ? 1 : 0);
  } else if (command === "eval") {
    if (args.length > 0) usageError("pnpm eval принимает только флаги.");
    requireServiceForExplore();
    // Ключ нужен только для векторов новых запросов: с полным кэшем замер идёт без сети.
    const key = process.env.POLZA_API_KEY;
    const report = await evaluate(configs, dataDir, {
      queriesPath,
      judgmentsPath,
      overridesPath,
      storeDir: embeddingsDir,
      queryDir,
      ...(key ? { embedClient: polzaEmbeddingClient({ apiKey: key }) } : {}),
      models,
      ...(flags.includes("--service") || flags.includes("--service-only")
        ? {
            service: {
              ...readService(),
              only: flags.includes("--service-only"),
              explore: flags.includes("--explore"),
            },
          }
        : {}),
      log: (line) => console.log(line),
    });
    console.log(`\n${formatEvalReport(report)}`);
    const reportDir = join(reportsDir, "eval");
    await mkdir(reportDir, { recursive: true });
    const htmlPath = join(reportDir, "index.html");
    await writeFile(htmlPath, renderEvalPage(report), "utf8");
    if (report.worst.length > 0) {
      const worstPath = join(reportDir, "worst.html");
      await writeFile(worstPath, renderWorstPage(report), "utf8");
      console.log(`Худшие запросы рабочей части: ${worstPath}`);
    }
    if (!evalStop(report)) {
      // Прежний baseline.json: варианты прототипа, которых в этом замере нет, переносятся (ADR-0053).
      const baselinePath = join(evalDir, "baseline.json");
      const previous: unknown = await readFile(baselinePath, "utf8").then(
        (text) => JSON.parse(text),
        () => undefined,
      );
      const json = canonicalJson(baselineJson(report, previous));
      await writeFile(join(reportDir, "eval.json"), json, "utf8");
      if (flags.includes("--baseline")) {
        await writeFile(baselinePath, json, "utf8");
        console.log(`Итог замера: ${baselinePath}`);
      }
    }
    console.log(`Отчёт: ${htmlPath}`);
    process.exit(evalStop(report) ? 1 : 0);
  } else if (command === "search-page") {
    if (args.length > 0) usageError("pnpm search-page принимает только флаги.");
    const key = process.env.POLZA_API_KEY;
    const { catalog, errors } = await loadCatalog(configs, dataDir);
    for (const e of errors) console.warn(`${e.id}: не прочитан — ${e.message}`);
    const text = buildTextIndex(catalog.docs.map((d) => d.words));
    const loaded: ModelVectors[] = [];
    for (const model of models) {
      console.log(`${model.key}: загружаю векторы…`);
      const settings = MODEL_SEARCH[model.key];
      const mv = await loadModelVectors(
        catalog,
        model,
        embeddingsDir,
        settings ? [settings.length] : [],
      );
      for (const note of mv.notes) console.log(`  ${note}`);
      loaded.push(mv);
    }
    // Колонка «Сервис» — когда есть ключи поискового сервиса (ADR-0049).
    const meiliUrl = process.env[SEARCH_ENV.url]?.trim() ?? "";
    const meiliKey =
      process.env[SEARCH_ENV.readKey]?.trim() ||
      process.env[SEARCH_ENV.adminKey]?.trim() ||
      "";
    const service =
      meiliUrl !== "" && meiliKey !== ""
        ? meiliClient({ url: meiliUrl, apiKey: meiliKey })
        : undefined;
    await startSearchServer({
      port,
      catalog,
      text,
      models: loaded,
      settings: MODEL_SEARCH,
      ...(key ? { client: polzaEmbeddingClient({ apiKey: key }) } : {}),
      queryDir,
      reportsDir,
      ...(service ? { service } : {}),
    });
    console.log(
      `Страница поиска: http://127.0.0.1:${port}/ — карточек ${catalog.docs.length}${service ? ", с колонкой «Сервис»" : ""}. Остановить — Ctrl+C.`,
    );
    if (!key) {
      console.log(
        "Нет POLZA_API_KEY: векторы новых запросов не считаются — только текстовая часть и кэш.",
      );
    }
  } else if (command === "sandbox") {
    if (args.length > 0) usageError("pnpm sandbox принимает только флаги.");
    const names: Record<string, string[]> = {};
    for (const config of configs) {
      try {
        names[config.id] = await visibleNames(dataDir, config.id);
      } catch (e) {
        console.warn(`${config.id}: не прочитан — ${(e as Error).message}`);
      }
    }
    // Скрипт тега для страниц без сборщика — его берут страницы «Тег» и «5000 иконок».
    const script = await buildIconScript(root);
    console.log(
      `Скрипт тега: ${SCRIPT_FILE} — в gzip ${formatBytes(script.gzipBytes)}${script.written ? ", собран заново" : ""}.`,
    );
    const client = (name: string) =>
      fileURLToPath(new URL(`./sandbox/${name}`, import.meta.url));
    const ctx: SandboxContext = {
      port,
      coreDir: join(root, "packages", "core", "dist"),
      iconDir: join(root, "packages", "icon", "dist"),
      clientFile: client("client.js"),
      renderFile: client("render-client.js"),
      tagFile: client("tag-client.js"),
      manyFile: client("many-client.js"),
      netFile: client("net-client.js"),
      names,
    };
    if (checkBrowsers) {
      // Проверка без интернета: API и статика — превью на этом компьютере, всё на свободных портах.
      const cdn = await buildCdn(configs, { dataDir, outDir: distCdnDir });
      if (cdnStop(cdn)) {
        console.error(
          "Сборка раздачи остановлена — превью API без данных не запустить: pnpm cdn build покажет почему.",
        );
        process.exit(1);
      }
      const preview = await startApiPreview({
        root,
        outDir: distApiDir,
        cdnDir: distCdnDir,
        port: 0,
      });
      // Второй хост статики страницы сбоев сети: та же раздача у второго превью на другом порту.
      const second = await startApiPreview({
        root,
        outDir: distApiDir,
        cdnDir: distCdnDir,
        port: 0,
      });
      ctx.port = 0;
      const server = await startSandbox(ctx);
      ctx.port = (server.address() as AddressInfo).port;
      const base = `http://127.0.0.1:${ctx.port}`;
      const api = `http://127.0.0.1:${preview.port}`;
      const static2 = `http://127.0.0.1:${second.port}`;
      const browsers = browserName ? [browserName] : BROWSERS;
      console.log(
        `Проверяю тег: ${browsers.map((b) => BROWSER_TITLES[b]).join(", ")} — песочница ${base}, превью API ${api}, второй хост статики ${static2}…`,
      );
      const results = await checkSandbox({
        base,
        api,
        static2,
        browsers,
        log: (line) => console.log(`  ${line}`),
      });
      console.log("");
      for (const line of formatSandboxCheck(results)) console.log(line);
      const reportDir = join(reportsDir, "sandbox");
      await mkdir(reportDir, { recursive: true });
      const htmlPath = join(reportDir, "check.html");
      await writeFile(htmlPath, renderSandboxCheckPage(results), "utf8");
      // Та же таблица в Markdown — её кладёт в сводку запуска CI задача browser (ci.yml).
      await writeFile(
        join(reportDir, "check.md"),
        markdownSandboxCheck(results),
        "utf8",
      );
      console.log(`Отчёт: ${htmlPath}`);
      server.close();
      await preview.close();
      await second.close();
      process.exit(sandboxCheckFailed(results) ? 1 : 0);
    }
    const server = await startSandbox(ctx);
    console.log(
      `Песочница: http://127.0.0.1:${port}/ — наборов ${Object.keys(names).length}, иконки с ${LIVE_API} и запасных хостов статики; рендер — /render, тег — /tag, 5000 иконок — /many. Остановить — Ctrl+C.`,
    );
    if (browserName) {
      // Окно браузера для ручной проверки: закрыли окно — песочница остановилась.
      const browser = await launchBrowser(browserName, false);
      const page = await (
        await browser.newContext({ viewport: null })
      ).newPage();
      const stop = () => {
        server.close();
        process.exit(0);
      };
      browser.on("disconnected", stop);
      page.on("close", () => {
        browser.close().finally(stop);
      });
      await page.goto(`http://127.0.0.1:${port}/many`);
      console.log(
        `Открыто окно ${BROWSER_TITLES[browserName]}: страница /many, меню песочницы — сверху. Закройте окно, чтобы остановить песочницу.`,
      );
    }
  } else if (command === "example") {
    if (args.length > 0) usageError("pnpm example принимает только флаги.");
    if (checkBrowsers && exampleProd) {
      usageError(
        "--check сам проверяет и разработку, и продакшен: без --prod.",
      );
    }
    if (browserName && !checkBrowsers) {
      usageError("--browser — только вместе с --check.");
    }
    const dir = join(root, EXAMPLE_DIR);
    const bundler = exampleWebpack ? "webpack" : "Turbopack";
    if (checkBrowsers) {
      // Проверка без интернета: хосты иконок — превью API на этом компьютере, всё на свободных портах.
      const cdn = await buildCdn(configs, { dataDir, outDir: distCdnDir });
      if (cdnStop(cdn)) {
        console.error(
          "Сборка раздачи остановлена — превью API без данных не запустить: pnpm cdn build покажет почему.",
        );
        process.exit(1);
      }
      const preview = await startApiPreview({
        root,
        outDir: distApiDir,
        cdnDir: distCdnDir,
        port: 0,
      });
      const api = `http://127.0.0.1:${preview.port}`;
      const env = {
        NEXT_PUBLIC_ICONAVO_API: api,
        NEXT_PUBLIC_ICONAVO_CDN: `${api}/_static`,
      };
      const names = JSON.parse(
        await readFile(join(dir, NAMES_FILE), "utf8"),
      ) as ExampleNames;
      const browsers = browserName ? [browserName] : BROWSERS;
      const results: ExampleResult[] = [];
      for (const mode of MODES) {
        if (mode === "prod") {
          console.log(`Собираю пример: next build (${bundler})…`);
          await buildNext({ dir, env, webpack: exampleWebpack });
        }
        console.log(`Запускаю пример: ${MODE_TITLES[mode]} (${bundler})…`);
        const next = await startNext(mode, await freePort(), {
          dir,
          env,
          webpack: exampleWebpack,
        });
        try {
          console.log(
            `Проверяю: ${browsers.map((b) => BROWSER_TITLES[b]).join(", ")} — пример ${next.url}, превью API ${api}…`,
          );
          results.push(
            ...(await checkExample({
              base: next.url,
              api,
              app: "next",
              mode,
              // Политику Next.js пример отдаёт только в продакшене (next.config.ts).
              csp: mode === "prod",
              names,
              browsers,
              log: (line) => console.log(`  ${line}`),
            })),
          );
        } finally {
          await next.stop();
        }
      }
      // Те же страницы на React 18 без Next.js (react18.ts): сборщик — rolldown, а не webpack.
      for (const mode of exampleWebpack ? [] : MODES) {
        console.log(
          `Собираю и запускаю пример на React ${REACT18}: ${MODE_TITLES[mode]}…`,
        );
        const react18 = await startReact18({
          dir,
          mode,
          api,
          outDir: join(root, ".cache", "example"),
          port: 0,
        });
        try {
          console.log(
            `Проверяю: ${browsers.map((b) => BROWSER_TITLES[b]).join(", ")} — React ${REACT18} ${react18.url}…`,
          );
          results.push(
            ...(await checkExample({
              base: react18.url,
              api,
              app: "react18",
              mode,
              csp: true,
              names,
              browsers,
              log: (line) => console.log(`  ${line}`),
            })),
          );
        } finally {
          await react18.stop();
        }
      }
      console.log("");
      for (const line of formatExampleCheck(results)) console.log(line);
      const reportDir = join(reportsDir, "example");
      await mkdir(reportDir, { recursive: true });
      const htmlPath = join(reportDir, "check.html");
      await writeFile(htmlPath, renderExampleCheckPage(results), "utf8");
      // Та же таблица в Markdown — её кладёт в сводку запуска CI задача browser (ci.yml).
      await writeFile(
        join(reportDir, "check.md"),
        markdownExampleCheck(results),
        "utf8",
      );
      console.log(`Отчёт: ${htmlPath}`);
      await preview.close();
      process.exit(exampleCheckFailed(results) ? 1 : 0);
    }
    // Ручной запуск: вывод Next.js — в этот терминал, хосты иконок — живые.
    if (exampleProd) {
      await buildNext({ dir, webpack: exampleWebpack, inherit: true });
    }
    const next = await startNext(exampleProd ? "prod" : "dev", port, {
      dir,
      webpack: exampleWebpack,
      inherit: true,
    });
    const stop = () => {
      void next.stop().finally(() => process.exit(0));
    };
    process.on("SIGINT", stop);
    process.on("SIGTERM", stop);
    console.log(
      `Пример: ${next.url}/ — ${exampleProd ? "продакшен-сборка" : "режим разработки"} (${bundler}), иконки с живых хостов. Остановить — Ctrl+C.`,
    );
  } else if (command === "visual") {
    // Сеть не нужна: эталон — SVG статики из data/, пакет получает те же данные через addIcons.
    const script = await buildIconScript(root);
    console.log(
      `Скрипт тега: ${SCRIPT_FILE} — в gzip ${formatBytes(script.gzipBytes)}${script.written ? ", собран заново" : ""}.`,
    );
    const sets: CdnSet[] = [];
    for (const config of pick(args)) {
      sets.push(await loadCdnSet(config, dataDir));
    }
    const server = await startVisualServer({
      clientFile: fileURLToPath(new URL("./visual/client.js", import.meta.url)),
      iconScript: join(root, SCRIPT_FILE),
    });
    const browsers = browserName ? [browserName] : BROWSERS;
    console.log(
      `Сравниваю: ${sets.map((s) => s.id).join(", ")} — ${browsers.map((b) => BROWSER_TITLES[b]).join(", ")}${visualPart === undefined ? "" : `, ${partLabel(visualPart)} страниц`}…`,
    );
    const results = await checkVisual({
      sets,
      browsers,
      ...(visualPart === undefined ? {} : { part: visualPart }),
      server,
      react: await loadReact(root),
      log: (line) => console.log(`  ${line}`),
    });
    await server.close();
    console.log("");
    for (const line of formatVisual(results)) console.log(line);
    const reportDir = join(reportsDir, "visual");
    await mkdir(reportDir, { recursive: true });
    const htmlPath = join(reportDir, "index.html");
    await writeFile(htmlPath, renderVisualReport(results), "utf8");
    // Та же таблица в Markdown — её кладёт в сводку запуска CI задача browser (ci.yml).
    await writeFile(
      join(reportDir, "summary.md"),
      markdownVisual(results),
      "utf8",
    );
    console.log(`Отчёт: ${htmlPath}`);
    process.exit(visualFailed(results) ? 1 : 0);
  } else if (command === "site") {
    if (args.length > 0) usageError("pnpm site принимает только флаги.");
    if (
      [checkBrowsers, siteLive, exampleProd, siteRefresh].filter(Boolean)
        .length > 1
    ) {
      usageError("--check, --live, --refresh и --prod — по одному.");
    }
    if (browserName && !checkBrowsers) {
      usageError("--browser — только вместе с --check.");
    }
    if (siteAccount && (checkBrowsers || siteLive || siteRefresh)) {
      usageError(
        "--account — только для ручного запуска (с --prod или без него).",
      );
    }
    for (const [flag, steps] of [
      ["--only", siteOnly],
      ["--skip", siteSkip],
    ] as const) {
      if (steps === undefined) continue;
      if (!checkBrowsers) usageError(`${flag} — только вместе с --check.`);
      const unknown = unknownSteps(steps);
      if (unknown.length > 0) {
        usageError(
          `${flag}: нет шагов ${unknown.join(", ")}; шаги — ${SITE_STEPS.join(", ")}.`,
        );
      }
    }
    if (siteOnly !== undefined && siteSkip !== undefined) {
      usageError("--only и --skip — что-то одно.");
    }
    if (expectBuild && !siteLive) {
      usageError("--expect-build — только вместе с --live.");
    }
    if (siteBase && !siteLive && !siteRefresh) {
      usageError("--base — только вместе с --live или --refresh.");
    }
    const waiting =
      refreshWait !== undefined ||
      refreshSince !== undefined ||
      refreshSets !== undefined;
    if ((refreshAll || waiting) && !siteRefresh) {
      usageError(
        "--all, --wait, --since и --sets — только вместе с --refresh.",
      );
    }
    if (waiting && (refreshSince === undefined || refreshSets === undefined)) {
      usageError(
        "с --wait нужны --since=… (UTC, ISO) и --sets=… — что и когда сброшено.",
      );
    }
    if (siteRefresh) {
      // Сброс по наборам (шаг 4 фазы 4, ADR-0039): только открытые адреса — сайт и раздача.
      const base = siteBase ?? LIVE_SITE;
      const reportDir = join(reportsDir, "site");
      await mkdir(reportDir, { recursive: true });
      const sets = await catalogSets();
      if (refreshSince !== undefined && refreshSets !== undefined) {
        const ids = refreshSets;
        const unknown = ids.filter((id) => sets[id] === undefined);
        if (unknown.length > 0) {
          usageError(
            `Наборов ${unknown.join(", ")} нет в оглавлении каталога раздачи.`,
          );
        }
        const seconds = refreshWait ?? REFRESH_WAIT_S;
        console.log(
          `Жду до ${seconds} с, пока ${base} покажет свежие страницы наборов: ${ids.join(", ")}…`,
        );
        const result = await waitRefreshed({
          base,
          sets,
          ids,
          since: refreshSince,
          rendered: refreshAll,
          timeoutMs: seconds * 1000,
          log: (line) => console.log(line),
        });
        const lines = result.done
          ? [`Итог: страницы обновились за ${result.seconds} с.`]
          : [
              `Итог: за ${result.seconds} с обновились не все страницы — сброс не сработал или сборка страниц падает:`,
              ...result.pending.map((page) => `- ${describePage(page)}`),
            ];
        console.log(`\n${lines.join("\n")}`);
        await writeFile(
          join(reportDir, "refresh.md"),
          [`### Сброс по наборам: ${ids.join(", ")}`, "", ...lines, ""].join(
            "\n",
          ),
          "utf8",
        );
        process.exit(result.done ? 0 : 1);
      }
      const rows = await compareSite(base, sets, refreshAll);
      const states = {
        fresh: "свежий",
        stale: refreshAll ? "сбросить" : "устарел",
        missing: "нет страницы",
      };
      const head = ["Набор", "Состояние", "Отпечаток в каталоге", "Страницы"];
      const table = rows.map((r) => [
        r.id,
        states[r.state],
        r.expected,
        r.pages.map(describePage).join("; "),
      ]);
      console.log(textTable(head, table));
      const stale = rows.filter((r) => r.state === "stale").map((r) => r.id);
      const missing = rows
        .filter((r) => r.state === "missing")
        .map((r) => r.id);
      // Для workflow «Сайт»: что сбросить (метки группами для vercel cache invalidate) и что пересобрать.
      await writeFile(
        join(reportDir, "refresh.json"),
        `${JSON.stringify(
          {
            checked: new Date().toISOString(),
            base,
            stale,
            missing,
            groups: invalidateGroups(stale),
          },
          null,
          2,
        )}\n`,
        "utf8",
      );
      await writeFile(
        join(reportDir, "refresh.md"),
        [
          `### Сброс по наборам: ${base}`,
          "",
          markdownTable(head, table),
          "",
        ].join("\n"),
        "utf8",
      );
      console.log(
        `\nУстарели: ${stale.join(", ") || "нет"}; без страницы (нужна пересборка): ${missing.join(", ") || "нет"}.`,
      );
      process.exit(0);
    }
    const dir = join(root, SITE_DIR);
    const sections: string[] = [];
    for (const file of DOC_SOURCES) {
      sections.push(
        ...readmeSections(await readFile(join(root, file), "utf8")),
      );
    }
    if (siteLive) {
      const base = siteBase ?? LIVE_SITE;
      const rows = await checkLiveSite({
        base,
        expectBuild,
        sections,
        log: (line) => console.log(line),
      });
      console.log("");
      console.log(
        textTable(
          ["Проверка", "Итог", "Подробности"],
          rows.map((r) => [
            r.what,
            r.verdict.ok === null ? "—" : r.verdict.ok ? "да" : "НЕТ",
            r.verdict.note,
          ]),
        ),
      );
      const reportDir = join(reportsDir, "site");
      await mkdir(reportDir, { recursive: true });
      // Та же таблица в Markdown — её кладёт в сводку запуска CI задача «Проверка» (site.yml).
      await writeFile(
        join(reportDir, "live.md"),
        [
          `### Живой сайт ${base}${expectBuild ? `, сборка ${expectBuild}` : ""}`,
          "",
          markdownTable(
            ["Проверка", "Итог", "Подробности"],
            rows.map((r) => [
              r.what,
              r.verdict.ok === null ? "—" : r.verdict.ok ? "да" : "НЕТ",
              r.verdict.note,
            ]),
          ),
          "",
        ].join("\n"),
        "utf8",
      );
      console.log(
        `\n${liveFailed(rows) ? "Итог: есть проблемы." : `Итог: ${base} отвечает как надо.`}`,
      );
      process.exit(liveFailed(rows) ? 1 : 0);
    }
    if (checkBrowsers) {
      // Проверка без интернета: иконки сайта — из превью API этой ветки, и при сборке, и в браузере.
      const cdn = await buildCdn(configs, { dataDir, outDir: distCdnDir });
      if (cdnStop(cdn)) {
        console.error(
          "Сборка раздачи остановлена — превью API без данных не запустить: pnpm cdn build покажет почему.",
        );
        process.exit(1);
      }
      // Поиск (шаг 3 фазы 4): локальный Meilisearch с настоящими документами индекса из data/, бакет
      // поиска — пустая папка. Без ключа Polza превью отвечает предсказуемо — только по словам.
      const documents = await loadSearchDocuments(configs, dataDir);
      if (documents.errors.length > 0) {
        console.error(
          `Документы поиска не собрались: ${documents.errors.map((e) => `${e.id} — ${e.message}`).join("; ")}`,
        );
        process.exit(1);
      }
      const meili = await startLocalMeili(documents.docs);
      const searchDir = await mkdtemp(join(tmpdir(), "iconavo-site-search-"));
      // Функция без ключа Polza пишет об этом на каждый поиск — здесь так и задумано.
      const printError = console.error;
      console.error = (...args: unknown[]) => {
        if (!String(args[0]).startsWith("вектор запроса: нет ключа Polza")) {
          printError(...args);
        }
      };
      // Порт сайта — заранее: превью API берёт события /event только со страниц сайта (шаг 2 фазы 5).
      const sitePort = await freePort();
      const preview = await startApiPreview({
        root,
        outDir: distApiDir,
        cdnDir: distCdnDir,
        port: 0,
        search: { url: meili.url, key: meili.key, dir: searchDir },
        eventOrigins: [`http://127.0.0.1:${sitePort}`],
      });
      const api = `http://127.0.0.1:${preview.port}`;
      // Сервис аккаунтов (шаг 3 фазы 5): превью этой ветки со страницей сайта, подставным Turnstile и
      // подставным Google — для строки «Вход».
      const accountPreview = await startAccountPreview({
        root,
        outDir: distAccountDir,
        port: 0,
        siteOrigin: `http://127.0.0.1:${sitePort}`,
        google: true,
        // Письмо раз в неделю (PR 5в): выпуски — у превью API этой проверки.
        api,
      });
      const env = {
        NEXT_PUBLIC_ICONAVO_API: api,
        NEXT_PUBLIC_ICONAVO_CDN: `${api}/_static`,
        NEXT_PUBLIC_ICONAVO_ACCOUNT: accountPreview.origin,
        NEXT_PUBLIC_ICONAVO_TURNSTILE: `${accountPreview.origin}/__preview/turnstile.js`,
        SITE_BUILD: "check",
      };
      // Сборка — с чистого листа: кэш Turbopack от сборки с другим окружением (pnpm site --prod, vercel
      // build) ронял next build внутренней ошибкой.
      console.log("Собираю сайт: next build…");
      await cleanNextDir(dir);
      await buildNext({ dir, env });
      const manifest = JSON.parse(
        await readFile(join(dir, ".next", "prerender-manifest.json"), "utf8"),
      ) as {
        routes?: Record<string, unknown>;
        dynamicRoutes?: Record<string, { fallback?: unknown }>;
      };
      const next = await startNext("prod", sitePort, { dir, env });
      const browsers = browserName ? [browserName] : BROWSERS;
      let results: Awaited<ReturnType<typeof checkSite>>;
      try {
        console.log(`Обхожу страницы ${next.url}…`);
        const pages = await crawl(next.url, CRAWL_EXTRAS, followLink);
        // Страница иконки уже собрана обходом: повтор должен прийти из кэша (шаг 4 фазы 4).
        const iconCache =
          (await fetch(`${next.url}${CRAWL_ICONS[0]}`)).headers.get(
            "x-nextjs-cache",
          ) ?? undefined;
        // Метки кэша страниц — из файлов кэша Next.js: страницы иконок туда уже записал обход.
        const cacheTags = Object.fromEntries(
          await Promise.all(
            CACHE_TAG_PAGES.map(
              async ({ path }) =>
                [path, await readCacheTags(dir, path)] as const,
            ),
          ),
        );
        console.log(
          `Проверяю: ${browsers.map((b) => BROWSER_TITLES[b]).join(", ")} — ${pages.length} адресов, превью API ${api}…`,
        );
        results = await checkSite({
          base: next.url,
          hosts: [api],
          api,
          pages,
          prerendered: Object.keys(manifest.routes ?? {}),
          onDemand: Object.entries(manifest.dynamicRoutes ?? {})
            .filter(([, r]) => r.fallback === null)
            .map(([route]) => route),
          ...(iconCache === undefined ? {} : { iconCache }),
          cacheTags,
          sections,
          root,
          browsers,
          ...(siteOnly === undefined && siteSkip === undefined
            ? {}
            : { only: pickSteps(siteOnly, siteSkip) ?? [] }),
          analytics: () => preview.analytics(),
          account: {
            origin: accountPreview.origin,
            mail: () => accountPreview.mail(),
          },
          log: (line) => console.log(`  ${line}`),
        });
      } finally {
        await next.stop();
        await accountPreview.close();
        await preview.close();
        await meili.close();
        await rm(searchDir, { recursive: true, force: true });
        console.error = printError;
      }
      console.log("");
      for (const line of formatSiteCheck(results)) console.log(line);
      const reportDir = join(reportsDir, "site");
      await mkdir(reportDir, { recursive: true });
      const htmlPath = join(reportDir, "check.html");
      await writeFile(htmlPath, renderSiteCheckPage(results), "utf8");
      // Та же таблица в Markdown — её кладёт в сводку запуска CI задача site (ci.yml).
      await writeFile(
        join(reportDir, "check.md"),
        markdownSiteCheck(
          results,
          siteOnly !== undefined
            ? `--only=${siteOnly.join(",")}`
            : siteSkip !== undefined
              ? `--skip=${siteSkip.join(",")}`
              : "",
        ),
        "utf8",
      );
      console.log(`Отчёт: ${htmlPath}`);
      process.exit(siteCheckFailed(results) ? 1 : 0);
    }
    // Ручной запуск: вывод Next.js — в этот терминал, хосты иконок — живые. С --account — ещё и превью
    // сервиса аккаунтов: окно входа против него, письма — на его странице /__preview/mail.
    const account = siteAccount
      ? await startAccountPreview({
          root,
          outDir: distAccountDir,
          port: ACCOUNT_PREVIEW_PORT,
          siteOrigin: `http://127.0.0.1:${port}`,
          api: ACCOUNT_PREVIEW_API,
        })
      : undefined;
    const accountEnv: Record<string, string> =
      account === undefined
        ? {}
        : {
            NEXT_PUBLIC_ICONAVO_ACCOUNT: account.origin,
            NEXT_PUBLIC_ICONAVO_TURNSTILE: `${account.origin}/__preview/turnstile.js`,
          };
    if (exampleProd) await buildNext({ dir, env: accountEnv, inherit: true });
    const next = await startNext(exampleProd ? "prod" : "dev", port, {
      dir,
      env: accountEnv,
      inherit: true,
    });
    const stop = () => {
      void Promise.all([next.stop(), account?.close()]).finally(() =>
        process.exit(0),
      );
    };
    process.on("SIGINT", stop);
    process.on("SIGTERM", stop);
    console.log(
      `Сайт: ${next.url}/docs — ${exampleProd ? "продакшен-сборка" : "режим разработки"}, иконки с живых хостов. Остановить — Ctrl+C.`,
    );
    if (account !== undefined) {
      console.log(
        `Аккаунты: ${next.url}/?accounts=on — окно входа против превью сервиса ${account.origin}; письма с кодами — ${account.origin}/__preview/mail.`,
      );
    }
  } else if (command === "starters") {
    for (const id of args) {
      if (!isStarterId(id)) {
        usageError(`Примера «${id}» нет. Есть: ${STARTER_IDS.join(", ")}.`);
      }
    }
    const ids = args.length > 0 ? (args as StarterId[]) : STARTER_IDS;
    if (startersLock) {
      if (checkBrowsers || startersNpm || browserName) {
        usageError("--lock — без других флагов.");
      }
      const missing = await unpublished(root, ids);
      if (missing.length > 0) {
        console.error(
          `СТОП: ${missing.join(", ")} — нет в npm. lock-файлы примеров создаются после публикации этой версии (ADR-0051).`,
        );
        process.exit(1);
      }
      const written = await lockStarters(root, ids, (line) =>
        console.log(line),
      );
      for (const file of written)
        console.log(`Записан ${relative(root, file)}`);
      process.exit(0);
    }
    if (startersNpm && !checkBrowsers) {
      usageError("--npm — только вместе с --check.");
    }
    // Скрипт тега: он попадает в архив пакета, и его же получает HTML-пример вместо jsDelivr.
    const script = await buildIconScript(root);
    console.log(
      `Скрипт тега: ${SCRIPT_FILE} — в gzip ${formatBytes(script.gzipBytes)}${script.written ? ", собран заново" : ""}.`,
    );
    if (!checkBrowsers) {
      if (ids.length !== 1) {
        usageError(
          "Вручную — один пример: pnpm starters html, react или next.",
        );
      }
      await openStarter({
        root,
        id: ids[0] as StarterId,
        browser: browserName ?? "chrome",
        log: (line) => console.log(line),
      });
    } else {
      const browsers = browserName ? [browserName] : BROWSERS;
      let preview: Awaited<ReturnType<typeof startApiPreview>> | undefined;
      if (startersNpm) {
        const missing = await unpublished(root, ids);
        if (missing.length > 0) {
          console.error(
            `СТОП: ${missing.join(", ")} — нет в npm. Проверка с --npm — после публикации этой версии (ADR-0051).`,
          );
          process.exit(1);
        }
      } else {
        // Без интернета для иконок: хосты — превью API этой ветки. npm install в копии примера сеть
        // всё же нужна — за сторонними пакетами.
        const cdn = await buildCdn(configs, { dataDir, outDir: distCdnDir });
        if (cdnStop(cdn)) {
          console.error(
            "Сборка раздачи остановлена — превью API без данных не запустить: pnpm cdn build покажет почему.",
          );
          process.exit(1);
        }
        preview = await startApiPreview({
          root,
          outDir: distApiDir,
          cdnDir: distCdnDir,
          port: 0,
        });
      }
      const api = preview ? `http://127.0.0.1:${preview.port}` : undefined;
      console.log(
        `Проверяю примеры ${ids.map((id) => STARTER_TITLES[id]).join(", ")}: ${browsers.map((b) => BROWSER_TITLES[b]).join(", ")} — ${api ? `пакеты этой ветки, превью API ${api}` : "пакеты из npm, живые хосты"}…`,
      );
      const report = await checkStarters({
        root,
        ids,
        browsers,
        api,
        log: (line) => console.log(`  ${line}`),
      });
      await preview?.close();
      console.log("");
      for (const line of formatStartersCheck(report)) console.log(line);
      const reportDir = join(reportsDir, "starters");
      await mkdir(reportDir, { recursive: true });
      const htmlPath = join(reportDir, "check.html");
      await writeFile(htmlPath, renderStartersCheckPage(report), "utf8");
      // Та же таблица в Markdown — её кладёт в сводку запуска CI задача starters (ci.yml).
      await writeFile(
        join(reportDir, "check.md"),
        markdownStartersCheck(report),
        "utf8",
      );
      console.log(`Отчёт: ${htmlPath}`);
      process.exit(startersCheckFailed(report.results) ? 1 : 0);
    }
  } else if (command === "search-index") {
    if (args.length > 0) {
      usageError(
        "pnpm search-index принимает только флаги: индекс описывает все наборы сразу.",
      );
    }
    const dryRun = flags.includes("--dry-run");
    // Ключи — только из окружения (команда подхватывает .env); в вывод они не попадают.
    const env = (name: string) => process.env[name]?.trim() ?? "";
    const meiliKey =
      env(SEARCH_ENV.adminKey) || (dryRun ? env(SEARCH_ENV.readKey) : "");
    const missing = [
      ...[
        SEARCH_ENV.url,
        R2_ENV.accountId,
        SEARCH_ENV.r2AccessKeyId,
        SEARCH_ENV.r2SecretAccessKey,
      ].filter((name) => env(name) === ""),
      ...(meiliKey === "" ? [SEARCH_ENV.adminKey] : []),
    ];
    if (!dryRun && missing.length > 0) {
      throw new Error(
        `нет ключей: ${missing.join(", ")}. Локально впишите их в .env (имена — в .env.example), в CI это секреты окружения search; для плана без записи — --dry-run`,
      );
    }
    const online = missing.length === 0;
    const polzaKey = env("POLZA_API_KEY");
    const report = await searchIndex({
      configs,
      dataDir,
      dryRun,
      maxRub: searchMaxRub,
      reembed: flags.includes("--reembed"),
      ...(online
        ? {
            meili: meiliClient({ url: env(SEARCH_ENV.url), apiKey: meiliKey }),
            storage: r2Client({
              accountId: env(R2_ENV.accountId),
              accessKeyId: env(SEARCH_ENV.r2AccessKeyId),
              secretAccessKey: env(SEARCH_ENV.r2SecretAccessKey),
              bucket: SEARCH_BUCKET,
              runStops: SEARCH_R2_RUN_STOPS,
            }),
            // Сверка с раздачей — только когда сеть и так нужна: план без ключей сеть не трогает.
            liveManifest: () => fetchLiveManifest(),
          }
        : {}),
      ...(polzaKey !== "" && !dryRun
        ? { embedder: polzaEmbeddingClient({ apiKey: polzaKey }) }
        : {}),
      log: (line) => console.log(line),
    });
    console.log("");
    for (const line of formatSearchIndexReport(report)) console.log(line);
    console.log(`\n${formatSetsTable(report)}`);
    const reportDir = join(reportsDir, "search");
    await mkdir(reportDir, { recursive: true });
    const htmlPath = join(reportDir, "index.html");
    await writeFile(htmlPath, renderSearchIndexPage(report), "utf8");
    console.log(`Отчёт: ${htmlPath}`);
    process.exit(report.stop.length > 0 ? 1 : 0);
  } else if (command === "cdn") {
    const [sub, ...rest] = args;
    const dryRun = flags.includes("--dry-run");
    const withSearch = flags.includes("--with-search");
    if (
      (sub !== "build" &&
        sub !== "upload" &&
        sub !== "verify" &&
        sub !== "check") ||
      rest.length > 0 ||
      (sub !== "upload" && dryRun) ||
      (sub !== "check" && withSearch)
    ) {
      usageError(
        "pnpm cdn: нужна подкоманда build, upload [--dry-run], verify или check [--with-search] без имён наборов — манифест описывает все наборы сразу.",
      );
    }
    if (sub === "check") {
      // Живые адреса обоих хостов (ADR-0023, ADR-0025): ни сборки, ни ключей не нужно. По очереди:
      // с медленного соединения важны строки о ходе проверки.
      const reports: CheckReport[] = [];
      for (const target of CDN_HOSTS) {
        console.log(`Проверяю раздачу https://${target.host}/…`);
        const report = await checkCdn({
          target,
          log: (line) => console.log(`  ${line}`),
        });
        console.log("");
        console.log(formatCheckTable(report));
        for (const line of formatCheckSummary(report)) console.log(line);
        console.log("");
        reports.push(report);
      }
      const cross = compareHostManifests(reports);
      for (const line of formatCheckTotal(reports, cross)) console.log(line);
      // Edge API работает поверх тех же файлов (ADR-0024): его ответы сверяются со статикой версии
      // из манифеста R2, уже прочитанного выше.
      console.log(`\nПроверяю edge API https://${API_HOST}/…`);
      const manifest = reports.find(
        (r) => r.provider === "cloudflare",
      )?.manifest;
      const api = await checkApi({
        ...(manifest === undefined ? {} : { manifest }),
        log: (line) => console.log(`  ${line}`),
      });
      printApiCheck(api);
      // С --with-search — ещё поиск и сведения об иконке: так «Сверка хостов» каждый день видит и сбой
      // поискового сервиса (9–13 ноября 2026 он прошёл без писем). «Выкладка» флага не ставит.
      const searchFailed = withSearch ? await checkSearchAndIcon() : false;
      process.exit(
        reports.some(checkFailed) ||
          cross.length > 0 ||
          apiCheckFailed(api) ||
          searchFailed
          ? 1
          : 0,
      );
    }
    // Выгрузка и сверка начинаются со сборки: dist-cdn/ всегда от текущего data/ (без изменений — секунды).
    const report = await buildCdn(configs, {
      dataDir,
      outDir: distCdnDir,
      verifyFiles: sub !== "build",
      log: (line) => console.log(line),
    });
    console.log("");
    for (const r of report.sets) console.log(`${formatCdnReport(r)}\n`);
    console.log(formatCdnTable(report.sets));
    for (const line of formatCdnSummary(report)) console.log(line);
    const reportDir = join(reportsDir, "cdn");
    await mkdir(reportDir, { recursive: true });
    const htmlPath = join(reportDir, "index.html");
    await writeFile(htmlPath, renderCdnPage(report), "utf8");
    console.log(`Отчёт: ${htmlPath}`);
    if (sub === "build") process.exit(cdnStop(report) ? 1 : 0);
    const verify = sub === "verify";
    if (cdnStop(report)) {
      console.error(
        `Сборка остановлена — ${verify ? "сверка" : "выгрузка"} не начиналась.`,
      );
      process.exit(1);
    }
    // Ключи обоих хостов — до первого запроса: списки хранилищ без них не отдаются.
    const env = (name: string) => process.env[name] ?? "";
    const missing = [
      ...Object.values(R2_ENV),
      ...Object.values(BUNNY_ENV),
    ].filter((name) => env(name) === "");
    if (missing.length > 0) {
      console.error(
        `Нет ключей: ${missing.join(", ")}. Локально впишите их в .env (имена — в .env.example), в CI это секреты GitHub Actions. Без ключей не прочитать списки хранилищ, поэтому --dry-run и verify тоже их требуют.`,
      );
      process.exit(1);
    }
    const clients: Record<CdnProvider, StorageClient> = {
      cloudflare: r2Client({
        accountId: env(R2_ENV.accountId),
        accessKeyId: env(R2_ENV.accessKeyId),
        secretAccessKey: env(R2_ENV.secretAccessKey),
        bucket: R2_BUCKET,
      }),
      bunny: bunnyClient({
        zone: BUNNY_STORAGE_ZONE,
        password: env(BUNNY_ENV.password),
      }),
    };
    const hosts = CDN_HOSTS.map((h) => ({
      host: h.host,
      storage: h.storage,
      client: clients[h.provider],
      catalog: h.catalog,
    }));
    const names = hosts.map((h) => `${h.host} (${h.storage})`).join(", затем ");
    console.log(
      verify
        ? `\nСверка хостов: сравниваю хранилища со сборкой ${OUT_DIR}/, ничего не записываю…`
        : dryRun
          ? `\nТолько показ: сравниваю ${OUT_DIR}/ с хранилищами, ничего не записываю…`
          : `\nВыгружаю ${OUT_DIR}/: файлы версий — на ${names}; манифесты — в конце…`,
    );
    const upload = await uploadCdn({
      outDir: distCdnDir,
      hosts,
      dryRun: dryRun || verify,
      log: (line) => console.log(line),
    });
    console.log("");
    for (const h of upload.hosts) {
      console.log(formatHostTitle(h));
      const rows = hostRows(h);
      for (const r of rows) console.log(`${formatUploadReport(r)}\n`);
      if (rows.length > 0) console.log(formatUploadTable(rows));
      console.log("");
    }
    for (const line of formatUploadSummary(upload)) console.log(line);
    if (verify)
      for (const line of formatVerifyVerdict(upload)) console.log(line);
    const pagePath = join(reportDir, verify ? "verify.html" : "upload.html");
    await writeFile(
      pagePath,
      renderUploadPage(upload, verify ? "Сверка хостов" : "Выгрузка"),
      "utf8",
    );
    console.log(`Отчёт: ${pagePath}`);
    process.exit((verify ? verifyFailed(upload) : uploadStop(upload)) ? 1 : 0);
  } else if (command === "release") {
    const [sub, version, ...extra] = args;
    const first = flags.includes("--first");
    const verifyFlags = flags.some(
      (f) => f.startsWith("--wait=") || f.startsWith("--plan="),
    );
    if (
      (sub !== "bump" && sub !== "prepare" && sub !== "verify") ||
      extra.length > 0 ||
      (sub !== "bump" && version !== undefined) ||
      (sub !== "prepare" && first) ||
      (sub !== "verify" && verifyFlags) ||
      (sub === "verify" && planPath === undefined)
    ) {
      usageError(
        "pnpm release: нужна подкоманда bump [версия], prepare [--first] или verify --plan=… [--wait=N].",
      );
    }
    const reportDir = join(reportsDir, "release");
    await mkdir(reportDir, { recursive: true });
    if (sub === "bump") {
      const report = await bumpRelease({
        root,
        ...(version === undefined ? {} : { version }),
        date: new Date().toISOString().slice(0, 10),
      });
      console.log(
        `Выпуск ${report.version}${report.from === report.version ? "" : ` (было ${report.from})`}: хэш скрипта тега ${report.integrity}.`,
      );
      for (const file of report.changed) console.log(`Изменён ${file}`);
      for (const file of report.removed) {
        console.log(
          `Удалён ${file} — новый запишет pnpm starters --lock после публикации`,
        );
      }
      if (report.changed.length + report.removed.length === 0) {
        console.log("Без изменений.");
      }
      if (version !== undefined) {
        console.log(
          `Дальше: впишите в ${CHANGELOG_FILE} вместо TODO, что изменилось в ${report.version}, и проверьте выпуск — pnpm release prepare.`,
        );
      }
      process.exit(0);
    }
    const registry = registryClient();
    if (sub === "prepare") {
      const sha = process.env.GITHUB_SHA ?? "";
      console.log(
        `Готовлю выпуск в ${RELEASE_OUT_DIR}/ и сверяюсь с реестром npm — только чтение, ничего не публикую…`,
      );
      const report = await prepareRelease({
        root,
        outDir: join(root, RELEASE_OUT_DIR),
        registry,
        first,
        commit: /^[0-9a-f]{40}$/.test(sha) ? sha : null,
        log: (line) => console.log(line),
      });
      console.log("");
      for (const line of formatReleasePrepare(report)) console.log(line);
      const htmlPath = join(reportDir, "prepare.html");
      await writeFile(htmlPath, renderReleasePreparePage(report), "utf8");
      // Та же таблица в Markdown — её кладёт в сводку запуска workflow «Выпуск пакетов».
      await writeFile(
        join(reportDir, "prepare.md"),
        markdownReleasePrepare(report),
        "utf8",
      );
      console.log(`Отчёт: ${htmlPath}`);
      process.exit(releaseStop(report) ? 1 : 0);
    }
    const plan = await readReleasePlan(planPath as string);
    console.log(
      `Проверяю выпуск ${plan.version}: реестр npm, jsDelivr и чистый проект…`,
    );
    const report = await verifyRelease({
      root,
      plan,
      registry,
      waitMs: waitSeconds * 1000,
      log: (line) => console.log(line),
    });
    console.log("");
    for (const line of formatReleaseVerify(report)) console.log(line);
    const htmlPath = join(reportDir, "verify.html");
    await writeFile(htmlPath, renderReleaseVerifyPage(report), "utf8");
    await writeFile(
      join(reportDir, "verify.md"),
      markdownReleaseVerify(report),
      "utf8",
    );
    console.log(`Отчёт: ${htmlPath}`);
    process.exit(releaseVerifyFailed(report) ? 1 : 0);
  } else if (command === "packages") {
    const [sub, ...ids] = args;
    const allowNew = flags.includes("--new");
    const force = flags.includes("--force");
    const wait = flags.some(
      (f) => f.startsWith("--wait=") || f.startsWith("--plan="),
    );
    if (
      (sub !== "prepare" && sub !== "verify") ||
      (sub !== "prepare" && (allowNew || force)) ||
      (sub !== "verify" && wait)
    ) {
      usageError(
        "pnpm packages: нужна подкоманда prepare [id…] [--new] [--force] или verify [id…] [--wait=N] [--plan=…].",
      );
    }
    const chosen = pick(ids);
    const registry = registryClient();
    const reportDir = join(reportsDir, "npm");
    await mkdir(reportDir, { recursive: true });
    if (sub === "prepare") {
      console.log(
        `Готовлю пакеты npm в ${NPM_OUT_DIR}/ и сверяюсь с реестром — только чтение, ничего не публикую…`,
      );
      const report = await preparePackages(chosen, {
        dataDir,
        outDir: distNpmDir,
        registry,
        allowNew,
        force,
        keep: configs.map((c) => c.id),
        log: (line) => console.log(line),
      });
      console.log("");
      for (const r of report.packages) {
        console.log(`${formatPrepareReport(r, report.tag)}\n`);
      }
      console.log(formatPrepareTable(report));
      for (const line of formatPrepareSummary(report)) console.log(line);
      const htmlPath = join(reportDir, "index.html");
      await writeFile(htmlPath, renderPreparePage(report), "utf8");
      console.log(`Отчёт: ${htmlPath}`);
      process.exit(prepareStop(report) ? 1 : 0);
    }
    console.log("Проверяю пакеты в реестре npm…");
    const report = await verifyPackages(chosen, {
      dataDir,
      registry,
      expected: planPath === undefined ? undefined : await readPlan(planPath),
      waitMs: waitSeconds * 1000,
      log: (line) => console.log(line),
    });
    console.log("");
    for (const e of report.packages) {
      console.log(`${formatNpmVerifyEntry(e, report.tag)}\n`);
    }
    console.log(formatNpmVerifyTable(report));
    console.log(formatNpmVerdict(report));
    const htmlPath = join(reportDir, "verify.html");
    await writeFile(htmlPath, renderNpmVerifyPage(report), "utf8");
    console.log(`Отчёт: ${htmlPath}`);
    process.exit(npmVerifyFailed(report) ? 1 : 0);
  } else if (command === "api") {
    const [sub, ...rest] = args;
    if (
      (sub !== "build" &&
        sub !== "preview" &&
        sub !== "check" &&
        sub !== "bench") ||
      rest.length > 0 ||
      (sub !== "preview" && flags.some((f) => f.startsWith("--port="))) ||
      (sub !== "check" && expectBuild !== undefined) ||
      (sub !== "bench" && (benchBase !== undefined || benchBatchesMode)) ||
      (!benchBatchesMode && benchSeed !== undefined)
    ) {
      usageError(
        "pnpm api: нужна подкоманда build, preview [--port=N], check [--expect-build=…] или bench [--batches] [--base=…] [--seed=N].",
      );
    }
    if (sub === "build") {
      const report = await buildApi({ root, outDir: distApiDir });
      console.log(
        `Функция edge API: ${API_OUT_DIR}/${WORKER_FILE} — ${formatBytes(report.bytes)}, в gzip ${formatBytes(report.gzipBytes)}; сборка ${report.build}.`,
      );
      console.log(
        report.written.length === 0
          ? "Без изменений: файлы на диске те же."
          : `Записано: ${report.written.join(", ")}.`,
      );
      process.exit(0);
    }
    if (sub === "check") {
      console.log(
        `Проверяю edge API https://${API_HOST}/${expectBuild === undefined ? "" : `, жду сборку ${expectBuild}`}…`,
      );
      const report = await checkApi({
        ...(expectBuild === undefined ? {} : { expectBuild }),
        log: (line) => console.log(`  ${line}`),
      });
      printApiCheck(report);
      const searchFailed = await checkSearchAndIcon();
      process.exit(apiCheckFailed(report) || searchFailed ? 1 : 0);
    }
    if (sub === "bench" && benchBatchesMode) {
      // Без первой тысячи имён каждого набора: их показывает страница «5000 иконок» песочницы.
      const pools: Record<string, string[]> = {};
      for (const config of configs) {
        pools[config.id] = (await visibleNames(dataDir, config.id)).slice(
          MANY_PER_SET,
        );
      }
      const base = benchBase ?? `https://${API_HOST}`;
      const seed = benchSeed ?? randomInt(1, 1_000_000_000);
      console.log(
        `Замер скорости пачек: ${base}, по ${BATCH_SIZE} имён, случай ${seed}…`,
      );
      const transport = base.startsWith("https://")
        ? http2Transport(base)
        : fetchTransport(base);
      const report = await benchBatches({
        base,
        pools,
        seed,
        transport,
        log: (line) => console.log(line),
      }).finally(() => transport.close());
      console.log("");
      for (const line of formatBatchBench(report)) console.log(line);
      const reportDir = join(reportsDir, "api");
      await mkdir(reportDir, { recursive: true });
      const htmlPath = join(reportDir, "bench-batches.html");
      await writeFile(htmlPath, renderBatchBenchPage(report), "utf8");
      await writeFile(
        join(reportDir, "bench-batches.json"),
        `${JSON.stringify(report, null, 2)}\n`,
        "utf8",
      );
      console.log(`Отчёт: ${htmlPath}`);
      // Замер — отчёт: код 1, только если ответы не те или сеть подвела.
      process.exit(batchBenchFailed(report) ? 1 : 0);
    }
    if (sub === "bench") {
      const holdout = (await readQueries(queriesPath)).filter(
        (q) => q.split === "holdout",
      );
      const base = benchBase ?? `https://${API_HOST}`;
      console.log(
        `Замер скорости поиска: ${holdout.length} запросов контрольной части к ${base}/search…`,
      );
      const report = await benchSearch({
        base,
        queries: holdout,
        log: (line) => console.log(line),
      });
      console.log("");
      for (const line of formatBench(report)) console.log(line);
      const reportDir = join(reportsDir, "api");
      await mkdir(reportDir, { recursive: true });
      const htmlPath = join(reportDir, "bench.html");
      await writeFile(htmlPath, renderBenchPage(report), "utf8");
      console.log(`Отчёт: ${htmlPath}`);
      // Замер — отчёт: код 1 только при ошибках запросов; цель видна в итоге.
      process.exit(report.cold.some((s) => s.error) ? 1 : 0);
    }
    // Превью: раздача всегда от текущего data/ (без изменений — секунды), функция — свежая сборка.
    const cdn = await buildCdn(configs, { dataDir, outDir: distCdnDir });
    if (cdnStop(cdn)) {
      console.error(
        "Сборка раздачи остановлена — превью без данных не запустить: pnpm cdn build покажет почему.",
      );
      process.exit(1);
    }
    // Поиск в превью — Meilisearch с ключом только для чтения и Polza из .env (ADR-0049).
    const searchUrl = process.env[SEARCH_ENV.url]?.trim() ?? "";
    const searchKey =
      process.env[SEARCH_ENV.readKey]?.trim() ||
      process.env[SEARCH_ENV.adminKey]?.trim() ||
      "";
    const polzaKey = process.env.POLZA_API_KEY?.trim() ?? "";
    const preview = await startApiPreview({
      root,
      outDir: distApiDir,
      cdnDir: distCdnDir,
      port,
      ...(searchUrl !== "" && searchKey !== ""
        ? {
            search: {
              url: searchUrl,
              key: searchKey,
              dir: join(root, ".cache", "search", "preview-bucket"),
              ...(polzaKey === "" ? {} : { polzaKey }),
            },
          }
        : {}),
    });
    console.log(
      `Превью edge API: http://127.0.0.1:${preview.port}/ — сборка ${preview.build}, данные из dist-cdn/. Остановить — Ctrl+C.`,
    );
  } else if (command === "account") {
    const [sub, ...rest] = args;
    if (
      (sub !== "build" && sub !== "preview" && sub !== "check") ||
      rest.length > 0 ||
      (sub !== "preview" && flags.some((f) => f.startsWith("--port="))) ||
      (sub !== "check" &&
        (expectBuild !== undefined || benchBase !== undefined))
    ) {
      usageError(
        "pnpm account: нужна подкоманда build, preview [--port=N] или check [--expect-build=…] [--base=…].",
      );
    }
    if (sub === "build") {
      const report = await buildAccount({ root, outDir: distAccountDir });
      console.log(
        `Сервис аккаунтов: ${ACCOUNT_OUT_DIR}/${WORKER_FILE} — ${formatBytes(report.bytes)}, в gzip ${formatBytes(report.gzipBytes)}; сборка ${report.build}.`,
      );
      console.log(
        report.written.length === 0
          ? "Без изменений: файлы на диске те же."
          : `Записано: ${report.written.join(", ")}.`,
      );
      process.exit(0);
    }
    if (sub === "check") {
      const report = await checkAccount({
        ...(expectBuild === undefined ? {} : { expectBuild }),
        ...(benchBase === undefined ? {} : { base: benchBase }),
        log: (line) => console.log(`  ${line}`),
      });
      const lines = formatAccountCheck(report);
      for (const line of lines) console.log(line);
      const reportDir = join(reportsDir, "account");
      await mkdir(reportDir, { recursive: true });
      await writeFile(
        join(reportDir, "check.md"),
        `${lines.join("\n")}\n`,
        "utf8",
      );
      process.exit(accountCheckFailed(report) ? 1 : 0);
    }
    const preview = await startAccountPreview({
      root,
      outDir: distAccountDir,
      port,
      samples: true,
      // Письма недели для примера — из живого журнала выпусков; POST /__preview/digest — ещё раз.
      api: ACCOUNT_PREVIEW_API,
      log: (line) => console.log(line),
    });
    console.log(
      `Превью сервиса аккаунтов: ${preview.origin}/ — сборка ${preview.build}; база в памяти, письма — ${preview.origin}/__preview/mail (${preview.mail().length} для примера). Остановить — Ctrl+C.`,
    );
  } else if (command === "mcp") {
    const [sub, ...rest] = args;
    if (
      (sub !== "build" &&
        sub !== "preview" &&
        sub !== "picker" &&
        sub !== "check" &&
        sub !== "bench" &&
        sub !== "clients") ||
      rest.length > 0 ||
      (sub !== "clients" &&
        (clientsOnly !== undefined ||
          clientsModel !== undefined ||
          clientsLimits ||
          clientsKeep)) ||
      (sub !== "preview" &&
        sub !== "picker" &&
        flags.some((f) => f.startsWith("--port="))) ||
      (sub !== "check" && expectBuild !== undefined) ||
      (sub !== "check" &&
        sub !== "bench" &&
        sub !== "picker" &&
        benchBase !== undefined) ||
      (sub !== "picker" && (checkBrowsers || browserName !== undefined)) ||
      (sub === "picker" && !checkBrowsers && benchBase !== undefined)
    ) {
      usageError(
        "pnpm mcp: нужна подкоманда build, preview [--port=N], picker [--port=N] или picker --check [--browser=…] [--base=…], check [--expect-build=…] [--base=…], bench [--base=…] или clients [--only=1,2…] [--model=…] [--limits] [--keep].",
      );
    }
    if (sub === "build") {
      const report = await buildMcp({ root, outDir: distMcpDir });
      console.log(
        `MCP-сервер: ${MCP_OUT_DIR}/${WORKER_FILE} — ${formatBytes(report.bytes)}, в gzip ${formatBytes(report.gzipBytes)}; resvg.wasm — ${formatBytes(report.wasmBytes)}; сетка выбора ${report.picker.version} — ${formatBytes(report.picker.bytes)}, в gzip ${formatBytes(report.picker.gzipBytes)}; сборка ${report.build}.`,
      );
      console.log(
        report.written.length === 0
          ? "Без изменений: файлы на диске те же."
          : `Записано: ${report.written.join(", ")}.`,
      );
      process.exit(0);
    }
    const reportDir = join(reportsDir, "mcp");
    if (sub === "clients") {
      // Проверка MCP в Claude Code (шаг 12 фазы 4): каждый сценарий — свежий claude -p в чистой папке
      // вне репозитория, только с нашим сервером; --limits — ещё и лимиты глазами ассистента.
      const only = clientsOnly;
      const scenarios =
        only === undefined
          ? clientsLimits
            ? []
            : CLIENT_SCENARIOS
          : CLIENT_SCENARIOS.filter((x) => only.includes(x.id));
      const model = clientsModel ?? CLIENTS_MODEL;
      console.log(
        `Проверка MCP в Claude Code: сценариев — ${scenarios.length}, модель ${model}${clientsLimits ? ", затем лимиты" : ""}…`,
      );
      const report = await runClients({
        root,
        dataDir,
        scenarios,
        model,
        reportDir,
        keep: clientsKeep,
        log: (line) => console.log(`  ${line}`),
      });
      const limits = clientsLimits
        ? await checkLimits({ model, log: (line) => console.log(`  ${line}`) })
        : undefined;
      if (scenarios.length > 0) {
        for (const line of formatClients(report)) console.log(line);
      }
      if (limits !== undefined) {
        for (const [title, v] of [
          ["Счётчик", limits.verdicts.trip],
          ["Ассистент", limits.verdicts.assistant],
          ["После паузы", limits.verdicts.recovery],
        ] as const) {
          console.log(
            `${title}: ${v.ok === true ? "да" : v.ok === false ? "НЕТ" : "—"} — ${v.note}`,
          );
        }
      }
      await mkdir(reportDir, { recursive: true });
      await writeFile(
        join(reportDir, "clients.json"),
        `${JSON.stringify({ ...report, limits }, null, 2)}\n`,
        "utf8",
      );
      const mdPath = join(reportDir, "clients.md");
      await writeFile(mdPath, markdownClients(report, limits), "utf8");
      console.log(`Отчёт: ${mdPath}`);
      const limitsFailed =
        limits !== undefined &&
        Object.values(limits.verdicts).some((v) => v.ok === false);
      process.exit(clientsFailed(report) || limitsFailed ? 1 : 0);
    }
    if (sub === "check") {
      const base = benchBase ?? MCP_ORIGIN;
      console.log(
        `Проверяю MCP-сервер ${base}${expectBuild === undefined ? "" : `, жду сборку ${expectBuild}`}…`,
      );
      const report = await checkMcp({
        base,
        ...(expectBuild === undefined ? {} : { expectBuild }),
        log: (line) => console.log(`  ${line}`),
      });
      for (const line of formatMcpCheck(report)) console.log(line);
      await mkdir(reportDir, { recursive: true });
      const htmlPath = join(reportDir, "check.html");
      await writeFile(htmlPath, renderMcpCheckPage(report), "utf8");
      await writeFile(
        join(reportDir, "check.md"),
        renderMcpCheckMarkdown(report),
        "utf8",
      );
      console.log(`Отчёт: ${htmlPath}`);
      process.exit(mcpCheckFailed(report) ? 1 : 0);
    }
    if (sub === "bench") {
      const holdout = (await readQueries(queriesPath)).filter(
        (q) => q.split === "holdout",
      );
      const base = benchBase ?? MCP_ORIGIN;
      console.log(
        `Замер MCP-сервера ${base}: ${holdout.length} поисков контрольной части, половина с картинкой…`,
      );
      const report = await benchMcp({
        base,
        queries: holdout.map((q) => q.query),
        log: (line) => console.log(`  ${line}`),
      });
      for (const line of formatMcpBench(report)) console.log(line);
      await mkdir(reportDir, { recursive: true });
      await writeFile(
        join(reportDir, "bench.json"),
        `${JSON.stringify(report, null, 2)}
`,
        "utf8",
      );
      process.exit(report.passes.some((x) => x.errors.length > 0) ? 1 : 0);
    }
    if (sub === "picker" && checkBrowsers) {
      // Проверка сетки выбора в браузерах (шаг 11 фазы 4): сборка этой ветки на данных data/ или, с
      // --base, страница и ответы живого MCP-сервера.
      const live =
        benchBase === undefined ? undefined : await liveScenarios(benchBase);
      const scenarios =
        live?.scenarios ??
        (await pickerScenarios({
          configs,
          dataDir,
          install: (await readUsage(root)).install,
        }));
      const browsers = browserName === undefined ? BROWSERS : [browserName];
      console.log(
        `Проверяю сетку выбора в чате${live === undefined ? " этой ветки" : ` живого ${benchBase}, страница ${live.page.version}`} в ${browsers.map((b) => BROWSER_TITLES[b]).join(", ")}…`,
      );
      const results = await checkPicker({
        root,
        scenarios,
        browsers,
        ...(live === undefined ? {} : { page: live.page }),
        log: (line) => console.log(`  ${line}`),
      });
      for (const line of formatPickerCheck(results)) console.log(line);
      await mkdir(reportDir, { recursive: true });
      const htmlPath = join(reportDir, "picker.html");
      await writeFile(
        htmlPath,
        renderPickerCheckPage(
          results,
          live === undefined
            ? "Сборка этой ветки, данные — сценарии из data/"
            : `Живой ${benchBase}, страница ${live.page.version}`,
        ),
        "utf8",
      );
      await writeFile(
        join(reportDir, "picker.md"),
        markdownPickerCheck(results),
        "utf8",
      );
      console.log(`Отчёт: ${htmlPath}`);
      process.exit(pickerCheckFailed(results) ? 1 : 0);
    } else if (sub === "picker") {
      // Сетка выбора в чате (шаг 11 фазы 4): страница-хост со сценариями из data/, без сервера и сети.
      const scenarios = await pickerScenarios({
        configs,
        dataDir,
        install: (await readUsage(root)).install,
      });
      const host = await startPickerHost({
        root,
        port: flags.some((f) => f.startsWith("--port=")) ? port : PICKER_PORT,
        scenarios,
      });
      console.log(
        `Сетка выбора в чате: http://127.0.0.1:${host.port}/ — сборка ${host.build.version}, ${formatBytes(host.build.bytes)}, в gzip ${formatBytes(host.build.gzipBytes)}; сценариев — ${scenarios.length}. Остановить — Ctrl+C.`,
      );
      const stopPicker = () => {
        host.close().then(() => process.exit(0));
      };
      process.once("SIGINT", stopPicker);
      process.once("SIGTERM", stopPicker);
    } else {
      // Превью: раздача — от текущего data/, функция — свежая сборка, поиск — из .env.
      const cdn = await buildCdn(configs, { dataDir, outDir: distCdnDir });
      if (cdnStop(cdn)) {
        console.error(
          "Сборка раздачи остановлена — превью без данных не запустить: pnpm cdn build покажет почему.",
        );
        process.exit(1);
      }
      const searchUrl = process.env[SEARCH_ENV.url]?.trim() ?? "";
      const searchKey =
        process.env[SEARCH_ENV.readKey]?.trim() ||
        process.env[SEARCH_ENV.adminKey]?.trim() ||
        "";
      const polzaKey = process.env.POLZA_API_KEY?.trim() ?? "";
      const preview = await startMcpPreview({
        root,
        outDir: distMcpDir,
        cdnDir: distCdnDir,
        port,
        ...(searchUrl !== "" && searchKey !== ""
          ? {
              search: {
                url: searchUrl,
                key: searchKey,
                dir: join(root, ".cache", "search", "preview-bucket"),
                ...(polzaKey === "" ? {} : { polzaKey }),
              },
            }
          : {}),
      });
      console.log(
        `Превью MCP-сервера: http://127.0.0.1:${preview.port}/mcp — сборка ${preview.build}, данные из dist-cdn/${searchUrl === "" ? ", без поиска (нет ключей в .env)" : ""}. Остановить — Ctrl+C.`,
      );
      const stopPreview = () => {
        preview.close().then(() => process.exit(0));
      };
      process.once("SIGINT", stopPreview);
      process.once("SIGTERM", stopPreview);
    }
  } else if (command === "icon") {
    if (args.length !== 1 || args[0] !== "build") {
      usageError("pnpm icon: нужна подкоманда build.");
    }
    const report = await buildIconScript(root);
    console.log(
      `Скрипт тега: ${SCRIPT_FILE} — ${formatBytes(report.bytes)}, в gzip ${formatBytes(report.gzipBytes)}.`,
    );
    console.log(
      report.written ? "Записан." : "Без изменений: файл на диске тот же.",
    );
    process.exit(0);
  } else if (command === "analytics") {
    if (args.length > 0)
      usageError("pnpm analytics принимает только флаги --weeks=N и --base=….");
    // Ключ — только из окружения (команда подхватывает .env); в вывод он не попадает. В CI отчёта нет:
    // логи открыты, а в отчёте — тексты запросов людей (ADR-0043). Базу читает функция edge API: ключ D1
    // Cloudflare видел бы и базу аккаунтов (ADR-0055).
    const key = process.env.ANALYTICS_REPORT_KEY?.trim() ?? "";
    if (key === "") {
      console.error(
        "Нет ключа ANALYTICS_REPORT_KEY. Впишите в .env тот же ключ, что в секрете окружения GitHub api (ADR-0055).",
      );
      process.exit(1);
    }
    const report = await buildReport(
      apiReader({ key, ...(analyticsBase ? { base: analyticsBase } : {}) }),
      Date.now(),
      analyticsWeeks,
    );
    for (const line of formatAnalytics(report)) console.log(line);
    const reportDir = join(reportsDir, "analytics");
    await mkdir(reportDir, { recursive: true });
    const htmlPath = join(reportDir, "index.html");
    await writeFile(htmlPath, renderAnalyticsPage(report), "utf8");
    console.log(`Отчёт: ${htmlPath}`);
    process.exit(0);
  } else {
    usageError(
      command ? `Неизвестная команда «${command}».` : "Нужна команда.",
    );
  }
} catch (e) {
  console.error(`Ошибка: ${(e as Error).message}`);
  process.exit(1);
}

/**
 * Папка .next — с чистого листа, кроме квитанций повтора напоминания Next.js об обновлении. Под
 * ИИ-ассистентом next build с известной уязвимостью в версии останавливается и просит повторить команду;
 * повтор в течение 5 минут проходит по квитанции в .next/cache/next-agentic-upgrade-retries (Next.js 16.4).
 * Без переноса чистка её удаляла, и проверка сайта не проходила никогда. В CI ассистента нет — квитанций
 * тоже.
 */
async function cleanNextDir(dir: string): Promise<void> {
  const retries = join(dir, ".next", "cache", "next-agentic-upgrade-retries");
  const kept = await readdir(retries).then(
    (names) =>
      Promise.all(
        names
          .filter((name) => name.endsWith(".json"))
          .map(async (name) => ({
            name,
            data: await readFile(join(retries, name)),
          })),
      ),
    () => [],
  );
  await rm(join(dir, ".next"), { recursive: true, force: true });
  if (kept.length === 0) return;
  await mkdir(retries, { recursive: true });
  for (const { name, data } of kept) await writeFile(join(retries, name), data);
}
