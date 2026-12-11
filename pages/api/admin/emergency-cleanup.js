/**
 * RETIRED 2026-12-10 (security lane WH-D5).
 *
 * This was a one-time tool from the removal of generated photo posts. Called
 * with its secret it deleted every photo post and every image story of every
 * content author, with no list of what to delete, no dry run and no record
 * of what it removed. Nothing in the repository calls it (no page, script,
 * workflow or scheduled job), so it stayed deployed only as a way to lose
 * content. It now answers 410 and holds no database client.
 *
 * If content has to be removed again, do it as a reviewed, scoped operation
 * that names the rows, not by bringing this route back.
 */
export default function handler(req, res) {
    return res.status(410).json({
        error: 'This endpoint has been retired.',
    });
}
