
export function normalizeAvatarUrl(url) {
  if (!url) return url;
  
  const hubMatch = url.match(/^\/avatars\/(vip|free)\/([^/.]+)\.(?:png|webp)$/i);
  if (hubMatch) {
    return `/avatars/table/${hubMatch[1]}_${hubMatch[2]}@2x.webp`;
  }
  
  const bucketMatch = url.match(/\/social-media\/avatars\/(vip|free)_([^/.]+)\.(png|jpg|jpeg|webp)$/i);
  if (bucketMatch) {
    return `/avatars/table/${bucketMatch[1]}_${bucketMatch[2]}@2x.webp`;
  }

  return url;
}

/**
 * 🎨 AVATAR SERVICE
 * Centralized service for managing user avatars across the ecosystem
 * Supports preset library avatars and custom AI-generated avatars
 */

import supabase from '../lib/supabase';

// The preset catalogue (34 KB) and AI image-model pace guard are loaded on demand.
// Loading a signed-in portrait should not also load the full catalogue and
// creator controls (AVATAR-CATALOGUE-ON-DEMAND-1).
const loadCatalogue = () => import('../data/AVATAR_LIBRARY');
const loadImageModelBudget = () => import('../lib/avatars/avatarImageModelSlotGuard.mjs');

// Kept inline (instead of importing resolveAvatarDisplay) so pages/_app.js ->
// AvatarContext -> avatar-service does not add a module to the static shell graph.
function isLegacyLetterAvatarSvg(url) {
    if (typeof url !== 'string') return false;
    const trimmed = url.trim();
    if (!/^data:image\/svg\+xml\b/i.test(trimmed)) return false;
    const commaIdx = trimmed.indexOf(',');
    if (commaIdx === -1) return true;
    const header = trimmed.slice(0, commaIdx);
    let body = trimmed.slice(commaIdx + 1);
    if (/;base64$/i.test(header)) {
        try {
            body = typeof atob === 'function' ? atob(body) : Buffer.from(body, 'base64').toString('utf8');
        } catch {
            return true;
        }
    } else {
        try {
            body = decodeURIComponent(body);
        } catch {
            // Keep raw payload when not percent-encoded
        }
    }
    if (/<linearGradient\b/i.test(body) && /letter-spacing=["']1["']/i.test(body)) return true;
    const textMatch = /<text\b[^>]*>([\s\S]*?)<\/text>/i.exec(body);
    if (textMatch) {
        const glyph = textMatch[1].replace(/<[^>]*>/g, '').trim();
        if (!glyph || /^[A-Za-z0-9?]{1,3}$/.test(glyph)) return true;
    }
    return false;
}

/**
 * Resolve a preset avatar id to its library entry, tolerating the legacy
 * `free_shark` / `vip_wolf` id scheme (old DB rows + unlock_free_avatars RPC)
 * alongside the current `free-animal-001` library ids.
 */
export async function resolvePresetAvatar(avatarId) {
    if (!avatarId) return null;
    const { getAll, getAvatarById } = await loadCatalogue();

    const entry = getAvatarById(avatarId);
    if (entry) return entry;

    // Legacy scheme: `{tier}_{filename}` maps directly to /avatars/{tier}/{filename}.webp
    const legacy = /^(free|vip)_(.+)$/.exec(avatarId);
    if (legacy) {
        const [, tier, slug] = legacy;
        const webpImage = `/avatars/${tier}/${slug}.webp`;
        const pngImage = `/avatars/${tier}/${slug}.png`;
        // Prefer the real library entry if one uses this image (current .webp or legacy .png)
        const byImage = getAll().find(a => a.image === webpImage || a.image === pngImage);
        if (byImage) return byImage;
        return {
            id: avatarId,
            name: slug.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()),
            tier: tier.toUpperCase(),
            category: 'archetypes',
            image: webpImage
        };
    }

    return null;
}

/**
 * Get user's current active avatar
 */
export async function getUserAvatar(userId) {
    try {
        const { data, error } = await supabase
            .from('user_avatars')
            .select('*')
            .eq('user_id', userId)
            .eq('is_active', true)
            .maybeSingle();

        if (error && error.code !== 'PGRST116') {
            // PGRST116 is "no rows returned" - not an error for new users
            throw error;
        }

        // If no active custom/preset avatar is set, return null so AvatarContext can fall back to profile uploads
        if (!data) {
            return null;
        }

        // Return formatted avatar
        if (data.avatar_type === 'preset') {
            const avatarData = await resolvePresetAvatar(data.preset_avatar_id);
            return {
                type: 'preset',
                // Normalize legacy ids (free_shark) to the library id so
                // selected-state checks in the gallery match up
                id: avatarData?.id || data.preset_avatar_id || 'free-arch-002',
                imageUrl: avatarData?.image || '/avatars/free/ninja.webp',
                name: avatarData?.name || 'Shadow Ninja',
                equipped_frame: data.equipped_frame || null,
                equipped_aura: data.equipped_aura || null
            };
        } else {
            const customUrl = typeof data.custom_image_url === 'string' ? data.custom_image_url.trim() : '';
            if (!customUrl || isLegacyLetterAvatarSvg(customUrl)) {
                return {
                    type: 'preset',
                    id: 'free-arch-002',
                    imageUrl: '/avatars/free/ninja.webp',
                    name: 'Shadow Ninja',
                    equipped_frame: data.equipped_frame || null,
                    equipped_aura: data.equipped_aura || null
                };
            }
            return {
                type: 'custom',
                imageUrl: customUrl,
                prompt: data.custom_prompt,
                name: 'Custom Avatar',
                equipped_frame: data.equipped_frame || null,
                equipped_aura: data.equipped_aura || null
            };
        }
    } catch (error) {
        // Null means "never chose one". A failed read is not that answer.
        console.warn('Error fetching user avatar:', error);
        throw error;
    }
}

/**
 * Set a preset avatar from the library
 * @param {string} userId
 * @param {string} avatarId
 * @param {object} [opts]
 * @param {boolean} [opts.isVip]   - VIP members have the whole library unlocked
 */
export async function setPresetAvatar(userId, avatarId, opts = {}) {
    try {
        // Check if avatar is unlocked (FREE tier always is; VIP tier for VIP members
        // or via an explicit avatar_unlocks row from a purchase/achievement)
        const isUnlocked = await isAvatarUnlocked(userId, avatarId, opts.isVip === true);

        if (!isUnlocked) {
            throw new Error('This avatar is VIP-only. Upgrade to VIP to unlock it!');
        }

        const entry = await resolvePresetAvatar(avatarId);
        const imageUrl = normalizeAvatarUrl(entry?.image || null);
        const scope = opts.scope || 'arena';
        if (!imageUrl || !['social', 'arena', 'both'].includes(scope)) throw new Error('Select a valid portrait and destination.');
        
        let error = null;

        // user_avatars holds the ONE portrait worn at the table. A social-only
        // choice never touches it, or the gallery calls it equipped at the table.
        // The RPC unconditionally updates `avatar_url`, so arena-only bypasses it.
        if (scope === 'both') {
            const { error: rpcError } = await supabase.rpc('set_active_avatar', {
                p_user_id: userId,
                p_avatar_type: 'preset',
                p_preset_avatar_id: avatarId,
                p_image_url: imageUrl
            });
            error = rpcError;
        }

        if (error || scope === 'arena') {
            const { error: upsertError } = await supabase
                .from('user_avatars')
                .upsert({
                    user_id: userId,
                    avatar_type: 'preset',
                    preset_avatar_id: avatarId,
                    custom_image_url: null,
                    custom_prompt: null,
                    is_active: true,
                    updated_at: new Date().toISOString()
                }, { onConflict: 'user_id' });
            if (upsertError) throw upsertError;
        }

        const updateData = {};
        if (scope === 'social' || scope === 'both') updateData.avatar_url = imageUrl;
        if (scope === 'arena' || scope === 'both') updateData.arena_avatar_url = imageUrl;

        if (imageUrl && Object.keys(updateData).length > 0) {
            const { data: profile, error: profileError } = await supabase.from('profiles').update(updateData)
                .eq('id', userId).select('avatar_url,arena_avatar_url').maybeSingle();
            if (profileError || !profile || Object.entries(updateData).some(([field, value]) => profile[field] !== value)) {
                throw new Error('Could not confirm your avatar selection. Check your profile.');
            }
        }

        return { success: true, avatarId, imageUrl };
    } catch (error) {
        console.warn('Error setting preset avatar:', error);
        return { success: false, error: error.message };
    }
}

// Generating a preview does not activate it or consume a gallery slot.
// The server owns entitlement, limits and first-party storage.
export async function generateCustomAvatar(userId, prompt, _isVip = false, photoFile = null) {
    try {
        const imageUrl = photoFile
            ? await generateAvatarFromPhoto(photoFile, prompt, userId)
            : await generateAvatarFromText(prompt, userId);
        return { success: true, imageUrl, prompt };
    } catch (error) {
        return { success: false, error: error.message };
    }
}

/**
 * A phone photo is often 4 to 12 MB and the avatar route accepts 3 MB, so the
 * photo is drawn at most 1536 px on its long edge before it is sent. JPEG, not
 * WebP: Safari cannot encode WebP.
 */
async function avatarPhotoData(file) {
    const unreadable = new Error('Could not read the photo. Choose another file.');
    const url = URL.createObjectURL(file);
    try {
        const picture = await new Promise((resolve, reject) => {
            const img = new Image();
            img.onload = () => resolve(img);
            img.onerror = () => reject(unreadable);
            img.src = url;
        });
        const scale = Math.min(1, 1536 / Math.max(picture.naturalWidth, picture.naturalHeight));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(picture.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(picture.naturalHeight * scale));
        const pen = canvas.getContext('2d');
        if (!pen) throw unreadable;
        pen.fillStyle = '#ffffff';
        pen.fillRect(0, 0, canvas.width, canvas.height);
        pen.drawImage(picture, 0, 0, canvas.width, canvas.height);
        const data = canvas.toDataURL('image/jpeg', 0.88);
        if (!data.startsWith('data:image/jpeg;base64,')) throw unreadable;
        return data;
    } finally {
        URL.revokeObjectURL(url);
    }
}

async function generateAvatarFromPhoto(photoFile, additionalPrompt = '', userId = null) {
    const { claimAvatarImageModelSlot, noteAvatarImageModelRateLimited } = await loadImageModelBudget();
    const slot = claimAvatarImageModelSlot(userId);
    if (!slot.allowed) {
        throw new Error(slot.message);
    }
    try {
        const { getFreshAccessToken } = await import('../lib/authUtils');
        const token = await getFreshAccessToken();
        if (!token) {
            throw new Error('Authentication required. Please sign in and try again.');
        }

        const photoBase64 = await avatarPhotoData(photoFile);

        // Call API for image-to-image generation with a 90 second timeout
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 90000); // 90 second timeout

        try {
            const response = await fetch('/api/avatar/generate-from-photo', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({
                    photoBase64,
                    prompt: additionalPrompt,
                    userId
                }),
                signal: controller.signal
            });

            clearTimeout(timeoutId);

            if (!response.ok) {
                if (response.status === 429) {
                    noteAvatarImageModelRateLimited(userId, response.headers?.get?.('Retry-After'));
                }
                const errorData = await response.json().catch(() => ({}));
                throw new Error(errorData.error || `AI generation failed (HTTP ${response.status})`);
            }

            const data = await response.json().catch(() => null);
            if (!data?.success || !data.imageUrl) throw new Error('No preview was returned. Please try again.');
            return data.imageUrl;
        } catch (fetchError) {
            clearTimeout(timeoutId);
            if (fetchError.name === 'AbortError') {
                throw new Error('Avatar generation timed out. Please try again with a smaller image.');
            }
            throw fetchError;
        }
    } catch (error) {
        console.warn('Photo generation error:', error);
        throw error;
    } finally {
        slot.release();
    }
}

