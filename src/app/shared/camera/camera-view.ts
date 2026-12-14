import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { TranslocoDirective } from '@jsverse/transloco';

import { Ticker } from '../../core/time/ticker';
import { MessageKey } from '../../i18n/messages';
import { LocalDateTimePipe } from '../local-date-time/local-date-time.pipe';
import { CAMERA_PLACES, CameraPlace, CameraQuality } from './camera-places';
import { CameraStreams, StreamOwner } from './camera-streams';
import { CAMERA_TRANSPORT, CameraFrame } from './camera-transport';
import { LiveSession } from './mse-player';

/** A frame is read again this often while the picture is seen and no stream plays. */
export const FRAME_EVERY_MS = 10_000;
/** A frame not read within this is a failure - the relay answers a silent camera with a 503 within 3.6 s. */
export const FRAME_TIMEOUT_MS = 8_000;
/** A frame older than this is taken away: it would be read as the driveway now. */
export const FRAME_STALE_MS = 30_000;
/** A stream that does not move within this did not start - the first segment comes within 4.1 s on a sub stream. */
export const LIVE_START_MS = 12_000;
/** A playing stream whose picture stood still this long broke off. */
export const LIVE_STALL_MS = 10_000;
const STALL_CHECK_MS = 2_000;

/** The clock time of a frame, by the clock of the page. */
const FRAME_TIME: Intl.DateTimeFormatOptions = {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
};

type LiveState = 'off' | 'starting' | 'playing';
type LiveProblem = 'start' | 'broke';

interface ShownFrame extends CameraFrame {
  /** When it arrived, by the clock of the page - the relay takes it when it is asked for. */
  readonly at: number;
}

/**
 * The picture of one camera (HAS-611, shared - the gate page and the Sauna page, HAS-600): its still frame at once, read
 * again every 10 s with the time it was taken; on a tap its live stream, muted and inline. **The stream lives only
 * while it is watched**: it stops when the picture leaves the screen, the tab goes to the background or the view is
 * destroyed, and on a phone when another camera starts (`CameraStreams`). **Missing is never a picture**: a frame
 * that fails or a stream that does not move within its bound is told in words with the time of the last frame - no
 * endless spinner - and a frame older than `FRAME_STALE_MS` is taken away.
 */
