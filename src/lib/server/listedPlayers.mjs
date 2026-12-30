import { selectInBatches } from '../inBatches.mjs';

// Eligibility must be checked before taking a prize, rank, total or page.
// Missing profiles are not players. A failed lookup is not a shorter board.
export async function listedPlayerMap(db, ids, columns = 'id') {
    const { data, error } = await selectInBatches(ids, batch =>
        db.from('hub_listed_profiles').select(columns).in('id', batch)
    );
    if (error) throw error;
    return new Map(data.map(profile => [profile.id, profile]));
}

export async function listedCheckins(db, rows) {
    // Historical venue data includes anonymous strings in the id field.
    const ids = rows.map(row => row.user_id).filter(id =>
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
    );
    const listed = await listedPlayerMap(db, ids);
    return rows.filter(row => listed.has(row.user_id));
}
