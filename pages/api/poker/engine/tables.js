/**
 * GET  /api/poker/engine/tables          → List all active tables
 * GET  /api/poker/engine/tables?id=X     → Get specific table info
 * POST and DELETE                        → retired (410), see below
 *
 * Creating and closing a table through this route is retired (2026-12-10,
 * route audit WH-D2). POST handed the request body to
 * GameController.createTable, which inserts into public.tables as the service
 * role: any signed-in account could put a table with its own blinds and rake
 * into any club by naming that club's id, with no membership or role check.
 * DELETE let any signed-in account close a table that had no club. No client
 * in World Hub, Club Arena, Commander or the workers calls either method;
 * Club Arena creates and closes its tables through its own engine, where the
 * club, union and rake rules are enforced.
 */

import { getController } from '../../../../src/lib/poker-engine/GameController';
const { applyCors } = require('../../../../src/lib/cors');
const { applyRateLimit } = require('../../../../src/lib/poker-engine/RateLimiter');
import { reportApiError } from '../../../../src/lib/apiErrorHandler';



export default async function handler(req, res) {
    if (!applyCors(req, res, { methods: 'GET, OPTIONS', headers: 'Content-Type, x-user-id, Authorization' })) return;
try {

    // Rate limit
    if (!applyRateLimit(req, res, 'poker/engine/tables')) return;

    // Retired writes: answered before the engine or the database is touched.
    if (req.method === 'POST' || req.method === 'DELETE') {
      res.setHeader('Cache-Control', 'no-store');
      return res.status(410).json({
        success: false,
        error: 'table_writes_retired',
        message: 'Tables Are Created And Closed In Club Arena.',
      });
    }

    try {
      const controller = await getController();

      // ── LIST TABLES ──
      if (req.method === 'GET') {
        const safeQ = (v) => v ? (Array.isArray(v) ? String(v[0]) : typeof v === 'object' ? null : String(v)) : v;
        const id = safeQ(req.query.id);

        if (id) {
          // Cold-start guard: if this specific table isn't in memory, recover it first
          await controller.ensureTable(id);
          const info = controller.getTableInfo(id);
          if (!info) return res.status(404).json({ error: 'Table not found' });
          return res.json(info);
        }

        const tables = await controller.listTables();
        return res.json({ tables });
      }

      return res.status(405).json({ error: 'Method not allowed' });
    } catch (err) {
      console.warn('[engine/tables]', err);
      return res.status(500).json({ error: 'Internal error' });
    }

  } catch (err) {
      try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
    console.warn('[API Error]', err);
    if (!res.headersSent) return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
