import { ritualTableRule } from "../lib/ritual-table";
import { setMarkUsed } from "../lib/books";
import { passivePowerContributions } from "../lib/power-effects";
import { supplementResistances } from "../lib/sheet-passives";
import originalCatalog from "../lib/data/book-catalog.json";
import { markedRituals } from "../lib/books";
import {
  transformInstrument,
  electricInstrument,
} from "../lib/secret-inventory";
import { weaponRollSuggestion } from "../lib/combat-dice";
import { resolveSheetRule } from "../lib/secret-scene";
import test from "node:test";
import assert from "node:assert/strict";
import {
  bookCatalog,
  bookNames,
  characterOptions,
  selectCharacterOption,
  sheetInventory,
} from "../lib/books";
import {
  maximums,
  newAgent,
  skillBonus,
  inventorySpaces,
  agentDefense,
  type Item,
} from "../lib/rules";
import { combatOptions } from "../lib/combat-actions";
import { powerRule } from "../lib/power-rules";
import { validateAgentImport } from "../lib/validation";
import { parseThreatImport, threatCatalog } from "../lib/threats";
import { creaturePowers } from "../lib/creature-actions";
import { prepareAmmo } from "../lib/secret-inventory";
import { sceneRecoveries, sceneTest } from "../lib/secret-scene";

const get = (name: string): Item => {
  const item = bookCatalog.find(
    (i) => i.id.startsWith("as") && i.name === name,
  );
  assert.ok(item, name);
  return { ...item, catalogId: item.id, id: crypto.randomUUID() };
};

