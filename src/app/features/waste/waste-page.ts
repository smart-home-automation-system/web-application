import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';

import { APP_CONFIG } from '../../core/config/app-config';
import { LanguageStore } from '../../core/i18n/language-store';
import { ProfileStore } from '../../core/profile/profile-store';
import {
  formatHouseDateTime,
  houseDateTimeAt,
  houseDay,
  parseHouseDateTime,
} from '../../core/time/house-date-time';
import { Ticker } from '../../core/time/ticker';
import { WasteStore } from '../../data-access/waste/waste-store';
import { ApiErrorStrip } from '../../shared/api-error/api-error-strip';
import { ChangeFailure, changeFailureOf } from '../../shared/api-error/change-failure';
import {
  CONFIRM_DIALOG_SIZE,
  ConfirmData,
  ConfirmDialog,
} from '../../shared/confirm-dialog/confirm-dialog';
import { DisplayTextPipe } from '../../shared/display-text/display-text.pipe';
import { HouseDateTimePipe } from '../../shared/house-date-time/house-date-time.pipe';
import { Source, SourcesStrip } from '../../shared/sources-strip/sources-strip';
import { WasteFractions } from '../../shared/waste/waste-fractions';
import { describeWasteError } from '../../shared/waste/waste-labels';
import {
  WasteDay,
  daysLeftText,
  failureOfDay,
  inPutOutWindow,
  pastDays,
  toWasteDays,
  upcomingDays,
} from '../../shared/waste/waste-views';
import { WASTE_DIALOG_SIZE, WasteDayDialog, WasteDayDialogData } from './waste-day-dialog';
import { WasteRecipientsCard } from './waste-recipients-card';

/** How many days each card shows at first, and adds with every "Show more". */
const PAGE = 5;

const WEEKDAY: Intl.DateTimeFormatOptions = { weekday: 'long' };
const DAY_AND_MONTH: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long' };
const LONG_DATE: Intl.DateTimeFormatOptions = { weekday: 'long', day: 'numeric', month: 'long' };
const CONFIRMED_AT: Intl.DateTimeFormatOptions = {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
};

/**
 * The waste collections of the house (HAS-627), for every member: the days to come with their fractions and the days
 * left, and the past ones of this year greyed out, with who confirmed the waste was out. The one thing a member presses
 * here is "Undo" - a confirmation taken back while the strip of the shell could still ask, until 07:00 of the collection
 * day. The days are the resource of the whole application (`WasteStore`), told once in the strip of sources.
 *
 * The administrator also corrects the schedule (HAS-628): a day added, its fractions changed, a day removed - of the
 * days to come only, a collection gone by is history - and chooses the recipients of the reminders. This page decides
 * who is offered that; the service answers every caller alike.
 */
