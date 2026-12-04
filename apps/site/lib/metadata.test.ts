import { describe, expect, it, vi } from "vitest";
import { homeMetadata } from "./catalog-view";
import { homeSubtitle } from "./format";
import { DICTIONARIES, LANGS } from "./i18n";
import { siteMetadata } from "./metadata";

// Каталог без сети: два набора, 2 + 3 иконки.
vi.mock("./catalog", async (original) => ({
  ...(await original<typeof import("./catalog")>()),
  getSets: async () => ({ a: { total: 2 }, b: { total: 3 } }),
}));

describe("описание страниц для программ называет Iconavo (проверка бренда Google)", () => {
  it.each(LANGS)("%s: название приложения и описание по умолчанию", (lang) => {
    const meta = siteMetadata(lang);
    expect(meta.applicationName).toBe("Iconavo");
    expect(meta.description).toBe(DICTIONARIES[lang].description);
    expect(meta.description).toMatch(/^Iconavo /);
    expect(meta.description).toContain("SVG, PNG");
  });

  it.each(LANGS)(
    "%s: описание главной — её подзаголовок с числами каталога",
    async (lang) => {
      const meta = await homeMetadata(lang);
      expect(meta.description).toBe(
        homeSubtitle(lang, DICTIONARIES[lang].homeSubtitle, 5, 2),
      );
      expect(meta.description).toMatch(/^Iconavo /);
    },
  );
});
