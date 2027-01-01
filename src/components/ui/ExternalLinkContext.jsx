/**
 * ExternalLinkContext — Synchronous Context Provider + Lazy Modal Boundary
 * src/components/ui/ExternalLinkContext.jsx
 *
 * Keeps `ExternalLinkProvider` and `useExternalLink` synchronous across SSR and
 * initial client hydration while deferring the 430-line `ExternalLinkModal` UI
 * chunk until a user actually clicks an external link.
 */

import React, { useState, useEffect, createContext, useContext } from 'react';
import { createPortal } from 'react-dom';
import dynamic from 'next/dynamic';
import { opensInViewer } from '../../lib/security/proxyHosts.js';

const ExternalLinkModal = dynamic(() => import('./ExternalLinkModal'), {
    ssr: false,
    loading: () => null,
});

const ExternalLinkContext = createContext(null);

export const useExternalLink = () => {
    const context = useContext(ExternalLinkContext);
    if (!context) {
        throw new Error('useExternalLink must be used within ExternalLinkProvider');
    }
    return context;
};

export function ExternalLinkProvider({ children }) {
    const [isOpen, setIsOpen] = useState(false);
    const [url, setUrl] = useState('');
    const [title, setTitle] = useState('');
    const [mounted, setMounted] = useState(false);

    useEffect(() => {
        setMounted(true);
    }, []);

    const openExternal = (externalUrl, externalTitle = 'External Content') => {
        if (!opensInViewer(externalUrl, window.location.href)) {
            window.open(externalUrl, '_blank', 'noopener,noreferrer');
            return;
        }
        setUrl(externalUrl);
        setTitle(externalTitle);
        setIsOpen(true);
    };

    const closeModal = () => {
        setIsOpen(false);
        setUrl('');
        setTitle('');
    };

    // Global click interceptor for all external links
    useEffect(() => {
        const handleClick = (e) => {
            const link = e.target.closest('a');
            if (!link) return;

            const href = link.getAttribute('href');
            if (!href) return;

            // Skip internal navigation
            if (href.includes('smarter.poker') || href.includes('localhost')) return;

            // Check if it's an external link
            const isExternal = (
                href.startsWith('http://') ||
                href.startsWith('https://') ||
                href.startsWith('//')
            );

            if (!isExternal) return;

            // CRITICAL: Skip image and media URLs - they should display normally, not in modal
            const lowerHref = href.toLowerCase();
            const isMediaUrl = (
                lowerHref.match(/\.(png|jpg|jpeg|gif|webp|svg|ico|bmp|avif)(\?.*)?$/) ||
                lowerHref.match(/\.(mp4|webm|mov|avi|mkv|m4v)(\?.*)?$/) ||
                lowerHref.match(/\.(mp3|wav|ogg|m4a|aac)(\?.*)?$/) ||
                lowerHref.includes('primg.net') ||
                lowerHref.includes('imgur.com') ||
                lowerHref.includes('cloudinary.com') ||
                lowerHref.includes('supabase.co/storage') ||
                lowerHref.includes('youtube.com/watch') ||
                lowerHref.includes('youtu.be') ||
                link.querySelector('img')
            );

            if (isMediaUrl) return;

            // CRITICAL: Skip video call URLs - Jitsi must open in new tab, not modal
            if (lowerHref.includes('meet.jit.si')) return;

            // CRITICAL: Skip map URLs — must open in native maps app, not iframe
            const isMapUrl = (
                lowerHref.includes('google.com/maps') ||
                lowerHref.includes('maps.google.com') ||
                lowerHref.includes('maps.apple.com') ||
                lowerHref.includes('waze.com') ||
                lowerHref.includes('map.google.com')
            );
            if (isMapUrl) return;

            // CRITICAL: Skip tel:, mailto:, and geo: protocol links
            if (href.startsWith('tel:') || href.startsWith('mailto:') || href.startsWith('geo:')) return;

            // The viewer can show only the sites its proxy fetches. Any other link opens
            // in the browser, beside this page rather than over it.
            if (!opensInViewer(href, window.location.href)) {
                if (!link.target || link.target === '_self') link.target = '_blank';
                link.relList.add('noopener');
                return;
            }

            const forceInternal = link.hasAttribute('data-internal');

            if (forceInternal || isExternal) {
                e.preventDefault();
                e.stopPropagation();

                const linkTitle = link.getAttribute('title') ||
                    link.getAttribute('data-title') ||
                    link.textContent?.trim() ||
                    'External Content';

                openExternal(href, linkTitle);
            }
        };

        document.addEventListener('click', handleClick, true);
        return () => document.removeEventListener('click', handleClick, true);
    }, []);

    return (
        <ExternalLinkContext.Provider value={{ openExternal, closeModal, isOpen, url }}>
            {children}
            {mounted && isOpen && createPortal(
                <ExternalLinkModal
                    url={url}
                    title={title}
                    onClose={closeModal}
                />,
                document.body
            )}
        </ExternalLinkContext.Provider>
    );
}
