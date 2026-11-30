// Страницы «Privacy» и «Terms of Use» (шаг 3 фазы 5, PR 6б; ADR-0055). Тексты — Markdown-файлы
// apps/site/content/legal/{privacy,terms}.{en,ru}.md: их правят владелец и юрист, сайт только раскладывает.
// Разбор — тот же строгий, что у документации (ADR-0050). Первый блок файла — заголовок «#», второй —
// абзац с датой обновления, дальше — разделы «##». Ссылки — https, почта (mailto:) или страница сайта,
// якорь — только заголовка этой же страницы. Иначе — остановка сборки с подсказкой: сайт не должен молча
// показать сломанный юридический текст.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { DocBlock, Heading } from "./docs";
import type { Lang } from "./i18n";
import {
  type Block,
  type Inline,
  MarkdownError,
  parseMarkdown,
  plainText,
} from "./markdown";
import { slugger } from "./slug";

export const LEGAL_SLUGS = ["privacy", "terms"] as const;
export type LegalSlug = (typeof LEGAL_SLUGS)[number];

export interface LegalPage {
  slug: LegalSlug;
  lang: Lang;
  title: string;
  /** Строка с датой обновления — второй блок файла. */
  updated: string;
  blocks: DocBlock[];
  /** Якоря заголовков страницы (h2, h3), по порядку. */
  headings: Heading[];
}

/** Файл текста от корня репозитория. */
export const legalFile = (slug: LegalSlug, lang: Lang) =>
  `apps/site/content/legal/${slug}.${lang}.md`;

class LegalError extends Error {}

const stop = (file: string, message: string): never => {
  throw new LegalError(`СТОП: ${file}: ${message}`);
};

function inlineLinks(nodes: readonly Inline[]): string[] {
  return nodes.flatMap((node) =>
    node.type === "link"
      ? [node.href, ...inlineLinks(node.children)]
      : node.type === "strong"
        ? inlineLinks(node.children)
        : [],
  );
}

/** Все ссылки блоков — для проверки. */
function blockLinks(blocks: readonly Block[]): string[] {
  return blocks.flatMap((block) => {
    switch (block.type) {
      case "heading":
      case "paragraph":
        return inlineLinks(block.children);
      case "list":
        return block.items.flatMap((item) => blockLinks(item));
      case "table":
        return [...block.head, ...block.rows.flat()].flatMap((cell) =>
          inlineLinks(cell),
        );
      case "blockquote":
        return blockLinks(block.children);
      default:
        return [];
    }
  });
}

/** Страница сайта: путь без схемы, параметров и якоря, на языке страницы. */
const SITE_PATH = /^\/[a-z0-9/-]*$/;

/** Разобрать текст страницы; file — для сообщений об ошибках. */
export function parseLegal(
  text: string,
  slug: LegalSlug,
  lang: Lang,
  file = legalFile(slug, lang),
): LegalPage {
  let parsed: Block[];
  try {
    parsed = parseMarkdown(text);
  } catch (e) {
    if (e instanceof MarkdownError) return stop(file, e.message);
    throw e;
  }
  const [head, date, ...rest] = parsed;
  if (head?.type !== "heading" || head.depth !== 1) {
    return stop(file, "первая строка — заголовок страницы «# …»");
  }
  if (date?.type !== "paragraph") {
    return stop(file, "после заголовка — абзац с датой обновления");
  }
  const next = slugger();
  const blocks: DocBlock[] = rest.map((block) => {
    if (block.type !== "heading") return block;
    if (block.depth === 1) {
      return stop(file, `строка ${block.line}: второй заголовок «#»`);
    }
    return { ...block, id: next(plainText(block.children)) };
  });
  const headings = blocks.flatMap((b) =>
    b.type === "heading" && b.id && b.depth <= 3
      ? [{ depth: b.depth, id: b.id, text: plainText(b.children) }]
      : [],
  );
  const ids = new Set(headings.map((h) => h.id));
  const prefix = lang === "en" ? "" : `/${lang}`;
  for (const href of blockLinks(rest)) {
    if (href.startsWith("https://") || href.startsWith("mailto:")) continue;
    if (href.startsWith("#")) {
      if (!ids.has(decodeURIComponent(href.slice(1)))) {
        stop(file, `ссылка ${href}: такого заголовка на странице нет`);
      }
      continue;
    }
    if (!SITE_PATH.test(href)) {
      stop(
        file,
        `ссылка ${href}: можно https://…, mailto:… или страницу сайта вида /licenses`,
      );
    }
    const docs = href === "/docs" || href.startsWith("/docs/");
    if (!docs && prefix !== "" && !href.startsWith(`${prefix}/`)) {
      stop(
        file,
        `ссылка ${href}: со страницы на русском — на русскую страницу ${prefix}…`,
      );
    }
    if (prefix === "" && href.startsWith("/ru/")) {
      stop(file, `ссылка ${href}: со страницы на английском — на английскую`);
    }
  }
  return {
    slug,
    lang,
    title: plainText(head.children),
    updated: plainText(date.children),
    blocks,
    headings,
  };
}

const cache = new Map<string, LegalPage>();

/**
 * Страница для сборки. Файлы читаются при сборке, на сервере они не нужны — поэтому трассировка Next.js
 * путь не отслеживает (как у документации, `lib/docs.ts`). root — корень репозитория.
 */
export function legalPage(
  slug: LegalSlug,
  lang: Lang,
  root = join(process.cwd(), "..", ".."),
): LegalPage {
  const key = `${root}\n${slug}\n${lang}`;
  const cached = cache.get(key);
  if (cached) return cached;
  const file = legalFile(slug, lang);
  const page = parseLegal(
    readFileSync(join(/*turbopackIgnore: true*/ root, file), "utf8"),
    slug,
    lang,
    file,
  );
  cache.set(key, page);
  return page;
}
