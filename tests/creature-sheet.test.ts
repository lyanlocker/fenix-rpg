import assert from "node:assert/strict";
import test from "node:test";
import {
  creaturePowers,
  creatureTests,
  powerDice,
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
    assert.equal(powers.find(p => p.timing === "Presença")?.text.match(/DT\s*(\d+)/i)?.[1],name === "Nian" ? "28" : "30");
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
