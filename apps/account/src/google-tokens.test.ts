import { describe, expect, it } from "vitest";
import { createAuth, TOKEN_FIELDS, withoutTokens } from "./auth.js";
import { register, world } from "./fake.testing.js";
import { MIGRATIONS } from "./migrations.js";

const ANN = "ann@example.com";

describe("ключи Google не храним (6в, ADR-0055)", () => {
  it("withoutTokens: присланные поля ключей — null, остальные как есть", () => {
    expect(
      withoutTokens({
        accessToken: "a",
        idToken: "i",
        scope: "openid",
        providerId: "google",
      }),
    ).toEqual({
      accessToken: null,
      idToken: null,
      scope: "openid",
      providerId: "google",
    });
    expect(withoutTokens({ password: "hash" })).toEqual({ password: "hash" });
  });

  it("способ входа через Google записывается без ключей — и при создании, и при обновлении", async () => {
    const w = world();
    await register(w, ANN);
    const user = await w.env.DB.prepare(`select "id" from "user"`).first<{
      id: string;
    }>();
    const auth = createAuth(w.env, { waitUntil: () => {}, log: () => {} });
    const ctx = await auth.$context;
    const account = await ctx.internalAdapter.createAccount({
      userId: user?.id ?? "",
      providerId: "google",
      accountId: "google-sub",
      accessToken: "ya29.secret-access",
      refreshToken: "1//secret-refresh",
      idToken: "eyJ.secret.id",
      accessTokenExpiresAt: new Date(Date.now() + 3_600_000),
      refreshTokenExpiresAt: new Date(Date.now() + 86_400_000),
      scope: "openid,email,profile",
    });
    await ctx.internalAdapter.updateAccount(account.id, {
      accessToken: "ya29.again",
      idToken: "eyJ.again",
    });
    const row = await w.env.DB.prepare(
      `select * from "account" where "providerId" = 'google'`,
    ).first<Record<string, unknown>>();
    for (const field of TOKEN_FIELDS) expect(row?.[field]).toBeNull();
    expect(row?.scope).toBe("openid,email,profile");
  });

  it("миграция 7 стирает ключи, сохранённые раньше; пароль не трогает", async () => {
    const w = world();
    await register(w, ANN);
    const now = new Date().toISOString();
    await w.env.DB.prepare(
      `insert into "account" ("id", "accountId", "providerId", "userId", "accessToken", "refreshToken", "idToken", "accessTokenExpiresAt", "refreshTokenExpiresAt", "createdAt", "updatedAt") select 'g-' || "id", 'google-sub', 'google', "id", 'tok', 'ref', 'idt', ?, ?, ?, ? from "user"`,
    )
      .bind(now, now, now, now)
      .run();
    for (const sql of MIGRATIONS.find((m) => m.id === 7)?.statements ?? []) {
      await w.env.DB.prepare(sql).run();
    }
    const google = await w.env.DB.prepare(
      `select * from "account" where "providerId" = 'google'`,
    ).first<Record<string, unknown>>();
    for (const field of TOKEN_FIELDS) expect(google?.[field]).toBeNull();
    const credential = await w.env.DB.prepare(
      `select "password" from "account" where "providerId" = 'credential'`,
    ).first<{ password: string | null }>();
    expect(credential?.password).toBeTruthy();
  });
});
