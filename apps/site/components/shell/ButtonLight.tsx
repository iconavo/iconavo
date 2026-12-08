"use client";

import { useEffect } from "react";
import { trackButtonLight } from "../../lib/button-light";

/** Свет у кнопок сайта (lib/button-light.ts, ADR-0038): один слушатель курсора на документ. */
export function ButtonLight() {
  useEffect(() => trackButtonLight(document), []);
  return null;
}
