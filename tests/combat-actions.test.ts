import test from "node:test";
import assert from "node:assert/strict";
import { newAgent, maximums, type Agent, type Item } from "../lib/rules";
import { fearAttributes, fearLoss } from "../lib/fear";
import { adjustedAttackPool, rollAttackDice } from "../lib/combat-dice";
import { participantFromAgent, advanceTurn, removeParticipant } from "../lib/combat";
import {
  budgetFor,
  combatOptions,
  emptyLedger,
  turnKey,
  type CombatCommand,
  type CombatRule,
} from "../lib/combat-actions";
import {
  executeCombatCommand,
  type CombatContext,
} from "../lib/server/combat-engine";
function item(
  name: string,
  kind: Item["kind"] = "Poder",
  extra: Partial<Item> = {},
): Item {
  return {
    id: crypto.randomUUID(),
    name,
    kind,
    quantity: 1,
    spaces: 0,
    damage: "",
    notes: "",
    ...extra,
  };
}
function setup() {
  const a = newAgent("Ana"),
    b = newAgent("Bia");
  const campaign = crypto.randomUUID();
  for (const f of [a, b]) {
    f.campaign_id = campaign;
    f.nex = 65;
    f.resources = { ...maximums(f), pe: 100, pd: 100 };
  }
  b.resources.pv = 2;
  const pa = participantFromAgent(a),
    pb = participantFromAgent(b);
  const c: CombatContext = {
    role: "player",
    actorId: pa.id,
    revision: 1,
    encounter: {
      id: crypto.randomUUID(),
      campaign_id: campaign,
      name: "Teste",
      round: 1,
      turn: 0,
      active: true,
      started: true,
      participants: [pa, pb],
      combat: emptyLedger(),
    },
    sheets: { [a.id]: a, [b.id]: b },
    sheetVersions: { [a.id]: "version-a", [b.id]: "version-b" },
  };
  return { c, a, b, pa, pb };
}
function apply(
  c: CombatContext,
  command: CombatCommand,
  roll = (s: number) => s,
  actor = c.actorId!,
) {
  const r = executeCombatCommand(c, command, actor, roll);
  c.encounter = r.encounter;
  c.revision++;
  for (const p of r.patches) {
    const { id, face, version, ...patch } = p;
    const a = c.sheets[id];
    if (face === "alternate") Object.assign(a.alternate!.face, patch);
    else Object.assign(a, patch);
  }
  return r;
}
function newTurn(c: CombatContext) {
  c.encounter = {
    ...c.encounter,
    round: c.encounter.round + 1,
    turn: 0,
    turnSerial: (c.encounter.turnSerial || 0) + 1,
  };
}

