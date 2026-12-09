"use client";

import { Icon } from "@iconavo-ui/react";
import { useEffect, useRef, useState } from "react";
import "../../lib/iconavo";
import { DICTIONARIES, type Lang } from "../../lib/i18n";
import { ribbonOf } from "../../lib/ribbon";
import { Logo } from "../shell/Logo";

/** Скорость ленты, px в секунду, и доля скорости, пока курсор над лентой. */
const SPEED = 30;
const SLOW = 0.2;
/** Сколько скорости набирается за кадр, пока лента замедляется или разгоняется. */
const EASE = 0.08;

/**
 * Правая половина окна входа (макет «Авторизация / Регистрация / Забыли пароль», кадр «Frame 308», 7 декабря
 * 2026): логотип, лента иконок и «Icons that actually match». Лента бесконечная: верхний и нижний ряды едут
 * влево, средний — вправо (каждый ряд нарисован дважды, и сдвиг на ширину ряда незаметен). Курсор над
 * лентой — она плавно замедляется до пятой части скорости. Иконка под курсором — с жёлтой рамкой, а её имя —
 * в подписи внизу (вариант C, решение владельца 7 декабря 2026). Иконки — случайные (lib/ribbon.ts), при
 * каждом открытии окна свои. «Уменьшить движение» — лента стоит. Половина декоративная: её контейнер в
 * окне — aria-hidden, фокуса и щелчков у плиток нет. Лента едет, только пока видна (IntersectionObserver);
 * ряды меряются при первом показе.
 */
export function IconRibbon({ lang }: { lang: Lang }) {
  const t = DICTIONARIES[lang];
  const [{ rows, accent }] = useState(() => ribbonOf());
  const [named, setNamed] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const speed = useRef<((rate: number) => void) | undefined>(undefined);

  useEffect(() => {
    const ribbon = box.current;
    if (
      ribbon === null ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }
    // Ряды меряются и лента запускается, когда она впервые видна. Окно входа — <dialog>, и эффекты детей идут
    // раньше эффекта окна с showModal(): у ещё закрытого окна нет раскладки, ширина ряда — 0, и лента «ехала»
    // на 6 px (8 декабря 2026). В режиме разработки React запускает эффекты дважды — там этого не было видно.
    let animations: Animation[] = [];
    const start = () => {
      const tracks = [...ribbon.querySelectorAll<HTMLElement>(".ribbon-track")];
      if (tracks.some((track) => track.scrollWidth === 0)) return;
      animations = tracks.map((track, row) => {
        // Ширина одной копии ряда — с зазором после последней плитки: сдвиг на неё возвращает тот же вид.
        const gap = Number.parseFloat(getComputedStyle(track).columnGap) || 0;
        const period = (track.scrollWidth + gap) / 2;
        const left = [
          { transform: "translateX(0)" },
          { transform: `translateX(${-period}px)` },
        ];
        const animation = track.animate(row % 2 === 1 ? left.reverse() : left, {
          duration: (period / SPEED) * 1000,
          iterations: Number.POSITIVE_INFINITY,
        });
        animation.playbackRate = rate;
        return animation;
      });
    };
    let rate = 1;
    let target = 1;
    let frame = 0;
    const step = () => {
      rate += (target - rate) * EASE;
      if (Math.abs(target - rate) < 0.004) rate = target;
      for (const animation of animations) animation.playbackRate = rate;
      frame = rate === target ? 0 : requestAnimationFrame(step);
    };
    speed.current = (to) => {
      target = to;
      if (frame === 0) frame = requestAnimationFrame(step);
    };
    // Окно закрыто (или телефон: там половины нет) — лента не крутится зря.
    const seen = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting && animations.length === 0) start();
      for (const animation of animations) {
        if (entry?.isIntersecting) animation.play();
        else animation.pause();
      }
    });
    seen.observe(ribbon);
    return () => {
      speed.current = undefined;
      cancelAnimationFrame(frame);
      seen.disconnect();
      for (const animation of animations) animation.cancel();
    };
  }, []);

  return (
    <>
      <Logo className="ribbon-logo" />
      <div
        ref={box}
        className="ribbon"
        onPointerEnter={() => speed.current?.(SLOW)}
        onPointerLeave={() => {
          speed.current?.(1);
          setNamed(null);
        }}
        onPointerOver={(event) => {
          const tile = (event.target as Element).closest<HTMLElement>(
            ".ribbon-tile",
          );
          if (tile?.dataset.name) setNamed(tile.dataset.name);
        }}
      >
        {rows.map((row, r) => (
          <div key={row.join()} className="ribbon-track">
            {[0, 1].map((copy) =>
              row.map((name, i) => (
                <span
                  key={`${copy}-${name}`}
                  className={
                    r === 1 && i === accent
                      ? "ribbon-tile ribbon-accent"
                      : "ribbon-tile"
                  }
                  data-name={name}
                >
                  <Icon icon={name} />
                </span>
              )),
            )}
          </div>
        ))}
      </div>
      <p className="ribbon-label" data-named={named === null ? undefined : ""}>
        {named ?? t.homeTitle}
      </p>
    </>
  );
}
