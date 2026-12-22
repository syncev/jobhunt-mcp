import { createMcpHandler } from "agents/mcp/server";
import { createApiClient } from "./api";
import { isAuthorized } from "./auth";
import { createServer } from "./server";

export interface Env {
  MCP_TOKEN: string;
  API_URL: string;
  API_KEY: string;
}

const MCP_PATH = "/mcp";

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname !== MCP_PATH) return new Response("Not found", { status: 404 });
    if (request.method === "OPTIONS") return new Response(null, { status: 204 });
    if (!(await isAuthorized(request, env.MCP_TOKEN))) {
      return new Response("Unauthorized", { status: 401, headers: { "WWW-Authenticate": 'Bearer realm="mcp"' } });
    }
    if (!env.API_URL || !env.API_KEY) return new Response("Server not configured", { status: 500 });
    const api = createApiClient({ url: env.API_URL, key: env.API_KEY });
    const handler = createMcpHandler(() => createServer(api), { route: MCP_PATH, corsOptions: false });
    return handler(request, env, ctx);
  },
} satisfies ExportedHandler<Env>;
