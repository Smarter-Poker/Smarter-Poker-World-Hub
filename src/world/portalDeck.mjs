// Phone layout of the home entrances (owner, 2026-12-22): Poker Arena flat in
// the centre, each neighbour turned toward it and completely on screen. Both
// carousel renderers place their cards from these numbers, in CSS pixels.
export const PORTAL_PERSPECTIVE = 1000;
export const PORTAL_PHONE_WIDTH = 768;
const radians = degrees => degrees * Math.PI / 180;

export function portalDeck(width, height) {
    const d = PORTAL_PERSPECTIVE;
    const card = Math.max(1, Math.min(320, width * 0.48, (height - 16) / 1.5));
    const inner = card / 2 + 4;
    const limit = width / 2 - 6;
    // Where a neighbour of this half width and turn sits when its near edge
    // touches the centre card, and where its far edge then lands on screen.
    const place = (half, angle) => {
        const c = Math.cos(angle);
        const s = Math.sin(angle);
        const x = inner * (d + half * s) / d + half * c;
        return { x, outer: (x + half * c) * d / (d - half * s) };
    };
    let scale = 0.8;
    let angle = radians(35);
    const fits = () => place(card * scale / 2, angle).outer <= limit;
    while (!fits() && angle < radians(60)) angle += radians(1);
    while (!fits() && scale > 0.3) scale -= 0.02;
    return { card, scale, angle, x: place(card * scale / 2, angle).x };
}

// Where a card sits `offset` places from the centre. Fractions are the
// positions in between, so a drag and a snap pass through the same poses.
export function portalPose(deck, offset, width) {
    const distance = Math.abs(offset);
    const side = Math.sign(offset);
    const turn = Math.min(1, distance);
    const leaving = Math.min(1, Math.max(0, distance - 1) * 2);
    const offScreen = width / 2 + deck.card;
    return {
        // `|| 0` keeps the centre card at a plain 0, never -0.
        x: side * (deck.x * turn + (offScreen - deck.x) * leaving) || 0,
        angle: -side * deck.angle * turn || 0,
        scale: 1 + (deck.scale - 1) * turn,
    };
}
