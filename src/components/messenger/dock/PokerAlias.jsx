import { BadgeCheck } from 'lucide-react';
import { isSupportThread } from '../../../lib/messenger/arenaRewards.mjs';
import { dockProfilePath } from './dockState.mjs';

export function SupportBadge({ thread }) {
    return isSupportThread(thread) ? (
        <BadgeCheck size={17} role="img" aria-label="Verified Smarter.Poker Support"
            style={{ verticalAlign: 'middle', color: '#80d5ff', flexShrink: 0, marginRight: 4 }} />
    ) : null;
}

// When the display name already is the alias, link its single occurrence.
export function PokerAlias({ conversation, account }) {
  const path = account.adminPath || dockProfilePath(conversation);
  const text = account.alias || account.name;
  if (!path) return text;
  return (
    <a
      href={path}
      target="_blank"
      rel="noopener noreferrer"
      title={account.adminPath ? 'Manage Player In A New Tab' : 'Open Player Profile In A New Tab'}
      data-user-content
      style={{ position: 'relative', color: 'inherit', textDecoration: 'underline', textUnderlineOffset: 2 }}
      onClick={(event) => event.stopPropagation()}
      onContextMenu={(event) => event.stopPropagation()}
      onTouchStart={(event) => event.stopPropagation()}
    >
      {text}
    </a>
  );
}

export function AccountLabel({ conversation, account }) {
  return (
    <>
      <SupportBadge thread={conversation} />
      {account.alias && <span>{account.name} </span>}
      <PokerAlias conversation={conversation} account={account} />
    </>
  );
}
