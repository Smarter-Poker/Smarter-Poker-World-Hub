import React, { useEffect, useState } from 'react';
import { Play } from 'lucide-react';
import SPImage from '../common/SPImage';
import { formatViews, FALLBACK_IMAGES, safeText, CardErrorBoundary } from './NewsBox';
import { newsImageUrl } from '../../lib/security/imageHosts.js';

/**
 * Vertical or native reels must letterbox inside the fixed 16:9 thumbnail
 * box so the whole frame stays visible. Landscape YouTube thumbs keep cover.
 */
export function shouldContainVideoThumbnail(video, naturalSize) {
    if (video?.playback_type === 'native') return true;
    const width = Number(naturalSize?.width);
    const height = Number(naturalSize?.height);
    return Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > width;
}

function VideoCardBody({ video, onClick }) {
    const thumbnailUrl = newsImageUrl(video?.thumbnail_url) || FALLBACK_IMAGES.news;
    const [detectedPortrait, setDetectedPortrait] = useState(false);
    const contain = shouldContainVideoThumbnail(
        video,
        detectedPortrait ? { width: 9, height: 16 } : null,
    );

    useEffect(() => {
        setDetectedPortrait(false);
    }, [thumbnailUrl]);

    if (!video) return null;

    const openVideo = () => {
        // Handler errors are outside the error boundary's reach — contain them.
        try {
            if (onClick) onClick(video);
        } catch (err) {
            console.warn('[VideoCard] onClick failed:', err?.message || err);
        }
    };

    const title = safeText(video.title);
    const channel = safeText(video.channel) || 'Smarter.Poker';
    const duration = safeText(video.duration);

    const noteThumbSize = (event) => {
        const img = event?.currentTarget || event?.target;
        if (!img || !img.naturalWidth || !img.naturalHeight) return;
        setDetectedPortrait(img.naturalHeight > img.naturalWidth);
    };

    // ACCESSIBILITY NOTE: this card contains NO nested interactive elements —
    // the play button is a decorative aria-hidden div. A div with role="button"
    // + tabIndex + Enter/Space is therefore a valid single interactive wrapper
    // and does NOT trip axe's 'nested-interactive' rule (unlike NewsBox, which
    // really did contain <button>s and has been restructured). If a real
    // <button> is ever added inside this card, move the interaction to a
    // stretched <button class="card-open"> sibling the way NewsBox does.
    return (
        <div
            className="video-card"
            role="button"
            tabIndex={0}
            aria-label={title ? `Play video: ${title}` : 'Play video'}
            onClick={openVideo}
            onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    openVideo();
                }
            }}
        >
            <div className={contain ? 'video-thumbnail video-thumbnail--contain' : 'video-thumbnail'} style={{ position: 'relative' }}>
                {contain && (
                    <span className="video-thumbnail__blur" aria-hidden="true">
                        <SPImage
                            src={thumbnailUrl}
                            alt=""
                            fill
                            objectFit="cover"
                        />
                    </span>
                )}
                <SPImage
                    src={thumbnailUrl}
                    alt={title || 'Poker video'}
                    fill
                    className="video-thumb-foreground"
                    objectFit={contain ? 'contain' : 'cover'}
                    style={{ objectFit: contain ? 'contain' : 'cover' }}
                    onLoad={noteThumbSize}
                    onError={(e) => {
                        const img = e?.currentTarget || e?.target;
                        if (img && !img.dataset.fb) {
                            img.dataset.fb = '1';
                            img.src = FALLBACK_IMAGES.news;
                        }
                    }}
                />
                {duration && <div className="video-duration">{duration}</div>}
                <div className="play-button" aria-hidden="true">
                    <Play size={24} fill="#fff" />
                </div>
            </div>
            <div className="video-info">
                <h4>{title}</h4>
                <div className="video-meta">
                    <span className="channel">{channel}</span>
                    <span>{formatViews(video.views || 0)} Views</span>
                </div>
            </div>

            <style jsx>{`
                .video-card {
                    position: relative;
                    background: #1a1c1e;
                    border-radius: 0;
                    overflow: hidden;
                    cursor: pointer;
                    transition: all 0.3s;
                    height: 280px;
                    display: flex;
                    flex-direction: column;
                    box-shadow: none;
                }

                /* The only frame is the thin chrome rim from NewsSmarterDesignStyles.
                   The old 5px rounded silver overlay sat on top of it and read as a
                   thick frame behind another frame (owner, 2026-11-27). */

                .video-card:hover {
                    transform: translateY(-2px);
                    filter: brightness(1.05);
                }

                .video-card:focus-visible {
                    outline: 2px solid #5ef5f0;
                    outline-offset: 2px;
                }

                .video-thumbnail {
                    position: relative;
                    width: 100%;
                    height: 180px;
                    overflow: hidden;
                    border-radius: 0;
                    background: #000;
                }

                .video-thumbnail :global(img) {
                    width: 100%;
                    height: 100%;
                    object-fit: cover;
                    transition: transform 0.3s;
                }

                .video-thumbnail--contain :global(img.video-thumb-foreground) {
                    object-fit: contain;
                    z-index: 1;
                }

                .video-thumbnail__blur {
                    position: absolute;
                    inset: 0;
                    overflow: hidden;
                    pointer-events: none;
                    z-index: 0;
                }

                .video-thumbnail__blur :global(img) {
                    object-fit: cover;
                    transform: scale(1.3);
                    filter: blur(18px) brightness(0.45) saturate(1.1);
                }

                .video-card:hover .video-thumbnail :global(img) {
                    transform: scale(1.05);
                }

                .video-card:hover .video-thumbnail__blur :global(img) {
                    transform: scale(1.35);
                }

                .video-card:hover .video-thumbnail--contain :global(img.video-thumb-foreground) {
                    transform: none;
                }

                .video-duration {
                    position: absolute;
                    bottom: 8px;
                    right: 8px;
                    z-index: 2;
                    padding: 3px 6px;
                    background: rgba(0, 0, 0, 0.85);
                    border-radius: 4px;
                    font-size: 11px;
                    font-weight: 600;
                    color: #fff;
                }

                .play-button {
                    position: absolute;
                    top: 50%;
                    left: 50%;
                    z-index: 2;
                    transform: translate(-50%, -50%);
                    width: 50px;
                    height: 50px;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    background: rgba(255, 0, 0, 0.9);
                    border-radius: 50%;
                    opacity: 0;
                    transition: opacity 0.2s;
                }

                .video-card:hover .play-button,
                .video-card:focus-visible .play-button {
                    opacity: 1;
                }

                .video-info {
                    padding: 12px;
                }

                .video-info h4 {
                    font-size: 13px;
                    font-weight: 600;
                    color: #fff;
                    margin-bottom: 6px;
                    display: -webkit-box;
                    -webkit-line-clamp: 2;
                    -webkit-box-orient: vertical;
                    overflow: hidden;
                }

                .video-meta {
                    display: flex;
                    justify-content: space-between;
                    font-size: 11px;
                    color: rgba(255, 255, 255, 0.5);
                }

                .video-meta .channel {
                    color: rgba(255, 255, 255, 0.7);
                }
            `}</style>
        </div>
    );
}

