import { describe, expect, it } from "vitest";
import { LIVE_PLAY, type LiveIcon, playLive } from "./live-icons";

// Поддельный значок: атрибуты, чтение раскладки (по нему анимация начинается заново) и слушатели конца анимации.
class FakeIcon implements LiveIcon {
  readonly attrs = new Map<string, string>();
  readonly log: string[] = [];
  readonly listeners = new Set<(event: Event) => void>();
  setAttribute(name: string, value: string) {
    this.attrs.set(name, value);
    this.log.push(`set ${value}`);
  }
  removeAttribute(name: string) {
    this.attrs.delete(name);
    this.log.push("remove");
  }
  getBoundingClientRect() {
    this.log.push("layout");
    return {};
  }
  addEventListener(_type: "animationend", listener: (event: Event) => void) {
    this.listeners.add(listener);
  }
  removeEventListener(_type: "animationend", listener: (event: Event) => void) {
    this.listeners.delete(listener);
  }
  end(target: unknown) {
    for (const listener of [...this.listeners]) {
      listener({ target } as unknown as Event);
    }
  }
}

const scopeOf = (...icons: FakeIcon[]) => ({
  querySelectorAll: (selectors: string) => {
    expect(selectors).toBe("[data-live]");
    return icons;
  },
});
const loud = () => false;

describe("живые иконки: разовые движения", () => {
  it("хлопок — пометка у значка, заново с чтением раскладки между снятием и установкой", () => {
    const icon = new FakeIcon();
    playLive(scopeOf(icon), "pop", loud);
    expect(icon.attrs.get(LIVE_PLAY)).toBe("pop");
    expect(icon.log).toEqual(["remove", "layout", "set pop"]);
  });

  it("конец своей анимации снимает пометку; конец анимации вложенного элемента — нет", () => {
    const icon = new FakeIcon();
    playLive(scopeOf(icon), "hop", loud);
    icon.end({});
    expect(icon.attrs.get(LIVE_PLAY)).toBe("hop");
    icon.end(icon);
    expect(icon.attrs.has(LIVE_PLAY)).toBe(false);
    expect(icon.listeners.size).toBe(0);
  });

  it("два значка в кнопке (широкий и узкий) — движение у обоих", () => {
    const wide = new FakeIcon();
    const narrow = new FakeIcon();
    playLive(scopeOf(wide, narrow), "hop", loud);
    expect(wide.attrs.get(LIVE_PLAY)).toBe("hop");
    expect(narrow.attrs.get(LIVE_PLAY)).toBe("hop");
  });

  it("«уменьшить движение» — ничего; без значков или кнопки — тоже", () => {
    const icon = new FakeIcon();
    playLive(scopeOf(icon), "pop", () => true);
    expect(icon.log).toEqual([]);
    expect(() => playLive(scopeOf(), "pop", loud)).not.toThrow();
    expect(() => playLive(null, "pop", loud)).not.toThrow();
  });
});
