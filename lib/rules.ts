import { sheetInventory } from "./books";
import { preparedAmmo } from "./secret-inventory";
import { secretSkillBenefits, capacity, dailyPower, healthBonuses, powerAttributes, effortRules, garmentLimit, learned, loadDiscount, protectionStats, protectionType } from "./sheet-passives";
import {resourceBase,type ResourceBases} from "./resource-base";
import { weaponSpaces } from "./weapon-modifications";

export type Attribute = "AGI" | "FOR" | "INT" | "PRE" | "VIG";
export type ClassName =
  | "Combatente"
  | "Especialista"
  | "Ocultista"
  | "Sobrevivente";
export type Resource = "pv" | "pe" | "san" | "pd";
export type ItemEnhancement = {
  id: string;
  catalogId?: string;
  name: string;
  subtype: string;
  notes: string;
  source?: string;
  bookId?: string;
  page?: number;
  requirements?: string;
  element?: string;
};
export type Item = {
  usesRemaining?: number;
  preparedAmmo?: number;
  ammoAllowance?: number;
  image?: string;
  skillsText?: string;
  grantName?: string;
  grantNotes?: string;
  version?: number;
  id: string;
  name: string;
  kind: "Item" | "Arma" | "Ritual" | "Poder";
  quantity: number;
  spaces: number;
  damage: string;
  notes: string;
  catalogId?: string;
  subtype?: string;
  bookId?: string;
  page?: number;
  requirements?: string;
  className?: string;
  track?: string;
  origin?: string;
  nex?: number;
  stage?: number;
  resistance?: string;
  attackSkill?: string;
  attackBonus?: number;
  weaponType?: "Corpo a corpo" | "Disparo" | "Arma de fogo";
  critical?: string;
  range?: string;
  category?: string;
  source?: string;
  cost?: number;
  execution?: string;
  duration?: string;
  target?: string;
  element?: string;
  circle?: number;
  discente?: string;
  verdadeiro?: string;
  enhancements?: ItemEnhancement[];
  accessoryType?: "Vestimenta" | "Utensílio";
  targetItemId?: string;
  passiveChoice?: string;
  dailyActive?: boolean;
  usePresence?: boolean;
  resourceBases?: ResourceBases;
  chosenSkill?: string;
  equipped?: boolean;
  attuned?: boolean;
  accessorySkill?: string;
  accessoryBonus?: 2 | 5;
  extraSkill?: string;
  extraBonus?: 2 | 5;
};
export type Agent = {
  id: string;
  owner_id?: string;
  campaign_id: string | null;
  name: string;
  className: ClassName;
  origin: string;
  originId?: string;
  trackId?: string;
  track: string;
  nex: number;
  stage: number;
  determination: boolean;
  attributes: Record<Attribute, number>;
  skills: Record<string, number>;
  skillAdjustments?: Record<string, number>;
  resources: Record<Resource, number>;
  adjustments: Record<Resource, number>;
  defenseBonus: number;
  inventory: Item[];
  notes: string;
  conditions: string[];
  color: string;
  portrait?: string;
  alternate?: {
    approvedCampaignId: string;
    face: AlternateFace;
    inheritance?: {
      version: 1;
      selectedPowerIds: string[];
      inheritedRitualIds?: string[];
    };
  };
};
export type AlternateFace = Pick<
  Agent,
  | "name"
  | "className"
  | "origin"
  | "originId"
  | "track"
  | "trackId"
  | "nex"
  | "stage"
  | "determination"
  | "attributes"
  | "skills"
  | "skillAdjustments"
  | "resources"
  | "adjustments"
  | "defenseBonus"
  | "inventory"
  | "notes"
  | "conditions"
  | "color"
  | "portrait"
