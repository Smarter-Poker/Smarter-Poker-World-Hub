// @ts-nocheck
/* ═══════════════════════════════════════════════════════════════════════════
   HUB VANGUARD — POKERBROS CAROUSEL (SNAP + SMOOTH SCALE)
   Layout: Main fills screen, gaps between cards, snap-to-center, smooth scaling
   Mobile: Touch/Swipe enabled via native touch events on canvas
   ═══════════════════════════════════════════════════════════════════════════ */

import { useRef, useState, useCallback, useMemo, useEffect } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Group } from 'three';
import { POKER_IQ_ORBS, OrbConfig } from '../../orbs/manifest/registry';
import { openingCardIndex } from '../hubReturnPosition.mjs';
import { getPortalFrameUrl } from '../portalFrame.js';
import { PORTAL_PERSPECTIVE, portalDeck, portalPose } from '../portalDeck.mjs';
import { ArenaPortalFrame, OrbCore } from './OrbCore';


// ─────────────────────────────────────────────────────────────────────────────
// 🎠 SNAP CAROUSEL — MAIN EXPORT
// ─────────────────────────────────────────────────────────────────────────────
interface CarouselEngineProps {
    onOrbSelect?: (id: string) => void;
    initialIndex?: number;
    returnCardId?: string | null;
    onIndexChange?: (index: number) => void;
    isIntroComplete?: boolean;
    orbs?: OrbConfig[];
    isMobile?: boolean;
    portalLayout?: boolean;
    stepRef?: { current: ((direction: number) => void) | null };
}

