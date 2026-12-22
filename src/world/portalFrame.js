// The approved Arena poster is 1024 × 1536. Everything outside this
// opening is its silver bevel, turquoise inset, and black outer margin.
const sidePixels = 32;
const topBottomPixels = 34;
const horizontalInset = sidePixels / 1024;
const verticalInset = topBottomPixels / 1536;

export function getPortalFrameUrl(orbs, portalLayout, cardId) {
    // Media borrows Arena's bevel. Training has its own painted blue rim.
    if (!portalLayout || cardId !== 'hub-media-portal') return undefined;
    return orbs.find(orb => orb.id === 'club-arena')?.imageUrl;
}

export const portalFrameBorder = {
    borderImageSlice: `${topBottomPixels} ${sidePixels}`,
    borderImageWidth: `${verticalInset * 100}% ${horizontalInset * 100}%`,
};

// Outer and inner rectangles in texture coordinates, counterclockwise
// from the bottom left. The four strips leave the poster center untouched.
const corners = [
    [0, 0], [1, 0], [1, 1], [0, 1],
    [horizontalInset, verticalInset], [1 - horizontalInset, verticalInset],
    [1 - horizontalInset, 1 - verticalInset], [horizontalInset, 1 - verticalInset],
];
export const portalFrameUVs = new Float32Array(corners.flat());
export const portalFramePositions = new Float32Array(
    corners.flatMap(([u, v]) => [u - 0.5, (v - 0.5) * 1.5, 0]),
);
export const portalFrameIndices = new Uint16Array([
    0, 1, 5, 0, 5, 4,
    1, 2, 6, 1, 6, 5,
    2, 3, 7, 2, 7, 6,
    3, 0, 4, 3, 4, 7,
]);
