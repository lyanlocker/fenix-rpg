"use client";
import { fearLoss } from "@/lib/fear";
import { combatDefense, combatThreatDefense } from "@/lib/power-effects";
import { combatFace } from "@/lib/combat-actions";
import { useEffect, useRef, useState } from "react";
import {
  Eye,
  EyeOff,
  Plus,
  Swords,
  Trash2,
  ChevronRight,
  ChevronLeft,
} from "lucide-react";
import Image from "next/image";
import { participantPortrait } from "@/lib/participant-portrait";
import MasterCombatRoom from "./master-combat-room";
import type { CombatCommand } from "@/lib/combat-actions";
import PresentationLauncher from "./presentation-launcher";
import InitiativeStrip from "./initiative-strip";
import { ThreatArtwork, ThreatArtViewer } from "./threat-artwork";
import { threatArtId, threatArtwork } from "@/lib/threat-art";
import { useGame } from "./game-shell";
import { Modal } from "./ui";
import { ThreatContent } from "./threats";
import { parseThreatTest, type Threat } from "@/lib/threats";
import {
  advanceTurn,
  changeHitPoints,
  participantFromAgent,
  participantFromThreat,
  removeParticipant,
  reorderEncounter,
  restoreOriginalParticipants,
  sortParticipants,
} from "@/lib/combat";
import {
  getShareCredentials,
  loadSharedAgent,
  saveSharedAgent,
  publishSharedAgent,
} from "@/lib/share";
import {
  adjustSharedCombatHp,
  combatMasterKey,
  loadMasterCombat,
  createMasterCombatSync,
  saveMasterCombat,
  clearSharedCombat,
  submitCombatAction,
} from "@/lib/shared-combat";
import { combatSkillAttribute } from "@/lib/combat-metadata";
import {
  activeConditions,
  conditionDicePenalty,
  conditionDefinitions,
} from "@/lib/conditions";
import type { Agent } from "@/lib/rules";
import type { Encounter, Participant } from "@/lib/model";
import { startVisiblePolling } from "@/lib/polling";

