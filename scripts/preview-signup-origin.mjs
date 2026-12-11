/** Only the World Hub project's preview deployments may receive its protection credential. */
export function trustedSignupPreviewOrigin(value) {
    const url = new URL(value);
    const projectHost = /^hub-vanguard-[a-z0-9-]+-smarter-poker\.vercel\.app$/;
    if (url.protocol !== 'https:' || url.username || url.password || url.port || !projectHost.test(url.hostname)) {
        throw new Error('Preview protection requires a trusted World Hub deployment URL');
    }
    return url.origin;
}
