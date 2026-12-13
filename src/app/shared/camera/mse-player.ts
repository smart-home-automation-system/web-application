/**
 * A small player of the MSE protocol of go2rtc (HAS-611) - our own rather than go2rtc's `video-rtc.js`: it is all the
 * dashboard needs of that file (no WebRTC, no MJPEG, no audio), typed, and testable without a browser.
 *
 * The protocol: a WebSocket of the relay; once it is open and the media source is ready the client sends
 * `{"type":"mse","value":"<the codecs the browser plays>"}`, the server answers one text message
 * `{"type":"mse","value":"video/mp4; codecs=..."}` and then binary fMP4: the init segment and the media segments, the
 * first at the next keyframe (up to 4 s on a sub stream). On an iPhone (iOS 17.1+) the media source is a
 * `ManagedMediaSource` given to the video as its `srcObject`; elsewhere a `MediaSource` behind a `blob:` address -
 * hence `media-src 'self' blob:` in the CSP.
 */

/** What a player tells its owner. */
export interface LiveEvents {
  /** The picture moves - once per session. */
  playing(): void;
  /** The stream could not start or broke off - once per session, never after `stop()`. */
  failed(): void;
}

/** A stream being played; `stop()` closes it at the relay and frees the video. */
export interface LiveSession {
  stop(): void;
}

/** The video codecs offered to go2rtc - H.264 of the sub and main streams, H.265 where a browser plays it. */
export const MSE_CODECS: readonly string[] = [
  'avc1.640029',
  'avc1.64002A',
  'avc1.640033',
  'hvc1.1.6.L153.B0',
];

/** How much picture the buffer keeps behind the live edge, and how far behind it the video may fall. */
const KEEP_SECONDS = 5;
const MAX_LAG_SECONDS = 1.5;

/** The part of `MediaSource` / `ManagedMediaSource` the player uses. */
interface LiveMediaSource extends EventTarget {
  readonly readyState: string;
  addSourceBuffer(type: string): SourceBuffer;
  endOfStream?(): void;
}

interface LiveMediaSourceType {
  new (): LiveMediaSource;
  isTypeSupported(type: string): boolean;
}

/** The media source the browser has: the managed one of an iPhone first. */
export function mediaSourceOf(
  view: Window,
): { readonly type: LiveMediaSourceType; readonly managed: boolean } | undefined {
  const scope = view as unknown as Record<string, LiveMediaSourceType | undefined>;
  const managed = scope['ManagedMediaSource'];
  if (managed) {
    return { type: managed, managed: true };
  }
  const plain = scope['MediaSource'];
  return plain ? { type: plain, managed: false } : undefined;
}

/** The codecs of `MSE_CODECS` the media source plays, comma-separated as go2rtc reads them. */
export function supportedCodecs(isTypeSupported: (type: string) => boolean): string {
  return MSE_CODECS.filter((codec) => isTypeSupported(`video/mp4; codecs="${codec}"`)).join();
}

