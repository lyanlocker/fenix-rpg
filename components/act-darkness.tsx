"use client";
import { useEffect, useRef, type CSSProperties } from "react";

export default function ActDarkness({ strength }: { strength: number }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const surface = ref.current;
    if (!surface) return;
    let frame = 0,
      idle = 0,
      x = 0,
      y = 0;
    const conceal = () => {
      cancelAnimationFrame(frame);
      clearTimeout(idle);
      frame = 0;
      surface.removeAttribute("data-lit");
    };
    const reveal = (clientX: number, clientY: number) => {
      x = clientX;
      y = clientY;
      if (!frame)
        frame = requestAnimationFrame(() => {
          frame = 0;
          surface.style.setProperty("--beam-x", x + "px");
          surface.style.setProperty("--beam-y", y + "px");
          surface.setAttribute("data-lit", "");
        });
      clearTimeout(idle);
      idle = window.setTimeout(conceal, 1200);
    };
    function point(event: PointerEvent) {
      if (event.pointerType !== "touch" && event.isPrimary)
        reveal(event.clientX, event.clientY);
    }
    function leave(event: PointerEvent) {
      if (event.pointerType !== "touch" && !event.relatedTarget) conceal();
    }
    // Native touch events keep tracking while the browser handles a scroll.
    function touch(event: TouchEvent) {
      const finger = event.touches[0];
      if (finger) reveal(finger.clientX, finger.clientY);
      else conceal();
    }
    const controller = new AbortController();
    const options = { capture: true, passive: true, signal: controller.signal };
    window.addEventListener("pointermove", point, options);
    window.addEventListener("pointerdown", point, options);
    window.addEventListener("pointerout", leave, options);
    window.addEventListener("blur", conceal, options);
    document.addEventListener("visibilitychange", conceal, options);
    for (const event of [
      "touchstart",
      "touchmove",
      "touchend",
      "touchcancel",
    ] as const)
      window.addEventListener(event, touch, options);
    return () => {
      controller.abort();
      conceal();
    };
  }, []);
  return (
    <div
      ref={ref}
      className="act-darkness"
      aria-hidden="true"
      style={{ "--act-strength": strength } as CSSProperties}
    >
      <div className="act-watchers">
        <i />
        <i />
        <i />
        <i />
      </div>
    </div>
  );
}
