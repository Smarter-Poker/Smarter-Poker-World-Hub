/**
 * The pictures an account leaves behind, for every route that closes one
 * (pages/api/auth/delete-account.js, pages/api/auth/facebook-data-deletion.js).
 */

/**
 * Where the Hub keeps a person's pictures. fn_close_account clears the links
 * and deletes the rows that point at them (user_avatars, user_media,
 * user_albums); a stored file can only be removed through the Storage API, so
 * the closing route removes the files once the database has answered ok.
 *   - social-media avatars/<id>/ and covers/<id>/: the profile photo and the
 *     cover they uploaded (pages/api/social/upload-url.js, upload.js).
 *   - user-media <id>/photos/ and <id>/videos/: the profile editor's media
 *     library (src/components/social/MediaLibrary.js). Not <id>/messages/ or
 *     <id>/bankroll/: those belong to conversations and records that stay.
 *   - avatars <id>/: an avatar generated for the account.
 *   - custom-avatars generated/: avatars made from their photo, their words
 *     or an edit (pages/api/avatar/*), each named with their id.
 * `prefix` is a file-name prefix inside `folder`. The Storage search matches
 * it loosely (case-insensitive, `_` is a wildcard), so every name is checked
 * against it exactly before anything is removed.
 */
export function theirPictures(userId) {
    return [
        { bucket: 'social-media', folder: `avatars/${userId}` },
        { bucket: 'social-media', folder: `covers/${userId}` },
        { bucket: 'user-media', folder: `${userId}/photos` },
        { bucket: 'user-media', folder: `${userId}/videos` },
        { bucket: 'avatars', folder: userId },
        { bucket: 'custom-avatars', folder: 'generated', prefix: `likeness_${userId}_` },
        { bucket: 'custom-avatars', folder: 'generated', prefix: `${userId}_` },
        { bucket: 'custom-avatars', folder: 'generated', prefix: `edited_${userId}_` },
    ];
}

const PICTURE_PAGE = 100;
const PICTURE_PAGES_MAX = 50;

/**
 * Removes every file in each place in theirPictures(userId). Answers how many
 * went and, per place, what could not be listed or removed. Never throws.
 */
export async function removeTheirPictures(storage, userId) {
    let removed = 0;
    const failures = [];
    for (const place of theirPictures(userId)) {
        const where = `${place.bucket}:${place.folder}/${place.prefix ? `${place.prefix}*` : ''}`;
        try {
            const bucket = storage.from(place.bucket);
            let offset = 0;
            let finished = false;
            for (let page = 0; page < PICTURE_PAGES_MAX; page += 1) {
                const { data, error } = await bucket.list(place.folder, {
                    limit: PICTURE_PAGE,
                    offset,
                    ...(place.prefix ? { search: place.prefix } : {}),
                });
                if (error) {
                    failures.push(`${where} could not be listed: ${error.message || error}`);
                    finished = true;
                    break;
                }
                const entries = Array.isArray(data) ? data : [];
                // A file has an id; a sub-folder does not and is left alone.
                const names = entries
                    .filter((entry) => entry && entry.id && typeof entry.name === 'string' && entry.name !== '')
                    .filter((entry) => !place.prefix || entry.name.startsWith(place.prefix))
                    .map((entry) => `${place.folder}/${entry.name}`);
                if (names.length > 0) {
                    const { error: removeError } = await bucket.remove(names);
                    if (removeError) {
                        failures.push(`${where} could not be removed: ${removeError.message || removeError}`);
                        finished = true;
                        break;
                    }
                    removed += names.length;
                }
                if (entries.length < PICTURE_PAGE) {
                    finished = true;
                    break;
                }
                // Removed files leave the listing; what was kept moves the page on.
                offset += entries.length - names.length;
            }
            if (!finished) failures.push(`${where} holds more than ${PICTURE_PAGE * PICTURE_PAGES_MAX} entries`);
        } catch (err) {
            failures.push(`${where} failed: ${err?.message || err}`);
        }
    }
    return { removed, failures };
}
