"use client";

import { useEffect } from "react";
import { trackSelection } from "../../lib/select-motion";

/** Движение выбора в группах (lib/select-motion.ts, ADR-0038): слушатели щелчков и клавиш у окна. */
export function SelectMotion() {
  useEffect(() => trackSelection(window), []);
  return null;
}
