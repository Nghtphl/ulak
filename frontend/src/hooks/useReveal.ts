"use client";
import { useEffect } from "react";

/**
 * One-time scroll reveal for `.reveal` elements inside the page. Only elements below the first
 * screen are hidden (and only after hydration), so nothing flashes and nothing above the fold
 * waits. Under prefers-reduced-motion it does nothing: content is visible at once.
 */
export function useReveal() {
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches || !("IntersectionObserver" in window)) return;
    const els = [...document.querySelectorAll<HTMLElement>(".reveal")].filter((el) => el.getBoundingClientRect().top > window.innerHeight);
    const io = new IntersectionObserver(
      (entries) =>
        entries.forEach((e) => {
          if (!e.isIntersecting) return;
          e.target.classList.add("in");
          io.unobserve(e.target);
        }),
      { rootMargin: "0px 0px -10% 0px" },
    );
    els.forEach((el) => {
      const list = el.closest(".steps");
      el.style.transitionDelay = list ? `${[...list.children].indexOf(el) * 60}ms` : "0ms";
      el.classList.add("reveal-wait");
      io.observe(el);
    });
    return () => io.disconnect();
  }, []);
}
