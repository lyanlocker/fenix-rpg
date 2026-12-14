"use client";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  useMemo,
  type ReactNode,
} from "react";
import dynamic from "next/dynamic";
const PlayerCombat = dynamic(() => import("./player-combat"));
import { ActSession, useAct } from "./act-session";
import { getShareCredentials } from "@/lib/share";
import Link from "next/link";
import {masterApi, useAccountStorage, type WorkspaceRole} from "@/lib/master-client";
import { usePathname } from "next/navigation";
import {
  Flame,
  X,
  UsersRound,
  BookOpen,
  Skull,
  Layers,
  ShieldCheck,
} from "lucide-react";
import { ExperienceProvider } from "./experience";
import { useStore } from "@/lib/use-store";
import { useThreatLibrary } from "@/lib/use-threat-library";
import { mergeThreatCatalog } from "@/lib/threat-library";
import type { Threat } from "@/lib/threats";
import {
  accessHref as buildAccessHref,
  parseAccessMode,
  type AccessMode,
} from "@/lib/access";
type GameContext = ReturnType<typeof useStore> & {
  role: WorkspaceRole;
  sheetFear: { id: string; loss: number; conditions?: string } | null;
  setSheetFear: (
    value: { id: string; loss: number; conditions?: string } | null,
  ) => void;
  threatLibrary: ReturnType<typeof useThreatLibrary>;
  allThreats: Threat[];
  access: AccessMode;
  accessHref: (path: string) => string;
};
const Context = createContext<GameContext | null>(null);
export function useGame() {
  const game = useContext(Context);
  if (!game) throw Error("Contexto indisponível");
  return game;
}
export default function GameShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const [role,setRole]=useState<WorkspaceRole|null>(null);
  useEffect(()=>{
    if(path==="/entrar" || path==="/apresentacao")return;
    let live=true;
    if(new URLSearchParams(window.location.search).get("mode")==="player"){useAccountStorage("player");setRole("player");return;}
    void masterApi<{role:"guest"|"owner"|null}>(undefined,"/api/mestres/acesso").then(r=>{
      if(!live)return;
      if(!r.role){window.location.replace("/entrar");return;}
      useAccountStorage(r.role);setRole(r.role);
    }).catch(()=>{if(live)window.location.replace("/entrar");});return ()=>{live=false;};
  },[path]);
  if(path==="/apresentacao" || path==="/entrar") return children;
  if(!role)return <main className="panel">Verificando acesso…</main>;
  return <WorkspaceShell key={role} role={role}>{children}</WorkspaceShell>;
}