test("authority: inactive, closed, off-turn, unselected and forged actors cannot act", () => {
  for (const mode of [
    "inactive",
    "closed",
    "offturn",
    "unselected",
    "forged",
  ]) {
    const { c, pa, pb } = setup();
    if (mode === "inactive") c.encounter.active = false;
    if (mode === "closed") c.encounter.started = false;
    if (mode === "offturn") c.encounter.turn = 1;
    if (mode === "unselected") pa.playerAccess = false;
    assert.throws(() =>
      executeCombatCommand(
        c,
        { kind: "use", optionId: "free" },
        mode === "forged" ? pb.id : pa.id,
      ),
    );
  }
});
test("movement spends move then standard; over-spend rejects without mutating the context", () => {
  const { c, pa } = setup();
  const snapshot = structuredClone(c);
  const first = executeCombatCommand(
    c,
    { kind: "use", optionId: "move" },
    pa.id,
  );
  assert.deepEqual(c, snapshot);
  assert.equal(first.encounter.combat!.budgets[pa.id].move, 0);
  apply(c, { kind: "use", optionId: "move" });
  apply(c, { kind: "use", optionId: "move" });
  assert.throws(() => apply(c, { kind: "use", optionId: "move" }), /gasta/);
});
test("cicatrizante consumes exactly one unit and healing clamps to the target maximum", () => {
  const { c, a, b, pb } = setup();
  const heal = item("Cicatrizante", "Item", { quantity: 2 });
  a.inventory.push(heal);
  b.resources.pv = maximums(b).pv - 1;
  const r = apply(c, { kind: "use", optionId: heal.id, targetIds: [pb.id] });
  assert.equal(b.resources.pv, maximums(b).pv);
  assert.equal(a.inventory[0].quantity, 1);
  assert.equal(r.event.rolls[0].expression, "2d8+2");
  assert.equal(r.patches.length, 2);
});
test("first aid uses INT, training, escalating scene DT and removes dying/unconscious", () => {
  const { c, a, b, pb } = setup();
  a.skills.Medicina = 5;
  a.inventory.push(item("Kit de Medicina", "Item"));
  b.resources.pv = 0;
  b.conditions = ["Morrendo", "Inconsciente"];
  let r = apply(c, { kind: "use", optionId: "firstAid", targetIds: [pb.id] });
  assert.equal(r.event.rolls[0].dice.length, 3);
  assert.equal(r.event.rolls[0].total, 25);
  assert.equal(b.resources.pv, 1);
  assert.deepEqual(b.conditions, []);
  b.resources.pv = 0;
  b.conditions = ["Morrendo"];
  newTurn(c);
  r = apply(c, { kind: "use", optionId: "firstAid", targetIds: [pb.id] });
  assert.match(r.event.text, /DT 25/);
  newTurn(c);
  a.inventory = [];
  b.resources.pv = 0;
  b.conditions = ["Morrendo"];
  r = apply(c, { kind: "use", optionId: "firstAid", targetIds: [pb.id] });
  assert.equal(r.event.rolls[0].total, 20);
  assert.match(r.event.text, /Falha/);
});
test("paramedic requires a kit and unlocks one boost per threshold", () => {
  const { c, a, pb } = setup();
  const ability = item("Paramédico");
  a.inventory.push(ability);
  assert.ok(!combatOptions(a).some((o) => o.id === ability.id));
  a.inventory.push(item("Kit médico", "Item"));
  assert.throws(
    () =>
      apply(c, {
        kind: "use",
        optionId: ability.id,
        targetIds: [pb.id],
        boost: 3,
      }),
    /NEX/,
  );
  const r = apply(c, {
    kind: "use",
    optionId: ability.id,
    targetIds: [pb.id],
    boost: 2,
  });
  assert.equal(r.event.rolls[0].expression, "4d10");
  assert.equal(a.resources.pe, 96);
  assert.equal(r.event.rolls.length, 1);
});
test("Surto Temporal grants self a standard action and rejects re-use in the scene", () => {
  const { c, a, pa, pb } = setup();
  const ability = item("Surto Temporal");
  a.inventory.push(ability);
  assert.throws(
    () => apply(c, { kind: "use", optionId: ability.id, targetIds: [pb.id] }),
    /você/,
  );
  apply(c, { kind: "use", optionId: ability.id, targetIds: [pa.id] });
  assert.equal(a.resources.pe, 97);
  assert.equal(budgetFor(c.encounter, pa, a).standard, 2);
  assert.throws(() => apply(c, { kind: "use", optionId: ability.id }), /usado/);
  newTurn(c);
  assert.throws(() => apply(c, { kind: "use", optionId: ability.id }), /usado/);
});
test("Estrategista queues an ally move for their turn, without letting them act early or repeatedly apply it", () => {
  const { c, a, b, pa, pb } = setup();
  const ability = item("Estrategista");
  a.inventory.push(ability);
  apply(c, { kind: "use", optionId: ability.id, targetIds: [pb.id] });
  c.actorId = pb.id;
  assert.throws(() => apply(c, { kind: "use", optionId: "move" }), /Aguarde/);
  c.actorId = pa.id;
  apply(c, { kind: "end" });
  c.actorId = pb.id;
  assert.equal(budgetFor(c.encounter, pb, b).move, 2);
  apply(c, { kind: "use", optionId: "move" });
  assert.equal(budgetFor(c.encounter, pb, b).move, 1);
  assert.equal(c.encounter.combat!.effects.length, 0);
});
function speed() {
  const data = setup();
  data.a.className = "Ocultista";
  data.a.skills.Ocultismo = 15;
  const ritual = item("Velocidade Mortal", "Ritual", {
    execution: "padrão",
    element: "Morte",
    circle: 2,
    cost: 3,
  });
  data.a.inventory.push(ritual);
  return { ...data, ritual };
}
test("Velocidade Mortal discente adds unrestricted standard actions and charges upkeep on the next caster turn", () => {
  const { c, a, pa, ritual } = speed();
  apply(c, {
    kind: "use",
    optionId: ritual.id,
    targetIds: [pa.id],
    variant: "discente",
  });
  const budget = budgetFor(c.encounter, pa, a);
  assert.equal(budget.standard, 1);
  assert.equal(budget.restricted, 0);
  assert.throws(
    () => apply(c, { kind: "use", optionId: ritual.id, targetIds: [pa.id] }),
    /acumulam/,
  );
  newTurn(c);
  assert.throws(() => apply(c, { kind: "use", optionId: "move" }), /Sustente/);
  const effect = c.encounter.combat!.effects[0];
  apply(c, { kind: "sustain", eventId: effect.id });
  assert.equal(a.resources.pe, 93);
  assert.throws(
    () => apply(c, { kind: "sustain", eventId: effect.id }),
    /sustentado/,
  );
});
test("ending upkeep removes its action and a GM advancing past unpaid upkeep drops the effect", () => {
  const { c, a, pa, ritual } = speed();
  apply(c, { kind: "use", optionId: ritual.id, targetIds: [pa.id] });
  newTurn(c);
  apply(c, { kind: "stopEffect", eventId: c.encounter.combat!.effects[0].id });
  assert.equal(budgetFor(c.encounter, pa, a).move, 1);
  assert.equal(c.encounter.combat!.effects.length, 0);
  newTurn(c);
  apply(c, { kind: "use", optionId: ritual.id, targetIds: [pa.id] });
  newTurn(c);
  c.encounter = advanceTurn(c.encounter);
  assert.equal(c.encounter.combat!.effects.length, 0);
});
test("ritual cost applies SAN/permanent SAN or PD conversion, using the actor INT test", () => {
  for (const determination of [false, true]) {
    const { c, a, pb } = setup();
    a.className = "Ocultista";
    a.determination = determination;
    a.skills.Ocultismo = 0;
    const ritual = item("Cicatrização", "Ritual", {
      execution: "padrão",
      circle: 1,
      element: "Morte",
    });
    a.inventory.push(ritual);
    const san = a.resources.san;
    apply(c, { kind: "use", optionId: ritual.id, targetIds: [pb.id] }, () => 1);
    assert.equal(
      a.resources[determination ? "pd" : "san"],
      determination ? 97 : san - 1,
    );
    assert.equal(a.adjustments.san, determination ? 0 : -1);
  }
});
test("invented actions, unavailable NEX abilities and hidden targets are rejected", () => {
  const { c, a, pb } = setup();
  assert.throws(
    () => apply(c, { kind: "use", optionId: "invented", targetIds: [pb.id] }),
    /disponível/,
  );
  pb.hidden = true;
  assert.throws(
    () => apply(c, { kind: "use", optionId: "unarmed", targetIds: [pb.id] }),
    /Alvo/,
  );
  a.nex = 5;
  const power = item("Estrategista");
  a.inventory.push(power);
  assert.ok(!combatOptions(a).some((x) => x.id === power.id));
});
test("attack rolls leave damage pending; only GM can apply a final value once", () => {
  const { c, a, b, pa, pb } = setup();
  b.resources.pv = 30;
  const weapon = item("Faca", "Arma", {
    damage: "1d4",
    critical: "x3",
    weaponType: "Corpo a corpo",
  });
  a.inventory.push(weapon);
  const attack = apply(c, {
    kind: "use",
    optionId: weapon.id,
    targetIds: [pb.id],
  });
  assert.equal(attack.event.pending, "damage");
  assert.equal(attack.event.proposedDamage, undefined);
  assert.equal(attack.event.rolls.length, 1);
  assert.equal(attack.event.damageRoll?.formula, "3d4+1");
  apply(c, { kind: "damage", eventId: attack.event.id, damageDice: "3d4+1" });
  assert.equal(
    c.encounter.combat!.events.find((x) => x.id === attack.event.id)!
      .proposedDamage,
    13,
  );
  assert.equal(b.resources.pv, 30);
  assert.throws(
    () => apply(c, { kind: "resolve", eventId: attack.event.id, amount: 7 }),
    /mestre/,
  );
  c.role = "master";
  apply(
    c,
    { kind: "resolve", eventId: attack.event.id, amount: 7 },
    (s) => s,
    pa.id,
  );
  assert.equal(b.resources.pv, 23);
  assert.throws(
    () => apply(c, { kind: "resolve", eventId: attack.event.id, amount: 7 }),
    /resolvida/,
  );
});
test("Ataque Extra costs two, needs an earlier attack and can only be used once per round", () => {
  const { c, a, pb } = setup();
  a.inventory.push(item("Ataque Extra"));
  const cmd: CombatCommand = {
    kind: "use",
    optionId: "unarmed",
    targetIds: [pb.id],
    extraAttack: true,
  };
  assert.throws(() => apply(c, cmd), /anterior/);
  apply(c, { ...cmd, extraAttack: false });
  apply(c, cmd);
  assert.equal(a.resources.pe, 98);
  assert.throws(() => apply(c, cmd), /usado/);
});
test("GM can configure a bandage with a Medicine test, healing and item consumption", () => {
  const { c, a, b, pb } = setup();
  a.skills.Medicina = 5;
  a.inventory.push(item("Kit de Medicina", "Item"));
  const bandage = item("Bandagem", "Item");
  a.inventory.push(bandage);
  const rule: CombatRule = {
    itemId: bandage.id,
    name: bandage.name,
    action: "standard",
    pe: 0,
    effect: "heal",
    formula: "1d6+2",
    target: "ally",
    timing: "now",
    limit: "turn",
    consume: true,
    medicine: true,
    difficulty: 20,
    noRitual: false,
    note: "Regra desta mesa",
  };
  c.encounter.combatRules = { [bandage.id]: rule };
  const r = apply(c, { kind: "use", optionId: bandage.id, targetIds: [pb.id] });
  assert.equal(r.event.rolls[0].label, "Medicina");
  assert.equal(b.resources.pv, 10);
  assert.ok(!a.inventory.some((i) => i.id === bandage.id));
});
test("retired alternate face cannot act or mutate the original or archived sheet", () => {
  const { c, a, pa, pb } = setup();
  const face = newAgent("Outra face");
  face.campaign_id = a.campaign_id;
  face.nex = 35;
  face.resources.pe = 30;
  const heal = item("Cicatrizante", "Item");
  face.inventory.push(heal);
  a.alternate = { approvedCampaignId: a.campaign_id!, face };
  pa.face = "alternate";
  const before = structuredClone(c);
  assert.throws(
    () => apply(c, { kind: "use", optionId: heal.id, targetIds: [pb.id] }),
    /desativada/,
  );
  assert.deepEqual(c, before);
  assert.doesNotThrow(() => JSON.stringify(c));
});
test("minimum PE cost may exceed a low-NEX turn limit once, but a second paid action may not", () => {
  const { c, a } = setup();
  a.nex = 5;
  const surge = item("Surto Temporal");
  const homebrew = item("Pequena cura", "Item");
  a.inventory.push(surge, homebrew);
  c.encounter.combatRules = {
    [homebrew.id]: {
      itemId: homebrew.id,
      name: homebrew.name,
      action: "free",
      pe: 1,
      effect: "heal",
      formula: "1d4",
      target: "self",
      timing: "now",
      limit: "turn",
      consume: false,
      medicine: false,
      difficulty: 20,
      noRitual: false,
      note: "",
    },
  };
  apply(c, { kind: "use", optionId: surge.id });
  assert.equal(a.resources.pe, 97);
  apply(c, { kind: "use", optionId: "move" });
  apply(c, { kind: "use", optionId: "free" });
  assert.throws(
    () => apply(c, { kind: "use", optionId: homebrew.id }),
    /Limite/,
  );
  newTurn(c);
  apply(c, { kind: "use", optionId: homebrew.id });
  assert.equal(a.resources.pe, 96);
});
test("zero PV prevents taking actions and turn completion does not reset another player budget", () => {
  const { c, a, b, pa, pb } = setup();
  a.resources.pv = 0;
  assert.throws(() => apply(c, { kind: "use", optionId: "free" }), /condição/);
  a.resources.pv = 5;
  apply(c, { kind: "use", optionId: "move" });
  const key = turnKey(c.encounter);
  apply(c, { kind: "end" });
  assert.equal(c.encounter.participants[c.encounter.turn].id, pb.id);
  assert.notEqual(turnKey(c.encounter), key);
  assert.equal(c.encounter.combat!.budgets[pa.id].ended, true);
  assert.equal(budgetFor(c.encounter, pb, b).move, 1);
});

