/**
 * /api/mcp
 * ═══════════════════════════════════════════════════════════════════════════
 * Public Model Context Protocol (MCP) Server Endpoint for AI Agents
 *
 * Implements both:
 * 1. HTTP JSON-RPC 2.0 (POST /api/mcp)
 * 2. Server-Sent Events (SSE) stream (GET /api/mcp)
 *
 * Exposes live poker room searches, tournament series, and schedules
 * directly to external autonomous agents and reasoning engines (Claude Desktop,
 * Cursor, OpenAI, ChatGPT, Windsurf, custom agents).
 */
import { sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey.js';
import {
  handleMcpRpc,
  MCP_SERVER_INFO,
  MCP_TOOLS,
  MCP_PROMPTS,
  MCP_RESOURCE_TEMPLATES,
  buildA2AAgentCard,
} from '../../../src/lib/mcp/mcpServer.mjs';
import { originFrom } from '../../../src/lib/poker-near-me/seriesSeo.mjs';
import { getVenueStats } from '../../../src/lib/server/venueStats.mjs';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit.js';

// [2026-12-10, WH-E2] The SSE stream carries one endpoint event and then
// keepalives only, so it is closed after this long; an MCP client reconnects.
// It used to stay open until the function timed out, one anonymous held
// connection per request.
export const MCP_SSE_MAX_MS = 55_000;

// [2026-12-10, W1-E] The endpoint is public and every request used to run
// with no limit of any kind, and a JSON-RPC batch was taken at any length and
// run entry by entry: one POST of ten thousand `tools/call` entries ran ten
// thousand tool calls (each search fans out to an internal fetch, each equity
// call up to 50,000 iterations) in one function. Requests now take the public
// read limit per caller, and a batch holds at most MCP_MAX_BATCH entries.
export const MCP_MAX_BATCH = 20;

export default async function handler(req, res) {
  // CORS Headers for AI Agent clients
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, Accept');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (!applyRateLimit(req, res, LIMITS.read)) return;

  const origin = originFrom(req);
  // The room counts this response states: one live read (snapshot fallback), as /api/ai/facts serves.
  const venueStats = await getVenueStats();

  // SSE (Server-Sent Events) endpoint: GET /api/mcp or GET /api/mcp?transport=sse
  if (req.method === 'GET') {
    if (String(req.query?.format || '').toLowerCase() === 'a2a') {
      return res.status(200).json(buildA2AAgentCard(origin, venueStats));
    }

    const acceptHeader = String(req.headers.accept || '');
    const isSse = acceptHeader.includes('text/event-stream') || req.query.transport === 'sse';

    if (isSse) {
      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');

      // Send endpoint initialization event
      const endpointUri = `${origin}/api/mcp`;
      res.write(`event: endpoint\ndata: ${JSON.stringify({ endpoint: endpointUri })}\n\n`);

      // Keep alive heartbeat ping
      const keepAlive = setInterval(() => {
        if (!res.writableEnded) {
          res.write(': keepalive\n\n');
        }
      }, 15000);

      const closeStream = setTimeout(() => {
        clearInterval(keepAlive);
        if (!res.writableEnded) res.end();
      }, MCP_SSE_MAX_MS);

      req.on('close', () => {
        clearInterval(keepAlive);
        clearTimeout(closeStream);
      });

      return;
    }

    // Direct GET returns server capabilities and discovery information
    return res.status(200).json({
      name: MCP_SERVER_INFO.name,
      version: MCP_SERVER_INFO.version,
      packageVersion: MCP_SERVER_INFO.packageVersion,
      description: `Smarter.Poker Model Context Protocol (MCP) Server v2.2.0 exposing ${MCP_TOOLS.length} zero-auth deterministic poker mathematics, ICM/Chop, variance, GTO preflop, live cardroom, tax/staking, and TDA rules tools across 52 interactive calculators, ${MCP_PROMPTS.length} prompts, and ${MCP_RESOURCE_TEMPLATES.length} resource templates.`,
      protocolVersion: '2024-11-05',
      status: 'active',
      transport: ['http-jsonrpc', 'sse'],
      counts: {
        tools: MCP_TOOLS.length,
        prompts: MCP_PROMPTS.length,
        resourceTemplates: MCP_RESOURCE_TEMPLATES.length,
      },
      endpoints: {
        jsonrpc: `${origin}/api/mcp`,
        sse: `${origin}/api/mcp?transport=sse`,
        a2a_agent_card: `${origin}/api/mcp?format=a2a`,
        well_known: `${origin}/.well-known/mcp.json`,
        registry: `${origin}/.well-known/mcp-registry.json`,
        glama_directory: 'https://glama.ai/mcp/servers/Smarter-Poker/smarter-poker-mcp',
        glama_schema: 'https://glama.ai/mcp/servers/Smarter-Poker/smarter-poker-mcp/schema',
      },
      archival_identifiers: {
        mcp_doi: '10.5281/zenodo.24115636',
        mcp_doi_url: 'https://doi.org/10.5281/zenodo.24115636',
        datasets_doi: '10.5281/zenodo.24115647',
        datasets_doi_url: 'https://doi.org/10.5281/zenodo.24115647',
        zenodo_records: [
          'https://doi.org/10.5281/zenodo.24115647',
          'https://doi.org/10.5281/zenodo.24115636',
          'https://doi.org/10.5281/zenodo.24115447',
          'https://doi.org/10.5281/zenodo.24115452',
          'https://doi.org/10.5281/zenodo.24115453',
          'https://doi.org/10.5281/zenodo.24115454',
        ],
        mcp_swhid: 'swh:1:snp:02b8992833424620305edcfb730b3cf8add15747',
        datasets_swhid: 'swh:1:snp:ff23640ad24a3a825d320bae8621fd50ba58c16f',
      },
      tools_available: MCP_TOOLS.map((t) => t.name),
      tools: MCP_TOOLS,
      prompts: MCP_PROMPTS,
      resourceTemplates: MCP_RESOURCE_TEMPLATES,
      documentation: `${origin}/llms.txt`,
      openapi: `${origin}/api/openapi.json`,
    });
  }

  // JSON-RPC HTTP POST handler
  if (req.method === 'POST') {
    let body;
    if (typeof req.body === 'string') {
      try {
        body = JSON.parse(req.body || '{}');
      } catch {
        return res.status(400).json({
          jsonrpc: '2.0',
          id: null,
          error: {
            code: -32700,
            message: 'Parse error: Invalid JSON payload',
          },
        });
      }
    } else {
      body = req.body || {};
    }

    if (Array.isArray(body) && (body.length === 0 || body.length > MCP_MAX_BATCH)) {
      return res.status(400).json({
        jsonrpc: '2.0',
        id: null,
        error: { code: -32600, message: `Invalid Request: a batch holds 1 to ${MCP_MAX_BATCH} entries` },
      });
    }

    try {
      const rpcResponse = await handleMcpRpc(body, { origin, venueStats });
      return res.status(200).json(rpcResponse);
    } catch (err) {
      if (sendServiceKeyMissing(res, err)) return;
      const rpcId =
        !Array.isArray(body) && body && typeof body === 'object' && body.id !== undefined
          ? body.id
          : null;
      return res.status(500).json({
        jsonrpc: '2.0',
        id: rpcId,
        error: {
          code: -32603,
          message: 'Internal MCP server error',
        },
      });
    }
  }

  res.setHeader('Allow', 'GET, POST, OPTIONS');
  return res.status(405).json({ error: 'Method Not Allowed' });
}
