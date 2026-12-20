import { databaseServiceClient } from '../../../src/lib/server/databaseServiceAuthority';
import { dispatchTournamentReminders } from '../../../src/lib/push/tournament-reminder-delivery';

export const config = { maxDuration: 90 };

export default async function handler(req, res) {
    try {
        const client = await databaseServiceClient(req);
        if (!client) return res.status(401).json({ error: 'Unauthorized' });
        if (req.method === 'GET') {
            res.setHeader('Cache-Control', 'no-store');
            return res.status(200).json({ reminderProtocol: 1, reminderAuth: 'database_service_role' });
        }
        if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });
        return res.status(200).json(await dispatchTournamentReminders(client));
    } catch {
        return res.status(503).json({ error: 'Reminder Dispatch Unavailable' });
    }
}
