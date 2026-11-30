import { describe, expect, it } from "vitest";
import { BAG_PATH, parseNames } from "./bag.js";
import { BAG } from "./config.js";
import { register, world } from "./fake.testing.js";

const ANN = "ann@example.com";
const PASSWORD = "correct horse 1";

/** Имена вида set-N:icon-M — по правилу, разные. */
const names = (count: number, prefix = "material-symbols") =>
  Array.from(
    { length: count },
    (_, i) => `${prefix}:account-balance-wallet-outline-rounded-${i}`,
  );

describe("рюкзак в аккаунте: имена", () => {
  it("только имена по правилу, без повторов, не больше предела", () => {
    expect(parseNames(["lucide:house", "ph:house-bold"])).toEqual([
      "lucide:house",
      "ph:house-bold",
    ]);
    expect(parseNames([])).toEqual([]);
    expect(parseNames(["lucide:house", "lucide:house"])).toBeUndefined();
    expect(parseNames(["house"])).toBeUndefined();
    expect(parseNames(["Lucide:House"])).toBeUndefined();
    expect(parseNames(["lucide:house", 1])).toBeUndefined();
    expect(parseNames("lucide:house")).toBeUndefined();
    expect(parseNames(names(BAG.limit))).toHaveLength(BAG.limit);
    expect(parseNames(names(BAG.limit + 1))).toBeUndefined();
    expect(parseNames([`lucide:${"a".repeat(BAG.nameMax)}`])).toBeUndefined();
  });
});

describe("рюкзак в аккаунте: адрес", () => {
  it("без входа — 401 и на чтение, и на запись", async () => {
    const w = world();
    expect((await w.send(BAG_PATH)).status).toBe(401);
    expect(
      (await w.send(BAG_PATH, { body: { names: [], version: 0 } })).status,
    ).toBe(401);
  });

  it("пустой — версия 0; запись от верной версии — версия на 1 больше", async () => {
    const w = world();
    const cookie = await register(w, ANN);
    expect((await w.send(BAG_PATH, { cookie })).json).toEqual({
      names: [],
      version: 0,
    });
    const first = await w.send(BAG_PATH, {
      body: { names: ["lucide:house", "ph:heart"], version: 0 },
      cookie,
    });
    expect([first.status, first.json]).toEqual([
      200,
      { names: ["lucide:house", "ph:heart"], version: 1 },
    ]);
    const second = await w.send(BAG_PATH, {
      body: { names: ["ph:heart"], version: 1 },
      cookie,
    });
    expect(second.json).toEqual({ names: ["ph:heart"], version: 2 });
    expect((await w.send(BAG_PATH, { cookie })).json).toEqual({
      names: ["ph:heart"],
      version: 2,
    });
  });

  it("два устройства: запись от устаревшей версии — 409, рюкзак в базе не тронут", async () => {
    const w = world();
    const cookie = await register(w, ANN);
    await w.send(BAG_PATH, {
      body: { names: ["lucide:house"], version: 0 },
      cookie,
    });
    // Ноутбук и телефон начали с версии 1; телефон записал первым.
    const phone = await w.send(BAG_PATH, {
      body: { names: ["lucide:house", "ph:heart"], version: 1 },
      cookie,
    });
    expect(phone.status).toBe(200);
    const laptop = await w.send(BAG_PATH, {
      body: { names: [], version: 1 },
      cookie,
    });
    expect([laptop.status, laptop.json?.code]).toEqual([409, "BAG_CONFLICT"]);
    // Первая запись тоже: две вкладки начали с пустого рюкзака.
    const again = await w.send(BAG_PATH, {
      body: { names: ["tabler:star"], version: 0 },
      cookie,
    });
    expect(again.status).toBe(409);
    expect((await w.send(BAG_PATH, { cookie })).json).toEqual({
      names: ["lucide:house", "ph:heart"],
      version: 2,
    });
  });

  it("неверные имена и версия — 400; рюкзак из 500 длинных имён проходит предел тела", async () => {
    const w = world();
    const cookie = await register(w, ANN);
    const bad = await w.send(BAG_PATH, {
      body: { names: ["house"], version: 0 },
      cookie,
    });
    expect([bad.status, bad.json?.code]).toEqual([400, "INVALID_BAG"]);
    const over = await w.send(BAG_PATH, {
      body: { names: names(BAG.limit + 1), version: 0 },
      cookie,
    });
    expect(over.json?.code).toBe("INVALID_BAG");
    const noVersion = await w.send(BAG_PATH, {
      body: { names: [] },
      cookie,
    });
    expect([noVersion.status, noVersion.json?.code]).toEqual([
      400,
      "INVALID_VERSION",
    ]);
    const full = await w.send(BAG_PATH, {
      body: { names: names(BAG.limit), version: 0 },
      cookie,
    });
    expect([
      full.status,
      (full.json?.names as string[] | undefined)?.length,
    ]).toEqual([200, BAG.limit]);
    // Лишние поля тела отбрасывает охрана; тело больше предела — 413.
    const huge = await w.send(BAG_PATH, {
      raw: JSON.stringify({ names: [], version: 1, pad: "x".repeat(70_000) }),
      cookie,
    });
    expect(huge.status).toBe(413);
  });

  it("удаление аккаунта удаляет и рюкзак", async () => {
    const w = world();
    const cookie = await register(w, ANN);
    await w.send(BAG_PATH, {
      body: { names: ["lucide:house"], version: 0 },
      cookie,
    });
    const gone = await w.send("/api/account/delete", {
      body: { email: ANN, password: PASSWORD },
      cookie,
    });
    expect(gone.status).toBe(200);
    const left = await w.env.DB.prepare(
      `select count(*) as "n" from "bag"`,
    ).first<{ n: number }>();
    expect(left?.n).toBe(0);
  });
});
