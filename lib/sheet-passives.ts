import { monstrousElement } from "./catalog-elements";
import { drawCardsId, markedRituals, ritualMark, sheetInventory } from "./books";
import { activeAccessories, type Agent, type Attribute, type Item } from "./rules";

const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();

const powers = {
  effortCombatant: ["as04-poder-de-classe-combatente-esforcado", "Combatente Esforçado"],
  sufferedVitality: ["as03-poder-de-classe-vitalidade-sofrida", "Vitalidade Sofrida"],
  hellTraining: ["as09-origem-treinado-pela-hell-hunters-power", "Resistência do Treinamento"],
  curiosity: ["as01-poder-geral-curiosidade-oculta","Curiosidade Oculta"],
  streetInstinct: ["as01-poder-geral-instintos-urbanos","Instintos Urbanos"],
  vehicleFan: ["as05-poder-geral-apaixonado-por-veiculos","Apaixonado por Veículos"],
  defensiveDriver: ["as05-poder-geral-direcao-defensiva","Direção Defensiva"],
  cqb: ["as09-habilidade-de-trilha-cqb","CQB"],
  explosivesTraining: ["as04-habilidade-de-trilha-meus-bebes","Meus Bebês"],
  hardened: ["book-f9d0e3bf3dea8676-power", "Calejado"],
  thickSkin: ["book-f90f382f94f37be7", "Casca Grossa"],
  ironBlood: ["book-20040a9adc28a235", "Sangue de Ferro"],
  reinforced: ["book-04a006dc48406203", "Vitalidade Reforçada"],
  swimmer: ["book-9d937a45173401e9-power", "Fôlego de Nadador"],
  tough: ["book-1064764eff88d185", "Durão"],
  sacrifice: ["book-0fd6a174511f76b2", "Sacrifício do Corpo"],
  otherGift: ["book-b5df55e03aa95e5f", "Presente do Outro Lado"],
  curse: ["book-9ba741dbe6ee2dfe", "Ser Amaldiçoado"],
  scary: ["book-a8ace6466d4da8de", "Ser Assustador"],
  horrific: ["book-236f7ddab8d8906b", "Ser Aterrorizante"],
  expelled: ["book-097072eee969e547", "Ser Expurgado"],
  appalling: ["book-907d426011d74390", "Ser Apavorante"],
  torn: ["book-79ae8e4f9ad89cad", "Ser Rasgado"],
  maimed: ["book-11d1a0dddcaf9ec5", "Ser Mutilado"],
  sealed: ["book-f9f0dc1ef1d40348", "Poder Selado"],
  change: ["book-999a287da45f3ac9", "Mudanças Permanentes"],
  enhancement: ["book-5075179c3910dfba", "Aprimoramento Paranormal"],
  predator: ["book-88dc7668f6cd5e75-power", "Bote do Predador"],
  clever: ["book-fb74618a2ad1924b-power", "Mãos Astutas"],
  beauty: ["book-1a2e83bc3785afc3-power", "Beleza Desinteressante"],
  mind: ["book-2d4ed0179bf617c6-power", "Mente Poderosa"],
  creature: ["book-df2e7fece4a696db", "Criatura Viva"],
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
  tested: ["book-4a3ef9afa1e574b9", "Ser Testado"],
  pierced: ["book-eaf00c4d6024fdc3", "Ser Perfurado"],
  scar: ["book-7d28294112d59fb3", "Ser Escarificado"],
  core: ["book-0f7975ff02326a05", "Núcleo Corrompido"],
  torso: ["book-588c9f3f2f9117d4", "Transformação Parcial"],
} as const;
type Power = keyof typeof powers;

