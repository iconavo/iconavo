import { describe, expect, it } from "vitest";
import { CLEANUP_CRON, DIGEST } from "./config.js";
import { sendDigest, weekOf } from "./digest.js";
import { digestMail, weekRange } from "./digest-mail.js";
import type { MailMessage } from "./env.js";
import {
  fakeApi,
  mailRejection,
  register,
  SERVICE,
  SITE,
  type World,
  world,
} from "./fake.testing.js";
import worker from "./index.js";
import { SUBSCRIPTIONS_PATH } from "./subscriptions.js";
import { UNSUBSCRIBE_PATH } from "./unsubscribe.js";

/** Понедельник 7 декабря 2026, 07:00 UTC: неделя писем — 30 ноября … 6 декабря. */
const MONDAY = Date.parse("2026-12-07T07:00:00Z");
const WEEK = 7 * 86_400_000;

const RELEASES = [
  // Раньше недели — не в письмо.
  {
    prefix: "lucide",
    version: "l1",
    previous: "l0",
    date: "2026-11-29T11:56:16Z",
    added: ["too-early"],
  },
  {
    prefix: "lucide",
    version: "l2",
    previous: "l1",
    date: "2026-12-01T03:30:00Z",
    added: ["house-plus", "rocket"],
    changed: ["house"],
    aliases: { "home-old": "house" },
  },
  {
    prefix: "lucide",
    version: "l3",
    previous: "l2",
    date: "2026-12-04T03:30:00Z",
    added: [
      "cloud-alert",
      "file-heart",
      "map-pin-check",
      "badge-plus",
      "bell-dot",
      "cat",
      "dog",
      "fish",
      "bird",
    ],
    restored: ["egg"],
    changed: ["house", "star"],
    renamed: { "old-x": "x" },
    hidden: ["circle-parking"],
  },
  // Понедельник после недели, до письма — в следующее письмо.
  {
    prefix: "lucide",
    version: "l4",
    previous: "l3",
    date: "2026-12-07T03:30:00Z",
    added: ["next-week"],
  },
  {
    prefix: "ph",
    version: "p2",
    previous: "p1",
    date: "2026-12-05T10:00:00Z",
    added: ["seal-warning", "shield-plus"],
  },
  // Первый выпуск набора — загрузка в каталог, не обновление.
  {
    prefix: "newset",
    version: "n1",
    date: "2026-12-02T10:00:00Z",
    added: ["a", "b"],
  },
  {
    prefix: "tabler",
    version: "t2",
    previous: "t1",
    date: "2026-11-20T10:00:00Z",
    added: ["old"],
  },
];

const NAMES = {
  lucide: "Lucide",
  ph: "Phosphor",
  tabler: "Tabler Icons",
  newset: "New Set",
};

const quiet = () => {};

/** Мир с edge API и подписанными людьми; журнал выпусков можно менять между запусками. */
async function people(releases: Record<string, unknown>[] = RELEASES) {
  const api = fakeApi(releases, NAMES);
  const w = world({ API: api });
  const follow = async (
    email: string,
    sets: string[],
    locale = "en",
  ): Promise<string> => {
    const cookie = await register(w, email, "correct horse 1", locale);
    for (const set of sets) {
      await w.send(SUBSCRIPTIONS_PATH, { body: { set, on: true }, cookie });
    }
    return cookie;
  };
  return { w, api, follow };
}

const lettersTo = (mail: readonly MailMessage[], to: string) =>
  mail.filter((m) => m.to === to && m.headers?.["List-Unsubscribe"]);

const tokenOf = (m: MailMessage | undefined): string =>
  /#t=([A-Za-z0-9_-]{32})$/m.exec(m?.text ?? "")?.[1] ?? "";

/**
 * Почта мира с вмешательством в письма недели: hook зовётся перед каждым и может вернуть код ошибки Email
 * Service. Ответ — кому письмо недели пробовали отправить, по порядку.
 */