test("GM conditions block actions and first aid preserves unrelated GM conditions", () => {
  const { c, a, b, pa, pb } = setup();
  pa.conditions = "Atordoado";
  assert.throws(() => apply(c, { kind: "use", optionId: "free" }), /condição/);
  pa.conditions = "";
  a.skills.Medicina = 10;
  b.resources.pv = 0;
  b.conditions = ["Morrendo"];
  pb.conditions = "Morrendo, Inconsciente, Fatigado";
  apply(c, { kind: "use", optionId: "firstAid", targetIds: [pb.id] });
  assert.equal(c.encounter.participants[1].conditions, "Fatigado");
  assert.equal(b.resources.pv, 1);
});

test("legacy Eletrocussão recovers execution and cost, consumes standard once and asks for a separate damage roll", () => {
  const { c, a, b, pa, pb } = setup();
  a.skills.Ocultismo = 20;
  const ritual = item("Eletrocussão", "Ritual");
  a.inventory.push(ritual);
  const option = combatOptions(a).find((o) => o.id === ritual.id)!;
  assert.equal(option.action, "standard");
  assert.equal(option.pe, 1);
  assert.equal(option.formula, "3d6");
  const r = apply(c, { kind: "use", optionId: ritual.id, targetIds: [pb.id] });
  assert.equal(a.resources.pe, 99);
  assert.equal(c.encounter.combat!.budgets[pa.id].standard, 0);
  assert.equal(r.event.rolls.length, 1);
  assert.equal(r.event.rolls[0].label, "Ocultismo");
  assert.equal(b.resources.pv, 2);
  assert.equal(r.event.damageRoll?.formula, "3d6");
  apply(c, { kind: "damage", eventId: r.event.id, damageDice: "3d6+1d4+2" });
  const pending = c.encounter.combat!.events.find((x) => x.id === r.event.id)!;
  assert.equal(pending.proposedDamage, 24);
  assert.equal(a.resources.pe, 99);
  assert.equal(c.encounter.combat!.budgets[pa.id].standard, 0);
  assert.equal(b.resources.pv, 2);
});
test("investigation uses INT and training and spends a full action, without inventing a success DT", () => {
  const { c, a, pa } = setup();
  a.skills.Investigação = 5;
  const r = apply(c, {
    kind: "use",
    optionId: "investigate",
    note: "Examino a escrivaninha",
  });
  assert.equal(r.event.rolls[0].dice.length, 3);
  assert.equal(r.event.rolls[0].total, 25);
  assert.equal(r.event.pending, "interpretation");
  assert.equal(c.encounter.combat!.budgets[pa.id].standard, 0);
  assert.equal(c.encounter.combat!.budgets[pa.id].move, 0);
  assert.throws(
    () => apply(c, { kind: "use", optionId: "investigate" }),
    /gasta/,
  );
});
test("ad hoc actions require a description and spend exactly the selected action category", () => {
  for (const action of ["standard", "move", "free", "full"] as const) {
    const { c, pa } = setup();
    assert.throws(
      () => apply(c, { kind: "use", optionId: `custom:${action}` }),
      /Descreva/,
    );
    const r = apply(c, {
      kind: "use",
      optionId: `custom:${action}`,
      note: "Opero o mecanismo da porta",
    });
    const budget = c.encounter.combat!.budgets[pa.id];
    assert.equal(
      budget.standard,
      action === "standard" || action === "full" ? 0 : 1,
    );
    assert.equal(budget.move, action === "move" || action === "full" ? 0 : 1);
    assert.equal(r.event.pending, "interpretation");
    assert.match(r.event.text, /mecanismo/);
  }
});
test("delaying moves the current actor after a lower-initiative ally and retains order across rounds and sort/resume", () => {
  const { c, a, b, pa, pb } = setup();
  pa.initiative = 20;
  pb.initiative = 10;
  const enemy = {
    id: crypto.randomUUID(),
    name: "Ameaça",
    pv: 40,
    maxPv: 40,
    initiative: 15,
    hidden: false,
    conditions: "",
  };
  c.encounter.participants = [pa, enemy, pb];
  const before = structuredClone(c);
  const r = apply(c, { kind: "delay", afterId: pb.id });
  assert.deepEqual(
    c.encounter.participants.map((p) => p.id),
    [enemy.id, pb.id, pa.id],
  );
  assert.equal(c.encounter.turn, 0);
  assert.equal(c.encounter.round, 1);
  assert.equal(c.encounter.participants[2].initiative, 10);
  assert.deepEqual(a.resources, before.sheets[a.id].resources);
  assert.deepEqual(b.resources, before.sheets[b.id].resources);
  assert.equal(r.patches.length, 0);
  c.encounter = advanceTurn(c.encounter);
  c.encounter = advanceTurn(c.encounter);
  assert.equal(c.encounter.participants[c.encounter.turn].id, pa.id);
  assert.equal(
    budgetFor(c.encounter, c.encounter.participants[2], a).standard,
    1,
  );
  apply(c, { kind: "end" });
  assert.equal(c.encounter.round, 2);
  assert.equal(c.encounter.participants[c.encounter.turn].id, enemy.id);
});
test("delay rejects spent/free actions, hidden targets, targets already passed, self, enemies and the initiative floor", () => {
  for (const invalid of [
    "spent",
    "free",
    "hidden",
    "above",
    "self",
    "enemy",
    "floor",
  ]) {
    const { c, a, pa, pb } = setup();
    pa.initiative = 20;
    pb.initiative = 10;
    if (invalid === "spent") apply(c, { kind: "use", optionId: "move" });
    if (invalid === "free") apply(c, { kind: "use", optionId: "free" });
    if (invalid === "hidden") pb.hidden = true;
    if (invalid === "above") pb.initiative = 25;
    if (invalid === "enemy") delete pb.agentId;
    if (invalid === "floor") {
      a.skills.Iniciativa = 5;
      pb.initiative = -6;
    }
    assert.throws(() =>
      apply(c, { kind: "delay", afterId: invalid === "self" ? pa.id : pb.id }),
    );
  }
});
test("manual attack expressions use the entered pool and bonus; damage is separate, single-use and owned by its actor", () => {
  const { c, b, pa, pb } = setup();
  let calls = 0;
  const attack = apply(
    c,
    {
      kind: "use",
      optionId: "unarmed",
      targetIds: [pb.id],
      attackDice: "4d20+7",
      attackMode: "lowest",
    },
    () => {
      calls++;
      return calls;
    },
  );
  assert.equal(calls, 4);
  assert.equal(attack.event.rolls[0].total, 8);
  assert.equal(attack.event.proposedDamage, undefined);
  assert.throws(() => apply(c, { kind: "end" }), /dano pendente/);
  assert.throws(() =>
    apply(
      c,
      { kind: "damage", eventId: attack.event.id, damageDice: "2d6+3" },
      (s) => s,
      pb.id,
    ),
  );
  const hp = b.resources.pv;
  const dmg = apply(c, {
    kind: "damage",
    eventId: attack.event.id,
    damageDice: "2d6+1d4+3",
  });
  assert.equal(dmg.event.rolls[0].total, 19);
  assert.equal(b.resources.pv, hp);
  assert.throws(
    () =>
      apply(c, {
        kind: "damage",
        eventId: attack.event.id,
        damageDice: "2d6+3",
      }),
    /já foi realizada/,
  );
  assert.equal(c.encounter.combat!.budgets[pa.id].standard, 0);
  apply(c, { kind: "end" });
});
test("invalid attack/damage expressions cannot consume actions, alter HP or replace a confirmed roll", () => {
  const { c, pb } = setup();
  const before = structuredClone(c);
  assert.throws(
    () =>
      apply(c, {
        kind: "use",
        optionId: "unarmed",
        targetIds: [pb.id],
        attackDice: "999999d20",
      }),
    /Ataque/,
  );
  assert.deepEqual(c, before);
  const attack = apply(c, {
    kind: "use",
    optionId: "unarmed",
    targetIds: [pb.id],
  });
  const staged = structuredClone(c);
  assert.throws(
    () =>
      apply(c, {
        kind: "damage",
        eventId: attack.event.id,
        damageDice: "process.exit()",
      }),
    /Dano/,
  );
  assert.deepEqual(c, staged);
  apply(c, { kind: "damage", eventId: attack.event.id, skipDamage: true });
  assert.equal(
    c.encounter.combat!.events.find((x) => x.id === attack.event.id)!.resolved,
    true,
  );
  apply(c, { kind: "end" });
});
test("damage stage is locked to the original turn even after the GM advances the turn", () => {
  const { c, pb } = setup();
  const attack = apply(c, {
    kind: "use",
    optionId: "unarmed",
    targetIds: [pb.id],
  });
  c.encounter = advanceTurn(advanceTurn(c.encounter));
  assert.throws(
    () =>
      apply(c, { kind: "damage", eventId: attack.event.id, damageDice: "2d6" }),
    /neste turno/,
  );
});