/**
 * Generate an avatar preview from text
 */
async function generateAvatarFromText(prompt, userId = null) {
    const { claimAvatarImageModelSlot, noteAvatarImageModelRateLimited } = await loadImageModelBudget();
    const slot = claimAvatarImageModelSlot(userId);
    if (!slot.allowed) {
        throw new Error(slot.message);
    }
    try {
        const { getFreshAccessToken } = await import('../lib/authUtils');
        const token = await getFreshAccessToken();
        if (!token) {
            throw new Error('Authentication required. Please sign in and try again.');
        }

        // 90 second timeout to match photo-based generation
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 90000);

        try {
            const response = await fetch('/api/avatar/generate-from-text', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({ prompt, userId }),
                signal: controller.signal
            });

            clearTimeout(timeoutId);

            if (!response.ok) {
                if (response.status === 429) {
                    noteAvatarImageModelRateLimited(userId, response.headers?.get?.('Retry-After'));
                }
                const errorData = await response.json().catch(() => ({}));
                throw new Error(errorData.error || `AI generation failed (HTTP ${response.status})`);
            }

            const data = await response.json().catch(() => null);
            if (!data?.success || !data.imageUrl) throw new Error('No preview was returned. Please try again.');
            return data.imageUrl;
        } catch (fetchError) {
            clearTimeout(timeoutId);
            if (fetchError.name === 'AbortError') {
                throw new Error('Avatar generation timed out. Please try again.');
            }
            throw fetchError;
        }
    } catch (error) {
        console.warn('Text generation error:', error);
        throw error;
    } finally {
        slot.release();
    }
}

