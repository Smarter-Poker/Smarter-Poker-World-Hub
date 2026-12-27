/** The line in a help ticket that says it has a picture. Imports nothing, so a page may import it. */
export const PROOF_LINE = 'Picture: Attached (Staff Only)';

export const hasProof = (description) => String(description || '').split('\n').includes(PROOF_LINE);
