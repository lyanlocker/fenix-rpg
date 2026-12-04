"use client";
import { useState, useEffect, useRef, type CSSProperties } from "react";
import Image from "next/image";
import { ritualArtwork } from "@/lib/item-art";
import { useExperience } from "./experience";
import type { ManifestationEvent } from "@/lib/act-two";
const colors: Record<string, string> = {
  Morte: "#d4cfc4",
  Sangue: "#ff6873",
  Energia: "#be8dff",
  Conhecimento: "#ffcf69",
  Medo: "#edf8ff",
};
function Seal({ name }: { name: string }) {
  const seed = Array.from(name).reduce(
    (a, c) => (Math.imul(a, 31) + c.codePointAt(0)!) >>> 0,
    17,
  );
  const points = Array.from({ length: 7 }, (_, i) => {
    const angle = (((seed >>> (i * 4)) % 12) * Math.PI) / 6,
      r = i % 2 ? 24 : 38;
    return [50 + r * Math.cos(angle), 50 + r * Math.sin(angle)].join(",");
  }).join(" ");
  return (
    <svg
      className="cast-symbol"
      viewBox="0 0 100 100"
      aria-label="Selo de mesa"
    >
      <g fill="none" stroke="currentColor" strokeWidth="2.5">
        <circle cx="50" cy="50" r="44" />
        <circle cx="50" cy="50" r="38" strokeDasharray="19 4 2 4" />
        <polygon points={points} />
        <circle cx="50" cy="50" r="7" />
      </g>
    </svg>
  );
}
const announced = new Map<string, number>();
export default function CombatManifestation({
  events,
}: {
  events: ManifestationEvent[];
}) {
  const [queue, setQueue] = useState<ManifestationEvent[]>([]),
    panel = useRef<HTMLDivElement>(null);
  const { reduced } = useExperience(),
    active = queue[0];
  useEffect(() => {
    const now = Date.now();
    for (const [id, time] of announced)
      if (time < now - 60000) announced.delete(id);
    const fresh = events.filter(
      (e) =>
        e.manifestation &&
        !announced.has(e.id) &&
        Date.now() - Date.parse(e.createdAt) < 30000,
    );
    for (const ev of fresh) announced.set(ev.id, now);
    if (fresh.length) setQueue((q) => [...q, ...fresh]);
  }, [events]);
  useEffect(() => {
    if (!active) return;
    const el = panel.current;
    if (el?.isConnected) el.showPopover?.();
    const timer = setTimeout(() => setQueue((q) => q.slice(1)), 4800);
    return () => {
      clearTimeout(timer);
      if (el?.isConnected) el.hidePopover?.();
    };
  }, [active, reduced]);
  if (!active?.manifestation) return null;
  const cue = active.manifestation,
    art = Object.hasOwn(ritualArtwork, cue.catalogId)
      ? ritualArtwork[cue.catalogId]
      : null;
  return (
    <div
      ref={panel}
      popover="manual"
      className="combat-manifestation"
      role="status"
      data-reduced={reduced}
      style={
        { "--cast-color": colors[cue.element] || "#ccc6c4" } as CSSProperties
      }
    >
      {cue.trap && (
        <Image
          unoptimized
          className="cast-figure"
          width={640}
          height={480}
          src="/art/dama-de-ossos.webp"
          alt="Estátua feminina com uma prisão de costelas abertas"
        />
      )}
      {art ? (
        <span
          role="img"
          aria-label="Símbolo do ritual"
          className="cast-symbol cast-glyph"
          style={{
            maskImage: `url("${art.src}")`,
            WebkitMaskImage: `url("${art.src}")`,
          }}
        />
      ) : (
        <Seal name={cue.catalogId || active.label} />
      )}
      <div className="cast-caption">
        <small>
          {cue.element} · {active.actor}
        </small>
        <strong>{active.label}</strong>
      </div>
    </div>
  );
}