test("GM may arbitrate damage before a roll and the resolved event cannot be rolled later", () => {
  const { c, b, pb } = setup();
  b.resources.pv = 30;
  const hit = apply(c, {
    kind: "use",
    optionId: "unarmed",
    targetIds: [pb.id],
  });
  c.role = "master";
  const result = apply(c, {
    kind: "resolve",
    eventId: hit.event.id,
    amount: 4,
    note: "Resolução da mesa",
  });
  assert.equal(b.resources.pv, 26);
  assert.match(result.event.text, /definido pelo mestre antes/);
  c.role = "player";
  assert.throws(
    () =>
      apply(c, { kind: "damage", eventId: hit.event.id, damageDice: "1d6" }),
    /já foi realizada/,
  );
});
test("hiding the damage target does not trap a player behind an invisible pending roll", () => {
  const { c, pb } = setup();
  apply(c, { kind: "use", optionId: "unarmed", targetIds: [pb.id] });
  c.encounter.participants[1].hidden = true;
  assert.doesNotThrow(() => apply(c, { kind: "end" }));
});

test("extra actions are committed immediately and both standards can actually be spent after JSON reload", () => {
  const { c, a, pa } = setup();
  const surge = item("Surto Temporal");
  a.inventory.push(surge);
  apply(c, { kind: "use", optionId: surge.id });
  assert.equal(c.encounter.combat!.budgets[pa.id].standard, 2);
  c.encounter = JSON.parse(JSON.stringify(c.encounter));
  for (let i = 0; i < 2; i++)
    apply(c, { kind: "use", optionId: "custom:standard", note: "Agir" });
  assert.equal(budgetFor(c.encounter, pa, a).standard, 0);
  assert.throws(
    () =>
      apply(c, { kind: "use", optionId: "custom:standard", note: "Terceira" }),
    /gasta/,
  );
  newTurn(c);
  assert.equal(budgetFor(c.encounter, pa, a).standard, 1);
});

