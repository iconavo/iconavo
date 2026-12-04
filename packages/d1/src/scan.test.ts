import { describe, expect, it } from "vitest";
import { mainVerb, paramCount, statements, tokenize } from "./scan.js";

describe("разбор запроса", () => {
  // Липкое выражение в проверке первой буквы имени начинало с lastIndex прошлого поиска: каждый второй
  // :имя не находился, и прошлый разбор портил следующий (4 декабря 2026).
  it("каждый :имя, @имя и $имя — параметр, и каждый разбор — с чистого листа", () => {
    expect(paramCount(tokenize("select :a, :b, :c, :d"))).toBe(4);
    expect(paramCount(tokenize("select :a, :b, :c"))).toBe(3);
    expect(paramCount(tokenize("select :z"))).toBe(1);
    // Одно имя — один номер; :a и @a — разные имена, как у SQLite.
    expect(paramCount(tokenize("select :a, @a, $a, :a, ?"))).toBe(4);
    expect(
      tokenize("select @x, $y, :x").filter((t) => t.kind === "param"),
    ).toMatchObject([
      { index: 1, name: "@x" },
      { index: 2, name: "$y" },
      { index: 3, name: ":x" },
    ]);
  });

  it("главное слово запроса — и после общих табличных выражений", () => {
    const verb = (sql: string) => mainVerb(tokenize(sql));
    expect(verb("insert into t values (1)")).toBe("INSERT");
    expect(verb("WITH a AS (SELECT 1) DELETE FROM t")).toBe("DELETE");
    expect(
      verb(
        "with recursive n (i) as (select 1 union all select i + 1 from n), m as not materialized (select (1)) update t set x = 1",
      ),
    ).toBe("UPDATE");
    // Имя выражения — не главное слово, даже если оно похоже на него.
    expect(
      verb(
        'WITH "insert" AS (SELECT 1), replace AS (SELECT 2) SELECT * FROM replace',
      ),
    ).toBe("SELECT");
    expect(verb("WITH broken")).toBeUndefined();
  });

  it("запросы exec(): по «;» верхнего уровня, триггер — до «; END;», текст — от конца прошлого", () => {
    const sql =
      "SELECT ';' AS a; CREATE TEMP TRIGGER t AFTER INSERT ON a BEGIN SELECT CASE WHEN 1 THEN 2 END; END; ;SELECT 2";
    expect(statements(sql).map((p) => p.sql)).toEqual([
      "SELECT ';' AS a;",
      " CREATE TEMP TRIGGER t AFTER INSERT ON a BEGIN SELECT CASE WHEN 1 THEN 2 END; END;",
      "SELECT 2",
    ]);
    expect(statements(" -- только комментарий ; ")).toEqual([]);
  });
});