function interceptDigest(
  w: World,
  hook: (m: MailMessage) => Promise<string | undefined> | string | undefined,
): string[] {
  const original = w.env.EMAIL;
  const attempts: string[] = [];
  w.env.EMAIL = {
    send: async (m) => {
      if (m.headers?.["List-Unsubscribe"]) {
        attempts.push(m.to);
        const code = await hook(m);
        if (code !== undefined) throw Object.assign(new Error(code), { code });
      }
      if (original === undefined) throw new Error("у мира нет почты");
      return original.send(m);
    },
  };
  return attempts;
}

/** Выпуск Lucide для журналов отдельных тестов. */
const lucide = (version: string, date: string, added: string[]) => ({
  prefix: "lucide",
  version,
  previous: `${version}-prev`,
  date,
  added,
});

describe("неделя письма", () => {
  it("прошлая календарная неделя UTC; повторы того же понедельника — та же неделя", () => {
    const week = weekOf(MONDAY);
    expect(week).toEqual({
      id: "2026-12-07",
      from: Date.parse("2026-11-30T00:00:00Z"),
      to: Date.parse("2026-12-07T00:00:00Z"),
    });
    expect(weekOf(MONDAY + 3 * 3_600_000)).toEqual(week);
    expect(weekOf(Date.parse("2026-12-06T23:59:59Z")).id).toBe("2026-11-30");
  });

  it("неделя словами на двух языках", () => {
    const same = {
      from: Date.parse("2026-11-23"),
      to: Date.parse("2026-11-30"),
    };
    const across = weekOf(MONDAY);
    expect(weekRange("en", same)).toBe("23–29 November");
    expect(weekRange("ru", same)).toBe("23–29 ноября");
    expect(weekRange("en", across)).toBe("30 November – 6 December");
    expect(weekRange("ru", across)).toBe("30 ноября – 6 декабря");
  });
});

