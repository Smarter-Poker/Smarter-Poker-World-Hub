const originals = {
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
};

/** The themes of each month's check-in set, in calendar order. Club Arena
 *  (smarter_private.reward_month_sets) awards them; the catalog holds their art. */
const months = [
  "North Star", "Open Heart", "Lucky Club", "Spring Rain", "First Bloom", "High Sun",
  "Summer Storm", "Deep Wave", "Summit", "Blue Flame", "Falling Leaf", "Evergreen",
];
const monthly = months.flatMap((theme, at) => {
  const key = "m27" + String(at + 1).padStart(2, "0");
  return ["frame", "badge", "pin"].map((slot) => [
    "cosmetic-" + key + "-" + slot,
    {
      art: key + slot,
      slot,
      label: theme + " " + slot[0].toUpperCase() + slot.slice(1),
    },
  ]);
});

/** Only these can show. Card backs are worn at the table, not on a profile. */
export const profileAccents = Object.freeze({
  ...originals,
  ...Object.fromEntries(monthly),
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