test("sustaining discente preserves two standards and movement across multiple complete rounds", () => {
  const { c, a, pa, ritual } = speed();
  apply(c, {
    kind: "use",
    optionId: ritual.id,
    targetIds: [pa.id],
    variant: "discente",
  });
  assert.equal(c.encounter.combat!.budgets[pa.id].standard, 1);
  assert.equal(c.encounter.combat!.budgets[pa.id].restricted, 0);
  apply(c, {
    kind: "use",
    optionId: "custom:standard",
    note: "Ação extra imediata",
  });
  for (let round = 0; round < 3; round++) {
    newTurn(c);
    c.encounter = JSON.parse(JSON.stringify(c.encounter));
    const pe = a.resources.pe;
    const before = budgetFor(c.encounter, pa, a);
    const effect = c.encounter.combat!.effects[0];
    apply(c, { kind: "sustain", eventId: effect.id });
    const after = budgetFor(c.encounter, pa, a);
    assert.equal(after.standard, 2);
    assert.equal(after.restricted, 0);
    assert.equal(after.move, 1);
    assert.equal(
      after.standard + after.restricted,
      before.standard + before.restricted,
    );
    assert.equal(a.resources.pe, pe - 1);
    for (let i = 0; i < 2; i++)
      apply(c, {
        kind: "use",
        optionId: "custom:standard",
        note: "Ação efetiva",
      });
    assert.throws(
      () =>
        apply(c, {
          kind: "use",
          optionId: "custom:standard",
          note: "Não há terceira",
        }),
      /gasta/,
    );
    apply(c, { kind: "use", optionId: "move" });
    apply(c, { kind: "end" });
  }
});

test("basic speed grants movement that cannot be used to cast even a movement ritual", () => {
  const { c, a, pa, ritual } = speed();
  const quick = item("Ritual breve", "Ritual", {
    execution: "movimento",
    circle: 1,
    element: "Medo",
    cost: 0,
  });
  a.inventory.push(quick);
  apply(c, { kind: "use", optionId: ritual.id, targetIds: [pa.id] });
  assert.equal(c.encounter.combat!.budgets[pa.id].restrictedMove, 1);
  apply(c, { kind: "use", optionId: quick.id, targetIds: [pa.id] });
  assert.throws(
    () => apply(c, { kind: "use", optionId: quick.id, targetIds: [pa.id] }),
    /gasta/,
  );
  apply(c, { kind: "use", optionId: "move" });
  assert.equal(budgetFor(c.encounter, pa, a).restrictedMove, 0);
});

test("self and ally grant effects allow the exact number of uses, including repeated moves", () => {
  for (const kind of ["standard", "move"] as const) {
    const { c, a, pa } = setup();
    const surge = item("Surto de Adrenalina");
    a.inventory.push(surge);
    apply(c, { kind: "use", optionId: surge.id, grant: kind });
    assert.equal(c.encounter.combat!.budgets[pa.id][kind], 2);
    for (let i = 0; i < 3; i++) apply(c, { kind: "use", optionId: "move" });
    assert.throws(() => apply(c, { kind: "use", optionId: "move" }), /gasta/);
  }
  const { c, a, b, pb } = setup();
  a.nex = 99;
  const command = item("Oficial Comandante");
  a.inventory.push(command);
  apply(c, { kind: "use", optionId: command.id, targetIds: [pb.id] });
  apply(c, { kind: "end" });
  c.actorId = pb.id;
  assert.equal(budgetFor(c.encounter, pb, b).standard, 2);
  for (let i = 0; i < 2; i++)
    apply(c, {
      kind: "use",
      optionId: "custom:standard",
      note: "Ordem cumprida",
    });
  assert.throws(
    () => apply(c, { kind: "use", optionId: "custom:standard", note: "Outra" }),
    /gasta/,
  );
});

test("GM skipping the recipient turn expires one-off actions instead of granting them a round late", () => {
  const { c, a, b, pa, pb } = setup();
  a.inventory.push(item("Estrategista"));
  apply(c, {
    kind: "use",
    optionId: a.inventory.at(-1)!.id,
    targetIds: [pb.id],
  });
  c.encounter = advanceTurn(c.encounter);
  assert.equal(budgetFor(c.encounter, pb, b).move, 2);
  c.encounter = advanceTurn(c.encounter);
  assert.equal(c.encounter.combat!.effects.length, 0);
  c.encounter = advanceTurn(c.encounter);
  assert.equal(budgetFor(c.encounter, pb, b).move, 1);
  assert.notEqual(pa.id, pb.id);
});

test("unconditional explicit extra-action text works for custom powers, items and rituals", () => {
  for (const kind of ["Poder", "Item", "Ritual"] as const) {
    const { c, a, pa } = setup();
    a.className = "Ocultista";
    const source = item("Impulso", kind, {
      execution: "livre",
      cost: 1,
      element: "Medo",
      notes: "Você recebe uma ação padrão adicional neste turno.",
    });
    a.inventory.push(source);
    assert.equal(
      combatOptions(a).find((x) => x.id === source.id)?.effect,
      kind === "Poder" ? "power" : "grant",
    );
    apply(c, { kind: "use", optionId: source.id });
    assert.equal(c.encounter.combat!.budgets[pa.id].standard, 2);
    assert.equal(a.resources.pe, 99);
    assert.throws(
      () => apply(c, { kind: "use", optionId: source.id }),
      /usado/,
    );
    for (let i = 0; i < 2; i++)
      apply(c, { kind: "use", optionId: "custom:standard", note: "Agir" });
  }
});

