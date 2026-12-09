import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  ghostPath,
  groupOf,
  SELECT_GROUPS,
  SELECT_POP,
  SELECT_WAIT_MS,
  type SelectBox,
  type SelectDocument,
  type SelectElement,
  type SelectGroup,
  type SelectMoves,
  type SelectWindow,
  spotIn,
  spotOnScreen,
  trackSelection,
} from "./select-motion";
import type { SpotFrames } from "./spotlight";

// Поддельные окно, группа, пункты и кадры: модуль пользуется только слушателями окна, closest у цели
// события, matches и querySelector группы, рамками и прокруткой; движения — подделка, они записываются.

class FakeItem implements SelectElement {
  isConnected = true;
  scrollLeft = 0;
  scrollTop = 0;
  constructor(readonly box: SelectBox) {}
  matches() {
    return false;
  }
  querySelector() {
    return null;
  }
  getBoundingClientRect() {
    return this.box;
  }
}

class FakeGroup extends FakeItem {
  selected: FakeItem | null = null;
  constructor(
    readonly kind: SelectGroup,
    box: SelectBox = { left: 100, top: 50, width: 400, height: 40 },
  ) {
    super(box);
  }
  override matches(selectors: string) {
    return selectors === this.kind.group;
  }
  // Модуль спрашивает у группы только выбранный пункт.
  override querySelector(selectors: string) {
    return selectors === this.kind.selected ? this.selected : null;
  }
}

const kindOf = (mode: SelectGroup["mode"]): SelectGroup => {
  const kind = SELECT_GROUPS.find((g) => g.mode === mode);
  if (kind === undefined) throw new Error(`нет группы ${mode}`);
  return kind;
};

function setup(quiet = false) {
  const listeners = new Map<string, Set<(event: Event) => void>>();
  const win: SelectWindow = {
    addEventListener(type, listener, options) {
      expect(options?.capture).toBe(true);
      const set = listeners.get(type) ?? new Set();
      set.add(listener);
      listeners.set(type, set);
    },
    removeEventListener(type, listener) {
      listeners.get(type)?.delete(listener);
    },
  };
  const queue = new Map<number, () => void>();
  let next = 0;
  const frames: SpotFrames = {
    request(callback) {
      next += 1;
      queue.set(next, callback);
      return next;
    },
    cancel(id) {
      queue.delete(id);
    },
  };
  let time = 0;
  const calls: string[] = [];
  const finished: string[] = [];
  const moves: SelectMoves = {
    slide(_group, from, spot, to, line) {
      const name = `slide ${line ? "line" : "fill"} ${(from as FakeItem).box.left}→${(to as FakeItem).box.left} @${spot.left}`;
      calls.push(name);
      return () => finished.push(name);
    },
    pop(item) {
      calls.push(`pop ${(item as FakeItem).box.left}`);
    },
  };
  // Документ: группы на странице — те, у которых был щелчок, и перерисованные заново (add).
  const groups: FakeGroup[] = [];
  const doc: SelectDocument = {
    querySelectorAll: (selectors) =>
      groups.filter((g) => g.isConnected && g.kind.group === selectors),
  };
  const add = (group: FakeGroup) => {
    if (!groups.includes(group)) groups.push(group);
    return group;
  };
  const stop = trackSelection(win, {
    doc,
    frames,
    now: () => time,
    quiet: () => quiet,
    moves,
  });
  const fire = (type: string, target: unknown, key?: string) => {
    for (const listener of listeners.get(type) ?? [])
      listener({ target, key } as unknown as Event);
  };
  const inside = (group: FakeGroup) => {
    add(group);
    return {
      closest: (selectors: string) =>
        selectors.split(", ").includes(group.kind.group) ? group : null,
    };
  };
  const frame = (ms = 16) => {
    time += ms;
    const callbacks = [...queue.values()];
    queue.clear();
    for (const callback of callbacks) callback();
  };
  return { listeners, queue, calls, finished, stop, fire, inside, frame, add };
}

const at = (left: number): SelectBox => ({
  left,
  top: 60,
  width: 28,
  height: 28,
});

