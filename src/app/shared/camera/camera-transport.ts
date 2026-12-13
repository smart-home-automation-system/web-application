import { DOCUMENT } from '@angular/common';
import { InjectionToken, inject } from '@angular/core';

import { CameraPlace, CameraQuality, frameUrl, hlsUrl, liveUrl } from './camera-places';
import { LiveEvents, LiveSession, mediaSourceOf, playHls, playMse, playsHls } from './mse-player';

/** A still frame ready to be shown; `release()` frees it once another took its place. */
export interface CameraFrame {
  readonly src: string;
  release(): void;
}

/**
 * The one door to the camera relay (HAS-611), as `PUSH_PLATFORM` is to Web Push: the real one reads the relay on the
 * host of the dashboard, the `mock` build puts `src/mocks/mock-camera.ts` in its place (through `mockApiProviders`) -
 * frames drawn in the page and a moving picture of a canvas, so every state can be looked at and tested without a
 * camera. The frame and the stream are no calls of the API: they never pass `ApiClient` or the gateway.
 */
export interface CameraTransport {
  /** Reads one frame; rejects when the camera is silent, the relay is missing or `signal` aborts. */
  frame(place: CameraPlace, signal: AbortSignal): Promise<CameraFrame>;
  /** Plays a stream of the camera in `video`. */
  live(
    place: CameraPlace,
    quality: CameraQuality,
    video: HTMLVideoElement,
    events: LiveEvents,
  ): LiveSession;
}

export const CAMERA_TRANSPORT = new InjectionToken<CameraTransport>('camera transport', {
  providedIn: 'root',
  factory: () => relayTransport(inject(DOCUMENT).defaultView as Window & typeof globalThis),
});

/** The real relay - exported for its test. */
export function relayTransport(view: Window & typeof globalThis): CameraTransport {
  return {
    frame: async (place, signal) => {
      // `ngsw-bypass`: the service worker never answers for a frame; `no-store` as the relay says
      const response = await view.fetch(frameUrl(place), {
        cache: 'no-store',
        headers: { 'ngsw-bypass': 'true' },
        signal,
      });
      // a missing relay is the page of the application or an error page of the ingress - never a frame
      if (!response.ok || !(response.headers.get('content-type') ?? '').startsWith('image/')) {
        throw new Error(`no frame: ${response.status}`);
      }
      const src = view.URL.createObjectURL(await response.blob());
      return { src, release: () => view.URL.revokeObjectURL(src) };
    },
    live: (place, quality, video, events) => {
      if (mediaSourceOf(view)) {
        return playMse(video, liveUrl(place, quality, view.location), events, view);
      }
      // an iPhone below iOS 17.1: the HLS of the sub stream, which Safari plays by itself
      if (playsHls(video)) {
        return playHls(video, hlsUrl(place), events);
      }
      queueMicrotask(() => events.failed());
      return { stop: () => undefined };
    },
  };
}
