import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';

import { PollingResource } from '../../core/api/polling-resource';
import { APP_CONFIG } from '../../core/config/app-config';
import { LanguageStore } from '../../core/i18n/language-store';
import { HistoryPreset } from '../../core/time/history-range';
import { dayAwareFormat, houseDay } from '../../core/time/house-date-time';
import { Ticker } from '../../core/time/ticker';
import { MediaApi, Television } from '../../data-access/media/media-api';
import { MessageKey } from '../../i18n/messages';
import { ApiErrorStrip } from '../../shared/api-error/api-error-strip';
import { DataFreshness } from '../../shared/data-freshness/data-freshness';
import { DisplayTextPipe } from '../../shared/display-text/display-text.pipe';
import { HistoryFrame } from '../../shared/history-chart/history-frame';
import { historyPeriod, shownHistory } from '../../shared/history-chart/history-period';
import { HouseAgePipe } from '../../shared/house-age/house-age.pipe';
import { HouseDateTimePipe } from '../../shared/house-date-time/house-date-time.pipe';
import { describeTelevisionError } from './television-labels';
import {
  SessionRow,
  TelevisionState,
  TelevisionView,
  durationText,
  televisionName,
  toSessionRows,
} from './television-views';

/** How many sessions are shown at first, and added by every "Show more". */
const PAGE = 5;

/** The periods of the history of the televisions: their sessions and their chart. */
export const TELEVISION_PRESETS: readonly HistoryPreset[] = ['week', 'month'];

const START: Intl.DateTimeFormatOptions = {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
};

const STATE_KEYS: Readonly<Record<TelevisionState, MessageKey>> = {
  on: 'television.state.on',
  off: 'television.state.off',
  unknown: 'television.state.unknown',
};

const TIME: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit' };

/**
 * A television on the media page (HAS-536, media-service >= 0.10.0), named by its vendor alone - the room is the strip
 * of its row (owner, the preview): its state and since when, the time it was on today, and its sessions of 7 or 30 days, the newest five
 * first. The hours per day of the televisions are a card of their own (`TelevisionDaysCard` - owner, the preview of
 * HAS-536: the chart apart from the history).
 *
 * Two calls: the state comes from `GET /media/televisions`, **one call for every card** that the page holds and gives
 * here with this television - so each card tells the freshness and the failure of that call, as the tank and the
 * circulation of the hot water do (a card has to be true read by itself); the sessions are the card's own resource
 * (`MediaApi.watchTelevisionSessions`), told by its history frame. A state the service leaves out is "not known",
 * never off.
 *
 * **What a later task adds to a television goes between the state and the sessions**, as projected content - its on and
 * off (`MediaPower`, HAS-580). The rule of the treadmill became a card of its own beside the chart of the LG
 * (`TreadmillRule`, owner, the preview of HAS-539).
 */
@Component({
  selector: 'app-television-card',
  imports: [
    MatButtonModule,
    MatCardModule,
    MatIconModule,
    TranslocoDirective,
    ApiErrorStrip,
    DataFreshness,
    DisplayTextPipe,
    HistoryFrame,
    HouseAgePipe,
    HouseDateTimePipe,
  ],
  templateUrl: './television-card.html',
  styleUrl: './television-card.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  preserveWhitespaces: true,
})
export class TelevisionCard {
  /** This television as the card shows it - from the one call of the page. */
  readonly television = input.required<TelevisionView>();
  /** That call, for its freshness and its failure. */
  readonly televisions = input.required<PollingResource<readonly Television[] | null>>();

  private readonly zone = inject(APP_CONFIG).houseTimeZone;
  private readonly ticker = inject(Ticker);
  private readonly language = inject(LanguageStore).language;
  private readonly transloco = inject(TranslocoService);

  protected readonly describe = describeTelevisionError;
  protected readonly durationText = durationText;
  protected readonly presets = TELEVISION_PRESETS;
  protected readonly start = START;

  protected readonly period = historyPeriod('week');
  // the id is read when the call is made: the input is set after the fields, the card is one television for life
  protected readonly sessionsResource = inject(MediaApi).watchTelevisionSessions(
    () => this.television().id,
    () => this.period.range(),
  );
  protected readonly shown = shownHistory(this.sessionsResource, this.period);

  private readonly today = computed(() => houseDay(this.ticker.now(), this.zone));

  /** "since 21:40" today, with the date on another day - a television off since yesterday is not "since 23:10". */
  protected readonly sinceFormat = computed(() => {
    const since = this.television().since;
    return since === undefined ? TIME : dayAwareFormat(since, this.today());
  });

  /** "LG television" - in the language of the interface, which it follows. */
  protected readonly name = computed(() => {
    this.language();
    return televisionName(this.television(), (key, params) =>
      this.transloco.translate(key, params),
    );
  });

  protected readonly stateKey = computed((): MessageKey => STATE_KEYS[this.television().state]);

  protected readonly stateIcon = computed(() => {
    switch (this.television().state) {
      case 'on':
        return 'tv';
      case 'off':
        return 'tv_off';
      default:
        return 'help';
    }
  });

  /** `undefined` for an answer without its list: not known - not "none". */
  protected readonly sessions = computed(() => toSessionRows(this.shown.answer(), this.zone));

  /** The newest five, five more with every "Show more"; back to five with another period. */
  private readonly count = linkedSignal({ source: this.period.preset, computation: () => PAGE });
  protected readonly visible = computed(() => (this.sessions() ?? []).slice(0, this.count()));

  protected showMore(): void {
    this.count.update((shown) => shown + PAGE);
  }

  /** The end of a session: the time alone on the day it started, with the date on a later one. */
  protected endFormat(row: SessionRow): Intl.DateTimeFormatOptions {
    return row.endedAt?.slice(0, 10) === row.startedAt.slice(0, 10) ? TIME : START;
  }
}
