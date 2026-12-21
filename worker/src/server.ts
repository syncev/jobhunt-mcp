import { McpServer } from "@modelcontextprotocol/server";
import type { z } from "zod";
import type { Api } from "./tools";
import { runTool, tools } from "./tools";

export function createServer(api: Api): McpServer {
  const server = new McpServer({ name: "jobhunt-mcp", version: "0.1.0" });
  for (const tool of tools) {
    const inputSchema: z.ZodObject = tool.inputSchema;
    server.registerTool(tool.name, { description: tool.description, inputSchema }, async (args: unknown) =>
      runTool(tool.name, args, api),
    );
  }
  return server;
}
