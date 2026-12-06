import { createAuthClient } from "@neon/neon-js/auth";

const authUrl = import.meta.env.VITE_NEON_AUTH_URL;
if (!authUrl) {
  throw new Error("VITE_NEON_AUTH_URL não está configurada.");
}

export const authClient = createAuthClient(authUrl);

type SessionWithJwt = {
  token?: string;
  access_token?: string;
};

export async function getNeonAuthToken(required = true): Promise<string | null> {
  try {
    const result = await authClient.getSession();
    const session = result.data?.session as unknown as SessionWithJwt | undefined;
    const token = session?.token || session?.access_token;

    if (typeof token === "string" && token.length > 0) return token;
    if (!required) return null;
    throw new Error("AUTH_REQUIRED");
  } catch (error) {
    if (!required) return null;
    throw error;
  }
}
