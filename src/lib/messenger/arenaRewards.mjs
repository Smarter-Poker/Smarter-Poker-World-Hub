// Personal inbox only. A sender name or a client-written metadata flag is
// never evidence of a support identity or of an earned reward.
export const SUPPORT_ID = '7f5b582a-b07e-40c6-81cc-35fbfd74b885';
export function isSupportThread(thread) {
    return thread?.otherUser?.id === SUPPORT_ID && !thread.is_group && !thread.isAccounting
        && !thread.otherUser.is_club_identity && !thread.context_entity_id;
}

const kinds = new Set(['arena_support_welcome', 'kings_phone_offer', 'arena_phone_reminder',
    'arena_spin_reminder', 'arena_phone_reward', 'arena_welcome_back']);

export function arenaCandidate(message, actorId) {
    return Boolean(actorId && message?.id && message.sender_id !== actorId && !message.is_deleted
        && message.message_type === 'text' && kinds.has(message.media_metadata?.kind));
}

const labels = {
    en: ['Verify Phone for 500 Diamonds', 'Play Your Free Spin', 'Open Diamond Spins', 'My Rewards',
        'Phone verified. Your 500 Diamonds were credited.', 'Your phone is already verified.',
        'This offer is no longer available.', 'You’ve used your free spin.', 'Welcome to Poker Arena!', 'Find a Game'],
    es: ['Verifica tu teléfono para recibir 500 Diamantes', 'Usa tu giro gratis', 'Abrir Diamond Spins', 'Mis recompensas',
        'Teléfono verificado. Recibiste 500 Diamantes.', 'Tu teléfono ya está verificado.',
        'Esta oferta ya no está disponible.', 'Ya usaste tu giro gratis.', '¡Te damos la bienvenida a Poker Arena!', 'Buscar una partida'],
    pt: ['Verifique seu telefone para receber 500 Diamantes', 'Use seu giro grátis', 'Abrir Diamond Spins', 'Minhas recompensas',
        'Telefone verificado. Você recebeu 500 Diamantes.', 'Seu telefone já foi verificado.',
        'Esta oferta não está mais disponível.', 'Você já usou seu giro grátis.', 'Boas-vindas à Poker Arena!', 'Encontrar um jogo'],
    fr: ['Vérifier mon téléphone pour 500 Diamants', 'Utiliser mon tour gratuit', 'Ouvrir Diamond Spins', 'Mes récompenses',
        'Téléphone vérifié. Vous avez reçu 500 Diamants.', 'Votre téléphone est déjà vérifié.',
        'Cette offre n’est plus disponible.', 'Vous avez déjà utilisé votre tour gratuit.', 'Bienvenue dans Poker Arena !', 'Trouver une partie'],
};

export function arenaCard(message, actorId, rewards) {
    if (!arenaCandidate(message, actorId) || rewards?.user_id !== actorId ||
        !Array.isArray(rewards.message_ids) || !rewards.message_ids.includes(message.id)) return null;
    const { kind, locale, club_id: originalClub } = message.media_metadata;
    const language = String(locale || rewards.locale || 'en').toLowerCase().split(/[-_]/)[0];
    const words = Object.hasOwn(labels, language) ? labels[language] : labels.en;
    const [verify, spin, wheel, center, paid, verified, expired, used, welcome, play] = words;
    const phone = kind === 'kings_phone_offer' || kind === 'arena_phone_reminder';
    const intro = kind === 'arena_support_welcome';
    const source = String(message.content || '');
    const spinOffer = kind === 'arena_spin_reminder' || (intro && (message.media_metadata.free_spin === true || /\/wheel\b/.test(source)));
    const club = rewards.club_id;
    const validClub = typeof club === 'string'
        && /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(club);
    const offeredClub = originalClub || source.match(/\/clubs\/([a-f\d-]+)\/wheel/i)?.[1];
    // The wheel can fund its welcome spin even while paid spins are closed.
    const sameClub = !offeredClub || offeredClub === club;
    const canSpin = validClub && rewards.free_spin_available === true && sameClub;
    const canOpen = canSpin || (validClub && rewards.wheel_available === true);
    const eligible = rewards.phone_eligible === true && !rewards.phone_verified && !rewards.phone_reward_paid;
    let text = source.replace(/https?:\/\/\S+/gi, '').replace(/\n{3,}/g, '\n\n').trim();
    const actions = [];
    // A combined dispatch puts the spin in a separate paragraph. Its
    // expiration must never remove a still-valid verification offer.
    if (phone && message.media_metadata.free_spin === true && !canSpin) {
        text = text.split(/\n\s*\n/, 1)[0].trim() || verify;
    }
    if (kind === 'arena_welcome_back') actions.push({ label: play, href: '/hub/club-arena/' });
    if (phone && !eligible) text = rewards.phone_reward_paid ? paid : rewards.phone_verified ? verified : expired;
    if (spinOffer && !canSpin) {
        text = (intro ? welcome + ' ' : '') + (rewards.free_spin_used && sameClub ? used : expired);
    }
    if (phone && eligible) actions.push({ action: 'verify', label: verify, href: '/hub/verify-phone?choice=phone&from=rewards' });
    if (canOpen && (phone || spinOffer || kind === 'arena_phone_reward')) {
        actions.push({ action: 'spin', label: canSpin ? spin : wheel, href: '/hub/club-arena/clubs/' + club + '/wheel' });
    }
    actions.push({ action: 'rewards', label: center, href: '/hub/new-player-rewards' });
    return { text, actions };
}
