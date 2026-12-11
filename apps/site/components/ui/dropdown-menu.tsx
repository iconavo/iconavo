"use client";

// По образцу DropdownMenu из shadcn/ui (MIT, © 2023 shadcn, https://ui.shadcn.com) на radix-ui: код
// скопирован в проект и переписан на токены сайта (ADR-0038), иконки — @iconavo-ui/react, без анимаций
// (визуал — фаза 6). Вид меню — «стекло» (класс menu-glass в app/globals.css, макет 7 декабря 2026). Меню всегда немодальное: модальное у Radix вставляет элемент <style>
// (react-remove-scroll), а CSP сайта пускает стили только файлами.

import { Icon } from "@iconavo-ui/react";
import { DropdownMenu as Primitive } from "radix-ui";
import { type ComponentProps, useContext } from "react";
import { cn } from "../../lib/cn";
import { SheetMenuContainer } from "./MobileSheet";

export function DropdownMenu(
  props: Omit<ComponentProps<typeof Primitive.Root>, "modal">,
) {
  return <Primitive.Root modal={false} {...props} />;
}

export const DropdownMenuTrigger = Primitive.Trigger;
export const DropdownMenuRadioGroup = Primitive.RadioGroup;

export function DropdownMenuContent({
  className,
  sideOffset = 4,
  ...props
}: ComponentProps<typeof Primitive.Content>) {
  const container = useContext(SheetMenuContainer);
  return (
    <Primitive.Portal container={container}>
      <Primitive.Content
        sideOffset={sideOffset}
        className={cn("menu-glass z-50 min-w-40 text-text-primary", className)}
        {...props}
      />
    </Primitive.Portal>
  );
}

export function DropdownMenuRadioItem({
  className,
  children,
  ...props
}: ComponentProps<typeof Primitive.RadioItem>) {
  return (
    <Primitive.RadioItem
      className={cn(
        "relative flex cursor-default items-center gap-2 rounded-md py-1.5 pr-2 pl-8 text-body-base font-medium select-none focus-visible:-outline-offset-2 data-disabled:pointer-events-none data-disabled:opacity-50 data-highlighted:bg-bg-surface-strong",
        className,
      )}
      {...props}
    >
      <span className="pointer-events-none absolute left-2 flex size-4 items-center justify-center">
        <Primitive.ItemIndicator>
          <Icon icon="material-symbols:check" />
        </Primitive.ItemIndicator>
      </span>
      {children}
    </Primitive.RadioItem>
  );
}
