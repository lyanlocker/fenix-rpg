import type { Agent, Attribute, Item } from "./rules";

export const baseChoices = [
  "AGI",
  "FOR",
  "INT",
  "PRE",
  "VIG",
  "Maior atributo",
] as const;
export type ResourceBases = Partial<
  Record<"pv" | "pe" | "pd", (typeof baseChoices)[number]>
>;

export function customResourcePower(item: Item) {
  return (
    item.kind === "Poder" &&
    !item.bookId &&
    !(item.catalogId || item.id).startsWith("book-")
  );
}

export function resourceBase(
  a: Agent,
  resource: keyof ResourceBases,
  stats: Record<Attribute, number>,
  fallback: Attribute,
) {
  let selected:
    | { attribute: Attribute; score: number; source: string }
    | undefined;
  for (const item of a.inventory) {
    if (
      !customResourcePower(item) ||
      item.quantity <= 0 ||
      (item.nex || 0) > a.nex ||
      (a.className === "Sobrevivente" && (item.stage || 1) > a.stage)
    )
      continue;
    const choice =
      item.resourceBases?.[resource] ||
      (resource === "pd" ? item.resourceBases?.pe : undefined);
    if (!choice) continue;
    const attribute =
      choice === "Maior atributo"
        ? (Object.keys(stats) as Attribute[]).reduce(
            (best, next) => (stats[next] > stats[best] ? next : best),
            fallback,
          )
        : choice;
    if (
      Object.hasOwn(stats, attribute) &&
      (!selected || stats[attribute] > selected.score)
    )
      selected = { attribute, score: stats[attribute], source: item.name };
  }
  return (
    selected || { attribute: fallback, score: stats[fallback], source: "" }
  );
}
