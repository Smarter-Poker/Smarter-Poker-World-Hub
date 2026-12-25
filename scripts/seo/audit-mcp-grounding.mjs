#!/usr/bin/env node
/**
 * AI & MCP Grounding Discovery Auditor (Phase 71)
 *
 * Verifies all public AI & MCP machine-discovery manifests under public/.well-known/
 * and public/llms*.txt so Smithery, Glama, PulseMCP, mcp.so, ChatGPT, Claude,
 * Perplexity, and Google AI Overviews always read valid, consistent metadata.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '../..');

const checks = [];
let failures = 0;

function check(name, ok, detail = '') {
  checks.push({ name, ok, detail });
  if (!ok) failures += 1;
}

function readJson(rel) {
  const abs = path.join(ROOT, rel);
  if (!fs.existsSync(abs)) return null;
  return JSON.parse(fs.readFileSync(abs, 'utf8'));
}

const mcpJson = readJson('public/.well-known/mcp.json');
check('public/.well-known/mcp.json valid JSON', Boolean(mcpJson));
if (mcpJson) {
  check(
    'mcp.json endpoint is https://smarter.poker/api/mcp',
    mcpJson.endpoints?.http === 'https://smarter.poker/api/mcp',
    String(mcpJson.endpoints?.http || '')
  );
  check(
    'mcp.json tools_count matches tools.length (>= 74)',
    Number(mcpJson.tools_count) >= 74 && mcpJson.tools?.length === mcpJson.tools_count,
    `tools_count=${mcpJson.tools_count}, tools.length=${mcpJson.tools?.length}`
  );
}

const aiFacts = readJson('public/.well-known/ai-facts.json');
check('public/.well-known/ai-facts.json valid JSON', Boolean(aiFacts));
if (aiFacts) {
  const count = Number(aiFacts.entity?.mcpToolsCount || aiFacts.counts?.mcpToolsCount || aiFacts.mcpToolsCount || 0);
  check(
    'ai-facts.json declares mcpToolsCount >= 74',
    count >= 74,
    `mcpToolsCount=${count}`
  );
}

const mcpRegistry = readJson('public/.well-known/mcp-registry.json');
check('public/.well-known/mcp-registry.json valid JSON', Boolean(mcpRegistry));

const agentJson = readJson('public/.well-known/agent.json');
check('public/.well-known/agent.json valid JSON', Boolean(agentJson));

for (const rel of ['public/llms.txt', 'public/llms-full.txt']) {
  const abs = path.join(ROOT, rel);
  const exists = fs.existsSync(abs);
  const content = exists ? fs.readFileSync(abs, 'utf8') : '';
  check(
    `${rel} present and references /api/mcp & /compare`,
    exists && content.includes('/api/mcp') && content.includes('/compare'),
    `bytes=${content.length}`
  );
}

console.log('=== Smarter.Poker AI & MCP Grounding Discovery Audit ===');
for (const c of checks) {
  console.log(`  ${c.ok ? 'PASS' : 'FAIL'}  ${c.name}${c.detail ? ` (${c.detail})` : ''}`);
}
console.log(`\nSummary: ${checks.length - failures}/${checks.length} AI/MCP discovery checks passed.`);
if (failures > 0) process.exit(1);
