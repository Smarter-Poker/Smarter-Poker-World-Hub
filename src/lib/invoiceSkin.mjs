<<<<<<< HEAD
// The look of every invoice, statement and weekly money screen in Messenger:
// dark navy steel, silver text, ice blue links and a cobalt primary key
// (docs/SMARTERDESIGN.md palette). One place, so a screen cannot drift flat or
// pick its own colour again. Pass the messenger theme in and use the result.
export function invoiceSkin(theme = {}) {
    return {
        ...theme,
        skin: 'invoice',
        bg: '#0a121d',
        panel: 'radial-gradient(130% 70% at 50% 0%, #1a2a40 0%, #0f1926 46%, #0a121d 100%)',
        card: 'linear-gradient(180deg, #233650 0%, #16243a 44%, #0e1828 100%)',
        well: 'linear-gradient(180deg, #08101a, #101b2a)',
        border: '#3a4f69',
        edge: '#5d7896',
        text: '#f4f8ff',
        textSec: '#bdd0e2',
        blue: '#86daff',
        primary: 'linear-gradient(180deg, #2f97ff 0%, #0c5fd0 30%, #073c8a 78%, #1460c6 100%)',
        raised: 'inset 0 1px 0 rgba(214, 232, 255, 0.34), inset 0 -1px 0 rgba(0, 0, 0, 0.55), 0 6px 16px rgba(0, 0, 0, 0.45)',
        pressed: 'inset 0 2px 5px rgba(0, 0, 0, 0.7), inset 0 -1px 0 rgba(150, 190, 230, 0.16)',
    };
}

export const primaryKey = C => ({ background: C.primary || C.blue, color: '#fff', border: `1px solid ${C.edge || C.blue}`, borderRadius: 9, boxShadow: C.raised,
    textShadow: '0 1px 2px rgba(0, 0, 0, 0.6)', fontWeight: 700 });
=======
// One place for the look of every invoice, statement and weekly money screen in
// Messenger. Today it is the messenger's own theme; a new look is made by adding
// its surfaces here, so no screen can drift or pick its own colour.
export function invoiceSkin(theme = {}) {
    return theme;
}

export const primaryKey = C => ({ background: C.primary || C.blue, color: '#fff', border: `1px solid ${C.edge || C.blue}`, borderRadius: 9, boxShadow: C.raised, fontWeight: 700 });
>>>>>>> origin/main
export const metalKey = C => ({ background: C.card, color: C.text, border: `1px solid ${C.edge || C.border}`, borderRadius: 9, boxShadow: C.raised, fontWeight: 600 });
export const metalCard = C => ({ background: C.card, color: C.text, border: `1px solid ${C.edge || C.border}`, boxShadow: C.raised });
export const metalWell = C => ({ background: C.well || C.card, color: C.text, border: `1px solid ${C.border}`, boxShadow: C.pressed });