describe("письмо недели", () => {
  const base = {
    to: "ann@example.com",
    week: weekOf(MONDAY),
    site: "https://iconavo.dev",
    service: "https://account.iconavo.dev",
    token: "A".repeat(32),
  };
  const lucide = {
    set: "lucide",
    name: "Lucide",
    releases: 2,
    added: [
      "cloud-alert",
      "file-heart",
      "map-pin-check",
      "badge-plus",
      "bell-dot",
      "cat",
      "dog",
      "fish",
      "bird",
      "egg",
      "house-plus",
      "rocket",
    ],
    changed: 2,
    renamed: 2,
    removed: 1,
  };
  const ph = {
    set: "ph",
    name: "Phosphor",
    releases: 1,
    added: ["seal-warning", "shield-plus"],
    changed: 0,
    renamed: 0,
    removed: 0,
  };

  it("по-английски: тема, наборы, имена и «and N more», ссылки, отписка; только текст", () => {
    const m = digestMail({ ...base, locale: "en", sets: [ph, lucide] });
    expect(m.subject).toBe("Iconavo: 14 new icons in Phosphor and Lucide");
    expect(m.html).toBeUndefined();
    expect(m.text).toBe(
      [
        "Updates in the icon sets you follow, 30 November – 6 December.",
        "",
        "Phosphor — 1 update",
        "New icons (2): seal-warning, shield-plus",
        "https://iconavo.dev/subscribed?set=ph",
        "",
        "Lucide — 2 updates",
        "New icons (12): cloud-alert, file-heart, map-pin-check, badge-plus, bell-dot, cat, dog, fish and 4 more",
        "Changed: 2 · Renamed: 2 · Removed: 1",
        "https://iconavo.dev/subscribed?set=lucide",
        "",
        "All updates: https://iconavo.dev/subscribed",
        "",
        "—",
        "You get this email because you follow icon sets on Iconavo.",
        `Stop these weekly emails: https://iconavo.dev/unsubscribe#t=${"A".repeat(32)}`,
        "Email settings: https://iconavo.dev/account",
        "",
      ].join("\n"),
    );
    expect(m.headers).toEqual({
      "List-Unsubscribe": `<https://account.iconavo.dev${UNSUBSCRIBE_PATH}?token=${"A".repeat(32)}&lang=en>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    });
    expect(mailRejection(m)).toBeUndefined();
  });

  it("по-русски: формы слов, «и ещё N», ссылки /ru", () => {
    const m = digestMail({ ...base, locale: "ru", sets: [ph, lucide] });
    expect(m.subject).toBe("Iconavo: 14 новых иконок в Phosphor и Lucide");
    expect(m.text).toContain(
      "Обновления наборов, на которые вы подписаны, 30 ноября – 6 декабря.",
    );
    expect(m.text).toContain("Phosphor — 1 обновление");
    expect(m.text).toContain("Lucide — 2 обновления");
    expect(m.text).toContain("dog, fish и ещё 4");
    expect(m.text).toContain("Изменены: 2 · Переименованы: 2 · Удалены: 1");
    expect(m.text).toContain("https://iconavo.dev/ru/subscribed?set=lucide");
    expect(m.text).toContain(
      `Больше не присылать: https://iconavo.dev/ru/unsubscribe#t=${"A".repeat(32)}`,
    );
    expect(m.headers?.["List-Unsubscribe"]).toContain("&lang=ru>");
    const five = digestMail({
      ...base,
      locale: "ru",
      sets: [{ ...ph, releases: 5, added: ["a"] }],
    });
    expect(five.subject).toBe("Iconavo: 1 новая иконка в Phosphor");
    expect(five.text).toContain("Phosphor — 5 обновлений");
  });

  it("без новых иконок — «updates in»; три набора и больше — «and N more sets»", () => {
    const changedOnly = { ...ph, added: [], changed: 3 };
    const en = digestMail({ ...base, locale: "en", sets: [changedOnly] });
    expect(en.subject).toBe("Iconavo: updates in Phosphor");
    expect(en.text).not.toContain("New icons");
    expect(en.text).toContain("Changed: 3\n");
    const three = [ph, lucide, { ...ph, set: "tabler", name: "Tabler Icons" }];
    expect(digestMail({ ...base, locale: "en", sets: three }).subject).toBe(
      "Iconavo: 16 new icons in Phosphor, Lucide and 1 more set",
    );
    expect(digestMail({ ...base, locale: "ru", sets: three }).subject).toBe(
      "Iconavo: 16 новых иконок в Phosphor, Lucide и ещё 1 набор",
    );
  });
});

describe("рассылка недели", () => {
  it("кому: письмо включено, почта подтверждена, есть выпуски подписанных наборов", async () => {
    const { w, follow } = await people();
    await follow("ann@example.com", ["lucide", "ph", "newset"]);
    await follow("bob@example.com", ["tabler"], "ru");
    const cat = await follow("cat@example.com", ["lucide"]);
    await w.send("/api/account/profile", {
      body: { digest: false },
      cookie: cat,
    });
    await follow("dan@example.com", ["lucide"]);
    await w.env.DB.prepare(
      `update "user" set "emailVerified" = 0 where "email" = ?`,
    )
      .bind("dan@example.com")
      .run();
    await follow("eve@example.com", []);
    const report = await sendDigest(w.env, MONDAY, quiet);
    expect(report).toEqual({
      week: "2026-12-07",
      sent: 1,
      quiet: 1,
      rejected: 0,
      failed: 0,
      stopped: false,
    });
    const [letter, ...more] = lettersTo(w.mail, "ann@example.com");
    expect(more).toEqual([]);
    expect(letter?.subject).toBe(
      "Iconavo: 14 new icons in Phosphor and Lucide",
    );
    expect(letter?.text).toContain(`${SITE}/subscribed?set=lucide`);
    expect(letter?.text).not.toContain("New Set");
    expect(letter?.text).not.toContain("too-early");
    expect(letter?.text).not.toContain("next-week");
    expect(letter?.headers?.["List-Unsubscribe"]).toBe(
      `<${SERVICE}${UNSUBSCRIBE_PATH}?token=${tokenOf(letter)}&lang=en>`,
    );
    for (const nobody of ["bob", "cat", "dan", "eve"]) {
      expect(lettersTo(w.mail, `${nobody}@example.com`)).toEqual([]);
    }
  });

  it("одно письмо в неделю: повтор того же понедельника ничего не шлёт; ключ отписки — прежний", async () => {
    const { w, follow } = await people();
    await follow("ann@example.com", ["lucide"]);
    await sendDigest(w.env, MONDAY, quiet);
    const first = lettersTo(w.mail, "ann@example.com")[0];
    const again = await sendDigest(w.env, MONDAY + 3_600_000, quiet);
    expect([again.sent, again.quiet]).toEqual([0, 0]);
    // Следующая неделя: выпуск утра понедельника — письмо с тем же ключом отписки.
    const next = await sendDigest(w.env, MONDAY + WEEK, quiet);
    expect(next.sent).toBe(1);
    const second = lettersTo(w.mail, "ann@example.com")[1];
    expect(second?.text).toContain("next-week");
    expect(tokenOf(second)).toBe(tokenOf(first));
    // Ещё через неделю выпусков нет — письма нет, неделя отмечена.
    const empty = await sendDigest(w.env, MONDAY + 2 * WEEK, quiet);
    expect([empty.sent, empty.quiet]).toEqual([0, 1]);
    expect(lettersTo(w.mail, "ann@example.com")).toHaveLength(2);
  });

  it("письмо не ушло — неделя не отмечена, следующий запуск шлёт; три сбоя подряд — остановка", async () => {
    const { w, follow } = await people();
    for (const name of ["ann", "bob", "cat", "dan"]) {
      await follow(`${name}@example.com`, ["lucide"]);
    }
    const sent: string[] = [];
    let fail = 3;
    const logs: string[] = [];
    w.env.EMAIL = {
      send: async (m) => {
        if (!m.headers?.["List-Unsubscribe"]) return {};
        if (fail-- > 0) {
          throw Object.assign(new Error("квота"), {
            code: "E_DAILY_LIMIT_EXCEEDED",
          });
        }
        sent.push(m.to);
        return {};
      },
    };
    const first = await sendDigest(w.env, MONDAY, (line) => logs.push(line));
    expect(first).toMatchObject({ sent: 0, failed: 3, stopped: true });
    expect(logs.join("\n")).toContain("E_DAILY_LIMIT_EXCEEDED");
    expect(logs.join("\n")).not.toContain("@");
    const second = await sendDigest(w.env, MONDAY + 3_600_000, quiet);
    expect(second).toMatchObject({ sent: 4, failed: 0, stopped: false });
    expect(sent.sort()).toEqual([
      "ann@example.com",
      "bob@example.com",
      "cat@example.com",
      "dan@example.com",
    ]);
  });

  it("edge API не ответил — никого не отметили, следующий запуск шлёт", async () => {
    const { w, api, follow } = await people();
    await follow("ann@example.com", ["lucide"]);
    api.status = 503;
    await expect(sendDigest(w.env, MONDAY, quiet)).rejects.toThrow("503");
    api.status = 200;
    expect((await sendDigest(w.env, MONDAY, quiet)).sent).toBe(1);
    expect(api.calls).toContain("/changelog");
  });

  it("расписание: понедельник — письмо, ежедневное — уборка", async () => {
    const { w, follow } = await people();
    await follow("ann@example.com", ["lucide"]);
    await worker.scheduled({ cron: CLEANUP_CRON }, w.env);
    expect(lettersTo(w.mail, "ann@example.com")).toEqual([]);
    await worker.scheduled({ cron: DIGEST.cron, scheduledTime: MONDAY }, w.env);
    expect(lettersTo(w.mail, "ann@example.com")).toHaveLength(1);
  });

  it("расписание письма в написании Cloudflare (регистр, номер дня) — всё равно письмо, а не уборка", async () => {
    for (const cron of ["0 7-10 * * mon", "0 7-10 * * 2"]) {
      const { w, follow } = await people();
      await follow("ann@example.com", ["lucide"]);
      await worker.scheduled({ cron, scheduledTime: MONDAY }, w.env);
      expect(lettersTo(w.mail, "ann@example.com")).toHaveLength(1);
    }
  });

  it("первый запуск записывает историю по датам выпусков: в письмо — только неделя письма, утро понедельника — через неделю", async () => {
    const { w, follow } = await people();
    await follow("ann@example.com", ["lucide", "tabler"]);
    await sendDigest(w.env, MONDAY, quiet);
    const rows = await w.env.DB.prepare(
      `select "set", "version", "week" from "digest_releases" order by "set", "version"`,
    ).all();
    // Первый выпуск набора (newset) — не обновление: его нет.
    expect(rows.results).toEqual([
      { set: "lucide", version: "l1", week: "2026-11-30" },
      { set: "lucide", version: "l2", week: "2026-12-07" },
      { set: "lucide", version: "l3", week: "2026-12-07" },
      { set: "lucide", version: "l4", week: "2026-12-14" },
      { set: "ph", version: "p2", week: "2026-12-07" },
      { set: "tabler", version: "t2", week: "2026-11-23" },
    ]);
    const [first] = lettersTo(w.mail, "ann@example.com");
    expect(first?.subject).toBe("Iconavo: 12 new icons in Lucide");
    expect(first?.text).not.toContain("too-early");
    expect(first?.text).not.toContain("next-week");
    await sendDigest(w.env, MONDAY + WEEK, quiet);
    const second = lettersTo(w.mail, "ann@example.com")[1];
    expect(second?.subject).toBe("Iconavo: 1 new icon in Lucide");
    expect(second?.text).toContain("next-week");
  });

  it("выпуск появился в журнале после письма своей недели (PR робота ждал одобрения) — в письме следующей недели", async () => {
    const journal = [lucide("l2", "2026-12-01T03:30:00Z", ["rocket"])];
    const { w, follow } = await people(journal);
    await follow("ann@example.com", ["lucide"]);
    expect((await sendDigest(w.env, MONDAY, quiet)).sent).toBe(1);
    // Робот собрал выпуск в четверг недели письма, а слили его во вторник после письма.
    journal.unshift(lucide("l3", "2026-12-03T03:17:00Z", ["late-icon"]));
    // Выпуск утра понедельника, который сервис увидел до письма, — в это же письмо.
    journal.unshift(lucide("l4", "2026-12-14T03:30:00Z", ["monday-icon"]));
    expect((await sendDigest(w.env, MONDAY + WEEK, quiet)).sent).toBe(1);
    const second = lettersTo(w.mail, "ann@example.com")[1];
    expect(second?.text).toContain("Lucide — 2 updates");
    expect(second?.text).toContain("New icons (2): monday-icon, late-icon");
    expect(second?.text).not.toContain("rocket");
  });

  it("выпуск, который сервис увидел в повторе запуска, когда письмо недели уже кому-то ушло, — всем через неделю", async () => {
    const journal = [lucide("l2", "2026-12-01T03:30:00Z", ["rocket"])];
    const { w, follow } = await people(journal);
    await follow("ann@example.com", ["lucide"]);
    await follow("bob@example.com", ["lucide"]);
    let bobFails = 1;
    interceptDigest(w, (m) =>
      m.to === "bob@example.com" && bobFails-- > 0
        ? "E_INTERNAL_SERVER_ERROR"
        : undefined,
    );
    expect(await sendDigest(w.env, MONDAY, quiet)).toMatchObject({
      sent: 1,
      failed: 1,
    });
    // Между 07:00 и 08:00 слили выпуск, собранный в четверг недели письма.
    journal.unshift(lucide("l3", "2026-12-03T03:17:00Z", ["late-icon"]));
    expect(await sendDigest(w.env, MONDAY + 3_600_000, quiet)).toMatchObject({
      sent: 1,
      failed: 0,
    });
    const bob = lettersTo(w.mail, "bob@example.com");
    expect(bob).toHaveLength(1);
    expect(bob[0]?.text).toContain("rocket");
    expect(bob[0]?.text).not.toContain("late-icon");
    expect((await sendDigest(w.env, MONDAY + WEEK, quiet)).sent).toBe(2);
    for (const to of ["ann@example.com", "bob@example.com"]) {
      const next = lettersTo(w.mail, to)[1];
      expect(next?.text).toContain("late-icon");
      expect(next?.text).not.toContain("rocket");
    }
  });

  it("адрес в списке подавления: неделя отмечена, повтора нет, в сбои подряд не идёт — трое таких первыми не задерживают остальных", async () => {
    const { w, follow } = await people();
    const everyone = ["ann", "bob", "cat", "dan", "eve"].map(
      (name) => `${name}@example.com`,
    );
    for (const email of everyone) await follow(email, ["lucide"]);
    // Первые трое по порядку номеров — в списке подавления Email Service (жалоба, жёсткий отказ).
    const { results } = await w.env.DB.prepare(
      `select "email" from "user" order by "id" limit 3`,
    ).all<{ email: string }>();
    const suppressed = new Set(results.map((r) => r.email));
    const attempts = interceptDigest(w, (m) =>
      suppressed.has(m.to) ? "E_RECIPIENT_SUPPRESSED" : undefined,
    );
    const logs: string[] = [];
    expect(await sendDigest(w.env, MONDAY, (line) => logs.push(line))).toEqual({
      week: "2026-12-07",
      sent: 2,
      quiet: 0,
      rejected: 3,
      failed: 0,
      stopped: false,
    });
    expect(logs.join("\n")).toContain("E_RECIPIENT_SUPPRESSED");
    expect(logs.join("\n")).toContain("адрес отклонён 3");
    expect(logs.join("\n")).not.toContain("@");
    // Повторы того же понедельника отклонённым не пишут.
    expect(await sendDigest(w.env, MONDAY + 3_600_000, quiet)).toMatchObject({
      sent: 0,
      rejected: 0,
      failed: 0,
    });
    for (const email of everyone) {
      const tries = attempts.filter((to) => to === email);
      expect([email, tries.length]).toEqual([email, 1]);
      expect(lettersTo(w.mail, email)).toHaveLength(
        suppressed.has(email) ? 0 : 1,
      );
    }
  });

  it("отписка, пока шёл запуск, — письма нет", async () => {
    const { w, follow } = await people();
    const tokens = new Map([
      ["ann@example.com", "A".repeat(32)],
      ["bob@example.com", "B".repeat(32)],
    ]);
    for (const [email, token] of tokens) {
      await follow(email, ["lucide"]);
      // Ключ отписки — из письма прошлой недели.
      await w.env.DB.prepare(
        `update "user" set "digestToken" = ? where "email" = ?`,
      )
        .bind(token, email)
        .run();
    }
    let off = "";
    let offStatus = 0;
    interceptDigest(w, async (m) => {
      if (off !== "") return undefined;
      // Первое письмо запуска уходит, а второй человек тем временем жмёт «Отписаться» в письме прошлой недели.
      off = m.to === "ann@example.com" ? "bob@example.com" : "ann@example.com";
      offStatus = (
        await w.send(`${UNSUBSCRIBE_PATH}?token=${tokens.get(off)}&lang=en`, {
          origin: null,
          type: "application/x-www-form-urlencoded",
          raw: "List-Unsubscribe=One-Click",
        })
      ).status;
      return undefined;
    });
    expect(await sendDigest(w.env, MONDAY, quiet)).toMatchObject({
      sent: 1,
      quiet: 0,
      failed: 0,
    });
    expect(offStatus).toBe(200);
    expect(lettersTo(w.mail, off)).toEqual([]);
    expect((await sendDigest(w.env, MONDAY + 3_600_000, quiet)).sent).toBe(0);
    expect(lettersTo(w.mail, off)).toEqual([]);
  });
});

describe("отписка (List-Unsubscribe, RFC 8058)", () => {
  async function subscribed() {
    const { w, follow } = await people();
    const cookie = await follow("ann@example.com", ["lucide"]);
    await sendDigest(w.env, MONDAY, quiet);
    const token = tokenOf(lettersTo(w.mail, "ann@example.com")[0]);
    expect(token).toHaveLength(32);
    const digest = async () =>
      (await w.send("/api/account/me", { cookie })).json?.digest;
    return { w, cookie, token, digest };
  }

  it("кнопка почты: POST без Origin и с телом формы выключает только письмо", async () => {
    const { w, token, digest } = await subscribed();
    expect(await digest()).toBe(true);
    const off = await w.send(`${UNSUBSCRIBE_PATH}?token=${token}&lang=en`, {
      origin: null,
      type: "application/x-www-form-urlencoded",
      raw: "List-Unsubscribe=One-Click",
    });
    expect([off.status, off.json]).toEqual([200, { ok: true }]);
    expect(await digest()).toBe(false);
    const sets = await w.env.DB.prepare(
      `select count(*) as "n" from "subscriptions"`,
    ).first<{ n: number }>();
    expect(sets?.n).toBe(1);
    // Выключено — письма следующей недели нет.
    expect((await sendDigest(w.env, MONDAY + WEEK, quiet)).sent).toBe(0);
  });

  it("страница сайта: POST с Origin сайта — то же, с CORS", async () => {
    const { w, token, digest } = await subscribed();
    const off = await w.send(`${UNSUBSCRIBE_PATH}?token=${token}`, {
      method: "POST",
      raw: "",
      type: "text/plain",
    });
    expect(off.status).toBe(200);
    expect(off.res.headers.get("access-control-allow-origin")).toBe(SITE);
    expect(await digest()).toBe(false);
  });

  it("неверный ключ — 400, чужой — 404; другие адреса без Origin сайта — по-прежнему 403", async () => {
    const { w } = await subscribed();
    const post = (query: string) =>
      w.send(`${UNSUBSCRIBE_PATH}${query}`, {
        origin: null,
        method: "POST",
        raw: "List-Unsubscribe=One-Click",
        type: "application/x-www-form-urlencoded",
      });
    expect((await post("")).json?.code).toBe("INVALID_TOKEN");
    expect((await post("?token=short")).status).toBe(400);
    const unknown = await post(`?token=${"B".repeat(32)}`);
    expect([unknown.status, unknown.json?.code]).toEqual([
      404,
      "UNKNOWN_TOKEN",
    ]);
    const other = await w.send(SUBSCRIPTIONS_PATH, {
      origin: null,
      body: { set: "ph", on: true },
    });
    expect(other.status).toBe(403);
  });

  it("GET — переход на страницу сайта с кнопкой, на языке письма; без ключа — без #", async () => {
    const { w, token, digest } = await subscribed();
    const en = await w.send(`${UNSUBSCRIBE_PATH}?token=${token}&lang=en`, {
      origin: null,
    });
    expect([en.status, en.res.headers.get("location")]).toEqual([
      303,
      `${SITE}/unsubscribe#t=${token}`,
    ]);
    const ru = await w.send(`${UNSUBSCRIBE_PATH}?token=${token}&lang=ru`, {
      origin: null,
    });
    expect(ru.res.headers.get("location")).toBe(
      `${SITE}/ru/unsubscribe#t=${token}`,
    );
    const broken = await w.send(`${UNSUBSCRIBE_PATH}?token=x`, {
      origin: null,
    });
    expect(broken.res.headers.get("location")).toBe(`${SITE}/unsubscribe`);
    // Переход письмо не выключает.
    expect(await digest()).toBe(true);
  });

  it("удалён аккаунт — ключ больше не действует", async () => {
    const { w, cookie, token } = await subscribed();
    await w.send("/api/account/delete", {
      body: { email: "ann@example.com", password: "correct horse 1" },
      cookie,
    });
    const gone = await w.send(`${UNSUBSCRIBE_PATH}?token=${token}`, {
      origin: null,
      method: "POST",
      raw: "",
      type: "text/plain",
    });
    expect(gone.status).toBe(404);
  });
});
