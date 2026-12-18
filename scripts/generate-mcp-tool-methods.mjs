#!/usr/bin/env node
/**
 * Writes public/.well-known/mcp-tool-methods.json from the MCP server itself.
 *
 *   node scripts/generate-mcp-tool-methods.mjs --write
 *   node scripts/generate-mcp-tool-methods.mjs --check
 *
 * The file says which MCP tools return a rule of thumb and carries worked
 * examples computed by the tools. The smarter-poker-mcp repository reads it
 * to check its own README and embedded descriptions. Never edit it by hand.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MCP_TOOLS, executeMcpTool } from '../src/lib/mcp/mcpServer.mjs';
import { buildToolMethodManifest } from '../src/lib/mcp/toolMethodLabels.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const MANIFEST_PATH = path.join(ROOT, 'public', '.well-known', 'mcp-tool-methods.json');

export async function renderManifest() {
  const manifest = await buildToolMethodManifest({ tools: MCP_TOOLS, executeMcpTool });
  return `${JSON.stringify(manifest, null, 2)}\n`;
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isMain) {
  const text = await renderManifest();
  if (process.argv.includes('--write')) {
    fs.writeFileSync(MANIFEST_PATH, text);
    console.log('Updated public/.well-known/mcp-tool-methods.json');
  } else {
    const current = fs.existsSync(MANIFEST_PATH) ? fs.readFileSync(MANIFEST_PATH, 'utf8') : '';
    if (current !== text) {
      console.error('public/.well-known/mcp-tool-methods.json is stale. Run node scripts/generate-mcp-tool-methods.mjs --write');
      process.exit(1);
    }
    console.log('mcp-tool-methods.json is current');
  }
}
