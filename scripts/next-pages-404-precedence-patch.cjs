/*
 * PAGES ROUTER 404 PRECEDENCE OVER APP ROUTER /_not-found (2026-12-12).
 *
 * World Hub is a Pages Router application; `app/` exists solely for
 * `app/api/assistant/leaks/audit-worker/route.js` (which uses `next/server`
 * `after()`) plus the minimal `app/layout.js` / `app/not-found.js` required
 * for deterministic webpack manifests.
 *
 * In Next.js 16 hybrid trees, `base-server.js`'s `renderErrorToResponseImpl`
 * resolves HTTP 404 by checking App Router `/_not-found` BEFORE `pages/404`.
 * Every Pages Router `getServerSideProps` returning `{ notFound: true }`
 * therefore rendered App Router's `app/not-found.js` and streamed per-request
 * inline `<script>self.__next_f.push(...)</script>` RSC payloads containing
 * the requested pathname. Because those payloads vary per URL, no static CSP
 * hash can match them, and our enforced hash-only `script-src` blocked every
 * inline RSC tag (`disposition=enforce, directive=script-src-elem, blocked=inline`).
 *
 * Flip the 404 precedence so `pages/404` is served first (inside a try/catch
 * fallback so a missing static `404.html` degrades to `/_not-found` instead of
 * throwing 500).
 */

const MARKER = '/*sp-pages-404-first*/';

function patchBaseServerSource(source) {
  if (source.includes(MARKER)) {
    return { source, changed: false, status: 'already-patched' };
  }

  const re = new RegExp(
    'if \\(is404\\) \\{\\s*'
      + 'if \\(hasAppDir\\) \\{\\s*'
      + '// Use the not-found entry in app directory\\s*'
      + 'result = await this\\.findPageComponents\\(\\{\\s*'
      + 'locale: ([^\\n]+),\\s*'
      + 'page: ([^\\n]+),\\s*'
      + 'query,\\s*'
      + 'params: \\{\\},\\s*'
      + 'isAppPath: true,\\s*'
      + 'shouldEnsure: true,\\s*'
      + 'url: ctx\\.req\\.url\\s*'
      + '\\}\\);\\s*'
      + 'using404Page = result !== null;\\s*'
      + '\\}\\s*'
      + 'if \\(!result && await this\\.hasPage\\(\'/404\'\\)\\) \\{\\s*'
      + 'result = await this\\.findPageComponents\\(\\{\\s*'
      + 'locale: ([^\\n]+),\\s*'
      + 'page: \'/404\',\\s*'
      + 'query,\\s*'
      + 'params: \\{\\},\\s*'
      + 'isAppPath: false,\\s*'
      + '// Ensuring can\'t be done here because you never "match" a 404 route\\.\\s*'
      + 'shouldEnsure: true,\\s*'
      + 'url: ctx\\.req\\.url\\s*'
      + '\\}\\);\\s*'
      + 'using404Page = result !== null;\\s*'
      + '\\}\\s*'
      + '\\}'
  );

  const match = re.exec(source);
  if (!match) {
    return { source, changed: false, status: 'pattern-not-found' };
  }

  const [, localeExpr, appNotFoundPageExpr] = match;
  const replacement = `if (is404) { ${MARKER}
                if (await this.hasPage('/404')) {
                    try {
                        result = await this.findPageComponents({
                            locale: ${localeExpr},
                            page: '/404',
                            query,
                            params: {},
                            isAppPath: false,
                            shouldEnsure: true,
                            url: ctx.req.url
                        });
                    } catch (_err404) {
                        result = null;
                    }
                    using404Page = result !== null;
                }
                if (!result && hasAppDir) {
                    // Fallback to App Router /_not-found only when Pages Router /404 is unavailable
                    result = await this.findPageComponents({
                        locale: ${localeExpr},
                        page: ${appNotFoundPageExpr},
                        query,
                        params: {},
                        isAppPath: true,
                        shouldEnsure: true,
                        url: ctx.req.url
                    });
                    using404Page = result !== null;
                }
            }`;

  return {
    source: source.slice(0, match.index) + replacement + source.slice(match.index + match[0].length),
    changed: true,
    status: 'patched',
  };
}

function patchCompiledProdServerSource(source) {
  if (source.includes(MARKER)) {
    return { source, changed: false, status: 'already-patched' };
  }

  // Matches Next 16's minified renderErrorToResponseImpl 404 lookup:
  // i&&(a&&(s=await this.findPageComponents({locale:...,page:eU,query:n,params:{},isAppPath:!0,shouldEnsure:!0,url:e.req.url})),!s&&await this.hasPage("/404")&&(s=await this.findPageComponents({locale:...,page:"/404",query:n,params:{},isAppPath:!1,shouldEnsure:!0,url:e.req.url})));
  const re = /([A-Za-z_$][\w$]*)&&\(([A-Za-z_$][\w$]*)&&\(([A-Za-z_$][\w$]*)=await this\.findPageComponents\(\{locale:(.+?),page:([A-Za-z_$][\w$]*),query:([A-Za-z_$][\w$]*),params:\{\},isAppPath:!0,shouldEnsure:!0,url:([^}]+)\}\)\),!\3&&await this\.hasPage\("\/404"\)&&\(\3=await this\.findPageComponents\(\{locale:\4,page:"\/404",query:\6,params:\{\},isAppPath:!1,shouldEnsure:!0,url:\7\}\)\)\);/;

  const match = re.exec(source);
  if (!match) {
    return { source, changed: false, status: 'pattern-not-found' };
  }

  const [, is404Var, hasAppVar, resultVar, localeExpr, appNotFoundVar, queryVar, urlExpr] = match;
  const replacement = `if(${is404Var}){${MARKER}if(await this.hasPage("/404")){try{${resultVar}=await this.findPageComponents({locale:${localeExpr},page:"/404",query:${queryVar},params:{},isAppPath:!1,shouldEnsure:!0,url:${urlExpr}})}catch(_e404){${resultVar}=null}}if(!${resultVar}&&${hasAppVar}){${resultVar}=await this.findPageComponents({locale:${localeExpr},page:${appNotFoundVar},query:${queryVar},params:{},isAppPath:!0,shouldEnsure:!0,url:${urlExpr}})}}`;

  return {
    source: source.slice(0, match.index) + replacement + source.slice(match.index + match[0].length),
    changed: true,
    status: 'patched',
  };
}

module.exports = {
  MARKER,
  patchBaseServerSource,
  patchCompiledProdServerSource,
};
