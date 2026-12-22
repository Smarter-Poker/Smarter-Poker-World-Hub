import React from 'react';
import { approvedHeaderAssets, approvedHeaderCss } from './approvedHeaderSkin';

/**
 * The World Hub uses the approved cobalt frame with live labels. Commander
 * retains its chrome presentation. Both use the same artwork and controls.
 * Callers own identity, entitlements, badge counts and navigation.
 */
export default function ApprovedHeaderSurface({
  prefix = 'approved-global-header',
  menuProps,
  onBack,
  onHub,
  onSearch,
  onProfile,
  onWallet,
  onVip,
  onMessages,
  onNotifications,
  avatarSrc,
  isVip = false,
  unreadCount = 0,
  notificationCount = 0,
}) {
  const isHub = prefix === 'approved-global-header';
  const caption = (label) => isHub ? <span className="sp-header-caption" aria-hidden="true">{label}</span> : null;
  const buttonClass = (name) => `${prefix}__button ${prefix}__${name} sp-header-button`;
  const badge = (count) => count > 0 ? (
    <span className={`${prefix}__badge sp-header-badge`} aria-live="polite" aria-atomic="true">
      {count > 99 ? '99+' : count}
    </span>
  ) : null;
  return (
    <>
      {Object.entries(approvedHeaderAssets).map(([name, asset]) => (
        <link key={name} rel="preload" as="image" href={asset.avif} type="image/avif" fetchpriority="high" />
      ))}
      <style dangerouslySetInnerHTML={{ __html: approvedHeaderCss }} />
      <div className="sp-header-frame" data-header-theme={isHub ? 'cobalt' : 'chrome'} data-membership={isVip ? 'vip' : 'standard'} data-header-search={onSearch ? 'true' : undefined}>
        <div className="sp-header-left">
          <button type="button" data-compact="true" className={buttonClass('menu')} {...menuProps} onClick={menuProps?.onClick}>
            <span className="sp-header-nav-art sp-header-nav-art--menu" aria-hidden="true" />
            {caption('Menu')}
          </button>
          <button type="button" data-compact="true" className={buttonClass('back')} onClick={onBack} aria-label="Go Back">
            <span className="sp-header-nav-art sp-header-nav-art--back" aria-hidden="true" />
          </button>
          <button type="button" data-compact="true" className={buttonClass('hub')} onClick={onHub} aria-label="Go To The Hub">
            <span className="sp-header-nav-art sp-header-nav-art--hub" aria-hidden="true" />
          </button>
          {/* The lobby's search sits under Back and Hub (owner, 2026-12-22)
              and opens the page's own search. Only a page that has one passes it. */}
          {onSearch && (
            <button type="button" className={`${prefix}__search sp-header-search`} onClick={onSearch} aria-label="Search Smarter.Poker" aria-haspopup="dialog" data-header-search-button>
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true">
                <circle cx="11" cy="11" r="7" /><path d="M21 21l-5-5" />
              </svg>
              <span>Search</span>
            </button>
          )}
        </div>
        <div className="sp-header-brand" role="img" aria-label="Smarter.Poker">
          <span className="sp-header-brand-art" aria-hidden="true" />
        </div>
        <div className="sp-header-actions">
          <button type="button" data-compact="true" className={buttonClass('profile')} onClick={onProfile} aria-label={isHub && isVip ? 'My Profile (Me)' : 'My Profile'}>
            <span className={`${prefix}__avatar-slot sp-header-avatar-slot`} aria-hidden="true">
              <img
                src={avatarSrc || '/default-avatar.png'}
                alt="Smarter.Poker Member Avatar"
                width="64"
                height="64"
                decoding="async"
                className={`${prefix}__avatar sp-header-avatar`}
                onError={(event) => {
                  if (!event.currentTarget.src.endsWith('/default-avatar.png')) {
                    event.currentTarget.src = '/default-avatar.png';
                  }
                }}
              />
            </span>
            {caption('Profile')}
            {isHub && isVip && <span className="sp-header-short-name" aria-hidden="true">Me</span>}
          </button>
          <button type="button" data-compact="true" className={buttonClass('wallet')} onClick={onWallet} aria-label="Diamond Wallet">
            <span className="sp-header-icon sp-header-icon--wallet" aria-hidden="true" />
            {caption('Wallet')}
          </button>
          {isVip && (
            <button type="button" data-compact="true" className={`${buttonClass('vip')} ${prefix}__vip--active`} onClick={onVip} aria-label="VIP Membership Active" data-vip-active="true">
              <span className="sp-header-icon sp-header-icon--vip" aria-hidden="true" />
              {caption('VIP')}
            </button>
          )}
          <button type="button" data-compact="true" className={buttonClass('messenger')} onClick={onMessages} aria-label={isHub ? 'Inbox Messages' : 'Messages'}>
            <span className="sp-header-icon sp-header-icon--messages" aria-hidden="true" />
            {badge(unreadCount)}
            {caption('Inbox')}
          </button>
          <button type="button" data-compact="true" className={buttonClass('notifications')} onClick={onNotifications} aria-label={isHub ? 'Alerts And Notifications' : 'Notifications'}>
            <span className="sp-header-icon sp-header-icon--alerts" aria-hidden="true" />
            {badge(notificationCount)}
            {caption('Alerts')}
          </button>
        </div>
      </div>
    </>
  );
}
