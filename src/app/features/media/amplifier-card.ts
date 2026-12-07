import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';

import { PollingResource } from '../../core/api/polling-resource';
import { LanguageStore } from '../../core/i18n/language-store';
import { Amplifier, MediaApi } from '../../data-access/media/media-api';
import { DisplayText, MessageKey } from '../../i18n/messages';
import { ApiErrorStrip } from '../../shared/api-error/api-error-strip';
import { DataFreshness } from '../../shared/data-freshness/data-freshness';
import { AmplifierView } from './amplifier-views';
import { MediaPower, PowerState } from './media-power';
import { describeAmplifierPowerError } from './power-labels';

const STATE_KEYS: Readonly<Record<PowerState, MessageKey>> = {
  on: 'amplifiers.state.on',
  off: 'amplifiers.state.off',
  unknown: 'amplifiers.state.unknown',
};

/**
 * An amplifier with power on the media page (HAS-580, media-service >= 0.13.0) - the Denon AV receiver of sanctum: its
 * state as the service read it from the receiver and its on and off (`MediaPower`). The state comes from
 * `GET /media/amplifiers`, held by `TelevisionCards` and given here, so the card tells the freshness and the failure of
 * that call. Without `amplifier` it is the card of the amplifiers before their first answer: a progress bar, or the
 * failure - the 404 of a media-service older than 0.13.0 - while the rest of the page works. A state left out is
 * "not known", never off.
 */
@Component({
  selector: 'app-amplifier-card',
  imports: [
    MatCardModule,
    MatIconModule,
    MatProgressBarModule,
    TranslocoDirective,
    ApiErrorStrip,
    DataFreshness,
    MediaPower,
  ],
  template: `
    <ng-container *transloco="let t">
      @let view = amplifier();
      <mat-card
        appearance="outlined"
        class="receiver card--domain"
        data-testid="amplifier-power"
        [attr.data-amplifier]="view?.id"
      >
        <mat-card-header>
          <div mat-card-avatar class="domain-badge"><mat-icon>speaker_group</mat-icon></div>
          <mat-card-title data-testid="amplifier-power-title">
            {{ view === undefined ? t('amplifiers.generic') : name() }}
          </mat-card-title>
          @if (!amplifiers().loading()) {
            <mat-card-subtitle>
              <app-data-freshness
                [lastUpdated]="amplifiers().lastUpdated()"
                [stale]="amplifiers().stale()"
              />
            </mat-card-subtitle>
          }
        </mat-card-header>

        <mat-card-content class="receiver__content">
          @if (view !== undefined) {
            <!-- the state in words and by its icon, never by the colour alone; not known is never off -->
            <div class="state" data-testid="amplifier-state" [attr.data-state]="view.state">
              <mat-icon class="state__icon" aria-hidden="true">{{ stateIcon() }}</mat-icon>
              <span class="state__word">{{ t(stateKey()) }}</span>
            </div>
            <app-api-error-strip [error]="amplifiers().error()" />
            <app-media-power
              class="receiver__power"
              [state]="view.state"
              [device]="name()"
              [command]="command"
              [readBack]="readBack"
              [describeWith]="describe"
            />
          } @else {
            @if (amplifiers().loading()) {
              <mat-progress-bar mode="indeterminate" [attr.aria-label]="t('amplifiers.loading')" />
            } @else if (amplifiers().error() === undefined) {
              <p class="note" data-testid="amplifiers-none">{{ t('amplifiers.none') }}</p>
            }
            <app-api-error-strip [error]="amplifiers().error()" />
          }
        </mat-card-content>
      </mat-card>
    </ng-container>
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
    }

    .receiver {
      --app-domain: var(--app-domain-household);
      height: 100%;
      box-sizing: border-box;
    }

    .receiver__content {
      display: flex;
      flex: 1;
      flex-direction: column;
      gap: 10px;
    }

    // the power at the bottom of the card, as the commands of the other cards of the page
    .receiver__power {
      margin-top: auto;
      padding-top: 12px;
    }

    .state {
      display: flex;
      align-items: center;
      gap: 10px;
      margin-top: 4px;
    }

    .state__icon {
      color: var(--mat-sys-on-surface-variant);
    }

    .state__word {
      font: var(--mat-sys-title-large);
      color: var(--mat-sys-on-surface);
    }

    .state[data-state='on'] {
      .state__icon,
      .state__word {
        color: var(--app-domain);
      }
    }

    .note {
      margin: 0;
      font: var(--mat-sys-body-small);
      color: var(--mat-sys-on-surface-variant);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AmplifierCard {
  /** This amplifier; `undefined` before the first answer of the amplifiers. */
  readonly amplifier = input<AmplifierView>();
  /** The call of the amplifiers, for the freshness, the failure and the read after a command. */
  readonly amplifiers = input.required<PollingResource<readonly Amplifier[] | null>>();

  private readonly api = inject(MediaApi);
  private readonly language = inject(LanguageStore).language;
  private readonly transloco = inject(TranslocoService);

  protected readonly describe = describeAmplifierPowerError;

  /** "Denon receiver" - in the language of the interface, which it follows. */
  protected readonly name = computed(() => {
    this.language();
    return this.transloco.translate('amplifiers.title', {
      vendor: this.vendorWord(this.amplifier()?.vendor),
    });
  });

  /** The vendor in the words of the interface, as it came when this version does not know it. */
  private vendorWord(vendor: DisplayText | undefined): string {
    if (vendor === undefined) {
      return '?';
    }
    return vendor.key === undefined ? vendor.literal : this.transloco.translate(vendor.key);
  }

  protected readonly stateKey = computed(
    (): MessageKey => STATE_KEYS[this.amplifier()?.state ?? 'unknown'],
  );

  protected readonly stateIcon = computed(() => {
    switch (this.amplifier()?.state) {
      case 'on':
        return 'speaker_group';
      case 'off':
        return 'power_off';
      default:
        return 'help';
    }
  });

  // the id is read when pressed: the card is one amplifier for life, its input set after the fields
  protected readonly command = (on: boolean, member: string) =>
    this.api.amplifierPower(this.amplifier()?.id ?? 0, on, member);
  protected readonly readBack = () => this.amplifiers().refresh();
}
