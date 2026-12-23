import {
  ChangeDetectionStrategy,
  Component,
  Signal,
  computed,
  inject,
  signal,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDatepickerInputEvent, MatDatepickerModule } from '@angular/material/datepicker';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { TranslocoDirective } from '@jsverse/transloco';

import { calendarDate, dayOfCalendar, provideCalendar } from '../../core/i18n/calendar';
import { WasteCollectionsControl } from '../../data-access/waste/waste-api';
import { ApiErrorStrip } from '../../shared/api-error/api-error-strip';
import { ChangeFailure, changeFailureOf } from '../../shared/api-error/change-failure';
import { DisplayTextPipe } from '../../shared/display-text/display-text.pipe';
import { HouseDateTimePipe } from '../../shared/house-date-time/house-date-time.pipe';
import { WASTE_FRACTIONS, describeWasteError, fractionText } from '../../shared/waste/waste-labels';
import { WasteDay } from '../../shared/waste/waste-views';

/** What the window is opened with: the schedule, its days followed while it is open, and the day to change. */
export interface WasteDayDialogData {
  readonly collections: WasteCollectionsControl;
  readonly days: Signal<readonly WasteDay[] | undefined>;
  /** `houseDay` of the house when the window opens: a collection gone by is not corrected. */
  readonly today: string;
  /** The day whose fractions are changed; left out for a new one. */
  readonly day?: WasteDay;
}

/** The size of both windows of the waste administration. */
export const WASTE_DIALOG_SIZE = {
  width: 'min(440px, calc(100vw - 32px))',
  maxWidth: '100vw',
  maxHeight: 'calc(100dvh - 48px)',
} as const;

/**
 * A collection day added to the schedule, or the fractions of one changed (HAS-628, the administrator's) - a single
 * correction; the year is imported from the leaflet. The date of a stored day is not changed here: it is what the day
 * is addressed by. Only a change carried out closes the window; a failure stays in it, with what was chosen.
 */
