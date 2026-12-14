import { combatSkillAttribute } from "./combat-metadata";
import { protectionStats } from "./sheet-passives";
import { passivePowerContributions, fixedBonus } from "./power-effects";
import { ALTERNATE_FACE_ENABLED } from "./features";
import type { Encounter, Participant } from "./model";
import { turnKey } from "./combat-actions";
import type { Threat } from "./threats";
import {
  effectiveAttributes,
  maximums,
  skillBonus,
  agentDefense,
  monstrousDefense,
  type Agent,
} from "./rules";
export function sortParticipants(participants: Participant[]) {
  return [...participants].sort((a, b) => b.initiative - a.initiative);
}
export function reorderEncounter(encounter: Encounter): Encounter {
  const currentId = encounter.participants[encounter.turn]?.id;
  const participants = sortParticipants(encounter.participants);
  return {
    ...encounter,
    participants,
    turn: Math.max(
      0,
      participants.findIndex((p) => p.id === currentId),
    ),
  };
}
/** Delay the entire unspent turn. Stable sorting keeps the actor after the chosen ally. */
export function delayTurn(
  encounter: Encounter,
  actorId: string,
  afterId: string,
  minimum: number,
): Encounter {
  const actor = encounter.participants[encounter.turn];
  const targetIndex = encounter.participants.findIndex((p) => p.id === afterId);
  const target = encounter.participants[targetIndex];
  if (!encounter.active || actor?.id !== actorId)
    throw Error("Aguarde seu turno para atrasar.");
  if (
    !target?.agentId ||
    target.hidden ||
    targetIndex <= encounter.turn ||
    target.initiative >= actor.initiative
  )
    throw Error(
      "Escolha um aliado visível que ainda vai agir e tenha iniciativa menor.",
    );
  if (target.initiative < minimum)
    throw Error(`Sua iniciativa não pode ser atrasada abaixo de ${minimum}.`);
  const participants = encounter.participants.filter((p) => p.id !== actorId);
  participants.splice(participants.findIndex((p) => p.id === afterId) + 1, 0, {
    ...actor,
    initiative: target.initiative,
  });
  return {
    ...encounter,
    participants,
    turnSerial: (encounter.turnSerial || 0) + 1,
  };
}
export function advanceTurn(encounter: Encounter, direction = 1): Encounter {
  if (!encounter.active || !encounter.participants.length) return encounter;
  const size = encounter.participants.length;
  const position = Math.max(0, encounter.round - 1) * size + encounter.turn;
  const next = Math.max(0, position + direction);
  const crossedStart = (id: string) => {
    const index = encounter.participants.findIndex((p) => p.id === id);
    const distance = (index - encounter.turn + size) % size || size;
    return index >= 0 && next - position >= distance;
  };
  const crossedEnd = (id: string, skipCurrent = false) => {
    const index = encounter.participants.findIndex((p) => p.id === id);
    let offset = (index - encounter.turn + size) % size;
    if (offset === 0 && skipCurrent) offset = size;
    return index >= 0 && next - position > offset;
  };
  return {
    ...encounter,
    round: Math.floor(next / size) + 1,
    turn: next % size,
    turnSerial: (encounter.turnSerial || 0) + 1,
    ...(encounter.combat
      ? {
          combat: {
            ...encounter.combat,
            effects: encounter.combat.effects.filter((x) => {
              const actor = encounter.participants[encounter.turn]?.id;
              if (
                x.power?.duration === "round" &&
                x.createdKey.split(":")[0] !==
                  String(Math.floor(next / size) + 1)
              )
                return false;
              if (x.power?.duration === "turn") return false;
              if (x.power?.duration === "nextTurn" && crossedStart(x.sourceId))
                return false;
              if (
                x.power?.expires === "nextTurnEnd" &&
                crossedEnd(x.sourceId, x.createdKey === turnKey(encounter))
              )
                return false;
              if (x.timing === "sustained") {
                const paid =
                  x.createdKey === turnKey(encounter) ||
                  x.upkeepKey === turnKey(encounter);
                return direction > 0
                  ? !crossedEnd(x.sourceId, paid && x.sourceId === actor)
                  : x.sourceId !== actor || paid;
              }
              if (x.timing === "scene") return true;
              // A one-off credit expires with the eligible target turn, including GM skips.
              return direction < 0
                ? x.targetId !== actor
                : !crossedEnd(
                    x.targetId,
                    x.timing === "next" && x.createdKey === turnKey(encounter),
                  );
            }),
          },
        }
      : {}),
  };
}
export function removeParticipant(encounter: Encounter, id: string): Encounter {
  encounter = {
    ...encounter,
    combat: retireCombatParticipants(
      encounter,
      new Set([id]),
      " Cancelada porque um participante saiu do combate, sem aplicar efeitos.",
    ),
  };
  const current = encounter.participants[encounter.turn];
  const participants = encounter.participants.filter((p) => p.id !== id);
  if (!participants.length)
    return { ...encounter, participants, active: false, turn: 0 };
  const index = participants.findIndex((p) => p.id === current?.id);
  const wraps = index < 0 && encounter.turn >= participants.length;
  return {
    ...encounter,
    participants,
    turn: index >= 0 ? index : wraps ? 0 : encounter.turn,
    round: encounter.round + (encounter.active && wraps ? 1 : 0),
  };
}
export function changeHitPoints(p: Participant, delta: number): Participant {
  if (!Number.isInteger(delta) || Math.abs(delta) > 1000000)
    throw Error("Informe um valor inteiro de até 1.000.000.");
  return { ...p, pv: Math.max(0, Math.min(p.maxPv, p.pv + delta)) };
}
export function participantFromThreat(t: Threat): Participant {
  if (t.pv === null || t.defense === null)
    throw Error("Esta manifestação não tem ficha numérica de combate.");
  return {
    id: crypto.randomUUID(),
    name: t.name,
    initiative: 0,
    pv: t.pv,
    maxPv: t.pv,
    hidden: true,
    conditions: "",
    threatId: t.id,
    defense: t.defense,
    initiativeTest: t.initiative,
  };
}
export function participantFromAgent(
  agent: Agent,
  alternate = false,
): Participant {
  if (alternate && !ALTERNATE_FACE_ENABLED)
    throw Error("A face NEX 35 foi desativada.");
  if (alternate && !agent.alternate)
    throw Error("A face NEX 35 ainda não foi liberada.");
  const face: Agent = alternate
    ? { ...agent, ...agent.alternate!.face }
    : agent;
  return {
    id: crypto.randomUUID(),
    name: face.name,
    initiative: 0,
    pv: face.resources.pv,
    maxPv: maximums(face).pv,
    hidden: false,
    conditions: "",
    agentId: agent.id,
    playerAccess: true,
    face: alternate ? "alternate" : "main",
    defense: agentDefense(face),
    protectionDefenseAtJoin: protectionStats(face).defense,
    monstrousDefenseAtJoin: monstrousDefense(face),
    initiativeAttribute:
      effectiveAttributes(face)[combatSkillAttribute(face, "Iniciativa")],
    initiativeBonus:
      skillBonus(face, "Iniciativa").total +
      fixedBonus(
        passivePowerContributions(face),
        "skill",
        face,
        undefined,
        "Iniciativa",
      ),
  };
}

