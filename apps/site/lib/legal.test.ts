import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { LEGAL_SLUGS, legalPage, parseLegal } from "./legal";

const root = join(import.meta.dirname, "..", "..", "..");

describe("страницы «Privacy» и «Terms of Use» (PR 6б)", () => {
  it.each(LEGAL_SLUGS)(
    "%s: оба языка разбираются и совпадают по устройству",
    (slug) => {
      const en = legalPage(slug, "en", root);
      const ru = legalPage(slug, "ru", root);
      for (const page of [en, ru]) {
        expect(page.title).not.toBe("");
        expect(page.headings.length).toBeGreaterThan(3);
        const text = JSON.stringify(page.blocks);
        expect(text).toContain("Konstantin Yanakhmetov");
        expect(text).toContain("support@iconavo.dev");
      }
      // Разделы и подразделы — одни и те же по порядку: версии не разойдутся при правке одной из них.
      expect(ru.headings.map((h) => h.depth)).toEqual(
        en.headings.map((h) => h.depth),
      );
      expect(ru.blocks.map((b) => b.type)).toEqual(
        en.blocks.map((b) => b.type),
      );
      // Дата обновления — одна: числа строки совпадают («30 November 2026» и «30 ноября 2026»).
      expect(ru.updated.match(/\d+/g)).toEqual(en.updated.match(/\d+/g));
      expect(en.updated).toMatch(/^Last updated: \d{1,2} [A-Z][a-z]+ \d{4}$/);
    },
  );

  it("якоря заголовков — по GitHub, оглавление из «##» и «###»", () => {
    const page = parseLegal(
      "# Title\n\nUpdated\n\n## Who we are\n\nText.\n\n### Details\n\nMore.\n",
      "privacy",
      "en",
    );
    expect(page.title).toBe("Title");
    expect(page.updated).toBe("Updated");
    expect(page.headings).toEqual([
      { depth: 2, id: "who-we-are", text: "Who we are" },
      { depth: 3, id: "details", text: "Details" },
    ]);
  });

  it.each([
    ["нет заголовка", "Text\n", "первая строка — заголовок"],
    ["нет даты", "# Title\n\n## Part\n", "абзац с датой"],
    ["второй «#»", "# Title\n\nDate\n\n# Again\n", "второй заголовок"],
    ["не https", "# T\n\nD\n\n[a](http://a.b)\n", "можно https"],
    ["нет якоря", "# T\n\nD\n\n[a](#nope)\n", "такого заголовка"],
    ["русская ссылка", "# T\n\nD\n\n[a](/ru/terms)\n", "на английскую"],
    ["разметка", "# T\n\nD\n\n*a*\n", "только **жирный**"],
  ])("остановка сборки: %s", (_, text, message) => {
    expect(() => parseLegal(text, "terms", "en")).toThrow(message);
  });

  it("со страницы на русском — ссылки на русские страницы, документация — английская", () => {
    expect(() =>
      parseLegal("# T\n\nD\n\n[a](/licenses)\n", "terms", "ru"),
    ).toThrow("на русскую страницу");
    const page = parseLegal(
      "# T\n\nD\n\n[a](/ru/licenses), [b](/docs), [c](mailto:support@iconavo.dev)\n",
      "terms",
      "ru",
    );
    expect(page.blocks).toHaveLength(1);
  });
});
