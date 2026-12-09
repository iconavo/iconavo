// Фильтры запуска workflow и код, который они выкладывают (ревизия фазы 5, Р-9 и Р-10). Сборка edge API
// и MCP-сервера берёт файлы конвейера: правка любого из них должна запускать выкладку. Проверка «main
// ушёл вперёд» смотрит ровно на то, что запускает workflow: иначе живой запуск становится показом, а
// нового запуска нет.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, posix } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { SITE_STEPS } from "./site/check.js";
import { pickSteps } from "./site/steps.js";
import { parsePart } from "./visual/part.js";

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const SRC = "packages/pipeline/src";

/** `import … from "./x.js"` и `export … from`: есть ли `type`, что импортируется, откуда. */
const IMPORT =
  /(?:^|\n)\s*(?:import|export)\s+(type\s+)?([^;]*?)\s+from\s+"(\.{1,2}\/[^"]+)"/g;

/** В импорте есть значения, а не только типы: `x`, `* as x`, `{ type A, b }`. */
function hasValues(clause: string): boolean {
  const braces = clause.match(/\{([^}]*)\}/);
  if (braces === null) return true;
  const rest = clause
    .replace(/\{[^}]*\}/, "")
    .replace(",", "")
    .trim();
  const names = (braces[1] ?? "")
    .split(",")
    .map((name) => name.trim())
    .filter((name) => name !== "");
  return rest !== "" || names.some((name) => !name.startsWith("type "));
}

/** Файлы конвейера, которые сборка берёт при выполнении, — без импортов только типов. */
function runtimeFiles(entry: string): string[] {
  const seen = new Set<string>();
  const visit = (file: string) => {
    if (seen.has(file)) return;
    seen.add(file);
    for (const [, typeOnly, clause = "", spec = ""] of readFileSync(
      join(ROOT, file),
      "utf8",
    ).matchAll(IMPORT)) {
      if (typeOnly !== undefined || !hasValues(clause)) continue;
      const next = posix
        .join(posix.dirname(file), spec)
        .replace(/\.js$/, ".ts");
      if (next.startsWith(`${SRC}/`) && existsSync(join(ROOT, next))) {
        visit(next);
      }
    }
  };
  visit(entry);
  return [...seen].sort();
}

const workflow = (name: string) =>
  readFileSync(join(ROOT, ".github", "workflows", name), "utf8");

/** Пути запуска по push в main — список `paths:` под `push:`. */
function pushPaths(text: string): string[] {
  const lines = text.split("\n");
  const paths: string[] = [];
  for (const line of lines.slice(lines.indexOf("  push:") + 1)) {
    if (/^ {0,2}\S/.test(line)) break;
    const m = line.match(/^ {6}- "([^"]+)"$/);
    if (m?.[1] !== undefined) paths.push(m[1]);
  }
  return paths;
}

/** Пути проверки «main ушёл вперёд» — `git diff --quiet origin/main HEAD -- …`. */
function livePaths(text: string): string[] {
  const m = text.match(/git diff --quiet origin\/main HEAD -- ([^;\n]+);/);
  return m?.[1] === undefined ? [] : m[1].trim().split(/\s+/);
}

/** Файл задан путём: тот же файл, `папка/**` у push или `папка/` у git diff. */
const covers = (paths: readonly string[], file: string) =>
  paths.some(
    (p) =>
      p === file ||
      (p.endsWith("/**") && file.startsWith(p.slice(0, -2))) ||
      (p.endsWith("/") && file.startsWith(p)),
  );

describe("фильтры запуска workflow", () => {
  it.each([
    ["api.yml", `${SRC}/api/build.ts`],
    ["mcp.yml", `${SRC}/mcp/build.ts`],
    ["account.yml", `${SRC}/account/build.ts`],
  ])(
    "%s запускается от каждого файла конвейера, который берёт сборка",
    (name, entry) => {
      const text = workflow(name);
      const files = runtimeFiles(entry);
      // Разбор не слепой: сборка тянет и сам конфиг, и общие помощники.
      expect(files).toContain(`${SRC}/api/config.ts`);
      expect(files).toContain(`${SRC}/meili/config.ts`);
      expect(
        files.filter((f) => !covers(pushPaths(text), f)),
        "нет в paths у push",
      ).toEqual([]);
      expect(
        files.filter((f) => !covers(livePaths(text), f)),
        "нет в проверке «main ушёл вперёд»",
      ).toEqual([]);
    },
  );

  it.each(["api.yml", "mcp.yml", "account.yml", "publish.yml", "site.yml"])(
    "%s: «main ушёл вперёд» смотрит ровно на то, что запускает workflow",
    (name) => {
      const text = workflow(name);
      const push = pushPaths(text);
      expect(push.length).toBeGreaterThan(2);
      expect([...livePaths(text)].sort()).toEqual(
        push.map((p) => p.replace(/\*\*$/, "")).sort(),
      );
    },
  );
});

