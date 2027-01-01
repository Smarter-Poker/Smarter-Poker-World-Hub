import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useAvatar } from '../../contexts/AvatarContext';
import { getCustomAvatarGallery, deleteCustomAvatar } from '../../services/avatar-service';
import { claimAvatarImageModelSlot, noteAvatarImageModelRateLimited } from '../../lib/avatars/avatarImageModelSlotGuard.mjs';
import { customPortraitStyle } from '../../lib/avatars/customPortraitStyle.mjs';
import { getFreshAccessToken } from '../../lib/authUtils';
import { useFeatureGate } from '../gates/FeatureGatePopup';
import { VipDialog } from '../vip/VipKit';
import { broadcastSync } from '../../lib/broadcastSync';
import { CUSTOM_AVATAR_CREATION_OPEN } from '../../content/product/passes.mjs';
import AvatarExamples from './AvatarExamples';
import styles from './CustomAvatarBuilder.module.css';

const ideas = [
  ['samurai', 'Samurai', 'A calm samurai wearing silver armor and a blue headband'],
  ['fox', 'Fox', 'A clever red fox in a tailored midnight blue poker jacket'],
  ['cyborg', 'Cyborg', 'A futuristic cyborg with a mirrored visor and polished chrome shoulder plates'],
];

async function sendPreviewAction(action, body, onLimit) {
  const token = await getFreshAccessToken();
  if (!token) throw new Error('Sign in again to continue.');
  const response = await fetch('/api/avatar/' + action, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(action === 'accept' ? 30000 : 90000),
  });
  if (response.status === 429) onLimit?.(response.headers.get('Retry-After'));
  const result = await response.json().catch(() => null);
  if (!response.ok || !result?.success) {
    throw new Error(result?.error || 'Could not confirm the request. Please try again.');
  }
  return result;
}

export default function CustomAvatarBuilder(props) {
  const { user } = useAvatar();
  return !CUSTOM_AVATAR_CREATION_OPEN || typeof document === 'undefined' ? null : createPortal(
    <Creator key={user?.id || 'guest'} {...props} />, document.body
  );
}

