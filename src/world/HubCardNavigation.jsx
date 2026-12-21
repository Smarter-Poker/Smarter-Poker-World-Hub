import React, { useEffect, useRef, useState } from 'react';
import { getPortalFrameUrl, portalFrameBorder } from './portalFrame.js';
import { openingCardIndex } from './hubReturnPosition.mjs';
import styles from './HubCardNavigation.module.css';

// The same filtered cards and real navigation handler as the spatial carousel.
// This carousel fills its assigned area; WorldHub owns header/rail clearance.
export function HubCardNavigation({ orbs = [], onOrbSelect, onActiveIndexChange, portalLayout = false, returnCardId }) {
    const [activeId, setActiveId] = useState(() => orbs[openingCardIndex(orbs, returnCardId, portalLayout)]?.id ?? null);
    const cardRefs = useRef(new Map());
    const focusAfterMove = useRef(false);
    const gesture = useRef(null);
    const suppressClick = useRef(false);
    const activeIndex = Math.max(0, orbs.findIndex(orb => orb.id === activeId));
    const activeOrb = orbs[activeIndex];
    const frameUrl = getPortalFrameUrl(orbs, portalLayout);

    useEffect(() => {
        if (typeof onActiveIndexChange === 'function') onActiveIndexChange(activeIndex);
    }, [activeIndex, onActiveIndexChange]);

    useEffect(() => {
        if (activeId !== (activeOrb?.id ?? null)) setActiveId(activeOrb?.id ?? null);
        if (focusAfterMove.current) {
            cardRefs.current.get(activeOrb?.id)?.focus({ preventScroll: true });
            focusAfterMove.current = false;
        }
    }, [activeId, activeOrb?.id]);

    const showCard = (index, focus = false) => {
        if (!orbs.length) return;
        const next = orbs[((index % orbs.length) + orbs.length) % orbs.length];
        focusAfterMove.current = focus;
        if (focus && next.id === activeOrb?.id) {
            cardRefs.current.get(next.id)?.focus({ preventScroll: true });
            focusAfterMove.current = false;
        }
        setActiveId(next.id);
    };

    const handleKeyDown = event => {
        suppressClick.current = false;
        const targets = {
            ArrowLeft: activeIndex - 1,
            ArrowRight: activeIndex + 1,
            Home: 0,
            End: orbs.length - 1,
        };
        if (!(event.key in targets)) return;
        event.preventDefault();
        showCard(targets[event.key], true);
    };

    const handlePointerDown = event => {
        if (event.isPrimary === false || (event.pointerType === 'mouse' && event.button !== 0)) return;
        suppressClick.current = false;
        gesture.current = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
    };

    const handlePointerMove = event => {
        const start = gesture.current;
        if (!start || start.id !== event.pointerId) return;
        const x = Math.abs(event.clientX - start.x);
        const y = Math.abs(event.clientY - start.y);
        if (x > 8 && x > y) {
            start.moved = true;
            event.currentTarget.setPointerCapture?.(event.pointerId);
            if (event.cancelable) event.preventDefault();
        }
    };

    const handlePointerUp = event => {
        const start = gesture.current;
        if (!start || start.id !== event.pointerId) return;
        gesture.current = null;
        const x = event.clientX - start.x;
        const y = event.clientY - start.y;
        suppressClick.current = start.moved || Math.abs(x) > 8;
        if (Math.abs(x) >= 32 && Math.abs(x) > Math.abs(y)) {
            showCard(activeIndex + (x < 0 ? 1 : -1));
        }
        if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
            event.currentTarget.releasePointerCapture(event.pointerId);
        }
    };

    if (!activeOrb) return null;

    return (
        <nav
            aria-label="Hub Cards"
            aria-roledescription="carousel"
            data-hub-card-navigation
            className={styles.root}
            onKeyDown={handleKeyDown}
            onPointerDownCapture={() => { suppressClick.current = false; }}
            onClickCapture={event => {
                if (!suppressClick.current) return;
                suppressClick.current = false;
                event.preventDefault();
                event.stopPropagation();
            }}
        >
            <div
                className={styles.stage}
                data-hub-portals={portalLayout || undefined}
                data-hub-card-stage
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={() => { gesture.current = null; suppressClick.current = false; }}
            >
                {orbs.map((orb, index) => {
                    let offset = ((index - activeIndex) % orbs.length + orbs.length) % orbs.length;
                    if (offset > orbs.length / 2) offset -= orbs.length;
                    const depth = Math.abs(offset);
                    const isActive = offset === 0;
                    const isVisible = depth <= 2;
                    return (
                        <button
                            key={orb.id}
                            ref={element => {
                                if (element) cardRefs.current.set(orb.id, element);
                                else cardRefs.current.delete(orb.id);
                            }}
                            type="button"
                            aria-label={orb.label}
                            aria-current={isActive ? 'true' : undefined}
                            tabIndex={isActive || portalLayout ? 0 : -1}
                            hidden={!isVisible}
                            data-hub-card={orb.id}
                            data-hub-offset={offset}
                            data-active={isActive ? 'true' : undefined}
                            // The shared touch press animation replaces transform;
                            // this button uses transform for its actual hit position.
                            className={`${styles.card} sp-no-press`}
                            style={{ '--offset': offset, '--depth': portalLayout ? 0 : depth, '--scale': portalLayout ? 1 : 1 - depth * 0.18, zIndex: 10 - depth }}
                            onClick={() => (portalLayout || isActive) ? onOrbSelect?.(orb.id) : showCard(index)}
                        >
                            {orb.imageUrl ? (
                                <img src={orb.imageUrl} alt="" draggable={false} width={1024} height={1536} />
                            ) : (
                                <span className={styles.missingArt} style={{ background: orb.color }}>{orb.label}</span>
                            )}
                            {frameUrl && orb.id !== 'club-arena' && (
                                <span aria-hidden="true" data-hub-portal-frame className={styles.portalFrame}
                                    style={{ ...portalFrameBorder, borderImageSource: `url("${frameUrl}")` }} />
                            )}
                        </button>
                    );
                })}
            </div>
            <div className={styles.controls}>
                <button type="button" className={styles.arrow} aria-label="Previous world" disabled={orbs.length < 2} onClick={() => showCard(activeIndex - 1)}>
                    <span aria-hidden="true">‹</span>
                </button>
                <span className={styles.position} role="status" aria-live="polite" aria-atomic="true">
                    <span className={styles.srOnly}>{activeOrb.label}, </span>{activeIndex + 1} / {orbs.length}
                </span>
                <button type="button" className={styles.arrow} aria-label="Next world" disabled={orbs.length < 2} onClick={() => showCard(activeIndex + 1)}>
                    <span aria-hidden="true">›</span>
                </button>
            </div>
        </nav>
    );
}
