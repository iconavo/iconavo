// Лента иконок в правой половине окна входа (макет «Авторизация / Регистрация / Забыли пароль», кадр
// «Frame 308», 7 декабря 2026; components/account/IconRibbon.tsx). Три ряда по 10 иконок, случайных из
// набора ниже, — при каждом открытии окна свои; одна иконка среднего ряда — жёлтая. Набор — Lucide: один
// стиль линий, лента смотрится ровно. Имена сверяет тест: все есть в data/lucide/icons.json.

export const RIBBON_ICONS = [
  "house",
  "search",
  "heart",
  "star",
  "settings",
  "user",
  "bell",
  "camera",
  "mail",
  "calendar",
  "cloud",
  "sun",
  "moon",
  "map-pin",
  "bookmark",
  "gift",
  "coffee",
  "rocket",
  "leaf",
  "flame",
  "zap",
  "globe",
  "image",
  "folder",
  "lock",
  "key",
  "shopping-cart",
  "truck",
  "phone",
  "message-circle",
  "send",
  "download",
  "link",
  "paperclip",
  "scissors",
  "palette",
  "brush",
  "layers",
  "puzzle",
  "trophy",
  "crown",
  "gem",
  "anchor",
  "compass",
  "umbrella",
  "apple",
  "cherry",
  "pizza",
  "car",
  "plane",
  "ship",
  "tree-pine",
  "mountain",
  "flower",
  "bird",
  "cat",
  "dog",
  "fish",
  "headphones",
  "gamepad-2",
  "tv",
  "watch",
  "thumbs-up",
  "eye",
  "sparkles",
  "feather",
  "battery",
  "wifi",
  "cpu",
  "database",
  "code",
  "terminal",
  "book-open",
  "graduation-cap",
  "briefcase",
  "lightbulb",
  "award",
  "flag",
  "hourglass",
  "sticker",
  "ghost",
].map((name) => `lucide:${name}`);

/** Иконок в ряду (одна копия ряда; для бесконечной ленты ряд рисуется дважды). */
export const RIBBON_PER_ROW = 10;
/** Рядов ленты. */
export const RIBBON_ROWS = 3;

export interface Ribbon {
  /** Имена иконок по рядам. */
  rows: string[][];
  /** Место жёлтой иконки в среднем ряду. */
  accent: number;
}

/** Ряды ленты: случайные иконки без повторов и жёлтая — в среднем ряду, ближе к правому краю, как в макете. */
export function ribbonOf(random: () => number = Math.random): Ribbon {
  const names = RIBBON_ICONS.slice();
  for (let i = names.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [names[i], names[j]] = [names[j] as string, names[i] as string];
  }
  const rows = Array.from({ length: RIBBON_ROWS }, (_, r) =>
    names.slice(r * RIBBON_PER_ROW, (r + 1) * RIBBON_PER_ROW),
  );
  return { rows, accent: 5 + Math.floor(random() * 3) };
}
