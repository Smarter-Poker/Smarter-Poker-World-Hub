/** Check required production configuration once per server startup. */
export async function register() {
    // This app's own named Supabase secret key, when set, replaces the shared
    // legacy service key for every reader (src/lib/supabaseSecretKey.js).
    // First, so the configuration check below sees the key in use.
    if (process.env.NEXT_RUNTIME === 'nodejs') {
        require('./lib/supabaseSecretKey').installSupabaseSecretKey(process.env);
    }
    if (process.env.NEXT_RUNTIME === 'nodejs') {
        const { checkProductionEnv } = require('./lib/envGuard');
        checkProductionEnv({ force: true });
    }
}