export function matchesPower(item: Item, power: Power) {
  if (item.kind !== "Poder") return false;
  const [id, name] = powers[power];
  if (id.startsWith("as")) return (item.catalogId || item.id) === id;
  return (
    item.catalogId === id ||
    item.id === id ||
    (!item.catalogId && fold(item.name) === fold(name))
  );
}
function eligible(agent: Agent, item: Item) {
  return (
    item.quantity > 0 &&
    (item.nex || 0) <= agent.nex &&
    (agent.className !== "Sobrevivente" || (item.stage || 1) <= agent.stage)
  );
}
export function learned(agent: Agent, power: Power) {
  return sheetInventory(agent).find(
    (i) => matchesPower(i, power) && eligible(agent, i),
  );
}
const protections = {
  couraca: {
    id: "as03-item-amaldicoado-armaduras-dos-couracas",
    names: ["Armaduras dos Couraças"], defense: 10, rd: 0,
  },
  light: {
    id: "legacy-core-item-007",
    names: ["Proteção leve", "Armadura leve", "Colete leve"],
    defense: 5,
    rd: 0,
  },
  heavy: {
    id: "legacy-core-item-008",
    names: ["Proteção pesada", "Armadura pesada", "Colete pesado"],
    defense: 10,
    rd: 2,
  },
  shield: { id: "legacy-core-item-009", names: ["Escudo"], defense: 2, rd: 0 },
  kevlar: {
    id: "legacy-ars-item-028",
    names: ["Colete Kevlar"],
    defense: 1,
    rd: 2,
  },
};
export function protectionType(item: Item) {
  if (item.kind !== "Item") return;
  const id = item.catalogId || item.id;
  if (id === "as09-item-operacional-escudo-balistico-led") return "shield";
  if (id === "as03-item-amaldicoado-armaduras-dos-couracas") return "couraca";
  return (Object.keys(protections) as (keyof typeof protections)[]).find(
    (key) => {
      const p = protections[key];
      return (
        (item.catalogId || item.id) === p.id ||
        (!item.catalogId &&
          p.names.some((name) => fold(name) === fold(item.name)))
      );
    },
  );
}
export function wearProtection(inventory: Item[], id: string, equip: boolean) {
  const target = inventory.find((i) => i.id === id);
  const type = target && protectionType(target);
  if (!type) return inventory;
  return inventory.map((item) => {
    if (item.id === id) return { ...item, equipped: equip };
    const other = protectionType(item);
    if (
      equip &&
      item.equipped &&
      other &&
      (other === "shield") === (type === "shield")
    )
      return { ...item, equipped: false };
    return item;
  });
}
export function protectionStats(agent: Agent) {
  const worn = agent.inventory
    .filter((i) => i.kind === "Item" && i.equipped && i.quantity > 0)
    .map(protectionType);
  const body = worn.find((t) => t && t !== "shield");
  const specialist = body === "light" && !!learned(agent, "expert");
  const tank = (body === "heavy" || body === "couraca") && !!learned(agent, "tank");
  const couraca = body === "couraca" && agent.inventory.find(i => protectionType(i) === "couraca" && i.equipped && i.quantity > 0);
  const weeks = couraca ? Math.min(10, Number(couraca.passiveChoice) || 0) : 0;
  const drone = agent.inventory.some(i => (i.catalogId || i.id) === "as09-aliado-drone-drone-protetor" && i.quantity > 0 && i.equipped !== false);
  return {
    defense:
      (body ? protections[body].defense : 0) +
      (worn.includes("shield") ? 2 : 0) +
      (specialist || tank ? 2 : 0) + weeks + (drone ? 5 : 0),
    rd: (body ? protections[body].rd : 0) + (tank ? 2 : 0),
    specialist,
    heavy: body === "heavy",
  };
}
export function garmentLimit(agent: Agent) {
  return learned(agent, "backpacker") ? 3 : 2;
}
export function loadDiscount(agent: Agent, item: Item) {
  return item.kind === "Item" &&
    learned(agent, "utility")?.targetItemId === item.id
    ? 1
    : 0;
}
export function categoryDiscount(agent: Agent, item: Item) {
  return (
    loadDiscount(agent, item) +
    (item.kind === "Item" &&
    learned(agent, "favorite")?.targetItemId === item.id
      ? 1
      : 0)
  );
}
export function capacity(agent: Agent, stats: Record<Attribute, number>) {
  const strength = stats.FOR + (learned(agent, "optimized") ? stats.INT : 0);
  const pack = agent.inventory.some(
    (i) =>
      i.kind === "Item" &&
      i.quantity > 0 &&
      (i.catalogId === "legacy-core-item-028" ||
        (!i.catalogId && fold(i.name) === "mochila militar")),
  );
  return (
    (strength ? strength * 5 : 2) +
    (pack ? 2 : 0) +
    (learned(agent, "organized") ? stats.INT : 0) +
    (learned(agent, "backpacker") ? 5 : 0) +
    (learned(agent, "peddler") ? 5 : 0) +
    (learned(agent, "foreigner") ? 2 : 0) +
    (learned(agent, "lifter") ? 2 : 0) +
    (learned(agent, "costume") ? stats.PRE : 0) +
    (learned(agent, "torso")?.passiveChoice === "Torso Sanguinário"
      ? learned(agent, "creature")
        ? 10
        : 5
      : 0)
  );
}
export const elementStat: Record<string, Attribute> = {
  Sangue: "FOR",
  Morte: "VIG",
  Conhecimento: "INT",
  Energia: "AGI",
};
const attributeNames: Attribute[] = ["AGI", "FOR", "INT", "PRE", "VIG"];
const advances = [20, 50, 80, 95];
export function isAttributeIncrease(item: Item) {
  return (
    item.kind === "Poder" &&
    ([
      "book-8fb9bc2fb4b37ec0",
      "book-ede57b0500f13576",
      "book-47783402760d787b",
    ].includes(item.catalogId || item.id) ||
      (!item.catalogId && fold(item.name) === "aumento de atributo"))
  );
}
export function elementChoice(item?: Item) {
  const element =
    item?.passiveChoice || item?.element || monstrousElement(item);
  return element && Object.hasOwn(elementStat, element)
    ? elementStat[element]
    : undefined;
}
export function isDailyChoice(item: Item) {
  return (["curse", "macabre", "scar", "experiment"] as const).some((key) =>
    matchesPower(item, key),
  );
}
export function passiveChoices(item: Item): readonly string[] {
  if ((item.catalogId || item.id) === ritualMark) return markedRituals.map(r => r.id);
  if (matchesPower(item, "hellTraining")) return ["Luta e Fortitude", "Pontaria e Reflexos"];
  if (protectionType(item) === "couraca") return Array.from({length:11}, (_, n) => String(n));
  if ((item.catalogId || item.id) === drawCardsId)
    return ["Baralho de Naipes", "Baralho de Tarô"];
  if (isDailyChoice(item) || matchesPower(item, "change"))
    return Object.keys(elementStat);
  if (matchesPower(item, "enhancement"))
    return [...Object.keys(elementStat), "Medo"];
  if (isAttributeIncrease(item)) return attributeNames;
  if (matchesPower(item, "rational")) return ["PRE", "INT"];
  if (matchesPower(item, "core")) return ["Coração Energético"];
  if (matchesPower(item, "torso"))
    return ["Face Sanguinária", "Torso Sanguinário"];
  return [];
}
export function alignDailyStage(inventory: Item[], edited: Item) {
  if (!matchesPower(edited, "curse") && !matchesPower(edited, "macabre"))
    return inventory;
  return inventory.map((item) =>
    matchesPower(item, "curse") || matchesPower(item, "macabre")
      ? {
          ...item,
          passiveChoice: edited.passiveChoice,
          dailyActive: edited.dailyActive,
        }
      : item,
  );
}