test("as nove edições são filtráveis e todos os novos itens e fichas sobrevivem à importação", () => {
  const a = newAgent();
  const items = bookCatalog.filter((i) => i.id.startsWith("as"));
  for (const id of [
    "as01",
    "as02",
    "as03",
    "as04",
    "as05",
    "06",
    "04",
    "as09",
    "as11",
  ]) {
    assert.ok(bookNames[id]);
    assert.ok(bookCatalog.some((i) => i.bookId === id));
  }
  assert.equal(new Set(bookCatalog.map((i) => i.id)).size, bookCatalog.length);
  assert.equal(
    validateAgentImport({ version: 1, agent: { ...a, inventory: items } })
      .inventory.length,
    items.length,
  );
  const threats = threatCatalog.filter((t) => t.id.startsWith("as"));
  assert.equal(parseThreatImport({ version: 1, threats }).length, 74);
  for (const t of threats) {
    assert.ok(t.pv && t.defense && t.vd && t.initiative, t.name);
    const powers = creaturePowers(t);
    for (const line of t.details
      .split("\n")
      .filter(
        (l) =>
          /^(PADRÃO|REAÇÃO|LIVRE|MOVIMENTO|COMPLETA) — /.test(l) &&
          !l.includes("AGREDIR"),
      )) {
      assert.ok(
        powers.some((p) => line.endsWith(p.name)),
        t.name + " · " + line,
      );
    }
  }
});
test("Vitalidade Sofrida aplica a progressão do exemplo do #03; PE e PD acompanham Combatente Esforçado", () => {
  const a = newAgent();
  a.className = "Combatente";
  a.nex = 15;
  a.attributes.VIG = 3;
  const before = maximums(a);
  a.inventory.push(get("Vitalidade Sofrida"), get("Combatente Esforçado"));
  const after = maximums(a);
  assert.equal(after.pv, 45);
  assert.equal(after.san, 15);
  assert.equal(after.pe, before.pe + 3);
  assert.equal(after.pd, before.pd + 3);
  a.inventory = [];
  assert.deepEqual(maximums(a), before);
});
test("seleção de origem, escolha de treinamento, CQB e mudança de trilha repercutem na ficha", () => {
  let a = newAgent();
  a.className = "Combatente";
  a.nex = 50;
  const before = maximums(a);
  a = selectCharacterOption(
    a,
    "Origem",
    characterOptions.find((i) => i.name === "Treinado pela Hell Hunters"),
  );
  a.inventory = a.inventory.map((i) => ({
    ...i,
    passiveChoice: "Luta e Fortitude",
  }));
  assert.equal(skillBonus(a, "Fortitude").total, 5);
  assert.equal(maximums(a).pv, before.pv + 7);
  a.inventory = a.inventory.map((i) => ({
    ...i,
    passiveChoice: "Pontaria e Reflexos",
  }));
  assert.equal(maximums(a).pe, before.pe + 6);
  assert.equal(maximums(a).pv, before.pv);
  a = selectCharacterOption(
    a,
    "Trilha",
    characterOptions.find((i) => i.name === "Incursor"),
  );
  assert.equal(skillBonus(a, "Luta").total, 5);
  assert.equal(skillBonus(a, "Pontaria").total, 5);
  a = selectCharacterOption(a, "Trilha");
  assert.equal(skillBonus(a, "Luta").total, 0);
});
test("itens preparados ocupam espaço por quantidade, exigem saldo e dependem de Municiador Ambulante", () => {
  const a = newAgent(),
    power = { ...get("Municiador Ambulante"), ammoAllowance: 2 };
  const pack = { ...get("Dardos Condutores"), quantity: 3 };
  a.inventory = [power, pack];
  assert.equal(inventorySpaces(a), 3);
  a.inventory = prepareAmmo(a.inventory, power.id, pack.id, 2);
  assert.equal(inventorySpaces(a), 1);
  assert.throws(() => prepareAmmo(a.inventory, power.id, pack.id, 1));
  a.inventory = a.inventory.filter((i) => i.id !== power.id);
  assert.equal(inventorySpaces(a), 3);
});
test("a ficha aplica bônus permanentes, permite testes condicionais e projeta o ritual concedido", () => {
  const a = newAgent();
  a.nex = 50;
  a.inventory = [
    get("Curiosidade Oculta"),
    get("Tênis Lépidos"),
    get("Paralinguística Ampliada"),
    get("Ritual Intenso"),
  ];
  assert.equal(skillBonus(a, "Ocultismo").total, 5);
  a.skills.Ocultismo = 10;
  assert.equal(skillBonus(a, "Ocultismo").total, 12);
  assert.equal(skillBonus(a, "Atletismo").total, 12);
  assert.equal(
    sceneTest(get("Treinado nas Telas"), a)?.bonus,
    a.attributes.INT,
  );
  assert.equal(
    sceneRecoveries(a, get("Meditação Ocultista")).find(
      (o) => o.label === "Normal",
    )?.amount,
    20,
  );
  assert.ok(
    sheetInventory(a).some(
      (i) => i.name === "Compreensão Paranormal" && i.kind === "Ritual",
    ),
  );
  assert.ok(
    combatOptions(a).some((i) => i.item?.name === "Compreensão Paranormal"),
  );
  assert.equal(powerRule(get("Ritual Intenso"), a).modifiers[0].amount, "PRE");
  a.inventory = [{ ...get("Escudo Balístico LED"), equipped: true }];
  assert.equal(agentDefense(a), 12 + a.attributes.AGI);
});

