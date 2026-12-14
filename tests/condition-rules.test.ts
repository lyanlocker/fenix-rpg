import test from "node:test";
import assert from "node:assert/strict";
import {
  activeConditions,
  conditionDicePenalty,
  conditionDefensePenalty,
} from "../lib/conditions";
import { check, newAgent } from "../lib/rules";
import { bookCatalog } from "../lib/books";
import { combatOptions } from "../lib/combat-actions";
import { weaponType } from "../lib/weapon-modifications";

test("penalidades diretas, herdadas e sobrepostas respeitam o tipo de teste", () => {
  assert.deepEqual(activeConditions(["Abalado"], "Abalado, Ofuscado"), [
    "Abalado",
    "Ofuscado",
  ]);
  assert.equal(conditionDicePenalty(["Frustrado"], { attribute: "AGI" }), 0);
  assert.equal(conditionDicePenalty(["Caído"], { attack: "ranged" }), 0);
  assert.equal(
    conditionDicePenalty(["Caído", "Ofuscado"], { attack: "melee" }),
    2,
  );
  assert.equal(
    conditionDicePenalty(["Desprevenido", "Surdo"], { skill: "Iniciativa" }),
    2,
  );
  assert.equal(conditionDicePenalty(["Agarrado"], { skill: "Reflexos" }), 1);
  assert.equal(conditionDefensePenalty(["Vulnerável", "Agarrado"]), 5);
  assert.equal(conditionDefensePenalty(["Petrificado"]), 10);
  const values = [11, 2, 18];
  const pool = check(-1, 5, () => values.shift()!);
  assert.equal(pool.total, 7);
  assert.match(pool.expression, /3d20 \(menor\)/);
});
test("todas as armas dos livros oferecem ataque; texto de recarga não muda a ação para agredir", () => {
  const a = newAgent();
  a.nex = 99;
  a.inventory = bookCatalog.filter((i) => i.kind === "Arma");
  const options = combatOptions(a);
  for (const w of a.inventory)
    assert.ok(
      options.some(
        (o) =>
          o.id === w.id && o.action === "standard" && o.effect === "attack",
      ),
      w.name,
    );
  const revolver = {
    ...a.inventory.find((i) => i.id === "legacy-core-012")!,
    id: "personalizado",
    catalogId: "legacy-core-012",
    name: "Herança",
    notes: "Gaste uma ação de movimento para recarregar.",
  };
  a.inventory = [revolver];
  assert.equal(weaponType(revolver), "Arma de fogo");
  assert.equal(
    combatOptions(a).find((o) => o.id === revolver.id)?.action,
    "standard",
  );
});
