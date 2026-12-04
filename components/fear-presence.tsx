"use client";
import { useEffect, useRef, useState } from "react";
import type { CombatEffect } from "@/lib/combat-actions";
import { useExperience } from "./experience";

export function FearPresence({
  effects,
  busy,
  error,
  onSave,
}: {
  effects: CombatEffect[];
  busy: boolean;
  error: string;
  onSave: (id: string) => void;
}) {
  const prompt = effects.find((e) => e.fear && e.fear.result === undefined);
  const latest = effects
    .filter((e) => e.fear?.loss && e.fear.at)
    .sort((a, b) => b.fear!.at!.localeCompare(a.fear!.at!))[0];
  const [show, setShow] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const reveal = useRef<HTMLDivElement>(null);
  const { reduced } = useExperience();
  useEffect(() => {
    if (!latest || Date.now() - Date.parse(latest.fear!.at!) > 20000) return;
    const key = "fenix.fear." + latest.id;
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "1");
    } catch {
      /* The live encounter also prevents duplicate rolls. */
    }
    setShow(latest.id);
  }, [latest?.id]); // The encounter poll can replace the object without a new roll.
  useEffect(() => {
    if (!show) return;
    const timer = setTimeout(() => setShow(""), 4800);
    return () => clearTimeout(timer);
  }, [show]);
  useEffect(() => {
    if (show || !prompt) return;
    const el = dialog.current;
    el?.showModal();
    return () => el?.close();
  }, [prompt?.id, show]);
  useEffect(() => {
    const el = reveal.current;
    if (show) el?.showPopover?.();
    return () => el?.hidePopover?.();
  }, [show]);
  return (
    <>
      {show && latest?.id === show && (
        <div
          ref={reveal}
          popover="manual"
          className="fear-apparition"
          data-reduced={reduced}
          role="status"
        >
          <img src="/art/simbolo-medo.webp" alt="Símbolo do Medo" />
          <strong>Dado do Medo · {latest.fear!.loss}</strong>
          <span>O Medo alcançou todos os seus atributos.</span>
        </div>
      )}
      {prompt && !show && (
        <dialog
          ref={dialog}
          className="presence-prompt"
          aria-labelledby="presence-title"
          onCancel={(e) => e.preventDefault()}
        >
          <small>
            {prompt.name === "Presença Perturbadora"
              ? "Uma criatura se manifesta"
              : prompt.name}
          </small>
          <h2 id="presence-title">Presença Perturbadora</h2>
          <p>
            Faça um teste de Vontade contra <b>DT {prompt.fear!.dc}</b>.
          </p>
          <p>Uma falha por 10 ou mais ativa o Dado do Medo.</p>
          {error && <p role="alert">{error}</p>}
          <button
            className="primary"
            disabled={busy}
            onClick={() => onSave(prompt.id)}
          >
            {busy ? "Rolando…" : "Rolar minha Vontade"}
          </button>
        </dialog>
      )}
    </>
  );
}