// MEMOISATION: made explicit so the memo is not defeated by callback identity.
// Compare only the video fields this card reads; onClick is deliberately
// excluded — if a future handler closes over fast-changing state, wrap it in
// useCallback on the page rather than loosening this comparator.
const COMPARED_VIDEO_FIELDS = [
    'id',
    'youtube_id',
    'title',
    'thumbnail_url',
    'duration',
    'channel',
    'views',
    'playback_type'
];

export function areVideoCardPropsEqual(prev, next) {
    if (prev === next) return true;
    const a = prev.video;
    const b = next.video;
    if (a === b) return true;
    if (!a || !b) return false;
    for (let i = 0; i < COMPARED_VIDEO_FIELDS.length; i++) {
        const field = COMPARED_VIDEO_FIELDS[i];
        if (a[field] !== b[field]) return false;
    }
    return true;
}

// One malformed video must not blank the video row: contain it and render
// nothing for that slot rather than fabricating a placeholder video.
function VideoCard(props) {
    return (
        <CardErrorBoundary key={props?.video?.id ?? props?.video?.youtube_id ?? 'video-card'} fallback={null}>
            <VideoCardBody {...props} />
        </CardErrorBoundary>
    );
}

export default React.memo(VideoCard, areVideoCardPropsEqual);
