import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import {
  MAT_SLIDE_TOGGLE_DEFAULT_OPTIONS,
  MatSlideToggleModule,
} from '@angular/material/slide-toggle';
import { TranslocoDirective } from '@jsverse/transloco';

import { ApiError, toApiError } from '../../core/api/api-error';
import { PollingResource } from '../../core/api/polling-resource';
import { Automation, EnergyApi, SheddingState } from '../../data-access/energy/energy-api';
import { MessageKey } from '../../i18n/messages';
import { ApiErrorStrip } from '../../shared/api-error/api-error-strip';
import {
  CONFIRM_DIALOG_SIZE,
  ConfirmData,
  ConfirmDialog,
} from '../../shared/confirm-dialog/confirm-dialog';
import { DomainTile } from '../../shared/domain-tile/domain-tile';
import { HouseDateTimePipe } from '../../shared/house-date-time/house-date-time.pipe';
import { lightReadBack } from '../../shared/lights/light-read-back';
import { describeEnergyError } from './energy-errors';
import {
  countsOf,
  needsSheddingQuestion,
  plugsOf,
  sheddingOf,
  shownPlugs,
} from './energy-shedding';
import { PowerValue } from './power-value';

/** A write that did not end as asked, with what it was. */
interface Failure {
  readonly summary: MessageKey;
  readonly error: ApiError;
}

/**
 * The load shedding during an outage of the grid (HAS-527, epic HAS-520; energy-service >= 0.26.0): while the house runs
 * on the battery the service cuts the plugs of its list - the idle ones at once, the working ones once their device
 * finished - and switches them back on 10 minutes after the grid is back. The card says whether it lasts and until
 * when, every plug with its state while it does, and holds its switch (`loadShedding` of `GET /energy/automation`,
 * written alone by `PUT /energy/automation/shedding`). **Turning it off while it lasts asks first** in a window over the
 * page (the plugs come back on with the house still on the battery); anything else is sent at once. Without
 * `loadShedding` in the answer (a service before 0.25.0) the switch is not offered.
 *
 * **No optimistic state**: a write, then the load shedding and the automation read again at once and 2.5 s later.
 */
@Component({
  selector: 'app-energy-shedding-card',
  imports: [
    MatIconModule,
    MatSlideToggleModule,
    TranslocoDirective,
    ApiErrorStrip,
    DomainTile,
    HouseDateTimePipe,
    PowerValue,
  ],
  providers: [
    // the switch shows what the service stored, never a flip of its own
    { provide: MAT_SLIDE_TOGGLE_DEFAULT_OPTIONS, useValue: { disableToggleValue: true } },
  ],
  templateUrl: './energy-shedding-card.html',
  styleUrl: './energy-shedding-card.scss',
  preserveWhitespaces: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EnergySheddingCard {
  private readonly api = inject(EnergyApi);
  private readonly dialog = inject(MatDialog);

  /** The load shedding and its plugs, polled by the page - the banner at its top reads the same answer. */
  readonly shedding = input.required<PollingResource<SheddingState | null>>();
  /** The settings of the automation, polled by the control section - the switch is one of them. */
  readonly automation = input.required<PollingResource<Automation | null>>();

  protected readonly describe = describeEnergyError;

  protected readonly view = computed(() => sheddingOf(this.shedding().value()?.shedding));
  protected readonly plugs = computed(() => plugsOf(this.shedding().value()));
  protected readonly shown = computed(() => shownPlugs(this.view(), this.plugs()));
  protected readonly counts = computed(() => countsOf(this.plugs()));
  /** The names of the list in one sentence, while no plug needs a line of its own. */
  protected readonly names = computed(() =>
    (this.plugs() ?? []).map((plug) => plug.name).join(', '),
  );
  /** The switch as the service stored it; `undefined` while the answer does not say. */
  protected readonly switchOn = computed(() => {
    const stored = this.automation().value()?.loadShedding;
    return typeof stored === 'boolean' ? stored : undefined;
  });

  protected readonly busy = signal(false);
  protected readonly asking = signal(false);
  protected readonly failure = signal<Failure | undefined>(undefined);
  private questionDialog?: MatDialogRef<ConfirmDialog, boolean>;
  private destroyed = false;

  private readonly readBack = lightReadBack(async () => {
    await Promise.all([this.shedding().refresh(), this.automation().refresh()]);
  });

  constructor() {
    // a question with nothing left to ask goes for good: the load shedding is over, or the switch off already
    effect(() => {
      if (this.view().kind !== 'active' || this.switchOn() === false) {
        this.questionDialog?.close(false);
      }
    });
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      this.questionDialog?.close(false);
    });
  }

  /** The switch flipped: turning it off while the load shedding lasts asked about first, the rest sent at once. */
  protected toggle(): void {
    const on = this.switchOn();
    if (on === undefined || this.busy() || this.asking()) {
      return;
    }
    const enabled = !on;
    if (needsSheddingQuestion(this.view(), enabled)) {
      this.ask();
    } else {
      this.write(enabled);
    }
  }

  private ask(): void {
    this.asking.set(true);
    this.questionDialog = this.dialog.open<ConfirmDialog, ConfirmData, boolean>(ConfirmDialog, {
      ...CONFIRM_DIALOG_SIZE,
      data: {
        icon: 'power',
        title: 'energy.shedding.stop',
        question: 'energy.shedding.stopQuestion',
        confirm: 'energy.shedding.stop',
        cancel: 'energy.shedding.keep',
        testId: 'shedding-question',
      },
      autoFocus: 'first-tabbable',
      restoreFocus: true,
    });
    this.questionDialog.afterClosed().subscribe((answer) => {
      this.questionDialog = undefined;
      this.asking.set(false);
      if (answer === true && !this.destroyed) {
        this.write(false);
      }
    });
  }

  /** One write, then both read again whatever it came to - a write without an answer may have been carried out. */
  private write(enabled: boolean): void {
    if (this.busy()) {
      return;
    }
    this.busy.set(true);
    this.failure.set(undefined);
    const after = (failed?: Failure) =>
      void this.readBack()
        .catch(() => undefined)
        .then(() => {
          this.busy.set(false);
          this.failure.set(failed);
        });
    this.api.saveShedding(enabled).subscribe({
      error: (error: unknown) => {
        const failed = toApiError(error);
        after({
          summary:
            failed.kind === 'network' ? 'energy.shedding.noAnswer' : 'energy.shedding.saveFailed',
          error: failed,
        });
      },
      complete: () => after(),
    });
  }
}
