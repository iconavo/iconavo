import { describe, expect, it } from "vitest";
import type { Release } from "./catalog";
import {
  feedOf,
  GROUP_OPEN_MAX,
  groupOpen,
  groupsOf,
  newsOf,
  previewColumns,
  previewFit,
  releaseLabel,
  tabsOf,
} from "./updates";

const release = (over: Partial<Release> & { prefix: string; date: string }) =>
  ({
    version: `${over.prefix}-${over.date}`,
    previous: "prev",
    revision: "1.0.0",
    total: 10,
    ...over,
  }) as Release;

describe("лента Subscribed (шаг 3 фазы 5, PR 5б)", () => {
  it("выпуск: версия npm как есть, коммит git — 7 знаков", () => {
    expect(releaseLabel("3.53.0")).toBe("3.53.0");
    expect(releaseLabel("44bfe3f3ba0ec3667e1d282aa639e9f1c9bfb975")).toBe(
      "44bfe3f",
    );
  });

  it("группы — по порядку макета, пустых нет; переименования и алиасы — «старое → новое»", () => {
    expect(
      groupsOf(
        release({
          prefix: "lucide",
          date: "2026-11-29T00:00:00Z",
          added: ["a"],
          restored: ["b"],
          hidden: ["c"],
          renamed: { old: "new" },
          aliases: { "ice-hockey": "hockey-stick" },
        }),
      ),
    ).toEqual([
      { kind: "added", names: ["a", "b"] },
      { kind: "renamed", names: ["ice-hockey → hockey-stick", "old → new"] },
      { kind: "removed", names: ["c"] },
    ]);
  });

  it("лента: только подписанные наборы, без первого выпуска, свежие сверху; New — после прошлого визита или подписки", () => {
    const releases = [
      release({ prefix: "lucide", date: "2026-11-20T00:00:00Z", added: ["x"] }),
      release({ prefix: "ph", date: "2026-11-25T00:00:00Z" }),
      release({ prefix: "tabler", date: "2026-11-28T00:00:00Z" }),
      release({
        prefix: "lucide",
        date: "2026-10-20T00:00:00Z",
        previous: undefined,
        aliases: { a: "b" },
      }),
    ];
    const subs = [
      { set: "lucide", since: Date.parse("2026-11-01T00:00:00Z") },
      { set: "ph", since: Date.parse("2026-11-26T00:00:00Z") },
    ];
    const first = feedOf(releases, subs, undefined);
    expect(first.map((u) => [u.set, u.fresh])).toEqual([
      ["ph", false],
      ["lucide", true],
    ]);
    expect(first[1]?.added).toEqual(["x"]);
    // Прошлый визит 22 ноября: новое — только то, что вышло после.
    expect(
      feedOf(releases, subs, Date.parse("2026-11-22T00:00:00Z")).map(
        (u) => u.fresh,
      ),
    ).toEqual([true, false]);
  });

  it("вкладки: сначала обновлявшиеся недавно, без выпусков — в конце по порядку подписки", () => {
    const feed = feedOf(
      [
        release({ prefix: "lucide", date: "2026-11-20T00:00:00Z" }),
        release({ prefix: "ph", date: "2026-11-25T00:00:00Z" }),
      ],
      [
        { set: "tabler", since: 1 },
        { set: "lucide", since: 2 },
        { set: "ph", since: 3 },
        { set: "fluent-emoji-flat", since: 4 },
      ],
      undefined,
    );
    expect(
      tabsOf(feed, [
        { set: "tabler", since: 1 },
        { set: "lucide", since: 2 },
        { set: "ph", since: 3 },
        { set: "fluent-emoji-flat", since: 4 },
      ]),
    ).toEqual(["ph", "lucide", "tabler", "fluent-emoji-flat"]);
  });

  it("превью — два ряда: колонки по ширине, не влезло — «+N»", () => {
    expect(previewColumns(1088)).toBe(24);
    expect(previewColumns(326)).toBe(7);
    expect(previewFit(5, 24)).toEqual({ shown: 5, more: 0 });
    expect(previewFit(48, 24)).toEqual({ shown: 48, more: 0 });
    expect(previewFit(30, 7)).toEqual({ shown: 13, more: 17 });
  });

  it("раскрыты сразу только короткие Added и Changed — до 24 имён; Renamed и Removed свёрнуты (9 декабря 2026)", () => {
    const names = (n: number) => Array.from({ length: n }, (_, i) => `i${i}`);
    expect(GROUP_OPEN_MAX).toBe(24);
    expect(groupOpen({ kind: "added", names: names(1) })).toBe(true);
    expect(groupOpen({ kind: "added", names: names(24) })).toBe(true);
    expect(groupOpen({ kind: "added", names: names(25) })).toBe(false);
    expect(groupOpen({ kind: "added", names: names(317) })).toBe(false);
    expect(groupOpen({ kind: "changed", names: names(24) })).toBe(true);
    expect(groupOpen({ kind: "changed", names: names(25) })).toBe(false);
    expect(groupOpen({ kind: "renamed", names: names(1) })).toBe(false);
    expect(groupOpen({ kind: "removed", names: names(1) })).toBe(false);
  });
});

describe("лента «Что нового» (8 декабря 2026)", () => {
  it("все наборы, свежие сверху, без «New»; первый выпуск — без превью и групп, с пометкой first", () => {
    const news = newsOf([
      release({ prefix: "lucide", date: "2026-11-20T00:00:00Z", added: ["x"] }),
      release({
        prefix: "ph",
        date: "2026-10-01T00:00:00Z",
        previous: undefined,
        added: ["a", "b", "c"],
      }),
      release({
        prefix: "tabler",
        date: "2026-11-28T00:00:00Z",
        changed: ["y"],
      }),
    ]);
    expect(news.map((u) => u.set)).toEqual(["tabler", "lucide", "ph"]);
    expect(news.every((u) => !u.fresh)).toBe(true);
    expect(news[1]).toMatchObject({
      added: ["x"],
      groups: [{ kind: "added", names: ["x"] }],
    });
    expect(news[1]?.first).toBeUndefined();
    expect(news[2]).toMatchObject({ first: true, added: [], groups: [] });
  });
});
