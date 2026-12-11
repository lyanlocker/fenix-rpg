import assert from "node:assert/strict";
import test from "node:test";
import {
  creaturePowers,
  creatureTests,
  powerDice,
  powerResistances,
} from "../lib/creature-actions";
import { publishedThreatLibrary } from "../lib/threat-library";
import { threatCatalog } from "../lib/threats";
test("a ficha dos dois chefes oferece poderes, gatilhos, dados e as resistências impressas", () => {
  for (const [name, ability, save, dice] of [
    ["Nian", "RUGIDO DAS MONTANHAS", "4d20+20", "3d8"],
    ["Taotie", "BANQUETE PROFANO", "3d20+15", "6d8"],
  ]) {
    const creature = publishedThreatLibrary.threats.find((t) =>
      t.name.startsWith(name),
    )!;
    const powers = creaturePowers(creature);
    assert.equal(
      powers
        .find((p) => p.timing === "Presença")
        ?.text.match(/DT\s*(\d+)/i)?.[1],
      name === "Nian" ? "28" : "30",
    );
    const found = powers.find((p) => p.name.startsWith(ability))!;
    assert.ok(found);
    assert.match(found.text, /Vontade DT 28/);
    assert.ok(powerDice(found.text).includes(dice));
    assert.equal(creatureTests(creature).Reflexos, save);
    assert.ok(powers.some((p) => p.timing === "PASSIVA"));
  }
});
test("perícias dispostas em colunas preservam o dado de cada perícia", () => {
  const creature = threatCatalog.find((t) => t.name === "Rastejador Sombrio")!;
  const skills = creatureTests(creature);
  assert.equal(skills.Furtividade, "4d20+15");
  assert.equal(skills.Ocultismo, "3d20+15");
});

test("a leitura distingue imunidade narrativa, cabeçalhos duplicados e habilidades no início da frase", () => {
  const powersOf = (name: string) =>
    creaturePowers(threatCatalog.find((t) => t.name === name)!);
  assert.ok(
    !powersOf("Lodinho").some(
      (p) => p.timing === "Presença" || p.name === "CONHECIMENTO",
    ),
  );
  const presence = powersOf("Manifestação Inconclusiva").filter(
    (p) => p.timing === "Presença",
  );
  assert.equal(presence.length, 1);
  assert.match(presence[0].text, /DT 15/);
  assert.deepEqual(
    powersOf("Bêbado Local").map((p) => p.name),
    ["CAUSOS E HISTÓRIAS", "ESPIÃO INVOLUNTÁRIO", "INVISIBILIDADE SOCIAL"],
  );
});
test("rolagens compostas e resistências de DT variável conservam a regra escrita", () => {
  assert.deepEqual(powerDice("Dano 2d6 + 1d8 + 3."), ["2d6+1d8+3"]);
  assert.deepEqual(
    powerResistances("Vontade (DT 15 + 1 por cena) ou Reflexos DT 20"),
    [{ save: "Reflexos", dc: 20 }],
  );
});
