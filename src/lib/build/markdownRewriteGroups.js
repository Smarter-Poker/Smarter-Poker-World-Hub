// Vercel refuses a deployment with more than 2048 routes (rewrites, redirects,
// headers, dynamic pages and data routes together). On 2026-12-22 one new
// dynamic API page took this project to 2049 and production stopped deploying
// (alert 462693). Two thirds of beforeFiles were the same rule repeated once
// per page: "this exact path, asked for as Markdown, goes to
// /api/hub-tool-markdown?path=<the same path>". They are still written one per
// page in next.config.js; this compiles them into a few rules that each match
// a list of exact paths.
const MARKDOWN_DESTINATION = '/api/hub-tool-markdown?path=';

// Next and Vercel cap one source pattern at 4096 characters.
const MAX_SOURCE_LENGTH = 1800;

const isLiteral = (source) => /^\/[a-z0-9/-]+$/.test(source);

function isExactMarkdownRule(rule) {
  return (
    Array.isArray(rule?.has) &&
    Object.keys(rule).every((key) => key === 'source' || key === 'has' || key === 'destination') &&
    isLiteral(rule.source) &&
    rule.destination === `${MARKDOWN_DESTINATION}${rule.source}`
  );
}

// True unless the pattern certainly cannot match the path. Anything beyond a
// plain `:name` segment counts as a possible match.
function mayMatch(source, literalPath) {
  if (isLiteral(source)) return source === literalPath;
  const pattern = source.split('/');
  const segments = literalPath.split('/');
  const plain = pattern.every((part) => !/[:*()?+{}\\]/.test(part) || /^:\w+$/.test(part));
  if (!plain) return true;
  return (
    pattern.length === segments.length &&
    pattern.every((part, i) => part.startsWith(':') || part === segments[i])
  );
}

// The parameter is called `path` so that it can never reach the handler as an
// extra query key: `path` is the key the destination already sets.
const groupRule = (group) => ({
  source: `/:path(${group.paths.join('|')})`,
  has: group.has,
  destination: `${MARKDOWN_DESTINATION}/:path`,
});

function compactMarkdownRewrites(rules) {
  const out = [];
  const open = new Map();
  for (const rule of rules) {
    if (!isExactMarkdownRule(rule)) {
      out.push(rule);
      continue;
    }
    const key = JSON.stringify(rule.has);
    const entry = rule.source.slice(1);
    let group = open.get(key);
    // Joining a group moves this rule up to the group's place. That is only
    // the same answer when no rule in between could have taken the path.
    const joins =
      group &&
      groupRule(group).source.length + entry.length + 1 <= MAX_SOURCE_LENGTH &&
      !out.slice(out.indexOf(group) + 1).some((between) => between.source && mayMatch(between.source, rule.source));
    if (!joins) {
      group = { has: rule.has, paths: [] };
      open.set(key, group);
      out.push(group);
    }
    group.paths.push(entry);
  }
  return out.map((item) => {
    if (!item.paths) return item;
    if (item.paths.length > 1) return groupRule(item);
    const source = `/${item.paths[0]}`;
    return { source, has: item.has, destination: `${MARKDOWN_DESTINATION}${source}` };
  });
}

// The exact inverse, so a law can go on checking every page by name.
function expandMarkdownRewrites(rules) {
  return rules.flatMap((rule) => {
    const match = /^\/:path\(([a-z0-9/|-]+)\)$/.exec(rule.source || '');
    if (!match || rule.destination !== `${MARKDOWN_DESTINATION}/:path`) return [rule];
    return match[1].split('|').map((entry) => ({
      source: `/${entry}`,
      has: rule.has,
      destination: `${MARKDOWN_DESTINATION}/${entry}`,
    }));
  });
}

module.exports = { compactMarkdownRewrites, expandMarkdownRewrites };