function monstrousStage(a: Agent) {
  const scar = learned(a, "scar"),
    experiment = learned(a, "experiment"),
    curse = learned(a, "curse"),
    macabre = learned(a, "macabre");
  for (const [key, item] of [
    ["scar", scar],
    ["experiment", experiment],
    [
      "macabre",
      curse?.passiveChoice
        ? curse
        : macabre?.passiveChoice
          ? macabre
          : monstrousElement(curse)
            ? curse
            : macabre || curse,
    ],
  ] as const) {
    const stat = elementChoice(item);
    if (item && stat)
      return {
        key,
        stat,
        active:
          !!item.dailyActive ||
          (key === "macabre" &&
            ([curse, macabre].some(
              (power) => power?.dailyActive && elementChoice(power) === stat,
            ) ||
              !!learned(a, "horrific"))),
      };
  }
}
export function dailyPower(a: Agent) {
  const stage = monstrousStage(a);
  return stage?.active ? stage : undefined;
}
export function ritualAttribute(a: Agent): Attribute {
  const daily = dailyPower(a);
  return daily?.key === "scar" ? daily.stat : "PRE";
}
export function powerAttributes(a: Agent) {
  const stats = { ...a.attributes };
  const capped: Partial<Record<Power, Attribute>> = {
    lifter: "FOR",
    predator: "VIG",
    mind: "INT",
    beauty: "PRE",
    clever: "AGI",
  };
  for (const [key, stat] of Object.entries(capped))
    if (learned(a, key as Power) && stats[stat] < 3) stats[stat]++;
  const inventory = sheetInventory(a);
  let slots = advances.filter((n) => a.nex >= n).length;
  for (const item of inventory.filter(isAttributeIncrease)) {
    const stat = attributeNames.find((attr) => attr === item.passiveChoice);
    if (stat && eligible(a, item) && slots > 0 && stats[stat] < 5) {
      stats[stat]++;
      slots--;
    }
  }
  if (learned(a, "knowledge")) stats.INT++;
  if (learned(a, "sealed")) stats.VIG--;
  const change = elementChoice(learned(a, "change"));
  if (change) stats[change]++;
  const enhancements = new Set<Attribute>();
  for (const item of inventory.filter(
    (i) => matchesPower(i, "enhancement") && eligible(a, i),
  )) {
    const stat =
      (item.passiveChoice || item.element) === "Medo"
        ? "PRE"
        : elementChoice(item);
    if (stat) enhancements.add(stat);
  }
  for (const stat of enhancements) stats[stat]++;
  for (const key of [
    "scary",
    "expelled",
    "appalling",
    "torn",
    "maimed",
  ] as const)
    if (learned(a, key)) stats.PRE--;
  const stage = monstrousStage(a);
  if (stage) {
    const { key, stat, active } = stage;
    if (key === "macabre" && learned(a, "horrific")) {
      const loss: Record<Attribute, Attribute> = {
        FOR: "INT",
        VIG: "PRE",
        INT: "FOR",
        AGI: "FOR",
        PRE: "PRE",
      };
      stats[loss[stat]]--;
      stats[stat]++;
    }
    if (active) {
      if (key === "scar") stats[stat] += 1 + Number(!!learned(a, "maimed"));
      if (key === "experiment")
        stats[stat] +=
          Number(!!learned(a, "expelled")) + Number(!!learned(a, "appalling"));
      if (key === "macabre" && stat === "INT" && learned(a, "macabre"))
        stats.INT++;
    }
  }
  if (learned(a, "torso")?.passiveChoice === "Face Sanguinária")
    stats.PRE += learned(a, "creature") ? 2 : 1;
  for (const stat of attributeNames) stats[stat] = Math.max(0, stats[stat]);
  return stats;
}
type ResourceBonus = [string, number];
export function healthBonuses(
  a: Agent,
  stats: Record<Attribute, number>,
): ResourceBonus[] {
  const level = a.nex === 99 ? 20 : Math.floor(a.nex / 5);
  const bonuses: ResourceBonus[] = [];
  for (const [key, perLevel] of [
    ["hardened", 1],
    ["thickSkin", 1],
    ["ironBlood", 2],
    ["reinforced", 1],
    ["sacrifice", -1],
  ] as const) {
    if (learned(a, key)) bonuses.push([powers[key][1], level * perLevel]);
  }
  if (a.nex >= 5 && learned(a,"hellTraining")?.passiveChoice === "Luta e Fortitude")
    bonuses.push(["Resistência do Treinamento", 2 + Math.floor(a.nex / 10)]);
  if (learned(a, "swimmer")) bonuses.push(["Fôlego de Nadador", 5]);
  if (learned(a, "tough")) bonuses.push(["Durão", a.stage >= 3 ? 6 : 4]);
  if (learned(a, "otherGift"))
    bonuses.push(["Presente do Outro Lado", 2 * stats.PRE]);
  const daily = dailyPower(a);
  if (daily?.key === "macabre" && daily.stat === "VIG" && learned(a, "curse"))
    bonuses.push(["Ser Amaldiçoado", stats.FOR]);
  return bonuses;
}
export function effortRules(a: Agent, stats: Record<Attribute, number>) {
  const daily = dailyPower(a);
  const rational = learned(a, "rational");
  const presence = powerAttributes(a).PRE;
  const useInt =
    rational &&
    rational.passiveChoice !== "PRE" &&
    (rational.passiveChoice === "INT" || stats.INT > presence);
  let attribute: Attribute = useInt ? "INT" : "PRE";
  if (daily && daily.key !== "macabre") attribute = daily.stat;
  if (
    daily?.key === "macabre" &&
    learned(a, "macabre") &&
    !learned(a, "macabre")?.usePresence
  )
    attribute = daily.stat;
  const score = attribute === "PRE" ? presence : stats[attribute];
  const level =
    a.className === "Sobrevivente"
      ? a.stage
      : a.nex === 99
        ? 20
        : Math.floor(a.nex / 5);
  const bonuses: [string, number][] = [];
  if (learned(a, "effortCombatant")) bonuses.push(["Combatente Esforçado", level]);
  if (a.nex >= 5 && learned(a,"hellTraining")?.passiveChoice === "Pontaria e Reflexos")
    bonuses.push(["Resistência do Treinamento", 1 + Math.floor(a.nex / 10)]);
  if (learned(a, "potential")) {
    const affinity =
      a.nex >= 50 &&
      a.inventory.some(
        (i) => i.attuned && matchesPower(i, "potential") && eligible(a, i),
      );
    bonuses.push(["Potencial Aprimorado", level * (affinity ? 2 : 1)]);
  }
  if (learned(a, "unwavering"))
    bonuses.push(["Vontade Inabalável", Math.floor(a.nex / 10)]);
  if (learned(a, "dedication"))
    bonuses.push(["Dedicação", Math.max(1, Math.ceil(level / 2))]);
  if (learned(a, "esoteric")) bonuses.push(["Personalidade Esotérica", 3]);
  if (learned(a, "lucky"))
    bonuses.push(["Confiando na Sorte", a.stage >= 4 ? 3 : 2]);
  if (learned(a, "knowledge")) bonuses.push(["A Força do Saber", stats.INT]);
  if (learned(a, "otherGift"))
    bonuses.push(["Presente do Outro Lado", 2 * stats.VIG]);
  if (learned(a, "core")?.passiveChoice === "Coração Energético")
    bonuses.push([
      "Coração Energético",
      level * (learned(a, "creature") ? 2 : 1),
    ]);
  return {
    attribute,
    score,
    bonuses,
    bonus: bonuses.reduce((sum, [, v]) => sum + v, 0),
  };
}

