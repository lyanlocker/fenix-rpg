import equipment from "./data/equipment-elements.json";
import fixed from "./data/power-elements.json";
import type { Item } from "./rules";

export const elements = [
  "Sangue",
  "Morte",
  "Conhecimento",
  "Energia",
  "Medo",
  "Transmissão",
] as const;
const byId: Readonly<Record<string, string>> = { ...equipment, ...fixed };
const variable = new Set([
  "book-2a26495c0efb0904",
  "book-38390ab3c4672097",
  "book-8c80ab39cc91e1aa",
  "book-5075179c3910dfba",
  "book-ce03dc7a32ebdeb8",
]);
type Element = (typeof elements)[number];

function namedElement(value?: string) {
  return elements.find((e) => e.toLowerCase() === value?.trim().toLowerCase());
}

export function monstrousElement(item?: Item): Element | undefined {
  if (!item || item.kind !== "Poder") return;
  const id = item.catalogId || item.id;
  if (
    !["book-9ba741dbe6ee2dfe", "book-0dccc417d21c9253"].includes(id) &&
    (item.catalogId || !["Ser Amaldiçoado", "Ser Macabro"].includes(item.name))
  )
    return;
  const explicit = namedElement(item.passiveChoice || item.element);
  if (explicit) return explicit === "Medo" ? undefined : explicit;
  // Older personalized sheets kept the chosen branch as a standalone heading.
  const sections = new Set(
    Array.from(
      (item.notes || "").matchAll(
        /^[ \t]*(sangue|morte|conhecimento|energia)[ \t]*:/gim,
      ),
      (m) => namedElement(m[1]),
    ),
  );
  return sections.size === 1 ? [...sections][0] : undefined;
}

export function catalogElement(item: Item) {
  const id = item.catalogId || item.id;
  const chosen =
    id === "book-38390ab3c4672097"
      ? namedElement(
          item.name.match(
            /^Resistir a\s+<?(Conhecimento|Energia|Morte|Sangue)>?$/i,
          )?.[1],
        )
      : undefined;
  return (
    item.element?.trim() ||
    monstrousElement(item) ||
    chosen ||
    (variable.has(id) && namedElement(item.passiveChoice)) ||
    byId[id] ||
    undefined
  );
}

function containsElement(value: string | undefined, filter: string) {
  return value
    ?.toLowerCase()
    .split(/\s*[,/+|]\s*|\s+(?:e|ou)\s+/)
    .some((part) => part.trim() === filter);
}

export function matchesElement(item: Item, filter: string) {
  if (!filter) return true;
  const target = namedElement(filter)?.toLowerCase();
  if (!target) return false;
  const id = item.catalogId || item.id;
  const value = catalogElement(item);
  if (containsElement(value, target)) return true;
  if (
    item.enhancements?.some(
      (curse) =>
        curse.subtype === "Maldição" &&
        containsElement(
          byId[curse.catalogId || curse.id] || curse.element,
          target,
        ),
    )
  )
    return true;
  return (
    !value &&
    variable.has(id) &&
    (id !== "book-38390ab3c4672097" || target !== "medo")
  );
}
