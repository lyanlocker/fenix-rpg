"use client";
import { useState } from "react";
import { useGame } from "./game-shell";
import { ThreatDetails } from "./threats";
import type { CombatCommand, CombatEvent } from "@/lib/combat-actions";
import type { Encounter } from "@/lib/model";
import type { Agent } from "@/lib/rules";
import { effectiveAttributes, skillBonus } from "@/lib/rules";
import { combatSkillAttribute } from "@/lib/combat-metadata";
import { ritualTableRule } from "@/lib/ritual-table";
type Act = (command: CombatCommand, id: string) => void;
type RollOption = { label: string; expression: string; damage?: boolean };
function dice(expression: string, damage = false): Partial<CombatCommand> {
  const s = expression.trim().replace(/\s/g, "");
  return damage
    ? { damageDice: s }
    : {
        attackDice: s.replace(/^[-−–]/, ""),
        attackMode: /^[-−–]/.test(s) ? "lowest" : "highest",
      };
}
function CreatureDice({
  rolls,
  busy,
  act,
}: {
  rolls: RollOption[];
  busy: boolean;
  act: (c: Partial<CombatCommand>) => void;
}) {
  const [selected, setSelected] = useState(""),
    [formula, setFormula] = useState(""),
    [damage, setDamage] = useState(false);
  return (
    <form
      className="creature-dice"
      onSubmit={(ev) => {
        ev.preventDefault();
        act({
          ...dice(formula, damage),
          note: selected ? rolls[Number(selected)].label : "Rolagem livre",
        });
      }}
    >
      <label>
        Rolagem
        <select
          value={selected}
          onChange={(ev) => {
            const i = ev.target.value,
              r = i ? rolls[Number(i)] : undefined;
            setSelected(i);
            setFormula(r?.expression || "");
            setDamage(!!r?.damage);
          }}
        >
          <option value="">Rolagem livre</option>
          {rolls.map((r, i) => (
            <option key={i} value={i}>
              {r.label} · {r.expression}
            </option>
          ))}
        </select>
      </label>
      <label>
        Dados
        <input
          required
          placeholder="3d20+10"
          value={formula}
          onChange={(ev) => setFormula(ev.target.value)}
        />
      </label>
      <label>
        <input
          type="checkbox"
          checked={damage}
          onChange={(ev) => setDamage(ev.target.checked)}
        />{" "}
        Somar dados de dano
      </label>
      <button disabled={busy}>Rolar</button>
    </form>
  );
}
function Resistance({
  event,
  encounter,
  agents,
  busy,
  act,
}: {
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
    rule = ritualTableRule(request.name);
  if (!rule?.save) return null;
  const candidates = encounter.participants.filter(
    (p) =>
      (rule.trap || event.targetIds.includes(p.id)) &&
      !request.tested.includes(p.id),
  );
  const target = candidates.find((p) => p.id === id) || candidates[0];
  const threat = allThreats.find((t) => t.id === target?.threatId),
    agent = agents.find((a) => a.id === target?.agentId);
  let suggestion =
    Object.entries(threat?.tests || {}).find(
      ([k]) => k.toLowerCase() === rule.save!.toLowerCase(),
    )?.[1] || "";
  if (agent) {
    const n =
        effectiveAttributes(agent)[combatSkillAttribute(agent, rule.save)],
      bonus = skillBonus(agent, rule.save).total;
    suggestion = (n ? n + "d20" : "-2d20") + (bonus < 0 ? "" : "+") + bonus;
  }
  const formula = override ?? suggestion;
  return (
    <form
      className="ritual-resistance"
      onSubmit={(ev) => {
        ev.preventDefault();
        if (target)
          act(
            { kind: "ritualSave", eventId: event.id, ...dice(formula) },
            target.id,
          );
        setOverride(null);
      }}
    >
      <strong>
        {event.label} · {rule.save} DT {request.dc}
      </strong>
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
      <label>
        Dados de {rule.save}
        <input
          required
          value={formula}
          placeholder="2d20+5"
          onChange={(ev) => setOverride(ev.target.value)}
        />
      </label>
      <button disabled={busy || !target || !formula}>
        {rule.trap ? "Disparar armadilha e testar" : "Testar resistência"}
      </button>
    </form>
  );
}
export default function CreatureConsole({
  encounter,
  agents,
  busy,
  act,
}: {
  encounter: Encounter;
  agents: Agent[];
  busy: boolean;
  act: Act;
}) {
  const { allThreats } = useGame(),
    [id, setId] = useState(""),
    [open, setOpen] = useState(false);
  const creatures = encounter.participants.filter((p) => !p.agentId),
    current = encounter.participants[encounter.turn];
  const selected =
    creatures.find((p) => p.id === id) ||
    creatures.find((p) => p.id === current?.id) ||
    creatures[0];
  const threat = allThreats.find((t) => t.id === selected?.threatId);
  const rolls: RollOption[] = [
    ...Object.entries(threat?.tests || {}).map(([label, expression]) => ({
      label,
      expression,
    })),
    ...(threat?.attacks || []).flatMap((a) => [
      { label: "Ataque · " + a.name, expression: a.test },
      { label: "Dano · " + a.name, expression: a.damage, damage: true },
    ]),
    ...Object.entries(threat?.attributes || {}).map(([label, n]) => ({
      label,
      expression: n ? n + "d20" : "-2d20",
    })),
  ];
  return (
    <section className="creature-console">
      {selected && (
        <details open={!current?.agentId}>
          <summary>Fichas e dados das criaturas</summary>
          <label>
            Criatura
            <select
              value={selected.id}
              onChange={(ev) => {
                setId(ev.target.value);
                setOpen(false);
              }}
            >
              {creatures.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                  {p.hidden ? " · oculta" : ""}
                </option>
              ))}
            </select>
          </label>
          {threat && (
            <button onClick={() => setOpen(true)}>
              Abrir ficha de {threat.name}
            </button>
          )}
          {open && threat && (
            <ThreatDetails threat={threat} onClose={() => setOpen(false)} />
          )}
          <CreatureDice
            key={selected.id}
            rolls={rolls}
            busy={busy || !encounter.active}
            act={(cmd) => act({ kind: "creatureRoll", ...cmd }, selected.id)}
          />
        </details>
      )}
      {(encounter.combat?.events || [])
        .filter((ev) => ev.ritualCheck && !ev.resolved)
        .map((ev) => (
          <Resistance
            key={ev.id}
            event={ev}
            encounter={encounter}
            agents={agents}
            busy={busy || !encounter.active}
            act={act}
          />
        ))}
    </section>
  );
}
