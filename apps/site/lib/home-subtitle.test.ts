import { describe, expect, it } from "vitest";
import { homeSubtitle } from "./format";
import { DICTIONARIES, type Lang } from "./i18n";

/** Пробелы в числах Intl ставит неразрывные — для сравнения с текстом владельца они обычные. */
const subtitle = (lang: Lang, icons: number, sets: number) =>
  homeSubtitle(lang, DICTIONARIES[lang].homeSubtitle, icons, sets).replace(
    /[\u00a0\u202f]/g,
    " ",
  );

describe("подзаголовок главной: что такое Iconavo (проверка бренда Google)", () => {
  it("английский — как утвердил владелец, числа из каталога", () => {
    expect(subtitle("en", 36_782, 5)).toBe(
      "Iconavo is a free catalog of 36,782 icons from 5 open-source families. Find an icon by meaning in any language and copy it as SVG, PNG or code.",
    );
    expect(subtitle("en", 1, 1)).toContain(
      "catalog of 1 icon from 1 open-source family.",
    );
  });

  it("русский — родительный падеж: «из 36 782 иконок пяти открытых наборов»", () => {
    expect(subtitle("ru", 36_782, 5)).toBe(
      "Iconavo — бесплатный каталог из 36 782 иконок пяти открытых наборов. Найдите иконку по смыслу на любом языке и скопируйте её как SVG, PNG или код.",
    );
    expect(subtitle("ru", 21, 1)).toContain(
      "из 21 иконки одного открытого набора.",
    );
    expect(subtitle("ru", 40_000, 21)).toContain(
      "из 40 000 иконок 21 открытого набора.",
    );
    expect(subtitle("ru", 40_000, 15)).toContain(
      "из 40 000 иконок 15 открытых наборов.",
    );
  });
});
