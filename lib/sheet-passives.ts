import { sheetInventory } from "./books";
import type { Agent, Attribute, Item } from "./rules";

const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim().toLowerCase();

const powers = {
  optimized: ["book-99381f18ba23edb0", "Inventário Otimizado"],
  organized: ["book-eff83b2de9176d6e", "Inventário Organizado"],
  peddler: ["book-540a89366dfe4f22", "Mascate"],
  backpacker: ["book-f172aa8b7f886ca1", "Mochileiro"],
  utility: ["book-799594be0abe3c72", "Mochila de Utilidades"],
  favorite: ["book-90b0cfad32185b5a-power", "Ferramenta Favorita"],
  rational: ["book-aa4f34652d02b50d", "Racionalidade Inflexível"],
  knowledge: ["book-f3c3870a415e0494", "A Força do Saber"],
  unwavering: ["book-4085f724544d4494", "Vontade Inabalável"],
  potential: ["book-39c197ee3938f8d3", "Potencial Aprimorado"],
  dedication: ["book-3e4789fac73c0ee3-power", "Dedicação"],
  esoteric: ["book-c3f3f5bc4908a0a4", "Personalidade Esotérica"],
  lucky: ["book-b8f3fd5e173bc748", "Confiando na Sorte"],
  foreigner: ["book-89b12b876297bce0-power", "Aprendendo Novas Culturas"],
  lifter: ["book-a2b0822e0202265d-power", "Músculos Reforçados"],
  costume: ["book-5fad40799a5cf459", "Apresentação Estressante"],
  expert: ["book-776819b37c4ca480", "Especialista em Proteção Leve"],
  tank: ["book-16ac376f16ec46dc", "Tanque de Guerra"],
  experiment: ["book-a293bbb4582247ed", "Ser Experimentado"],
  macabre: ["book-0dccc417d21c9253", "Ser Macabro"],
  scar: ["book-7d28294112d59fb3", "Ser Escarificado"],
  core: ["book-0f7975ff02326a05", "Núcleo Corrompido"],
  torso: ["book-588c9f3f2f9117d4", "Transformação Parcial"],
} as const;
type Power = keyof typeof powers;

