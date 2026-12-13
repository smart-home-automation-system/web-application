import { Mock } from 'vitest';

import { relayTransport } from './camera-transport';

describe('relayTransport', () => {
  const created: string[] = [];
  const revoked: string[] = [];
  const sockets: string[] = [];
  let fetch: ReturnType<typeof vi.fn>;
  let events: { playing: Mock<() => void>; failed: Mock<() => void> };

  function viewWith(extra: Record<string, unknown> = {}): Window & typeof globalThis {
    return {
      fetch,
      location: { protocol: 'https:', host: 'dashboard.lan' },
      URL: {
        createObjectURL: () => {
          const url = `blob:frame-${created.length}`;
          created.push(url);
          return url;
        },
        revokeObjectURL: (url: string) => revoked.push(url),
      },
      WebSocket: class {
        binaryType = '';
        constructor(url: string) {
          sockets.push(url);
        }
        addEventListener(): void {
          // nothing comes in this test
        }
        close(): void {
          // closed
        }
      },
      ...extra,
    } as unknown as Window & typeof globalThis;
  }

  const answer = (status: number, type: string | null) =>
    ({
      ok: status >= 200 && status < 300,
      status,
      headers: { get: () => type },
      blob: () => Promise.resolve(new Blob(['jpeg'])),
    }) as unknown as Response;

  beforeEach(() => {
    created.length = 0;
    revoked.length = 0;
    sockets.length = 0;
    fetch = vi.fn();
    events = { playing: vi.fn<() => void>(), failed: vi.fn<() => void>() };
  });

  it('reads a frame past the service worker and shows it as a blob it frees later', async () => {
    fetch.mockResolvedValue(answer(200, 'image/jpeg'));
    const signal = new AbortController().signal;

    const frame = await relayTransport(viewWith()).frame('gate', signal);

    expect(fetch).toHaveBeenCalledWith('/camera/gate/frame.jpg', {
      cache: 'no-store',
      headers: { 'ngsw-bypass': 'true' },
      signal,
    });
    expect(frame.src).toBe('blob:frame-0');
    frame.release();
    expect(revoked).toEqual(['blob:frame-0']);
  });

  // a relay that is not routed answers with the index.html of the application or an error page of the ingress
  it('takes no page and no error for a frame', async () => {
    const transport = relayTransport(viewWith());
    const signal = new AbortController().signal;

    fetch.mockResolvedValue(answer(200, 'text/html'));
    await expect(transport.frame('gate', signal)).rejects.toThrow();
    fetch.mockResolvedValue(answer(503, 'image/jpeg'));
    await expect(transport.frame('gate', signal)).rejects.toThrow();
    fetch.mockResolvedValue(answer(200, null));
    await expect(transport.frame('gate', signal)).rejects.toThrow();
    expect(created).toEqual([]);
  });

  it('plays the MSE WebSocket of the relay on the host of the page', () => {
    class Source extends EventTarget {
      static isTypeSupported = () => true;
      readyState = 'closed';
    }
    const video = document.createElement('video');

    relayTransport(viewWith({ MediaSource: Source })).live('garage', 'main', video, events);

    expect(sockets).toEqual(['wss://dashboard.lan/camera/garage/live-main']);
    expect(video.src).toBe('blob:frame-0');
  });

  it('plays the HLS of the relay where there is no media source but the browser plays HLS', () => {
    const video = document.createElement('video');
    video.canPlayType = () => 'maybe';
    video.play = () => Promise.resolve();

    relayTransport(viewWith()).live('driveway', 'sub', video, events);

    expect(sockets).toEqual([]);
    expect(video.getAttribute('src')).toBe('/camera/driveway/hls/stream.m3u8');
  });

  it('tells a browser that plays neither as a stream that did not start', async () => {
    const video = document.createElement('video');
    video.canPlayType = () => '';

    const session = relayTransport(viewWith()).live('gate', 'sub', video, events);
    await Promise.resolve();

    expect(events.failed).toHaveBeenCalledTimes(1);
    expect(() => session.stop()).not.toThrow();
  });
});
