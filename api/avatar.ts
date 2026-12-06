import { authenticateRequest, assertSameOrigin, sendJson } from "./_lib/server";

export const config = {
  api: {
    bodyParser: {
      sizeLimit: "350kb",
    },
  },
};

type CloudflareImageResponse = {
  success?: boolean;
  errors?: Array<{ message?: string }>;
  result?: {
    id?: string;
    variants?: string[];
  };
};

function validImageSignature(bytes: Buffer, mime: string): boolean {
  if (mime === "image/jpeg") return bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (mime === "image/png") return bytes.length > 8 &&
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
    bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a;
  if (mime === "image/webp") return bytes.length > 12 &&
    bytes.toString("ascii", 0, 4) === "RIFF" &&
    bytes.toString("ascii", 8, 12) === "WEBP";
  return false;
}

export default async function handler(req: any, res: any) {
  try {
    if (req.method !== "POST") return sendJson(res, 405, { error: "Método não permitido." });
    assertSameOrigin(req);
    const principal = await authenticateRequest(req, true);

    const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
    const apiToken = process.env.CLOUDFLARE_API_TOKEN;
    if (!accountId || !apiToken) {
      return sendJson(res, 503, { error: "O armazenamento de imagens ainda não está configurado." });
    }

    const dataUrl = typeof req.body?.image === "string" ? req.body.image : "";
    const match = dataUrl.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/i);
    if (!match) return sendJson(res, 400, { error: "Formato inválido. Usa uma imagem PNG, JPEG ou WebP." });

    const mime = match[1].toLowerCase();
    const bytes = Buffer.from(match[2], "base64");
    if (!bytes.length || bytes.length > 250 * 1024 || !validImageSignature(bytes, mime)) {
      return sendJson(res, 400, { error: "A imagem é inválida ou ultrapassa o limite de 250 KB." });
    }

    const extension = mime === "image/jpeg" ? "jpg" : mime === "image/png" ? "png" : "webp";
    const form = new FormData();
    form.set("file", new Blob([new Uint8Array(bytes)], { type: mime }), `avatar.${extension}`);
    form.set("requireSignedURLs", "false");
    form.set("creator", principal.appUid);
    form.set("metadata", JSON.stringify({ purpose: "diario-gratidao-avatar" }));

    const cloudflareResponse = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/images/v1`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${apiToken}` },
        body: form,
      },
    );
    const cloudflareResult = await cloudflareResponse.json().catch(() => ({})) as CloudflareImageResponse;
    const variants = Array.isArray(cloudflareResult.result?.variants)
      ? cloudflareResult.result.variants
      : [];
    const url = variants.find((value) => value.endsWith("/public")) || variants[0];

    if (!cloudflareResponse.ok || !cloudflareResult.success || !cloudflareResult.result?.id || !url) {
      console.error("Cloudflare Images upload failed with status:", cloudflareResponse.status);
      return sendJson(res, 502, { error: "Não foi possível guardar a imagem. Confirma o Cloudflare Images e a permissão Images Write do token." });
    }

    return sendJson(res, 200, { id: cloudflareResult.result.id, url });
  } catch (error: any) {
    const status = Number(error?.statusCode) || 500;
    if (status >= 500) console.error("Avatar upload error:", error?.message || "unknown error");
    return sendJson(res, status, {
      error: status >= 500 ? "Não foi possível carregar a imagem agora." : error?.message || "Pedido inválido.",
      code: error?.code || "AVATAR_UPLOAD_FAILED",
    });
  }
}