export function CarouselEngine({ onOrbSelect, initialIndex = 0, returnCardId, onIndexChange, isIntroComplete = true, orbs, isMobile = false, portalLayout = false, stepRef }: CarouselEngineProps) {
    const allOrbs = orbs || POKER_IQ_ORBS;
    const TOTAL_ORBS = allOrbs.length;
    const groupRef = useRef<Group>(null);
    const [scrollPosition, setScrollPosition] = useState(() => openingCardIndex(allOrbs, returnCardId, portalLayout, initialIndex));
    const [targetPosition, setTargetPosition] = useState(scrollPosition);
    const isDragging = useRef(false);
    const startX = useRef(0);
    const lastX = useRef(0);
    const velocityX = useRef(0);
    const lastTime = useRef(0);
    const draggedCards = useRef(0);

    // Intro animation disabled - cards appear immediately
    const [introProgress, setIntroProgress] = useState(1);

    useEffect(() => {
        if (isIntroComplete && introProgress !== 1) {
            // Only animate if we explicitly need to (shouldn't happen now)
            const startTime = Date.now();
            const duration = 800;

            const animate = () => {
                const elapsed = Date.now() - startTime;
                const progress = Math.min(1, elapsed / duration);
                const eased = 1 - Math.pow(1 - progress, 3);
                setIntroProgress(eased);

                if (progress < 1) {
                    requestAnimationFrame(animate);
                }
            };

            requestAnimationFrame(animate);
        }
    }, [isIntroComplete, introProgress]);

    // Normalize scrollPosition when the orbs array length changes (card hidden/shown)
    // Keeps the position within [0, TOTAL_ORBS) so modulo arithmetic stays predictable
    useEffect(() => {
        if (TOTAL_ORBS === 0) return;
        const normalised = ((scrollPosition % TOTAL_ORBS) + TOTAL_ORBS) % TOTAL_ORBS;
        if (Math.abs(normalised - scrollPosition) > 0.01) {
            setScrollPosition(normalised);
            setTargetPosition(Math.round(normalised));
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [TOTAL_ORBS]);

    // The visible arrows live outside the canvas and move one card at a time.
    useEffect(() => {
        if (!stepRef) return undefined;
        stepRef.current = direction => setTargetPosition(prev => Math.round(prev) + direction);
        return () => { stepRef.current = null; };
    }, [stepRef]);

    const { size, gl, viewport, camera } = useThree();

    // Attach native touch/mouse handlers to canvas for reliable mobile swipe
    useEffect(() => {
        const canvas = gl.domElement;
        if (!canvas) return;

        const handleStart = (clientX: number) => {
            isDragging.current = true;
            startX.current = clientX;
            lastX.current = clientX;
            lastTime.current = Date.now();
            velocityX.current = 0;
            draggedCards.current = 0;
            canvas.style.cursor = 'grabbing';
        };

        const handleMove = (clientX: number) => {
            if (!isDragging.current) return;

            const deltaX = clientX - lastX.current;
            const now = Date.now();
            const deltaTime = now - lastTime.current;

            // Calculate velocity for momentum
            if (deltaTime > 0) {
                velocityX.current = deltaX / deltaTime;
            }

            // Sensitivity scales with screen width for consistent feel
            const sensitivity = 0.003 * (1000 / size.width);
            const scrollDelta = -deltaX * sensitivity;
            draggedCards.current += scrollDelta;

            setScrollPosition(prev => prev + scrollDelta);
            setTargetPosition(prev => prev + scrollDelta);

            lastX.current = clientX;
            lastTime.current = now;
        };

        const handleEnd = () => {
            if (!isDragging.current) return;
            isDragging.current = false;
            canvas.style.cursor = 'default';

            // On a phone the home entrances snap exactly one card per slide
            // (owner, 2026-12-22). Momentum on three cards could spin back to the start.
            if (portalLayout && isMobile) {
                const dragged = draggedCards.current;
                const step = Math.abs(dragged) > 0.12 ? Math.sign(dragged) : 0;
                setTargetPosition(prev => Math.round(prev - dragged) + step);
                return;
            }

            // Apply momentum based on velocity
            const absVelocity = Math.abs(velocityX.current);

            if (absVelocity > 0.5) {
                // Fast swipe - jump multiple cards
                const direction = velocityX.current > 0 ? -1 : 1;
                const swipeCards = Math.min(3, Math.ceil(absVelocity));
                setTargetPosition(prev => Math.round(prev) + (direction * swipeCards));
            } else if (absVelocity > 0.1) {
                // Medium speed - apply some momentum
                const momentum = -velocityX.current * 2;
                setTargetPosition(prev => Math.round(prev + momentum));
            } else {
                // Slow - snap to nearest
                setTargetPosition(prev => Math.round(prev));
            }
        };

        // Mouse events
        const onMouseDown = (e: MouseEvent) => handleStart(e.clientX);
        const onMouseMove = (e: MouseEvent) => handleMove(e.clientX);
        const onMouseUp = () => handleEnd();
        const onMouseLeave = () => handleEnd();

        // Touch events
        const onTouchStart = (e: TouchEvent) => {
            if (e.touches.length === 1) {
                handleStart(e.touches[0].clientX);
            }
        };
        const onTouchMove = (e: TouchEvent) => {
            if (e.touches.length === 1) {
                e.preventDefault(); // Prevent page scroll
                handleMove(e.touches[0].clientX);
            }
        };
        const onTouchEnd = () => handleEnd();

        // Add listeners
        canvas.addEventListener('mousedown', onMouseDown);
        canvas.addEventListener('mousemove', onMouseMove);
        canvas.addEventListener('mouseup', onMouseUp);
        canvas.addEventListener('mouseleave', onMouseLeave);
        canvas.addEventListener('touchstart', onTouchStart, { passive: false });
        canvas.addEventListener('touchmove', onTouchMove, { passive: false });
        canvas.addEventListener('touchend', onTouchEnd);
        canvas.addEventListener('touchcancel', onTouchEnd);

        return () => {
            canvas.removeEventListener('mousedown', onMouseDown);
            canvas.removeEventListener('mousemove', onMouseMove);
            canvas.removeEventListener('mouseup', onMouseUp);
            canvas.removeEventListener('mouseleave', onMouseLeave);
            canvas.removeEventListener('touchstart', onTouchStart);
            canvas.removeEventListener('touchmove', onTouchMove);
            canvas.removeEventListener('touchend', onTouchEnd);
            canvas.removeEventListener('touchcancel', onTouchEnd);
        };
    }, [gl.domElement, size.width, portalLayout, isMobile]);

    // Track index changes and notify parent
    useEffect(() => {
        const currentIndex = Math.round(targetPosition);
        if (onIndexChange) {
            onIndexChange(currentIndex);
        }
    }, [targetPosition, onIndexChange]);

    // Smooth animation to target position (snap effect)
    useFrame(() => {
        if (!isDragging.current) {
            // Smoothly interpolate to target position
            const diff = targetPosition - scrollPosition;
            if (Math.abs(diff) > 0.001) {
                setScrollPosition(prev => prev + diff * 0.12); // Smooth snap
            } else {
                setScrollPosition(targetPosition);
            }
        }
    });

    const handleOrbClick = useCallback((id: string) => {
        // Swipes browse. One tap opens the visible card, including either neighbor.
        if (Math.abs(startX.current - lastX.current) < 10) onOrbSelect?.(id);
    }, [onOrbSelect]);

    // Calculate visible cards (5 total)
    const visibleOrbs = useMemo(() => {
        const result: { config: typeof POKER_IQ_ORBS[0]; offset: number; index: number }[] = [];

        for (let i = 0; i < TOTAL_ORBS; i++) {
            let offset = (i - scrollPosition) % TOTAL_ORBS;
            if (offset > TOTAL_ORBS / 2) offset -= TOTAL_ORBS;
            if (offset < -TOTAL_ORBS / 2) offset += TOTAL_ORBS;

            // Show 5 cards
            if (Math.abs(offset) <= 2.5) {
                result.push({ config: allOrbs[i], offset, index: i });
            }
        }

        // Sort by depth (furthest cards render first)
        return result.sort((a, b) => Math.abs(b.offset) - Math.abs(a.offset));
    }, [scrollPosition, allOrbs, TOTAL_ORBS]);

    // Fit the complete 2:3 art inside the area between the unchanged header
    // and recent row. Use the same pixel limits as the DOM carousel fallback.
    // Phones have no arrow row (owner, 2026-12-22), so the art takes that space.
    const compactStage = size.height <= 240;
    const noArrowRow = compactStage || isMobile;
    const availableCardHeight = size.height - (noArrowRow ? 16 : 80);
    const cardWidth = portalLayout ? Math.max(1, Math.min(
        isMobile ? 320 : 440,
        size.width * (isMobile ? 0.70 : 0.30),
        availableCardHeight / 1.5,
    )) : Math.max(1, Math.min(
        isMobile ? 240 : 320,
        size.width * (isMobile ? 0.6 : 0.34),
        size.height * (compactStage ? 0.6 : 0.5),
        availableCardHeight / 1.5,
    ));
    const maxScale = cardWidth * viewport.width / Math.max(size.width, 1);
    const minScale = maxScale * 0.4375;
    const spacing = maxScale * (portalLayout ? 1.05 : isMobile ? 0.5625 : 0.6875);
    // Lift the art clear of the lower arrow bar, exactly as the DOM carousel does.
    const verticalOffset = noArrowRow ? 0 : 32 * viewport.height / Math.max(size.height, 1);
    // Phones turn the home neighbours toward Arena, exactly as the DOM carousel
    // does. Squeezing each card's depth gives this camera the same gentle
    // perspective as the stylesheet's, so both renderers land on the same pixels.
    const unitsPerPixel = viewport.width / Math.max(size.width, 1);
    const deck = portalLayout && isMobile ? portalDeck(size.width, size.height) : null;
    const depthSqueeze = deck ? camera.position.z / unitsPerPixel / PORTAL_PERSPECTIVE : 1;

    return (
        <group ref={groupRef} position={[0, verticalOffset, 0]}>
            {visibleOrbs.map(({ config, offset }) => {
                const absOffset = Math.abs(offset);
                const frameUrl = getPortalFrameUrl(allOrbs, portalLayout, config.id);
                const select = {
                    onClick: (e) => { e.stopPropagation(); handleOrbClick(config.id); },
                    onPointerEnter: () => { gl.domElement.style.cursor = 'pointer'; },
                    onPointerLeave: () => { if (!isDragging.current) gl.domElement.style.cursor = 'default'; },
                };
                if (deck) {
                    const pose = portalPose(deck, offset, size.width);
                    return (
                        <group key={config.id} position={[pose.x * unitsPerPixel, 0, 0]} {...select}>
                            <group scale={[1, 1, depthSqueeze]}>
                                <group rotation={[0, pose.angle, 0]} scale={deck.card * pose.scale * unitsPerPixel}>
                                    <OrbCore stationary imageUrl={config.imageUrl} scale={config.scale} />
                                    {frameUrl && <ArenaPortalFrame imageUrl={frameUrl} />}
                                </group>
                            </group>
                        </group>
                    );
                }

                // SINGLE SMOOTH FORMULA - Consistent spacing throughout rotation
                // No jumps, no overlap, completely fluid

                // Scale: smoothly decreases from center to edges
                const scaleRange = maxScale - minScale;
                let scale = maxScale - (absOffset * scaleRange / 2.5);
                scale = Math.max(minScale, scale); // Clamp to minimum

                // X Position: linear, consistent spacing
                const xPos = offset * spacing;

                // Z Depth: smoothly moves back with distance
                const zPos = portalLayout ? 0 : -absOffset * 1.5;

                // Y Position: slight drop for depth effect
                const yPos = portalLayout ? 0 : -absOffset * 0.08;

                return (
                    <group
                        key={config.id}
                        position={[
                            xPos * introProgress,
                            yPos * introProgress,
                            zPos * introProgress + (1 - introProgress) * 15
                        ]}
                        scale={(portalLayout ? maxScale : scale) * (0.1 + introProgress * 0.9)}
                        rotation={[0, (1 - introProgress) * Math.PI * 2, 0]}
                        {...select}
                    >
                        <OrbCore
                            stationary={portalLayout}
                            imageUrl={config.imageUrl}
                            scale={config.scale}
                        />
                        {frameUrl && <ArenaPortalFrame imageUrl={frameUrl} />}
                    </group>
                );
            })}
        </group>
    );
}

// Legacy export
export const Carousel = CarouselEngine;
