import { skillAttributes } from "./rules";
import type { Threat } from "./threats";
import type { CombatCommand } from "./combat-actions";

export type CreaturePower = { name: string; timing: string; text: string };
const actionHeader =
  /^(PADRÃO|MOVIMENTO|LIVRE|COMPLETA|REAÇÃO|PASSIVA|FRAQUEZA|SUSTENTADA|RODADA COMPLETA)(?:\s*[—–:-]\s*|\s{2,})(.+)$/iu;
const statHeader =
  /^(SENTIDOS?|PERCEPÇÃO|INICIATIVA|DEFESA|FORTITUDE|REFLEXOS|VONTADE|PONTOS DE VIDA|PV|IMUNIDADES?|RESISTÊNCIAS?|VULNERABILIDADES?|ATRIBUTOS|PERÍCIAS|DESLOCAMENTO|ESCALADA|AGI|FOR|INT|PRE|VIG|AÇÕES|VD|TESTE|DANO)(?:\s|:|$)/u;

// Imported sheets store abilities as paragraphs. Keep the original rule and never
// infer damage, targets or a saving throw merely from a die mentioned in prose.
export function creaturePowers(threat: Threat): CreaturePower[] {
  const lines = threat.details.split(/\r?\n/).map((s) => s.trim());
  const result: CreaturePower[] = [];
  let current: CreaturePower | undefined,
    statBlock = false,
    afterStats = false;
  function end() {
    if (current && (current.text.trim() || current.timing === "Presença"))
      result.push({ ...current, text: current.text.trim() });
    current = undefined;
  }
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line || line === lines[i + 1]) continue;
    if (line.toUpperCase() === threat.name.toUpperCase()) {
      end();
      continue;
    }
    if (/^ENIGMA DE MEDO$/iu.test(line)) {
      end();
      current = { name: "Enigma de Medo", timing: "Enigma", text: "" };
      continue;
    }
    if (/^CAPÍTULO\s+\d+|^As ações especiais,/i.test(line)) {
      end();
      continue;
    }
    if (/^ATOS DE CRUELDADE$/iu.test(line)) {
      end();
      current = { name:"Atos de Crueldade", timing:"Habilidade", text:"" };
      continue;
    }
    const action = actionHeader.exec(line);
    if (action) {
      end();
      afterStats = true;
      if (!/^AGREDIR\b/i.test(action[2]))
        current = { name: action[2], timing: action[1], text: "" };
      continue;
    }
    if (
      /^PRESENÇA PERTURBADORA(?:\s*$|\s*[:·•|–—]|\s+(?:DT|Vontade)\b)/iu.test(
        line,
      )
    ) {
      end();
      statBlock = true;
      current = {
        name: "Presença perturbadora",
        timing: "Presença",
        text: line.replace(/^Presença Perturbadora/iu, "").trim(),
      };
      continue;
    }
    if (
      current?.timing === "Presença" &&
      /^Vontade\s*[:(]?\s*DT/iu.test(line)
    ) {
      current.text += " " + line.split(/\s{2,}SENTIDOS\b/u)[0];
      continue;
    }
    if (
      current &&
      /^(?:Reflexos|Fortitude|Vontade)\s*\(?DT\s*\d+/iu.test(line)
    ) {
      current.text += " " + line;
      continue;
    }
    if (
      /^(?:SANGUE|MORTE|CONHECIMENTO|ENERGIA|MEDO|REALIDADE)$/u.test(line) ||
      /^CRIATURA\s*[·•]/u.test(line)
    ) {
      end();
      continue;
    }
    if (statHeader.test(line) && !/^VULNERABILIDADE A /u.test(line)) {
      end();
      statBlock = true;
      if (/^DESLOCAMENTO|^AÇÕES/u.test(line)) afterStats = true;
      continue;
    }
    if (/^\d+$/.test(line)) continue;
    // Custom sheets use "HEADING: prose". Printed sheets also use standalone
    // uppercase headings, or place the first sentence directly after the title.
    const titled = /^([\p{Lu}][\p{Lu}\d\sÀ-Ÿ()—-]{2,85}):\s*(.+)$/u.exec(line);
    const inline =
      /^([\p{Lu}][\p{Lu} ’'-]{2,78}?)\s+((?:[\p{Lu}][\p{Ll}]|[AOÉ] [\p{Ll}]).*)$/u.exec(
        line,
      );
    const heading = /^[\p{Lu}\d][\p{Lu}\d \-’'()]{2,85}$/u.test(line);
    const quoted = lines[i + 1]?.match(
      /^[‘’“"'«](padrão|movimento|livre|completa|reação)[’”"'»]/iu,
    );
    if (
      (statBlock || titled || quoted) &&
      (afterStats || titled || quoted) &&
      (titled || inline || heading) &&
      !/corpo a corpo|distância|^NEX\b|^DT\b|^PERCEPÇÃO|^ENORME\b/iu.test(
        line,
      ) &&
      !Object.keys(skillAttributes).some((k) => k.toUpperCase() === line)
    ) {
      end();
      current = {
        name: titled?.[1] || inline?.[1] || line,
        timing: quoted?.[1] || "Habilidade",
        text:
          titled?.[2] ||
          inline?.[2] ||
          (quoted ? lines[i + 1].slice(quoted[0].length).trim() : ""),
      };
      if (quoted) i++;
      continue;
    }
    if (current)
      current.text +=
        (current.text ? " " : "") + line.split(/\s{2,}SENTIDOS\b/u)[0];
  }
  end();
  return result;
}
const normalized = (text: string) =>
  text.replace(/(\d+)O(?=\s*[+\-]|\b)/g, "$1d20").replace(/[−–]/g, "-");
export function creatureTests(threat: Threat): Record<string, string> {
  const tests = { ...threat.tests };
  if (threat.initiative) tests.Iniciativa = threat.initiative;
  const text = normalized(threat.details),
    pool = "(-?\\d+d20(?:\\s*[+-]\\s*\\d+)?)";
  const skills = Object.keys(skillAttributes);
  // Inline labels and column-oriented stat blocks use different reading orders.
  for (const skill of skills) {
    const found = new RegExp("\\b" + skill + "[ \\t:|]*" + pool, "iu").exec(
      text,
    );
    if (found && !isPool(tests[skill] || ""))
      tests[skill] = found[1].replace(/\s/g, "");
  }
  const names = skills.join("|");
  const block = new RegExp(
    "PERÍCIAS\\s+(?:PERÍCIAS\\s+)?((?:(?:" + names + ")\\s+)+)",
    "iu",
  ).exec(text);
  if (block) {
    const labels = block[1].trim().split(/\s+/);
    const remaining = text.slice(block.index + block[0].length);
    const rows = remaining
      .split(/\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const values: string[] = [];
    for (const row of rows) {
      if (!/^(?:[-\d]|[‘’'])/.test(row)) break;
      const formulas = row.match(/-?\d+d20(?:[ \t]*[+-][ \t]*\d+)?/gi) || [];
      values.push(...formulas);
      if (values.length >= labels.length) break;
    }
    if (values.length === labels.length)
      labels.forEach((label, i) => {
        const skill = skills.find(
          (s) => s.toUpperCase() === label.toUpperCase(),
        );
        if (skill && !isPool(tests[skill] || "")) tests[skill] = values[i];
      });
  }
  const senses = new RegExp(
    "PERCEPÇÃO\\s+INICIATIVA\\s+" + pool + "\\s+" + pool,
    "iu",
  ).exec(text);
  if (senses && !tests.Percepção) tests.Percepção = senses[1];
  return tests;
}
export function isPool(s: string) {
  return /^[-−–]?\d+d20(?:[+-]\d+)?$/i.test(normalized(s).replace(/\s/g, ""));
}
export function creatureDice(
  expression: string,
  damage = false,
): Partial<CombatCommand> {
  const s = normalized(expression).trim().replace(/\s/g, "");
  return damage
    ? { damageDice: s }
    : {
        attackDice: s.replace(/^-/, ""),
        attackMode: s.startsWith("-") ? "lowest" : "highest",
      };
}
export function powerDice(text: string) {
  return [
    ...new Set(
      normalized(text).match(/\b\d+d\d+(?:\s*[+-]\s*\d+(?:d\d+)?)*(?!\w)/gi) ||
        [],
    ),
  ].map((s) => s.replace(/\s/g, ""));
}

export function powerResistances(text: string) {
  const matches = new Map<
    string,
    { save: "Reflexos" | "Fortitude" | "Vontade"; dc: number }
  >();
  for (const match of text.matchAll(
    /(Reflexos|Fortitude|Vontade|Ref|Fort|Von)\.?\s*\(?\s*DT\s*(\d{1,3})\b(?!\s*[+−-]\s*\d)/gi,
  )) {
    const save = (
      {
        ref: "Reflexos", fort: "Fortitude", von: "Vontade",
        reflexos: "Reflexos",
        fortitude: "Fortitude",
        vontade: "Vontade",
      } as const
    )[match[1].toLowerCase() as "reflexos" | "fortitude" | "vontade"];
    matches.set(save + match[2], { save, dc: Number(match[2]) });
  }
  return [...matches.values()];
}

// Corpo Tentacular, na ficha de O Terminal.
export function failsCreatureTest(threatId: string | undefined, skill: string) {
  return threatId === "07-o-terminal" && skill === "Reflexos";
}
