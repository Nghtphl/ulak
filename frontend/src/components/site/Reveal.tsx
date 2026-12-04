"use client";
import { useReveal } from "@/hooks/useReveal";

/** Mount once per page to reveal `.reveal` sections on scroll (no-op under reduced motion). */
export function Reveal() {
  useReveal();
  return null;
}
