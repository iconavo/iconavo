"use client";

import { useEffect, useRef } from "react";
import { usePagePath } from "../../lib/page-path";
import {
  keepScrollOnPanelSteps,
  type PanelSteps as Steps,
} from "../../lib/panel-anchor";

/**
 * «Назад» и «вперёд», которые только открывают или закрывают панель иконки, не двигают страницу
 * (lib/panel-anchor.ts). Подписка — в каркасе, одна на вкладку (9 декабря 2026): о шаге истории сайт должен
 * узнать раньше маршрутизатора Next.js. Эффекты детей идут раньше эффектов родителей, поэтому каркас
 * подписывается при первой загрузке раньше Next.js и при переходах по сайту не отписывается — повторная
 * подписка встала бы в конец, позади Next.js. Подписка со страницы набора после перехода с главной так и
 * стояла: React отрисовывал закрытую панель прямо в обработчике popstate Next.js, адрес успевал смениться,
 * шаг панели не узнавался — и браузер возвращал прокрутку, запомненную при открытии панели, вплоть до
 * самого верха. О переходе на другую страницу сайта подписка узнаёт здесь же (sync).
 */
export function PanelSteps() {
  const path = usePagePath();
  const steps = useRef<Steps | undefined>(undefined);
  useEffect(() => {
    const s = keepScrollOnPanelSteps();
    steps.current = s;
    return () => {
      s.stop();
      steps.current = undefined;
    };
  }, []);
  // Переход на другую страницу сайта URL_EVENT не сообщает: адрес сверяется при смене страницы (path).
  useEffect(() => {
    if (path) steps.current?.sync();
  }, [path]);
  return null;
}
