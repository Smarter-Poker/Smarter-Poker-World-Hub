export async function dispatchSatelliteAwardMessages(supabase) {
    try {
        const { data, error } = await supabase.rpc('fn_ca_dispatch_satellite_award_messages')
            .abortSignal(AbortSignal.timeout(5000));
        if (error) throw error;
        if (!data || !['sent', 'skipped', 'deferred'].every(key => Number.isInteger(data[key]) && data[key] >= 0)) {
            throw new Error('invalid satellite award delivery receipt');
        }
        return data;
    } catch (error) {
        console.warn('[push-dispatch] satellite Messenger batch unconfirmed:', error?.message);
        return { unconfirmed: true };
    }
}