>;
export const attributes: Attribute[] = ["AGI", "FOR", "INT", "PRE", "VIG"];
export const skillAttributes: Record<string, Attribute> = {
  Acrobacia: "AGI",
  Adestramento: "PRE",
  Artes: "PRE",
  Atletismo: "FOR",
  Atualidades: "INT",
  Ciências: "INT",
  Crime: "AGI",
  Diplomacia: "PRE",
  Enganação: "PRE",
  Fortitude: "VIG",
  Furtividade: "AGI",
  Iniciativa: "AGI",
  Intimidação: "PRE",
  Intuição: "PRE",
  Investigação: "INT",
  Luta: "FOR",
  Medicina: "INT",
  Ocultismo: "INT",
  Percepção: "PRE",
  Pilotagem: "AGI",
  Pontaria: "AGI",
  Profissão: "INT",
  Reflexos: "AGI",
  Religião: "PRE",
  Sobrevivência: "INT",
  Tática: "INT",
  Tecnologia: "INT",
  Vontade: "PRE",
};
export function accessoryType(item: Item): Item["accessoryType"] {
  if (item.kind !== "Item" || protectionType(item)) return undefined;
  if (item.accessoryType) return item.accessoryType;
  if (/^vestimenta$/i.test(item.name)) return "Vestimenta";
  if (/^utens[ií]lio$/i.test(item.name)) return "Utensílio";
  return undefined;
}
export function activeAccessories(agent: Agent) {
  let worn = 0;
  return agent.inventory.filter((item) => {
    const type = accessoryType(item);
    if (!type || item.quantity <= 0 || item.equipped === false) return false;
    if (type === "Vestimenta" && ++worn > garmentLimit(agent)) return false;
    return true;
  });
}
export function effectiveAttributes(agent: Agent): Record<Attribute, number> {
  const result = powerAttributes(agent);
  const curses: Partial<Record<string, Attribute>> = {
    Pujança: "FOR",
    Destreza: "AGI",
    Disposição: "VIG",
    Sagacidade: "INT",
    Carisma: "PRE",
  };
  for (const item of activeAccessories(agent)) {
    for (const enhancement of item.enhancements || []) {
      if (enhancement.bookId !== "01") continue;
      const attribute = curses[enhancement.name];
      if (attribute) result[attribute] += 1;
    }
  }
  return result;
}
export function skillBonus(agent: Agent, skill: string) {
  const {training, sources} = secretSkillBenefits(agent, skill);
  const adjustment = agent.skillAdjustments?.[skill] || 0;

  for (const item of activeAccessories(agent)) {
    if (skill === "Atletismo" && (item.catalogId || item.id) === "as05-item-amaldicoado-tenis-lepidos") sources.push({name:item.name,bonus:12});
    if (item.accessorySkill === skill)
      sources.push({ name: item.name, bonus: item.accessoryBonus || 2 });
    if (item.extraSkill === skill)
      sources.push({
        name: `${item.name} (função adicional)`,
        bonus: item.extraBonus || 2,
      });
  }
  const armor = protectionStats(agent);
  if (skill === "Reflexos" && armor.specialist) sources.push({name:"Especialista em Proteção Leve",bonus:2});
  if (armor.heavy && ["Acrobacia","Furtividade","Crime"].includes(skill))
    sources.push({name:"Proteção pesada",bonus:-5});
  return {
    training,
    adjustment,
    sources,
    total:
      training +
      adjustment +
      sources.reduce((sum, source) => sum + source.bonus, 0),
  };
}
export function carriedSpaces(agent: Agent,item: Item) {
  const base = item.kind === "Arma" ? weaponSpaces(item) : item.spaces;
  const spaces = base === 0.5 && learned(agent,"organized") ? 0.25 : base;
  return Math.max(0, spaces - loadDiscount(agent,item));
}
export function inventorySpaces(agent: Agent) {
  return sheetInventory(agent).filter(i => i.kind === "Arma" || i.kind === "Item")
    .reduce((sum,item) => sum + carriedSpaces(agent,item) * (item.quantity - preparedAmmo(agent,item)),0);
}
export function carryingCapacity(agent: Agent) {
  return capacity(agent,effectiveAttributes(agent));
}
export function monstrousDefense(agent: Agent, stats = effectiveAttributes(agent)) {
  const stage = dailyPower(agent);
  return stage?.key === "macabre" && stage.stat === "INT" && learned(agent, "curse") ? stats.INT : 0;
}
export function agentDefense(agent: Agent) {
  const stats = effectiveAttributes(agent);
  return 10 + stats.AGI + agent.defenseBonus + accessoryDefenseBonus(agent) + protectionStats(agent).defense + monstrousDefense(agent, stats);
}
export function accessoryDefenseBonus(agent: Agent) {
  return (
    activeAccessories(agent)
      .flatMap((item) => item.enhancements || [])
      .filter((entry) => entry.bookId === "01" && entry.name === "Defesa")
      .length * 5
  );
}
export function accessoryResourceBonus(agent: Agent, resource: "pv" | "pe") {
  const curse = resource === "pv" ? "Vitalidade" : "Esforço Adicional";
  return (
    activeAccessories(agent)
      .filter((item) => item.attuned)
      .flatMap((item) => item.enhancements || [])
      .filter((entry) => entry.bookId === "01" && entry.name === curse).length *
    (resource === "pv" ? 15 : 5)
  );
}
const bases: Record<ClassName, number[]> = {
  Combatente: [20, 4, 2, 2, 12, 3, 6, 3],
  Especialista: [16, 3, 3, 3, 16, 4, 8, 4],
  Ocultista: [12, 2, 4, 4, 20, 5, 10, 5],
  Sobrevivente: [8, 2, 2, 1, 8, 2, 4, 2],
};
function resourceCalculation(a:Agent) {
  const stats=effectiveAttributes(a), effort=effortRules(a,stats);
  const effortStats={...stats,PRE:powerAttributes(a).PRE};
  const attributesByResource={
    pv:resourceBase(a,"pv",stats,"VIG"),
    pe:resourceBase(a,"pe",effortStats,effort.attribute),
    pd:resourceBase(a,"pd",effortStats,effort.attribute)
  };
  const bonuses={pv:healthBonuses(a,stats), pe:effort.bonuses, pd:effort.bonuses, san:[]};
  const survivor=a.className==="Sobrevivente";
  const advances=survivor ? Math.max(0,a.stage-1) : Math.max(0,(a.nex===99 ? 20 : a.nex/5)-1);
  const b=[...bases[a.className]];
  if (learned(a,"sufferedVitality")) {
    b[0]=24; b[1]=6; b[4]=11; b[5]=2;
  }
  return (key:Resource) => {
    const index={pv:0,pe:2,san:4,pd:6}[key];
    const stat=key==="san" ? undefined : attributesByResource[key];
    const value=stat?.score || 0;
    const perAdvance=b[index+1]+(survivor ? 0 : value);
    const extras:[string,number][]=[...bonuses[key]];
    if(key!=="san") {
      const equipment=accessoryResourceBonus(a,key==="pv" ? "pv" : "pe");
      if(equipment) extras.push(["acessórios",equipment]);
    }
    if(a.adjustments[key]) extras.push(["ajuste",a.adjustments[key]]);
    const total=b[index]+value+advances*perAdvance+extras.reduce((sum,[,n])=>sum+n,0);
    const formula=[String(b[index])];
    if(stat) formula.push(`+ ${stat.attribute} ${value}${stat.source ? " ("+stat.source+")" : ""}`);
    if(advances) formula.push(`+ ${advances} avanço(s) × (${b[index+1]}${stat && !survivor ? " + "+stat.attribute+" "+value : ""})`);
    for(const [name,n] of extras) formula.push(`${n<0?"−":"+"} ${name} ${Math.abs(n)}`);
    return {value:Math.max(key==="pv" ? 1 : 0,total),formula:formula.join(" ")};
  };
}
export function maximums(a:Agent):Record<Resource,number> {
  const calc=resourceCalculation(a);
  return {pv:calc("pv").value,pe:calc("pe").value,san:calc("san").value,pd:calc("pd").value};
}
export function maximumFormula(a:Agent,key:Resource) {
  return resourceCalculation(a)(key).formula;
}
export function die(sides: number) {
  const limit = Math.floor(4294967296 / sides) * sides;
  let v: number;
  do {
    v = crypto.getRandomValues(new Uint32Array(1))[0];
  } while (v >= limit);
  return (v % sides) + 1;
}
export function check(attribute: number, bonus = 0, roll = die) {
  if (
    !Number.isInteger(attribute) ||
    attribute < -998 ||
    attribute > 1000 ||
    !Number.isFinite(bonus)
  )
    throw Error("A rolagem aceita até 1.000 dados e um bônus finito.");
  const dice = Array.from(
    { length: attribute > 0 ? attribute : 2 - attribute },
    () => roll(20),
  );
  return {
    dice,
    total: (attribute <= 0 ? Math.min(...dice) : Math.max(...dice)) + bonus,
    expression: `${dice.length}d20 (${attribute <= 0 ? "menor" : "maior"}) ${bonus >= 0 ? "+" : ""}${bonus}`,
  };
}
export function damage(expression: string, roll = die) {
  const m = /^(\d{1,3})d(\d{1,7})([+-]\d{1,6})?$/.exec(
    expression.replace(/\s/g, ""),
  );
  if (!m || +m[1] < 1 || +m[1] > 100 || +m[2] < 2 || +m[2] > 1000000)
    throw Error("Use de 1 a 100 dados com 2 a 1.000.000 lados: 1d2 ou 2d37+3.");
  const dice = Array.from({ length: +m[1] }, () => roll(+m[2]));
  return {
    dice,
    total: dice.reduce((a, b) => a + b, 0) + Number(m[3] || 0),
    expression,
  };
}
export function newAgent(name = "Novo agente"): Agent {
  const a: Agent = {
    id: crypto.randomUUID(),
    campaign_id: null,
    name,
    className: "Especialista",
    origin: "",
    track: "",
    nex: 5,
    stage: 1,
    determination: false,
    attributes: { AGI: 1, FOR: 1, INT: 3, PRE: 2, VIG: 2 },
    skills: { Investigação: 5, Percepção: 5, Vontade: 5 },
    resources: { pv: 0, pe: 0, san: 0, pd: 0 },
    adjustments: { pv: 0, pe: 0, san: 0, pd: 0 },
    defenseBonus: 0,
    inventory: [],
    notes: "",
    conditions: [],
    color: "#e9a466",
    portrait: "",
  };
  a.resources = maximums(a);
  return a;
}
export function resourceKeys(a: Agent): Resource[] {
  return a.determination ? ["pv", "pd"] : ["pv", "san", "pe"];
}
export const resourceLabels: Record<Resource, string> = {
  pv: "Vida",
  pe: "Esforço",
  san: "Sanidade",
  pd: "Determinação",
};