function WorkspaceShell({ children, role }: { children: ReactNode; role:WorkspaceRole }) {
  const game = useStore(role),
    path = usePathname(),
    [sheetFear, setSheetFear] = useState<{
      id: string;
      loss: number;
      conditions?: string;
    } | null>(null),
    [access, setAccess] = useState<AccessMode>({
      ready: false,
      isPlayer: false,
      agentId: null,
      shareToken: null,
    });
  useEffect(() => {
    setAccess(parseAccessMode(window.location.search));
  }, [path]);
  function accessHref(target: string) {
    return buildAccessHref(target, access);
  }
  const threatLibrary = useThreatLibrary(access.ready && role === "owner");
  const allThreats = useMemo(
    () => mergeThreatCatalog(game.state.threats, threatLibrary.library.threats),
    [game.state.threats, threatLibrary.library.threats],
  );
  useEffect(()=>{
    if(role!=="owner" || !game.ready)return;
    const threats=[...new Map([...game.state.threats,...threatLibrary.library.threats].map(t=>[t.id,t])).values()];
    if(threats.length)void masterApi({action:"catalog",threats}).catch(()=>game.setNotice("Não foi possível atualizar as criaturas do convidado."));
  },[role,game.ready,game.state.threats,threatLibrary.library]);
  const value: GameContext = {
    ...game, role, sheetFear, setSheetFear,
    access,
    accessHref,
    threatLibrary,
    allThreats,
  };
  const sheetId = access.ready
    ? access.isPlayer
      ? access.agentId
      : path.match(/^\/agentes\/([a-f0-9-]{36})$/i)?.[1] || null
    : null;
  const token = access.isPlayer
    ? access.shareToken
    : sheetId
      ? getShareCredentials(sheetId)?.masterToken || null
      : null;
  return (
    <ExperienceProvider showSettings={access.ready && !access.isPlayer}>
      <Context.Provider value={value}>
        <ActSession
          key={(sheetId || "") + token}
          id={sheetId}
          token={token}
          present={access.isPlayer}
        >
          <a className="skip" href="#content">
            Ir ao conteúdo
          </a>
          <header className="topbar">
            <Link
              className="logo"
              href={accessHref(
                access.isPlayer && access.agentId
                  ? `/agentes/${access.agentId}`
                  : "/",
              )}
            >
              <Flame size={24} />
              <span>
                FÊNIX<small>ARQUIVOS DO IMPOSSÍVEL</small>
              </span>
              <b className="version-tag">3.3.1</b>
            </Link>
            <nav aria-label="Principal">
              {(access.isPlayer && access.agentId
                ? [[`/agentes/${access.agentId}`, "Minha ficha"]]
                : [
                    ["/", "Agentes"],
                    ["/campanhas", "Campanhas"],
                    ["/biblioteca", "Biblioteca"],
                    ["/ameacas", "Ameaças"],
                  ]
              ).map(([url, label]) => (
                <Link
                  key={url}
                  href={accessHref(url)}
                  className={
                    (
                      url === "/"
                        ? !path.startsWith("/campanhas") &&
                          !path.startsWith("/biblioteca") &&
                          !path.startsWith("/ameacas")
                        : path.startsWith(url)
                    )
                      ? "active"
                      : ""
                  }
                >
                  {url === "/campanhas" ? (
                    <Layers size={16} />
                  ) : url === "/biblioteca" ? (
                    <BookOpen size={16} />
                  ) : url === "/ameacas" ? (
                    <Skull size={16} />
                  ) : (
                    <UsersRound size={16} />
                  )}
                  {label}
                </Link>
              ))}
              {access.isPlayer && (
                <ActCampaignLink
                  href={accessHref("/campanhas")}
                  active={path === "/campanhas"}
                />
              )}
            </nav>
          </header>
          {role === "player" ? (
            <div className="mode">
              <ShieldCheck size={12} />
              Modo jogador · ficha compartilhada e sincronizada
            </div>
          ) : (
            <div className="mode master-mode">
              <ShieldCheck size={12} />
              <span>
                {role === "guest"
                  ? "Mestre convidado"
                  : "Mestre resoluto · Lyan"}
              </span>
              {role === "owner" && (
                <Link href="/mestres">Painel do mestre</Link>
              )}
              <button
                onClick={async () => {
                  await masterApi({ action: "logout" }, "/api/mestres/acesso");
                  window.location.replace("/entrar");
                }}
              >
                Sair
              </button>
            </div>
          )}
          {game.notice && (
            <div role="alert" className="notice">
              {game.notice}
              <button
                aria-label="Dispensar aviso"
                onClick={() => game.setNotice("")}
              >
                <X size={16} />
              </button>
            </div>
          )}
          {access.isPlayer &&
            access.agentId &&
            access.shareToken &&
            game.state.agents.find((a) => a.id === access.agentId) && (
              <PlayerCombat
                key={access.agentId}
                agent={game.state.agents.find((a) => a.id === access.agentId)!}
                token={access.shareToken}
              />
            )}
          <main id="content">{children}</main>
          <footer className="site-footer">
            FÊNIX 3.3.1 · Toda história deixa uma marca.
            <span>Fichas de Ordem Paranormal · Projeto independente</span>
          </footer>
        </ActSession>
      </Context.Provider>
    </ExperienceProvider>
  );
}

function ActCampaignLink({ href, active }: { href: string; active: boolean }) {
  const { board } = useAct();
  return board ? (
    <Link href={href} className={active ? "active" : ""}>
      <Layers size={16} />
      Minha campanha
    </Link>
  ) : null;
}
