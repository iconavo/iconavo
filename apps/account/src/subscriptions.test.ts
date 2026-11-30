import { describe, expect, it } from "vitest";
import { SUBSCRIPTIONS } from "./config.js";
import { register, world } from "./fake.testing.js";
import { SUBSCRIPTIONS_PATH } from "./subscriptions.js";

const ANN = "ann@example.com";
const PASSWORD = "correct horse 1";

describe("подписки на наборы (PR 5б)", () => {
  it("без входа — 401 и на чтение, и на запись", async () => {
    const w = world();
    expect((await w.send(SUBSCRIPTIONS_PATH)).status).toBe(401);
    expect(
      (await w.send(SUBSCRIPTIONS_PATH, { body: { set: "lucide", on: true } }))
        .status,
    ).toBe(401);
  });

  it("подписка, повтор, отписка; в ответе — подписки после, с датой подписки", async () => {
    const w = world();
    const cookie = await register(w, ANN);
    expect((await w.send(SUBSCRIPTIONS_PATH, { cookie })).json).toEqual({
      sets: [],
    });
    const lucide = await w.send(SUBSCRIPTIONS_PATH, {
      body: { set: "lucide", on: true },
      cookie,
    });
    const since = w.clock.now;
    expect(lucide.json).toEqual({ sets: [{ set: "lucide", since }] });
    w.clock.now += 1_000;
    await w.send(SUBSCRIPTIONS_PATH, { body: { set: "ph", on: true }, cookie });
    // Повтор подписки дату не меняет.
    const again = await w.send(SUBSCRIPTIONS_PATH, {
      body: { set: "lucide", on: true },
      cookie,
    });
    expect(again.json).toEqual({
      sets: [
        { set: "lucide", since },
        { set: "ph", since: since + 1_000 },
      ],
    });
    const off = await w.send(SUBSCRIPTIONS_PATH, {
      body: { set: "lucide", on: false },
      cookie,
    });
    expect(off.json).toEqual({ sets: [{ set: "ph", since: since + 1_000 }] });
  });

  it("неверный набор и on — 400; больше предела — 400 TOO_MANY_SUBSCRIPTIONS", async () => {
    const w = world();
    const cookie = await register(w, ANN);
    for (const set of ["Lucide", "lucide:house", "", 5, "a".repeat(65)]) {
      const bad = await w.send(SUBSCRIPTIONS_PATH, {
        body: { set, on: true },
        cookie,
      });
      expect([bad.status, bad.json?.code]).toEqual([400, "INVALID_SET"]);
    }
    const noOn = await w.send(SUBSCRIPTIONS_PATH, {
      body: { set: "lucide", on: "yes" },
      cookie,
    });
    expect([noOn.status, noOn.json?.code]).toEqual([400, "INVALID_ON"]);
    const user = await w.env.DB.prepare(`select "id" from "user"`).first<{
      id: string;
    }>();
    for (let i = 0; i < SUBSCRIPTIONS.max; i++) {
      await w.env.DB.prepare(
        `insert into "subscriptions" ("userId", "set", "createdAt") values (?, ?, ?)`,
      )
        .bind(user?.id ?? "", `set-${i}`, i)
        .run();
    }
    const over = await w.send(SUBSCRIPTIONS_PATH, {
      body: { set: "lucide", on: true },
      cookie,
    });
    expect([over.status, over.json?.code]).toEqual([
      400,
      "TOO_MANY_SUBSCRIPTIONS",
    ]);
    // Уже подписанный набор на пределе — не ошибка.
    const same = await w.send(SUBSCRIPTIONS_PATH, {
      body: { set: "set-0", on: true },
      cookie,
    });
    expect(same.status).toBe(200);
  });

  it("удаление аккаунта удаляет и подписки", async () => {
    const w = world();
    const cookie = await register(w, ANN);
    await w.send(SUBSCRIPTIONS_PATH, {
      body: { set: "lucide", on: true },
      cookie,
    });
    const gone = await w.send("/api/account/delete", {
      body: { email: ANN, password: PASSWORD },
      cookie,
    });
    expect(gone.status).toBe(200);
    const left = await w.env.DB.prepare(
      `select count(*) as "n" from "subscriptions"`,
    ).first<{ n: number }>();
    expect(left?.n).toBe(0);
  });
});
