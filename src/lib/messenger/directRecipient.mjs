// Same account boundary as fn_get_user_conversations. Empty conversations
// and outgoing welcomes can bypass that reader, including after retirement.
export async function directRecipientVisible(db, sender, recipient) {
    if (!recipient || recipient === sender) return false;
    async function certificationAccount(id) {
        const { data, error } = await db.rpc('fn_ca_is_cert_account', { p_user_id: id });
        if (error || typeof data !== 'boolean') throw new Error('Recipient Check Unavailable');
        return data;
    }
    return !(await certificationAccount(recipient)) || await certificationAccount(sender);
}