test("conditional grants are not invented from partial descriptions", () => {
  for (const notes of [
    "Se estiver escondido, você recebe uma ação padrão adicional.",
    "Você recebe uma ação de movimento extra apenas para se deslocar.",
    "Caso um aliado morra, você recebe uma ação padrão extra.",
    "Discente: você recebe uma ação padrão extra.",
    "Você recebe uma ação de movimento extra por turno.",
  ]) {
    const a = newAgent();
    a.inventory.push(
      item("Condicional", "Poder", { execution: "livre", notes }),
    );
    assert.notEqual(
      combatOptions(a).find((x) => x.name === "Condicional")?.effect,
      "grant",
    );
  }
});

test("GM-configured scene grants recur without stacking, can end and do not charge upkeep", () => {
  const { c, a, pa } = setup();
  const source = item("Bênção", "Item");
  a.inventory.push(source);
  c.encounter.combatRules = {
    [source.id]: {
      itemId: source.id,
      name: source.name,
      action: "free",
      pe: 0,
      effect: "grant",
      grant: "standard",
      target: "self",
      timing: "scene",
      limit: "turn",
      consume: false,
      medicine: false,
      difficulty: 20,
      noRitual: false,
      note: "",
    },
  };
  apply(c, { kind: "use", optionId: source.id });
  assert.equal(c.encounter.combat!.budgets[pa.id].standard, 2);
  newTurn(c);
  assert.throws(
    () => apply(c, { kind: "use", optionId: source.id }),
    /acumulam/,
  );
  apply(c, { kind: "use", optionId: "custom:standard", note: "Agir" });
  assert.equal(budgetFor(c.encounter, pa, a).standard, 1);
  newTurn(c);
  assert.equal(budgetFor(c.encounter, pa, a).standard, 2);
  apply(c, { kind: "stopEffect", eventId: c.encounter.combat!.effects[0].id });
  assert.equal(budgetFor(c.encounter, pa, a).standard, 1);
  assert.equal(a.resources.pe, 100);
});

test("Crânio Espiral actually grants a usable standard, once per round, without consuming the item", () => {
  const { c, a, pa } = setup();
  const skull = item("Crânio Espiral", "Item");
  a.inventory.push(skull);
  const result = apply(c, { kind: "use", optionId: skull.id });
  assert.equal(c.encounter.combat!.budgets[pa.id].standard, 2);
  assert.match(result.event.text, /Vontade/);
  assert.equal(result.event.pending, "interpretation");
  assert.equal(a.inventory.find((x) => x.id === skull.id)?.quantity, 1);
  assert.throws(() => apply(c, { kind: "use", optionId: skull.id }), /usado/);
  for (let i = 0; i < 2; i++)
    apply(c, { kind: "use", optionId: "custom:standard", note: "Agir" });
});

test("standard credits can replace movement when paying a complete action", () => {
  const { c, a, pa } = setup();
  a.inventory.push(item("Surto Temporal"));
  apply(c, { kind: "use", optionId: a.inventory.at(-1)!.id });
  apply(c, { kind: "use", optionId: "move" });
  apply(c, { kind: "use", optionId: "investigate" });
  assert.equal(budgetFor(c.encounter, pa, a).standard, 0);
  assert.equal(budgetFor(c.encounter, pa, a).move, 0);
});

test("two sustained action effects require Fluxo de Poder and separate free-action upkeep", () => {
  const { c, a, pa, ritual } = speed();
  const other = item("Impulso sustentado", "Ritual", {
    execution: "livre",
    duration: "sustentada",
    circle: 1,
    element: "Medo",
    cost: 1,
    notes: "Você recebe uma ação de movimento extra por turno.",
  });
  a.inventory.push(other);
  apply(c, {
    kind: "use",
    optionId: ritual.id,
    targetIds: [pa.id],
    variant: "discente",
  });
  const snapshot = JSON.stringify(c);
  assert.throws(
    () => apply(c, { kind: "use", optionId: other.id }),
    /Fluxo de Poder/,
  );
  assert.equal(JSON.stringify(c), snapshot);
  a.inventory.push(item("Fluxo de Poder"));
  apply(c, { kind: "use", optionId: other.id });
  newTurn(c);
  const pe = a.resources.pe;
  for (const x of [...c.encounter.combat!.effects])
    apply(c, { kind: "sustain", eventId: x.id });
  assert.equal(a.resources.pe, pe - 2);
  const budget = budgetFor(c.encounter, pa, a);
  assert.equal(budget.standard + budget.restricted, 2);
  assert.equal(budget.move, 2);
});

test("both standard actions from sustained speed can cast rituals", () => {
  const { c, a, pa, ritual } = speed();
  const regular = item("Ritual original", "Ritual", {
    execution: "padrão",
    circle: 1,
    element: "Medo",
    cost: 1,
  });
  a.inventory.push(regular);
  apply(c, {
    kind: "use",
    optionId: ritual.id,
    targetIds: [pa.id],
    variant: "discente",
  });
  newTurn(c);
  apply(c, { kind: "sustain", eventId: c.encounter.combat!.effects[0].id });
  apply(c, { kind: "use", optionId: regular.id, targetIds: [pa.id] });
  assert.equal(budgetFor(c.encounter, pa, a).standard, 1);
  apply(c, { kind: "use", optionId: regular.id, targetIds: [pa.id] });
  assert.equal(budgetFor(c.encounter, pa, a).standard, 0);
});

test("legacy restricted standard credits cast rituals once after reload without duplicating the effect", () => {
  const { c, a, pa, ritual } = speed();
  const regular = item("Ritual livre", "Ritual", {
    execution: "padrão",
    circle: 1,
    element: "Medo",
    cost: 1,
  });
  a.inventory.push(regular);
  apply(c, {
    kind: "use",
    optionId: ritual.id,
    targetIds: [pa.id],
    variant: "discente",
  });
  const b = c.encounter.combat!.budgets[pa.id];
  b.standard = 0;
  b.restricted = 1;
  c.encounter.combat!.effects[0].noRitual = true;
  c.encounter = JSON.parse(JSON.stringify(c.encounter));
  const pe = a.resources.pe;
  apply(c, { kind: "use", optionId: regular.id, targetIds: [pa.id] });
  assert.equal(a.resources.pe, pe - 1);
  assert.equal(budgetFor(c.encounter, pa, a).standard, 0);
  assert.equal(budgetFor(c.encounter, pa, a).restricted, 0);
  const snapshot = JSON.stringify(c);
  assert.throws(
    () => apply(c, { kind: "use", optionId: regular.id, targetIds: [pa.id] }),
    /gasta/,
  );
  assert.equal(JSON.stringify(c), snapshot);
});
test("ending a legacy standard effect removes its remaining bonus credit", () => {
  const { c, a, pa, ritual } = speed();
  apply(c, {
    kind: "use",
    optionId: ritual.id,
    targetIds: [pa.id],
    variant: "discente",
  });
  const b = c.encounter.combat!.budgets[pa.id];
  b.standard = 0;
  b.restricted = 1;
  c.encounter.combat!.effects[0].noRitual = true;
  apply(c, { kind: "stopEffect", eventId: c.encounter.combat!.effects[0].id });
  assert.equal(budgetFor(c.encounter, pa, a).standard, 0);
  assert.equal(c.encounter.combat!.effects.length, 0);
});
test("combat investigation rolls use the full custom intellect", () => {
  const { c, a } = setup();
  a.attributes.INT = 12;
  const option = combatOptions(a).find((o) => o.name === "Investigar")!;
  assert.ok(option);
  const result = apply(c, { kind: "use", optionId: option.id });
  assert.equal(
    result.encounter.combat!.events.at(-1)!.rolls[0].dice.length,
    12,
  );
});

