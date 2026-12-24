/**
 * A product demo video: native player, captions, transcript and the
 * VideoObject markup for that same video. Pass the slug of a record in
 * src/content/product/videos.mjs. Nothing but the poster loads until it is
 * played, and the frame holds its 16:9 space from the first paint.
 */
import { getProductVideo, videoFile, videoSeconds, youtubeUrl } from '../../content/product/videos.mjs';
import { buildProductVideoSchema } from '../../lib/seo/productVideoSchema.mjs';
import styles from './ProductVideo.module.css';

export default function ProductVideo({ slug }) {
  const video = getProductVideo(slug);
  if (!video) return null;
  const titleId = `video-title-${video.slug}`;
  const youtube = youtubeUrl(video);
  return (
    <section id={`video-${video.slug}`} className={styles.panel} aria-labelledby={titleId}>
      <h2 id={titleId} className={styles.title}>{video.title}</h2>
      <p className={styles.text}>{video.description}</p>
      <video
        className={styles.player}
        controls
        playsInline
        preload="none"
        poster={videoFile(video, 'poster')}
        width={video.width}
        height={video.height}
        aria-labelledby={titleId}
      >
        <source src={videoFile(video, 'mp4')} type="video/mp4" />
        <track kind="captions" src={videoFile(video, 'captions')} srcLang="en" label="English" />
      </video>
      <p className={styles.meta}>
        {videoSeconds(video)} Seconds
        {!video.narrated && ' · No Sound, The Words Are On Screen'}
        {video.sample && ' · Sample Data'}
        {youtube && <>{' · '}<a href={youtube} target="_blank" rel="noopener">Watch On YouTube</a></>}
      </p>
      <details className={styles.transcript}>
        <summary>Read The Transcript</summary>
        {video.transcript.map((line) => <p key={line}>{line}</p>)}
      </details>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(buildProductVideoSchema(video)).replace(/</g, '\\u003c') }}
      />
    </section>
  );
}