export default function CampaignCombat({ campaignId }: { campaignId: string }) {
  const game = useGame();
  const [selected, setSelected] = useState<string | null>(null),
    [name, setName] = useState(""),
    [picker, setPicker] = useState<"threat" | "agent" | "manual" | null>(null),
    [sheetId, setSheetId] = useState<string | null>(null),
    [artPreview, setArtPreview] = useState<{ id: string; name: string } | null>(
      null,
    ),
    [busy, setBusy] = useState(false),
    [workspace, setWorkspace] = useState<{ key: string; area: string } | null>(
      null,
    ),
    [focused, setFocused] = useState(""),
    [hpAmount, setHpAmount] = useState("1"),
    [target, setTarget] = useState("");
  const lock = useRef(false);
  const actionVersion = useRef(0);
  const remoteRevision = useRef(0);
  const remoteEncounterId = useRef<string | null>(null);
  const encounters = game.state.encounters.filter(
    (e) => e.campaign_id === campaignId,
  );
  const encounter = encounters.find((e) => e.id === selected) || encounters[0];
  const viewKey = encounter?.id + ":" + !!encounter?.started;
  const area =
    workspace?.key === viewKey
      ? workspace.area
      : encounter?.started
        ? "Turno"
        : "Participantes";
  const openArea = (area: string) => setWorkspace({ key: viewKey, area });
  const focusedId =
    encounter?.participants.find((p) => p.id === focused)?.id ||
    encounter?.participants[encounter.turn]?.id ||
    encounter?.participants[0]?.id;
  const legacyFaces = !!encounter?.participants.some(
    (p) => p.face === "alternate",
  );
  const threats = game.allThreats;
  const artOverrides = game.threatLibrary.library.art;
  const current = encounter?.participants[encounter.turn];
  const agents = game.state.agents.filter((a) => a.campaign_id === campaignId);
  const currentArt =
    encounter?.active && current
      ? participantPortrait(current, agents, threats, artOverrides)
      : undefined;
  const currentPortrait = currentArt?.thumbnail || currentArt?.portrait;
  useEffect(() => {
    if (!game.ready || game.access.isPlayer) return;
    let active = true,
      fetching = false;
    let sync: ReturnType<typeof createMasterCombatSync> | undefined;
    let syncKey: string | undefined;
    async function refresh() {
      const key = combatMasterKey(campaignId);
      if (!key) return false;
      if (lock.current || fetching) return true;
      if (syncKey !== key) {
        sync = createMasterCombatSync(campaignId, key);
        syncKey = key;
      }
      fetching = true;
      const version = actionVersion.current;
      try {
        const payload = await sync!();
        if (!active || lock.current || version !== actionVersion.current) {
          syncKey = undefined;
          return true;
        }
        if (!payload) return false;
        remoteRevision.current = payload.revision;
        remoteEncounterId.current = payload.encounter?.id || null;
        game.mergeMasterCombat(campaignId, payload);
        if (payload.agentPatches) game.mergeCombatAgents(payload.agentPatches);
        return true;
      } catch (error) {
        if (active) game.setNotice((error as Error).message);
        throw error;
      } finally {
        fetching = false;
      }
    }
    const stop = startVisiblePolling(refresh, 5000, 15000);
    return () => {
      active = false;
      stop();
    };
  }, [
    campaignId,
    game.ready,
    game.access.isPlayer,
    game.mergeMasterCombat,
    game.mergeCombatAgents,
  ]);
  async function run(action: () => Promise<void>) {
    if (lock.current || game.access.isPlayer || !game.ready) return;
    lock.current = true;
    actionVersion.current++;
    setBusy(true);
    try {
      await action();
    } catch (e) {
      game.setNotice((e as Error).message);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  async function combatAction(command: CombatCommand, actorId: string) {
    if (!encounter || lock.current) return;
    const key = combatMasterKey(campaignId);
    if (!key) throw Error("Inicie o combate para liberar a sala.");
    lock.current = true;
    actionVersion.current++;
    setBusy(true);
    try {
      const payload = await submitCombatAction({
        campaignId,
        token: key,
        encounterId: encounter.id,
        revision: encounter.sharedRevision ?? remoteRevision.current,
        actorId,
        command,
      });
      remoteRevision.current = payload.revision;
      game.mergeMasterCombat(campaignId, payload);
      if (payload.agentPatches) game.mergeCombatAgents(payload.agentPatches);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  async function save(e: Encounter) {
    if (
      !e.started &&
      (e.sharedRevision === undefined ||
        (remoteEncounterId.current && remoteEncounterId.current !== e.id))
    ) {
      await game.save("encounters", { ...e, sharedRevision: undefined });
      return;
    }
    const key = combatMasterKey(campaignId, true)!;
    const agentKeys = [];
    for (const a of agents) {
      const credentials =
        getShareCredentials(a.id) || (await publishSharedAgent(a));
      agentKeys.push({ agentId: a.id, masterToken: credentials.masterToken });
    }
    try {
      const payload = await saveMasterCombat(
        {
          ...e,
          sharedRevision:
            remoteEncounterId.current === e.id
              ? (e.sharedRevision ?? remoteRevision.current)
              : remoteRevision.current,
        },
        key,
        agentKeys,
      );
      remoteRevision.current = payload.revision;
      remoteEncounterId.current = payload.encounter?.id || null;
      game.mergeMasterCombat(campaignId, payload);
    } catch (error) {
      const payload = await loadMasterCombat(campaignId, key);
      remoteRevision.current = payload.revision;
      remoteEncounterId.current = payload.encounter?.id || null;
      game.mergeMasterCombat(campaignId, payload);
      throw error;
    }
  }
  async function create() {
    const e: Encounter = {
      id: crypto.randomUUID(),
      campaign_id: campaignId,
      name: name.trim() || `Combate ${encounters.length + 1}`,
      round: 1,
      turn: 0,
      active: false,
      participants: [],
    };
    await save(e);
    setSelected(e.id);
    setName("");
  }
  async function freshAgent(id: string) {
    const local = game.state.agents.find((a) => a.id === id);
    if (!local || local.campaign_id !== campaignId)
      throw Error("A ficha não está vinculada a esta campanha.");
    const token = getShareCredentials(id)?.masterToken;
    if (!token) return { agent: local, token: null };
    const shared = await loadSharedAgent(id, token);
    if (shared.role !== "master" || shared.agent.campaign_id !== campaignId)
      throw Error(
        "É necessária a chave de mestre desta ficha e a mesma campanha.",
      );
    return { agent: shared.agent, token };
  }
  async function add(p: Participant) {
    if (!encounter) return;
    if (
      p.agentId &&
      encounter.participants.some((x) => x.agentId === p.agentId)
    )
      throw Error("Este personagem já participa do combate.");
    await save({ ...encounter, participants: [...encounter.participants, p] });
    setPicker(null);
  }
  async function addAgent(a: Agent) {
    const { agent } = await freshAgent(a.id);
    await add(participantFromAgent(agent));
  }
  async function restoreOriginals() {
    if (!encounter) return;
    const originals: Agent[] = [];
    for (const p of encounter.participants) {
      if (p.face !== "alternate" || !p.agentId) continue;
      const { agent } = await freshAgent(p.agentId);
      originals.push(agent);
    }
    await save(restoreOriginalParticipants(encounter, originals));
    game.setNotice(
      "Fichas originais restauradas. Confira os participantes e retome o combate quando quiser.",
    );
  }
  async function updateParticipant(p: Participant) {
    if (!encounter) return;
    await save({
      ...encounter,
      participants: encounter.participants.map((x) => (x.id === p.id ? p : x)),
    });
  }
  async function adjustHp(p: Participant, delta: number) {
    if (!encounter || legacyFaces) return;
    const key = combatMasterKey(campaignId);
    if (key && encounter.sharedRevision !== undefined) {
      const payload = await adjustSharedCombatHp(encounter, key, p.id, delta);
      remoteRevision.current = payload.revision;
      if (payload.agent) await game.save("agents", payload.agent);
      game.mergeMasterCombat(campaignId, payload);
      return;
    }
    let next = changeHitPoints(p, delta);
    if (p.agentId) {
      const { agent, token } = await freshAgent(p.agentId);
      const actual = participantFromAgent(agent);
      next = changeHitPoints(
        { ...p, pv: actual.pv, maxPv: actual.maxPv },
        delta,
      );
      const updated: Agent = {
        ...agent,
        resources: { ...agent.resources, pv: next.pv },
      };
      const saved = token
        ? await saveSharedAgent(updated, token, agent)
        : updated;
      await game.save("agents", saved);
    }
    await updateParticipant(next);
  }
  async function refreshAgents() {
    if (!encounter || legacyFaces) return;
    const participants: Participant[] = [];
    for (const p of encounter.participants) {
      if (!p.agentId) {
        participants.push(p);
        continue;
      }
      const { agent } = await freshAgent(p.agentId);
      const actual = participantFromAgent(agent);
      participants.push({
        ...p,
        pv: actual.pv,
        maxPv: actual.maxPv,
        defense: actual.defense,
        protectionDefenseAtJoin: actual.protectionDefenseAtJoin,
        monstrousDefenseAtJoin: actual.monstrousDefenseAtJoin,
        initiativeAttribute: actual.initiativeAttribute,
        initiativeBonus: actual.initiativeBonus,
      });
      await game.save("agents", agent);
    }
    await save({ ...encounter, participants });
    game.setNotice("PV, Defesa e iniciativa atualizados a partir das fichas.");
  }
  async function rollInitiative() {
    if (!encounter || legacyFaces) return;
    const participants: Participant[] = [];
    for (const p of encounter.participants) {
      let test;
      if (p.agentId) {
        const { agent } = await freshAgent(p.agentId);
        const actual = participantFromAgent(agent);
        test = {
          attribute:
            Math.max(
              0,
              actual.initiativeAttribute! -
                (encounter.started
                  ? fearLoss(encounter.combat?.effects, p.id)
                  : 0),
            ) -
            conditionDicePenalty(
              activeConditions(agent.conditions, p.conditions),
              {
                skill: "Iniciativa",
                attribute: combatSkillAttribute(agent, "Iniciativa"),
              },
            ),
          bonus: actual.initiativeBonus!,
        };
      } else {
        test = parseThreatTest(p.initiativeTest || "1d20");
        test.attribute -= conditionDicePenalty(
          activeConditions([], p.conditions),
          { skill: "Iniciativa", attribute: "AGI" },
        );
      }
      const roll = await game.roll(
        null,
        `Iniciativa · ${p.name}`,
        test.attribute,
        test.bonus,
        "",
        p.hidden,
        campaignId,
      );
      participants.push({
        ...p,
        initiative: roll.total,
        initiativeRolled: true,
      });
    }
    await save(reorderEncounter({ ...encounter, participants }));
  }
  if (!game.ready || !game.access.ready || game.access.isPlayer) return null;
  return (
    <section
      className="combat"
      id="combate-da-campanha"
      aria-label="Combate da campanha"
    >
      <div className="section-title">
        <h3>
          <Swords size={20} />
          Combate
        </h3>
        <span className="muted small">
          {encounter?.started && encounter.sharedRevision !== undefined
            ? "Sala liberada nos links dos jogadores selecionados"
            : "Preparação do mestre · aparece aos jogadores ao iniciar"}
        </span>
      </div>
      {legacyFaces && (
        <div className="hint" role="status">
          <p>
            A face NEX 35 foi desativada. Restaure as fichas originais para
            continuar este combate. Os dados da face antiga ficam preservados.
          </p>
          <button disabled={busy} onClick={() => void run(restoreOriginals)}>
            Restaurar fichas originais
          </button>
        </div>
      )}
      <fieldset disabled={busy || legacyFaces} className="combat-controls">
        <div className="combat-toolbar">
          <label>
            Encontro
            <select
              aria-label="Selecionar combate"
              value={encounter?.id || ""}
              onChange={(e) => {
                setSelected(e.target.value);
                setTarget("");
                setFocused("");
                setSheetId(null);
              }}
            >
              <option value="" disabled>
                Selecione um combate
              </option>
              {encounters.map((e) => (
                <option value={e.id} key={e.id}>
                  {e.name}
                </option>
              ))}
            </select>
          </label>
          <details
            className="gm-disclosure gm-new-encounter"
            key={encounter ? "existing" : "new"}
            open={!encounter}
          >
            <summary>Novo encontro</summary>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void run(create);
              }}
            >
              <input
                aria-label="Nome do novo combate"
                placeholder="Nome do combate"
                maxLength={100}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
              <button type="submit">
                <Plus size={16} />
                Criar combate
              </button>
            </form>
          </details>
        </div>
        {encounter ? (
          <>
            <div className="combat-turn" aria-live="polite">
              <div className="combat-turn-identity">
                {currentPortrait && (
                  <Image
                    className="turn-portrait"
                    src={currentPortrait}
                    alt=""
                    unoptimized
                    width={76}
                    height={76}
                  />
                )}
                <span className="round-number">
                  <small>Rodada</small>
                  {encounter.round}
                </span>
                <h4>
                  {encounter.active
                    ? `Turno de ${current?.name || "—"}`
                    : encounter.started
                      ? "Combate pausado"
                      : "Preparar encontro"}
                </h4>
                <p className="muted small">
                  {encounter.active && encounter.participants.length > 1
                    ? `A seguir · ${encounter.participants[(encounter.turn + 1) % encounter.participants.length].name}`
                    : `${encounter.participants.length} participantes`}
                </p>
              </div>
              <div className="combat-turn-buttons">
                <button
                  disabled={!encounter.participants.length}
                  onClick={() =>
                    void run(() =>
                      save(
                        encounter.active
                          ? { ...encounter, active: false }
                          : encounter.started
                            ? reorderEncounter({ ...encounter, active: true })
                            : {
                                ...encounter,
                                participants: sortParticipants(
                                  encounter.participants,
                                ),
                                active: true,
                                started: true,
                                combat: undefined,
                                turnSerial: (encounter.turnSerial || 0) + 1,
                                turn: 0,
                                round: 1,
                              },
                      ),
                    )
                  }
                >
                  {encounter.active
                    ? "Pausar"
                    : encounter.started
                      ? "Retomar sala"
                      : "Iniciar / liberar sala"}
                </button>
                {encounter.started &&
                  encounter.sharedRevision === undefined && (
                    <button onClick={() => void run(() => save(encounter))}>
                      Mostrar aos jogadores
                    </button>
                  )}
                <button
                  aria-label="Turno anterior"
                  disabled={
                    !encounter.active ||
                    (encounter.round === 1 && encounter.turn === 0)
                  }
                  onClick={() =>
                    void run(() => save(advanceTurn(encounter, -1)))
                  }
                >
                  <ChevronLeft size={18} />
                </button>
                <button
                  className="primary"
                  disabled={!encounter.active}
                  onClick={() => void run(() => save(advanceTurn(encounter)))}
                >
                  Próximo turno
                  <ChevronRight size={18} />
                </button>
                <details className="gm-disclosure">
                  <summary>Gerenciar encontro</summary>
                  <button
                    disabled={!encounter.participants.length}
                    onClick={() =>
                      void run(() =>
                        save({
                          ...encounter,
                          participants: sortParticipants(
                            encounter.participants,
                          ),
                          turn: 0,
                          round: 1,
                          active: false,
                          started: false,
                          combat: undefined,
                          turnSerial: (encounter.turnSerial || 0) + 1,
                        }),
                      )
                    }
                  >
                    Reiniciar rodadas
                  </button>
                  {encounter.started && (
                    <button
                      onClick={() =>
                        void run(() =>
                          save({ ...encounter, active: false, started: false }),
                        )
                      }
                    >
                      Encerrar combate
                    </button>
                  )}
                </details>
              </div>
            </div>
            <nav className="gm-combat-nav" aria-label="Ferramentas do combate">
              {[
                "Turno",
                "Participantes",
                "Dano e cura",
                "Apresentação",
                "Histórico",
              ].map((name) => (
                <button
                  key={name}
                  aria-pressed={area === name}
                  onClick={() => openArea(name)}
                >
                  {name}
                </button>
              ))}
            </nav>
            {area === "Turno" && (
              <InitiativeStrip
                encounter={encounter}
                agents={agents}
                threats={threats}
                artOverrides={artOverrides}
                onSelect={(id) => {
                  setFocused(id);
                  openArea("Participantes");
                }}
              />
            )}
            <MasterCombatRoom
              showCommands={area === "Turno"}
              key={encounter.id}
              encounter={encounter}
              agents={agents}
              sheetId={sheetId}
              onSheet={setSheetId}
              busy={busy}
              onCommand={combatAction}
              save={async (e) => {
                if (lock.current) return;
                lock.current = true;
                actionVersion.current++;
                setBusy(true);
                try {
                  await save(e);
                } finally {
                  lock.current = false;
                  setBusy(false);
                }
              }}
            />
            {area === "Participantes" && (
              <div className="encounter-setup">
                <div className="combat-toolbar">
                  <button onClick={() => setPicker("agent")}>
                    Adicionar personagem
                  </button>
                  <button onClick={() => setPicker("threat")}>
                    Adicionar ameaça
                  </button>
                  <button onClick={() => setPicker("manual")}>
                    Participante avulso
                  </button>
                  <button
                    disabled={
                      !encounter.participants.length || encounter.active
                    }
                    onClick={() => void run(rollInitiative)}
                  >
                    Rolar iniciativas
                  </button>
                  <button
                    disabled={!encounter.participants.some((p) => p.agentId)}
                    onClick={() => void run(refreshAgents)}
                  >
                    Atualizar fichas
                  </button>
                  <button
                    aria-label="Excluir combate"
                    title="Excluir combate"
                    onClick={() =>
                      void run(async () => {
                        const key = combatMasterKey(campaignId);
                        if (
                          key &&
                          encounter.sharedRevision !== undefined &&
                          remoteEncounterId.current === encounter.id
                        ) {
                          const payload = await clearSharedCombat(
                            encounter,
                            key,
                          );
                          remoteRevision.current = payload.revision;
                          remoteEncounterId.current = null;
                        }
                        await game.remove("encounters", encounter.id);
                        setSelected(null);
                      })
                    }
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
            )}
            <div hidden={area !== "Apresentação"}>
              <PresentationLauncher
                key={encounter.id}
                encounter={encounter}
                campaign={
                  game.state.campaigns.find((c) => c.id === campaignId)?.name ||
                  "Fênix"
                }
              />
            </div>
            {area === "Participantes" && !encounter.participants.length && (
              <p className="hint">
                Adicione os personagens da campanha e as ameaças para preparar o
                encontro.
              </p>
            )}
            {area === "Dano e cura" && (
              <>
                <div className="combat-hp-controls">
                  <label>
                    Valor de dano ou cura
                    <input
                      type="number"
                      min={0}
                      max={1000000}
                      step={1}
                      value={hpAmount}
                      onChange={(e) => setHpAmount(e.target.value)}
                    />
                  </label>
                  <label>
                    Alvo
                    <select
                      aria-label="Alvo do dano ou cura"
                      value={target}
                      onChange={(e) => setTarget(e.target.value)}
                    >
                      <option value="">Selecionar alvo</option>
                      {encounter.participants.map((p) => (
                        <option value={p.id} key={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    disabled={!target || !hpAmount}
                    onClick={() =>
                      void run(async () => {
                        const p = encounter.participants.find(
                          (p) => p.id === target,
                        );
                        if (p) await adjustHp(p, -Math.abs(Number(hpAmount)));
                      })
                    }
                  >
                    Aplicar dano
                  </button>
                  <button
                    disabled={!target || !hpAmount}
                    onClick={() =>
                      void run(async () => {
                        const p = encounter.participants.find(
                          (p) => p.id === target,
                        );
                        if (p) await adjustHp(p, Math.abs(Number(hpAmount)));
                      })
                    }
                  >
                    Curar
                  </button>
                </div>
                <p className="hint">
                  Dano e cura em personagens vinculados atualizam a ficha
                  original. Aplique o valor final após resistências, imunidades
                  e efeitos especiais.
                  {encounter.started
                    ? " Os jogadores veem o combate na própria ficha. Revele as ameaças pelo ícone de olho para mostrá-las na ordem dos turnos."
                    : " Ao iniciar, as fichas desta campanha serão compartilhadas para permitir o combate sincronizado."}
                </p>
              </>
            )}
            {area === "Participantes" && encounter.participants.length > 0 && (
              <>
                <label className="gm-focus">
                  Controles do participante
                  <select
                    value={focusedId || ""}
                    onChange={(e) => setFocused(e.target.value)}
                  >
                    {encounter.participants.map((p, i) => (
                      <option key={p.id} value={p.id}>
                        {i + 1}. {p.name}
                      </option>
                    ))}
                  </select>
                </label>
                <ol className="combat-participants">
                  {encounter.participants.map((p, index) => {
                    if (p.id !== focusedId) return null;
                    const t = threats.find((t) => t.id === p.threatId);
                    const sheet = agents.find((a) => a.id === p.agentId);
                    const artId = t ? threatArtId(t, artOverrides) : p.threatId;
                    const sheetConditions = sheet
                      ? combatFace(sheet, p).conditions
                      : [];
                    const conditions = p.conditions
                      .split(",")
                      .map((s) => s.trim())
                      .filter(Boolean);
                    return (
                      <li
                        id={`participant-${p.id}`}
                        key={p.id}
                        className={
                          encounter.active && current?.id === p.id
                            ? "combat-current"
                            : ""
                        }
                      >
                        <div className="combat-participant-heading">
                          <span className="combat-position">{index + 1}</span>
                          {artId && threatArtwork(artId, artOverrides) && (
                            <button
                              className="combat-art-button"
                              aria-label={`Ampliar ilustração de ${p.name}`}
                              onClick={() =>
                                setArtPreview({ id: artId, name: p.name })
                              }
                            >
                              <ThreatArtwork
                                artId={artId}
                                artwork={threatArtwork(artId, artOverrides)}
                                name={p.name}
                                decorative
                              />
                            </button>
                          )}
                          <div>
                            <strong>{p.name}</strong>
                            <small>
                              {p.face === "alternate"
                                ? "Personagem NEX 35"
                                : p.agentId
                                  ? "Personagem vinculado"
                                  : "Ameaça"}
                              {p.hidden ? " · oculto" : ""}
                              {p.pv === 0 ? " · 0 PV" : ""}
                            </small>
                          </div>
                          <button
                            title={
                              p.hidden
                                ? "Revelar participante"
                                : "Ocultar participante"
                            }
                            aria-label={`${p.hidden ? "Revelar" : "Ocultar"} ${p.name}`}
                            onClick={() =>
                              void run(() =>
                                updateParticipant({ ...p, hidden: !p.hidden }),
                              )
                            }
                          >
                            {p.hidden ? (
                              <EyeOff size={16} />
                            ) : (
                              <Eye size={16} />
                            )}
                          </button>
                          {p.agentId && encounter.started && (
                            <button
                              type="button"
                              title="Registrar fuga e retirar este agente do combate"
                              onClick={() =>
                                void run(() =>
                                  save(removeParticipant(encounter, p.id)),
                                )
                              }
                            >
                              Registrar fuga
                            </button>
                          )}
                          <button
                            aria-label={`Remover ${p.name}`}
                            onClick={() =>
                              void run(() =>
                                save(removeParticipant(encounter, p.id)),
                              )
                            }
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>
                        {p.agentId && (
                          <label className="check">
                            <input
                              type="checkbox"
                              checked={p.playerAccess !== false}
                              onChange={(e) =>
                                void run(() =>
                                  updateParticipant({
                                    ...p,
                                    playerAccess: e.target.checked,
                                  }),
                                )
                              }
                            />{" "}
                            Liberar sala para este jogador
                          </label>
                        )}
                        <div className="combat-participant-values">
                          <label>
                            Iniciativa
                            <input
                              type="number"
                              value={p.initiative}
                              min={-1000}
                              max={10000}
                              onChange={(e) => {
                                const n = Number(e.target.value);
                                if (
                                  Number.isInteger(n) &&
                                  n >= -1000 &&
                                  n <= 10000
                                )
                                  void run(() =>
                                    save(
                                      reorderEncounter({
                                        ...encounter,
                                        participants:
                                          encounter.participants.map((x) =>
                                            x.id === p.id
                                              ? {
                                                  ...x,
                                                  initiative: n,
                                                  initiativeRolled: true,
                                                }
                                              : x,
                                          ),
                                      }),
                                    ),
                                  );
                              }}
                            />
                          </label>
                          <div className="combat-pv">
                            <small>PV</small>
                            <strong>
                              {p.pv} / {p.maxPv}
                            </strong>
                            <progress
                              value={p.pv}
                              max={p.maxPv || 1}
                              aria-label={`PV de ${p.name}`}
                            />
                          </div>
                          <span>
                            Defesa{" "}
                            <b>
                              {sheet
                                ? combatDefense(
                                    combatFace(sheet, p),
                                    encounter,
                                    p,
                                  )
                                : (combatThreatDefense(encounter, p) ?? "—")}
                            </b>
                          </span>
                          {t && (
                            <button onClick={() => setSheetId(p.id)}>
                              Ver ficha
                            </button>
                          )}
                        </div>
                        <div className="combat-condition-row">
                          <label>
                            Adicionar condição
                            <select
                              aria-label={`Adicionar condição a ${p.name}`}
                              value=""
                              onChange={(e) => {
                                if (e.target.value)
                                  void run(() =>
                                    updateParticipant({
                                      ...p,
                                      conditions: [
                                        ...new Set([
                                          ...conditions,
                                          e.target.value,
                                        ]),
                                      ].join(", "),
                                    }),
                                  );
                              }}
                            >
                              <option value="">Selecionar condição</option>
                              {conditionDefinitions
                                .filter((c) => !conditions.includes(c.name))
                                .map((c) => (
                                  <option key={c.name}>{c.name}</option>
                                ))}
                            </select>
                          </label>
                          {sheetConditions
                            .filter((c) => !conditions.includes(c))
                            .map((c) => (
                              <span
                                className="condition-chip"
                                title="Condição da ficha"
                                key={c}
                              >
                                {c} · ficha
                              </span>
                            ))}
                          {conditions.map((c) => (
                            <button
                              className="condition-chip"
                              title={
                                conditionDefinitions.find((x) => x.name === c)
                                  ?.description
                              }
                              key={c}
                              onClick={() =>
                                void run(() =>
                                  updateParticipant({
                                    ...p,
                                    conditions: conditions
                                      .filter((x) => x !== c)
                                      .join(", "),
                                  }),
                                )
                              }
                            >
                              {c} ×
                            </button>
                          ))}
                        </div>
                        {(conditions.length > 0 ||
                          sheetConditions.length > 0) && (
                          <details className="combat-condition-details">
                            <summary>Efeitos das condições</summary>
                            {activeConditions(
                              sheetConditions,
                              p.conditions,
                            ).map((c) => (
                              <p key={c}>
                                <b>{c}:</b>{" "}
                                {conditionDefinitions.find((x) => x.name === c)
                                  ?.description || c}
                              </p>
                            ))}
                          </details>
                        )}
                      </li>
                    );
                  })}
                </ol>
              </>
            )}
            {area === "Histórico" && (
              <section className="combat-history">
                <h4>Rolagens da campanha</h4>
                {!game.state.rolls.some(
                  (r) => r.campaign_id === campaignId,
                ) && <p>Nenhuma rolagem registrada.</p>}
                {game.state.rolls
                  .filter((r) => r.campaign_id === campaignId)
                  .slice(0, 30)
                  .map((r) => (
                    <p key={r.id}>
                      <strong>
                        {r.label}: {r.total}
                      </strong>
                      <small>
                        {r.expression} · dados [{r.dice.join(", ")}] ·{" "}
                        {r.secret ? "mestre" : "visível"}
                      </small>
                    </p>
                  ))}
              </section>
            )}
          </>
        ) : (
          <p className="hint">
            Crie um combate para organizar iniciativa, rodadas e turnos.
          </p>
        )}
      </fieldset>
      {picker === "threat" && (
        <Modal
          title="Adicionar ameaça ao combate"
          wide
          onClose={() => setPicker(null)}
        >
          <fieldset className="combat-controls" disabled={busy}>
            <ThreatContent
              onChoose={(t) => void run(() => add(participantFromThreat(t)))}
            />
          </fieldset>
        </Modal>
      )}
      {picker === "agent" && (
        <Modal title="Personagens da campanha" onClose={() => setPicker(null)}>
          <fieldset disabled={busy} className="combat-controls">
            {agents.length ? (
              agents.map((a) => (
                <div className="combat-agent-choice" key={a.id}>
                  <strong>{a.name}</strong>
                  <button onClick={() => void run(() => addAgent(a))}>
                    Adicionar NEX {a.nex}
                  </button>
                </div>
              ))
            ) : (
              <p>Vincule as fichas à campanha no editor de personagem.</p>
            )}
          </fieldset>
        </Modal>
      )}
      {picker === "manual" && (
        <ManualParticipant
          busy={busy}
          onClose={() => setPicker(null)}
          onAdd={(p) => void run(() => add(p))}
        />
      )}
      {artPreview && (
        <ThreatArtViewer
          artId={artPreview.id}
          artwork={threatArtwork(artPreview.id, artOverrides)}
          name={artPreview.name}
          onClose={() => setArtPreview(null)}
        />
      )}
    </section>
  );
}
function ManualParticipant({
  busy,
  onClose,
  onAdd,
}: {
  busy: boolean;
  onClose: () => void;
  onAdd: (p: Participant) => void;
}) {
  const [name, setName] = useState(""),
    [pv, setPv] = useState(30),
    [defense, setDefense] = useState(15),
    [initiative, setInitiative] = useState(0);
  return (
    <Modal title="Participante avulso" onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onAdd({
            id: crypto.randomUUID(),
            name: name.trim(),
            pv,
            maxPv: pv,
            defense,
            initiative,
            hidden: true,
            conditions: "",
            initiativeTest: "1d20",
          });
        }}
      >
        <fieldset disabled={busy} className="combat-controls">
          <label>
            Nome
            <input
              required
              maxLength={100}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <div className="form-grid">
            <label>
              PV máximos
              <input
                required
                type="number"
                min={1}
                max={1000000}
                step={1}
                value={pv}
                onChange={(e) => setPv(Number(e.target.value))}
              />
            </label>
            <label>
              Defesa
              <input
                required
                type="number"
                min={0}
                max={1000000}
                step={1}
                value={defense}
                onChange={(e) => setDefense(Number(e.target.value))}
              />
            </label>
            <label>
              Iniciativa
              <input
                required
                type="number"
                min={-1000}
                max={10000}
                step={1}
                value={initiative}
                onChange={(e) => setInitiative(Number(e.target.value))}
              />
            </label>
          </div>
          <button className="primary">Adicionar participante</button>
        </fieldset>
      </form>
    </Modal>
  );
}