test("Dama de Ossos separa conjuração, Reflexos e confirmação do dano", () => {
  for (const pass of [true, false]) {
    const { c, a, b, pb } = setup();
    const spell = item("Dama de Ossos", "Ritual", {
      execution: "Padrão",
      element: "Morte",
      cost: 3,
    });
    a.inventory.push(spell);
    const cast = apply(c, { kind: "use", optionId: spell.id }).event;
    assert.equal(a.resources.pe, 97);
    assert.deepEqual(cast.targetIds, []);
    assert.equal(cast.manifestation?.trap, true);
    assert.equal(b.conditions.length, 0);
    const dc = cast.ritualCheck!.dc;
    const trigger: CombatCommand = {
      kind: "ritualSave",
      eventId: cast.id,
      attackDice: "1d20+" + (pass ? dc - 1 : 0),
    };
    assert.throws(() => apply(c, trigger, () => 1, pb.id));
    c.role = "master";
    const r = apply(c, trigger, () => 1, pb.id).event;
    assert.match(r.text, pass ? /Escapou/ : /Preso/);
    assert.throws(() => apply(c, trigger, () => 1, pb.id), /resolvido/);
    if (pass) {
      assert.equal(r.rolls.length, 1);
      assert.equal(r.pending, undefined);
    } else {
      assert.deepEqual(r.rolls.map((x) => x.expression).slice(1), [
        "4d12",
        "2d12",
      ]);
      assert.deepEqual(b.conditions, ["Agarrado", "Sangrando"]);
      assert.equal(r.proposedDamage, 6);
      assert.equal(b.resources.pv, 2);
      apply(c, { kind: "resolve", eventId: r.id, amount: 1 }, () => 1, pb.id);
      assert.equal(b.resources.pv, 1);
    }
  }
});
test("resistência parcial e dano em área são resolvidos por alvo", () => {
  const { c, a, pa, pb } = setup();
  const spell = item("Sistemas de Eletrocussão", "Ritual", {
    execution: "Padrão",
    element: "Energia",
    cost: 3,
  });
  a.inventory.push(spell);
  const event = apply(c, {
    kind: "use",
    optionId: spell.id,
    targetIds: [pa.id, pb.id],
  }).event;
  c.role = "master";
  const cmd: CombatCommand = {
    kind: "ritualSave",
    eventId: event.id,
    attackDice: "1d20+100",
  };
  assert.equal(apply(c, cmd, () => 1, pa.id).event.proposedDamage, 1);
  assert.throws(() => apply(c, cmd, () => 1, pa.id), /indisponível/);
  assert.equal(
    apply(c, { ...cmd, attackDice: "1d20" }, () => 1, pb.id).event
      .proposedDamage,
    3,
  );
  assert.equal(
    c.encounter.combat!.events.find((x) => x.id === event.id)?.resolved,
    true,
  );
});
test("rolagem de criatura oculta preserva sigilo e é exclusiva do mestre", () => {
  const { c, pb } = setup();
  delete pb.agentId;
  pb.hidden = true;
  const command: CombatCommand = {
    kind: "creatureRoll",
    damageDice: "2d6+3",
    note: "Dano da ficha",
  };
  assert.throws(() => apply(c, command, () => 2, pb.id));
  c.role = "master";
  const event = apply(c, command, () => 2, pb.id).event;
  assert.equal(event.secret, true);
  assert.equal(event.rolls[0].total, 7);
});

test("o mestre usa poder e rola resistência da criatura mesmo no turno de outro participante", () => {
  const { c, pa, pb } = setup();
  delete pb.agentId;
  pb.hidden = true;
  const power: CombatCommand = {
    kind: "creaturePower",
    note: "Rugido das Montanhas",
    targetIds: [pa.id],
  };
  assert.throws(() => apply(c, power, () => 1, pb.id));
  c.role = "master";
  c.encounter.active = false;
  const event = apply(c, power, () => 1, pb.id).event;
  assert.equal(event.secret, true);
  assert.deepEqual(event.targetIds, [pa.id]);
  assert.equal(event.rolls.length, 0);
  assert.match(event.text, /Rugido das Montanhas/);
  const test = apply(
    c,
    { kind: "creatureRoll", note: "Reflexos", attackDice: "4d20+20" },
    () => 6,
    pb.id,
  ).event;
  assert.equal(test.rolls[0].total, 26);
  assert.equal(test.rolls[0].dice.length, 4);
});
test("dano de criatura só é aplicado ao alvo após confirmação e rolagens de bônus não geram pendência", () => {
  const { c, a, pa, pb } = setup();
  delete pb.agentId;
  c.role = "master";
  const cmd: CombatCommand = {
    kind: "creatureRoll",
    note: "Garras",
    damageDice: "2d6",
    targetIds: [pa.id],
  };
  const old = a.resources.pv;
  assert.equal(apply(c, cmd, () => 2, pb.id).event.pending, undefined);
  const ev = apply(c, { ...cmd, applyDamage: true }, () => 2, pb.id).event;
  assert.equal(a.resources.pv, old);
  assert.equal(ev.proposedDamage, 4);
  apply(c, { kind: "resolve", eventId: ev.id, amount: 3 }, () => 2, pb.id);
  assert.equal(a.resources.pv, old - 3);
});
test("resistência de poder de criatura fica vinculada ao alvo escolhido", () => {
  const { c, pa, pb } = setup();
  delete pb.agentId;
  c.role = "master";
  const power = apply(
    c,
    {
      kind: "creaturePower",
      note: "Rugido das Montanhas",
      targetIds: [pa.id],
      resistance: { save: "Vontade", dc: 28 },
    },
    () => 2,
    pb.id,
  ).event;
  const save: CombatCommand = {
    kind: "ritualSave",
    eventId: power.id,
    attackDice: "2d20+10",
  };
  assert.throws(() => apply(c, save, () => 18, pb.id), /Alvo indisponível/);
  const result = apply(c, save, () => 18, pa.id).event;
  assert.match(result.text, /Vontade 28 contra DT 28: sucesso/);
  assert.equal(result.resistanceOf, power.id);
  assert.throws(() => apply(c, save, () => 1, pa.id), /já resolvido/);
});

