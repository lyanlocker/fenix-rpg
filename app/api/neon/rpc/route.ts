import {authorizeRpc} from "@/lib/server/master-permissions";
import {entry, masterDb, masterRole} from "@/lib/server/master-access";
import {
  assertSameOrigin,
  readBoundedJson,
  SyncError,
} from "@/lib/server/github-session";
import { neonEnabled, neonRpc, RpcError } from "@/lib/server/neon-rpc";

export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store" };

export async function POST(request: Request) {
  try {
    if (!neonEnabled())
      throw new RpcError("Backend alternativo indisponível.", 503);
    assertSameOrigin(request);
    const payload = await readBoundedJson(request, 4_000_000);
    if (!payload || typeof payload !== "object" || Array.isArray(payload))
      throw new RpcError("Envio inválido.", 400);
    const input = payload as Record<string, unknown>;
    if (
      typeof input.name !== "string" ||
      !Object.hasOwn(input, "body") ||
      Object.keys(input).some((key) => key !== "body" && key !== "name")
    )
      throw new RpcError("Envio inválido.", 400);
    if(!input.body || typeof input.body!=="object" || Array.isArray(input.body)) throw new RpcError("Argumentos inválidos.",400);
    const args=input.body as Record<string,unknown>;
    const override=await authorizeRpc(request,input.name,args);
    if(override)return Response.json(override.result,{headers});
    if(input.name==="fenix_publish_agent" && masterRole(request)==="guest"){
      const [row]=await masterDb()`select fenix_masters.guest_link(${(args.agent_data as {id:string}).id}::uuid,false) as result`;
      return Response.json(row.result,{headers});
    }
    const result=await neonRpc(input.name, input.body);
    if(input.name==="fenix_campaign_bonds" && result && typeof result==="object"){
      const agent=await entry("agents",args.requested_agent_id);
      if(agent){
        const room=await entry("campaigns",agent.campaign_id);
        return Response.json({...result,relationsEnabled:room?.relations===true,...(!room?.relations?{allies:[],activeDie:null,activeAlly:null,used:false}:{}),...(!room?.reputation?{reputation:null}:{})},{headers});
      }
    }
    return Response.json(result,{headers});
  } catch (error) {
    if (error instanceof SyncError || error instanceof RpcError)
      return Response.json(
        { message: error.message },
        { status: error.status, headers },
      );
    return Response.json(
      { message: "Operação indisponível." },
      { status: 503, headers },
    );
  }
}
