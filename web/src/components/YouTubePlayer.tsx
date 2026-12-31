/*
 * Educational-use note: every clip on ClassX is embedded through YouTube's
 * official IFrame player and remains the property of its creator. ClassX
 * receives no advertising or other monetary benefit from playback and shows
 * these videos free of cost, only to deliver the right learning content at
 * the right time to students across India, in line with YouTube's embed terms.
 * Performance: the player uses a click-to-play facade — no player code or
 * video bytes load until the student intends to watch, the IFrame API is
 * preloaded on hover/focus intent, and connections are preconnected.
 */
import { useEffect, useRef, useState } from 'react';
import { AlertCircle, ExternalLink, Loader2, Play } from 'lucide-react';
import { api } from '../api';
import type { YouTubePlayerConfig, YouTubeValidation } from '../types';
import {
  buildEmbedUrl,
  buildThumbnailUrl,
  buildWatchUrl,
  describeEmbedError,
  describeValidationFailure,
  isValidVideoId,
  normalizeOrigin,
} from '../lib/youtube';

interface YouTubePlayerProps {
  videoId: string;
  title: string;
  start?: number;
  className?: string;
  // Hard runtime cap (seconds): when set, the player reads the real
  // duration via the IFrame API on ready and refuses to play anything
  // longer — the video is swapped out before playback, never played.
  maxDurationSec?: number;
}

interface YouTubePlayerInstance {
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  playVideo: () => void;
  destroy: () => void;
  getDuration: () => number;
}

interface YouTubeApi {
  Player: new (element: HTMLElement, options: Record<string, unknown>) => YouTubePlayerInstance;
}

