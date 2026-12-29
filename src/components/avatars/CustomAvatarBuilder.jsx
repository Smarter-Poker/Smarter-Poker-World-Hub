/**
 * 🎨 CUSTOM AVATAR BUILDER
 * AI-powered custom avatar generation tool
 * FREE users: 1 custom avatar | VIP users: Up to 5
 * Features: Matrix-style loading, Accept/Regenerate flow, Gallery management
 */

import React, { memo, useEffect, useState } from 'react';
import { useAvatar } from '../../contexts/AvatarContext';
import {
  getCustomAvatarGallery,
  deleteCustomAvatar,
} from '../../services/avatar-service';
import {
  claimAvatarImageModelSlot,
  noteAvatarImageModelRateLimited,
} from '../../lib/avatars/avatarImageModelSlotGuard.mjs';
import { useFeatureGate } from '../gates/FeatureGatePopup';
import { broadcastSync } from '../../lib/broadcastSync';
import supabase from '../../lib/supabase';
import toast from '../../stores/toastStore';

function CustomAvatarBuilder({ isVip = false, onClose = null, onAvatarCreated = null, user: propUser = null }) {
  const { user: contextUser, createCustomAvatar, isVip: contextIsVip, initializing, refreshAvatar } = useAvatar();
  // Use prop user as fallback when context is still initializing
  const user = contextUser || propUser;
  const effectiveVip = isVip || contextIsVip;

  // ═══ ACTION GATE: Users can explore the builder UI, but generating is gated ═══
  const { guardAction, UpgradePopup } = useFeatureGate('custom_avatar');

  const [prompt, setPrompt] = useState('');
  const [generating, setGenerating] = useState(false);
  const [generatedImage, setGeneratedImage] = useState(null);
  const [showResult, setShowResult] = useState(false);

  // Edit mode
  const [showEditMode, setShowEditMode] = useState(false);
  const [editPrompt, setEditPrompt] = useState('');
  const [editing, setEditing] = useState(false);

  // Gallery management
  const [customAvatars, setCustomAvatars] = useState([]);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [avatarToDelete, setAvatarToDelete] = useState(null);

  // Limits
  const maxAvatars = effectiveVip ? 5 : 1;
  const currentCount = customAvatars.length;
  const slotsRemaining = maxAvatars - currentCount;
  const canCreate = slotsRemaining > 0;

  // Load custom avatars gallery
  useEffect(() => {
    if (user?.id) {
      loadCustomAvatars();
    }
  }, [user?.id]);

  async function loadCustomAvatars() {
    const avatars = await getCustomAvatarGallery(user.id);
    setCustomAvatars(avatars || []);
  }

  async function handleDeleteAvatar(avatarId) {
    const result = await deleteCustomAvatar(user.id, avatarId);
    if (result.success) {
      toast.success('Avatar deleted successfully');
      await loadCustomAvatars();
      setShowDeleteModal(false);
      setAvatarToDelete(null);
    } else {
      toast.error(result.error || 'Failed to delete avatar');
    }
  }

  const examplePrompts = [
    "Fierce warrior with flaming sword",
    "Mystical wizard with glowing staff",
    "Cyberpunk hacker with neon visor",
    "Ancient samurai with katana",
    "Space explorer in futuristic suit",
    "Pirate commander with treasure map"
  ];

  // Matrix rain effect - vertical falling columns like the movie
  const [matrixColumns, setMatrixColumns] = useState([]);

  useEffect(() => {
    if (!generating) {
      setMatrixColumns([]);
      return;
    }

    // Create initial columns - Fast but smooth
    const numColumns = 30;
    const chars = '01アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワヲン♠♥♦♣';

    // Initialize columns with random starting positions
    const initialColumns = [];
    for (let i = 0; i < numColumns; i++) {
      initialColumns.push({
        id: i,
        x: (i / numColumns) * 100,
        chars: Array.from({ length: 15 + Math.floor(Math.random() * 10) }, () =>
          chars[Math.floor(Math.random() * chars.length)]
        ),
        speed: 1 + Math.random() * 1,  // 1-2 seconds (fast but not spammy)
        startDelay: Math.random() * 0.3
      });
    }
    setMatrixColumns(initialColumns);

    // Update characters periodically (slower = smoother)
    const charInterval = setInterval(() => {
      setMatrixColumns(cols => cols.map(col => ({
        ...col,
        chars: col.chars.map(() => chars[Math.floor(Math.random() * chars.length)])
      })));
    }, 100);

    return () => clearInterval(charInterval);
  }, [generating]);



  async function handleGenerate() {
    // ═══ ACTION GATE: Generation requires access ═══
    if (!guardAction()) return;
    if (!prompt.trim()) {
      toast.warning('Please enter a description for your avatar');
      return;
    }

    setGenerating(true);
    setShowResult(false);
    setGeneratedImage(null);

    try {
      const result = await createCustomAvatar(prompt, effectiveVip, null);

      if (result.success) {
        setGeneratedImage(result.imageUrl);
        setShowResult(true);
      } else {
        toast.error(result.error);
      }
    } catch (error) {
      console.warn('Avatar generation error:', error);
      toast.error('Error generating avatar. Please try again.');
    } finally {
      setGenerating(false);
    }
  }

  async function handleAccept() {
    // Save to database before closing
    if (user && generatedImage && prompt) {
      try {
        const { data, error } = await supabase
          .from('custom_avatar_gallery')
          .insert({
            user_id: user.id,
            image_url: generatedImage,
            prompt: prompt
          })
          .select()
          .maybeSingle();

        if (error) {
          console.warn('Error saving avatar:', error);
          toast.error('Failed to save avatar. Please try again.');
          return;
        }

        // Set as active avatar
        const { error: setError } = await supabase.rpc('set_active_avatar', {
          p_user_id: user.id,
          p_avatar_type: 'custom',
          p_custom_image_url: generatedImage,
          p_custom_prompt: prompt
        });

        if (setError) {
          console.warn('Error setting active avatar:', setError);
        }

        // ═══ REAL-TIME PROPAGATION ═══
        // 1. Refresh gallery count so slot counter updates immediately
        await loadCustomAvatars();

        // 2. Refresh avatar in AvatarContext so header/all components update
        if (refreshAvatar) refreshAvatar();

        // 3. Broadcast to other tabs via BroadcastChannel
        broadcastSync('smarter_poker_avatar_sync', 'refresh');

        // 4. Dispatch profile-updated event for components listening via EventBus
        window.dispatchEvent(new CustomEvent('profile-updated', {
          detail: { avatar_url: generatedImage }
        }));

        // 5. Fire callback and close
        if (typeof onClose === 'function') onClose();
        if (typeof onAvatarCreated === 'function') {
           onAvatarCreated({ image_url: generatedImage, prompt: prompt });
        }

      } catch (err) {
        console.warn('Error in handleAccept:', err);
        toast.error('Failed to save avatar. Please try again.');
        return;
      }
    }

    // Reset state and close modal
    setShowResult(false);
    setGeneratedImage(null);
    setPrompt('');

    if (onClose) {
      onClose();
    }

    // Fire toast AFTER modal closes so user sees it on the gallery page
    setTimeout(() => toast.success('Avatar saved and set as active!'), 300);
  }

  function handleRegenerate() {
    setShowResult(false);
    handleGenerate();
  }

  function handleStartOver() {
    setShowResult(false);
    setGeneratedImage(null);
    setShowEditMode(false);
    setEditPrompt('');
  }

  async function handleEditAvatar() {
    // ═══ ACTION GATE: Editing requires access ═══
    if (!guardAction()) return;
    if (!editPrompt.trim()) {
      toast.warning('Please describe what you want to change');
      return;
    }

    // Get auth token for JWT-authenticated endpoint
    let token = null;
    try {
      token = JSON.parse(localStorage.getItem('smarter-poker-auth') || '{}').access_token;
    } catch (_) { console.warn('[App] Handled exception:', _?.message || _); }

    if (!token) {
      toast.error('Authentication required. Please sign in and try again.');
      return;
    }

    const slot = claimAvatarImageModelSlot(user?.id);
    if (!slot.allowed) {
      toast.warning(slot.message);
      return;
    }

    setEditing(true);

    // 90 second timeout for AI generation
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 90000);

    try {
      const response = await fetch('/api/avatar/edit-avatar', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          imageUrl: generatedImage,
          originalPrompt: prompt,
          editPrompt: editPrompt,
          userId: user?.id
        }),
        signal: controller.signal
      });

      clearTimeout(timeoutId);

      if (response.status === 429) {
        noteAvatarImageModelRateLimited(user?.id, response.headers?.get?.('Retry-After'));
      }

      const result = await response.json().catch(() => ({}));

      if (response.ok && result.success) {
        setGeneratedImage(result.imageUrl);
        setShowEditMode(false);
        setEditPrompt('');
        toast.success('Avatar edited successfully!');
      } else {
        toast.error(result.error || (response.status === 429 ? 'AI avatar limit reached (3 per minute). Please wait a moment.' : 'Failed to edit avatar'));
      }
    } catch (error) {
      clearTimeout(timeoutId);
      if (error.name === 'AbortError') {
        toast.error('Avatar editing timed out. Please try again.');
      } else {
        console.warn('Avatar edit error:', error);
        toast.error('Error editing avatar. Please try again.');
      }
    } finally {
      slot.release();
      setEditing(false);
    }
  }

  // Show loading while auth is initializing (prevents premature "Sign In Required")
  if (initializing) {
    return (
      <div style={{
        width: '100%',
        maxWidth: '600px',
        margin: '40px auto',
        padding: '40px',
        background: 'linear-gradient(145deg, #161b22, #0d1116)',
        border: '2px solid rgba(0, 245, 255, 0.3)',
        borderRadius: '20px',
        textAlign: 'center'
      }}>
        <div style={{
          fontSize: '48px',
          marginBottom: '20px'
        }}>♦️</div>
        <h2 style={{
          fontFamily: 'Rajdhani, sans-serif',
          fontSize: '24px',
          color: '#00f5ff',
          marginBottom: '15px'
        }}>Loading...</h2>
        <p style={{
          color: 'rgba(255,255,255,0.7)',
          fontSize: '16px'
        }}>
          Checking Authentication...
        </p>
      </div>
    );
  }

  // Show login prompt ONLY after confirming no session exists (and no prop user)
  if (!user && !propUser) {
    return (
      <div style={{
        width: '100%',
        maxWidth: '600px',
        margin: '40px auto',
        padding: '40px',
        background: 'linear-gradient(145deg, #161b22, #0d1116)',
        border: '2px solid rgba(0, 245, 255, 0.3)',
        borderRadius: '20px',
        textAlign: 'center'
      }}>
        <div style={{
          fontSize: '48px',
          marginBottom: '20px'
        }}>🔐</div>
        <h2 style={{
          fontFamily: 'Rajdhani, sans-serif',
          fontSize: '24px',
          color: '#00f5ff',
          marginBottom: '15px'
        }}>Sign In Required</h2>
        <p style={{
          color: 'rgba(255,255,255,0.7)',
          fontSize: '16px',
          marginBottom: '25px'
        }}>
          Please Sign In To Create Your Custom AI-Powered Avatar
        </p>
        <button
          onClick={() => window.top.location.href = '/auth/login'}
          style={{
            padding: '14px 32px',
            background: 'linear-gradient(135deg, #00f5ff, #0088ff)',
            border: 'none',
            borderRadius: '12px',
            color: '#fff',
            fontSize: '16px',
            fontWeight: '600',
            cursor: 'pointer',
            boxShadow: '0 4px 20px rgba(0, 245, 255, 0.4)'
          }}
        >
          🚀 Sign In Now
        </button>
      </div>
    );
  }

  return (
    <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.85)', backdropFilter: 'blur(10px)', zIndex: 99999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px', overflowY: 'auto' }} onClick={onClose}>
      <div className="custom-avatar-builder" onClick={e => e.stopPropagation()}>
        {onClose && (
          <button onClick={onClose} style={{ position: 'absolute', top: '20px', right: '20px', background: 'transparent', border: 'none', color: '#888', fontSize: '24px', cursor: 'pointer', zIndex: 10 }}>✕</button>
        )}
        <style dangerouslySetInnerHTML={{ __html: `
        .custom-avatar-builder {
          width: 100%;
          max-width: 800px;
          margin: 0 auto;
          padding: 30px;
          background: linear-gradient(145deg, #161b22, #0d1116);
          border: 2px solid rgba(0, 245, 255, 0.3);
          border-radius: 20px;
          backdrop-filter: blur(10px);
          position: relative;
          overflow: hidden;
        }

        .builder-title {
          font-family: 'Rajdhani', sans-serif;
          font-size: 28px;
          font-weight: 700;
          background: linear-gradient(135deg, #00f5ff, #00f5ff);
          -webkit-background-clip: text;
          -webkit-text-fill-color: transparent;
          text-align: center;
          margin-bottom: 10px;
        }

        .builder-subtitle {
          font-family: 'Rajdhani', sans-serif;
          font-size: 14px;
          color: #888;
          text-align: center;
          margin-bottom: 30px;
        }

        .vip-badge {
          display: inline-block;
          padding: 4px 12px;
          background: #00f5ff;
          color: #fff;
          font-family: 'Rajdhani', sans-serif;
          font-size: 12px;
          font-weight: 700;
          border-radius: 6px;
          margin-left: 10px;
          text-transform: uppercase;
        }

        .vip-slots {
          background: rgba(0, 245, 255, 0.1);
          border: 1px solid rgba(0, 245, 255, 0.3);
          border-radius: 8px;
          padding: 12px 20px;
          margin-bottom: 20px;
          text-align: center;
          font-family: 'Rajdhani', sans-serif;
          color: #00f5ff;
          font-size: 16px;
          font-weight: 600;
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 15px;
        }

        .manage-gallery-btn {
          padding: 6px 12px;
          background: linear-gradient(135deg, #ff4444, #cc0000);
          border: none;
          border-radius: 6px;
          color: white;
          font-family: 'Rajdhani', sans-serif;
          font-size: 12px;
          cursor: pointer;
          text-transform: uppercase;
          font-weight: 600;
        }

        .limit-warning {
          background: rgba(255, 140, 0, 0.1);
          border: 1px solid rgba(255, 140, 0, 0.3);
          border-radius: 8px;
          padding: 12px;
          margin-bottom: 20px;
          text-align: center;
          font-family: 'Rajdhani', sans-serif;
          color: #ff8c00;
          font-size: 14px;
        }

        .limit-warning.limit-reached {
          background: rgba(255, 68, 68, 0.1);
          border-color: rgba(255, 68, 68, 0.3);
          color: #ff4444;
        }

        /* Delete Modal */
        .delete-modal-overlay {
          position: fixed;
          top: 0;
          left: 0;
          right: 0;
          bottom: 0;
          background: rgba(0, 0, 0, 0.9);
          z-index: 200;
          display: flex;
          align-items: center;
          justify-content: center;
        }

        .delete-modal {
          background: linear-gradient(135deg, #1a1a2e, #16213e);
          border: 2px solid rgba(0, 245, 255, 0.3);
          border-radius: 16px;
          padding: 30px;
          max-width: 500px;
          width: 90%;
          text-align: center;
        }

        .delete-modal h3 {
          font-family: 'Rajdhani', sans-serif;
          color: #00f5ff;
          margin-bottom: 10px;
        }

        .delete-modal p {
          font-family: 'Rajdhani', sans-serif;
          color: #888;
          margin-bottom: 20px;
        }

        .avatar-gallery-grid {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(100px, 1fr));
          gap: 15px;
          margin-bottom: 20px;
        }

        .gallery-avatar-item {
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 8px;
        }

        .gallery-avatar-item img {
          width: 80px;
          height: 80px;
          border-radius: 12px;
          object-fit: cover;
          border: 2px solid rgba(0, 245, 255, 0.3);
        }

        .delete-avatar-btn {
          padding: 4px 8px;
          background: linear-gradient(135deg, #ff4444, #cc0000);
          border: none;
          border-radius: 4px;
          color: white;
          font-family: 'Rajdhani', sans-serif;
          font-size: 10px;
          cursor: pointer;
        }

        .close-modal-btn {
          padding: 10px 30px;
          background: rgba(0, 245, 255, 0.2);
          border: 1px solid rgba(0, 245, 255, 0.5);
          border-radius: 8px;
          color: #00f5ff;
          font-family: 'Rajdhani', sans-serif;
          font-size: 14px;
          cursor: pointer;
        }

        /* Matrix Loading Overlay */
        .matrix-overlay {
          position: fixed;
          top: 0;
          left: 0;
          right: 0;
          bottom: 0;
          background: #000;
          z-index: 9999;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          overflow: hidden;
        }

        .matrix-column {
          position: absolute;
          top: -100%;
          display: flex;
          flex-direction: column;
          font-family: 'Courier New', monospace;
          font-size: 14px;
          color: #00ff00;
          text-shadow: 0 0 8px #00ff00, 0 0 15px #00ff00;
          animation: matrixFall linear infinite;
          white-space: nowrap;
        }

        .matrix-column span {
          opacity: 0.9;
        }

        .matrix-column span:first-child {
          color: #fff;
          text-shadow: 0 0 15px #fff;
        }

        @keyframes matrixFall {
          0% { transform: translateY(-100%); }
          100% { transform: translateY(150vh); }
        }

        .loading-content {
          z-index: 101;
          text-align: center;
        }

        .loading-text {
          font-family: 'Rajdhani', sans-serif;
          font-size: 24px;
          color: #00ff00;
          text-shadow: 0 0 20px #00ff00;
          margin-bottom: 20px;
          animation: pulse 1s ease-in-out infinite;
        }

        @keyframes pulse {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.5; }
        }

        .loading-spinner {
          width: 80px;
          height: 80px;
          border: 4px solid transparent;
          border-top: 4px solid #00ff00;
          border-right: 4px solid #00ff00;
          border-radius: 50%;
          animation: spin 1s linear infinite;
          margin: 0 auto 20px;
        }

        @keyframes spin {
          0% { transform: rotate(0deg); }
          100% { transform: rotate(360deg); }
        }

        .loading-subtext {
          font-family: 'Rajdhani', sans-serif;
          font-size: 14px;
          color: rgba(0, 255, 0, 0.7);
        }

        /* Result Overlay */
        .result-overlay {
          position: absolute;
          top: 0;
          left: 0;
          right: 0;
          bottom: 0;
          background: linear-gradient(145deg, #161b22, #0d1116);
          z-index: 100;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          padding: 30px;
        }

        .result-title {
          font-family: 'Rajdhani', sans-serif;
          font-size: 24px;
          color: #00f5ff;
          margin-bottom: 20px;
          text-align: center;
        }

        .result-image {
          max-width: 280px;
          max-height: 280px;
          border-radius: 16px;
          border: 3px solid #00f5ff;
          box-shadow: 0 20px 60px rgba(0, 245, 255, 0.5);
          animation: popIn 0.5s ease-out;
        }

        @keyframes popIn {
          0% { transform: scale(0); opacity: 0; }
          50% { transform: scale(1.1); }
          100% { transform: scale(1); opacity: 1; }
        }

        .result-buttons {
          display: flex;
          gap: 15px;
          margin-top: 25px;
          flex-wrap: wrap;
          justify-content: center;
        }

        .result-btn {
          padding: 12px 30px;
          border-radius: 10px;
          font-family: 'Rajdhani', sans-serif;
          font-size: 16px;
          font-weight: 700;
          cursor: pointer;
          transition: all 0.3s ease;
          text-transform: uppercase;
        }

        .accept-btn {
          background: #00f5ff;
          border: none;
          color: #fff;
        }

        .accept-btn:hover {
          box-shadow: 0 5px 20px rgba(0, 255, 0, 0.5);
          transform: translateY(-2px);
        }

        .regenerate-btn {
          background: transparent;
          border: 2px solid #00f5ff;
          color: #00f5ff;
        }

        .regenerate-btn:hover {
          background: rgba(0, 245, 255, 0.1);
        }

        .back-btn {
          background: transparent;
          border: 2px solid #888;
          color: #888;
        }

        .back-btn:hover {
          border-color: #fff;
          color: #fff;
        }

        .vip-note {
          font-family: 'Rajdhani', sans-serif;
          font-size: 12px;
          color: #00f5ff;
          margin-top: 15px;
          text-align: center;
        }

        /* Form Sections */
        .photo-upload-section {
          margin-bottom: 30px;
        }

        .section-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          margin-bottom: 15px;
        }

        .helper-text {
          font-family: 'Rajdhani', sans-serif;
          font-size: 12px;
          color: #888;
          font-style: italic;
        }

        .upload-zone {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          padding: 40px;
          background: rgba(0, 0, 0, 0.3);
          border: 2px dashed rgba(0, 245, 255, 0.4);
          border-radius: 16px;
          cursor: pointer;
          transition: all 0.3s ease;
        }

        .upload-zone:hover {
          border-color: #00f5ff;
          background: rgba(0, 245, 255, 0.05);
          transform: translateY(-2px);
        }

        .upload-icon { font-size: 48px; margin-bottom: 15px; }
        .upload-text {
          font-family: 'Rajdhani', sans-serif;
          font-size: 16px;
          color: #00f5ff;
          font-weight: 600;
          margin-bottom: 8px;
        }
        .upload-hint {
          font-family: 'Rajdhani', sans-serif;
          font-size: 12px;
          color: #666;
        }

        .photo-preview-container {
          position: relative;
          max-width: 400px;
          margin: 0 auto;
        }

        .photo-preview {
          width: 100%;
          border-radius: 12px;
          border: 2px solid #00f5ff;
          box-shadow: 0 5px 20px rgba(0, 245, 255, 0.3);
        }

        .remove-photo-btn {
          position: absolute;
          top: 10px;
          right: 10px;
          padding: 8px 16px;
          background: rgba(255, 0, 0, 0.8);
          color: white;
          border: none;
          border-radius: 8px;
          font-family: 'Rajdhani', sans-serif;
          font-size: 14px;
          font-weight: 600;
          cursor: pointer;
        }

        .prompt-section { margin-bottom: 30px; }

        .prompt-label {
          font-family: 'Rajdhani', sans-serif;
          font-size: 16px;
          color: #00f5ff;
          font-weight: 600;
          margin-bottom: 10px;
          text-transform: uppercase;
        }

        .prompt-input {
          width: 100%;
          padding: 15px;
          background: rgba(0, 0, 0, 0.5);
          border: 2px solid rgba(0, 245, 255, 0.3);
          border-radius: 12px;
          color: #fff;
          font-family: 'Rajdhani', sans-serif;
          font-size: 16px;
          resize: vertical;
          min-height: 100px;
          transition: all 0.3s ease;
        }

        .prompt-input:focus {
          outline: none;
          border-color: #00f5ff;
          box-shadow: 0 0 20px rgba(0, 245, 255, 0.3);
        }

        .examples-section { margin-bottom: 30px; }

        .examples-label {
          font-family: 'Rajdhani', sans-serif;
          font-size: 14px;
          color: #888;
          margin-bottom: 10px;
          text-transform: uppercase;
        }

        .examples-grid {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
          gap: 10px;
        }

        .example-chip {
          padding: 8px 12px;
          background: rgba(0, 245, 255, 0.1);
          border: 1px solid rgba(0, 245, 255, 0.3);
          border-radius: 8px;
          color: #00f5ff;
          font-family: 'Rajdhani', sans-serif;
          font-size: 13px;
          cursor: pointer;
          transition: all 0.3s ease;
          text-align: center;
        }

        .example-chip:hover {
          background: rgba(0, 245, 255, 0.2);
          border-color: #00f5ff;
          transform: translateY(-2px);
        }

        .generate-btn {
          width: 100%;
          padding: 18px;
          background: linear-gradient(135deg, #00f5ff, #0088ff);
          border: none;
          border-radius: 12px;
          color: #0a0e27;
          font-family: 'Rajdhani', sans-serif;
          font-size: 18px;
          font-weight: 700;
          cursor: pointer;
          transition: all 0.3s ease;
          text-transform: uppercase;
        }

        .generate-btn:hover:not(:disabled) {
          transform: translateY(-3px);
          box-shadow: 0 10px 30px rgba(0, 245, 255, 0.5);
        }

        .generate-btn:disabled {
          opacity: 0.5;
          cursor: not-allowed;
        }

        .powered-by {
          margin-top: 20px;
          text-align: center;
          font-family: 'Rajdhani', sans-serif;
          font-size: 12px;
          color: #666;
        }
      ` }} />

        {/* Matrix Loading Overlay */}
        {generating && (
          <div className="matrix-overlay">
            {matrixColumns.map((col) => (
              <div
                key={col.id}
                className="matrix-column"
                style={{
                  left: `${col.x}%`,
                  animationDuration: `${col.speed}s`,
                  animationDelay: `${col.startDelay}s`
                }}
              >
                {col.chars.map((char, idx) => (
                  <span key={idx}>{char}</span>
                ))}
              </div>
            ))}
            <div className="loading-content">
              <div className="loading-spinner" />
              <div className="loading-text">BUILDING YOUR AVATAR</div>
              <div className="loading-subtext">AI Is Crafting Your Unique Character...</div>
            </div>
          </div>
        )}

        {/* Result Overlay with Accept/Regenerate */}
        {showResult && generatedImage && (
          <div className="result-overlay">
            <div className="result-title">✨ YOUR AVATAR IS READY ✨</div>
            <img
              src={generatedImage}
              alt="Generated Avatar"
              className="result-image"
            />

            <div className="result-buttons">
              <button className="result-btn accept-btn" onClick={handleAccept}>
                ✓ Accept Avatar
              </button>
              {effectiveVip && (
                <button className="result-btn regenerate-btn" onClick={handleRegenerate}>
                  🔄 Regenerate
                </button>
              )}

            </div>
            {effectiveVip && (
              <div className="vip-note">VIP: Unlimited Regenerations</div>
            )}
          </div>
        )}

        {/* Main Form */}
        <h2 className="builder-title">
          AI Avatar Generator
          {effectiveVip && <span className="vip-badge">VIP</span>}
        </h2>
        <p className="builder-subtitle">
          Create A Unique Custom Avatar Using AI
        </p>

        {/* VIP Slot Counter */}
        {effectiveVip && (
          <div className="vip-slots">
            Custom Avatars: {currentCount}/5 Slots Used
            {!canCreate && (
              <button
                className="manage-gallery-btn"
                onClick={() => setShowDeleteModal(true)}
              >
                Manage Gallery
              </button>
            )}
          </div>
        )}

        {/* Limit Warnings */}
        {!effectiveVip && currentCount >= 1 && (
          <div className="limit-warning limit-reached">
            You've Used Your 1 Free Custom Avatar. Upgrade To VIP For Up To 5 Avatars!
          </div>
        )}
        {!effectiveVip && currentCount === 0 && (
          <div className="limit-warning">
            FREE Users Get 1 Custom Avatar (One Time Only). Upgrade To VIP For Up To 5!
          </div>
        )}
        {effectiveVip && !canCreate && (
          <div className="limit-warning limit-reached">
            VIP Limit Reached! Delete An Avatar Below To Create A New One.
          </div>
        )}



        <div className="prompt-section">
          <div className="prompt-label">Describe Your Avatar</div>
          <textarea
            className="prompt-input"
            placeholder="Describe Your Avatar In Detail... (e.g., 'A Fierce Dragon Warrior With Glowing Red Eyes And Golden Armor')"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            disabled={generating}
          />
        </div>

        <div className="examples-section">
          <div className="examples-label">Example Prompts</div>
          <div className="examples-grid">
            {examplePrompts.map((ex, idx) => (
              <div
                key={idx}
                className="example-chip"
                onClick={() => setPrompt(ex)}
              >
                {ex}
              </div>
            ))}
          </div>
        </div>

        <button
          className="generate-btn"
          onClick={handleGenerate}
          disabled={generating || !prompt.trim() || !canCreate}
        >
          {canCreate ? '⚡ Generate Avatar' : '🔒 Slot Limit Reached'}
        </button>

        <div className="powered-by">
          Powered By AI Image Generation
        </div>

        {/* VIP Gallery Management Modal */}
        {showDeleteModal && effectiveVip && (
          <div className="delete-modal-overlay" onClick={() => setShowDeleteModal(false)}>
            <div className="delete-modal" onClick={e => e.stopPropagation()}>
              <h3>Manage Your Avatars</h3>
              <p>Delete An Avatar To Free Up A Slot For A New Creation.</p>
              <div className="avatar-gallery-grid">
                {customAvatars.map(avatar => (
                  <div key={avatar.id} className="gallery-avatar-item">
                    <img src={avatar.image_url} alt="Custom Avatar" />
                    <button
                      className="delete-avatar-btn"
                      onClick={() => handleDeleteAvatar(avatar.id)}
                    >
                      🗑️ Delete
                    </button>
                  </div>
                ))}
              </div>
              <button className="close-modal-btn" onClick={() => setShowDeleteModal(false)}>
                Close
              </button>
            </div>
          </div>
        )}
      </div>
      {UpgradePopup}
        </div>
  );
}

export default memo(CustomAvatarBuilder);
