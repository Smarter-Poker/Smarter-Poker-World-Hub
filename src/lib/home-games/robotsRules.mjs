// One reader of a website's robots file. Two callers decide what to do with it:
// contact discovery observes every group and every restriction, and the game
// collector follows the ordinary standard for one registered address.

// Do not compile third-party wildcard patterns as regular expressions.
export function matches(path, rule) {
  const exact = rule.endsWith('$');
  const parts = (exact ? rule.slice(0, -1) : rule).split('*');
  let pos = 0;
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    const index = exact && i && i === parts.length - 1 ? path.length - part.length : path.indexOf(part, pos);
    if (index < pos || (!i && index) || !path.startsWith(part, index)) return false;
    pos = index + part.length;
  }
  return !exact || pos === path.length;
}

/** Rules for everybody and for the named agents, with `own` marking the latter. */
export function readRobots(text, agents) {
  const rules = [];
  let group = [], inRules = false, named = false, malformed = false;
  for (const line of text.split(/[\r\n]/)) {
    const content = line.split('#', 1)[0].trim();
    if (!content) continue;
    const separator = content.indexOf(':');
    if (separator < 1) { malformed = true; continue; }
    const name = content.slice(0, separator).trim().toLowerCase();
    const value = content.slice(separator + 1).trim();
    if (name === 'user-agent') {
      if (inRules) group = [];
      inRules = false;
      group.push(value.toLowerCase().split('/')[0].trim());
      named ||= agents.includes(group.at(-1));
    } else if (['disallow', 'allow', 'crawl-delay', 'request-rate'].includes(name)) {
      inRules = true;
      const own = group.some(agent => agents.includes(agent));
      if (value && own) rules.push({ name, value, own });
      if (value && group.includes('*')) rules.push({ name, value, own: false });
    }
  }
  return { rules, named, malformed };
}

const decoded = value => { try { return decodeURI(value); } catch { return value; } };
function seconds({ name, value }) {
  if (name === 'crawl-delay') return Number(value) || 0;
  const rate = /^(\d+)\s*\/\s*(\d+)\s*([smh]?)/i.exec(value);
  return rate && Number(rate[1]) ? Number(rate[2]) * ({ m: 60, h: 3600 }[rate[3].toLowerCase()] || 1) / Number(rate[1]) : 0;
}

/** Standard reading: our own group replaces the general one, the longest rule wins and a tie allows. */
export function collectionRules(text, agents) {
  const { rules, named } = readRobots(text, agents);
  const mine = rules.filter(rule => rule.own === named);
  return {
    delay: Math.max(0, ...mine.filter(rule => /^(?:crawl-delay|request-rate)$/.test(rule.name)).map(seconds)),
    allows(path) {
      const best = { allow: -1, disallow: -1 };
      for (const { name, value } of mine) {
        if (name in best && value.length > best[name] && matches(decoded(path), decoded(value))) best[name] = value.length;
      }
      return best.allow >= best.disallow;
    },
  };
}
