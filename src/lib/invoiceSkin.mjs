// One place for the look of every invoice, statement and weekly money screen in
// Messenger. Today it is the messenger's own theme; a new look is made by adding
// its surfaces here, so no screen can drift or pick its own colour.
export function invoiceSkin(theme = {}) {
    return theme;
}

export const primaryKey = C => ({ background: C.primary || C.blue, color: '#fff', border: `1px solid ${C.edge || C.blue}`, borderRadius: 9, boxShadow: C.raised, fontWeight: 700 });
export const metalKey = C => ({ background: C.card, color: C.text, border: `1px solid ${C.edge || C.border}`, borderRadius: 9, boxShadow: C.raised, fontWeight: 600 });
export const metalCard = C => ({ background: C.card, color: C.text, border: `1px solid ${C.edge || C.border}`, boxShadow: C.raised });
export const metalWell = C => ({ background: C.well || C.card, color: C.text, border: `1px solid ${C.border}`, boxShadow: C.pressed });