@Component({
  selector: 'app-camera-view',
  imports: [
    MatButtonModule,
    MatIconModule,
    MatProgressSpinnerModule,
    TranslocoDirective,
    LocalDateTimePipe,
  ],
  template: `
    <ng-container *transloco="let t">
      <div
        class="camera"
        data-testid="camera-picture"
        [attr.data-place]="place()"
        [attr.data-live]="live()"
        [style.aspect-ratio]="ratio()"
      >
        @if (shownFrame(); as shown) {
          <img class="camera__frame" data-testid="camera-frame" alt="" [src]="shown.src" />
        }
        <video
          #video
          class="camera__video"
          data-testid="camera-video"
          playsinline
          disablepictureinpicture
          [muted]="true"
          [class.camera__video--shown]="live() === 'playing'"
        ></video>

        @if (off(); as words) {
          <p class="camera__missing camera__missing--off" data-testid="camera-off" role="status">
            <mat-icon aria-hidden="true">power_off</mat-icon>
            <span class="camera__missing-what">{{ t(words) }}</span>
          </p>
        } @else {
          <button
            type="button"
            class="camera__tap"
            data-testid="camera-tap"
            [attr.aria-label]="
              live() === 'off'
                ? t('camera.play', { name: t(name()) })
                : t('camera.stop', { name: t(name()) })
            "
            (click)="toggle()"
          >
            @switch (live()) {
              @case ('off') {
                <span class="camera__round" aria-hidden="true"
                  ><mat-icon>play_arrow</mat-icon></span
                >
              }
              @case ('starting') {
                <span class="camera__round" aria-hidden="true">
                  <mat-progress-spinner mode="indeterminate" diameter="28" />
                </span>
              }
              @case ('playing') {
                <span class="camera__live" data-testid="camera-live">
                  <span class="camera__dot" aria-hidden="true"></span>{{ t('camera.live') }}
                </span>
                <span class="camera__stop" aria-hidden="true"><mat-icon>stop</mat-icon></span>
              }
            }
          </button>

          @if (problem(); as words) {
            <p class="camera__missing" data-testid="camera-missing" role="status">
              <mat-icon aria-hidden="true">videocam_off</mat-icon>
              <span class="camera__missing-what">{{ t(words) }}</span>
              <span class="camera__missing-when">
                @if (frame(); as last) {
                  {{ t('camera.lastFrame') }}&ngsp;{{ last.at | localDateTime: FRAME_TIME }}
                } @else {
                  {{ t('camera.noFrameYet') }}
                }
              </span>
            </p>
          }
        }
      </div>

      <div class="camera__caption">
        <span class="camera__time" data-testid="camera-time">
          @if (live() === 'playing') {
            {{ t('camera.liveNow') }}
          } @else if (shownFrame(); as shown) {
            {{ t('camera.frameAt') }}&ngsp;{{ shown.at | localDateTime: FRAME_TIME }}
          } @else if (!problem() && !off()) {
            {{ t('camera.reading') }}
          }
        </span>
        @if (enlargeable() && !off()) {
          <button
            matIconButton
            type="button"
            data-testid="camera-enlarge"
            [attr.aria-label]="t('camera.enlarge', { name: t(name()) })"
            (click)="enlarged()"
          >
            <mat-icon>open_in_full</mat-icon>
          </button>
        }
      </div>
    </ng-container>
  `,
  styleUrl: './camera-view.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CameraView {
  /** The camera, by its place. */
  readonly place = input.required<CameraPlace>();
  /** The stream a tap plays. */
  readonly quality = input<CameraQuality>('sub');
  /**
   * Plays the stream by itself while the picture is seen (the cards of a desktop - owner, 2026-12-13 - and the enlarged
   * window): after the first frame, again whenever the picture comes back into view, and once more after a failure
   * when its words have stood for FRAME_STALE_MS. A tap that stops it holds it until the picture leaves the screen.
   */
  readonly autoplay = input(false);
  /**
   * The camera is known to be without power (HAS-600: the sauna camera while the preheat plug that feeds it is off) -
   * a normal state, not a failure: no frame is read and no stream plays, these words stand calmly in place of the
   * picture. `undefined`: the camera is read as usual (its power on, or not known).
   */
  readonly off = input<MessageKey | undefined>(undefined);
  /** Offers "enlarge" beside the time; the owner opens the window. */
  readonly enlargeable = input(false);
  /** "Enlarge" was pressed - the stream of this view has already stopped. */
  readonly enlarge = output<void>();

  protected readonly FRAME_TIME = FRAME_TIME;

  private readonly transport = inject(CAMERA_TRANSPORT);
  private readonly streams = inject(CameraStreams);
  private readonly now = inject(Ticker).now;
  private readonly document = inject(DOCUMENT);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly video = viewChild.required<ElementRef<HTMLVideoElement>>('video');

  protected readonly name = computed(() => CAMERA_PLACES[this.place()].name);
  protected readonly ratio = computed(() => CAMERA_PLACES[this.place()].ratio);

  protected readonly frame = signal<ShownFrame | undefined>(undefined);
  private readonly frameFailed = signal(false);
  protected readonly live = signal<LiveState>('off');
  private readonly liveProblem = signal<
    { readonly what: LiveProblem; readonly at: number } | undefined
  >(undefined);
  private readonly inView = signal(true);
  private readonly pageShown = signal(!this.document.hidden);
  private readonly visible = computed(() => this.inView() && this.pageShown());
  private readonly rendered = signal(false);
  /** Stopped by a tap or for the enlarged window: no autoplay until the picture is seen anew or `resume()`. */
  private readonly held = signal(false);
  private readonly failedRecently = computed(() => {
    const failed = this.liveProblem();
    return failed !== undefined && this.now() - failed.at <= FRAME_STALE_MS;
  });

  /** When the last stream ended: no frame is read while one plays, so a frame is not old for the time it played. */
  private readonly liveEndedAt = signal(0);

  /** The last frame while it is fresh enough to be read as the place now. */
  protected readonly shownFrame = computed(() => {
    const frame = this.frame();
    return frame && this.now() - Math.max(frame.at, this.liveEndedAt()) <= FRAME_STALE_MS
      ? frame
      : undefined;
  });

  /** What is missing, in words - nothing while a stream plays. */
  protected readonly problem = computed(() => {
    if (this.live() !== 'off') {
      return undefined;
    }
    // a stream that failed is told until the next tap, at most as long as a frame stays
    switch (this.failedRecently() ? this.liveProblem()?.what : undefined) {
      case 'start':
        return 'camera.liveFailed' as const;
      case 'broke':
        return 'camera.liveBroke' as const;
      default:
        return this.frameFailed() || (this.frame() && !this.shownFrame())
          ? ('camera.noPicture' as const)
          : undefined;
    }
  });

  private session: LiveSession | undefined;
  private startTimer: ReturnType<typeof setTimeout> | undefined;
  private stallTimer: ReturnType<typeof setInterval> | undefined;
  private readonly owner: StreamOwner = { stop: () => this.stop() };

  constructor() {
    const destroyRef = inject(DestroyRef);

    // a camera without power: a playing stream ends, the last frame goes (it would be read as the place now)
    effect(() => {
      if (this.off() !== undefined) {
        untracked(() => {
          this.stop();
          this.liveProblem.set(undefined);
          this.frameFailed.set(false);
          this.frame()?.release();
          this.frame.set(undefined);
        });
      }
    });

    // the frames: read while the picture is seen, the camera has power and no stream plays, at once and every
    // FRAME_EVERY_MS
    effect((onCleanup) => {
      if (!this.visible() || this.off() !== undefined || this.live() !== 'off') {
        return;
      }
      const place = this.place();
      let timer: ReturnType<typeof setTimeout> | undefined;
      let controller: AbortController | undefined;
      let ended = false;
      const read = async () => {
        controller = new AbortController();
        const limit = setTimeout(() => controller?.abort(), FRAME_TIMEOUT_MS);
        try {
          const next = await this.transport.frame(place, controller.signal);
          clearTimeout(limit);
          if (ended) {
            next.release();
            return;
          }
          this.frame()?.release();
          this.frame.set({ ...next, at: Date.now() });
          this.frameFailed.set(false);
        } catch {
          clearTimeout(limit);
          if (!ended) {
            this.frameFailed.set(true);
          }
        }
        if (!ended) {
          timer = setTimeout(() => void read(), FRAME_EVERY_MS);
        }
      };
      untracked(() => void read());
      onCleanup(() => {
        ended = true;
        clearTimeout(timer);
        controller?.abort();
      });
    });

    // the stream lives only while it is watched; seen anew, it may play by itself again
    effect(() => {
      if (!this.visible()) {
        untracked(() => {
          this.stop();
          this.held.set(false);
        });
      }
    });

    // autoplay: only while the frames come - a camera that gives no frame is told in words, not tried as a stream - so
    // the picture under the connecting stream is never an empty box
    effect(() => {
      if (
        this.autoplay() &&
        this.off() === undefined &&
        this.rendered() &&
        this.visible() &&
        this.live() === 'off' &&
        !this.held() &&
        !this.failedRecently() &&
        this.shownFrame() !== undefined &&
        !this.frameFailed()
      ) {
        untracked(() => this.play());
      }
    });

    const onVisibility = () => this.pageShown.set(!this.document.hidden);
    this.document.addEventListener('visibilitychange', onVisibility);

    afterNextRender(() => {
      const view = this.document.defaultView;
      if (view && 'IntersectionObserver' in view) {
        const observer = new view.IntersectionObserver((entries) => {
          const last = entries.at(-1);
          if (last) {
            this.inView.set(last.isIntersecting);
          }
        });
        observer.observe(this.host.nativeElement);
        destroyRef.onDestroy(() => observer.disconnect());
      }
      this.rendered.set(true);
    });

    destroyRef.onDestroy(() => {
      this.document.removeEventListener('visibilitychange', onVisibility);
      this.stop();
      this.frame()?.release();
    });
  }

  protected toggle(): void {
    if (this.live() === 'off') {
      this.held.set(false);
      this.play();
    } else {
      this.held.set(true);
      this.stop();
    }
  }

  protected enlarged(): void {
    this.held.set(true);
    this.stop();
    this.enlarge.emit();
  }

  /** The enlarged window closed: an autoplaying picture plays again. */
  resume(): void {
    this.held.set(false);
  }

  /** Starts the stream; on a phone every other one stops. */
  play(): void {
    if (this.live() !== 'off' || this.off() !== undefined) {
      return;
    }
    this.liveProblem.set(undefined);
    this.live.set('starting');
    this.streams.claim(this.owner);
    const video = this.video().nativeElement;
    this.session = this.transport.live(this.place(), this.quality(), video, {
      playing: () => {
        clearTimeout(this.startTimer);
        this.live.set('playing');
        this.watchStall(video);
      },
      failed: () => this.fail(this.live() === 'playing' ? 'broke' : 'start'),
    });
    this.startTimer = setTimeout(() => this.fail('start'), LIVE_START_MS);
  }

  /** Ends the stream, if one plays - the relay sees its WebSocket close. */
  stop(): void {
    clearTimeout(this.startTimer);
    clearInterval(this.stallTimer);
    this.session?.stop();
    this.session = undefined;
    this.streams.release(this.owner);
    if (this.live() !== 'off') {
      this.liveEndedAt.set(Date.now());
      this.live.set('off');
    }
  }

  private fail(problem: LiveProblem): void {
    if (this.live() === 'off') {
      return;
    }
    this.stop();
    this.liveProblem.set({ what: problem, at: Date.now() });
  }

  /** A picture that stands still for LIVE_STALL_MS broke off: a frozen picture is not the place now. */
  private watchStall(video: HTMLVideoElement): void {
    let position = video.currentTime;
    let movedAt = Date.now();
    this.stallTimer = setInterval(() => {
      if (video.currentTime !== position) {
        position = video.currentTime;
        movedAt = Date.now();
      } else if (Date.now() - movedAt >= LIVE_STALL_MS) {
        this.fail('broke');
      }
    }, STALL_CHECK_MS);
  }
}
