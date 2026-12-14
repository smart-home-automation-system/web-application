import { DOCUMENT } from '@angular/common';
import { inject } from '@angular/core';

import { readText } from '../app/core/storage/browser-storage';
import { CAMERA_PLACES, CameraPlace } from '../app/shared/camera/camera-places';
import { CameraFrame, CameraTransport } from '../app/shared/camera/camera-transport';
import { LiveSession } from '../app/shared/camera/mse-player';

/**
 * The camera relay of the mock build (HAS-611): a frame drawn in the page for every camera - an invented scene, its
 * place and the time - and, for the live picture, a short loop of a canvas played through `captureStream`, so the
 * cards, the window and every state can be looked at and tested without a camera. `localStorage['mock-camera']`:
 * - `silent` - the garage and the sauna cameras are silent: their frames and streams fail after 3.5 s, as the relay
 *   answers a 503 (the sauna camera while its preheat plug is off is not read at all - `mock-preheat` of the sauna);
 * - `relay-missing` - no relay at all: every frame and stream fails at once;
 * - `no-live` - frames as usual, no stream ever moves (the bound of the view tells it).
 */
export type MockCameraMode = 'default' | 'silent' | 'relay-missing' | 'no-live';

const SILENT_PLACES: ReadonlySet<CameraPlace> = new Set<CameraPlace>(['garage', 'sauna']);
const SILENCE_MS = 3_500;
const FRAME_MS = 250;
const LIVE_START_MS = 900;
const HEIGHT = 240;

const SKY: Readonly<Record<CameraPlace, readonly [string, string]>> = {
  gate: ['#5b7fa6', '#c9d8e6'],
  garage: ['#6d7b8c', '#d4dbe2'],
  front: ['#4f7aa8', '#d9e4ee'],
  driveway: ['#7091b3', '#e0e8ef'],
  sauna: ['#6b4a2f', '#b98a5a'],
};

export function mockCameraTransport(): CameraTransport {
  const view = inject(DOCUMENT).defaultView as Window;
  const document = view.document;
  return {
    frame: (place, signal) =>
      new Promise<CameraFrame>((resolve, reject) => {
        const silent = silentHere(place);
        const timer = setTimeout(() => {
          if (silent) {
            reject(new Error('mock camera silent'));
            return;
          }
          const canvas = canvasOf(document, place);
          draw(canvas, place, Date.now());
          resolve({ src: canvas.toDataURL('image/jpeg', 0.8), release: () => undefined });
        }, frameDelay(silent));
        signal.addEventListener('abort', () => {
          clearTimeout(timer);
          reject(new Error('aborted'));
        });
      }),
    live: (place, _quality, video, events) => {
      let ended = false;
      const canvas = canvasOf(document, place);
      let animation: ReturnType<typeof setInterval> | undefined;
      const start = setTimeout(() => {
        if (ended || silentHere(place)) {
          if (!ended) {
            events.failed();
          }
          return;
        }
        if (mode() === 'no-live') {
          return;
        }
        draw(canvas, place, Date.now());
        animation = setInterval(() => draw(canvas, place, Date.now()), 1000 / 15);
        video.srcObject = canvas.captureStream(15);
        video.addEventListener('playing', () => !ended && events.playing(), { once: true });
        video.play().catch(() => undefined);
      }, liveDelay(place));
      const session: LiveSession = {
        stop: () => {
          ended = true;
          clearTimeout(start);
          clearInterval(animation);
          video.pause();
          video.srcObject = null;
        },
      };
      return session;
    },
  };
}

function mode(): MockCameraMode {
  const value = readText('mock-camera');
  return value === 'silent' || value === 'relay-missing' || value === 'no-live' ? value : 'default';
}

/** How long the mock relay takes to answer a frame: a missing relay at once, a silent camera as the real one. */
function frameDelay(silent: boolean): number {
  if (mode() === 'relay-missing') {
    return 0;
  }
  return silent ? SILENCE_MS : FRAME_MS;
}

/** How long a mock stream takes to start, or to fail. */
function liveDelay(place: CameraPlace): number {
  if (mode() === 'relay-missing') {
    return 0;
  }
  return silentHere(place) ? SILENCE_MS : LIVE_START_MS;
}

function silentHere(place: CameraPlace): boolean {
  return mode() === 'relay-missing' || (mode() === 'silent' && SILENT_PLACES.has(place));
}