/** Plays the MSE WebSocket at `url` in `video`. */
export function playMse(
  video: HTMLVideoElement,
  url: string,
  events: LiveEvents,
  view: Window & typeof globalThis,
): LiveSession {
  const media = mediaSourceOf(view);
  let ended = false;
  let told = false;
  const fail = () => {
    if (!ended && !told) {
      told = true;
      events.failed();
    }
  };
  if (!media) {
    queueMicrotask(fail);
    return { stop: () => (ended = true) };
  }

  const source = new media.type();
  let address: string | undefined;
  if (media.managed) {
    // an iPhone plays a managed source only with AirPlay off, given as the object itself
    video.disableRemotePlayback = true;
    video.srcObject = source as unknown as MediaProvider;
  } else {
    address = view.URL.createObjectURL(source as unknown as MediaSource);
    video.src = address;
  }

  const socket = new view.WebSocket(url);
  socket.binaryType = 'arraybuffer';
  let socketOpen = false;
  let sourceOpen = false;
  let buffer: SourceBuffer | undefined;
  const queue: ArrayBuffer[] = [];

  const ask = () => {
    if (socketOpen && sourceOpen && !ended) {
      socket.send(
        JSON.stringify({
          type: 'mse',
          value: supportedCodecs((type) => media.type.isTypeSupported(type)),
        }),
      );
    }
  };

  const pump = () => {
    if (!buffer || buffer.updating || ended) {
      return;
    }
    const next = queue.shift();
    if (next) {
      try {
        buffer.appendBuffer(next);
      } catch {
        fail();
      }
      return;
    }
    keepLive(buffer, video);
  };

  const onText = (text: string) => {
    let message: { type?: unknown; value?: unknown };
    try {
      message = JSON.parse(text) as { type?: unknown; value?: unknown };
    } catch {
      return;
    }
    if (message.type === 'error') {
      fail();
      return;
    }
    if (message.type !== 'mse' || typeof message.value !== 'string' || buffer) {
      return;
    }
    try {
      buffer = source.addSourceBuffer(message.value);
    } catch {
      fail();
      return;
    }
    buffer.mode = 'segments';
    buffer.addEventListener('updateend', pump);
    buffer.addEventListener('error', fail);
    pump();
  };

  const onPlaying = () => {
    if (!ended && !told) {
      told = true;
      events.playing();
    }
  };

  socket.addEventListener('open', () => {
    socketOpen = true;
    ask();
  });
  socket.addEventListener('message', (event: MessageEvent<unknown>) => {
    if (typeof event.data === 'string') {
      onText(event.data);
    } else if (event.data instanceof ArrayBuffer && buffer) {
      // go2rtc names the codecs before the first segment: data without a buffer to take it is not kept
      queue.push(event.data);
      pump();
      if (video.paused) {
        video.play().catch(() => undefined);
      }
    }
  });
  // a 503 of a silent camera before the upgrade is only a close here: the browser shows no status
  socket.addEventListener('close', fail);
  socket.addEventListener('error', fail);
  source.addEventListener('sourceopen', () => {
    sourceOpen = true;
    ask();
  });
  video.addEventListener('playing', onPlaying, { once: true });

  return {
    stop: () => {
      if (ended) {
        return;
      }
      ended = true;
      video.removeEventListener('playing', onPlaying);
      socket.close();
      queue.length = 0;
      detach(video);
      if (address) {
        view.URL.revokeObjectURL(address);
      }
    },
  };
}

/** Plays the HLS of `url` - the fallback of a browser without MSE that plays HLS by itself. */
export function playHls(video: HTMLVideoElement, url: string, events: LiveEvents): LiveSession {
  let ended = false;
  let told = false;
  const tell = (what: 'playing' | 'failed') => () => {
    if (!ended && !told) {
      told = true;
      events[what]();
    }
  };
  const onPlaying = tell('playing');
  const onError = tell('failed');
  video.addEventListener('playing', onPlaying, { once: true });
  video.addEventListener('error', onError, { once: true });
  video.src = url;
  video.play().catch(() => undefined);
  return {
    stop: () => {
      if (ended) {
        return;
      }
      ended = true;
      video.removeEventListener('playing', onPlaying);
      video.removeEventListener('error', onError);
      detach(video);
    },
  };
}

/** Whether the browser plays HLS by itself (Safari). */
export function playsHls(video: HTMLVideoElement): boolean {
  return video.canPlayType('application/vnd.apple.mpegurl') !== '';
}

/**
 * Keeps the video at the live edge: what lies more than `KEEP_SECONDS` behind is removed from the buffer, and a video
 * that fell more than `MAX_LAG_SECONDS` behind (a tab that was throttled) jumps forward.
 */
function keepLive(buffer: SourceBuffer, video: HTMLVideoElement): void {
  if (buffer.buffered.length === 0) {
    return;
  }
  const end = buffer.buffered.end(buffer.buffered.length - 1);
  const first = buffer.buffered.start(0);
  if (end - first > KEEP_SECONDS * 2) {
    try {
      buffer.remove(first, end - KEEP_SECONDS);
    } catch {
      // the next segment tries again
    }
  }
  if (end - video.currentTime > MAX_LAG_SECONDS) {
    video.currentTime = Math.max(first, end - 0.3);
  }
}

/** Frees the video: no source, no object, nothing left to load. */
function detach(video: HTMLVideoElement): void {
  video.pause();
  video.removeAttribute('src');
  video.srcObject = null;
  video.load();
}
