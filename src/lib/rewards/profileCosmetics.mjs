/** These are the only explicitly equipped rewards intended for public profiles. */
export const profileAccents = Object.freeze({
  "cosmetic-crownframe": {
    art: "crownframe",
    slot: "frame",
    label: "Crown Frame",
  },
  "cosmetic-rivercrest": {
    art: "rivercrest",
    slot: "badge",
    label: "River Crest Badge",
  },
  "cosmetic-profilepin": {
    art: "profilepin",
    slot: "pin",
    label: "Finalist Profile Pin",
  },
  "cosmetic-positionpin": {
    art: "positionpin",
    slot: "pin",
    label: "Position Compass Pin",
  },
});

export function publicAccents(items) {
  if (!Array.isArray(items)) return [];
  const slots = new Set();
  return items.filter((id) => {
    if (typeof id !== "string" || !Object.hasOwn(profileAccents, id))
      return false;
    const slot = profileAccents[id].slot;
    if (slots.has(slot)) return false;
    slots.add(slot);
    return true;
  });
}

export function selectedAlbumCover(equipped) {
  return (
    (equipped || []).find(
      (entry) =>
        entry.catalogSlot === "cover" &&
        (entry.item === "cosmetic-replaycover" ||
          entry.item === "cosmetic-positioncover"),
    )?.item || null
  );
}
