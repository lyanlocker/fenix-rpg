"use client";
import { replaceInventoryItem } from "@/lib/agent-patch";
import { powerRule } from "@/lib/power-rules";
import ItemArtwork from "./item-artwork";
import RuleDetails from "./rule-details";
import { motion } from "motion/react";
import { useExperience } from "./experience";
import ResourceStrip from "./resource-strip";
import RollReveal from "./roll-reveal";
import { combatItem, combatSkillAttribute } from "@/lib/combat-metadata";
import dynamic from "next/dynamic";
import { faceWhisper } from "@/lib/face-whispers";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Dices,
  Plus,
  Pencil,
  Trash2,
  Download,
  History,
  Copy,
  X,
  Sparkles,
  ArrowLeftRight,
} from "lucide-react";
import { useGame } from "./game-shell";
import {
  attributes,
  skillAttributes,
  skillBonus,
  carryingCapacity,
  carriedSpaces,
  inventorySpaces,
  accessoryType,
  activeAccessories,
  agentDefense,
  maximums,
  maximumFormula,
  resourceKeys,
  resourceLabels,
  type Agent,
  type Item,
  type Resource,
} from "@/lib/rules";
import {
  activeConditions,
  conditionDicePenalty,
  helpless,
  conditionDefensePenalty,
} from "@/lib/conditions";
import { weaponType } from "@/lib/weapon-modifications";
import { attributeForAttack } from "@/lib/power-effects";
import { fearAttributes, fearLoss } from "@/lib/fear";
import { attributeNames } from "@/lib/creation";
import type { Roll } from "@/lib/model";
import { Modal, download } from "./ui";
import AgentEditor from "./agent-editor";
import ItemForm from "./item-form";
import { passiveChoices, alignDailyStage, categoryDiscount, garmentLimit, matchesPower, protectionStats, protectionType, wearProtection } from "@/lib/sheet-passives";
import { supplementResistances } from "@/lib/sheet-passives";
import { ammoPowerId, isAmmoPack, prepareAmmo } from "@/lib/secret-inventory";
import { electricInstrument, instrumentPower, transformInstrument } from "@/lib/secret-inventory";
import { sceneRecoveries, sceneTest } from "@/lib/secret-scene";
import { bookCatalog, markForRitual, ritualMark, setMarkUsed, sheetInventory } from "@/lib/books";
import { normalize } from "@/lib/catalog";
import ElementFilter from "./element-filter";
import { catalogElement, matchesElement } from "@/lib/catalog-elements";
import { CatalogPicker } from "./library";
import {masterApi} from "@/lib/master-client";
import SheetRuleResolution from "./sheet-rule-resolution";
import ConditionManager from "./condition-manager";
import CursePicker from "./curse-picker";
import WeaponModificationPicker from "./weapon-modification-picker";
import { effectiveCategory, toEnhancement } from "@/lib/curses";
import {
  hasWeaponModification,
  toWeaponModification,
  weaponAttackBonus,
  weaponCritical,
  weaponDamage,
  weaponRange,
  weaponSpaces,
  type WeaponModification,
} from "@/lib/weapon-modifications";
import { canAccessAgent } from "@/lib/access";
import {
  alternateAgent,
  alternateIsApproved,
  faceFromAgent,
  validateAlternateFace,
  isAllowedAtNex,
} from "@/lib/alternate";
import CharacterOverview from "./character-overview";
import DiceRoller from "./dice-roller";
import InfectionBar from "./infection-bar";
import {
  rpc,
  loadSharedAgent,
  getShareCredentials,
  inactiveInfection,
  createSharedAgentSync,
  publishSharedAgent,
  updateSharedInfection,
  type InfectionStatus,
} from "@/lib/share";
import { startVisiblePolling } from "@/lib/polling";
import { useAct } from "./act-session";
import { ReputationMeter } from "./act-board";
import { signed, standing } from "@/lib/act-two";
import { giftDefinition, giftSceneUse, giftUses } from "@/lib/jianghu-gifts";
import {
  RelationsPanel,
  ReputationPanel,
  useCampaignBonds,
} from "./campaign-bonds";
const sections = [
  "Resumo",
  "Armas",
  "Perícias",
  "Poderes",
  "Rituais",
  "Inventário",
  "Descrição",
];
export default function CharacterSheet({ id }: { id: string }) {
  const { reduced, duration, level } = useExperience();
  const [faceTransition, setFaceTransition] = useState(0);
  const mutations = useRef({ version: 0, active: 0 });
  const game = useGame(),
    stored = game.state.agents.find((x) => x.id === id);
  const act = useAct(),
    ownReputation = act.board?.members.find((m) => m.id === id);
  const giftRequest = useRef("");
  const [otherFace, setOtherFace] = useState(false),
    [section, setSection] = useState("Resumo"),
    [sectionSearch, setSectionSearch] = useState<Record<string, string>>({}),
    [sectionElements, setSectionElements] = useState<Record<string,string>>({}),
    [editing, setEditing] = useState(false),
    [item, setItem] = useState<Item | null>(null),
    [itemOriginal, setItemOriginal] = useState<Item | undefined>(undefined),
    [catalog, setCatalog] = useState<Item["kind"] | "Proteção" | null>(null),
    [result, setResult] = useState<Roll | null>(null),
    [history, setHistory] = useState(false),
    [busy, setBusy] = useState(false),
    [q, setQ] = useState(""),
    [adjust, setAdjust] = useState<Resource | null>(null),
    [delta, setDelta] = useState(-1),
    [note, setNote] = useState<string | null>(null),
    [useItem, setUseItem] = useState<Item | null>(null),
    [curseTarget, setCurseTarget] = useState<Item | null>(null),
    [modificationTarget, setModificationTarget] = useState<Item | null>(null),
    [publishedAccess, setPublishedAccess] = useState<{
      id: string;
      token: string;
    } | null>(null),
    [infection, setInfection] = useState<InfectionStatus>(inactiveInfection),
    [sharedError, setSharedError] = useState("");
  const sharedToken =
    game.access.shareToken ||
    (publishedAccess?.id === id ? publishedAccess.token : null) ||
    getShareCredentials(id)?.masterToken ||
    null;
  const campaign = game.state.campaigns.find(
      (entry) => entry.id === stored?.campaign_id,
    ),
    faceAvailable = !!stored && alternateIsApproved(stored, campaign),
    a = stored && otherFace && faceAvailable ? alternateAgent(stored) : stored,
    infectionFace = a?.nex === 35;
  const bonds = useCampaignBonds(id, sharedToken, stored?.campaign_id);
  useEffect(() => {
    if (!game.access.ready) return;
    const token = sharedToken;
    setSharedError("");
    if (!token) {
      setInfection(inactiveInfection);
      return;
    }

    let active = true;
    let sync = createSharedAgentSync(id, token);
    async function refresh() {
      if (mutations.current.active) return true;
      const version = mutations.current.version;
      try {
        const shared = await sync();
        if (!active) return false;
        if (mutations.current.active || mutations.current.version !== version) {
          sync = createSharedAgentSync(id, token as string);
          return true;
        }
        if (shared?.agent || shared?.rolls?.length)
          game.mergeSharedAgent(shared.agent || null, shared.rolls || []);
        if (shared?.infection) setInfection(shared.infection);
        setSharedError("");
        return shared !== null;
      } catch (reason) {
        if (active) setSharedError((reason as Error).message);
        throw reason;
      }
    }
    function combatMutation(event: Event) {
      mutations.current.version++;
      mutations.current.active += (event as CustomEvent<boolean>).detail
        ? 1
        : -1;
      mutations.current.active = Math.max(0, mutations.current.active);
      if (!(event as CustomEvent<boolean>).detail) {
        sync = createSharedAgentSync(id, token as string);
        void refresh().catch(() => {});
      }
    }
    window.addEventListener("fenix:combat-mutation", combatMutation);
    const stop = startVisiblePolling(refresh, 5000, 15000);
    return () => {
      active = false;
      window.removeEventListener("fenix:combat-mutation", combatMutation);
      stop();
    };
  }, [
    game.access.ready,
    game.access.shareToken,
    game.mergeSharedAgent,
    id,
    sharedToken,
  ]);
  if (!game.ready || !game.access.ready)
    return <div className="page">Carregando ficha…</div>;
  if (!canAccessAgent(game.access, id))
    return (
      <div className="page">
        <h1>Acesso bloqueado</h1>
        <p>Este link de jogador não autoriza o acesso a esta ficha.</p>
        {game.access.agentId && (
          <Link href={game.accessHref(`/agentes/${game.access.agentId}`)}>
            Abrir minha ficha
          </Link>
        )}
      </div>
    );
  if (!a && (game.access.shareToken || sharedToken))
    return (
      <div className="page">
        <h1>
          {sharedError
            ? "Não foi possível abrir a ficha compartilhada"
            : "Carregando ficha compartilhada…"}
        </h1>
        {sharedError && <p>{sharedError}</p>}
      </div>
    );
  if (!a)
    return (
      <div className="page">
        <h1>Link de jogador antigo ou incompleto</h1>
        <p>Peça ao mestre para clicar novamente em “Link do jogador”.</p>
        <Link href={game.accessHref("/")}>Agentes</Link>
      </div>
    );
  const agent = a,
    max = maximums(a),
    encounter = game.state.encounters.find(
      (e) =>
        e.started &&
        e.campaign_id === a.campaign_id &&
        e.participants.some((p) => p.agentId === id),
    ),
    participant = encounter?.participants.find((p) => p.agentId === id),
    loss = game.access.isPlayer
      ? game.sheetFear?.id === id
        ? game.sheetFear.loss
        : 0
      : fearLoss(encounter?.combat?.effects, participant?.id),
    effective = fearAttributes(a, loss),
    conditions = activeConditions(
      a.conditions,
      game.access.isPlayer
        ? game.sheetFear?.id === id
          ? game.sheetFear.conditions
          : undefined
        : participant?.conditions,
    ),
    kind: Item["kind"] =
      section === "Armas"
        ? "Arma"
        : section === "Poderes"
          ? "Poder"
          : section === "Rituais"
            ? "Ritual"
            : "Item";
  async function run(fn: () => Promise<unknown>) {
    if (mutations.current.active) return;
    mutations.current.version++;
    mutations.current.active++;
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      game.setNotice((e as Error).message);
    } finally {
      mutations.current.active--;
      mutations.current.version++;
      setBusy(false);
    }
  }
  async function roll(label: string, attr: number, bonus = 0, expression = "") {
    await run(async () =>
      setResult(
        await game.roll(
          agent,
          label,
          attr,
          bonus,
          expression,
          false,
          null,
          game.access.shareToken || undefined,
        ),
      ),
    );
  }
  function toggleFace() {
    if (!faceAvailable || busy || mutations.current.active) return;
    setOtherFace((current) => !current);
    setFaceTransition((current) => current + 1);
    setSection("Resumo");
    setResult(null);
  }
  function test(s: string, bonus = 0, label = s, weapon?: Item) {
    if (s === "Reflexos" && helpless(conditions)) {
      game.setNotice("Falha automática em Reflexos pela condição Indefeso.");
      return;
    }
    const attribute = weapon
      ? attributeForAttack(agent, weapon)
      : combatSkillAttribute(agent, s);
    const attack = weapon
      ? weaponType(weapon) === "Corpo a corpo"
        ? "melee"
        : "ranged"
      : undefined;
    void roll(
      label,
      effective[attribute] -
        conditionDicePenalty(conditions, { attribute, skill: s, attack }),
      skillBonus(agent, s).total + bonus,
    );
  }
  async function save(p: Partial<Agent>, original = agent) {
    mutations.current.version++;
    mutations.current.active++;
    try {
      if (p.inventory && !p.resources) {
        const capped = maximums({...agent,...p});
        if (agent.resources.san > capped.san || agent.resources.pv > capped.pv || agent.resources.pe > capped.pe || agent.resources.pd > capped.pd)
          p = {...p, resources:{...agent.resources, san:Math.min(agent.resources.san,capped.san), pv:Math.min(agent.resources.pv,capped.pv), pe:Math.min(agent.resources.pe,capped.pe), pd:Math.min(agent.resources.pd,capped.pd)}};
      }
      const updated =
        otherFace && faceAvailable && stored?.alternate
          ? {
              ...stored,
              alternate: {
                ...stored.alternate,
                face: faceFromAgent({ ...agent, ...p, nex: 35 }),
              },
            }
          : { ...original, ...p };
      if (otherFace && faceAvailable && updated.alternate)
        validateAlternateFace(updated.alternate.face);
      const saved = await game.syncSharedAgent(
        updated,
        original,
        game.access.shareToken || undefined,
      );
      await game.save("agents", saved);
    } finally {
      mutations.current.active--;
      mutations.current.version++;
    }
  }
  async function changeResource(key: Resource, change: number) {
    if (!Number.isInteger(change) || Math.abs(change) > 10000)
      throw Error("Informe uma alteração inteira entre -10000 e 10000.");
    if (otherFace && faceAvailable) {
      await save({
        resources: {
          ...agent.resources,
          [key]: Math.max(
            0,
            Math.min(maximums(agent)[key], agent.resources[key] + change),
          ),
        },
      });
    } else {
      await game.adjustResource(
        agent,
        key,
        change,
        game.access.shareToken || undefined,
      );
    }
  }
  function changeInfection(delta: -1 | 1) {
    void run(async () => {
      const token = game.access.shareToken || sharedToken;
      if (!token)
        throw Error(
          "Abra a ficha pelo link compartilhado para ajustar a Infecção.",
        );
      setInfection(
        await updateSharedInfection(agent.id, token, "adjust", delta),
      );
    });
  }
  function removeItem(itemId: string) {
    void run(() =>
      save({
        inventory: agent.inventory.filter((entry) => entry.id !== itemId),
      }),
    );
  }
  async function copyPlayerLink() {
    await run(async () => {
      const credentials = await publishSharedAgent(stored || agent);
      setPublishedAccess({ id: agent.id, token: credentials.masterToken });
      const url = new URL(window.location.origin + `/agentes/${agent.id}`);
      url.searchParams.set("mode", "player");
      url.searchParams.set("agent", agent.id);
      const playerToken=game.role==="guest" ? (await masterApi<{token:string}>({action:"share",id:agent.id})).token : credentials.playerToken;
      url.searchParams.set("share", playerToken);
      await navigator.clipboard.writeText(url.toString());
      game.setNotice(
        "Ficha publicada e link do jogador copiado. Alterações e rolagens serão sincronizadas.",
      );
    });
  }
  function openItem(value: Item) {
    setItemOriginal(agent.inventory.find((entry) => entry.id === value.id));
    setItem(value);
  }
  function add() {
    openItem({
      id: crypto.randomUUID(),
      name: "",
      kind,
      quantity: 1,
      spaces: kind === "Arma" || kind === "Item" ? 1 : 0,
      category: kind === "Arma" ? "0" : undefined,
      damage: "",
      notes: "",
    });
  }
  function addAccessory(type: "Vestimenta" | "Utensílio") {
    openItem({
      id: crypto.randomUUID(),
      name: type,
      kind: "Item",
      accessoryType: type,
      equipped:
        type !== "Vestimenta" ||
        activeAccessories(agent).filter(
          (i) => accessoryType(i) === "Vestimenta",
        ).length < garmentLimit(agent),
      quantity: 1,
      spaces: 1,
      damage: "",
      notes: "",
      category: "I",
      accessoryBonus: 2,
    });
  }
  const selectedElement = sectionElements[section] || "";
  const itemQuery = sectionSearch[section] || "";
  const items = sheetInventory(a).filter((i) =>
    section === "Inventário"
      ? i.kind === "Item" && i.subtype !== "Maldição"
      : section === "Armas"
        ? i.kind === "Arma" || !!accessoryType(i) || !!protectionType(i)
        : i.kind === kind,
  ).map(combatItem).filter(i => matchesElement(i, selectedElement) && normalize(i.name).includes(normalize(itemQuery.trim())));
  return (
    <div
      className={`page sheet ${loss ? "fear-marked" : ""} ${otherFace && faceAvailable ? "alternate-face" : ""}`}
    >
      {loss > 0 && <div className="fear-sheet-status" role="status"><img src="/art/simbolo-medo.webp" alt="" />
        <div><strong>Dado do Medo · −{loss}</strong><small>Todos os atributos até a fuga ou o fim do combate.</small></div></div>}
      <DiceRoller
        busy={busy}
        onRoll={(expression) => roll("Dados livres", 1, 0, expression)}
      />
      <Link className="back" href={game.accessHref("/")}>
        <ArrowLeft size={16} />
        Agentes
      </Link>
      <div className="sheet-heading">
        <div>
          <p className="eyebrow">FICHA DE PERSONAGEM</p>
          <h1>{a.name}</h1>
          <p>
            {a.origin || "Origem não informada"} · {a.className}
            {a.track && " / " + a.track} ·{" "}
            {a.className === "Sobrevivente"
              ? `Estágio ${a.stage}`
              : `NEX ${a.nex}%`}
          </p>
        </div>
        <div className="actions">
          {!game.access.isPlayer && (
            <button onClick={() => void copyPlayerLink()}>
              <Copy size={16} />
              Link do jogador
            </button>
          )}
          <button
            onClick={() =>
              download(a.name + ".json", { version: 1, agent: stored || a })
            }
          >
            <Download size={16} />
            Exportar
          </button>
          <button onClick={() => setEditing(true)}>
            <Pencil size={16} />
            Editar ficha
          </button>
          <button onClick={() => setHistory(true)}>
            <History size={16} />
            Histórico
          </button>
        </div>
      </div>
      <div className="session-dock">
        <ResourceStrip
          key={otherFace && faceAvailable ? "alternate" : "main"}
          agent={a}
          maximums={max}
          busy={busy}
          onChange={(key, change) =>
            void run(() => changeResource(key, change))
          }
          onAdjust={(key) => {
            setAdjust(key);
            setDelta(-1);
          }}
        />
        <div className="session-shortcuts">
          <span>
            <Sparkles size={14} />
            {otherFace && faceAvailable
              ? "FACE NEX 35 ATIVA"
              : "DOSSIÊ ORIGINAL"}
          </span>
          <div className="actions">
            <button disabled={busy} onClick={() => test("Iniciativa")}>
              <Dices size={14} />
              Iniciativa
            </button>
            {faceAvailable && (
              <button
                disabled={busy}
                className="face-switch"
                aria-pressed={otherFace}
                onClick={toggleFace}
              >
                <ArrowLeftRight size={14} />
                {otherFace ? "Voltar à face original" : "Assumir face NEX 35"}
              </button>
            )}
          </div>
        </div>
      </div>
      <div
        className={`sheet-layout ${section === "Resumo" ? "overview-mode" : "sheet-workspace"}`}
      >
        {section !== "Resumo" && (
          <aside className="sheet-aside">
            <section className="panel">
              <h2>Atributos</h2>

              <div className="attribute-dice">
                {attributes.map((k) => (
                  <button
                    key={k}
                    disabled={busy}
                    aria-label={"Rolar " + attributeNames[k]}
                    onClick={() => void roll(attributeNames[k], effective[k]-conditionDicePenalty(conditions,{attribute:k}))}
                  >
                    <span>{k}</span>
                    <strong>{effective[k]}</strong>
                    <Dices size={15} />
                  </button>
                ))}
              </div>
            </section>
            <section className="panel">
              <h2>Defesas e condições</h2>
              {infectionFace && infection.enabled && (
                <InfectionBar
                  infection={infection}
                  busy={busy || !sharedToken}
                  onAdjust={changeInfection}
                />
              )}
              <div className="defenses">
                <div>
                  Defesa
                  <strong>{(agentDefense(a)-conditionDefensePenalty(conditions))}</strong>
                </div>
                <div>
                  Esquiva
                  <strong>
                    {(agentDefense(a)-conditionDefensePenalty(conditions)) + skillBonus(a, "Reflexos").total}
                  </strong>
                </div>
                <div>
                  Bloqueio<strong>{skillBonus(a, "Fortitude").total}</strong>
                </div>
              </div>
              {protectionStats(a).rd > 0 && (
                <p className="hint">
                  Proteção equipada · RD {protectionStats(a).rd} contra
                  balístico, corte, impacto e perfuração. Considere a
                  resistência ao confirmar o dano.
                </p>
              )}
              {supplementResistances(a).map(r => <p className="hint" key={r.source+r.label}>{r.source} · RD {r.amount} {r.label}</p>)}
              <ConditionManager
                conditions={a.conditions}
                onChange={(conditions) => save({ conditions })}
              />
              <details className="resource-calculation">
                <summary>Como os máximos são calculados</summary>
                {resourceKeys(a).map((key) => (
                  <p key={key}>
                    <strong>
                      {resourceLabels[key]} {max[key]}
                    </strong>
                    <small>{maximumFormula(a, key)}</small>
                  </p>
                ))}
              </details>
            </section>
          </aside>
        )}
        <div className="sheet-main">
          <nav className="sheet-tabs" aria-label="Seções do personagem">
            {sections.map((s) => (
              <button
                key={s}
                aria-pressed={section === s}
                onClick={() => setSection(s)}
              >
                {s}
              </button>
            ))}
          </nav>
          <motion.div
            key={`${section}-${otherFace && faceAvailable}`}
            initial={{ opacity: reduced ? 1 : 0, y: reduced ? 0 : 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration }}
          >
            {section === "Resumo" ? (
              <CharacterOverview
                fear={loss}
                agent={a}
                maximums={max}
                busy={busy}
                onAttribute={(key) =>
                  void roll(attributeNames[key], effective[key]-conditionDicePenalty(conditions,{attribute:key}))
                }
                onSkill={(name) => test(name)}
                onPortrait={(portrait) => save({ portrait })}
                infection={infectionFace ? infection : undefined}
                infectionBusy={busy || !sharedToken}
                onInfectionAdjust={changeInfection}
                onDoubleClickFace={faceAvailable ? toggleFace : undefined}
                reputation={
                  ownReputation ? (
                    <section className="reputation-panel">
                      <h3>Reputação</h3>
                      <strong>
                        {signed(ownReputation.value)} / 100
                      </strong> · {standing(ownReputation.value)}
                      <ReputationMeter value={ownReputation.value} />
                      <Link
                        href={game.accessHref(
                          game.access.isPlayer
                            ? "/campanhas"
                            : "/campanhas?ato=" + stored?.campaign_id,
                        )}
                      >
                        Ver equipe
                      </Link>
                    </section>
                  ) : (
                    <ReputationPanel
                      {...bonds}
                      master={!game.access.isPlayer}
                    />
                  )
                }
              />
            ) : section === "Perícias" ? (
              <section className="panel">
                <div className="section-title">
                  <h2>Perícias</h2>
                  <input
                    aria-label="Buscar perícia"
                    placeholder="Buscar perícia…"
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                  />
                </div>
                <p className="hint">
                  O teste soma treinamento, ajuste de poder e bônus de
                  acessórios ativos.
                </p>
                <div className="skill-table">
                  {Object.entries(skillAttributes)
                    .filter(([s]) => normalize(s).includes(normalize(q.trim())))
                    .map(([s]) => (
                      <button
                        key={s}
                        disabled={busy}
                        aria-label={`Rolar ${s}, bônus total ${skillBonus(a, s).total}`}
                        title={`Treinamento +${skillBonus(a, s).training}; poder ${skillBonus(a, s).adjustment >= 0 ? "+" : ""}${skillBonus(a, s).adjustment}${skillBonus(
                          a,
                          s,
                        )
                          .sources.map(
                            (source) =>
                              `; ${source.name} ${source.bonus >= 0 ? "+" : ""}${source.bonus}`,
                          )
                          .join("")}`}
                        onClick={() => test(s)}
                      >
                        <span>{s}</span>
                        <small>
                          {combatSkillAttribute(a, s)}{" "}
                          {effective[combatSkillAttribute(a, s)]-conditionDicePenalty(conditions,{attribute:combatSkillAttribute(a,s),skill:s})}
                        </small>
                        <b>
                          {skillBonus(a, s).total >= 0 ? "+" : ""}
                          {skillBonus(a, s).total}
                        </b>
                        <Dices size={17} />
                      </button>
                    ))}
                </div>
              </section>
            ) : section === "Descrição" ? (
              <section className="panel">
                {a.campaign_id && (
                  <RelationsPanel {...bonds} master={!game.access.isPlayer} />
                )}
                <h2>História e anotações</h2>
                <textarea
                  aria-label="História e anotações"
                  rows={14}
                  value={note ?? a.notes}
                  onChange={(e) => setNote(e.target.value)}
                />
                <button
                  disabled={busy || note === null}
                  className="primary"
                  onClick={() =>
                    void run(async () => {
                      await save({ notes: note ?? a.notes });
                      setNote(null);
                    })
                  }
                >
                  Salvar anotações
                </button>
              </section>
            ) : (
              <section className="panel">
                <div className="section-title">
                  <h2>{section}</h2>
                  <div className="actions">
                    <button onClick={() => setCatalog(kind)}>Biblioteca</button>
                    <button onClick={add}>
                      <Plus size={16} />
                      Adicionar
                    </button>
                  </div>
                </div>
                <div className="catalog-filters sheet-query">
                  <label>
                    Buscar por nome
                    <input
                      type="search"
                      value={itemQuery}
                      placeholder={`Buscar em ${section.toLocaleLowerCase()}…`}
                      onChange={(event) =>
                        setSectionSearch((previous) => ({
                          ...previous,
                          [section]: event.target.value,
                        }))
                      }
                    />
                  </label>
                  <ElementFilter
                    value={selectedElement}
                    onChange={(value) =>
                      setSectionElements((previous) => ({
                        ...previous,
                        [section]: value,
                      }))
                    }
                  />
                </div>
                {section === "Armas" && (
                  <details className="sheet-tools">
                    <summary>Testes de combate</summary>
                    <div className="combat-tests">
                      {[
                        "Luta",
                        "Pontaria",
                        "Fortitude",
                        "Reflexos",
                        "Vontade",
                      ].map((s) => (
                        <button disabled={busy} key={s} onClick={() => test(s)}>
                          <Dices size={15} />
                          {s}
                        </button>
                      ))}
                    </div>
                  </details>
                )}
                {section === "Inventário" && (
                  <p className="help">
                    Espaços ocupados: <b>{inventorySpaces(a)}</b>. Capacidade:{" "}
                    <b>{carryingCapacity(a)}</b>
                    {effective.FOR !== a.attributes.FOR
                      ? " (inclui +1 de Força por Pujança ativa)"
                      : ""}
                    .
                    {inventorySpaces(a) > carryingCapacity(a)
                      ? " Sobrecarregado: penalidade de carga; confira com o mestre."
                      : ""}
                  </p>
                )}
                {section === "Armas" && (
                  <details className="sheet-tools">
                    <summary>Proteções, vestimentas e utensílios</summary>
                    <div className="accessory-toolbar">
                      <span>
                        Equipe uma armadura e um escudo para somar seus bônus à
                        Defesa.
                      </span>
                      <div className="actions">
                        <button onClick={() => setCatalog("Proteção")}>
                          + Proteção
                        </button>
                        <button onClick={() => addAccessory("Vestimenta")}>
                          + Vestimenta
                        </button>
                        <button onClick={() => addAccessory("Utensílio")}>
                          + Utensílio
                        </button>
                        <button onClick={() => setCatalog("Item")}>
                          Buscar na biblioteca
                        </button>
                      </div>
                    </div>
                  </details>
                )}
                {items.length === 0 ? (
                  <div className="empty">
                    <h3>
                      {itemQuery
                        ? "Nenhum registro com esse nome"
                        : selectedElement
                          ? "Nenhum registro de " +
                            selectedElement +
                            " nesta seção"
                          : section === "Armas"
                            ? "Nenhuma arma cadastrada"
                            : "Nenhum registro nesta seção"}
                    </h3>
                  </div>
                ) : (
                  items.map((i) => {
                    const effect = sceneTest(i, a);
                    const id = i.catalogId || i.id;
                    const mark = markForRitual(a, i);
                    const formula = weaponDamage(i) + (id === electricInstrument ? "+" + effective.PRE : "");
                    const damageParts = sharedToken ? formula.split(/\+(?=\d+d)/i) : [formula];
                    return (
                    <article
                      key={i.id}
                      className="sheet-item"
                      data-element={catalogElement(i)}
                    >
                      <div className="section-title">
                        <div className="entry-identity">
                          <ItemArtwork item={i} thumbnail />
                          <div>
                            <small className="entry-kind">
                              {[i.subtype || i.kind, catalogElement(i)]
                                .filter(Boolean)
                                .join(" · ")}
                            </small>
                            <h3>{i.name}</h3>
                            <p>
                              {protectionType(i)
                                ? `${i.equipped ? "Equipada" : "Guardada"} · ${carriedSpaces(a, i)} espaços · Categoria ${effectiveCategory(i, categoryDiscount(a, i))}`
                                : accessoryType(i)
                                  ? `${accessoryType(i)} · ${i.equipped === false ? "sem uso" : "em uso"} · ${i.accessorySkill ? i.accessorySkill + " +" + (i.accessoryBonus || 2) : /^as\d{2}-/.test(id) ? "efeito próprio" : "perícia a definir"} · Categoria ${effectiveCategory(i, categoryDiscount(a, i))}`
                                  : i.kind === "Arma"
                                    ? `${weaponDamage(i) || "Dano não definido"} · Crítico ${weaponCritical(i) || "—"} · ${weaponRange(i) || "Alcance não definido"} · ${weaponSpaces(i)} espaços · Categoria ${effectiveCategory(i, categoryDiscount(a, i))}`
                                    : i.kind === "Ritual"
                                      ? `${i.circle || 1}º círculo · ${i.element || "Elemento não definido"} · ${i.cost || 0} ${a.determination ? "PD" : "PE"}`
                                      : i.kind === "Item"
                                        ? `${i.quantity} un. · ${carriedSpaces(a, i)} espaços/un. · Categoria ${effectiveCategory(i, categoryDiscount(a, i))}`
                                        : `${i.kind} · ${i.quantity} un.`}
                            </p>
                          </div>
                        </div>
                        <div className="item-controls">
                          <button
                            disabled={busy}
                            aria-label={"Editar " + i.name}
                            onClick={() => openItem(i)}
                          >
                            <Pencil size={16} />
                          </button>
                          <button
                            disabled={
                              busy ||
                              !a.inventory.some((entry) => entry.id === i.id)
                            }
                            aria-label={"Remover " + i.name + " da ficha"}
                            title="Remover da ficha"
                            onClick={() => removeItem(i.id)}
                          >
                            <Trash2 size={16} /> Remover
                          </button>
                        </div>
                      </div>
                      {i.kind === "Arma" && (
                        <>
                          <div className="actions">
                            <button
                              className="primary"
                              disabled={busy}
                              onClick={() =>
                                test(
                                  i.attackSkill || "Luta",
                                  weaponAttackBonus(i),
                                  "Ataque · " + i.name,i,
                                )
                              }
                            >
                              <Dices size={16} />
                              Atacar · +
                              {skillBonus(a, i.attackSkill || "Luta").total +
                                weaponAttackBonus(i)}
                            </button>
                            {damageParts.map((formula,index,parts) => <button
                              key={index} disabled={busy || !formula}
                              onClick={() => void roll("Dano · " + i.name + (parts.length > 1 ? " · "+formula : ""),1,0,formula)}>
                              <Dices size={16} /> Rolar dano{parts.length > 1 ? " · "+formula : ""}
                            </button>)}
                            <button onClick={() => setCurseTarget(i)}>
                              Adicionar maldição
                            </button>
                            <button onClick={() => setModificationTarget(i)}>
                              Adicionar modificação
                            </button>
                          </div>
                          {!!i.enhancements?.length && (
                            <div className="weapon-curses">
                              <div className="curse-summary">
                                <strong>
                                  Maldições e modificações aplicadas
                                </strong>
                                <small>
                                  Categoria final{" "}
                                  {effectiveCategory(i, categoryDiscount(a, i))}
                                </small>
                              </div>
                              {i.enhancements.map((enhancement) => (
                                <article key={enhancement.id}>
                                  <div>
                                    <strong>{enhancement.name}</strong>
                                    <span>
                                      {[
                                        enhancement.subtype,
                                        enhancement.element,
                                        enhancement.source,
                                      ]
                                        .filter(Boolean)
                                        .join(" · ")}
                                    </span>
                                    <button
                                      disabled={busy}
                                      aria-label={`Remover ${enhancement.name} de ${i.name}`}
                                      onClick={() =>
                                        void run(() =>
                                          save({
                                            inventory: a.inventory.map(
                                              (entry) =>
                                                entry.id === i.id
                                                  ? {
                                                      ...entry,
                                                      enhancements: (
                                                        entry.enhancements || []
                                                      ).filter(
                                                        (value) =>
                                                          value.id !==
                                                          enhancement.id,
                                                      ),
                                                    }
                                                  : entry,
                                            ),
                                          }),
                                        )
                                      }
                                    >
                                      <X size={14} />
                                    </button>
                                  </div>
                                  <p>{enhancement.notes}</p>
                                </article>
                              ))}
                            </div>
                          )}
                        </>
                      )}
                      {protectionType(i) && (
                        <button
                          disabled={busy}
                          onClick={() =>
                            void run(() =>
                              save({
                                inventory: wearProtection(
                                  a.inventory,
                                  i.id,
                                  !i.equipped,
                                ),
                              }),
                            )
                          }
                        >
                          {i.equipped ? "Retirar" : "Equipar"} {i.name}
                        </button>
                      )}
                      {!!accessoryType(i) && (
                        <>
                          <div className="actions">
                            <button
                              disabled={busy}
                              onClick={() =>
                                void run(async () => {
                                  if (
                                    i.equipped === false &&
                                    accessoryType(i) === "Vestimenta" &&
                                    activeAccessories(a).filter(
                                      (entry) =>
                                        accessoryType(entry) === "Vestimenta",
                                    ).length >= garmentLimit(a)
                                  )
                                    throw Error(
                                      "Você atingiu o limite de vestimentas ativas. Retire uma antes.",
                                    );
                                  await save({
                                    inventory: a.inventory.map((entry) =>
                                      entry.id === i.id
                                        ? {
                                            ...entry,
                                            equipped: i.equipped === false,
                                          }
                                        : entry,
                                    ),
                                  });
                                })
                              }
                            >
                              {i.equipped === false
                                ? accessoryType(i) === "Vestimenta"
                                  ? "Vestir"
                                  : "Empunhar"
                                : "Desativar bônus"}
                            </button>
                            <button onClick={() => setCurseTarget(i)}>
                              Adicionar maldição
                            </button>
                          </div>
                          <p className="item-meta">
                            {i.accessorySkill
                              ? `${i.accessorySkill} +${i.accessoryBonus || 2}`
                              : /^as\d{2}-/.test(id) ? "Consulte o efeito do item abaixo." : "Configure a perícia no editor."}
                            {i.extraSkill
                              ? ` · ${i.extraSkill} +${i.extraBonus || 2} (função adicional)`
                              : ""}
                          </p>
                          {!!i.enhancements?.length && (
                            <div className="weapon-curses">
                              <strong>
                                Maldições no acessório · categoria{" "}
                                {effectiveCategory(i, categoryDiscount(a, i))}
                              </strong>
                              {i.enhancements.map((enhancement) => (
                                <article key={enhancement.id}>
                                  <div>
                                    <strong>{enhancement.name}</strong>
                                    <button
                                      aria-label={`Remover ${enhancement.name} de ${i.name}`}
                                      onClick={() =>
                                        void run(async () =>
                                          save({
                                            inventory: a.inventory.map(
                                              (entry) =>
                                                entry.id === i.id
                                                  ? {
                                                      ...entry,
                                                      enhancements: (
                                                        entry.enhancements || []
                                                      ).filter(
                                                        (value) =>
                                                          value.id !==
                                                          enhancement.id,
                                                      ),
                                                    }
                                                  : entry,
                                            ),
                                          }),
                                        )
                                      }
                                    >
                                      <X size={14} />
                                    </button>
                                  </div>
                                  <p>{enhancement.notes}</p>
                                </article>
                              ))}
                            </div>
                          )}
                        </>
                      )}
                          {effect && <details><summary>Teste na cena</summary><p>{effect.trigger}</p>
                            {effect.skills.map(skill => <button key={skill} disabled={busy} onClick={()=>void run(async()=>{
                              const key=a.determination?"pd":"pe";
                              if(a.resources[key]<effect.cost) throw Error("Recurso insuficiente.");
                              const extra = effect.bonusDie ? await game.roll(a,i.name+" · bônus",1,0,effect.bonusDie,false,null,sharedToken || undefined) : undefined;
                              const result = await game.roll(
                                a,
                                i.name + " · " + skill,
                                effective[combatSkillAttribute(a, skill)] -
                                  conditionDicePenalty(conditions, {
                                    attribute: combatSkillAttribute(a, skill),
                                    skill,
                                  }) +
                                  (effect.pool || 0),
                                skillBonus(a, skill).total +
                                  effect.bonus +
                                  (extra?.total || 0),
                                "",
                                false,
                                null,
                                sharedToken || undefined,
                              );
                              if(effect.cost) await changeResource(key,-effect.cost);
                              setResult(result);
                            })}>{skill} +{effect.bonusDie || (effect.pool ? effect.pool + "d20" : effect.bonus)}{effect.cost ? " · "+effect.cost+" "+(a.determination?"PD":"PE") : ""}</button>)}
                          </details>}
                      {(i.kind === "Ritual" ||
                        i.kind === "Poder" ||
                        giftDefinition(i)) && (
                        <>
                          <p className="item-meta">
                            {[i.execution, i.range, i.target, i.duration]
                              .filter(Boolean)
                              .join(" · ")}
                          </p>
                          {id === instrumentPower && <details><summary>Transformar instrumento no interlúdio ou antes da missão</summary>
                            <form onSubmit={e => {
                              e.preventDefault();
                              const itemId = String(new FormData(e.currentTarget).get("instrument"));
                              const profile = bookCatalog.find(entry => entry.id === electricInstrument)!;
                              void run(() => save({inventory:transformInstrument(a.inventory,itemId,profile)}));
                            }}>
                              <label>Instrumento que você sabe tocar<select name="instrument" required defaultValue="">
                                <option value="">Escolha no inventário</option>
                                {a.inventory.filter(entry => entry.kind === "Item" && entry.quantity > 0).map(entry => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
                              </select></label>
                              <button disabled={busy}>Transformar em arma de Energia</button>
                            </form></details>}
                          {(i.catalogId || i.id) === ammoPowerId && <details>
                            <summary>Municiar no interlúdio</summary>
                            <button disabled={busy || effective.INT < 1} onClick={() => void run(async () => {
                              const roll = await game.roll(a,i.name,1,0,effective.INT+"d6",false,null,sharedToken || undefined);
                              await save({inventory:a.inventory.map(entry=>entry.id===i.id ? {...entry,ammoAllowance:roll.total} : entry)});
                              setResult(roll);
                            })}>Rolar novo preparo · {effective.INT}d6</button>
                            {!!i.ammoAllowance && <form onSubmit={e=>{
                              e.preventDefault();
                              const values=new FormData(e.currentTarget);
                              void run(()=>save({inventory:prepareAmmo(a.inventory,i.id,String(values.get("pack")),Number(values.get("count")))}));
                            }}>
                              <label>Pacotes disponíveis<select name="pack" required>{a.inventory.filter(entry=>isAmmoPack(entry) && entry.quantity>(entry.preparedAmmo||0)).map(pack=><option key={pack.id} value={pack.id}>{pack.name} ({pack.quantity-(pack.preparedAmmo||0)})</option>)}</select></label>
                              <label>Quantidade · saldo {i.ammoAllowance}<input name="count" type="number" min="1" max={i.ammoAllowance} defaultValue="1" required /></label>
                              <button disabled={busy}>Preparar sem ocupar espaço</button>
                            </form>}
                          </details>}
                          <div className="actions">
                            {i.dailyActive && ["as05-poder-de-classe-folego-de-emergencia","as05-poder-de-classe-meditacao-ocultista"].includes(i.catalogId || i.id) && <button disabled={busy} onClick={()=>void run(()=>save({inventory:a.inventory.map(entry=>entry.id===i.id?{...entry,dailyActive:false}:entry)}))}>Iniciar {i.name === "Meditação Ocultista" ? "novo interlúdio" : "nova cena"}</button>}
                            {id === ritualMark && i.dailyActive && <button disabled={busy} onClick={() => void run(() => save({inventory:setMarkUsed(a,i,false)}))}>Renovar Mácula em nova cena</button>}
                            {mark && <button disabled={busy || mark.dailyActive} onClick={() => void run(async () => {
                              await save({inventory:setMarkUsed(a,mark,true)});
                              game.setNotice(i.name + " conjurado com a Mácula Ritualística (forma básica).");
                            })}>Conjurar forma básica pela Mácula · 0 {a.determination ? "PD" : "PE"}</button>}
                            {id === "as05-poder-de-classe-folego-de-emergencia" && <p className="hint">Use quando estiver machucado e houver uma ameaça presente.</p>}
                            {sceneRecoveries(a,i).map(recovery => <button key={recovery.label} disabled={busy || i.dailyActive} onClick={() => void run(async () => {
                              const rolled = recovery.dice ? await game.roll(a,i.name,1,0,recovery.dice,false,null,sharedToken || undefined) : undefined;
                              if (rolled) setResult(rolled);
                              const key = recovery.resource;
                              await save({inventory:a.inventory.map(entry => entry.id === i.id ? {...entry, dailyActive:true} : entry),
                                resources:{...a.resources,[key]:Math.min(maximums(a)[key],a.resources[key]+(recovery.amount ?? rolled!.total))}});
                            })}>{recovery.label} · +{recovery.dice || recovery.amount} {recovery.resource.toUpperCase()}</button>)}
                            <button
                              disabled={
                                busy ||
                                (!i.cost &&
                                  !(
                                    i.kind === "Ritual" ||
                                    (i.kind === "Poder" &&
                                      a.className === "Ocultista" &&
                                      !powerRule(i, a).passive)
                                  )) ||
                                giftUses(i) === 0 ||
                                (!!giftDefinition(i) && !giftSceneUse(i))
                              }
                              onClick={() => {
                                giftRequest.current = crypto.randomUUID();
                                setUseItem(i);
                              }}
                            >
                              {giftDefinition(i)
                                ? giftSceneUse(i)
                                  ? "Usar na cena"
                                  : "Usar na sala de combate"
                                : "Usar"}{" "}
                              · {i.cost || 0} {a.determination ? "PD" : "PE"}
                            </button>
                            {giftDefinition(i) && (
                              <span className="muted">
                                {giftUses(i)}/3 usos restantes
                              </span>
                            )}
                            {i.damage && (
                              <button
                                disabled={busy}
                                onClick={() =>
                                  void roll(i.name, 1, 0, i.damage)
                                }
                              >
                                <Dices size={16} />
                                Rolar {i.damage}
                              </button>
                            )}
                          </div>
                        </>
                      )}
                      {(i.bookId?.startsWith("as") || i.bookId === "04" || i.bookId === "06") && i.quantity > 0 && (i.nex || 0) <= a.nex && <SheetRuleResolution agent={a} busy={busy} apply={resolve => void run(() => save(resolve()))} />}
                      <RuleDetails item={i} showArtwork={false} />
                    </article>
                  );})
                )}
              </section>
            )}
          </motion.div>
        </div>
      </div>
      {!!faceTransition && (
        <p
          className={
            reduced || level !== "full"
              ? "face-whisper-quiet"
              : "face-whisper-announcement"
          }
          role="status"
          lang="la"
        >
          {faceWhisper(faceTransition, otherFace)}
        </p>
      )}
      {!!faceTransition && !reduced && level === "full" && (
        <motion.div
          key={faceTransition}
          className="face-transition"
          aria-hidden
          initial={{ opacity: 0 }}
          animate={{ opacity: [0, 0.9, 0] }}
          transition={{ duration: 3, times: [0, 0.18, 1] }}
        >
          <Sparkles size={35} />
          <span lang="la">{faceWhisper(faceTransition, otherFace)}</span>
        </motion.div>
      )}
      <RollReveal result={result} onClose={() => setResult(null)} />
      {editing && (
        <AgentEditor
          agent={a}
          campaigns={game.state.campaigns}
          lockedNex={otherFace && faceAvailable ? 35 : undefined}
          onSave={(value, original) => save(value, original)}
          onClose={() => setEditing(false)}
          onRoll={(_, s) => test(s)}
        />
      )}
      {item && (
        <ItemForm
          item={item}
          inventory={a.inventory}
          requireCircle={otherFace && faceAvailable}
          onClose={() => setItem(null)}
          onSave={async (i) => {
            if (
              otherFace &&
              faceAvailable &&
              !isAllowedAtNex(i, a.className, 35)
            )
              throw Error(
                "Este ritual ou poder não está disponível no NEX 35%.",
              );
            const inventory = replaceInventoryItem(
              a.inventory,
              i,
              itemOriginal,
            );
            const equipped = inventory.filter(
              (entry) =>
                accessoryType(entry) === "Vestimenta" &&
                entry.equipped !== false,
            );
            if (
              equipped.length > garmentLimit(a) &&
              accessoryType(i) === "Vestimenta" &&
              i.equipped !== false
            )
              throw Error("Você atingiu o limite de vestimentas desta ficha.");
            await save({ inventory: alignDailyStage(inventory, i) });
          }}
        />
      )}
      {catalog && (
        <CatalogPicker
          kind={catalog === "Proteção" ? "Item" : catalog}
          protectionsOnly={catalog === "Proteção"}
          onClose={() => setCatalog(null)}
          onChoose={async (i) => {
            if (
              otherFace &&
              faceAvailable &&
              i.kind === "Ritual" &&
              !i.circle
            ) {
              setCatalog(null);
              openItem(i);
              game.setNotice(
                "Defina o círculo deste ritual antes de adicioná-lo à face NEX 35%.",
              );
              return;
            }
            if (
              otherFace &&
              faceAvailable &&
              !isAllowedAtNex(i, a.className, 35)
            )
              throw Error(
                "Este ritual ou poder não está disponível no NEX 35%.",
              );
            if (
              passiveChoices(i).length &&
              !i.passiveChoice &&
              !matchesPower(i, "rational")
            ) {
              setCatalog(null);
              openItem(i);
              return;
            }
            const type = accessoryType(i);
            const worn = activeAccessories(a).filter(
              (entry) => accessoryType(entry) === "Vestimenta",
            ).length;
            const added = type
              ? {
                  ...i,
                  accessoryType: type,
                  equipped: type !== "Vestimenta" || worn < garmentLimit(a),
                }
              : protectionType(i)
                ? { ...i, equipped: false }
                : i;
            if (
              giftDefinition(added) &&
              agent.inventory.some(
                (entry) =>
                  giftDefinition(entry)?.id === giftDefinition(added)?.id,
              )
            )
              throw Error("Este presente único já está no inventário.");
            await save({ inventory: [...agent.inventory, added] });
            game.setNotice(
              type
                ? `Acessório adicionado. Edite ${added.name} para escolher a perícia e o bônus.`
                : protectionType(added)
                  ? `${added.name} guardado. Use Equipar para ativar a Defesa.`
                  : matchesPower(added, "utility") ||
                      matchesPower(added, "favorite")
                    ? `${added.name} adicionado. Edite o poder e escolha o item beneficiado.`
                    : `${added.name} adicionado à ficha.`,
            );
          }}
        />
      )}
      {curseTarget && (
        <CursePicker
          target={curseTarget}
          onClose={() => setCurseTarget(null)}
          onChoose={(curse) =>
            void run(async () => {
              const enhancement = toEnhancement(curse);
              await save({
                inventory: a.inventory.map((entry) =>
                  entry.id === curseTarget.id
                    ? {
                        ...entry,
                        enhancements: [
                          ...(entry.enhancements || []),
                          enhancement,
                        ],
                      }
                    : entry,
                ),
              });
              setCurseTarget(null);
            })
          }
        />
      )}
      {modificationTarget && (
        <WeaponModificationPicker
          target={modificationTarget}
          busy={busy}
          onClose={() => setModificationTarget(null)}
          onChoose={(modification: WeaponModification) =>
            void run(async () => {
              const target = a.inventory.find(
                (entry) => entry.id === modificationTarget.id,
              );
              if (!target || target.kind !== "Arma")
                throw Error("Arma não encontrada na ficha.");
              if (hasWeaponModification(target, modification.name))
                throw Error("Essa modificação já foi aplicada à arma.");
              await save({
                inventory: a.inventory.map((entry) =>
                  entry.id === target.id
                    ? {
                        ...entry,
                        enhancements: [
                          ...(entry.enhancements || []),
                          toWeaponModification(modification),
                        ],
                      }
                    : entry,
                ),
              });
              setModificationTarget(null);
            })
          }
        />
      )}
      {adjust && (
        <Modal
          title={"Ajustar " + resourceLabels[adjust]}
          onClose={() => setAdjust(null)}
        >
          <p>
            Atual: {a.resources[adjust]} / {max[adjust]}
          </p>
          <label>
            Alteração (negativo reduz, positivo recupera)
            <input
              type="number"
              value={delta}
              min={-10000}
              max={10000}
              onChange={(e) => setDelta(+e.target.value)}
            />
          </label>
          <p>
            Após aplicar:{" "}
            <b>
              {Math.max(0, Math.min(max[adjust], a.resources[adjust] + delta))}
            </b>
          </p>
          <button
            className="primary"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                await changeResource(adjust, delta);
                setAdjust(null);
              })
            }
          >
            Confirmar ajuste
          </button>
        </Modal>
      )}
      {useItem && (
        <Modal title={"Usar " + useItem.name} onClose={() => setUseItem(null)}>
          {giftSceneUse(useItem) && <p>{giftSceneUse(useItem)}</p>}
          {(useItem.kind === "Ritual" ||
            (useItem.kind === "Poder" && a.className === "Ocultista")) &&
            ownReputation && (
              <p>O símbolo e o elemento aparecerão para a mesa conectada.</p>
            )}
          <p>
            Gastar {useItem.cost || 0} {a.determination ? "PD" : "PE"}? Resolva
            separadamente os requisitos, testes e efeitos.
          </p>
          <button
            className="primary"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                const key = agent.determination ? "pd" : "pe";
                if (
                  agent.resources[key] <
                  (giftDefinition(useItem)?.cost ?? useItem.cost ?? 0)
                )
                  throw Error("Recurso insuficiente.");
                const gift = giftDefinition(useItem);
                async function rollDestiny() {
                  if (gift?.id !== "jianghu-dado-destino") return;
                  const result = await game.roll(
                    agent,
                    "Dado do Destino",
                    1,
                    0,
                    "1d6",
                    false,
                    null,
                    sharedToken || undefined,
                  );
                  setResult(result);
                  game.setNotice(
                    result.total === 1
                      ? "A falha permanece. Resolva 2d6 de Energia no portador."
                      : result.total <= 3
                        ? "Refaça o teste inteiro."
                        : result.total <= 5
                          ? "Some 10 ao resultado original."
                          : "Sucesso automático, sem garantir crítico.",
                  );
                }
                if (gift) {
                  if (!giftSceneUse(useItem))
                    throw Error("Este presente exige a sala de combate.");
                  const current = agent.inventory.find(
                    (i) => i.id === useItem.id,
                  );
                  if (!current || !giftUses(current))
                    throw Error("O presente não possui mais utilizações.");
                  if (
                    sharedToken &&
                    !otherFace &&
                    process.env.NEXT_PUBLIC_FENIX_BACKEND === "neon"
                  ) {
                    const consumed = await rpc<boolean>("fenix_act_use_gift", {
                      requested_agent_id: id,
                      share_token: sharedToken,
                      item_id: current.id,
                      event_id: giftRequest.current,
                    });
                    if (consumed) {
                      setUseItem(null);
                      act.refresh();
                      const fresh = await loadSharedAgent(id, sharedToken);
                      game.mergeSharedAgent(fresh.agent, fresh.rolls);
                      await rollDestiny();
                      return;
                    }
                  }
                  await save({
                    resources: {
                      ...agent.resources,
                      [key]: agent.resources[key] - gift.cost!,
                    },
                    inventory: agent.inventory.map((i) =>
                      i.id === current.id
                        ? { ...i, usesRemaining: giftUses(current)! - 1 }
                        : i,
                    ),
                  });
                  setUseItem(null);
                  await rollDestiny();
                } else if (
                  sharedToken &&
                  !otherFace &&
                  process.env.NEXT_PUBLIC_FENIX_BACKEND === "neon" &&
                  (useItem.kind === "Ritual" ||
                    (useItem.kind === "Poder" &&
                      a.className === "Ocultista")) &&
                  agent.inventory.some((i) => i.id === useItem.id)
                ) {
                  const used = await rpc<boolean>("fenix_scene_cast", {
                    requested_agent_id: id,
                    share_token: sharedToken,
                    item_id: useItem.id,
                    event_id: giftRequest.current,
                  });
                  if (used) {
                    setUseItem(null);
                    act.refresh();
                    const fresh = await loadSharedAgent(id, sharedToken);
                    game.mergeSharedAgent(fresh.agent, fresh.rolls);
                  } else if (useItem.cost)
                    await changeResource(key, -useItem.cost);
                } else if (useItem.cost)
                  await changeResource(key, -useItem.cost);
                setUseItem(null);
              })
            }
          >
            Confirmar gasto
          </button>
        </Modal>
      )}
      {history && (
        <Modal title="Histórico de rolagens" onClose={() => setHistory(false)}>
          {game.state.rolls
            .filter((r) => r.agentName === a.name)
            .slice(0, 30)
            .map((r) => (
              <div className="history-row" key={r.id}>
                <div>
                  <strong>{r.label}</strong>
                  <small>
                    {r.expression} · [{r.dice.join(", ")}] ·{" "}
                    {new Date(r.created_at).toLocaleTimeString("pt-BR")}
                  </small>
                </div>
                <b>{r.total}</b>
              </div>
            ))}
        </Modal>
      )}
    </div>
  );
}