/** Sheet training is derived so removing the source restores the original rank. */
export function secretSkillBenefits(a: Agent, skill: string) {
  let training = a.skills[skill] || 0;
  const sources: { name: string; bonus: number }[] = [];
  const train = (name: string, trainedBonus: number) => {
    if (training < 5) training = 5;
    else if (trainedBonus) sources.push({ name, bonus: trainedBonus });
  };
  const mark = sheetInventory(a).find(i => (i.catalogId || i.id) === ritualMark && eligible(a,i));
  if (mark) {
    const element = markedRituals.find(r => r.id === mark.passiveChoice)?.element;
    const resistance = element === "Sangue" ? "Fortitude" : element === "Energia" ? "Reflexos" : element ? "Vontade" : "";
    if (skill === "Ocultismo" || skill === resistance) train(mark.name, 0);
  }
  const hell = learned(a, "hellTraining");
  if (hell?.passiveChoice?.split(" e ").includes(skill)) train(hell.name, 0);
  const cqb = learned(a, "cqb");
  if (cqb && (skill === "Pontaria" || skill === "Luta")) {
    const ranged = (a.skills.Pontaria || 0) >= 5 || hell?.passiveChoice === "Pontaria e Reflexos";
    const melee = (a.skills.Luta || 0) >= 5 || hell?.passiveChoice === "Luta e Fortitude";
    if (ranged && melee) sources.push({ name: cqb.name, bonus: 2 });
    else if (skill === (ranged ? "Luta" : "Pontaria")) train(cqb.name, 0);
  }
  if (skill === "Medicina" && activeAccessories(a).some(i => (i.catalogId || i.id) === "as09-aliado-drone-drone-medico")) train("Drone Médico", 0);
  const trainingPowers: [Power, string, number][] = [
    ["curiosity","Ocultismo",2], ["streetInstinct","Crime",2],
    ["vehicleFan","Pilotagem",2], ["defensiveDriver","Pilotagem",2],
    ["explosivesTraining","Profissão",5],
  ];
  for (const [key, grantedSkill, trainedBonus] of trainingPowers) {
    if (skill !== grantedSkill) continue;
    const power = learned(a, key);
    if (power) train(power.name, trainedBonus);
  }
  if (skill === "Ocultismo") {
    const experiment = learned(a, "experiment"), scar = learned(a, "scar");
    if (experiment) train(experiment.name, 2);
    if (scar) sources.push({name: scar.name, bonus: 2});
  }
  if (["Diplomacia", "Enganação", "Intuição"].includes(skill)) {
    const penalties: [Power, number][] = [["appalling",-10],["maimed",-10],["tested",-5],["pierced",-5],["experiment",-2],["scar",-2]];
    for (const [key, bonus] of penalties) {
      const stage = learned(a, key);
      if (stage) { sources.push({name: stage.name, bonus}); break; }
    }
  }
  return {training, sources};
}