describe("путь «призрака»", () => {
  it("фон: размер — нового пункта, прежний — сжатием, сдвиги — от места «призрака» без сдвига", () => {
    expect(
      ghostPath(
        { left: 10, top: 20, width: 28, height: 28 },
        { left: 50, top: 20, width: 36, height: 28 },
        { left: 5, top: 15 },
      ),
    ).toEqual({
      width: 36,
      height: 28,
      from: "translate(5px, 5px) scale(0.7778, 1)",
      to: "translate(45px, 5px)",
    });
  });

  it("черта — нижний край пункта толщиной в его рамку", () => {
    expect(
      ghostPath(
        { left: 0, top: 0, width: 40, height: 33 },
        { left: 60, top: 0, width: 80, height: 33 },
        { left: 0, top: 0 },
        1,
      ),
    ).toEqual({
      width: 80,
      height: 1,
      from: "translate(0px, 32px) scale(0.5, 1)",
      to: "translate(60px, 32px)",
    });
  });

  it("место в группе переживает прокрутку страницы и самой группы", () => {
    const group = new FakeItem({ left: 100, top: 50, width: 300, height: 40 });
    group.scrollLeft = 30;
    const spot = spotIn(
      group,
      new FakeItem({ left: 150, top: 60, width: 20, height: 10 }),
    );
    expect(spot).toEqual({ left: 80, top: 10, width: 20, height: 10 });
    // Страницу прокрутили на 200 px вниз, а группу — ещё на 20 px вправо.
    const moved = new FakeItem({
      left: 100,
      top: -150,
      width: 300,
      height: 40,
    });
    moved.scrollLeft = 50;
    expect(spotOnScreen(moved, spot)).toEqual({
      left: 130,
      top: -140,
      width: 20,
      height: 10,
    });
  });
});

describe("группа щелчка", () => {
  it("находит группу и её вид; щелчок мимо групп — ничего", () => {
    const pagination = SELECT_GROUPS.find(
      (g) => g.group === ".pagination-list",
    );
    if (pagination === undefined) throw new Error("нет номеров страниц");
    const group = new FakeGroup(pagination);
    const found = groupOf({ closest: () => group });
    expect(found?.group.mode).toBe("fill");
    expect(found?.element).toBe(group);
    expect(groupOf({ closest: () => null })).toBeNull();
    expect(groupOf(null)).toBeNull();
  });
});