/**
 * Check if an avatar is unlocked for a user
 * @param {string} userId
 * @param {string} avatarId
 * @param {boolean} [isVip] - VIP members have every library avatar unlocked
 *
 * BUGFIX: this used to check `avatarId.startsWith('free_')`, but the library
 * ids use hyphens (`free-animal-001`), so EVERY free avatar failed the check,
 * fell through to the avatar_unlocks table (seeded with the old `free_*` ids),
 * and came back locked — preset selection was broken for everyone.
 */
export async function isAvatarUnlocked(userId, avatarId, isVip = false) {
    try {
        // FREE-tier library avatars are always unlocked
        // (supports both current `free-...` ids and legacy `free_...` ids)
        const entry = await resolvePresetAvatar(avatarId);
        if (entry?.tier === 'FREE' || String(avatarId).startsWith('free')) {
            return true;
        }

        // VIP members have the full library unlocked
        if (isVip === true) return true;
        if (entry?.vipOnly) return false;

        // Non-VIP: check unlock table (individual purchase / achievement)
        const { data, error } = await supabase
            .from('avatar_unlocks')
            .select('id')
            .eq('user_id', userId)
            .eq('avatar_id', avatarId)
            .maybeSingle();

        if (error && error.code !== 'PGRST116') throw error;

        return !!data;
    } catch (error) {
        console.warn('Error checking avatar unlock:', error);
        return false;
    }
}