function canvasOf(document: Document, place: CameraPlace): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(HEIGHT * CAMERA_PLACES[place].ratio);
  canvas.height = HEIGHT;
  return canvas;
}

/** An invented scene: a sky, a lawn, a paved strip, a gate, and a car that drives across with the time. */
function draw(canvas: HTMLCanvasElement, place: CameraPlace, now: number): void {
  const context = canvas.getContext('2d');
  if (!context) {
    return;
  }
  if (place === 'sauna') {
    drawSauna(context, canvas, now);
    stamp(context, canvas.width, place, now);
    return;
  }
  const { width, height } = canvas;
  const [top, bottom] = SKY[place];
  const sky = context.createLinearGradient(0, 0, 0, height * 0.55);
  sky.addColorStop(0, top);
  sky.addColorStop(1, bottom);
  context.fillStyle = sky;
  context.fillRect(0, 0, width, height * 0.55);
  context.fillStyle = '#5f7f4a';
  context.fillRect(0, height * 0.55, width, height * 0.45);
  context.fillStyle = '#9a9690';
  context.beginPath();
  context.moveTo(width * 0.35, height * 0.55);
  context.lineTo(width * 0.65, height * 0.55);
  context.lineTo(width * 0.95, height);
  context.lineTo(width * 0.05, height);
  context.fill();
  // the gate: bars across the paved strip
  context.strokeStyle = '#3b4047';
  context.lineWidth = 3;
  for (let x = width * 0.3; x <= width * 0.7; x += width * 0.025) {
    context.beginPath();
    context.moveTo(x, height * 0.38);
    context.lineTo(x, height * 0.58);
    context.stroke();
  }
  // a car crossing the picture every 8 s
  const position = ((now % 8_000) / 8_000) * (width + 120) - 120;
  context.fillStyle = '#a33b2f';
  context.fillRect(position, height * 0.68, 110, 34);
  context.fillStyle = '#222';
  context.beginPath();
  context.arc(position + 24, height * 0.68 + 36, 10, 0, Math.PI * 2);
  context.arc(position + 86, height * 0.68 + 36, 10, 0, Math.PI * 2);
  context.fill();
  stamp(context, width, place, now);
}

/** The stamp of the camera, as a real one prints it. */
function stamp(
  context: CanvasRenderingContext2D,
  width: number,
  place: CameraPlace,
  now: number,
): void {
  context.fillStyle = 'rgba(0, 0, 0, 0.55)';
  context.fillRect(0, 0, width, 22);
  context.fillStyle = '#fff';
  context.font = '13px monospace';
  context.fillText(
    `MOCK ${place.toUpperCase()}  ${new Date(now).toLocaleTimeString('en-GB')}`,
    8,
    15,
  );
}

/** An invented cabin (HAS-600): plank walls, two benches, a stove whose fire flickers with the time. */
function drawSauna(
  context: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  now: number,
): void {
  const { width, height } = canvas;
  const [dark, light] = SKY.sauna;
  const wall = context.createLinearGradient(0, 0, 0, height);
  wall.addColorStop(0, dark);
  wall.addColorStop(1, light);
  context.fillStyle = wall;
  context.fillRect(0, 0, width, height);
  // the planks of the walls
  context.strokeStyle = 'rgba(60, 35, 15, 0.45)';
  context.lineWidth = 1;
  for (let y = 26; y < height; y += 18) {
    context.beginPath();
    context.moveTo(0, y);
    context.lineTo(width, y);
    context.stroke();
  }
  // two benches, the upper one deeper in the picture
  context.fillStyle = '#d9b27c';
  context.fillRect(width * 0.05, height * 0.55, width * 0.6, height * 0.07);
  context.fillRect(width * 0.05, height * 0.78, width * 0.7, height * 0.08);
  // the stove and its fire
  context.fillStyle = '#2b2b2e';
  context.fillRect(width * 0.75, height * 0.4, width * 0.18, height * 0.55);
  const flicker = 0.6 + 0.4 * Math.abs(Math.sin(now / 180));
  context.fillStyle = `rgba(255, ${Math.round(120 + 60 * flicker)}, 40, ${flicker})`;
  context.fillRect(width * 0.78, height * 0.62, width * 0.12, height * 0.14);
  // the stones on top
  context.fillStyle = '#6e6a66';
  for (let x = width * 0.76; x < width * 0.92; x += 12) {
    context.beginPath();
    context.arc(x + 6, height * 0.4, 6, Math.PI, 0);
    context.fill();
  }
}
