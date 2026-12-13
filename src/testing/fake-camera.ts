import { CameraPlace, CameraQuality } from '../app/shared/camera/camera-places';
import { CameraFrame, CameraTransport } from '../app/shared/camera/camera-transport';
import { LiveEvents } from '../app/shared/camera/mse-player';

/** A frame read the test answers by hand. */
export interface PendingFrame {
  readonly place: CameraPlace;
  readonly signal: AbortSignal;
  answer(src?: string): void;
  fail(): void;
}

/** A stream the test drives by hand. */
export interface FakeStream {
  readonly place: CameraPlace;
  readonly quality: CameraQuality;
  readonly events: LiveEvents;
  stopped: boolean;
}

/** The camera relay of a unit test: every frame read and stream is recorded and answered by the test. */
export interface FakeCameraTransport extends CameraTransport {
  readonly frames: PendingFrame[];
  readonly streams: FakeStream[];
  readonly released: string[];
}

export function fakeCameraTransport(): FakeCameraTransport {
  const frames: PendingFrame[] = [];
  const streams: FakeStream[] = [];
  const released: string[] = [];
  return {
    frames,
    streams,
    released,
    frame: (place, signal) =>
      new Promise<CameraFrame>((resolve, reject) => {
        signal.addEventListener('abort', () => reject(new Error('aborted')));
        frames.push({
          place,
          signal,
          answer: (src = `data:image/jpeg;base64,${place}${frames.length}`) =>
            resolve({ src, release: () => released.push(src) }),
          fail: () => reject(new Error('silent')),
        });
      }),
    live: (place, quality, _video, events) => {
      const stream: FakeStream = { place, quality, events, stopped: false };
      streams.push(stream);
      return { stop: () => (stream.stopped = true) };
    },
  };
}
