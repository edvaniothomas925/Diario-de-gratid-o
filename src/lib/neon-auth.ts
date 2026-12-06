import { createAuthClient } from "@neon/neon-js/auth";
import { BetterAuthReactAdapter } from "@neon/neon-js/auth/react/adapters";

export const isNeonAuthConfigured = Boolean(import.meta.env.VITE_NEON_AUTH_URL);
const authUrl = import.meta.env.VITE_NEON_AUTH_URL || "https://neon-auth-not-configured.invalid";

// The fallback keeps Vercel Preview builds renderable when Neon production-only
// variables are not present. Authentication methods fail explicitly until configured.
export const authClient = createAuthClient(authUrl, {
  adapter: BetterAuthReactAdapter({
    fetchOptions: { credentials: "include" },
  }),
});

type SessionWithJwt = {
  token?: string;
  access_token?: string;
};

export async function getNeonAuthToken(required = true): Promise<string | null> {
  if (!isNeonAuthConfigured) {
    if (!required) return null;
    throw new Error("NEON_AUTH_NOT_CONFIGURED");
  }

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
