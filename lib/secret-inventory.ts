import type { Agent, Item } from "./rules";
import { sheetInventory } from "./books";

export const ammoPowerId = "as09-poder-de-classe-municiador-ambulante";
export function isAmmoPack(item: Item) {
  return (
    item.kind === "Item" &&
    (item.subtype === "Munição" ||
      /^(balas (curtas|longas)|cartuchos|flechas|foguetes?|combustível|granada 40mm)$/i.test(
        item.name.trim(),
      ))
  );
}
export function preparedAmmo(agent: Agent, item: Item) {
  if (!item.preparedAmmo || !isAmmoPack(item)) return 0;
  const learned = sheetInventory(agent).some(
    (i) =>
      (i.catalogId || i.id) === ammoPowerId &&
      i.quantity > 0 &&
      (i.nex || 0) <= agent.nex,
  );
  return learned ? Math.min(item.preparedAmmo, item.quantity) : 0;
}
export function prepareAmmo(
  inventory: Item[],
  powerId: string,
  packId: string,
  count: number,
) {
  const power = inventory.find(
    (i) => i.id === powerId && (i.catalogId || i.id) === ammoPowerId,
  );
  const pack = inventory.find((i) => i.id === packId && isAmmoPack(i));
  if (
    !power ||
    !pack ||
    !Number.isInteger(count) ||
    count < 1 ||
    count > (power.ammoAllowance || 0) ||
    count > pack.quantity - (pack.preparedAmmo || 0)
  )
    throw Error(
      "Confira o saldo do preparo e a quantidade disponível no pacote.",
    );
  return inventory.map((i) =>
    i.id === powerId
      ? { ...i, ammoAllowance: (power.ammoAllowance || 0) - count }
      : i.id === packId
        ? { ...i, preparedAmmo: (pack.preparedAmmo || 0) + count }
        : i,
  );
}

export const instrumentPower =
  "as03-poder-paranormal-instrumento-eletrico-de-combate";
export const electricInstrument = "as03-arma-instrumento-eletrico";
export function transformInstrument(
  inventory: Item[],
  itemId: string,
  profile: Item,
): Item[] {
  if (
    profile.id !== electricInstrument ||
    !inventory.some(
      (i) => (i.catalogId || i.id) === instrumentPower && i.quantity > 0,
    )
  )
    throw Error("O agente precisa de Instrumento Elétrico de Combate.");
  const item = inventory.find(
    (i) => i.id === itemId && i.kind === "Item" && i.quantity > 0,
  );
  if (!item) throw Error("Selecione o instrumento no inventário.");
  const weapon = {
    ...profile,
    catalogId: profile.id,
    id: item.quantity === 1 ? item.id : crypto.randomUUID(),
    name: item.name,
    image: item.image,
    quantity: 1,
  };
  return inventory.flatMap((i) =>
    i.id !== item.id
      ? [i]
      : i.quantity === 1
        ? [weapon]
        : [{ ...i, quantity: i.quantity - 1 }, weapon],
  );
}
