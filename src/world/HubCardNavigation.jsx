import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { getPortalFrameUrl, portalFrameBorder } from './portalFrame.js';
import { openingCardIndex } from './hubReturnPosition.mjs';
import { PORTAL_PERSPECTIVE, PORTAL_PHONE_WIDTH, portalDeck, portalPose } from './portalDeck.mjs';
import { HubCarouselControls } from './HubCarouselControls';
import styles from './HubCardNavigation.module.css';

// The same filtered cards and real navigation handler as the spatial carousel.
// This carousel fills its assigned area; WorldHub owns header/rail clearance.
export function HubCardNavigation({ orbs = [], onOrbSelect, onActiveIndexChange, portalLayout = false, returnCardId }) {
    const [activeId, setActiveId] = useState(() => orbs[openingCardIndex(orbs, returnCardId, portalLayout)]?.id ?? null);
    const cardRefs = useRef(new Map());
    const focusAfterMove = useRef(false);
    const gesture = useRef(null);
    const suppressClick = useRef(false);
    const stageRef = useRef(null);
    // Phones turn the home neighbours toward Arena. The poses need the stage
    // in pixels; until it is measured the cards keep the flat stylesheet layout.
    const [deck, setDeck] = useState(null);
    useLayoutEffect(() => {
        const stage = stageRef.current;
        if (!portalLayout || typeof stage?.getBoundingClientRect !== 'function') { setDeck(null); return undefined; }
        const measure = () => {
            const { width, height } = stage.getBoundingClientRect();
            setDeck(width > 0 && width < PORTAL_PHONE_WIDTH ? { ...portalDeck(width, height), width } : null);
        };
        measure();
        if (typeof ResizeObserver !== 'function') return undefined;
        const observer = new ResizeObserver(measure);
        observer.observe(stage);
        return () => observer.disconnect();
    }, [portalLayout]);
    const activeIndex = Math.max(0, orbs.findIndex(orb => orb.id === activeId));
    const activeOrb = orbs[activeIndex];

    useEffect(() => {
        if (typeof onActiveIndexChange === 'function') onActiveIndexChange(activeIndex);
    }, [activeIndex, onActiveIndexChange]);

    // Signed places from the centre card, the short way round the circle.
    const placesFrom = (index, centre) => {
        const places = ((index - centre) % orbs.length + orbs.length) % orbs.length;
        return places > orbs.length / 2 ? places - orbs.length : places;
    };
    const shownIndex = useRef(activeIndex);
    useEffect(() => { shownIndex.current = activeIndex; }, [activeIndex]);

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
                ref={stageRef}
                className={styles.stage}
                data-hub-portals={portalLayout || undefined}
                data-hub-angled={deck ? 'true' : undefined}
                style={deck ? { perspective: PORTAL_PERSPECTIVE + 'px' } : undefined}
                data-hub-card-stage
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={() => { gesture.current = null; suppressClick.current = false; }}
            >
                {orbs.map((orb, index) => {
                    const offset = placesFrom(index, activeIndex);
                    const depth = Math.abs(offset);
                    const isActive = offset === 0;
                    const isVisible = depth <= 2;
                    const frameUrl = getPortalFrameUrl(orbs, portalLayout, orb.id);
                    const pose = deck && portalPose(deck, offset, deck.width);
                    // A card that wraps to the far side must not sweep across the centre.
                    const wraps = Math.abs(offset - placesFrom(index, shownIndex.current)) > 1;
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
                            style={{
                                '--offset': offset, '--depth': portalLayout ? 0 : depth, '--scale': portalLayout ? 1 : 1 - depth * 0.18, zIndex: 10 - depth,
                                ...(pose && {
                                    width: deck.card,
                                    transform: `translate(-50%, -50%) translateX(${pose.x}px) rotateY(${pose.angle}rad) scale(${pose.scale})`,
                                    transition: wraps ? 'none' : undefined,
                                }),
                            }}
                            onClick={() => onOrbSelect?.(orb.id)}
                        >
                            {orb.imageUrl ? (
                                <img src={orb.imageUrl} alt="" draggable={false} width={1024} height={1536} />
                            ) : (
                                <span className={styles.missingArt} style={{ background: orb.color }}>{orb.label}</span>
                            )}
                            {frameUrl && (
                                <span aria-hidden="true" data-hub-portal-frame className={styles.portalFrame}
                                    style={{ ...portalFrameBorder, borderImageSource: `url("${frameUrl}")` }} />
                            )}
                        </button>
                    );
                })}
            </div>
            <HubCarouselControls index={activeIndex} total={orbs.length} label={activeOrb.label} onStep={step => showCard(activeIndex + step)} />
        </nav>
    );
}
