import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslocoDirective } from '@jsverse/transloco';
import { Observable } from 'rxjs';

import { ApiError } from '../../core/api/api-error';
import { DeviceCommands } from '../../core/api/device-commands';
import { ProfileStore } from '../../core/profile/profile-store';
import { Ticker } from '../../core/time/ticker';
import { DisplayText, MessageKey } from '../../i18n/messages';
import { ApiErrorStrip } from '../../shared/api-error/api-error-strip';

/** The power state a card reads: what the service did not say is `unknown` - never off. */
export type PowerState = 'on' | 'off' | 'unknown';

/** The one key of the commands of a device. */
const POWER = 'power';

/** The refusals after which the device may have switched all the same - the service did not hear its answer in time. */
const MAYBE_CARRIED_OUT = ['TELEVISION_TIMEOUT', 'AMPLIFIER_TIMEOUT'];

/**
 * How long "sent" is told after a command was taken: the state of the device is read, the word only says the command
 * went out - left there it would read as news days later (the rule of the unlock of the amplifier). The shared clock
 * ticks every 5 s, so it goes within 65 s. A failure stays until the next command.
 */
export const POWER_SENT_SHOWN_MS = 60_000;

/**
 * The power of a device of the media page (HAS-580): on and off as one bar of the global `.segments` - the look of the
 * on and off of a light - the state the service reports pressed (`aria-pressed`), neither while it is not known. **No
 * question before a press** (a command as frequent and as reversible as a light), sent at once with the member of the
 * profile, once; one command at a time (`DeviceCommands`), then the device is read again (`readBack`) - only that
 * answer moves the bar, the answer of the `POST` is never used. Under the bar the outcome: "sent" for a minute (with
 * `sentKey` - a television shows its new state only with the next reading of the service), a failure in the words of
 * `describeWith` until the next command - a command without an answer may have been carried out. Its place is reserved,
 * so the card keeps its height.
 */
@Component({
  selector: 'app-media-power',
  imports: [MatIconModule, TranslocoDirective, ApiErrorStrip],
  template: `
    <ng-container *transloco="let t">
      <div class="power" data-testid="media-power">
        <span class="segments">
          <button
            class="segment"
            type="button"
            data-testid="power-on"
            [class.segment--on]="state() === 'on'"
            [attr.aria-pressed]="state() === 'on'"
            [disabled]="busy()"
            (click)="turn(true)"
          >
            <mat-icon class="segment__icon" aria-hidden="true">power_settings_new</mat-icon>&ngsp;{{
              t('power.on')
            }}
            <span class="visually-hidden">{{ device() }}</span>
          </button>
          <button
            class="segment"
            type="button"
            data-testid="power-off"
            [class.segment--on]="state() === 'off'"
            [attr.aria-pressed]="state() === 'off'"
            [disabled]="busy()"
            (click)="turn(false)"
          >
            <mat-icon class="segment__icon" aria-hidden="true">power_off</mat-icon>&ngsp;{{
              t('power.off')
            }}
            <span class="visually-hidden">{{ device() }}</span>
          </button>
        </span>
        <div
          class="power__outcome"
          [class.power__outcome--reserved]="reserveOutcome()"
          aria-live="polite"
        >
          @if (sending()) {
            <p class="power__note" data-testid="power-sending">{{ t('power.sending') }}</p>
          } @else if (sent()) {
            <p class="power__note" data-testid="power-sent">{{ t(sentKey()) }}</p>
          }
          <app-api-error-strip
            data-testid="power-failure"
            [error]="failure()"
            [describeWith]="describeWith()"
          />
        </div>
      </div>
    </ng-container>
  `,
  styles: `
    :host {
      display: block;
    }

    .power {
      display: grid;
      justify-items: center;
      gap: 6px;
    }

    // the frame of the bar is an outline, painted after its buttons and never cut by its own overflow: on a card that
    // puts the bar at a fraction of a pixel (the card of the Denon), the border of .segments lost its bottom edge under
    // the background of the pressed button, and a frame of ::after lost its top edge to the clip of the overflow
    .segments {
      border: 0;
      outline: 1px solid var(--mat-sys-outline);
      outline-offset: -1px;
    }

    // the outcome under the bar has its place from the start - two lines of a note, or a short failure
    .power__outcome {
      justify-self: stretch;
    }

    .power__outcome--reserved {
      min-height: 40px;
    }

    .power__note {
      margin: 0;
      text-align: center;
      font: var(--mat-sys-body-small);
      color: var(--mat-sys-on-surface-variant);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MediaPower {
  /** The power the service reports. */
  readonly state = input.required<PowerState>();
  /** The name of the device, for a screen reader beside the word of a button. */
  readonly device = input.required<string>();
  /** The command: the `POST` of on or off with the member who pressed. */
  readonly command = input.required<(on: boolean, member: string) => Observable<void>>();
  /** Reads the device again; resolves when that call has answered. */
  readonly readBack = input.required<() => Promise<void>>();
  /** The words of a failed command. */
  readonly describeWith = input.required<(error: ApiError) => DisplayText>();
  /** What a command taken says - a television: its state comes with the next reading. */
  readonly sentKey = input<MessageKey>('power.sent');
  /** Keeps the place of the outcome under the bar, so the card keeps its height (the media page); the preheat of the sauna does not (owner, 2026-12-11). */
  readonly reserveOutcome = input(true);
  /**
   * Asked before a command is sent, resolving `true` to send it; none (the media page) sends at once, in the press
   * itself. The preheat of the sauna asks before an on (HAS-599). The bar is disabled while it is asked.
   */
  readonly confirm = input<((on: boolean) => Promise<boolean>) | undefined>(undefined);

  private readonly profile = inject(ProfileStore).profile;
  private readonly now = inject(Ticker).now;
  private readonly commands = new DeviceCommands<string>();

  private readonly member = computed(() => this.profile()?.name);
  private readonly last = computed(() => this.commands.stateOf(POWER));
  protected readonly sending = computed(() => this.last()?.sending === true);
  private readonly asking = signal(false);
  protected readonly busy = computed(
    () => this.member() === undefined || this.sending() || this.asking(),
  );
  protected readonly sent = computed(() => {
    const last = this.last();
    return (
      last?.sent === true && last.at !== undefined && this.now() - last.at < POWER_SENT_SHOWN_MS
    );
  });
  // the state the last press asked for
  private readonly asked = signal<PowerState | undefined>(undefined);

  /**
   * The failure of the last command - until the next one, except a command that may have been carried out (no answer,
   * a timeout of the device): its notice goes once the device reads as asked (the rule of the heating switch).
   */
  protected readonly failure = computed(() => {
    const error = this.last()?.error;
    const maybe =
      error !== undefined &&
      (error.kind === 'network' || MAYBE_CARRIED_OUT.some((code) => error.hasCode(code)));
    return maybe && this.state() === this.asked() ? undefined : error;
  });

  protected turn(on: boolean): void {
    const member = this.member();
    if (member === undefined || this.sending() || this.asking()) {
      return;
    }
    const confirm = this.confirm();
    if (confirm === undefined) {
      this.send(on, member);
      return;
    }
    this.asking.set(true);
    void confirm(on)
      .catch(() => false)
      .then((confirmed) => {
        this.asking.set(false);
        // a press asked for one member is never sent for another the profile changed to meanwhile
        if (confirmed && this.member() === member && !this.sending()) {
          this.send(on, member);
        }
      });
  }

  private send(on: boolean, member: string): void {
    this.asked.set(on ? 'on' : 'off');
    this.commands.send(POWER, this.command()(on, member), this.readBack());
  }
}
