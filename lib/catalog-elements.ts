import equipment from "./data/equipment-elements.json";
import fixed from "./data/power-elements.json";
import type { Item } from "./rules";

export const elements = [
  "Sangue",
  "Morte",
  "Conhecimento",
  "Energia",
  "Medo",
] as const;
const byId: Readonly<Record<string, string>> = { ...equipment, ...fixed };
const variable = new Set([
  "book-2a26495c0efb0904",
  "book-38390ab3c4672097",
  "book-8c80ab39cc91e1aa",
  "book-5075179c3910dfba",
  "book-ce03dc7a32ebdeb8",
]);
export function catalogElement(item: Item) {
  return item.element?.trim() || byId[item.catalogId || item.id];
}
export function matchesElement(item: Item, filter: string) {
  if (!filter) return true;
  const id = item.catalogId || item.id;
  const value = catalogElement(item);
  if (value)
    return value
      .toLocaleLowerCase()
      .split(/\s*[,/+|]\s*|\s+e\s+/)
      .includes(filter.toLocaleLowerCase());
  return (
    variable.has(id) && (id !== "book-38390ab3c4672097" || filter !== "Medo")
  );
}
