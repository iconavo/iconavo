import {
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type RefObject,
  type SyntheticEvent,
  useEffect,
  useRef,
} from "react";
import { PHONE } from "./panel-store";

const sheets = new Set<HTMLElement>();
let unlock: (() => void) | undefined;

/** Одна блокировка для всей стопки, включая анимацию закрытия родных диалогов. */
function lockPage() {
  const root = document.documentElement;
  const viewport = window.visualViewport;
  const position = { left: window.scrollX, top: window.scrollY };
  let frame = 0;

  const update = () => {
    frame = 0;
    if (viewport === null || viewport.scale !== 1) {
      root.style.removeProperty("--sheet-viewport");
      root.style.removeProperty("--sheet-bottom");
      return;
    }
    root.style.setProperty("--sheet-viewport", `${viewport.height}px`);
    const bottom = Math.max(
      0,
      window.innerHeight - viewport.height - viewport.offsetTop,
    );
    root.style.setProperty("--sheet-bottom", `${bottom}px`);

    const field = document.activeElement;
    if (
      !(field instanceof HTMLElement) ||
      !field.matches("input, textarea, [contenteditable=true]")
    )
      return;
    const scroll = field.closest<HTMLElement>(".sheet-scroll");
    const owner = field.closest<HTMLElement>(".mobile-sheet");
    if (scroll === null || owner === null || !sheets.has(owner)) return;
    const bounds = scroll.getBoundingClientRect();
    const rect = field.getBoundingClientRect();
    const gap = Math.min(8, Math.max(0, (bounds.height - rect.height) / 2));
    if (rect.bottom > bounds.bottom - gap) {
      scroll.scrollTop += rect.bottom - bounds.bottom + gap;
    } else if (rect.top < bounds.top + gap) {
      scroll.scrollTop += rect.top - bounds.top - gap;
    }
  };
  const schedule = () => {
    if (frame === 0) frame = requestAnimationFrame(update);
  };
  root.dataset.mobileSheetOpen = "";
  update();
  viewport?.addEventListener("resize", schedule);
  viewport?.addEventListener("scroll", schedule);
  document.addEventListener("focusin", schedule);
  return () => {
    cancelAnimationFrame(frame);
    viewport?.removeEventListener("resize", schedule);
    viewport?.removeEventListener("scroll", schedule);
    document.removeEventListener("focusin", schedule);
    delete root.dataset.mobileSheetOpen;
    root.style.removeProperty("--sheet-viewport");
    root.style.removeProperty("--sheet-bottom");
    if (window.scrollY !== position.top || window.scrollX !== position.left) {
      window.scrollTo({ ...position, behavior: "instant" });
    }
  };
}

function addSheet(el: HTMLElement) {
  sheets.add(el);
  unlock ??= lockPage();
}

function removeSheet(el: HTMLElement) {
  if (!sheets.delete(el) || sheets.size !== 0) return;
  // Одно окно может смениться другим в той же отрисовке.
  queueMicrotask(() => {
    if (sheets.size !== 0) return;
    unlock?.();
    unlock = undefined;
  });
}

/** Вне панели иконки восстанавливаем только те элементы, которым сами поставили inert. */
function isolate(panel: HTMLElement, backdrop: HTMLElement | null) {
  const inert = new Set<HTMLElement>();
  const watch = new MutationObserver(sync);
  function sync() {
    const outside = new Set<HTMLElement>();
    for (
      let child = panel;
      child.parentElement !== null && child !== document.body;
      child = child.parentElement
    ) {
      const parent = child.parentElement;
      watch.observe(parent, { childList: true });
      for (const sibling of parent.children) {
        if (
          sibling instanceof HTMLElement &&
          sibling !== child &&
          sibling !== backdrop
        )
          outside.add(sibling);
      }
    }
    for (const el of inert) {
      if (outside.has(el)) continue;
      el.inert = false;
      inert.delete(el);
    }
    for (const el of outside) {
      if (el.inert) continue;
      el.inert = true;
      inert.add(el);
    }
  }
  sync();
  return () => {
    watch.disconnect();
    for (const el of inert) el.inert = false;
  };
}

export function useMobileSheet(
  ref: RefObject<HTMLElement | null>,
  enabled = true,
  backdrop?: RefObject<HTMLElement | null>,
) {
  useEffect(() => {
    const el = ref.current;
    if (!enabled || el === null) return;
    const phone = window.matchMedia(PHONE);
    let restore: (() => void) | undefined;
    const sync = () => {
      if (
        phone.matches &&
        (!(el instanceof HTMLDialogElement) || el.matches(":modal"))
      ) {
        addSheet(el);
        if (backdrop !== undefined) restore ??= isolate(el, backdrop.current);
      } else {
        restore?.();
        restore = undefined;
        removeSheet(el);
      }
    };
    const observer = new MutationObserver(sync);
    if (el instanceof HTMLDialogElement)
      observer.observe(el, { attributeFilter: ["open"] });
    phone.addEventListener("change", sync);
    sync();
    return () => {
      observer.disconnect();
      phone.removeEventListener("change", sync);
      restore?.();
      removeSheet(el);
    };
  }, [ref, enabled, backdrop]);
}

/** Закрываем по тапу, который и начался, и закончился на затемнении. */
export function useDialogDismiss(close: () => void) {
  const outside = useRef(false);
  return {
    onCancel(event: SyntheticEvent<HTMLDialogElement>) {
      event.preventDefault();
      event.stopPropagation();
      close();
    },
    onPointerDown(event: PointerEvent<HTMLDialogElement>) {
      outside.current = event.target === event.currentTarget;
    },
    onClick(event: MouseEvent<HTMLDialogElement>) {
      if (event.target === event.currentTarget && outside.current) close();
      outside.current = false;
    },
  };
}

/** У панели иконки нет родного <dialog>, поэтому Tab замыкается внутри панели. */
export function cycleSheetFocus(event: KeyboardEvent<HTMLElement>) {
  if (event.key !== "Tab" || event.defaultPrevented) return;
  const nodes = [
    ...event.currentTarget.querySelectorAll<HTMLElement>(
      "a[href], button, input, select, textarea, [tabindex]",
    ),
  ].filter(
    (el) =>
      el.tabIndex >= 0 &&
      !el.matches(":disabled") &&
      el.getClientRects().length > 0,
  );
  const first = nodes[0];
  const last = nodes.at(-1);
  const active = document.activeElement;
  const fromHeading = active instanceof HTMLElement && active.tabIndex < 0;
  if (event.shiftKey ? active === first || fromHeading : active === last) {
    event.preventDefault();
    (event.shiftKey ? last : first)?.focus();
  }
}