export function matchesPower(item: Item, power: Power) {
  if (item.kind !== "Poder") return false;
  const [id, name] = powers[power];
  return item.catalogId === id || item.id === id || (!item.catalogId && fold(item.name) === fold(name));
}
function eligible(agent: Agent, item: Item) {
  return item.quantity > 0 && (item.nex || 0) <= agent.nex &&
    (agent.className !== "Sobrevivente" || (item.stage || 1) <= agent.stage);
}
export function learned(agent: Agent, power: Power) {
  return sheetInventory(agent).find(i => matchesPower(i,power) && eligible(agent,i));
}
const protections = {
  light: {id:"legacy-core-item-007",names:["Proteção leve","Armadura leve","Colete leve"],defense:5,rd:0},
  heavy: {id:"legacy-core-item-008",names:["Proteção pesada","Armadura pesada","Colete pesado"],defense:10,rd:2},
  shield:{id:"legacy-core-item-009",names:["Escudo"],defense:2,rd:0},
  kevlar:{id:"legacy-ars-item-028",names:["Colete Kevlar"],defense:1,rd:2},
};
export function protectionType(item: Item) {
  if (item.kind !== "Item") return;
  return (Object.keys(protections) as (keyof typeof protections)[]).find(key => {
    const p = protections[key];
    return (item.catalogId || item.id) === p.id || (!item.catalogId && p.names.some(name => fold(name) === fold(item.name)));
  });
}
export function wearProtection(inventory: Item[], id: string, equip: boolean) {
  const target = inventory.find(i => i.id === id);
  const type = target && protectionType(target);
  if (!type) return inventory;
  return inventory.map(item => {
    if (item.id === id) return {...item, equipped:equip};
    const other = protectionType(item);
    if (equip && item.equipped && other && (other === "shield") === (type === "shield"))
      return {...item,equipped:false};
    return item;
  });
}
export function protectionStats(agent: Agent) {
  const worn = agent.inventory.filter(i => i.kind === "Item" && i.equipped && i.quantity > 0).map(protectionType);
  const body = worn.find(t => t && t !== "shield");
  const specialist = body === "light" && !!learned(agent,"expert");
  const tank = body === "heavy" && !!learned(agent,"tank");
  return {
    defense:(body ? protections[body].defense : 0) + (worn.includes("shield") ? 2 : 0) + (specialist || tank ? 2 : 0),
    rd:(body ? protections[body].rd : 0) + (tank ? 2 : 0),
    specialist, heavy:body === "heavy",
  };
}
export function garmentLimit(agent: Agent) { return learned(agent,"backpacker") ? 3 : 2; }
export function loadDiscount(agent: Agent,item: Item) {
  return item.kind === "Item" && learned(agent,"utility")?.targetItemId === item.id ? 1 : 0;
}
export function categoryDiscount(agent: Agent,item: Item) {
  return loadDiscount(agent,item) + (item.kind === "Item" && learned(agent,"favorite")?.targetItemId === item.id ? 1 : 0);
}
export function capacity(agent: Agent, stats: Record<Attribute,number>) {
  const strength = stats.FOR + (learned(agent,"optimized") ? stats.INT : 0);
  const pack = agent.inventory.some(i => i.kind === "Item" && i.quantity > 0 &&
    (i.catalogId === "legacy-core-item-028" || (!i.catalogId && fold(i.name) === "mochila militar")));
  return (strength ? strength * 5 : 2) + (pack ? 2 : 0) +
    (learned(agent,"organized") ? stats.INT : 0) + (learned(agent,"backpacker") ? 5 : 0) +
    (learned(agent,"peddler") ? 5 : 0) + (learned(agent,"foreigner") ? 2 : 0) +
    (learned(agent,"lifter") ? 2 : 0) + (learned(agent,"costume") ? stats.PRE : 0) +
    (learned(agent,"torso")?.passiveChoice === "Torso Sanguinário" ? 5 : 0);
}
export const elementStat:Record<string,Attribute> = {Sangue:"FOR", Morte:"VIG", Conhecimento:"INT", Energia:"AGI"};
export function dailyPower(agent: Agent) {
  for (const key of ["scar","macabre","experiment"] as const) {
    const item = learned(agent,key);
    if (item?.dailyActive && item.passiveChoice && Object.hasOwn(elementStat,item.passiveChoice))
      return {key,stat:elementStat[item.passiveChoice]};
  }
}
export function effortRules(a: Agent, stats: Record<Attribute,number>) {
  const daily = dailyPower(a);
  const rational = learned(a,"rational");
  const useInt = rational && rational.passiveChoice !== "PRE" && (rational.passiveChoice === "INT" || stats.INT > a.attributes.PRE);
  const attribute = daily?.stat || (useInt ? "INT" : "PRE");
  // A maldição Carisma não concede PE adicionais.
  const score = attribute === "PRE" ? a.attributes.PRE : stats[attribute];
  const level = a.className === "Sobrevivente" ? a.stage : a.nex === 99 ? 20 : Math.floor(a.nex / 5);
  const bonuses: [string,number][] = [];
  if (learned(a,"potential")) {
    const affinity = a.nex >= 50 && a.inventory.some(i => i.attuned && matchesPower(i,"potential") && eligible(a,i));
    bonuses.push(["Potencial Aprimorado", level * (affinity ? 2 : 1)]);
  }
  if (learned(a,"unwavering")) bonuses.push(["Vontade Inabalável", Math.floor(a.nex/10)]);
  if (learned(a,"dedication")) bonuses.push(["Dedicação", Math.max(1,Math.ceil(level/2))]);
  if (learned(a,"esoteric")) bonuses.push(["Personalidade Esotérica",3]);
  if (learned(a,"lucky")) bonuses.push(["Confiando na Sorte", a.stage >= 4 ? 3 : 2]);
  if (learned(a,"knowledge")) bonuses.push(["A Força do Saber",stats.INT]);
  if (learned(a,"core")?.passiveChoice === "Coração Energético") bonuses.push(["Coração Energético",level]);
  return {attribute,score,bonuses,bonus:bonuses.reduce((sum,[,v]) => sum + v,0)};
}
