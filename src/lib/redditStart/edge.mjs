/**
 * Edge response for GET /start (Reddit Landing Page) and GET /start/signup
 * (Reddit Create Account Page). Other paths return null so middleware continues
 * exactly as before.
 */

import { NextResponse } from 'next/server';
import { resolveAnonKey, SUPABASE_URL_FALLBACK } from '../supabaseKeys.js';
import { resolveRedditPixelId } from '../reddit/pixelId.mjs';
import { resolveMetaPixelId } from '../meta/pixelId.mjs';
import { detectInAppBrowser, isAndroid, chromeIntentUrl } from './inAppBrowser.mjs';
import {
  isStartDocumentPath,
  isStartLandingPath,
  isStartSignupPath,
} from './paths.mjs';
import {
  renderStartLandingDocument,
  renderStartSignupDocument,
} from './document.mjs';

export { isStartDocumentPath, isStartLandingPath, isStartSignupPath };

function publicUrl(request) {
  const url = request.nextUrl.clone();
  const forwarded = request.headers.get('x-forwarded-proto');
  url.protocol = forwarded ? `${forwarded.replace(/:$/, '')}:` : 'https:';
  return url.toString();
}

/** @returns {NextResponse | null} */
export function startResponse(request) {
  const pathname = request.nextUrl.pathname;
  const landing = isStartLandingPath(pathname);
  const signup = isStartSignupPath(pathname);
  if (!landing && !signup) return null;
  if (request.method !== 'GET' && request.method !== 'HEAD') return null;

  const ua = request.headers.get('user-agent') || '';
  const detected = detectInAppBrowser(ua);
  const android = isAndroid(ua);
  const pageUrl = publicUrl(request);
  const search = request.nextUrl.search || '';
  const opts = {
    inApp: detected.inApp,
    android,
    intentUrl: detected.inApp && android ? chromeIntentUrl(pageUrl) : '',
    pageUrl,
    // Back from Google or Facebook: the page is covered until the opening has played.
    claiming: request.nextUrl.searchParams?.get('claim') === '1',
    signupHref: `/start/signup${search}`,
    supabaseUrl: String(process.env.NEXT_PUBLIC_SUPABASE_URL || SUPABASE_URL_FALLBACK).trim(),
    supabaseKey: resolveAnonKey(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY).key,
    redditPixelId: resolveRedditPixelId(process.env.NEXT_PUBLIC_REDDIT_PIXEL_ID),
    metaPixelId: resolveMetaPixelId(process.env.NEXT_PUBLIC_META_PIXEL_ID),
  };

  const html = signup
    ? renderStartSignupDocument(opts)
    : renderStartLandingDocument(opts);

  return new NextResponse(request.method === 'HEAD' ? null : html, {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'private, no-store',
      'X-Robots-Tag': 'noindex, nofollow',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
    },
  });
}
