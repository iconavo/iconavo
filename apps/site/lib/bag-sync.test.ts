import { describe, expect, it } from "vitest";
import { BAG_LIMIT } from "./bag";
import {
  type BagReply,
  type BagSyncDeps,
  type Base,
  createBagSync,
  LIMITED_MS,
  PUSH_DELAY_MS,
  RETRY_MS,
} from "./bag-sync";

const ANN = { email: "ann@example.com", name: "Ann" };

/** Все обещания подделок — в микрозадачах: один оборот таймера их дожидается. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

/**
 * Подделки: сервис с версиями (как apps/account/src/bag.ts), рюкзак браузера, base, таймеры. down —
 * ответ сервиса на следующие запросы (0 — сеть, 401, 429).
 */
function setup(o: { server?: string[]; bag?: string[]; base?: Base } = {}) {
  const server = { names: [...(o.server ?? [])], version: o.server ? 1 : 0 };
  let bag: readonly string[] = o.bag ?? [];
  let base: Base | undefined = o.base;
  const listeners = new Set<() => void>();
  const timers: { fn: () => void; ms: number; live: boolean }[] = [];
  const calls: string[] = [];
  const overflows: number[] = [];
  const state = { lost: 0, down: undefined as number | undefined };
  const reply = (): BagReply => ({
    ok: true,
    bag: { names: [...server.names], version: server.version },
  });
  const deps: BagSyncDeps = {
    bag: {
      get: () => bag,
      replace(next) {
        bag = next;
        for (const listener of listeners) listener();
      },
      subscribe(listener) {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    },
    base: {
      get: () => base,
      set(next) {
        base = next;
      },
    },
    api: {
      async get() {
        calls.push("get");
        if (state.down !== undefined) return { ok: false, status: state.down };
        return reply();
      },
      async put(names, version) {
        calls.push(`put v${version}`);
        if (state.down !== undefined) return { ok: false, status: state.down };
        if (version !== server.version) return { ok: false, status: 409 };
        server.names = [...names];
        server.version += 1;
        return reply();
      },
    },
    owner: async (email) => `owner:${email}`,
    later(fn, ms) {
      const timer = { fn, ms, live: true };
      timers.push(timer);
      return () => {
        timer.live = false;
      };
    },
    lostSession: () => {
      state.lost += 1;
    },
    overflow: (count) => overflows.push(count),
  };
  return {
    sync: createBagSync(deps),
    server,
    calls,
    overflows,
    state,
    bag: () => bag,
    base: () => base,
    /** Человек меняет рюкзак — как кнопки сайта. */
    change(next: readonly string[]) {
      bag = next;
      for (const listener of listeners) listener();
    },
    /** Живые таймеры: сколько ждать. */
    waits: () => timers.filter((t) => t.live).map((t) => t.ms),
    async fire() {
      const live = timers.filter((t) => t.live);
      timers.length = 0;
      for (const t of live) t.fn();
      await settle();
    },
  };
}

describe("рюкзак в аккаунте: синхронизация (шаг 3 фазы 5, PR 5а)", () => {
  it("вход: рюкзаки сливаются — аккаунт, за ним новое из браузера — и слитое уходит в аккаунт", async () => {
    const t = setup({
      server: ["lucide:a", "lucide:b"],
      bag: ["lucide:b", "lucide:c"],
    });
    await t.sync.start(ANN);
    expect(t.bag()).toEqual(["lucide:a", "lucide:b", "lucide:c"]);
    expect(t.server).toEqual({
      names: ["lucide:a", "lucide:b", "lucide:c"],
      version: 2,
    });
    expect(t.base()).toEqual({
      owner: "owner:ann@example.com",
      names: ["lucide:a", "lucide:b", "lucide:c"],
      version: 2,
    });
    expect(t.calls).toEqual(["get", "put v1"]);
    // Своя запись рюкзака не повод отправлять ещё раз.
    expect(t.waits()).toEqual([]);
  });

  it("изменение уходит через 2 секунды затишья, весь рюкзак от своей версии", async () => {
    const t = setup({ server: ["lucide:a"] });
    await t.sync.start(ANN);
    t.change(["lucide:a", "lucide:x"]);
    t.change(["lucide:a", "lucide:x", "lucide:y"]);
    expect(t.waits()).toEqual([PUSH_DELAY_MS]);
    await t.fire();
    expect(t.server).toEqual({
      names: ["lucide:a", "lucide:x", "lucide:y"],
      version: 2,
    });
    expect(t.calls).toEqual(["get", "put v1"]);
  });

  it("другое устройство успело раньше: 409 → рюкзак аккаунта заново и свои изменения поверх", async () => {
    const t = setup({ server: ["lucide:a", "lucide:b"] });
    await t.sync.start(ANN);
    // Телефон положил x, ноутбук (этот браузер) убрал a.
    t.server.names = ["lucide:a", "lucide:b", "lucide:x"];
    t.server.version = 2;
    t.change(["lucide:b"]);
    await t.fire();
    expect(t.calls).toEqual(["get", "put v1", "get", "put v2"]);
    expect(t.server).toEqual({ names: ["lucide:b", "lucide:x"], version: 3 });
    expect(t.bag()).toEqual(["lucide:b", "lucide:x"]);
  });

  it("возвращаясь на вкладку, браузер видит изменения с другого устройства, и свои не теряет", async () => {
    const t = setup({ server: ["lucide:a"] });
    await t.sync.start(ANN);
    t.server.names = ["lucide:a", "lucide:x"];
    t.server.version = 2;
    await t.sync.refresh();
    expect(t.bag()).toEqual(["lucide:a", "lucide:x"]);
    expect(t.calls).toEqual(["get", "get"]);
  });

  it("в браузере рюкзак другого аккаунта — берётся рюкзак аккаунта, чужое в него не сливается", async () => {
    const t = setup({
      server: ["lucide:mine"],
      bag: ["lucide:theirs"],
      base: {
        owner: "owner:bob@example.com",
        names: ["lucide:theirs"],
        version: 4,
      },
    });
    await t.sync.start(ANN);
    expect(t.bag()).toEqual(["lucide:mine"]);
    expect(t.server.names).toEqual(["lucide:mine"]);
    expect(t.calls).toEqual(["get"]);
  });

  it("не поместилось при входе — сообщение с числом", async () => {
    const server = Array.from({ length: BAG_LIMIT - 1 }, (_, i) => `a:i${i}`);
    const t = setup({ server, bag: ["b:i0", "b:i1", "b:i2"] });
    await t.sync.start(ANN);
    expect(t.bag()).toHaveLength(BAG_LIMIT);
    expect(t.server.names).toHaveLength(BAG_LIMIT);
    expect(t.overflows).toEqual([2]);
  });

  it("перед выходом несохранённое уходит сразу; после выхода рюкзак браузера пуст и больше не отправляется", async () => {
    const t = setup({ server: ["lucide:a"] });
    await t.sync.start(ANN);
    t.change(["lucide:a", "lucide:x"]);
    await t.sync.flush();
    expect(t.server.names).toEqual(["lucide:a", "lucide:x"]);
    expect(t.waits()).toEqual([]);
    t.sync.signedOut();
    expect([t.bag(), t.base()]).toEqual([[], undefined]);
    expect(t.server.names).toEqual(["lucide:a", "lucide:x"]);
    t.change(["lucide:guest"]);
    expect(t.waits()).toEqual([]);
  });

  it("сеть и лимит — повтор позже; сеанса нет — узнать заново, кто вошёл", async () => {
    const t = setup({ server: ["lucide:a"] });
    await t.sync.start(ANN);
    t.state.down = 0;
    t.change(["lucide:a", "lucide:x"]);
    await t.fire();
    expect(t.waits()).toEqual([RETRY_MS]);
    t.state.down = 429;
    await t.fire();
    expect(t.waits()).toEqual([LIMITED_MS]);
    t.state.down = undefined;
    await t.fire();
    expect(t.server.names).toEqual(["lucide:a", "lucide:x"]);
    t.state.down = 401;
    t.change(["lucide:a"]);
    await t.fire();
    expect([t.state.lost, t.waits()]).toEqual([1, []]);
  });

  it("сеанс кончился (stop) — изменения больше не уходят, рюкзак браузера остаётся", async () => {
    const t = setup({ server: ["lucide:a"] });
    await t.sync.start(ANN);
    t.sync.stop();
    t.change(["lucide:a", "lucide:x"]);
    expect(t.waits()).toEqual([]);
    expect(t.bag()).toEqual(["lucide:a", "lucide:x"]);
  });
});
