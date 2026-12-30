import React, { useRef, useState } from 'react';
import Link from 'next/link';
import styles from './OrganizerContacts.module.css';

const endpoint = '/api/admin/organizer-contacts';
const labels = { email: 'Email', phone: 'Phone', website: 'Website', social: 'Social', contact: 'Contact' };

function date(value) {
  return Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleString() : '';
}

// Treat scraped addresses as untrusted text. Never open or prefetch them here.
function address(value) {
  try {
    const url = new URL(value);
    if (['https:', 'http:'].includes(url.protocol) && !url.username && !url.password) {
      return url.origin + url.pathname;
    }
  } catch { /* A record can lack a website. */ }
  return '';
}

export default function OrganizerContacts({ kind, id, request }) {
  const [panel, setPanel] = useState(null);
  const loading = useRef(null);

  function close() {
    loading.current = null;
    setPanel(null);
  }

  async function load(refresh = false) {
    if (loading.current) return;
    const ticket = {};
    loading.current = ticket;
    setPanel({ busy: true, refresh });
    try {
      const result = await request({ kind, id }, refresh ? { kind, id, action: 'refresh' } : null, endpoint);
      if (loading.current !== ticket) return;
      if (typeof result.blocked === 'string' && result.blocked.trim()) {
        setPanel({ blocked: result.blocked });
        return;
      }
      if (result.blocked !== null || !Array.isArray(result.contacts) ||
          result.contacts.some(c => !c || !Object.hasOwn(labels, c.type) || typeof c.value !== 'string' || !c.value.trim())) {
        throw Error();
      }
      setPanel({ contacts: result.contacts, website: address(result.website), checked: date(result.checkedAt) });
    } catch (error) {
      if (loading.current !== ticket) return;
      setPanel({ error: error.mfa ? 'Verify Your Staff Account To Continue.'
        : refresh ? 'Refresh Unconfirmed. Check Saved Contacts Before Trying Again.'
        : 'Could Not Load Business Contacts.', mfa: error.mfa });
    } finally {
      if (loading.current === ticket) loading.current = null;
    }
  }

  return <div className={styles.panel}>
    <button type="button" aria-expanded={Boolean(panel)} onClick={panel ? close : () => load()}>
      {panel ? 'Hide Business Contacts' : 'Business Contacts'}
    </button>
    {panel?.busy && <p role="status">{panel.refresh ? 'Checking Public Website…' : 'Loading Contacts…'}</p>}
    {panel?.error && <div role="alert">
      <p>{panel.error}</p>
      {panel.mfa ? <Link href={panel.mfa}>Complete Verification</Link>
        : <button type="button" onClick={() => load()}>Check Saved Contacts</button>}
    </div>}
    {panel?.blocked && <p role="status">{panel.blocked}</p>}
    {panel?.contacts && <>
      <p>For Staff Review Only. Public Details Do Not Establish Ownership Or Permission To Contact.</p>
      {panel.contacts.length ? <dl className={styles.list}>
        {panel.contacts.map(({type, value, sourceUrl, foundAt}, index) =>
          <div key={index}>
            <dt>{labels[type]}</dt>
            <dd><bdi>{value}</bdi>
              {address(sourceUrl) && <small>Source · <bdi>{address(sourceUrl)}</bdi></small>}
              {date(foundAt) && <small>Found · {date(foundAt)}</small>}
            </dd>
          </div>)}
      </dl> : <p role="status">No Business Contacts Found.</p>}
      {panel.checked && <small>Last Checked · {panel.checked}</small>}
      {panel.website ? <>
        <small>Public Website · <bdi>{panel.website}</bdi></small>
        <button type="button" onClick={() => load(true)}>Refresh From Website</button>
      </> : <small>No Public Website To Refresh.</small>}
    </>}
  </div>;
}
