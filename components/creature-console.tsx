"use client";
import { useState } from "react";
import { useGame } from "./game-shell";
import CreatureSheetActions from "./creature-sheet-actions";
import {
  failsCreatureTest,
  creatureDice,
  creatureTests,
  isPool,
} from "@/lib/creature-actions";
import type { CombatCommand, CombatEvent } from "@/lib/combat-actions";
import type { Encounter } from "@/lib/model";
import type { Agent } from "@/lib/rules";
import { effectiveAttributes, skillBonus } from "@/lib/rules";
import { combatSkillAttribute } from "@/lib/combat-metadata";
import { resistanceRule } from "@/lib/ritual-table";
type Act = (command: CombatCommand, id: string) => Promise<void>;
function Resistance({
  event,
  encounter,
  agents,
  busy,
  act,
  preferred,
}: {
  preferred?: string;
  event: CombatEvent;
  encounter: Encounter;
  agents: Agent[];
  busy: boolean;
  act: Act;
}) {
  const { allThreats } = useGame(),
    [id, setId] = useState(""),
    [override, setOverride] = useState<string | null>(null);
  const request = event.ritualCheck!,
    rule = resistanceRule(request);
  if (!rule?.save) return null;
  const candidates = encounter.participants.filter(
    (p) =>
      (rule.trap || event.targetIds.includes(p.id)) &&
      !request.tested.includes(p.id),
  );
  const target =
    candidates.find((p) => p.id === id) ||
    candidates.find((p) => p.id === preferred) ||
    candidates.find((p) => !p.agentId) ||
    candidates[0];
  const threat = allThreats.find((t) => t.id === target?.threatId),
    agent = agents.find((a) => a.id === target?.agentId);
  let suggestion =
    Object.entries(threat ? creatureTests(threat) : {}).find(
      ([k]) => k.toLowerCase() === rule.save!.toLowerCase(),
    )?.[1] || "";
  if (agent) {
    const n =
        effectiveAttributes(agent)[combatSkillAttribute(agent, rule.save)],
      bonus = skillBonus(agent, rule.save).total;
    suggestion = (n ? n + "d20" : "-2d20") + (bonus < 0 ? "" : "+") + bonus;
  }
  const automaticFailure =
    !target?.agentId && failsCreatureTest(target?.threatId, rule.save);
  const formula = override ?? (isPool(suggestion) ? suggestion : "");
  return (
    <form
      className="ritual-resistance"
      onSubmit={(ev) => {
        ev.preventDefault();
        if (target)
          act(
            {
              kind: "ritualSave",
              eventId: event.id,
              ...(automaticFailure ? {} : creatureDice(formula)),
            },
            target.id,
          );
      }}
    >
      <strong>
        {event.label} · {rule.save} DT {request.dc}
      </strong>
      <small>
        {request.save ? "Criatura" : "Conjurador"} · {event.actor}
      </small>
      {rule.trap && <p>Símbolo armado. Escolha quem tocou a superfície.</p>}
      <label>
        Alvo
        <select
          value={target?.id || ""}
          onChange={(ev) => {
            setId(ev.target.value);
            setOverride(null);
          }}
        >
          {candidates.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      {!automaticFailure && (
        <label>
          Dados de {rule.save}
          <input
            required
            value={formula}
            placeholder="2d20+5"
            onChange={(ev) => setOverride(ev.target.value)}
          />
        </label>
      )}
      <button disabled={busy || !target || (!formula && !automaticFailure)}>
        {automaticFailure
          ? "Aplicar falha de Reflexos · Corpo Tentacular"
          : rule.trap
            ? "Disparar armadilha e testar"
            : "Testar resistência"}
      </button>
      {
        <details>
          <summary>
            {rule.trap ? "Desarmar sem disparar" : "Dispensar resistência"}
          </summary>
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              void act(
                {
                  kind: "resolve",
                  eventId: event.id,
                  note: rule.trap
                    ? "O mestre desarmou o símbolo sem disparar a armadilha."
                    : "O mestre dispensou o teste de resistência.",
                },
                event.actorId,
              )
            }
          >
            {rule.trap ? "Confirmar desarme" : "Confirmar dispensa"}
          </button>
        </details>
      }
    </form>
  );
}
export default function CreatureConsole({
  encounter,
  agents,
  busy,
  act,
  fixedId,
  showSheet,
}: {
  encounter: Encounter;
  agents: Agent[];
  busy: boolean;
  act: Act;
  fixedId?: string;
  showSheet?: (id: string) => void;
}) {
  const { allThreats } = useGame(),
    [choice, setChoice] = useState<{ turn: string; id: string } | null>(null);
  const creatures = encounter.participants.filter((p) => !p.agentId);
  const current = encounter.participants[encounter.turn];
  const turn =
    encounter.id + ":" + (encounter.turnSerial || 0) + ":" + current?.id;
  const selected =
    creatures.find(
      (p) =>
        p.id === (fixedId || (choice?.turn === turn ? choice.id : undefined)),
    ) ||
    creatures.find((p) => p.id === current?.id) ||
    creatures[0];
  const threat = allThreats.find((t) => t.id === selected?.threatId);
  const events = encounter.combat?.events || [];
  const pending = encounter.started
    ? events.filter((ev) => ev.ritualCheck && !ev.resolved)
    : [];
  const latest = events.findLast(
    (ev) => ev.actorId === selected?.id || (!fixedId && ev.resistanceOf),
  );
  const damage = encounter.started
    ? events.filter(
        (ev) =>
          ev.pending === "damage" &&
          !ev.resolved &&
          ((!fixedId && ev.resistanceOf) ||
            ev.actorId === selected?.id ||
            ev.targetIds.includes(selected?.id || "")) &&
          !ev.damageRoll,
      )
    : [];
  if (!selected && !pending.length) return null;
  return (
    <section className="creature-console" aria-label="Comando de criaturas">
      {!fixedId && (
        <header className="creature-console-title">
          <div>
            <h3>Comando de criaturas</h3>
            <small>
              {encounter.started
                ? encounter.active
                  ? "Encontro em andamento"
                  : "Encontro pausado"
                : "Preparação do encontro"}
            </small>
          </div>
          {selected && (
            <label>
              Criatura em foco
              <select
                value={selected.id}
                onChange={(e) => setChoice({ turn, id: e.target.value })}
              >
                {creatures.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                    {p.hidden ? " · oculta" : ""}
                  </option>
                ))}
              </select>
            </label>
          )}
        </header>
      )}
      {encounter.started &&
        encounter.combat?.effects.some((e) => e.fear) &&
        !fixedId && (
          <details className="gm-pending">
            <summary>Presença Perturbadora · respostas dos agentes</summary>
            {encounter.combat.effects
              .filter((e) => e.fear)
              .map((e) => (
                <p key={e.id}>
                  <b>
                    {
                      encounter.participants.find((p) => p.id === e.targetId)
                        ?.name
                    }
                  </b>{" "}
                  · {e.name} · DT {e.fear!.dc} ·{" "}
                  {e.fear!.result === undefined ? (
                    <button
                      disabled={busy}
                      onClick={() =>
                        void act(
                          { kind: "presenceSave", eventId: e.id },
                          e.targetId,
                        )
                      }
                    >
                      Rolar Vontade pelo agente
                    </button>
                  ) : (
                    `Vontade ${e.fear!.result} · ${e.fear!.loss ? "Dado do Medo " + e.fear!.loss : e.fear!.result >= e.fear!.dc ? "resistiu" : "falha simples"}`
                  )}
                </p>
              ))}
          </details>
        )}
      {pending.length > 0 && (
        <section aria-label="Resistências pendentes" className="gm-pending">
          <h4>Resistências pendentes</h4>
          {pending.map((ev) => (
            <Resistance
              key={ev.id}
              event={ev}
              encounter={encounter}
              agents={agents}
              busy={busy}
              act={act}
              preferred={selected?.id}
            />
          ))}
        </section>
      )}
      {selected && (
        <>
          <div className="creature-ident">
            <div>
              <strong>{selected.name}</strong>
              <span>
                {selected.pv} / {selected.maxPv} PV · Defesa{" "}
                {selected.defense ?? "—"}
                {selected.hidden ? " · Oculta" : ""}
              </span>
            </div>
            {threat && showSheet && (
              <button type="button" onClick={() => showSheet(selected.id)}>
                Abrir ficha completa
              </button>
            )}
          </div>
          <CreatureSheetActions
            key={selected.id}
            name={selected.name}
            threat={threat}
            busy={busy}
            onAction={
              encounter.started ? (cmd) => act(cmd, selected.id) : undefined
            }
            targets={encounter.participants}
            campaignId={encounter.campaign_id}
            hidden={selected.hidden}
          />
          {latest && (
            <div className="creature-feedback" role="status">
              <small>Última ação · {latest.actor}</small>
              <strong>{latest.text}</strong>
              {latest.rolls.map((r, i) => (
                <span key={i}>
                  {r.label} · {r.expression} = {r.total}
                </span>
              ))}
            </div>
          )}
        </>
      )}
      {damage.map((ev) => (
        <form
          key={ev.id}
          className="ritual-resistance"
          onSubmit={(e) => {
            e.preventDefault();
            const amount = Number(new FormData(e.currentTarget).get("amount"));
            void act({ kind: "resolve", eventId: ev.id, amount }, ev.actorId);
          }}
        >
          <strong>
            {ev.label} ·{" "}
            {encounter.participants.find((t) => t.id === ev.targetIds[0])?.name}
          </strong>
          <label>
            Dano após resistências
            <input
              name="amount"
              type="number"
              min={0}
              max={100000}
              defaultValue={ev.proposedDamage || 0}
              required
            />
          </label>
          <button disabled={busy}>Confirmar dano nos PV</button>
        </form>
      ))}
    </section>
  );
}
