// Signing in to an agent, for the CLI, the server and the browser alike: no Node imports.
import type { AgentId } from "./agent.ts";

/** What to run in a terminal to sign in. */
export const LOGIN: Record<AgentId, string> = { claude: "claude auth login", codex: "codex login" };

/** "unknown": an older version that cannot tell, or no answer. Whether the account has usage left only shows when it is used. */
export type SignIn = "in" | "out" | "unknown";