export function supplementResistances(a:Agent) {
  const rows: {label:string;amount:number;source:string}[]=[];
  const items=sheetInventory(a);
  const regret=items.find(i=>(i.catalogId||i.id)==="as01-origem-transtornado-arrependido-power" && i.quantity>0);
  if (regret) {
    const known=new Set(items.filter(i=>i.quantity>0 && (i.nex||0)<=a.nex && (i.kind==="Ritual" || i.subtype==="Poder paranormal") && /\bSangue\b/i.test(i.element||"")).map(i=>i.catalogId||i.name));
    rows.push({label:"contra dano mental",amount:2+Math.floor(known.size/2),source:regret.name});
  }
  const worn = new Set(activeAccessories(a).map(i => i.id));
  for(const i of items) {
    if(!i.quantity || (i.accessoryType ? !worn.has(i.id) : !i.equipped)) continue;
    const id=i.catalogId||i.id;
    if(id==="as03-item-amaldicoado-armaduras-dos-couracas") rows.push({label:"contra Sangue",amount:10,source:i.name},{label:"contra balístico, impacto e perfuração",amount:5,source:i.name});
    if(id==="as09-item-operacional-escudo-balistico-led") rows.push({label:"contra balístico",amount:10,source:i.name});
    if(id==="as05-item-amaldicoado-joias-da-mente") rows.push({label:"contra dano mental",amount:10,source:i.name});
    if(id==="as02-item-amaldicoado-elmo-do-colosso") rows.push({label:"contra dano",amount:10,source:i.name});
  }
  return rows;
}