describe("слежение за выбором", () => {
  it("чипсы: новый выбор после щелчка — «хлопок», один раз", () => {
    const t = setup();
    const group = new FakeGroup(kindOf("pop"));
    group.selected = new FakeItem(at(10));
    t.fire("click", t.inside(group));
    t.frame();
    expect(t.calls).toEqual([]);
    group.selected = new FakeItem(at(50));
    t.frame();
    t.frame();
    expect(t.calls).toEqual(["pop 50"]);
    expect(t.queue.size).toBe(0);
  });

  it("номера страниц и вкладки: переезд фона и черты с места прежнего выбора в момент щелчка", () => {
    const t = setup();
    const fill = new FakeGroup(kindOf("fill"));
    const a = new FakeItem(at(110));
    fill.selected = a;
    t.fire("click", t.inside(fill));
    // React перерисовал список: прежний пункт уехал, место запомнено до перемены.
    a.box.left = 140;
    fill.selected = new FakeItem(at(170));
    t.frame();
    expect(t.calls).toEqual(["slide fill 140→170 @10"]);

    const line = new FakeGroup(kindOf("line"));
    line.selected = new FakeItem(at(100));
    t.fire("keydown", t.inside(line), "ArrowRight");
    line.selected = new FakeItem(at(160));
    t.frame();
    expect(t.calls.at(-1)).toBe("slide line 100→160 @0");
  });

  it("новый щелчок в группе сразу кончает её прежний переезд", () => {
    const t = setup();
    const group = new FakeGroup(kindOf("fill"));
    group.selected = new FakeItem(at(110));
    t.fire("click", t.inside(group));
    group.selected = new FakeItem(at(150));
    t.frame();
    expect(t.finished).toEqual([]);
    t.fire("click", t.inside(group));
    expect(t.finished).toEqual(["slide fill 110→150 @10"]);
  });

  it("без перемены — ждёт не дольше SELECT_WAIT_MS и не двигает ничего", () => {
    const t = setup();
    const group = new FakeGroup(kindOf("fill"));
    group.selected = new FakeItem(at(110));
    t.fire("click", t.inside(group));
    for (let ms = 0; ms <= SELECT_WAIT_MS + 100; ms += 50) t.frame(50);
    expect(t.queue.size).toBe(0);
    group.selected = new FakeItem(at(150));
    t.frame();
    expect(t.calls).toEqual([]);
  });

  it("щелчок по выбранному пункту, группа ушла со страницы насовсем — ничего", () => {
    const t = setup();
    const group = new FakeGroup(kindOf("pop"));
    const same = new FakeItem(at(10));
    group.selected = same;
    t.fire("click", t.inside(group));
    t.frame();
    t.frame();
    group.isConnected = false;
    group.selected = new FakeItem(at(50));
    for (let ms = 0; ms <= SELECT_WAIT_MS; ms += 100) t.frame(100);
    expect(t.calls).toEqual([]);
    expect(t.queue.size).toBe(0);
  });

  it("группу перерисовали заново (номера выдачи поиска) — та же по месту, переезд с прежнего места", () => {
    const t = setup();
    const kind = kindOf("fill");
    const top = new FakeGroup(kind);
    top.selected = new FakeItem(at(110));
    const bottom = t.add(
      new FakeGroup(kind, { left: 100, top: 700, width: 400, height: 40 }),
    );
    bottom.selected = new FakeItem({ ...at(110), top: 710 });
    t.fire("click", t.inside(top));
    // На время ответа строк нет, потом обе встают новыми элементами.
    top.isConnected = false;
    bottom.isConnected = false;
    t.frame();
    t.frame();
    expect(t.calls).toEqual([]);
    const again = t.add(new FakeGroup(kind));
    again.selected = new FakeItem(at(150));
    t.add(
      new FakeGroup(kind, { left: 100, top: 700, width: 400, height: 40 }),
    ).selected = new FakeItem({ ...at(150), top: 710 });
    t.frame();
    expect(t.calls).toEqual(["slide fill 110→150 @10"]);
  });

  it("прежнего выбора не было: «хлопок» — да, переезд — нет", () => {
    const t = setup();
    const pop = new FakeGroup(kindOf("pop"));
    t.fire("click", t.inside(pop));
    pop.selected = new FakeItem(at(30));
    t.frame();
    const fill = new FakeGroup(kindOf("fill"));
    t.fire("click", t.inside(fill));
    fill.selected = new FakeItem(at(30));
    t.frame();
    expect(t.calls).toEqual(["pop 30"]);
  });

  it("клавиши — только те, что меняют выбор; щелчок мимо групп и «уменьшить движение» — ничего", () => {
    const t = setup();
    const group = new FakeGroup(kindOf("line"));
    t.fire("keydown", t.inside(group), "a");
    t.fire("keydown", t.inside(group), "Tab");
    t.fire("click", { closest: () => null });
    expect(t.queue.size).toBe(0);
    t.fire("keydown", t.inside(group), "End");
    expect(t.queue.size).toBe(1);

    const calm = setup(true);
    calm.fire("click", calm.inside(new FakeGroup(kindOf("pop"))));
    expect(calm.queue.size).toBe(0);
  });

  it("отписка снимает слушателей и ожидание", () => {
    const t = setup();
    t.fire("click", t.inside(new FakeGroup(kindOf("pop"))));
    expect(t.queue.size).toBe(1);
    t.stop();
    expect(t.queue.size).toBe(0);
    expect([...t.listeners.values()].every((set) => set.size === 0)).toBe(true);
  });
});

describe("группы и стили", () => {
  const css = readFileSync(
    join(import.meta.dirname, "..", "app", "globals.css"),
    "utf8",
  );
  const selectorsOf = (pattern: RegExp) =>
    [...css.matchAll(pattern)].map((m) => m[1] ?? "").join(" ");

  it("у каждой группы с переездом — вид «призрака» и скрытый фон или черта нового пункта", () => {
    const ghosts = selectorsOf(/([^{}]*)>\s*\.select-ghost\s*\{/g);
    const hidden = selectorsOf(/([^{}]*\[data-select="ghost"\][^{}]*)\{/g);
    for (const g of SELECT_GROUPS.filter((g) => g.mode !== "pop")) {
      const name = g.group.replace(/^[a-z]+(?=\.)/, "");
      expect(ghosts, g.group).toContain(name);
      expect(hidden, g.group).toContain(name);
    }
  });

  it("анимация «хлопка» и длительность переезда — в стилях", () => {
    expect(css).toMatch(new RegExp(`@keyframes ${SELECT_POP}\\s*\\{`));
    expect(css).toMatch(/--motion-select:\s*\d+ms;/);
  });
});