declare global {
  interface Window {
    YT?: YouTubeApi;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let iframeApiPromise: Promise<void> | null = null;
let configPromise: ReturnType<typeof api.youtubeConfig> | null = null;
const validationCache = new Map<string, ReturnType<typeof api.youtubeValidate>>();

function loadConfigOnce() {
  configPromise ??= api.youtubeConfig();
  return configPromise;
}

function loadValidationCached(videoId: string) {
  if (!validationCache.has(videoId)) validationCache.set(videoId, api.youtubeValidate(videoId));
  return validationCache.get(videoId)!;
}

let preconnected = false;

function warmYouTubeConnections() {
  if (typeof document === 'undefined' || preconnected) return;
  preconnected = true;
  for (const href of ['https://www.youtube-nocookie.com', 'https://i.ytimg.com', 'https://www.youtube.com']) {
    const link = document.createElement('link');
    link.rel = 'preconnect';
    link.href = href;
    document.head.appendChild(link);
  }
  void loadIframeApi().catch(() => { /* facade click retries; failure falls back to plain iframe */ });
}

function loadIframeApi(): Promise<void> {
  if (typeof window === 'undefined') return Promise.reject(new Error('no-window'));
  if (window.YT?.Player) return Promise.resolve();
  if (iframeApiPromise) return iframeApiPromise;

  iframeApiPromise = new Promise<void>((resolve, reject) => {
    const previous = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      previous?.();
      resolve();
    };
    const existing = document.querySelector<HTMLScriptElement>('script[src="https://www.youtube.com/iframe_api"]');
    if (existing) return;
    const script = document.createElement('script');
    script.src = 'https://www.youtube.com/iframe_api';
    script.async = true;
    script.onerror = () => reject(new Error('iframe-api-failed'));
    document.head.appendChild(script);
  });

  return iframeApiPromise;
}

export default function YouTubePlayer({ videoId, title, start = 0, className = '', maxDurationSec }: YouTubePlayerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const facadeRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<YouTubePlayerInstance | null>(null);
  const startRef = useRef(start);
  const [config, setConfig] = useState<YouTubePlayerConfig | null>(null);
  const [validation, setValidation] = useState<YouTubeValidation | null>(null);
  const [playerError, setPlayerError] = useState<string | null>(null);
  const [apiFailed, setApiFailed] = useState(false);
  const [activated, setActivated] = useState(false);
  const [durationBlocked, setDurationBlocked] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [thumbFailed, setThumbFailed] = useState(false);

  startRef.current = start;

  useEffect(() => {
    let active = true;
    setPlayerError(null);
    setApiFailed(false);
    setActivated(false);
    setDurationBlocked(false);
    setBuffering(false);
    setThumbFailed(false);

    Promise.allSettled([loadConfigOnce(), loadValidationCached(videoId)]).then(([configResult, validationResult]) => {
      if (!active) return;
      if (configResult.status === 'fulfilled' && configResult.value?.ok) {
        setConfig(configResult.value);
      }
      if (validationResult.status === 'fulfilled') {
        setValidation(validationResult.value);
      }
    });

    return () => {
      active = false;
    };
  }, [videoId]);

  const blocked = Boolean(validation && validation.validated && !validation.ok);
  // A blocked verdict swaps the facade out only before the student presses
  // play; once playing, a late verdict must not tear the player down.
  const blockedBeforePlay = blocked && !activated;
  const mode = config?.educationEnabled && config.educationBase ? 'education' : 'standard';
  const origin = normalizeOrigin(config?.origin) || (typeof window !== 'undefined' ? window.location.origin : null);
  const embedUrl = isValidVideoId(videoId)
    ? buildEmbedUrl({
        videoId,
        mode,
        origin,
        start,
        autoplay: activated,
        educationBase: config?.educationBase,
        educationToken: config?.educationToken,
      })
    : '';

  useEffect(() => {
    if (!activated || blockedBeforePlay || durationBlocked || playerError || !isValidVideoId(videoId) || mode === 'education' || apiFailed) return;
    let active = true;
    const container = containerRef.current;
    if (!container) return;

    loadIframeApi()
      .then(() => {
        if (!active || !window.YT?.Player || !containerRef.current) return;
        playerRef.current?.destroy();
        const mount = document.createElement('div');
        mount.style.width = '100%';
        mount.style.height = '100%';
        containerRef.current.appendChild(mount);
        playerRef.current = new window.YT.Player(mount, {
          videoId,
          host: 'https://www.youtube-nocookie.com',
          width: '100%',
          height: '100%',
          playerVars: {
            rel: 0,
            modestbranding: 1,
            playsinline: 1,
            controls: 1,
            autoplay: maxDurationSec ? 0 : 1,
            iv_load_policy: 3,
            origin,
            start: Math.max(0, Math.floor(startRef.current)),
          },
          events: {
            onReady: (event: { target: YouTubePlayerInstance }) => {
              if (!active) return;
              if (maxDurationSec) {
                let duration = 0;
                try { duration = event.target.getDuration(); } catch { duration = 0; }
                if (Number.isFinite(duration) && duration > maxDurationSec) {
                  setDurationBlocked(true);
                  event.target.destroy();
                  return;
                }
              }
              setBuffering(true);
              event.target.playVideo();
            },
            onStateChange: (event: { data: number }) => {
              if (!active) return;
              // YT.PlayerState: BUFFERING = 3, PLAYING = 1, CUED = 5.
              if (event.data === 3) setBuffering(true);
              if (event.data === 1 || event.data === 5 || event.data === 2) setBuffering(false);
            },
            onError: (event: { data: number }) => {
              if (!active) return;
              setPlayerError(describeEmbedError(event.data));
            },
          },
        });
      })
      .catch(() => {
        if (active) setApiFailed(true);
      });

    return () => {
      active = false;
      playerRef.current?.destroy();
      playerRef.current = null;
      if (container) container.replaceChildren();
    };
  }, [activated, blockedBeforePlay, durationBlocked, playerError, mode, videoId, origin, apiFailed, maxDurationSec]);

  // Warm connections + IFrame API as soon as the facade scrolls into view, so
  // tap-to-play (no hover on touch devices) does not pay the cold-load cost.
  useEffect(() => {
    if (activated || typeof IntersectionObserver === 'undefined') return;
    const el = facadeRef.current;
    if (!el) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        warmYouTubeConnections();
        observer.disconnect();
      }
    }, { rootMargin: '240px' });
    observer.observe(el);
    return () => observer.disconnect();
  }, [activated, videoId]);

  useEffect(() => {
    if (playerRef.current && start > 0) {
      playerRef.current.seekTo(start, true);
    }
  }, [start]);

  if (!isValidVideoId(videoId)) {
    return <Fallback message="This lesson link is not a valid YouTube video." videoId={videoId} />;
  }

  if (blockedBeforePlay) {
    return <Fallback message={describeValidationFailure(validation)} videoId={videoId} />;
  }

  if (durationBlocked) {
    return <Fallback message={`This video is longer than ${maxDurationSec} seconds, so it will not play here. Only short concept videos are shown in Ask Tutor.`} videoId={videoId} />;
  }

  if (playerError) {
    return <Fallback message={playerError} videoId={videoId} />;
  }

  return (
    <>
    <div ref={facadeRef} className={`aspect-video relative w-full rounded-xl overflow-hidden bg-[#18181B] border border-[#E4E2DD] ${className}`}>
      {!activated ? (
        <button
          type="button"
          className="absolute inset-0 h-full w-full text-left"
          onClick={() => { warmYouTubeConnections(); setActivated(true); }}
          onPointerEnter={warmYouTubeConnections}
          onFocus={warmYouTubeConnections}
          aria-label={`Play video: ${title}`}
        >
          {!thumbFailed && (
            <img
              src={buildThumbnailUrl(videoId)}
              alt=""
              className="absolute inset-0 h-full w-full object-cover"
              loading="eager"
              decoding="async"
              onError={() => setThumbFailed(true)}
            />
          )}
          <span className="absolute inset-0 bg-black/45" />
          <span className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-white">
            <span className="flex h-16 w-16 items-center justify-center rounded-full bg-[#DC2626] shadow-lg">
              <Play size={28} fill="currentColor" />
            </span>
            <span className="px-4 text-center text-sm font-semibold">{title}</span>
            <span className="text-[11px] text-white/80">Tap to play — loads only when you watch, so the page stays fast</span>
          </span>
        </button>
      ) : mode === 'education' ? (
        <iframe
          className="w-full h-full border-0"
          src={embedUrl}
          title={title}
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          referrerPolicy="strict-origin-when-cross-origin"
          allowFullScreen
        />
      ) : apiFailed ? (
        <iframe
          className="w-full h-full border-0"
          src={embedUrl}
          title={title}
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          referrerPolicy="strict-origin-when-cross-origin"
          allowFullScreen
        />
      ) : (
        <div ref={containerRef} className="w-full h-full" aria-label={title} />
      )}
      {activated && buffering && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <span className="flex items-center gap-2 rounded-full bg-black/70 px-3 py-1.5 text-xs text-white">
            <Loader2 size={14} className="spin" /> Buffering…
          </span>
        </div>
      )}
    </div>
    <p className="mt-2 text-[11px] text-[#52525B]">
      Videos are embedded from YouTube and belong to their creators. ClassX is free for students and earns no money from playback.
    </p>
    {validation && !validation.validated && (
      <p className="mt-2 px-3 py-2 rounded-lg text-[11px] text-[#92400E] bg-[#FEF08A] border border-[#E4E2DD]">
        Public metadata check is unavailable offline. Playback may still be restricted by the video owner;
        if the player is blocked, use the chapter notes and practice below.
      </p>
    )}
    </>
  );
}

function Fallback({ message, videoId }: { message: string; videoId: string }) {
  const watchUrl = isValidVideoId(videoId) ? buildWatchUrl(videoId) : 'https://www.youtube.com';
  return (
    <div className="aspect-video w-full rounded-xl bg-[#F3F1EC] border border-[#E4E2DD] p-5 flex items-center justify-center">
      <div className="max-w-md text-center">
        <AlertCircle className="mx-auto text-[#B45309]" size={22} />
        <p className="mt-2 text-sm font-semibold text-[#18181B]">Video cannot play here</p>
        <p className="mt-1 text-xs text-[#52525B] leading-relaxed">{message}</p>
        <a
          className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-[#1B4332] hover:underline"
          href={watchUrl}
          target="_blank"
          rel="noreferrer"
        >
          <ExternalLink size={13} /> Open on YouTube
        </a>
      </div>
    </div>
  );
}