/** Задачи workflow: имя и текст — от строки «  имя:» под `jobs:` до следующей задачи. */
function jobsOf(text: string): { id: string; text: string }[] {
  const body = text.slice(text.indexOf("\njobs:\n") + "\njobs:\n".length);
  const out: { id: string; text: string }[] = [];
  for (const part of body.split(/\n(?= {2}[a-z0-9_-]+:\n)/)) {
    const m = part.match(/^ {2}([a-z0-9_-]+):\n/);
    if (m?.[1] !== undefined) out.push({ id: m[1], text: part });
  }
  return out;
}

const WORKFLOWS = readdirSync(join(ROOT, ".github", "workflows")).filter((f) =>
  f.endsWith(".yml"),
);

/** Свои действия `.github/actions/{имя}/action.yml` — в них те же правила, что у workflow. */
const ACTIONS = readdirSync(join(ROOT, ".github", "actions"), {
  withFileTypes: true,
})
  .filter((d) => d.isDirectory())
  .map((d) => `.github/actions/${d.name}/action.yml`);

describe("укрепление CI (ревизия фазы 5, Б-2, Б-3)", () => {
  it("сторонние действия — по хэшу коммита с тегом выпуска в комментарии; действия GitHub — по тегу", () => {
    const loose: string[] = [];
    let third = 0;
    const files = [
      ...WORKFLOWS.map((name) => ({ name, text: workflow(name) })),
      ...ACTIONS.map((name) => ({
        name,
        text: readFileSync(join(ROOT, name), "utf8"),
      })),
    ];
    // Разбор не слепой: своё действие браузера есть, и в нём — actions/cache.
    expect(ACTIONS).toContain(".github/actions/browser/action.yml");
    for (const { name, text } of files) {
      for (const m of text.matchAll(/^\s*-?\s*uses:\s*(\S+)(.*)$/gm)) {
        const ref = m[1] ?? "";
        const rest = m[2] ?? "";
        if (ref.startsWith("actions/") || ref.startsWith("./")) continue;
        third++;
        if (!/@[0-9a-f]{40}$/.test(ref) || !/^ # v\d+\.\d+\.\d+$/.test(rest)) {
          loose.push(`${name}: ${ref}${rest}`);
        }
      }
    }
    // Разбор не слепой: pnpm/action-setup есть почти в каждом workflow.
    expect(third).toBeGreaterThan(10);
    expect(loose).toEqual([]);
  });

  it("ключи записи раздачи — только у задач в окружении cdn (только main)", () => {
    const WRITE =
      /secrets\.(R2_ACCESS_KEY_ID|R2_SECRET_ACCESS_KEY|BUNNY_STORAGE_PASSWORD)\b/;
    const jobs: string[] = [];
    const bare: string[] = [];
    for (const name of WORKFLOWS) {
      for (const job of jobsOf(workflow(name))) {
        if (!WRITE.test(job.text)) continue;
        jobs.push(`${name}: ${job.id}`);
        if (!/^ {4}environment: cdn$/m.test(job.text)) {
          bare.push(`${name}: ${job.id}`);
        }
      }
    }
    expect(jobs.sort()).toEqual(["deploy.yml: upload", "verify.yml: verify"]);
    expect(bare).toEqual([]);
  });

  it("ключи сервиса аккаунтов — только у его выкладки в окружении account (шаг 3 фазы 5)", () => {
    const AUTH =
      /secrets\.(BETTER_AUTH_SECRET|GOOGLE_CLIENT_SECRET|TURNSTILE_SECRET_KEY|ACCOUNT_ALLOWLIST)\b/;
    const jobs: string[] = [];
    for (const name of WORKFLOWS) {
      for (const job of jobsOf(workflow(name))) {
        if (!AUTH.test(job.text)) continue;
        jobs.push(`${name}: ${job.id}`);
        expect(job.text, `${name}: ${job.id}`).toMatch(
          /^ {4}environment: account$/m,
        );
        // Ключи видит только curl: ни checkout, ни установки в задаче нет.
        expect(job.text).not.toMatch(/actions\/checkout|pnpm install/);
      }
    }
    expect(jobs).toEqual(["account.yml: deploy"]);
  });
});

describe("публикация пакетов данных (ревизия фазы 5, А-3)", () => {
  it("реестр сверяется с тегом, каким его видел план, а не с основой плана", () => {
    const text = workflow("publish.yml");
    expect(text).toContain('(.tagged // "-")');
    expect(text).toContain('if [ "$current" != "$tagged" ]; then');
    expect(text).not.toContain("(.base //");
  });
});

