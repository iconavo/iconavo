// Части визуального сравнения (ускорение CI, 9 декабря 2026, ADR-0035): pnpm visual --part=i/n
// сравнивает i-ю из n частей страниц. В Chrome сравнение идёт в 6–8 раз дольше, чем в Firefox и WebKit,
// и в CI его половины идут на двух машинах параллельно. Страницы всех наборов идут по порядку, и части
// достаётся каждая n-я: части выходят поровну, а новый набор делится между ними сам.

import { CHUNK } from "./config.js";

/** Часть страниц: i-я из n. */
export interface VisualPart {
  index: number;
  count: number;
}

/** Всё сравнение — одна часть. */
export const WHOLE: VisualPart = { index: 1, count: 1 };

/** «i/n» → часть; 0, i больше n и больше двух цифр — не часть. */
export function parsePart(text: string): VisualPart | undefined {
  const m = /^([1-9][0-9]?)\/([1-9][0-9]?)$/.exec(text);
  if (m === null) return undefined;
  const index = Number(m[1]);
  const count = Number(m[2]);
  return index <= count ? { index, count } : undefined;
}

/** Подпись части для отчётов: «часть 1 из 2»; всё сравнение — пустая строка. */
export const partLabel = (part: VisualPart) =>
  part.count === 1 ? "" : `часть ${part.index} из ${part.count}`;

/**
 * Страницы части по наборам — начала страниц (`from`) каждого набора: наборы — по порядку, у каждого
 * страницы по CHUNK имён, части — каждая n-я страница, начиная с i-й.
 */
export function partPages(
  sizes: readonly number[],
  part: VisualPart = WHOLE,
): number[][] {
  let page = 0;
  return sizes.map((size) => {
    const froms: number[] = [];
    for (let from = 0; from < size; from += CHUNK) {
      if (page % part.count === part.index - 1) froms.push(from);
      page++;
    }
    return froms;
  });
}
