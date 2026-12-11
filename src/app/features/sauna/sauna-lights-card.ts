import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { TranslocoDirective } from '@jsverse/transloco';

import { DeviceCommands } from '../../core/api/device-commands';
import { isRecord } from '../../core/util/is-record';
import { Light, LightApi, RoomTurnAnswer } from '../../data-access/light/light-api';
import { MessageKey } from '../../i18n/messages';
import { ApiErrorStrip } from '../../shared/api-error/api-error-strip';
import { DataFreshness } from '../../shared/data-freshness/data-freshness';
import { DisplayTextPipe } from '../../shared/display-text/display-text.pipe';
import { describeLightError, lightFailureOf } from '../../shared/lights/light-errors';
import { cssColorOf } from '../../shared/lights/light-labels';
import { lightReadBack } from '../../shared/lights/light-read-back';

/** The room of the sauna in the registry, whose lights the card shows. */
export const SAUNA_ROOM = 'sauna';

type LedState = 'on' | 'off' | 'unknown';

const STATE_KEYS: Readonly<Record<LedState, MessageKey>> = {
  on: 'sauna.lights.on',
  off: 'sauna.lights.off',
  unknown: 'sauna.lights.unknown',
};

/** A light of the sauna as the card shows it. */
export interface LedView {
  readonly id: number | undefined;
  readonly name: string;
  readonly state: LedState;
  /** The colour the light reported, only while it is on; `undefined` for a light without one. */
  readonly color?: string;
  readonly rgb?: string;
}

/** `on` only when the service says so, `off` only when it says that. */
function ledStateOf(on: unknown): LedState {
  if (on === true) {
    return 'on';
  }
  return on === false ? 'off' : 'unknown';
}

/**
 * The lights of the room of the sauna as rows: `on` only when the service says so, `off` only when it says that - a
 * light it has not heard of is "not known", never off; the colour only while the light is on.
 */
export function toLedViews(lights: unknown): readonly LedView[] | undefined {
  if (!Array.isArray(lights)) {
    return undefined;
  }
  return (lights as readonly unknown[]).flatMap((entry): LedView[] => {
    if (!isRecord(entry)) {
      return [];
    }
    const light = entry as Light;
    const state = ledStateOf(light.on);
    const color = state === 'on' ? cssColorOf(light.color?.rgb) : undefined;
    return [
      {
        id: typeof light.id === 'number' ? light.id : undefined,
        name: typeof light.name === 'string' && light.name !== '' ? light.name : '–',
        state,
        color,
        rgb: color === undefined ? undefined : light.color!.rgb!.join(', '),
      },
    ];
  });
}

/**
 * The LEDs of the sauna (HAS-599): the lights of the room `sauna` from `GET /light/rooms/sauna` - the cabin (127) and
 * the vestibule (128), as light-service names them - each with its state and, while it is on, a swatch of the colour
 * it reported. A card of its own: another call than the sauna, so its freshness and its failure are its own.
 *
 * **Two columns** (owner, 2026-12-10, on the preview): the lights on the left, each with on / off - a bar of the global
 * `.segments`, the state the service reports pressed (neither while not known); "Turn both off" on the right, in the
 * bottom right corner (`POST /light/rooms/sauna?turn=off`), shown only once the lights are known. **Sent at once, with
 * no question** - the owner's exception for the lights. Nothing optimistic: every command is followed by the two reads
 * of the lights (`lightReadBack`), and only they move the card. The colour and the brightness stay on the lights page.
 */
