import React from 'react';
import { approvedHeaderAssets, approvedHeaderCss } from './approvedHeaderSkin';

/**
 * The World Hub uses the lobby search bar's chrome frame, icons only (owner,
 * 2026-12-22); every control keeps its spoken label. Commander retains its
 * chrome presentation. Both use the same artwork and controls.
 * Callers own identity, entitlements, badge counts and navigation.
 */
export default function ApprovedHeaderSurface({
  prefix = 'approved-global-header',
  menuProps,
  onBack,
  onHub,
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
      <div className="sp-header-frame" data-header-theme={isHub ? 'cobalt' : 'chrome'} data-membership={isVip ? 'vip' : 'standard'}>
        <div className="sp-header-left">
          <button type="button" data-compact="true" className={buttonClass('menu')} {...menuProps} onClick={menuProps?.onClick}>
            <span className="sp-header-nav-art sp-header-nav-art--menu" aria-hidden="true" />
          </button>
          <button type="button" data-compact="true" className={buttonClass('back')} onClick={onBack} aria-label="Go Back">
            <span className="sp-header-nav-art sp-header-nav-art--back" aria-hidden="true" />
          </button>
          <button type="button" data-compact="true" className={buttonClass('hub')} onClick={onHub} aria-label="Go To The Hub">
            <span className="sp-header-nav-art sp-header-nav-art--hub" aria-hidden="true" />
          </button>
        </div>
        <div className="sp-header-brand" role="img" aria-label="Smarter.Poker">
          <span className="sp-header-brand-art" aria-hidden="true" />
        </div>
        <div className="sp-header-actions">
          <button type="button" data-compact="true" className={buttonClass('profile')} onClick={onProfile} aria-label="My Profile">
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
          </button>
          <button type="button" data-compact="true" className={buttonClass('wallet')} onClick={onWallet} aria-label="Diamond Wallet">
            <span className="sp-header-icon sp-header-icon--wallet" aria-hidden="true" />
          </button>
          {isVip && (
            <button type="button" data-compact="true" className={`${buttonClass('vip')} ${prefix}__vip--active`} onClick={onVip} aria-label="VIP Membership Active" data-vip-active="true">
              <span className="sp-header-icon sp-header-icon--vip" aria-hidden="true" />
            </button>
          )}
          <button type="button" data-compact="true" className={buttonClass('messenger')} onClick={onMessages} aria-label={isHub ? 'Inbox Messages' : 'Messages'}>
            <span className="sp-header-icon sp-header-icon--messages" aria-hidden="true" />
            {badge(unreadCount)}
          </button>
          <button type="button" data-compact="true" className={buttonClass('notifications')} onClick={onNotifications} aria-label={isHub ? 'Alerts And Notifications' : 'Notifications'}>
            <span className="sp-header-icon sp-header-icon--alerts" aria-hidden="true" />
            {badge(notificationCount)}
          </button>
        </div>
      </div>
    </>
  );
}
