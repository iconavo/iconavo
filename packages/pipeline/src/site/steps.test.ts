import { describe, expect, it } from "vitest";
import { SITE_STEPS } from "./check.js";
import { pickSteps, unknownSteps } from "./steps.js";

describe("шаги проверки сайта в одном запуске", () => {
  it("без --only и --skip — все шаги", () => {
    expect(pickSteps()).toBeUndefined();
  });

  it("--skip=canary и --only=canary вместе — все шаги, каждый ровно раз (задачи site и canary в CI)", () => {
    const site = pickSteps(undefined, ["canary"]) ?? [];
    const canary = pickSteps(["canary"]) ?? [];
    expect(canary).toEqual(["canary"]);
    expect(site).not.toContain("canary");
    expect([...site, ...canary].sort()).toEqual([...SITE_STEPS].sort());
  });

  it("порядок — как в SITE_STEPS, а не как в списке", () => {
    expect(pickSteps(["panel", "html"])).toEqual(["html", "panel"]);
  });

  it("неизвестные шаги называются", () => {
    expect(unknownSteps(["panel", "canry", "x"])).toEqual(["canry", "x"]);
  });
});
