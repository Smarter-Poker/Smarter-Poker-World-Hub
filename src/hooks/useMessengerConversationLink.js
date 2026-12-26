import { useEffect, useRef } from 'react';

// A cold route can change scope while authentication and the inbox initialize.
// Consume the link only when its verified response is actually accepted.
export default function useMessengerConversationLink({ userId, scope, conversation, draft, invoiceId, messageId, resolve }) {
    const handled = useRef(null);
    const resolver = useRef(resolve);
    resolver.current = resolve;
    useEffect(() => {
        const question = typeof invoiceId === 'string' && invoiceId;
        const targetMessage = typeof messageId === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(messageId)
            ? messageId
            : null;
        if (!userId || (!question && (typeof conversation !== 'string' || !conversation))) {
            handled.current = null;
            return;
        }
        const key = targetMessage
            ? JSON.stringify([userId, conversation || null, question || null, targetMessage])
            : JSON.stringify([userId, conversation || null, question || null]);
        if (handled.current === key) return;
        let current = true;
        resolver.current(conversation, typeof draft === 'string' ? draft : '', {
            ...(question ? { invoiceId: question } : {}),
            ...(targetMessage ? { messageId: targetMessage } : {}),
            isCurrent: () => current,
            onResolved: () => { if (current) handled.current = key; },
        });
        return () => { current = false; };
    }, [userId, scope, conversation, draft, invoiceId, messageId]);
}
