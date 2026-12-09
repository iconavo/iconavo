import { describe, expect, it } from "vitest";
import { fail, pass } from "../sandbox/verdict.js";
import type { SiteResult } from "./check.js";
import {
  formatSiteCheck,
  markdownSiteCheck,
  renderSiteCheckPage,
} from "./check-report.js";

const CANARY = "Контрольный запуск: каждая подложенная поломка замечена";
const STATIC =
  "Страницы собраны заранее (статические); страницы иконок — по первому запросу и из кэша";

/** Запуск задачи canary в CI: проверены обход по HTTP и контрольный запуск, остального нет. */
const canaryRun: SiteResult[] = [
  {
    browser: "chrome",
    verdicts: { static: pass("все"), canary: pass("замечены все") },
    shots: [],
  },
];

describe("отчёт проверки сайта", () => {
  it("с выбором шагов — только проверенные строки, флаги — в заголовке сводки", () => {
    const md = markdownSiteCheck(canaryRun, "--only=canary");
    expect(md).toContain("### Сайт (pnpm site --check --only=canary)");
    expect(md).toContain(`| ${CANARY} | да |`);
    expect(md).toContain(`| ${STATIC} | да |`);
    // Строки шагов, которые этот запуск не проверял, — не «—», а нет совсем.
    expect(md).not.toContain("Панель иконки");
    expect(md).not.toContain("| — |");
    expect(formatSiteCheck(canaryRun).join("\n")).not.toContain(
      "Панель иконки",
    );
    const html = renderSiteCheckPage(canaryRun);
    expect(html).toContain(CANARY);
    expect(html).not.toContain('<span class="note">не проверялось</span>');
    expect(html).not.toContain("Панель иконки");
  });

  it("без флагов — прежний заголовок", () => {
    expect(markdownSiteCheck(canaryRun)).toContain(
      "### Сайт (pnpm site --check)\n",
    );
  });

  it("сбой браузера — все строки со «сбой», «НЕТ» — в списке «Не так»", () => {
    const broken: SiteResult[] = [
      {
        browser: "webkit",
        failure: "WebKit не запустился",
        verdicts: {},
        shots: [],
      },
      {
        browser: "chrome",
        verdicts: { canary: fail("проверка слепая: не замечено — style") },
        shots: [],
      },
    ];
    const md = markdownSiteCheck(broken, "--only=canary");
    expect(md).toContain("Панель иконки");
    expect(md).toContain(`| ${CANARY} | сбой | НЕТ |`);
    expect(md).toContain(
      `- Chrome — ${CANARY}: проверка слепая: не замечено — style`,
    );
    expect(md).toContain("Итог: есть проблемы.");
  });
});
