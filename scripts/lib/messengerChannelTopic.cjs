// The realtime topic of an open messenger conversation, as the test harnesses
// see it. pages/hub/messenger.js joins `conversation:<id>:<random suffix>`
// (a fresh suffix per mount, so two panes never share one channel object);
// the realtime socket prefixes it with `realtime:`. A harness that compared the
// unsuffixed name exactly found no socket and never delivered its incoming
// message (found 2026-12-21). Both browser harnesses use this one rule.
'use strict';

function isConversationTopic(topic, conversationId) {
    const base = `realtime:conversation:${conversationId}`;
    const value = String(topic || '');
    return value === base || value.startsWith(`${base}:`);
}

module.exports = { isConversationTopic };
