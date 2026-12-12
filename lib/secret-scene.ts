import { conditionByName } from "./conditions";
import { effortLimit } from "./combat-actions";
import {
  effectiveAttributes,
  skillAttributes,
  maximums,
  type Agent,
  type Item,
  type Resource,
} from "./rules";

export type SceneRecovery = {
  label: string;
  resource: Resource;
  amount?: number;
  dice?: string;
};
export function sceneRecoveries(agent: Agent, item: Item): SceneRecovery[] {
  const effort = agent.determination ? "pd" : "pe";
  const id = item.catalogId || item.id;
  if (id === "as05-poder-de-classe-meditacao-ocultista") {
    const level = effortLimit(agent);
    return [
      ["Precária", 1],
      ["Normal", 2],
      ["Confortável", 6],
      ["Luxuosa", 8],
    ].map(([label, factor]) => ({
      label: String(label),
      resource: effort,
      amount: level * Number(factor),
    }));
  }
  if (
    id === "as05-poder-de-classe-folego-de-emergencia" &&
    agent.resources.pv <= maximums(agent).pv / 2
  ) {
    const vigor = effectiveAttributes(agent).VIG;
    return [
      { label: "Recuperar PV", resource: "pv", dice: "2d8+" + vigor },
      {
        label: "Recuperar " + effort.toUpperCase(),
        resource: effort,
        dice: "1d8+" + vigor,
      },
    ];
  }
  return [];
}

export type SceneTest = {
  skills: string[];
  cost: number;
  bonus: number | "INT";
  trigger: string;
  pool?: number;
  bonusDie?: string;
};
const tests: Record<string, SceneTest> = {
  "as09-aliado-drone-drone-espiao": {
    skills: ["Investigação", "Percepção"],
    cost: 0,
    bonus: 0,
    pool: 1,
    trigger: "O drone auxilia na investigação ou na observação.",
  },
  "as09-aliado-drone-drone-hacker": {
    skills: ["Tecnologia"],
    cost: 0,
    bonus: 0,
    pool: 1,
    trigger: "O drone auxilia neste teste de Tecnologia.",
  },
  "as09-aliado-drone-drone-protetor": {
    skills: ["Fortitude", "Reflexos", "Vontade"],
    cost: 2,
    bonus: 5,
    trigger: "O drone alerta você antes deste teste de resistência.",
  },
  "as05-item-amaldicoado-faixas-da-videncia": {
    skills: ["Investigação", "Percepção"],
    cost: 1,
    bonus: 2,
    trigger: "O teste serve para encontrar uma pista.",
  },
  "as04-poder-geral-ruido-branco": {
    skills: ["Investigação", "Percepção"],
    cost: 0,
    bonus: 0,
    bonusDie: "1d6",
    trigger: "O ambiente está movimentado ou tem várias conversas paralelas.",
  },
  "as01-habilidade-de-trilha-identificacao-macabra": {
    skills: ["Ocultismo"],
    cost: 1,
    bonus: 0,
    bonusDie: "1d10",
    trigger: "O teste identifica um ritual ou item amaldiçoado.",
  },
  "as09-habilidade-de-trilha-entrada-explosiva": {
    skills: ["Tática", "Pontaria"],
    cost: 0,
    bonus: 5,
    trigger: "O teste serve para implantar ou utilizar explosivos.",
  },
  "as05-poder-de-classe-adepto-do-escuro": {
    skills: ["Investigação", "Percepção"],
    cost: 0,
    bonus: 5,
    trigger: "O ambiente está na penumbra.",
  },
  "as05-poder-de-classe-saudosista-hi-tech": {
    skills: ["Tecnologia"],
    cost: 0,
    bonus: 5,
    trigger:
      "O aparelho é anterior a 2000 ou o teste serve para consertar um item tecnológico.",
  },
  "as05-poder-de-classe-treinado-nas-telas": {
    skills: ["Iniciativa", "Reflexos"],
    cost: 1,
    bonus: "INT",
    trigger: "Somar Intelecto ao teste.",
  },
  "as03-poder-geral-papinho-sedutor": {
    skills: ["Diplomacia", "Enganação"],
    cost: 1,
    bonus: 5,
    trigger: "O teste usa Presença para seduzir alguém.",
  },
  "as03-poder-paranormal-conhecimento-de-direcao-precognitiva": {
    skills: ["Percepção", "Sobrevivência"],
    cost: 0,
    bonus: 5,
    trigger: "O teste serve para se localizar ou se orientar.",
  },
  "as05-habilidade-de-trilha-caligrafia-eficiente": {
    skills: ["Ocultismo"],
    cost: 0,
    bonus: 5,
    trigger: "O teste identifica um ritual.",
  },
  "as05-poder-paranormal-paralinguistica-ampliada": {
    skills: ["Ocultismo"],
    cost: 0,
    bonus: 5,
    trigger: "O teste extrai informações de uma linguagem do Outro Lado.",
  },
  "as05-habilidade-de-trilha-decifrar-a-distancia": {
    skills: ["Ocultismo"],
    cost: 0,
    bonus: 5,
    trigger: "O teste extrai informações de uma linguagem do Outro Lado.",
  },
};
export function sceneTest(item: Item, agent: Agent) {
  const id = item.catalogId || item.id;
  if (!item.quantity || (item.nex || 0) > agent.nex || item.equipped === false)
    return;
  const rule: SceneTest | undefined =
    id === "as02-poder-geral-palpite-confiante"
      ? {
          skills: Object.keys(skillAttributes).filter((s) =>
            ["INT", "PRE"].includes(skillAttributes[s]),
          ),
          cost: 1,
          bonus: "INT" as const,
          trigger:
            "Escolha um teste de perícia baseado em Intelecto ou Presença.",
        }
      : tests[id];
  if (!rule) return;
  const affinity =
    item.attuned &&
    agent.nex >= 50 &&
    (id.endsWith("precognitiva") || id.endsWith("paralinguistica-ampliada"));
  return {
    ...rule,
    bonus:
      rule.bonus === "INT"
        ? effectiveAttributes(agent).INT
        : affinity
          ? 10
          : rule.bonus,
  };
}

export function resolveSheetRule(
  agent: Agent,
  resource: Resource,
  amount: number,
  condition: string,
): Partial<Agent> {
  if (
    !Number.isInteger(amount) ||
    Math.abs(amount) > 10000 ||
    !["pv", "pe", "pd", "san"].includes(resource)
  )
    throw Error("Informe um valor válido.");
  if (condition && !conditionByName.has(condition))
    throw Error("Escolha uma condição da lista.");
  if (!amount && (!condition || agent.conditions.includes(condition)))
    throw Error("Escolha um efeito que altere a ficha.");
  const patch: Partial<Agent> = {};
  if (amount)
    patch.resources = {
      ...agent.resources,
      [resource]: Math.max(
        0,
        Math.min(maximums(agent)[resource], agent.resources[resource] + amount),
      ),
    };
  if (condition && !agent.conditions.includes(condition))
    patch.conditions = [...agent.conditions, condition];
  return patch;
}