/** Retire only encounter references; archived alternate sheets are never rewritten. */
export function restoreOriginalParticipants(
  encounter: Encounter,
  agents: Agent[],
): Encounter {
  const retired = new Set(
    encounter.participants
      .filter((p) => p.face === "alternate")
      .map((p) => p.id),
  );
  if (!retired.size) return encounter;
  const participants = encounter.participants.map((p) => {
    if (!retired.has(p.id)) return p;
    const agent = agents.find((a) => a.id === p.agentId);
    if (!agent)
      throw Error(`Carregue a ficha original de ${p.name} antes de retomar.`);
    return {
      ...p,
      ...participantFromAgent(agent),
      id: p.id,
      initiative: p.initiative,
      initiativeRolled: p.initiativeRolled,
      hidden: p.hidden,
      playerAccess: p.playerAccess,
    };
  });
  const combat = retireCombatParticipants(
    encounter,
    retired,
    " Encerrada na restauração das fichas originais, sem aplicar efeitos.",
  );
  return {
    ...encounter,
    participants,
    active: false,
    ...(combat ? { combat } : {}),
  };
}

function retireCombatParticipants(
  encounter: Encounter,
  retired: Set<string>,
  message: string,
) {
  const combat = encounter.combat && structuredClone(encounter.combat);
  if (combat) {
    for (const id of retired) delete combat.budgets[id];
    combat.effects = combat.effects.filter((effect) => {
      if (
        !retired.has(effect.sourceId) &&
        !retired.has(effect.targetId) &&
        !retired.has(effect.power?.enemyId || "")
      )
        return true;
      const budget = combat.budgets[effect.targetId];
      if (budget && budget.key === effect.appliedKey) {
        if (effect.grant === "standard") {
          budget.standard = Math.max(
            0,
            budget.standard + budget.restricted - 1,
          );
          budget.restricted = 0;
        } else if (effect.grant === "move") {
          const key = effect.noRitual ? "restrictedMove" : "move";
          budget[key] = Math.max(0, (budget[key] || 0) - 1);
        } else if (effect.grant === "meleeAttack")
          budget.meleeAttack = Math.max(0, (budget.meleeAttack || 0) - 1);
        else if (effect.grant === "attack")
          budget.attack = Math.max(0, budget.attack - 1);
      }
      return false;
    });
    combat.events = combat.events.map((event) =>
      event.pending &&
      !event.resolved &&
      (retired.has(event.actorId) ||
        event.targetIds.some((id) => retired.has(id)))
        ? {
            ...event,
            resolved: true,
            text: event.text + message,
          }
        : event,
    );
  }
  return combat;
}