@Component({
  selector: 'app-waste-page',
  imports: [
    MatButtonModule,
    MatCardModule,
    MatIconModule,
    NgTemplateOutlet,
    RouterLink,
    TranslocoDirective,
    ApiErrorStrip,
    DisplayTextPipe,
    HouseDateTimePipe,
    SourcesStrip,
    WasteFractions,
    WasteRecipientsCard,
  ],
  templateUrl: './waste-page.html',
  styleUrl: './waste-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WastePage {
  private readonly zone = inject(APP_CONFIG).houseTimeZone;
  private readonly ticker = inject(Ticker);
  private readonly locale = inject(LanguageStore).locale;
  private readonly profile = inject(ProfileStore).profile;
  private readonly dialog = inject(MatDialog);
  private readonly store = inject(WasteStore);
  private readonly collections = this.store.collections;

  protected readonly isAdmin = computed(() => this.profile()?.role === 'admin');
  protected readonly sources = computed((): readonly Source[] => [
    { id: 'collections', label: 'waste.source', resource: this.collections },
    // the list is shown to the administrator alone, and so is a failure of its call
    ...(this.isAdmin()
      ? [
          {
            id: 'recipients',
            label: 'waste.recipients.source',
            resource: this.store.recipients,
          } as const,
        ]
      : []),
  ]);
  protected readonly describeError = describeWasteError;
  protected readonly WEEKDAY = WEEKDAY;
  protected readonly DAY_AND_MONTH = DAY_AND_MONTH;
  protected readonly CONFIRMED_AT = CONFIRMED_AT;

  protected readonly today = computed(() => houseDay(this.ticker.now(), this.zone));
  protected readonly year = computed(() => this.today().slice(0, 4));
  /** Every day of the answer; `undefined` while there is none, or one that is no list. */
  protected readonly days = computed(() => toWasteDays(this.collections.value()));
  /** An answer came and holds no list - told apart from an empty schedule. */
  protected readonly unreadable = computed(
    () => this.collections.value() !== undefined && this.days() === undefined,
  );

  private readonly upcomingCount = signal(PAGE);
  private readonly pastCount = signal(PAGE);
  protected readonly upcoming = computed(() => upcomingDays(this.days() ?? [], this.today()));
  protected readonly past = computed(() =>
    pastDays(this.days() ?? [], this.today()).filter((day) => day.date.startsWith(this.year())),
  );
  protected readonly shownUpcoming = computed(() => this.upcoming().slice(0, this.upcomingCount()));
  protected readonly shownPast = computed(() => this.past().slice(0, this.pastCount()));

  protected showMoreUpcoming(): void {
    this.upcomingCount.update((shown) => shown + PAGE);
  }

  protected showMorePast(): void {
    this.pastCount.update((shown) => shown + PAGE);
  }

  protected daysLeft(day: WasteDay) {
    return daysLeftText(day.date, this.today());
  }

  protected canUndo(day: WasteDay): boolean {
    return (
      day.putOut !== undefined &&
      inPutOutWindow(day.date, houseDateTimeAt(this.ticker.now(), this.zone))
    );
  }

  /** How the last undo of this day failed, in words; the strip tells a failed confirmation itself. */
  protected undoFailure(day: WasteDay) {
    const failure = this.collections.failure();
    return failure?.kind === 'undo' ? failureOfDay(failure, day) : undefined;
  }

  protected undo(day: WasteDay): void {
    this.collections.undo(day.date);
  }

  // ---- HAS-628: the corrections of the administrator ----

  /** A write of the schedule on its way: they go one at a time. */
  protected readonly busy = computed(
    () => this.collections.editing() || this.collections.changing() !== undefined,
  );
  private readonly removal = signal<{ date: string; failure: ChangeFailure } | undefined>(
    undefined,
  );

  /** The window of a new day, or of the fractions of this one. */
  protected openDay(day?: WasteDay): void {
    this.removal.set(undefined);
    this.dialog.open<WasteDayDialog, WasteDayDialogData>(WasteDayDialog, {
      ...WASTE_DIALOG_SIZE,
      data: {
        collections: this.collections,
        days: this.days,
        today: this.today(),
        ...(day === undefined ? {} : { day }),
      },
    });
  }

  protected askRemoval(day: WasteDay): void {
    const parsed = parseHouseDateTime(`${day.date}T00:00`);
    this.dialog
      .open<ConfirmDialog, ConfirmData, boolean>(ConfirmDialog, {
        ...CONFIRM_DIALOG_SIZE,
        data: {
          icon: 'delete',
          title: 'waste.admin.removeTitle',
          question: 'waste.admin.removeQuestion',
          params: {
            date: parsed ? formatHouseDateTime(parsed, this.locale(), LONG_DATE) : day.date,
          },
          confirm: 'waste.admin.remove',
          cancel: 'waste.admin.removeKeep',
          testId: 'waste-remove-question',
        },
      })
      .afterClosed()
      .subscribe((confirmed) => {
        if (confirmed === true) {
          void this.remove(day.date);
        }
      });
  }

  /** How the last removal of this day failed; gone with the day. */
  protected removalFailure(day: WasteDay): ChangeFailure | undefined {
    const removal = this.removal();
    return removal?.date === day.date ? removal.failure : undefined;
  }

  private async remove(date: string): Promise<void> {
    this.removal.set(undefined);
    const { failure } = await this.collections.removeDay(date);
    // a day somebody else took out before is removed too
    if (failure !== undefined && !failure.hasCode('NOT_FOUND_WASTE_COLLECTION')) {
      this.removal.set({
        date,
        failure: changeFailureOf(failure, 'waste.admin.removeFailed', 'waste.admin.removeNoAnswer'),
      });
    }
  }
}