@Component({
  selector: 'app-waste-day-dialog',
  imports: [
    MatButtonModule,
    MatCheckboxModule,
    MatDatepickerModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    TranslocoDirective,
    ApiErrorStrip,
    DisplayTextPipe,
    HouseDateTimePipe,
  ],
  // the calendar and its texts come with this window, not with the first page of the application
  providers: [provideCalendar()],
  template: `
    <ng-container *transloco="let t">
      <h2 mat-dialog-title>
        {{ t(data.day ? 'waste.admin.changeTitle' : 'waste.admin.addTitle') }}
      </h2>
      <mat-dialog-content class="content" data-testid="waste-day-form">
        @if (data.day; as day) {
          <p class="date">{{ day.date + 'T00:00' | houseDateTime: LONG_DATE }}</p>
        } @else {
          <!-- chosen on the calendar, never typed: the control reads typed digits the American way -->
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>{{ t('waste.admin.date') }}</mat-label>
            <input
              matInput
              readonly
              [matDatepicker]="picker"
              [min]="calendarMin"
              [max]="calendarMax"
              [value]="calendarOf(date())"
              (dateChange)="picked($event)"
              (click)="picker.open()"
              data-testid="waste-day-date"
            />
            <mat-datepicker-toggle matIconSuffix [for]="picker" />
            <mat-datepicker #picker />
            @if (date(); as chosen) {
              <!-- the leaflet names the weekday with the day: a slip of the finger shows here -->
              <mat-hint>{{ chosen + 'T00:00' | houseDateTime: WEEKDAY }}</mat-hint>
            }
          </mat-form-field>
        }

        <fieldset class="fractions">
          <legend>{{ t('waste.admin.fractions') }}</legend>
          @for (fraction of offered; track fraction) {
            <mat-checkbox
              [checked]="chosen().includes(fraction)"
              [disabled]="busy()"
              [attr.data-fraction]="fraction"
              (change)="choose(fraction, $event.checked)"
              >{{ textOf(fraction) | displayText }}</mat-checkbox
            >
          }
        </fieldset>

        @if (problems().length > 0) {
          <ul class="problems" role="alert" data-testid="waste-day-problems">
            @for (problem of problems(); track problem) {
              <li>{{ t(problem) }}</li>
            }
          </ul>
        }
        @if (failure(); as failed) {
          <app-api-error-strip
            data-testid="waste-day-failure"
            [error]="failed.error"
            [summary]="t(failed.summary)"
            [describeWith]="describe"
          />
        }
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button matButton type="button" mat-dialog-close data-testid="waste-day-cancel">
          {{ t('waste.admin.cancel') }}
        </button>
        <button
          matButton="filled"
          type="button"
          data-testid="waste-day-save"
          [disabled]="busy()"
          (click)="save()"
        >
          {{ t('waste.admin.save') }}
        </button>
      </mat-dialog-actions>
    </ng-container>
  `,
  styleUrl: './waste-dialog.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WasteDayDialog {
  protected readonly data = inject<WasteDayDialogData>(MAT_DIALOG_DATA);
  private readonly window = inject<MatDialogRef<WasteDayDialog>>(MatDialogRef);

  protected readonly LONG_DATE: Intl.DateTimeFormatOptions = {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  };
  protected readonly WEEKDAY: Intl.DateTimeFormatOptions = { weekday: 'long' };
  protected readonly describe = describeWasteError;
  protected readonly textOf = fractionText;

  // the days the page reads: a day further away would be stored and never shown
  protected readonly calendarMin = calendarDate(this.data.today);
  protected readonly calendarMax = calendarDate(`${Number(this.data.today.slice(0, 4)) + 1}-12-31`);

  /** Every fraction this version knows, and one of the day it does not: an edit must not drop it. */
  protected readonly offered: readonly string[] = [
    ...new Set<string>([...WASTE_FRACTIONS, ...(this.data.day?.fractions ?? [])]),
  ];
  protected readonly date = signal(this.data.day?.date ?? '');
  protected readonly chosen = signal<readonly string[]>(this.data.day?.fractions ?? []);
  protected readonly failure = signal<ChangeFailure | undefined>(undefined);
  /** After a save that failed what is stored is not known for certain: the next one is sent whatever the list says. */
  private attemptFailed = false;
  /** What is missing is told once a save was tried; a day already in the schedule at once. */
  private readonly tried = signal(false);

  /** Any write of the schedule: they go one at a time. */
  protected readonly busy = computed(
    () => this.data.collections.editing() || this.data.collections.changing() !== undefined,
  );

  private readonly missing = computed(() => [
    ...(this.date() === '' ? (['waste.admin.noDate'] as const) : []),
    ...(this.chosen().length === 0 ? (['waste.admin.noFraction'] as const) : []),
  ]);
  private readonly taken = computed(
    () => this.data.day === undefined && this.stored(this.date()) !== undefined,
  );
  protected readonly problems = computed(() => [
    // the day of a save carried out is in the schedule a moment before the window goes
    ...(this.taken() && !this.busy() ? (['waste.admin.taken'] as const) : []),
    ...(this.tried() ? this.missing() : []),
  ]);

  protected calendarOf(day: string): Date | null {
    return day === '' ? null : calendarDate(day);
  }

  protected picked(event: MatDatepickerInputEvent<Date>): void {
    this.date.set(event.value ? dayOfCalendar(event.value) : '');
  }

  protected choose(fraction: string, checked: boolean): void {
    const wanted = new Set(this.chosen());
    if (checked) {
      wanted.add(fraction);
    } else {
      wanted.delete(fraction);
    }
    this.chosen.set(this.offered.filter((one) => wanted.has(one)));
  }

  protected async save(): Promise<void> {
    this.tried.set(true);
    if (this.busy() || this.taken() || this.missing().length > 0) {
      return;
    }
    // a form nothing was changed in makes no call
    if (this.data.day !== undefined && !this.attemptFailed && this.isStoredAsChosen()) {
      this.window.close();
      return;
    }
    this.failure.set(undefined);
    const outcome = await this.data.collections.setDay(this.date(), this.chosen());
    // without an answer it may have been carried out: then the schedule read since has the day as chosen
    if (outcome.carriedOut || (outcome.failure?.kind === 'network' && this.isStoredAsChosen())) {
      this.window.close();
    } else if (outcome.failure) {
      this.attemptFailed = true;
      this.failure.set(
        changeFailureOf(outcome.failure, 'waste.admin.saveFailed', 'waste.admin.saveNoAnswer'),
      );
    }
  }

  private stored(date: string): WasteDay | undefined {
    return this.data.days()?.find((day) => day.date === date);
  }

  private isStoredAsChosen(): boolean {
    const fractions = this.stored(this.date())?.fractions ?? [];
    return (
      fractions.length === this.chosen().length &&
      fractions.every((fraction) => this.chosen().includes(fraction))
    );
  }
}
