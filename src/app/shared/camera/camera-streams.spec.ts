import { TestBed } from '@angular/core/testing';
import { Mock } from 'vitest';

import { CameraStreams, PHONE_QUERY } from './camera-streams';

describe('CameraStreams', () => {
  let narrow: boolean;
  let changed: (() => void) | undefined;

  beforeEach(() => {
    narrow = false;
    changed = undefined;
    vi.stubGlobal(
      'matchMedia',
      vi.fn((query: string) => {
        expect(query).toBe(PHONE_QUERY);
        return {
          get matches() {
            return narrow;
          },
          addEventListener: (_type: string, listener: () => void) => (changed = listener),
          removeEventListener: vi.fn(),
        } as unknown as MediaQueryList;
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const owner = (): { stop: Mock<() => void> } => ({ stop: vi.fn<() => void>() });

  it('lets every stream of a desktop play side by side', () => {
    const streams = TestBed.inject(CameraStreams);
    const first = owner();
    const second = owner();

    streams.claim(first);
    streams.claim(second);

    expect(streams.phone()).toBe(false);
    expect(first.stop).not.toHaveBeenCalled();
  });

  it('stops every other stream on a phone, one that stopped itself left alone', () => {
    narrow = true;
    const streams = TestBed.inject(CameraStreams);
    const first = owner();
    const gone = owner();
    const second = owner();
    first.stop.mockImplementation(() => streams.release(first));
    streams.claim(first);
    streams.claim(gone);
    streams.release(gone);

    streams.claim(second);

    expect(streams.phone()).toBe(true);
    expect(first.stop).toHaveBeenCalledTimes(1);
    expect(gone.stop).not.toHaveBeenCalled();
    expect(second.stop).not.toHaveBeenCalled();
  });

  it('follows the width of the window', () => {
    const streams = TestBed.inject(CameraStreams);

    narrow = true;
    changed?.();

    expect(streams.phone()).toBe(true);
  });
});
