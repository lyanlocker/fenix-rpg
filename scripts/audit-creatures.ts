import assert from "node:assert/strict";
import { newAgent } from "../lib/rules";
import { participantFromAgent, participantFromThreat } from "../lib/combat";
import {
  executeCombatCommand,
  type CombatContext,
} from "../lib/server/combat-engine";
import {
  creaturePowers,
  failsCreatureTest,
  creatureTests,
  creatureDice,
  powerDice,
  powerResistances,
  isPool,
} from "../lib/creature-actions";
import { emptyLedger, type CombatCommand } from "../lib/combat-actions";
import {
  mergeThreatCatalog,
  publishedThreatLibrary,
} from "../lib/threat-library";

const catalog = mergeThreatCatalog([], publishedThreatLibrary.threats);
const agent = newAgent("Alvo de teste");
const target = participantFromAgent(agent);
let powers = 0,
  rolls = 0,
  saves = 0,
  attacks = 0,
  presences = 0,
  narrative = 0;
const manual: string[] = [],
  failures: string[] = [];
for (const t of catalog) {
  const entries = creaturePowers(t);
  if (["02-bate-volta","02-sukita","02-lobohni"].includes(t.id) && !t.attacks.length)
    manual.push(t.name + " — os Atos de Crueldade estão cadastrados; falta a página de ações do Guia das Marcas.");
  if (t.pv === null || t.defense === null) {
    manual.push(t.name + " — manifestação sem ficha numérica");
    continue;
  }
  const actor = participantFromThreat(t);
  const context: CombatContext = {
    role: "master",
    actorId: actor.id,
    revision: 1,
    sheets: { [agent.id]: agent },
    sheetVersions: {},
    encounter: {
      id: "audit",
      campaign_id: null,
      name: t.name,
      active: true,
      started: true,
      round: 1,
      turn: 0,
      participants: [actor, target],
      combat: emptyLedger(),
    },
  };
  function check(command: CombatCommand, actorId = actor.id, ctx = context) {
    try {
      return executeCombatCommand(ctx, command, actorId, () => 1);
    } catch (error) {
      failures.push(
        t.name +
          " · " +
          (command.note || command.kind) +
          " · " +
          (error as Error).message,
      );
    }
  }
  function roll(label: string, expression: string, damage: boolean) {
    if (!expression || (!damage && !isPool(expression))) {
      manual.push(t.name + " · " + label + " — fórmula manual");
      return;
    }
    const rolled = check({
      kind: "creatureRoll",
      note: label,
      targetIds: [target.id],
      ...creatureDice(expression, damage),
      applyDamage: damage,
    });
    rolls++;
    if (damage && rolled) {
      assert.equal(rolled.event.pending, "damage", label);
      const amount = rolled.event.proposedDamage!;
      const resolved = check(
        { kind: "resolve", eventId: rolled.event.id, amount },
        actor.id,
        { ...context, encounter: rolled.encounter },
      );
      if (resolved) {
        const expected = Math.max(0, agent.resources.pv - amount);
        assert.equal(
          resolved.encounter.participants.find((p) => p.id === target.id)?.pv,
          expected,
          label,
        );
        assert.equal(
          resolved.patches.find((p) => p.id === agent.id)?.resources.pv,
          expected,
          label,
        );
      }
    }
  }
  for (const attack of t.attacks) {
    roll(attack.name + " (ataque)", attack.test, false);
    roll(attack.name + " (dano)", attack.damage, true);
    attacks++;
  }
  for (const [label, formula] of Object.entries(creatureTests(t))) {
    if (failsCreatureTest(t.id, label)) {
      const request = check({
        kind: "creaturePower",
        note: "Teste de Reflexos",
        targetIds: [actor.id],
        resistance: { save: "Reflexos", dc: 1 },
      });
      if (request) {
        const reply = check(
          { kind: "ritualSave", eventId: request.event.id },
          actor.id,
          { ...context, encounter: request.encounter },
        );
        assert.match(reply!.event.text, /falha automática/);
        assert.equal(reply!.event.rolls.length, 0);
      }
    } else roll(label, formula, false);
  }
  for (const p of entries) {
    powers++;
    check({ kind: "creaturePower", note: p.name, targetIds: [target.id] });
    const dice = powerDice(p.text),
      checks = powerResistances(p.text);
    if (p.timing === "Presença") {
      const dc = Number(p.text.match(/\bDT\s*(\d+)/i)?.[1]);
      if (dc) {
        check({ kind: "presence", resistance: { save: "Vontade", dc } });
        presences++;
      } else manual.push(t.name + " · presença sem DT legível");
    } else if (!dice.length && !checks.length) narrative++;
    for (const d of dice) roll(p.name, d, !isPool(d));
    for (const resistance of checks) {
      const first = check({
        kind: "creaturePower",
        note: p.name,
        targetIds: [target.id],
        resistance,
      });
      if (first)
        check(
          { kind: "ritualSave", eventId: first.event.id, attackDice: "2d20" },
          target.id,
          { ...context, encounter: first.encounter },
        );
      saves++;
    }
  }
  if (!entries.length)
    manual.push(
      t.name +
        " — " +
        (t.attacks.length
          ? "somente ataques cadastrados"
          : "sem blocos de ações cadastrados"),
    );
}
console.log(
  JSON.stringify(
    {
      fichas: catalog.length,
      ataques: attacks,
      poderesEmCombate: powers,
      rolagens: rolls,
      resistencias: saves,
      presencasComDT: presences,
      poderesSemDadosOuDT: narrative,
      conferenciaManual: manual,
      falhas: failures,
    },
    null,
    2,
  ),
);
if (failures.length) process.exitCode = 1;
