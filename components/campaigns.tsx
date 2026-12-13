"use client";
import { ALTERNATE_FACE_ENABLED } from "@/lib/features";
import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Plus,
  ArrowRight,
  Swords,
  UsersRound,
  Eye,
  NotebookPen,
  Star,
} from "lucide-react";
import { useGame } from "./game-shell";
import dynamic from "next/dynamic";
import { useAct } from "./act-session";
import CampaignReputationBoard from "./act-board";
const ActMaster = dynamic(() => import("./act-master"));
const CampaignCombat = dynamic(() => import("./campaign-combat"));
import {useCampaignBonds, ReputationPanel} from "./campaign-bonds";
import CampaignEditor from "./campaign-editor";
import type { Campaign } from "@/lib/model";
import {
  deriveAlternateFace,
  isApocalypsisCampaign,
  refreshAlternateInheritance,
} from "@/lib/alternate";
import {
  getShareCredentials,
  createSharedAgentSync,
  inactiveInfection,
  loadSharedAgent,
  publishSharedAgent,
  saveSharedAgent,
  updateSharedInfection,
  type AlternateEdit,
  type InfectionStatus,
} from "@/lib/share";
import { startVisiblePolling } from "@/lib/polling";
import { campaignBonds, registerBondRoster } from "@/lib/campaign-bonds";
import { combatMasterKey } from "@/lib/shared-combat";
const areas = [
  ["Combate", Swords],
  ["Reputação", Star],
  ["Melancolia", Eye],
  ["Elenco", UsersRound],
  ["Campanha", NotebookPen],
] as const;
type Area = (typeof areas)[number][0];
export default function Campaigns() {
  const act = useAct();
  const [area, setArea] = useState<Area>("Combate");
  useEffect(() => {
    const ato = new URLSearchParams(window.location.search).get("ato");
    if (ato) {
      setSelected(ato);
      setArea("Reputação");
    }
  }, []);
  const game = useGame(),
    [edit, setEdit] = useState<Campaign | null>(null),
    [selected, setSelected] = useState<string | null>(null),
    [events, setEvents] = useState<AlternateEdit[]>([]),
    [infections, setInfections] = useState<Record<string, InfectionStatus>>({}),
    [seenAt, setSeenAt] = useState(""),
    [busyId, setBusyId] = useState<string | null>(null),
    [feedError, setFeedError] = useState(""),
    c =
      game.state.campaigns.find((x) => x.id === selected) ||
      game.state.campaigns[0];
  const campaignId = c?.id;
  const participantIds = game.state.agents
    .filter((a) => a.campaign_id === campaignId)
    .map((a) => a.id)
    .sort()
    .join(",");
  useEffect(() => {
    if (!campaignId || !game.ready || game.access.isPlayer) return;
    let active = true;
    setSeenAt(localStorage.getItem(`fenix.alternate.seen.${campaignId}`) || "");
    const subscriptions = participantIds
      .split(",")
      .filter(Boolean)
      .map((id) => {
        const token = getShareCredentials(id)?.masterToken;
        return {
          id,
          token,
          sync: token ? createSharedAgentSync(id, token, true) : null,
          events: [] as AlternateEdit[],
          infection: inactiveInfection,
        };
      });
    async function refresh() {
      const results = await Promise.allSettled(
        subscriptions.map(async (entry) => {
          const token = getShareCredentials(entry.id)?.masterToken;
          if (token !== entry.token) {
            entry.token = token;
            entry.sync = token
              ? createSharedAgentSync(entry.id, token, true)
              : null;
          }
          const payload = await entry.sync?.();
          if (payload?.alternate_edits) entry.events = payload.alternate_edits;
          if (payload?.infection) entry.infection = payload.infection;
          return payload != null;
        }),
      );
      if (!active) return;
      if (results.some((r) => r.status === "fulfilled" && r.value)) {
        setEvents(
          subscriptions
            .flatMap((entry) => entry.events)
            .sort((a, b) => b.created_at.localeCompare(a.created_at)),
        );
        setInfections(
          Object.fromEntries(
            subscriptions.map((entry) => [entry.id, entry.infection]),
          ),
        );
      }
      const failed = results.some((r) => r.status === "rejected");
      setFeedError(
        failed
          ? "Não foi possível atualizar todos os avisos. Verifique os links publicados neste navegador."
          : "",
      );
      if (failed) {
        const rejection = results.find((r) => r.status === "rejected");
        if (rejection?.status === "rejected") throw rejection.reason;
      }
      return results.some((r) => r.status === "fulfilled" && r.value);
    }
    setEvents([]);
    setInfections({});
    const stop = startVisiblePolling(refresh, 10000);
    return () => {
      active = false;
      stop();
    };
  }, [campaignId, game.ready, game.access.isPlayer, participantIds]);

  async function enableAlternate(agentId: string, campaign: Campaign) {
    if (!ALTERNATE_FACE_ENABLED || !isApocalypsisCampaign(campaign)) return;
    setBusyId(agentId);
    try {
      const local = game.state.agents.find((a) => a.id === agentId);
      if (!local || local.campaign_id !== campaign.id)
        throw Error("Adicione primeiro a ficha a esta campanha.");
      const credentials =
        getShareCredentials(agentId) || (await publishSharedAgent(local));
      const shared = await loadSharedAgent(agentId, credentials.masterToken);
      if (shared.role !== "master" || shared.agent.campaign_id !== campaign.id)
        throw Error(
          "A liberação exige a chave de mestre desta ficha e a mesma campanha.",
        );
      if (shared.agent.alternate)
        throw Error("Esta ficha já tem a face alternativa liberada.");
      const derived = deriveAlternateFace(shared.agent);
      const updated = {
        ...shared.agent,
        alternate: {
          approvedCampaignId: campaign.id,
          ...derived,
        },
      };
      const saved = await saveSharedAgent(
        updated,
        credentials.masterToken,
        shared.agent,
      );
      await game.save("agents", saved);
      game.setNotice(
        "Face NEX 35 liberada. O jogador pode usar o botão “Assumir face NEX 35” ou tocar duas vezes no retrato.",
      );
      setEvents((prev) => [
        {
          id: crypto.randomUUID(),
          agent_id: agentId,
          actor: "master",
          summary: "Face NEX 35 liberada",
          created_at: new Date().toISOString(),
        },
        ...prev,
      ]);
    } catch (error) {
      game.setNotice((error as Error).message);
    } finally {
      setBusyId(null);
    }
  }
  async function refreshInheritance(agentId: string, campaign: Campaign) {
    if (!ALTERNATE_FACE_ENABLED) return;
    setBusyId(agentId);
    try {
      const token = getShareCredentials(agentId)?.masterToken;
      if (!token)
        throw Error(
          "Esta ficha exige a chave de mestre salva neste navegador.",
        );
      const shared = await loadSharedAgent(agentId, token);
      if (shared.role !== "master" || shared.agent.campaign_id !== campaign.id)
        throw Error(
          "Somente o mestre desta campanha pode atualizar a herança.",
        );
      const updated = refreshAlternateInheritance(shared.agent);
      const before = shared.agent.alternate!.face.inventory;
      const after = updated.alternate!.face.inventory;
      const saved = await saveSharedAgent(updated, token, shared.agent);
      await game.save("agents", saved);
      const rituals = after.filter(
        (entry) =>
          entry.kind === "Ritual" &&
          !before.some((item) => item.id === entry.id),
      ).length;
      const powers = after.filter((entry) => entry.kind === "Poder").length;
      game.setNotice(
        `Herança atualizada: ${rituals} rituais incluídos e ${powers} poderes nesta face. Nome, aparência e demais edições preservados.`,
      );
    } catch (error) {
      game.setNotice((error as Error).message);
    } finally {
      setBusyId(null);
    }
  }
  async function setInfectionEnabled(
    agentId: string,
    campaign: Campaign,
    enabled: boolean,
  ) {
    setBusyId(agentId);
    try {
      const local = game.state.agents.find((agent) => agent.id === agentId);
      if (!local || local.campaign_id !== campaign.id)
        throw Error("Adicione primeiro o personagem a esta campanha.");
      const credentials =
        getShareCredentials(agentId) || (await publishSharedAgent(local));
      const shared = await loadSharedAgent(agentId, credentials.masterToken);
      if (shared.role !== "master" || shared.agent.campaign_id !== campaign.id)
        throw Error("Somente o mestre desta campanha pode liberar Infecção.");
      const status = await updateSharedInfection(
        agentId,
        credentials.masterToken,
        enabled ? "enable" : "disable",
      );
      setInfections((current) => ({ ...current, [agentId]: status }));
      game.setNotice(
        enabled
          ? "Infecção liberada para a ficha NEX 35."
          : "Barra de Infecção desativada.",
      );
    } catch (error) {
      game.setNotice((error as Error).message);
    } finally {
      setBusyId(null);
    }
  }
  async function finishRelationScene(campaign: Campaign) {
    if (
      !window.confirm(
        "Encerrar as relações ativas dos personagens desta campanha? Os usos consumidos não serão recuperados.",
      )
    )
      return;
    setBusyId(campaign.id);
    try {
      const agents = game.state.agents.filter(
        (a) => a.campaign_id === campaign.id,
      );
      const results = await Promise.allSettled(
        agents.map(async (a) => {
          const token = getShareCredentials(a.id)?.masterToken;
          if (!token) throw Error("Chave de mestre ausente.");
          await campaignBonds(a.id, token, "finish");
        }),
      );
      game.setNotice(
        results.some((r) => r.status === "rejected")
          ? "Não foi possível encerrar todas as relações. Confira os links compartilhados."
          : "Cena encerrada: relações ativas desativadas.",
      );
    } finally {
      setBusyId(null);
    }
  }
  async function syncBondRoster(campaign: Campaign) {
    setBusyId(campaign.id);
    try {
      const agents = game.state.agents.filter(
        (a) => a.campaign_id === campaign.id,
      );
      if (!agents.length)
        throw Error("Adicione personagens à campanha primeiro.");
      const keys = [];
      for (const agent of agents) {
        const key =
          getShareCredentials(agent.id) || (await publishSharedAgent(agent));
        keys.push({ agentId: agent.id, masterToken: key.masterToken });
      }
      const count = await registerBondRoster(
        campaign.id,
        combatMasterKey(campaign.id, true)!,
        keys,
      );
      game.setNotice(
        `${count} personagens sincronizados. Relações disponíveis e reputação oculta por padrão.`,
      );
    } catch (e) {
      game.setNotice((e as Error).message);
    } finally {
      setBusyId(null);
    }
  }
  if (!game.access.ready || !game.ready) return <p>Carregando campanhas…</p>;
  if (game.access.isPlayer)
    return (
      <div className="page">
        <h1>Minha campanha</h1>
        {act.board ? (
          <CampaignReputationBoard board={act.board} />
        ) : (
          <p>
            {act.sync
              ? "Nenhum ato disponível para esta ficha."
              : "Consultando acesso à campanha…"}
          </p>
        )}
        <p role="status">
          {act.error || (act.sync && "Sincronizado às " + act.sync)}{" "}
          <button onClick={act.refresh}>Atualizar</button>
        </p>
      </div>
    );
  return (
    <div className="page gm-workspace">
      <header className="gm-workspace-header">
        <div>
          <h1>Mesa do mestre</h1>
          {game.state.campaigns.length > 0 && (
            <label className="gm-campaign-select">
              Campanha
              <select
                value={campaignId || ""}
                onChange={(event) => {
                  setSelected(event.target.value);
                  setArea("Combate");
                }}
              >
                {game.state.campaigns.map((table) => (
                  <option key={table.id} value={table.id}>
                    {table.name}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        <button
          onClick={() =>
            setEdit({
              id: crypto.randomUUID(),
              name: "",
              description: "",
              element: "Medo",
              notes: "",
              rules: "Básico",
            })
          }
        >
          <Plus size={16} /> Nova campanha
        </button>
      </header>
      {c ? (
        <div key={c.id}>
          <nav className="gm-workspace-nav" aria-label="Ferramentas do mestre">
            {areas.filter(([name])=>game.role!=="guest" || (name!=="Melancolia" && (name!=="Reputação" || c.reputation))).map(([name, Icon]) => (
              <button
                key={name}
                aria-pressed={area === name}
                onClick={() => setArea(name)}
              >
                <Icon size={17} />
                {name}
              </button>
            ))}
          </nav>
          <section hidden={area !== "Combate"} className="gm-pane">
            <CampaignCombat campaignId={c.id} />
          </section>
          {game.role==="owner" && <ActMaster
            id={c.id}
            area={area === "Reputação" || area === "Melancolia" ? area : null}
          />}
          {game.role==="guest" && c.reputation && area==="Reputação" && <section className="panel"><h2>Reputação da mesa</h2><button disabled={!!busyId} onClick={()=>void syncBondRoster(c)}>Sincronizar elenco</button>{game.state.agents.filter(a=>a.campaign_id===c.id).map(a=><GuestReputation key={a.id} id={a.id} name={a.name} campaign={c.id}/>)}</section>}
          {area === "Elenco" && (
            <section className="panel gm-pane">
              <h2>Elenco</h2>
              {(game.role==="owner" || c.relations) && <details className="gm-disclosure">
                <summary>Relações entre personagens</summary>
                <div className="actions">
                  <button
                    disabled={busyId === c.id}
                    onClick={() => void syncBondRoster(c)}
                  >
                    Sincronizar elenco para relações
                  </button>
                  <button
                    disabled={busyId === c.id}
                    onClick={() => void finishRelationScene(c)}
                  >
                    Encerrar relações da cena
                  </button>
                </div>
              </details>}
              {!game.state.agents.some((a) => a.campaign_id === c.id) && (
                <p>
                  Vincule os personagens a esta campanha pelo editor de ficha.
                </p>
              )}
              {game.state.agents
                .filter((a) => a.campaign_id === c.id)
                .map((a) => (
                  <div className="campaign-face-row" key={a.id}>
                    <Link className="campaign-agent" href={"/agentes/" + a.id}>
                      <span>
                        {a.name}
                        <small>{a.className}</small>
                      </span>
                      <ArrowRight size={17} />
                    </Link>
                    {ALTERNATE_FACE_ENABLED &&
                      isApocalypsisCampaign(c) &&
                      !game.access.isPlayer &&
                      (a.alternate ? (
                        <button
                          disabled={busyId === a.id}
                          title="Inclui rituais elegíveis adicionados depois da liberação e seleciona metade dos poderes originais; preserva outras edições."
                          onClick={() => void refreshInheritance(a.id, c)}
                        >
                          {busyId === a.id
                            ? "Atualizando…"
                            : "Atualizar herança NEX 35"}
                        </button>
                      ) : (
                        <button
                          disabled={busyId === a.id}
                          onClick={() => void enableAlternate(a.id, c)}
                        >
                          {busyId === a.id
                            ? "Liberando…"
                            : "Liberar face NEX 35"}
                        </button>
                      ))}
                    {!game.access.isPlayer &&
                      (a.nex === 35 ||
                        (ALTERNATE_FACE_ENABLED &&
                          a.alternate?.face.nex === 35)) && (
                        <div className="campaign-infection-action">
                          <small>
                            Infecção:{" "}
                            {infections[a.id]?.enabled
                              ? `${infections[a.id].value}/100`
                              : "não liberada"}
                          </small>
                          <button
                            disabled={busyId === a.id}
                            onClick={() =>
                              void setInfectionEnabled(
                                a.id,
                                c,
                                !infections[a.id]?.enabled,
                              )
                            }
                          >
                            {busyId === a.id
                              ? "Salvando…"
                              : infections[a.id]?.enabled
                                ? "Desativar Infecção"
                                : "Liberar Infecção"}
                          </button>
                        </div>
                      )}
                  </div>
                ))}
              {ALTERNATE_FACE_ENABLED &&
                isApocalypsisCampaign(c) &&
                !game.access.isPlayer && (
                  <section
                    className="alternate-feed"
                    aria-label="Alterações da face NEX 35"
                  >
                    <div className="section-title">
                      <h3>Alterações da face NEX 35</h3>
                      {events.some((event) => event.created_at > seenAt) && (
                        <button
                          onClick={() => {
                            const date = events[0].created_at;
                            localStorage.setItem(
                              `fenix.alternate.seen.${c.id}`,
                              date,
                            );
                            setSeenAt(date);
                          }}
                        >
                          Marcar como lidas (
                          {
                            events.filter((event) => event.created_at > seenAt)
                              .length
                          }
                          )
                        </button>
                      )}
                    </div>
                    <p className="hint">
                      Atualização automática a cada 10 segundos para fichas
                      compartilhadas com sua chave de mestre.
                    </p>
                    {feedError && (
                      <p role="alert" className="error">
                        {feedError}
                      </p>
                    )}
                    {events.length ? (
                      events.slice(0, 30).map((event) => (
                        <article
                          key={event.id}
                          className={
                            event.created_at > seenAt ? "alternate-unread" : ""
                          }
                        >
                          <strong>
                            {game.state.agents.find(
                              (a) => a.id === event.agent_id,
                            )?.name || "Agente"}
                          </strong>
                          <span>
                            {event.summary} ·{" "}
                            {event.actor === "player" ? "jogador" : "mestre"}
                          </span>
                          <time dateTime={event.created_at}>
                            {new Date(event.created_at).toLocaleString("pt-BR")}
                          </time>
                        </article>
                      ))
                    ) : (
                      <p className="muted">
                        Nenhuma edição registrada nessa face.
                      </p>
                    )}
                  </section>
                )}
            </section>
          )}
          {area === "Campanha" && (
            <section className="panel gm-pane">
              <div className="section-title">
                <h2>{c.name}</h2>
                <button onClick={() => setEdit(c)}>Editar campanha</button>
              </div>
              <p className="prose">{c.description}</p>
              <h3>Anotações</h3>
              <p className="prose">{c.notes || "Nenhuma anotação."}</p>
            </section>
          )}
        </div>
      ) : (
        <section className="empty">
          <h2>Crie sua primeira campanha</h2>
        </section>
      )}
      {edit && (
        <CampaignEditor
          campaign={edit}
          onClose={() => setEdit(null)}
          onSave={async (c) => {
            await game.save("campaigns", c);
            setSelected(c.id);
          }}
        />
      )}
    </div>
  );
}

function GuestReputation({id,name,campaign}:{id:string;name:string;campaign:string}){
 const bonds=useCampaignBonds(id,getShareCredentials(id)?.masterToken || null,campaign);
 return <div><h3>{name}</h3><ReputationPanel {...bonds} master/></div>;
}
