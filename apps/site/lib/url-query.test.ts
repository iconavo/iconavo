import { describe, expect, it } from "vitest";
import { keepsPanelMarker, panelStep } from "./url-query";

const q = (text: string) => new URLSearchParams(text);

describe("пометка панели при замене записи истории (ревизия фазы 5, С-5)", () => {
  it("сменилась только иконка панели — пометка остаётся: закрытие уходит назад", () => {
    expect(keepsPanelMarker(q("icon=lucide:a"), q("icon=lucide:b"))).toBe(true);
    expect(
      keepsPanelMarker(q("page=2&icon=lucide:a"), q("icon=lucide:b&page=2")),
    ).toBe(true);
  });

  it("набрали поиск по набору или сменили фильтр при открытой панели — пометки нет", () => {
    expect(
      keepsPanelMarker(q("icon=lucide:a"), q("icon=lucide:a&q=home")),
    ).toBe(false);
    expect(
      keepsPanelMarker(q("icon=lucide:a&style=fill"), q("icon=lucide:a")),
    ).toBe(false);
  });
});

describe("шаг истории только про панель (8 декабря 2026)", () => {
  it("та же страница и те же параметры, панель открылась, закрылась или сменила иконку — да", () => {
    expect(panelStep("/lucide", "/lucide?icon=lucide:house")).toBe(true);
    expect(panelStep("/lucide?icon=lucide:house", "/lucide")).toBe(true);
    expect(
      panelStep(
        "/search?q=home&icon=lucide:house&set=lucide,ph",
        "/search?set=lucide,ph&q=home",
      ),
    ).toBe(true);
    expect(panelStep("/lucide?icon=lucide:a", "/lucide?icon=lucide:b")).toBe(
      true,
    );
  });

  it("другая страница, другие параметры или панель та же — нет: прокрутку восстанавливает браузер", () => {
    expect(panelStep("/lucide?icon=lucide:house", "/ph")).toBe(false);
    expect(panelStep("/lucide?icon=lucide:house", "/search?q=house")).toBe(
      false,
    );
    expect(panelStep("/lucide?icon=lucide:a&page=2", "/lucide")).toBe(false);
    expect(panelStep("/lucide?icon=lucide:a", "/lucide?icon=lucide:a")).toBe(
      false,
    );
    expect(panelStep("/lucide", "/lucide?page=2")).toBe(false);
  });
});