test("Presença do Taotie: DT 30, todos os participantes, resposta pessoal fora do turno e falha por exatamente 10", () => {
  const { c, a, b, pa, pb } = setup();
  a.attributes = { FOR: 4, AGI: 3, VIG: 2, INT: 1, PRE: 3 };
  a.skills.Vontade = 0;
  b.skills.Vontade = 5;
  const enemy = { ...pb, id: crypto.randomUUID(), agentId: undefined, name: "Taotie", hidden: true };
  c.encounter.participants.push(enemy);
  c.role = "master";
  const presence = { kind: "presence" as const, resistance: { save: "Vontade" as const, dc: 30 } };
  const r = apply(c, presence, undefined, enemy.id);
  const effects = r.encounter.combat!.effects;
  assert.equal(effects.length, 2);
  assert.ok(effects.every(e => e.sourceId === e.targetId && !e.name.includes("Taotie")));
  assert.throws(() => apply(c, presence, undefined, enemy.id));
  const personal = effects.find(e => e.targetId === pa.id)!;
  const respond = {kind: "presenceSave" as const, eventId: personal.id, attackDice: "999d20+999"};
  c.role = "player";
  c.encounter.turn = 2;
  c.encounter.active = false;
  assert.throws(() => apply(c, {...respond, eventId: effects.find(e => e.targetId === pb.id)!.id}));
  const save = apply(c, respond, sides => sides === 4 ? 3 : 20);
  assert.equal(save.event.rolls[0].total, 20);
  assert.equal(save.event.rolls[1].total, 3);
  assert.equal(save.patches.length, 0);
  assert.deepEqual(fearAttributes(a, fearLoss(c.encounter.combat!.effects, pa.id)), {FOR:1, AGI:0, VIG:0, INT:0, PRE:0});
  assert.throws(() => apply(c, respond));
  c.actorId = pb.id;
  const second = apply(c, {kind:"presenceSave",eventId: effects.find(e => e.targetId === pb.id)!.id}, () => 16);
  assert.equal(second.event.rolls[0].total, 21);
  assert.equal(second.event.rolls.length, 1);
  assert.equal(fearLoss(c.encounter.combat!.effects,pb.id),0);
  c.encounter.active = true;
  c.encounter.turn = 0;
  c.actorId = pa.id;
  const strike = apply(c,{kind:"use",optionId:"unarmed", targetIds:[pb.id]}, () => 7);
  assert.equal(strike.event.rolls[0].dice.length,1);
  assert.throws(() => apply(c,{kind:"stopEffect",eventId:personal.id}));
  const next = advanceTurn(c.encounter);
  assert.equal(fearLoss(next.combat?.effects, pa.id),3);
  assert.equal(fearLoss(removeParticipant(next,pa.id).combat?.effects,pa.id),0);
  assert.equal(a.attributes.FOR,4);
});

test("Medo conserva bônus e usa o menor de exatamente dois d20 no piso zero", () => {
  for (const [raw,count] of [[1,2],[2,2],[3,2],[4,1]]) {
    const pool = adjustedAttackPool(raw+"d20+5","highest",0,3);
    assert.equal(pool.expression, count+"d20+5");
    assert.equal(pool.mode, raw <= 3 ? "lowest" : "highest");
    const d = [6,18];
    assert.equal(rollAttackDice(pool.expression,pool.mode,() => d.shift()!).total,11);
  }
  assert.equal(adjustedAttackPool("2d20+10","lowest",0,3).expression,"2d20+10");
});

test("o revólver legado do ocultista usa ação padrão, Pontaria e condições atuais da ficha", () => {
  const { c, a, pa, pb } = setup();
  a.nex = 55;
  a.className = "Ocultista";
  a.track = "Baralho de Tarô";
  const revolver = item("Revólver", "Arma", {
    catalogId: "legacy-core-012",
    attackSkill: "Pontaria",
    damage: "2d6",
    critical: "19/x3",
  });
  a.inventory = [revolver];
  a.attributes.AGI = 3;
  a.conditions = ["Abalado", "Caído"];
  pa.conditions = "Abalado";
  const option = combatOptions(a).find((o) => o.id === revolver.id);
  assert.equal(option?.action, "standard");
  assert.equal(option?.effect, "attack");
  const attack = apply(c, {
    kind: "use",
    optionId: revolver.id,
    targetIds: [pb.id],
  }).event;
  assert.equal(attack.rolls[0].dice.length, 2);
  assert.equal(attack.pending, "damage");
  const damage = apply(c, {
    kind: "damage",
    eventId: attack.id,
    damageDice: "2d6",
  }).event;
  assert.equal(damage.rolls[0].dice.length, 2);
  newTurn(c);
  pa.conditions = "";
  c.encounter.participants[0].conditions = "";
  a.conditions = ["Debilitado"];
  const edited = apply(c, {
    kind: "use",
    optionId: revolver.id,
    targetIds: [pb.id],
    attackDice: "2d20+5",
  }).event;
  assert.match(edited.rolls[0].expression, /2d20 \(menor\)/);
  assert.equal(edited.rolls[0].total, 25);
});
test("atualização da ficha durante a cena entra e sai do próximo teste", () => {
  const { c, a } = setup();
  a.attributes.INT = 3;
  a.conditions = ["Frustrado", "Abalado"];
  const skill = () =>
    apply(c, {
      kind: "use",
      optionId: "custom:free",
      skill: "Investigação",
      note: "Procurar pistas",
    }).event.rolls[0];
  assert.equal(skill().dice.length, 2);
  a.conditions = ["Esmorecido"];
  assert.equal(skill().dice.length, 1);
  a.conditions = [];
  assert.equal(skill().dice.length, 3);
});
test("Enjoado impede a segunda ação e Pasmo ainda pode encerrar o turno", () => {
  const { c, a } = setup();
  a.conditions = ["Enjoado"];
  apply(c, { kind: "use", optionId: "move" });
  assert.throws(
    () =>
      apply(c, {
        kind: "use",
        optionId: "custom:standard",
        note: "Ação de ensaio",
      }),
    /Enjoado/,
  );
  a.conditions = ["Pasmo"];
  assert.throws(() => apply(c, { kind: "use", optionId: "free" }), /condição/);
  assert.equal(apply(c, { kind: "end" }).event.label, "Encerrar turno");
});
