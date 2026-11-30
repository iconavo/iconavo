import { describe, expect, it } from "vitest";
import { tokenFromHash, UNSUBSCRIBE_PATH, unsubscribe } from "./unsubscribe";

const TOKEN = "Ab3_-".padEnd(32, "x");

describe("отписка от письма раз в неделю", () => {
  it("ключ — из части адреса после #t=; нет или не того вида — нет", () => {
    expect(tokenFromHash(`#t=${TOKEN}`)).toBe(TOKEN);
    expect(tokenFromHash(`t=${TOKEN}`)).toBe(TOKEN);
    expect(tokenFromHash("")).toBeUndefined();
    expect(tokenFromHash("#t=short")).toBeUndefined();
    expect(tokenFromHash(`#t=${TOKEN}x`)).toBeUndefined();
    expect(tokenFromHash(`#t=${TOKEN.replace("A", "+")}`)).toBeUndefined();
  });

  it("POST без cookie на адрес сервиса; 200 — готово, 400 и 404 — ссылка не работает, остальное — сбой", async () => {
    const calls: [string, RequestInit][] = [];
    const answer =
      (status: number) => async (url: string, init: RequestInit) => {
        calls.push([url, init]);
        return new Response(null, { status });
      };
    const service = "https://account.iconavo.dev";
    expect(await unsubscribe(service, TOKEN, answer(200))).toBe("done");
    expect(calls[0]).toEqual([
      `${service}${UNSUBSCRIBE_PATH}?token=${TOKEN}`,
      { method: "POST", credentials: "omit" },
    ]);
    expect(await unsubscribe(service, TOKEN, answer(404))).toBe("unknown");
    expect(await unsubscribe(service, TOKEN, answer(400))).toBe("unknown");
    expect(await unsubscribe(service, TOKEN, answer(429))).toBe("error");
    expect(await unsubscribe(service, TOKEN, answer(503))).toBe("error");
    expect(
      await unsubscribe(service, TOKEN, async () => {
        throw new TypeError("Failed to fetch");
      }),
    ).toBe("error");
  });
});
