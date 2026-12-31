import { useState } from 'react';
import { getVerifiedCheckoutAuthorization } from '../../lib/store/checkoutAuthorization';
import { boundedCommerceFetch } from '../../lib/store/boundedCommerceFetch';
import { vipKitStyles as vipKit } from './VipKit';

/**
 * Inline one-tap email verification resend control shown inside VIP surfaces
 * when an account is otherwise eligible for the $1 first month but has not
 * yet verified its email (`vipIntro.reason === 'verify_contact'`).
 *
 * Calls the authoritative POST /api/email/send-verification route with the
 * verified Bearer token. If the server reports `alreadyVerified: true`, calls
 * `onVerified()` so the VIP price plate refreshes immediately to $1.
 */
export default function VipVerifyEmailButton({ accountId, onVerified = null, className = '' }) {
  const [status, setStatus] = useState('idle'); // 'idle' | 'sending' | 'sent' | 'error'
  const [message, setMessage] = useState('');

  if (!accountId) return null;

  const handleResend = async () => {
    if (status === 'sending') return;
    setStatus('sending');
    setMessage('');
    try {
      const auth = await getVerifiedCheckoutAuthorization(accountId);
      if (!auth?.accessToken) {
        setStatus('error');
        setMessage('Please Sign In Again To Verify Your Email.');
        return;
      }
      const response = await boundedCommerceFetch('/api/email/send-verification', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${auth.accessToken}`,
        },
        body: JSON.stringify({}),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok || body?.success !== true) {
        setStatus('error');
        setMessage(body?.error || 'Could Not Send Verification Email. Please Try Again.');
        return;
      }
      if (body.alreadyVerified === true) {
        setStatus('sent');
        setMessage('Email Verified — Refreshing Your $1 VIP Offer.');
        onVerified?.();
        return;
      }
      setStatus('sent');
      setMessage('Verification Email Sent. Check Your Inbox To Unlock The $1 First Month.');
    } catch (_err) {
      setStatus('error');
      setMessage('Could Not Send Verification Email. Please Try Again.');
    }
  };

  return (
    <div
      className={className}
      data-vip-verify-email-inline=""
      style={{ marginTop: 10, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}
    >
      <button
        type="button"
        className={vipKit.ghost}
        data-vip-resend-verification=""
        disabled={status === 'sending'}
        onClick={handleResend}
      >
        {status === 'sending'
          ? 'Sending Verification Email...'
          : status === 'sent'
            ? 'Resend Verification Email'
            : 'Send Verification Email'}
      </button>
      {message && (
        <p
          role="status"
          aria-live="polite"
          style={{ margin: 0, fontSize: 13, opacity: 0.9, textAlign: 'center' }}
        >
          {message}
        </p>
      )}
    </div>
  );
}