test("as duas habilidades Monstruoso do #07 funcionam em fichas antigas sem sobrescrever notas personalizadas", () => {
  const a = newAgent();
  a.nex = 99;
  for (const id of ["book-097072eee969e547", "book-11d1a0dddcaf9ec5"]) {
    const old = originalCatalog.find((item) => item.id === id) as Item;
    const current = bookCatalog.find((item) => item.id === id)!;
    a.inventory = [{ ...old, id: "instancia", catalogId: id }];
    assert.notEqual(old.notes, current.notes);
    assert.equal(sheetInventory(a)[0].notes, current.notes);
    assert.equal(powerRule(a.inventory[0], a).blocked, undefined);
    assert.equal(powerRule(a.inventory[0], a).passive, true);
    a.inventory[0].notes = "Anotação da mesa";
    assert.equal(sheetInventory(a)[0].notes, "Anotação da mesa");
  }
  assert.equal(skillBonus(a, "Intuição").total, -10);
});
test("a mácula do #01 concede o ritual e a perícia do elemento e remove concessões antigas", () => {
  const a = newAgent(),
    ritual = markedRituals.find((i) => i.element === "Sangue")!;
  const mark = { ...get("Mácula Ritualística"), passiveChoice: ritual.id };
  a.inventory = [mark];
  const grant = sheetInventory(a).find((i) => i.catalogId === ritual.id)!;
  assert.ok(grant);
  assert.equal(skillBonus(a, "Fortitude").total, 5);
  a.inventory = [grant];
  assert.equal(sheetInventory(a).length, 0);
  a.inventory = [{ ...grant, id: "aprendido" }];
  assert.equal(sheetInventory(a).length, 1);
});
test("o instrumento transformado usa Artes, soma Presença ao dano e mantém o restante da pilha", () => {
  const a = newAgent();
  a.attributes.PRE = 3;
  const instrument = { ...get("Tênis Lépidos"), name: "Violino", quantity: 2 };
  const ability = get("Instrumento Elétrico de Combate");
  a.inventory = transformInstrument(
    [ability, instrument],
    instrument.id,
    bookCatalog.find((i) => i.id === electricInstrument)!,
  );
  const weapon = a.inventory.find((i) => i.kind === "Arma")!;
  assert.equal(a.inventory.find((i) => i.id === instrument.id)?.quantity, 1);
  assert.equal(weapon.name, "Violino");
  assert.equal(weapon.spaces, 2);
  const roll = weaponRollSuggestion(a, weapon);
  assert.equal(roll.damage, "2d8+3");
  assert.equal(roll.skill, "Artes");
});
test("a adjudicação em cena altera recursos e condições juntos e respeita os máximos", () => {
  const a = newAgent();
  const patch = resolveSheetRule(a, "pv", -3, "Caído");
  assert.equal(patch.resources!.pv, a.resources.pv - 3);
  assert.deepEqual(patch.conditions, ["Caído"]);
  assert.equal(
    resolveSheetRule(a, "pv", 999, "").resources!.pv,
    maximums(a).pv,
  );
  assert.throws(() => resolveSheetRule(a, "pv", 0, ""));
});

test("equipamentos do #03, #05 e #09 aplicam bônus ativos na mesa e respeitam a condição do agente", () => {
  const a = newAgent();
  const shirt = get("Camiseta Psikolera"),
    drone = get("Drone Atirador"),
    shoes = get("Tênis Lépidos");
  a.inventory = [shirt, drone, shoes, get("Elmo do Colosso")];
  assert.ok(
    passivePowerContributions(a).some(
      (x) => x.stat === "attackDice" && x.amount === "1",
    ),
  );
  assert.ok(
    passivePowerContributions(a).some(
      (x) => x.stat === "speed" && x.amount === "3",
    ),
  );
  assert.ok(!passivePowerContributions(a).some((x) => x.source === shirt.name));
  a.resources.pv = 1;
  assert.ok(
    passivePowerContributions(a).some(
      (x) => x.source === shirt.name && x.amount === "2d8",
    ),
  );
  shoes.equipped = false;
  assert.ok(!passivePowerContributions(a).some((x) => x.stat === "speed"));
  assert.equal(
    supplementResistances(a).find((r) => r.source === "Elmo do Colosso")
      ?.amount,
    10,
  );
});

test("o ritual escolhido oferece uma conjuração básica gratuita por cena com Mácula", () => {
  const a = newAgent(),
    ritual = markedRituals.find((i) => i.name === "Cicatrização")!;
  const mark = { ...get("Mácula Ritualística"), passiveChoice: ritual.id };
  a.inventory = [mark];
  const cast = combatOptions(a).find((o) => o.id.startsWith("macula:"));
  assert.ok(cast);
  assert.equal(cast.pe, 0);
  assert.equal(cast.limit, "scene");
  assert.equal(cast.effect, "heal");
  a.inventory = setMarkUsed(a, mark, true);
  assert.equal(
    combatOptions(a).some((o) => o.id.startsWith("macula:")),
    false,
  );
  assert.ok(
    combatOptions(a).some((o) => o.item?.catalogId === ritual.id && o.pe > 0),
  );
});

test("as formas avançadas de Rajada Caótica cobram o custo e usam o dano da edição", () => {
  const a = newAgent();
  a.className = "Ocultista";
  a.nex = 85;
  a.inventory = [get("Rajada Caótica")];
  const variants = combatOptions(a).filter(
    (o) => o.item?.name === "Rajada Caótica",
  );
  assert.deepEqual(
    variants.map((o) => [o.pe, ritualTableRule(o.name)?.damage?.[0][1]]),
    [
      [3, "8d6"],
      [6, "8d8"],
      [10, "8d10"],
    ],
  );
});
