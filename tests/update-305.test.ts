import test from "node:test";
import assert from "node:assert/strict";
import {
  bookCatalog,
  characterOptions,
  drawCardsId,
  sheetInventory,
} from "../lib/books";
import { powerRule } from "../lib/power-rules";
import { matchesElement } from "../lib/catalog-elements";
import { combatOptions, hasPower } from "../lib/combat-actions";
import {
  effectiveAttributes,
  maximumFormula,
  maximums,
  newAgent,
  type Item,
} from "../lib/rules";
import { ritualAttribute } from "../lib/sheet-passives";
import { validateAgentImport } from "../lib/validation";

function power(id: string, settings: Partial<Item> = {}): Item {
  const entry = bookCatalog.find((i) => i.id === id);
  assert.ok(entry, id);
  return { ...entry, catalogId: id, id: crypto.randomUUID(), ...settings };
}
test("filtro de elemento funciona junto da fonte e do subtipo", () => {
  const result = bookCatalog.filter(
    (i) =>
      i.bookId === "01" &&
      i.subtype === "Poder paranormal" &&
      matchesElement(i, "Morte"),
  );
  assert.ok(result.some((i) => i.name === "Potencial Aprimorado"));
  assert.ok(!result.some((i) => i.name === "Sangue de Ferro"));
  const hybrid = bookCatalog.find((i) => i.name === "Grinalda de Projéteis")!;
  assert.ok(
    matchesElement(hybrid, "Morte") && matchesElement(hybrid, "Energia"),
  );
  assert.equal(matchesElement(hybrid, "Medo"), false);
  assert.equal(
    matchesElement(
      power("book-5075179c3910dfba", { element: "sangue" }),
      "Morte",
    ),
    false,
  );
});

test("a trilha de uma ficha antiga fornece ações elegíveis, sem criar duplicatas", () => {
  const a = newAgent();
  a.className = "Combatente";
  a.nex = 40;
  a.track = "Operações Especiais";
  assert.ok(hasPower(a, "Iniciativa Aprimorada"));
  const options = () =>
    combatOptions(a).filter((o) => o.name === "Ataque Extra");
  assert.equal(options().length, 1);
  assert.equal(options()[0].item?.subtype, "Habilidade de trilha");
  assert.equal(a.inventory.length, 0);
  a.inventory = [
    power("book-70be496be3257cc7", { nex: undefined, subtype: undefined }),
  ];
  assert.equal(options().length, 1);
  a.nex = 35;
  assert.equal(options().length, 0);
});

test("a escolha do baralho do Cartomante libera só a progressão correspondente", () => {
  const a = newAgent();
  a.nex = 65;
  a.className = "Ocultista";
  a.trackId = "book-77f00fea7a32ca91";
  assert.deepEqual(
    sheetInventory(a).map((i) => i.name),
    ["Tirando Cartas"],
  );
  a.inventory = [power(drawCardsId, { passiveChoice: "Baralho de Tarô" })];
  assert.ok(hasPower(a, "Recolhendo Cartas"));
  assert.equal(hasPower(a, "Combinando Cartas"), false);
  a.inventory[0].passiveChoice = "Baralho de Naipes";
  assert.ok(hasPower(a, "Combinando Cartas"));
  assert.equal(hasPower(a, "Recolhendo Cartas"), false);
});

test("uma duração ou condição temporal não bloqueia a ativação na arena", () => {
  const a = newAgent();
  a.nex = 99;
  const card = powerRule(power("book-3d1681506793b455"), a);
  assert.equal(card.action, "move");
  assert.equal(card.pe, 4);
  assert.equal(card.blocked, undefined);
  for (const id of ["book-e54067efab7e093c", "book-5c6c1d963b15e387"]) {
    const rule = powerRule(power(id), a);
    assert.equal(rule.blocked, undefined);
    assert.equal(rule.pe, 2);
  }
});

