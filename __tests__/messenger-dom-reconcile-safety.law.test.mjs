import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const REPO_ROOT = resolve(import.meta.dirname, '..');
const MESSENGER_PATH = join(REPO_ROOT, 'pages/hub/messenger.js');

describe('Messenger DOM Reconciliation Safety Law (hardens Dec 15 Android Chrome NotFoundError removeChild)', () => {
  const src = readFileSync(MESSENGER_PATH, 'utf8');
  const mainStart = src.indexOf('<main');
  const mainEnd = src.indexOf('</main', mainStart);
  assert.ok(mainStart > 0 && mainEnd > mainStart, 'messenger.js must contain <main>...</main>');
  const mainBlock = src.slice(mainStart, mainEnd);

  it('keys mutually-exclusive <main> conversation vs empty-state branches so React never patches translated text in place', () => {
    assert.match(mainBlock, /<Fragment key=\{`conv:\$\{activeConversation\.id\}`\}>/);
    assert.match(mainBlock, /<div key="no-conversation"/);
  });

  it('keys loading, empty, and message-list containers inside the message scroll panel and wraps bare text nodes', () => {
    assert.match(mainBlock, /<div key="loading-messages"/);
    assert.match(mainBlock, /<div key="empty-messages"/);
    assert.match(mainBlock, /<div key="message-list">/);
    assert.doesNotMatch(
      mainBlock,
      /<div style=\{\{ fontSize: 32, marginBottom: 8 \}\}>👋<\/div>\s*\n\s*Say Hi To Start The Conversation!/
    );
    assert.match(mainBlock, /<div><span>Say Hi To Start The Conversation!<\/span><\/div>/);
  });

  it('wraps dynamic connection status and search result count text nodes in <span> inside <main>', () => {
    assert.match(mainBlock, /<span key=\{`label-\$\{connectionStatus\}`\}>/);
    assert.doesNotMatch(mainBlock, /\{messageSearchResults\.length\} result\{/);
    assert.match(
      mainBlock,
      /<span>\{`\$\{messageSearchResults\.length\} \$\{messageSearchResults\.length === 1 \? 'Result' : 'Results'\}`\}<\/span>/
    );
  });

  it('keys top-level, sidebar, and shared-media branches in pages/hub/messenger.js with no duplicate @keyframes pulse', () => {
    assert.match(src, /<Fragment key="messenger-loading">/);
    assert.match(src, /<Fragment key="messenger-signed-out">/);
    assert.match(src, /<Fragment key="messenger-authenticated">/);
    assert.match(src, /<div key="inbox-loading"/);
    assert.match(src, /<div key="inbox-error"/);
    assert.match(src, /<div key="inbox-empty"/);
    assert.match(src, /<Fragment key="inbox-list">/);
    assert.match(src, /<div key="shared-media-empty"/);
    assert.match(src, /<div key="shared-media-grid"/);
    const pulseMatches = src.match(/@keyframes\s+pulse\b/g) || [];
    assert.equal(pulseMatches.length, 1, 'messenger.js must not declare duplicate @keyframes pulse blocks');
  });

  it('hoists MessageStatusIcon out of MessageBubble render so status ticks never unmount/remount every render', () => {
    const bubbleSrc = readFileSync(join(REPO_ROOT, 'src/components/messenger/MessageBubble.js'), 'utf8');
    assert.doesNotMatch(bubbleSrc, /const\s+StatusIcon\s*=\s*\(\)\s*=>/);
    assert.match(bubbleSrc, /function\s+MessageStatusIcon\s*\(/);
    assert.match(bubbleSrc, /<MessageStatusIcon\b/);
    assert.match(bubbleSrc, /<span key="message-time">\{formatMessageTime/);
    assert.match(bubbleSrc, /<span key="unsent-message"/);
    assert.match(bubbleSrc, /<MessageContent key="message-content"/);
  });

  it('keys status/empty/loading transitions and wraps text siblings in MessengerChat, MessengerDock, and ConversationItem', () => {
    const chatSrc = readFileSync(join(REPO_ROOT, 'src/components/messenger/dock/MessengerChat.jsx'), 'utf8');
    assert.match(chatSrc, /<p key="dock-loading"/);
    assert.match(chatSrc, /<p key="dock-empty"/);
    assert.match(chatSrc, /<span key="status-sending">Sending\.\.\.<\/span>/);
    assert.match(chatSrc, /<button key="status-failed"/);
    assert.match(chatSrc, /<span key="status-read">Seen<\/span>/);
    assert.match(chatSrc, /<span key="status-sent">Sent<\/span>/);

    const dockSrc = readFileSync(join(REPO_ROOT, 'src/components/messenger/dock/MessengerDock.jsx'), 'utf8');
    assert.match(dockSrc, /<section key="dock-inbox"/);
    assert.match(dockSrc, /<p key="dock-inbox-loading"/);
    assert.match(dockSrc, /<p key="dock-inbox-empty"/);

    const itemSrc = readFileSync(join(REPO_ROOT, 'src/components/messenger/ConversationItem.js'), 'utf8');
    assert.match(itemSrc, /<span key="draft-preview">/);
    assert.match(itemSrc, /<span key="last-message-preview">/);
  });

  it('keys conditional banners/buttons and eliminates adjacent text nodes in messenger.js, MessageBubble, MessengerChat, and MessageInput (2026-12-16 sibling audit)', () => {
    assert.match(mainBlock, /<div key="connection-banner"/);
    assert.match(mainBlock, /<div key="continuity-bar"/);
    assert.match(mainBlock, /<button key="jump-first-unread"/);
    assert.match(mainBlock, /<button key="jump-latest"/);
    assert.match(mainBlock, /<button key="retry-history"/);

    const bubbleSrc = readFileSync(join(REPO_ROOT, 'src/components/messenger/MessageBubble.js'), 'utf8');
    assert.doesNotMatch(bubbleSrc, /(?<!\$)\{media\.kind === 'video' \? 'Video' : media\.kind === 'audio' \? 'Voice Message' : 'Photo'\}\s*·\s*Tap To Open/);
    assert.match(bubbleSrc, /\{\`\$\{media\.kind === 'video' \? 'Video' : media\.kind === 'audio' \? 'Voice Message' : 'Photo'\} · Tap To Open\`\}/);

    const chatSrc = readFileSync(join(REPO_ROOT, 'src/components/messenger/dock/MessengerChat.jsx'), 'utf8');
    assert.doesNotMatch(chatSrc, /(?<!\$)\{media\.kind === 'video' \? 'Video' : 'Photo'\}\s*·\s*Tap To Open/);
    assert.match(chatSrc, /<span>\{\`\$\{media\.kind === 'video' \? 'Video' : 'Photo'\} · Tap To Open\`\}<\/span>/);

    const inputSrc = readFileSync(join(REPO_ROOT, 'src/components/messenger/MessageInput.js'), 'utf8');
    assert.match(inputSrc, /<div key="uploading-banner" data-upload-progress/);
    assert.match(inputSrc, /<div key="attachment-preview" data-attachment-preview/);
    assert.match(inputSrc, /<video[\s\S]*?key="video-preview"/);
    assert.match(inputSrc, /<img[\s\S]*?key="image-preview"/);
  });
});