describe("браузерные задачи CI (ускорение, 9 декабря 2026, ADR-0035)", () => {
  const ci = jobsOf(workflow("ci.yml"));
  const job = (id: string) => {
    const found = ci.find((j) => j.id === id);
    if (found === undefined) throw new Error(`в ci.yml нет задачи ${id}`);
    return found.text;
  };
  const BROWSER_ACTION = "uses: ./.github/actions/browser";
  /** Выражение GitHub Actions `${{ … }}` — текстом. */
  const expr = (body: string) => `\${{ ${body} }}`;

  it("каждая задача с браузером входит в обязательный итог browsers, и её итог проверяется", () => {
    const withBrowser = ci
      .filter((j) => j.text.includes(BROWSER_ACTION))
      .map((j) => j.id);
    // Разбор не слепой: все пять браузерных задач.
    expect(withBrowser.sort()).toEqual([
      "browser",
      "canary",
      "site",
      "starters",
      "visual",
    ]);
    const browsers = job("browsers");
    const needs = browsers.match(/^ {4}needs: \[([^\]]+)\]$/m)?.[1];
    expect(needs?.split(/,\s*/).sort()).toEqual(withBrowser);
    for (const id of withBrowser) {
      const env = browsers.match(
        new RegExp(
          `^ {10}([A-Z_]+): \\$\\{\\{ needs\\.${id}\\.result \\}\\}$`,
          "m",
        ),
      )?.[1];
      expect(env, `итог задачи ${id}`).toBeDefined();
      expect(browsers).toContain(`test "$${env}" = success`);
    }
  });

  it("браузер ставит только общее действие с кэшем: своих playwright install в ci.yml нет", () => {
    expect(workflow("ci.yml")).not.toMatch(/playwright install/);
    const action = readFileSync(
      join(ROOT, ".github", "actions", "browser", "action.yml"),
      "utf8",
    );
    expect(action).toContain("actions/cache/restore@");
    expect(action).toContain("actions/cache/save@");
    expect(action).toMatch(/sudo timeout .* install-deps "\$BROWSER"/);
  });

  it("проверка сайта и её контрольный запуск вместе — все шаги, каждый ровно раз", () => {
    const flag = (id: string, name: string) =>
      job(id)
        .match(new RegExp(`pnpm site --check [^\\n]*--${name}=([a-z,]+)`))?.[1]
        ?.split(",");
    const site = pickSteps(undefined, flag("site", "skip")) ?? [];
    const canary = pickSteps(flag("canary", "only")) ?? [];
    expect(canary).toEqual(["canary"]);
    expect([...site, ...canary].sort()).toEqual([...SITE_STEPS].sort());
    expect(site.filter((step) => canary.includes(step))).toEqual([]);
  });

  it("части сравнения иконок у каждого браузера — ровно 1…n", () => {
    const parts = new Map<string, string[]>();
    const add = (browser: string, part: string) =>
      parts.set(browser, [...(parts.get(browser) ?? []), part]);
    const browser = job("browser");
    expect(browser).toContain(`VISUAL_PART: ${expr("matrix.visual || '1/1'")}`);
    expect(browser).toContain(
      'pnpm visual --browser="$BROWSER" --part="$VISUAL_PART"',
    );
    const listed = browser.match(/^ {8}browser: \[([^\]]+)\]$/m)?.[1];
    const explicit = new Map(
      [...browser.matchAll(/- browser: ([a-z]+)\n\s+visual: (\S+)/g)].map(
        (m) => [m[1] ?? "", m[2] ?? ""],
      ),
    );
    for (const name of listed?.split(/,\s*/) ?? []) {
      add(name, explicit.get(name) ?? "1/1");
    }
    const visual = job("visual");
    expect(visual).toContain(`VISUAL_PART: ${expr("matrix.part")}`);
    expect(visual).toContain(
      'pnpm visual --browser="$BROWSER" --part="$VISUAL_PART"',
    );
    for (const m of visual.matchAll(/- browser: ([a-z]+)\n\s+part: (\S+)/g)) {
      add(m[1] ?? "", m[2] ?? "");
    }
    // Разбор не слепой: у Chrome — две половины, у Firefox и WebKit — всё сравнение.
    expect(Object.fromEntries(parts)).toEqual({
      chrome: ["1/2", "2/2"],
      firefox: ["1/1"],
      webkit: ["1/1"],
    });
    for (const [name, list] of parts) {
      const parsed = list.map(parsePart);
      const count = parsed[0]?.count ?? 0;
      expect(
        parsed.map((p) => p?.count),
        `${name}: одно n у всех частей`,
      ).toEqual(list.map(() => count));
      expect(parsed.map((p) => p?.index).sort(), name).toEqual(
        Array.from({ length: count }, (_, i) => i + 1),
      );
    }
  });
});
