import type { Config, Context } from "@netlify/functions";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { workspaceByKey } from "../../lib/knowledge.ts";
import { buildMcpServer } from "../../lib/mcp.ts";
import { hashIp, kickVia } from "../../lib/service.ts";

/** "claude-code/2.1.0 (...)" -> "claude-code" */
function clientName(req: Request): string {
  const ua = req.headers.get("user-agent") ?? "";
  const first = ua.split(/[\s/(]/)[0];
  return first && first.length <= 40 ? `${first} (MCP)` : "MCP agent";
}

export default async (req: Request, context: Context) => {
  const ws = await workspaceByKey(context.params.key ?? "");
  if (!ws) {
    return Response.json(
      { jsonrpc: "2.0", error: { code: -32001, message: "Unknown UnderStudy workspace. Check the URL from the Connect tab." }, id: null },
      { status: 404 },
    );
  }

  const server = buildMcpServer(ws, {
    ipHash: hashIp(context.ip),
    kick: kickVia(new URL(req.url).origin),
    clientName: clientName(req),
  });
  // Stateless: no session ids, JSON responses. Fits short-lived functions.
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  await server.connect(transport);
  try {
    return await transport.handleRequest(req);
  } finally {
    context.waitUntil(server.close());
  }
};

export const config: Config = {
  path: "/mcp/:key",
};