/**
 * Get all available avatars for a user (filtered by unlocks)
 * @param {string|null} userId
 * @param {string} tierFilter - 'all' | 'free' | 'vip'
 * @param {boolean} [isVip]   - VIP members have every library avatar unlocked
 */
export async function getAvailableAvatars(userId, tierFilter = 'all', isVip = false) {
    try {
        let unlockedIds = new Set();

        // Only query individual unlocks for non-VIP logged-in users
        // (VIP members have everything unlocked anyway)
        if (userId && !isVip) {
            const { data: unlocks } = await supabase
                .from('avatar_unlocks')
                .select('avatar_id')
                .eq('user_id', userId);
            unlockedIds = new Set(unlocks?.map(u => u.avatar_id) || []);
        }

        // Get all avatars from library
        const { getAll, getByTier } = await loadCatalogue();
        let avatars = tierFilter === 'all' ? getAll() : getByTier(tierFilter);

        // Mark locked status: FREE avatars are always unlocked; VIP avatars are
        // unlocked for VIP members or via an explicit avatar_unlocks row.
        return avatars.map(avatar => ({
            ...avatar,
            isLocked: avatar.tier === 'VIP' && isVip !== true && (avatar.vipOnly || !unlockedIds.has(avatar.id))
        }));
    } catch (error) {
        console.warn('Error fetching available avatars:', error);
        return [];
    }
}

/**
 * Unlock a VIP avatar (via purchase or achievement)
 */
export async function unlockAvatar(userId, avatarId, method = 'vip_purchase') {
    try {
        const { data, error } = await supabase
            .from('avatar_unlocks')
            .insert({
                user_id: userId,
                avatar_id: avatarId,
                unlock_method: method
            })
            .select()
            .maybeSingle();

        if (error) throw error;

        return { success: true, avatarId };
    } catch (error) {
        console.warn('Error unlocking avatar:', error);
        return { success: false, error: error.message };
    }
}

/**
 * Get user's custom avatar gallery
 */
export async function getCustomAvatarGallery(userId, { includeDeleted = false } = {}) {
    let query = supabase.from('custom_avatar_gallery')
        .select('id, image_url, prompt, is_deleted')
        .eq('user_id', userId);
    if (!includeDeleted) query = query.eq('is_deleted', false);
    const { data, error } = await query.order('created_at', { ascending: false });
    if (error || !Array.isArray(data)) throw new Error('Could not load your custom avatars. Please try again.');
    return data;
}

/**
 * Delete a custom avatar from gallery
 */
export async function deleteCustomAvatar(userId, avatarId) {
    try {
        const { data, error } = await supabase
            .from('custom_avatar_gallery')
            .update({ is_deleted: true })
            .eq('id', avatarId)
            .eq('user_id', userId)
            .select('id,is_deleted')
            .maybeSingle();

        if (error || data?.id !== avatarId || !data.is_deleted) throw new Error('Choose another avatar first if this portrait is in use. Refresh your gallery and try again.');

        return { success: true };
    } catch (error) {
        console.warn('Error deleting custom avatar:', error);
        return { success: false, error: error.message };
    }
}

/**
 * Initialize FREE avatars for a new user
 */
export async function initializeFreeAvatars(userId) {
    try {
        const { error } = await supabase.rpc('unlock_free_avatars', {
            p_user_id: userId
        });

        if (error) throw error;

        return { success: true };
    } catch (error) {
        console.warn('Error initializing free avatars:', error);
        return { success: false, error: error.message };
    }
}

export default {
    getUserAvatar,
    resolvePresetAvatar,
    setPresetAvatar,
    generateCustomAvatar,
    isAvatarUnlocked,
    getAvailableAvatars,
    unlockAvatar,
    getCustomAvatarGallery,
    deleteCustomAvatar,
    initializeFreeAvatars
};