@Component({
  selector: 'app-sauna-lights-card',
  imports: [
    MatCardModule,
    MatIconModule,
    MatProgressBarModule,
    TranslocoDirective,
    ApiErrorStrip,
    DataFreshness,
    DisplayTextPipe,
  ],
  template: `
    <ng-container *transloco="let t">
      <mat-card appearance="outlined" class="sauna-card card--domain" data-testid="sauna-lights">
        <mat-card-header>
          <div mat-card-avatar class="domain-badge"><mat-icon>palette</mat-icon></div>
          <mat-card-title>{{ t('sauna.lights.title') }}</mat-card-title>
          <mat-card-subtitle>
            @if (!room.loading()) {
              <app-data-freshness [lastUpdated]="room.lastUpdated()" [stale]="room.stale()" />
            }
          </mat-card-subtitle>
        </mat-card-header>

        <mat-card-content class="lights">
          @if (room.loading()) {
            <mat-progress-bar mode="indeterminate" [attr.aria-label]="t('sauna.lights.loading')" />
          } @else {
            @let rows = leds();
            @if (rows === undefined) {
              <p class="note" data-testid="sauna-lights-unknown">
                {{ t('sauna.lights.notKnown') }}
              </p>
            } @else if (rows.length === 0) {
              <p class="note" data-testid="sauna-lights-none">{{ t('sauna.lights.none') }}</p>
            } @else {
              <div class="lights__columns">
                <ul class="leds">
                  @for (led of rows; track led.id ?? $index) {
                    <li class="led" data-testid="sauna-led" [attr.data-state]="led.state">
                      <span
                        class="led__swatch"
                        [class.led__swatch--none]="led.color === undefined"
                        [style.--led-color]="led.color"
                        aria-hidden="true"
                      ></span>
                      <span class="led__text">
                        <span class="led__name">{{ led.name }}</span>
                        <span class="led__state">
                          {{ t(stateKeys[led.state]) }}
                          @if (led.rgb; as rgb) {
                            <span class="visually-hidden">{{
                              t('sauna.lights.color', { rgb })
                            }}</span>
                          }
                        </span>
                      </span>
                      @if (led.id !== undefined) {
                        @let id = led.id;
                        <span class="segments led__bar">
                          <button
                            class="segment"
                            type="button"
                            data-testid="sauna-led-on"
                            [class.segment--on]="led.state === 'on'"
                            [attr.aria-pressed]="led.state === 'on'"
                            [disabled]="busy(id)"
                            (click)="turn(id, true)"
                          >
                            <mat-icon class="segment__icon" aria-hidden="true">lightbulb</mat-icon
                            >&ngsp;{{ t('sauna.lights.turnOn') }}
                            <span class="visually-hidden">{{ led.name }}</span>
                          </button>
                          <button
                            class="segment"
                            type="button"
                            data-testid="sauna-led-off"
                            [class.segment--on]="led.state === 'off'"
                            [attr.aria-pressed]="led.state === 'off'"
                            [disabled]="busy(id)"
                            (click)="turn(id, false)"
                          >
                            <mat-icon class="segment__icon" aria-hidden="true">light_off</mat-icon
                            >&ngsp;{{ t('sauna.lights.turnOff') }}
                            <span class="visually-hidden">{{ led.name }}</span>
                          </button>
                        </span>
                        @if (commands.stateOf(id); as state) {
                          @if (state.error) {
                            <span
                              class="led__failure"
                              role="alert"
                              data-testid="sauna-led-failure"
                              >{{ lightFailureOf(state) | displayText }}</span
                            >
                          }
                        }
                      }
                    </li>
                  }
                </ul>

                <!-- the room at once, in the bottom right corner of the card (owner, 2026-12-10) -->
                <div class="commands lights__room">
                  @if (roomState(); as state) {
                    @if (state.error) {
                      <span
                        class="led__failure"
                        role="alert"
                        data-testid="sauna-lights-room-failure"
                        >{{ lightFailureOf(state) | displayText }}</span
                      >
                    } @else if (!state.sending && skipped(); as names) {
                      <span
                        class="led__failure"
                        role="alert"
                        data-testid="sauna-lights-room-failure"
                        ><!-- the names of light-service beside the words, never inside a translation -->{{
                          t('sauna.lights.skipped')
                        }}
                        {{ names }}</span
                      >
                    }
                  }
                  <span class="segments">
                    <button
                      class="segment"
                      type="button"
                      data-testid="sauna-lights-off"
                      [disabled]="roomBusy() || lightSending()"
                      (click)="allOff()"
                    >
                      <mat-icon class="segment__icon" aria-hidden="true">light_off</mat-icon
                      >&ngsp;{{ t('sauna.lights.allOff') }}
                    </button>
                  </span>
                </div>
              </div>
            }
          }
          <!-- only while there is one: an empty strip is a flex item, and its gap lifted the commands off the corner -->
          @if (room.error(); as failed) {
            <app-api-error-strip [error]="failed" [describeWith]="describeError" />
          }
        </mat-card-content>
      </mat-card>
    </ng-container>
  `,
  styleUrl: './sauna-card.scss',
  styles: `
    .lights {
      container-type: inline-size;
    }

    // the lights on the left, "Turn both off" on the right in the bottom right corner; one column on a narrow card
    .lights__columns {
      flex: 1 1 auto;
      display: grid;
      grid-template-columns: minmax(0, 1fr) max-content;
      gap: 16px 24px;
      align-items: stretch;
    }

    @container (max-width: 480px) {
      .lights__columns {
        grid-template-columns: minmax(0, 1fr);
      }
    }

    .lights__room {
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      justify-content: flex-end;
      gap: 8px;
    }

    // the lights at the top of their column, however tall the card stretches
    .leds {
      display: grid;
      align-content: start;
      gap: 12px;
      margin: 0;
      padding: 0;
      list-style: none;
    }

    .led {
      display: grid;
      grid-template-columns: 36px minmax(0, 1fr) max-content;
      align-items: center;
      gap: 4px 12px;
      font: var(--mat-sys-body-medium);
      color: var(--mat-sys-on-surface);
    }

    .led__text {
      display: grid;
      min-width: 0;
    }

    .led__name {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    // the colour the LEDs show, as a lamp: a round patch with a glow of its own colour
    .led__swatch {
      width: 36px;
      height: 36px;
      border-radius: 50%;
      border: 1px solid var(--app-glass-edge);
      background-color: var(--led-color);
      box-shadow: 0 0 16px 2px var(--led-color);
    }

    // off or not known: an empty ring - no colour is shown for a light that does not shine
    .led__swatch--none {
      background: transparent;
      border-style: dashed;
      border-color: var(--mat-sys-outline);
      box-shadow: none;
    }

    .led__state {
      font: var(--mat-sys-body-small);
      color: var(--mat-sys-on-surface-variant);
      white-space: nowrap;
    }

    .led__failure {
      grid-column: 2 / -1;
      font: var(--mat-sys-body-small);
      color: var(--mat-sys-error);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
  preserveWhitespaces: true,
})
export class SaunaLightsCard {
  private readonly api = inject(LightApi);
  protected readonly room = this.api.watchRoom(() => SAUNA_ROOM);
  protected readonly stateKeys = STATE_KEYS;
  protected readonly describeError = describeLightError;
  protected readonly lightFailureOf = lightFailureOf;

  protected readonly commands = new DeviceCommands<number>();
  protected readonly roomCommands = new DeviceCommands<string, RoomTurnAnswer | null>();
  private readonly refresh = lightReadBack(() => this.room.refresh());

  protected readonly leds = computed(() => {
    const answer = this.room.value();
    return isRecord(answer) ? toLedViews(answer['lights']) : undefined;
  });

  protected readonly roomState = computed(() => this.roomCommands.stateOf(SAUNA_ROOM));
  protected readonly roomBusy = computed(() => this.roomState()?.sending === true);
  protected readonly lightSending = computed(() =>
    (this.leds() ?? []).some(
      (led) => led.id !== undefined && this.commands.stateOf(led.id)?.sending,
    ),
  );
  /** The lights the room command could not switch off, by name - `undefined` when it switched every one. */
  protected readonly skipped = computed(() => {
    const failed = this.roomState()?.answer?.failed ?? [];
    return failed.length === 0
      ? undefined
      : failed.map((light) => light.name ?? `${light.id ?? '?'}`).join(', ');
  });

  protected busy(id: number): boolean {
    return this.commands.stateOf(id)?.sending === true || this.roomBusy();
  }

  protected turn(id: number, on: boolean): void {
    this.commands.send(id, this.api.turn(id, on), this.refresh);
  }

  protected allOff(): void {
    this.roomCommands.send(SAUNA_ROOM, this.api.roomTurn(SAUNA_ROOM, false), this.refresh);
  }
}
