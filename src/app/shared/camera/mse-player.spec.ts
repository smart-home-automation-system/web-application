import { Mock } from 'vitest';

import { MSE_CODECS, mediaSourceOf, playHls, playMse, supportedCodecs } from './mse-player';

/** A WebSocket the test opens, feeds and closes by hand. */
class FakeSocket extends EventTarget {
  static last: FakeSocket | undefined;
  binaryType = 'blob';
  readonly sent: string[] = [];
  closed = false;

  constructor(readonly url: string) {
    super();
    FakeSocket.last = this;
  }

  send(data: string): void {
    this.sent.push(data);
  }

  close(): void {
    this.closed = true;
  }

  open(): void {
    this.dispatchEvent(new Event('open'));
  }

  receive(data: string | ArrayBuffer): void {
    this.dispatchEvent(new MessageEvent('message', { data }));
  }

  drop(): void {
    this.dispatchEvent(new Event('close'));
  }
}

/** A source buffer that takes one append at a time, as the browser's does. */
class FakeBuffer extends EventTarget {
  updating = false;
  mode = 'sequence';
  readonly appended: ArrayBuffer[] = [];
  readonly buffered = { length: 0, start: () => 0, end: () => 0 };

  appendBuffer(data: ArrayBuffer): void {
    if (this.updating) {
      throw new Error('InvalidStateError');
    }
    this.updating = true;
    this.appended.push(data);
  }

  remove(): void {
    // nothing is buffered in a test
  }

  finish(): void {
    this.updating = false;
    this.dispatchEvent(new Event('updateend'));
  }
}

class FakeMediaSource extends EventTarget {
  static last: FakeMediaSource | undefined;
  static supported = (type: string) => type.includes('avc1');
  readyState = 'closed';
  readonly types: string[] = [];
  buffer: FakeBuffer | undefined;

  static isTypeSupported(type: string): boolean {
    return FakeMediaSource.supported(type);
  }

  constructor() {
    super();
    FakeMediaSource.last = this;
  }

  addSourceBuffer(type: string): FakeBuffer {
    this.types.push(type);
    this.buffer = new FakeBuffer();
    return this.buffer;
  }

  open(): void {
    this.readyState = 'open';
    this.dispatchEvent(new Event('sourceopen'));
  }
}

describe('the MSE player', () => {
  let video: HTMLVideoElement;
  let events: { playing: Mock<() => void>; failed: Mock<() => void> };
  let view: Window & typeof globalThis;
  const revoked: string[] = [];

  beforeEach(() => {
    video = document.createElement('video');
    video.play = vi.fn(() => Promise.resolve());
    video.pause = vi.fn();
    video.load = vi.fn();
    events = { playing: vi.fn(), failed: vi.fn() };
    revoked.length = 0;
    view = {
      MediaSource: FakeMediaSource,
      WebSocket: FakeSocket,
      URL: {
        createObjectURL: () => 'blob:source',
        revokeObjectURL: (address: string) => revoked.push(address),
      },
    } as unknown as Window & typeof globalThis;
  });

  const socket = (): FakeSocket => FakeSocket.last!;
  const source = (): FakeMediaSource => FakeMediaSource.last!;

  it('offers go2rtc the codecs the browser plays, comma-separated', () => {
    expect(supportedCodecs((type) => type.includes('avc1'))).toBe(
      MSE_CODECS.filter((codec) => codec.startsWith('avc1')).join(','),
    );
  });

  it('takes the managed media source of an iPhone before the plain one', () => {
    const managed = { ManagedMediaSource: FakeMediaSource, MediaSource: class {} };

    expect(mediaSourceOf(managed as unknown as Window)?.managed).toBe(true);
    expect(mediaSourceOf({ MediaSource: FakeMediaSource } as unknown as Window)?.managed).toBe(
      false,
    );
    expect(mediaSourceOf({} as unknown as Window)).toBeUndefined();
  });

  it('asks for the stream only once the socket is open and the source is ready', () => {
    playMse(video, 'wss://host/camera/gate/live', events, view);

    expect(socket().url).toBe('wss://host/camera/gate/live');
    expect(socket().binaryType).toBe('arraybuffer');
    expect(video.src).toContain('blob:source');
    socket().open();
    expect(socket().sent).toEqual([]);

    source().open();

    expect(socket().sent.map((text) => JSON.parse(text) as unknown)).toEqual([
      { type: 'mse', value: supportedCodecs((type) => type.includes('avc1')) },
    ]);
  });

  it('gives an iPhone its managed source as the object of the video', () => {
    const managed = { ...view, ManagedMediaSource: FakeMediaSource } as unknown as Window &
      typeof globalThis;

    playMse(video, 'wss://host/live', events, managed);

    expect(video.srcObject).toBe(source());
    expect(video.disableRemotePlayback).toBe(true);
  });

  it('appends the segments one at a time, in the order they came', () => {
    playMse(video, 'wss://host/live', events, view);
    socket().open();
    source().open();
    const init = new ArrayBuffer(1);
    const first = new ArrayBuffer(2);
    const second = new ArrayBuffer(3);

    // data before the codecs is not kept - go2rtc names them first
    socket().receive(new ArrayBuffer(9));
    socket().receive(JSON.stringify({ type: 'mse', value: 'video/mp4; codecs="avc1.640029"' }));
    expect(source().types).toEqual(['video/mp4; codecs="avc1.640029"']);
    socket().receive(init);
    socket().receive(first);
    socket().receive(second);
    expect(source().buffer?.appended).toEqual([init]);

    source().buffer?.finish();
    source().buffer?.finish();

    expect(source().buffer?.appended).toEqual([init, first, second]);
    expect(video.play).toHaveBeenCalled();
  });

  it('tells when the picture moves, once', () => {
    playMse(video, 'wss://host/live', events, view);

    video.dispatchEvent(new Event('playing'));
    video.dispatchEvent(new Event('playing'));

    expect(events.playing).toHaveBeenCalledTimes(1);
    expect(events.failed).not.toHaveBeenCalled();
  });

  it('fails when the relay closes the socket - a silent camera answers a 503 before the upgrade', () => {
    playMse(video, 'wss://host/live', events, view);

    socket().drop();
    socket().drop();

    expect(events.failed).toHaveBeenCalledTimes(1);
  });

  it('fails without a media source', async () => {
    playMse(video, 'wss://host/live', events, {} as Window & typeof globalThis);
    await Promise.resolve();

    expect(events.failed).toHaveBeenCalledTimes(1);
  });

  it('closes the socket and frees the video on stop, telling nothing afterwards', () => {
    const session = playMse(video, 'wss://host/live', events, view);

    session.stop();
    socket().drop();

    expect(socket().closed).toBe(true);
    expect(video.getAttribute('src')).toBeNull();
    expect(video.srcObject).toBeNull();
    expect(revoked).toEqual(['blob:source']);
    expect(events.failed).not.toHaveBeenCalled();
  });

  it('plays HLS by the address of the relay where MSE is missing', () => {
    const session = playHls(video, '/camera/gate/hls/stream.m3u8', events);

    expect(video.src).toContain('/camera/gate/hls/stream.m3u8');
    video.dispatchEvent(new Event('playing'));
    expect(events.playing).toHaveBeenCalledTimes(1);

    session.stop();
    video.dispatchEvent(new Event('error'));
    expect(events.failed).not.toHaveBeenCalled();
    expect(video.getAttribute('src')).toBeNull();
  });
});
