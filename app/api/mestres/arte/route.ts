import {
  assertSameOrigin,
  readBoundedJson,
  SyncError,
} from "@/lib/server/github-session";
import { prepareThreatImage } from "@/lib/server/github-threats";
import { masterDb, requireMaster } from "@/lib/server/master-access";
import { createHash } from "node:crypto";

// Images use unguessable, content-addressed URLs so player and presentation screens
// can display the image without obtaining a master's session or a sheet key.
export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get("id");
  if (!id || !/^[a-f0-9]{64}$/.test(id))
    return new Response(null, { status: 404 });
  const [row] =
    await masterDb()`select image from fenix_masters.art where digest=${id}`;
  return row
    ? new Response(Buffer.from(row.image, "base64"), {
        headers: {
          "Content-Type": "image/webp",
          "X-Content-Type-Options": "nosniff",
          "Cache-Control": "private, max-age=86400",
        },
      })
    : new Response(null, { status: 404 });
}
export async function POST(req: Request) {
  try {
    assertSameOrigin(req);
    requireMaster(req);
    const input = (await readBoundedJson(req, 2_350_000)) as { image: string };
    if (typeof input.image !== "string")
      throw new SyncError("Imagem inválida.", 400);
    const { files } = await prepareThreatImage(input.image);
    const bytes = files[0].data,
      id = createHash("sha256").update(bytes).digest("hex");
    await masterDb()`insert into fenix_masters.art(digest,image) values(${id},${bytes.toString("base64")}) on conflict do nothing`;
    return Response.json({ artId: "mesa-" + id });
  } catch (error) {
    return Response.json(
      {
        error:
          error instanceof SyncError
            ? error.message
            : "Não foi possível salvar a imagem.",
      },
      { status: error instanceof SyncError ? error.status : 400 },
    );
  }
}
