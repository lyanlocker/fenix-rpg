import test from "node:test";
import assert from "node:assert/strict";
import { bookCatalog } from "../lib/books";
import { newAgent, agentDefense, carryingCapacity, inventorySpaces, maximumFormula, maximums, type Item } from "../lib/rules";
import { protectionStats, wearProtection, categoryDiscount } from "../lib/sheet-passives";
import { participantFromAgent } from "../lib/combat";
import { combatDefense } from "../lib/power-effects";
import type { Encounter } from "../lib/model";
import { validateAgentImport } from "../lib/validation";

function entry(id: string, patch: Partial<Item> = {}): Item {
  const item = bookCatalog.find(i => i.id === id);
  assert.ok(item, id);
  return {...item,catalogId:id,id:crypto.randomUUID(),...patch};
}

test("trocar colete durante um encontro atualiza a Defesa e preserva o escudo", () => {
  const a = newAgent();
  const light = entry("legacy-core-item-007");
  const heavy = entry("legacy-core-item-008");
  const shield = entry("legacy-core-item-009");
  const proficiency = entry("book-a88351a778d9f7fa",{equipped:true});
  a.inventory = [light,heavy,shield,proficiency];
  assert.equal(agentDefense(a), 11);
  a.inventory = wearProtection(a.inventory,light.id,true);
  a.inventory = wearProtection(a.inventory,shield.id,true);
  assert.equal(agentDefense(a), 18);
  const actor = participantFromAgent(a);
  const encounter: Encounter = {id:"e",campaign_id:null,name:"Teste",round:1,turn:0,active:true,participants:[actor]};
  a.inventory = wearProtection(a.inventory,heavy.id,true);
  assert.equal(protectionStats(a).rd,2);
  assert.equal(agentDefense(a),23);
  assert.equal(combatDefense(a,encounter,actor),23);
  a.inventory = wearProtection(a.inventory,heavy.id,false);
  assert.equal(combatDefense(a,encounter,actor),13);
});

test("capacidade e espaços por unidade seguem os poderes presentes", () => {
  const a = newAgent(); a.nex = 50;
  const optimized = entry("book-99381f18ba23edb0");
  a.inventory = [optimized];
  assert.equal(carryingCapacity(a),20);
  const kit = entry("legacy-core-item-007",{spaces:0.5,quantity:4});
  const utility = entry("book-799594be0abe3c72",{targetItemId:kit.id});
  a.inventory = [entry("book-eff83b2de9176d6e"),kit];
  assert.equal(carryingCapacity(a),8);
  assert.equal(inventorySpaces(a),1);
  a.inventory.push(utility);
  assert.equal(inventorySpaces(a),0);
  assert.equal(categoryDiscount(a,kit),1);
  assert.equal(validateAgentImport({version:1,agent:a}).inventory.at(-1)?.targetItemId,kit.id);
  a.inventory = [kit];
  assert.equal(inventorySpaces(a),2);
  assert.equal(carryingCapacity(a),5);
});

test("PE e PD usam o atributo escolhido e a afinidade vale uma única vez", () => {
  const a = newAgent(); a.nex = 50;
  const before = maximums(a);
  const rational = entry("book-aa4f34652d02b50d");
  const potential = entry("book-39c197ee3938f8d3",{attuned:true});
  a.inventory = [rational,potential,{...potential,id:"duplicado"}];
  assert.equal(maximums(a).pe,before.pe+30);
  assert.equal(maximums(a).pd,before.pd+30);
  assert.match(maximumFormula(a,"pe"),/INT 3/);
  rational.passiveChoice = "PRE";
  assert.equal(maximums(a).pe,before.pe+20);
  a.inventory = [];
  assert.deepEqual(maximums(a),before);
});

test("a troca diária de atributo só entra com a etapa declarada", () => {
  const a = newAgent(); a.nex = 50;
  const before = maximums(a).pe;
  const power = entry("book-a293bbb4582247ed",{passiveChoice:"Conhecimento"});
  a.inventory = [power];
  assert.equal(maximums(a).pe,before);
  power.dailyActive = true;
  assert.equal(maximums(a).pe,before+10);
  power.dailyActive = false;
  assert.equal(maximums(a).pe,before);
});
