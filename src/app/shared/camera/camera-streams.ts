import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, inject, signal } from '@angular/core';

/** The width below which the shell is the phone layout (the bottom bar) - one live stream at a time there. */
export const PHONE_QUERY = '(max-width: 839.98px)';

/** Whoever plays a stream; `stop()` ends it. */
export interface StreamOwner {
  stop(): void;
}

/**
 * The live streams of the cameras playing in this tab (HAS-611). On a phone one at a time: a stream that starts stops
 * the others - a phone has the bandwidth and the battery for one, and only one picture fits its screen anyway.
 */
@Injectable({ providedIn: 'root' })
export class CameraStreams {
  private readonly playing = new Set<StreamOwner>();
  private readonly query = inject(DOCUMENT).defaultView?.matchMedia?.(PHONE_QUERY);
  private readonly narrow = signal(this.query?.matches ?? false);

  /** The phone layout: one card with a choice of the camera. */
  readonly phone = this.narrow.asReadonly();

  constructor() {
    const query = this.query;
    if (query) {
      const changed = () => this.narrow.set(query.matches);
      query.addEventListener('change', changed);
      inject(DestroyRef).onDestroy(() => query.removeEventListener('change', changed));
    }
  }

  /** `owner` starts a stream: on a phone every other one stops first. */
  claim(owner: StreamOwner): void {
    if (this.narrow()) {
      // a Set may lose an entry while it is iterated: the stopped one releases itself
      for (const other of this.playing) {
        if (other !== owner) {
          other.stop();
        }
      }
    }
    this.playing.add(owner);
  }

  /** `owner` stopped its stream. */
  release(owner: StreamOwner): void {
    this.playing.delete(owner);
  }
}