function Creator({ onClose, onAvatarCreated, onGalleryChange, onViewGallery }) {
  const { user, avatar, initializing, createCustomAvatar, refreshAvatar } = useAvatar();
  const gate = useFeatureGate('custom_avatar');
  const [gallery, setGallery] = useState(null);
  const [reload, setReload] = useState(0);
  const [photo, setPhoto] = useState(null);
  const [prompt, setPrompt] = useState('');
  const [preview, setPreview] = useState(null);
  const [versions, setVersions] = useState([]);
  const [imageState, setImageState] = useState('loading');
  const [imageAttempt, setImageAttempt] = useState(0);
  const [edit, setEdit] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const active = useRef(false);
  const pending = useRef(false);
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);
  useEffect(() => {
    if (!user?.id) return;
    let current = true;
    setGallery(null);
    getCustomAvatarGallery(user.id, { includeDeleted: true })
      .then(rows => { if (current) setGallery(rows); })
      .catch(() => { if (current) setGallery(false); });
    return () => { current = false; };
  }, [user?.id, reload]);

  const available = gallery ? gallery.filter(item => !item.is_deleted) : [];
  const full = gate.isVip ? available.length >= 5 : gallery?.length >= 1;
  const close = () => {
    if (pending.current) return setError('Please wait for the current request to finish.');
    if (!saved && versions.length && !window.confirm(versions.length > 1 ? 'Discard these unsaved portraits?' : 'Discard this unsaved preview?')) return;
    onClose?.();
  };
  async function run(label, operation) {
    if (pending.current || !active.current) return;
    pending.current = true;
    setBusy(label);
    setError('');
    try {
      await operation();
    } catch (err) {
      if (active.current) setError(err?.name === 'TimeoutError' || err instanceof TypeError
        ? 'Connection interrupted. Check your connection and try again.'
        : err?.message || 'Could not confirm the request. Please try again.');
    } finally {
      pending.current = false;
      if (active.current) setBusy('');
    }
  }
  function showPreview(url, description) {
    if (!url) throw new Error('No preview was returned. Please try again.');
    setImageState('loading');
    setImageAttempt(n => n + 1);
    setPreview({ url, description });
    // Regenerate and Apply Edit used to throw away a portrait the player liked.
    setVersions(all => all.some(v => v.url === url) ? all : [...all, { url, description }].slice(-6));
    setEdit('');
  }
  function generate() {
    if ((!prompt.trim() && !photo) || full || !gallery) return;
    gate.guardAction(() => run('Creating Your Transparent Portrait…', async () => {
      const description = prompt.trim() || 'A portrait from my photo';
      const result = await createCustomAvatar(description, gate.isVip, photo);
      if (!result.success) throw new Error(result.error || 'Unable to create a preview. Try again.');
      showPreview(result.imageUrl, description);
    }));
  }
  function refine() {
    gate.guardAction(() => run('Updating Your Portrait…', async () => {
      const slot = claimAvatarImageModelSlot(user?.id);
      if (!slot.allowed) throw new Error(slot.message);
      try {
        const result = await sendPreviewAction('edit-avatar', {
          imageUrl: preview.url, originalPrompt: preview.description, editPrompt: edit.trim(),
        }, retry => noteAvatarImageModelRateLimited(user?.id, retry));
        showPreview(result.imageUrl, (preview.description + '. ' + edit.trim()).slice(0, 500));
      } finally { slot.release(); }
    }));
  }
  function accept() {
    gate.guardAction(() => run('Saving Your Poker Avatar…', async () => {
      const { avatar } = await sendPreviewAction('accept', { imageUrl: preview.url, prompt: preview.description });
      if (!avatar?.id || avatar.image_url !== preview.url) throw new Error('Save not confirmed. Retry this preview safely.');
      if (!active.current) return;
      setSaved(true);
      setGallery(rows => [avatar, ...rows.filter(row => row.id !== avatar.id)]);
      onAvatarCreated?.(avatar);
      broadcastSync('smarter_poker_avatar_sync', 'refresh');
      window.dispatchEvent(new CustomEvent('profile-updated', { detail: { arena_avatar_url: preview.url } }));
      try { await refreshAvatar(); } catch { setError('Saved. Reload your gallery to see your updated avatar.'); }
    }));
  }
  function remove(item) {
    if (item.image_url === avatar?.imageUrl) return setError('Choose another avatar first. Open View Gallery to change your selection.');
    if (!window.confirm('Delete this saved portrait to free one slot?')) return;
    run('Removing Your Saved Portrait…', async () => {
      const result = await deleteCustomAvatar(user.id, item.id);
      if (!result.success) throw new Error(result.error);
      const remaining = available.filter(row => row.id !== item.id);
      setGallery(remaining);
      onGalleryChange?.(remaining);
    });
  }
  if (gate.UpgradePopup) return gate.UpgradePopup;
  const checking = initializing || (user && (gate.loading || gallery === null));
  return (
    <VipDialog open title={gate.isVip ? 'Create VIP Avatar' : 'Create Custom Avatar'}
      parent="Poker Avatar" onClose={close} closeLabel="Close Avatar Creator" scrim={{}}>
      <div className={'smarterdesign ' + styles.creator} aria-busy={!!busy}>
        {busy && <strong role="status">{busy}</strong>}
        {error && <p role="alert">{error}</p>}
        {checking ? <p role="status">Checking Your Account And Saved Avatars…</p>
          : !user ? <a className="sd-button sd-primary" href="/auth/login?redirect=%2Fhub%2Favatars%3Fcreate%3D1">Sign In To Create An Avatar</a>
          : gate.unverified || gallery === false ? <>
            <p role="alert">We Could Not Verify Your Access Or Load Your Saved Avatars.</p>
            <button className="sd-button" onClick={() => { gate.retry(); setReload(n => n + 1); }}>Try Again</button>
          </> : !gate.hasAccess ? <>
            <AvatarExamples />
            <p>Create A Transparent Poker Portrait With VIP Or An Avatar Pass.</p>
            <button className="sd-button sd-primary" onClick={gate.showUpgradePopup}>View Access Options</button>
          </> : preview ? <>
            <img key={imageAttempt} className={styles.preview} src={preview.url} alt="Generated Poker Avatar"
              onLoad={() => setImageState('ready')} onError={() => setImageState('failed')} />
            {imageState === 'failed' && <>
              <p role="alert">The Preview Could Not Load.</p>
              <button className="sd-button" onClick={() => showPreview(preview.url, preview.description)}>Reload Preview</button>
            </>}
            {saved ? <>
              <strong role="status">Your Poker Avatar Is Active.</strong>
              <button className="sd-button" onClick={onViewGallery || onClose}>View Gallery</button>
            </> : <>
              <button className="sd-button sd-primary" disabled={!!busy || imageState !== 'ready'} onClick={accept}>Save And Use In Arena</button>
              {versions.length > 1 && <div className={styles.versions} role="group" aria-label="Your Portraits">
                {versions.map((version, i) => (
                  <button key={version.url} className="sd-button" disabled={!!busy} aria-label={'Portrait ' + (i + 1)}
                    aria-pressed={version.url === preview.url}
                    onClick={() => version.url !== preview.url && showPreview(version.url, version.description)}>
                    <img src={version.url} alt="" />
                  </button>
                ))}
              </div>}
              <p>Your Social Profile Photo Stays The Same.</p>
              {gate.isVip && <>
                <label htmlFor="avatar-edit">Refine Your Preview</label>
                <input id="avatar-edit" value={edit} maxLength={500} placeholder="Add Silver Sunglasses" disabled={!!busy} onChange={e => setEdit(e.target.value)} />
                <div className={styles.actions}>
                  <button className="sd-button" disabled={!!busy || !edit.trim()} onClick={refine}>Apply Edit</button>
                  <button className="sd-button" disabled={!!busy} onClick={generate}>Regenerate</button>
                </div>
              </>}
              <button className="sd-button" disabled={!!busy} onClick={() => { setPreview(null); setError(''); }}>Change Description</button>
            </>}
          </> : full ? <>
            <p>{gate.isVip ? 'All Five Slots Are In Use. Delete One Portrait To Free A Slot.' : 'Your One-Time Avatar Slot Has Been Used. VIP Includes Five Reusable Slots.'}</p>
            {gate.isVip && available.map((item, i) => (
              <div key={item.id} className={styles.actions}>
                <img src={item.image_url} style={customPortraitStyle(item.image_url)} alt={'Saved portrait ' + (i + 1)} />
                <button className="sd-button" disabled={!!busy} onClick={() => remove(item)}>Delete Portrait {i + 1}</button>
              </div>
            ))}
            <button className="sd-button" disabled={!!busy} onClick={onViewGallery || close}>View Gallery</button>
          </> : <>
            <p>{gate.isVip ? (5 - available.length) + ' Of 5 Slots Available.' : 'One Lifetime Slot Available.'} Preview Before Saving.</p>
            <div className={styles.ideas}>
              {ideas.map(([id, title, text]) => (
                <button key={id} className="sd-button" aria-pressed={prompt === text} disabled={!!busy} onClick={() => setPrompt(text)}>
                  <img src={'/avatars/free/' + id + '.webp'} alt="" />{title}
                </button>
              ))}
            </div>
            <label htmlFor="avatar-prompt">Describe Your Avatar</label>
            <textarea id="avatar-prompt" rows={3} maxLength={500} placeholder="Try A Character Above Or Describe Your Own" value={prompt}
              disabled={!!busy} onChange={e => setPrompt(e.target.value)} />
            <p>{prompt.length}/500 Characters. The Background Will Be Transparent.</p>
            <details>
              <summary>Use A Reference Photo</summary>
              <p>Choose Your Own JPEG, PNG Or WebP. Generating Sends The Photo To {'xAI'} For Styling. Generated Previews Have Public Links.</p>
              <input key={photo ? 'photo' : 'none'} aria-label="Reference Photo" type="file" accept="image/jpeg,image/png,image/webp" disabled={!!busy}
                onChange={e => {
                  const file = e.target.files?.[0];
                  if (file && (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 30 * 1024 * 1024)) {
                    setPhoto(null);
                    e.target.value = '';
                    return setError('Choose a JPEG, PNG or WebP photo up to 30 MB.');
                  }
                  setError('');
                  setPhoto(file || null);
                }} />
            </details>
            {photo && <button className="sd-button" disabled={!!busy} onClick={() => setPhoto(null)}>Remove Photo ({photo.name})</button>}
            <button className="sd-button sd-primary" disabled={!!busy || (!prompt.trim() && !photo)} onClick={generate}>Generate Avatar</button>
            {versions.length > 0 && <button className="sd-button" disabled={!!busy}
              onClick={() => showPreview(versions.at(-1).url, versions.at(-1).description)}>Back To Your Portraits</button>}
          </>}
      </div>
    </VipDialog>
  );
}
