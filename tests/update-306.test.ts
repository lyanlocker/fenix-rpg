import test from "node:test";
import assert from "node:assert/strict";
import { bookCatalog } from "../lib/books";
import {
  elements,
  matchesElement,
  monstrousElement,
} from "../lib/catalog-elements";
import {
  newAgent,
  maximums,
  effectiveAttributes,
  agentDefense,
  type Item,
} from "../lib/rules";
import { combatDefense } from "../lib/power-effects";
import { participantFromAgent } from "../lib/combat";

const examples = {
  Poder: [
    "Anatomia Insana",
    "Encarar a Morte",
    "Expansão de Conhecimento",
    "Afortunado",
    "Assimilar",
  ],
  Arma: [
    "Punhos Enraivecidos",
    "Arma Branca",
    "Arco Divino",
    "Arcabuz dos Moretti",
    "Sombra do Medo",
  ],
  Item: [
    "Coração Pulsante",
    "Amarras Mortais",
    "Anéis do Elo Mental",
    "Bateria Reversa",
    "Jaqueta de Veríssimo",
  ],
  Ritual: [
    "Aprimorar Físico",
    "Âncora Temporal",
    "Alterar Memória",
    "Alterar Destino",
    "Canalizar o Medo",
  ],
};
for (const [kind, names] of Object.entries(examples)) {
  test(kind + " distingue cada um dos cinco elementos", () => {
    for (const [index, name] of names.entries()) {
      const item = bookCatalog.find(
        (i) =>
          i.name === name && i.kind === kind && i.element === elements[index],
      );
      assert.ok(item, name);
      assert.deepEqual(
        elements.filter((e) => matchesElement(item, e)),
        [elements[index]],
      );
    }
  });
}
test("a arma aparece nos elementos de suas maldições aplicadas e preserva seu elemento original", () => {
  const original = bookCatalog.find((i) => i.name === "Punhos Enraivecidos")!;
  const curse = bookCatalog.find(
    (i) => i.name === "Energética" && i.subtype === "Maldição",
  )!;
  assert.ok(curse);
  const modified = {
    ...original,
    enhancements: [
      {
        ...curse,
        catalogId: curse.id,
        subtype: "Maldição",
        id: "c",
        element: undefined,
      },
    ],
  };
  assert.deepEqual(
    elements.filter((e) => matchesElement(modified, e)),
    ["Sangue", "Energia"],
  );
  assert.equal(
    matchesElement({ ...modified, enhancements: [] }, "Energia"),
    false,
  );
});
test("ficha antiga de Monstruoso recupera a escolha escrita e respeita a etapa diária", () => {
  const a = newAgent();
  a.nex = 50;
  a.track = "Monstruoso";
  a.className = "Combatente";
  a.determination = true;
  a.attributes = { AGI: 2, FOR: 3, INT: 5, PRE: 0, VIG: 1 };
  function copy(name: string): Item {
    const item = bookCatalog.find((i) => i.name === name)!;
    return {
      ...item,
      id: name,
      catalogId: item.id,
      notes:
        "Escolha entre os quatro elementos.\n\nCONHECIMENTO: trecho personalizado.",
    };
  }
  const curse = copy("Ser Amaldiçoado"),
    macabre = copy("Ser Macabro");
  a.inventory = [curse, macabre, copy("Racionalidade Inflexível")];
  assert.equal(monstrousElement(curse), "Conhecimento");
  assert.equal(
    monstrousElement({
      ...curse,
      notes: curse.notes + "\nSANGUE: outra opção",
    }),
    undefined,
  );
  assert.equal(
    monstrousElement({ ...curse, passiveChoice: "Energia" }),
    "Energia",
  );
  assert.equal(
    monstrousElement(bookCatalog.find((i) => i.id === curse.catalogId)),
    undefined,
  );
  assert.ok(matchesElement(macabre, "Conhecimento"));
  const original = agentDefense(a);
  assert.equal(effectiveAttributes(a).INT, 5);
  assert.equal(maximums(a).pd, 83);
  macabre.dailyActive = true;
  assert.equal(effectiveAttributes(a).INT, 6);
  assert.equal(maximums(a).pd, 93);
  assert.equal(agentDefense(a), original + 6);
  const participant = participantFromAgent(a);
  const encounter = {
    powers: [],
    effects: [],
    participants: [participant],
  } as unknown as Parameters<typeof combatDefense>[1];
  assert.equal(combatDefense(a, encounter, participant), original + 6);
  macabre.dailyActive = false;
  assert.equal(combatDefense(a, encounter, participant), original);
});
