/**
 * The routes whose site-wide stylesheet is inlined as a trimmed critical
 * sheet (see magazineCriticalCss.mjs). Kept in its own tiny module so
 * pages/_document.js can test the route on every request without loading the
 * CSS parser for any other page.
 */
export const MAGAZINE_CRITICAL_CSS_ROUTES = Object.freeze(['/hub/magazine', '/hub/magazine/[issue]']);

export function isMagazineCriticalCssRoute(pathname) {
    return MAGAZINE_CRITICAL_CSS_ROUTES.includes(String(pathname || ''));
}

/**
 * The inline script that loads the full site-wide sheet without blocking
 * first paint. A stylesheet inserted by script does not block rendering; it is
 * placed directly after the trimmed sheet, where Next's own link stood, so the
 * cascade order matches the normal page. It starts as a print sheet, which the
 * browser fetches at low priority so it never competes with the cover photo,
 * and switches to every medium once loaded. `data-n-g` marks it as the global
 * sheet exactly as Next's link was marked.
 */
export function fullCssLoaderScript(hrefs) {
    const list = JSON.stringify((hrefs || []).map(String)).replace(/</g, '\\u003c');
    // The full sheet waits until the cover photo (the page's largest paint) has
    // loaded, the page has loaded, or the reader touches the page, whichever
    // comes first. Started any earlier, its ~180 KB shares a phone's bandwidth
    // with the cover photo and pushes Largest Contentful Paint back.
    return ("(function(){try{var s=document.getElementById('magazine-critical-css');if(!s)return;" + `var h=${list};` +
        "var done=false;function go(){if(done)return;done=true;" +
        "for(var i=h.length-1;i>=0;i--){var l=document.createElement('link');l.rel='stylesheet';l.href=h[i];" +
        "l.media='print';l.onload=function(){this.media='all';};" +
        "l.setAttribute('data-n-g','');s.parentNode.insertBefore(l,s.nextSibling);}}" +
        "function soon(){if(window.requestAnimationFrame){window.requestAnimationFrame(function(){setTimeout(go,0);});}else{setTimeout(go,0);}}" +
        "window.addEventListener('load',go);" +
        "['pointerdown','keydown','touchstart'].forEach(function(e){window.addEventListener(e,go,{once:true,passive:true});});" +
        "function cover(){var img=document.querySelector('img[fetchpriority=high]');if(!img){return;}" +
        "if(img.complete){soon();}else{img.addEventListener('load',soon);img.addEventListener('error',go);}}" +
        "if(document.readyState==='loading'){document.addEventListener('DOMContentLoaded',cover);}else{cover();}" +
        "}catch(e){}})();");
}