test("PV acompanham origem, trilha e poder, sem repetir bônus nem curar a ficha", () => {
  const a = newAgent();
  a.nex = 50;
  a.className = "Combatente";
  const base = maximums(a).pv;
  const current = a.resources.pv;
  a.track = "Tropa de Choque";
  a.origin = "Desgarrado";
  a.inventory = [
    power("book-20040a9adc28a235", { attuned: true }),
    power("book-20040a9adc28a235"),
  ];
  assert.equal(maximums(a).pv, base + 40);
  assert.match(maximumFormula(a, "pv"), /Casca Grossa 10/);
  assert.equal(a.resources.pv, current);
  a.track = "";
  a.origin = "";
  a.inventory = [];
  assert.equal(maximums(a).pv, base);
});

test("Monstruoso de Morte aplica o bônus diário e distingue a transformação permanente", () => {
  const a = newAgent();
  a.className = "Combatente";
  a.track = "Monstruoso";
  a.trackId = "book-d660dd5a3826fbe8";
  a.nex = 50;
  a.attributes = { AGI: 1, FOR: 2, INT: 1, PRE: 3, VIG: 4 };
  a.inventory = [
    power("book-9ba741dbe6ee2dfe", {
      passiveChoice: "Morte",
      dailyActive: false,
    }),
  ];
  const before = maximums(a);
  a.inventory[0].dailyActive = true;
  assert.equal(maximums(a).pv, before.pv + 2);
  assert.equal(maximums(a).pd, before.pd + 10);
  a.inventory[0].dailyActive = false;
  a.nex = 65;
  assert.equal(effectiveAttributes(a).PRE, 2);
  a.nex = 99;
  assert.equal(effectiveAttributes(a).PRE, 1);
  assert.equal(effectiveAttributes(a).VIG, 5);
  assert.match(maximumFormula(a, "pd"), /VIG 5/);
  assert.match(maximumFormula(a, "pv"), /Ser Amaldiçoado 2/);
});

test("escarificação afeta esforço e DT só durante a etapa", () => {
  const a = newAgent();
  a.className = "Ocultista";
  a.nex = 50;
  a.inventory = [
    power("book-7d28294112d59fb3", {
      passiveChoice: "Energia",
      dailyActive: true,
    }),
  ];
  assert.equal(ritualAttribute(a), "AGI");
  assert.equal(effectiveAttributes(a).AGI, a.attributes.AGI + 1);
  assert.match(maximumFormula(a, "pe"), /AGI/);
  a.inventory[0].dailyActive = false;
  assert.equal(ritualAttribute(a), "PRE");
});

test("regra própria de maior atributo acompanha os valores e distingue PD de PE", () => {
  const a = newAgent();
  a.nex = 50;
  const base = maximums(a);
  const item: Item = {
    id: "regra",
    name: "Determinação própria",
    kind: "Poder",
    quantity: 1,
    notes: "",
    damage: "",
    spaces: 0,
    resourceBases: { pd: "Maior atributo" },
  };
  a.inventory = [item];
  a.attributes.FOR = 5;
  assert.equal(maximums(a).pd, base.pd + 30);
  assert.equal(maximums(a).pe, base.pe);
  assert.match(maximumFormula(a, "pd"), /FOR 5/);
  a.attributes.INT = 6;
  assert.match(maximumFormula(a, "pd"), /INT 6/);
  assert.deepEqual(
    validateAgentImport({ version: 1, agent: a }).inventory[0].resourceBases,
    item.resourceBases,
  );
  a.inventory = [];
  assert.equal(maximums(a).pd, base.pd);
});

test("todas as fichas de trilha do catálogo encontram habilidades na fonte correspondente", () => {
  for (const track of characterOptions.filter((i) => i.subtype === "Trilha")) {
    const a = newAgent();
    a.className = (track.className || "Combatente") as typeof a.className;
    a.nex = 99;
    a.stage = 5;
    a.trackId = track.id;
    assert.ok(
      sheetInventory(a).some(
        (i) =>
          i.subtype === "Habilidade de trilha" && i.bookId === track.bookId,
      ),
      track.name + " " + track.bookId,
    );
  }
});
