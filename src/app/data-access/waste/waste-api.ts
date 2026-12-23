import { Injectable, Signal, inject, signal } from '@angular/core';
import { Observable, tap } from 'rxjs';

import { ApiClient } from '../../core/api/api-client';
import { ApiError, toApiError } from '../../core/api/api-error';
import { PollingResource, pollingResource } from '../../core/api/polling-resource';
import { ChangeOutcome, registryChanges } from '../../core/api/registry-changes';

/**
 * `WasteCollection` of `smart-home-sdk` 1.32.0 as `database-service` >= 0.31.0 answers it (HAS-624, HAS-625): one
 * collection day of the leaflet of the collection company. `date` is a day (`2027-01-11`); the marks are wall-clock
 * times of the house, and **a mark that was never set is left out** - so a day without `putOutAt` was not confirmed.
 * Nothing checks an answer, so the rest is optional: what is missing is not known.
 */
export interface WasteCollection {
  readonly date?: string;
  /** The texts of `WasteFraction` (`shared/waste/waste-labels.ts`). */
  readonly fractions?: readonly string[];
  /** When a member confirmed the waste is out, and who. */
  readonly putOutAt?: string;
  readonly putOutBy?: string;
}

/** A confirmation, or the undo of one. */
export type WasteChangeKind = 'putOut' | 'undo';

export interface WasteChange {
  readonly kind: WasteChangeKind;
  readonly date: string;
}

export interface FailedWasteChange extends WasteChange {
  readonly error: ApiError;
}

/**
 * The collection days, polled, with the writes of the dashboard. Nothing optimistic: after a write - carried out,
 * refused or not answered - the days are read again and only that answer moves the screen. One write at a time,
 * whichever it is; a press while one is on its way is ignored.
 */
export interface WasteCollectionsControl extends PollingResource<
  readonly WasteCollection[] | null
> {
  /** The write on its way, until the days have been read again. */
  readonly changing: Signal<WasteChange | undefined>;
  /**
   * The last write, if it failed; cleared by the next one, and for good by a read that finds the day as it was asked
   * for - a write without an answer may have been carried out, and what somebody changes later is no failure of it.
   */
  readonly failure: Signal<FailedWasteChange | undefined>;
  /** `member`, the one of the profile, says the waste of the day is out; the first confirmation stays. */
  putOut(date: string, member: string): void;
  /** Takes the confirmation of the day back. */
  undo(date: string): void;
  /** True while a correction of the schedule (`setDay`, `removeDay`) is on its way, until the days were read again. */
  readonly editing: Signal<boolean>;
  /**
   * A correction of the schedule, the administrator's (HAS-628): adds the day, or replaces the fractions of a stored
   * one, which keeps its marks. Resolves once the days were read again, never rejects; refused without a call while
   * another write is on its way.
   */
  setDay(date: string, fractions: readonly string[]): Promise<ChangeOutcome>;
  /** Takes the day out of the schedule; the same rules. */
  removeDay(date: string): Promise<ChangeOutcome>;
}

/** The recipients of the reminders, polled, and the way to change them (the administrator's, HAS-628). */
export interface WasteRecipientsControl extends PollingResource<readonly string[] | null> {
  /** True from the moment a change is sent until the list was read again. */
  readonly changing: Signal<boolean>;
  /**
   * Replaces the whole list - an empty one reminds nobody. The service refuses a member switched off, also one that
   * is on the stored list already.
   */
  replace(names: readonly string[]): Promise<ChangeOutcome>;
}

// a confirmation of somebody else takes the strip away on every other phone within a minute
const POLL_EVERY_MS = 60_000;
// the recipients change once in a year or so
const POLL_RECIPIENTS_EVERY_MS = 5 * 60_000;

/**
 * The waste collection schedule of the house (epic HAS-622), below the routed `/household` of `database-service`. An
 * older service answers the bare 404 of a path nobody serves, which the page and the tile show.
 */
@Injectable({ providedIn: 'root' })
export class WasteApi {
  private readonly api = inject(ApiClient);

  /**
   * The days `range()` names - `from` included, `to` not; read when a call is made, so it follows the calendar of an
   * application left open over the new year. Call in an injection context - `WasteStore` holds the one of the
   * application. A write on its way is not aborted with the caller.
   */
  watchCollections(
    range: () => { readonly from: string; readonly to: string },
  ): WasteCollectionsControl {
    const changing = signal<WasteChange | undefined>(undefined);
    const failure = signal<FailedWasteChange | undefined>(undefined);
    const collections = pollingResource(
      () =>
        this.api
          .get<readonly WasteCollection[] | null>('/household/waste/collections', { ...range() })
          .pipe(
            tap((days) =>
              failure.update((failed) =>
                failed !== undefined && isAsAsked(days, failed) ? undefined : failed,
              ),
            ),
          ),
      { intervalMs: POLL_EVERY_MS },
    );

    const corrections = registryChanges(collections);
    const correct = (write: Observable<unknown>): Promise<ChangeOutcome> =>
      changing() === undefined
        ? corrections.change([write])
        : Promise.resolve({ carriedOut: false });

    const run = (change: WasteChange, write: () => Observable<unknown>) => {
      if (changing() !== undefined || corrections.changing()) {
        return;
      }
      changing.set(change);
      failure.set(undefined);
      const readAgain = () => void collections.refresh().then(() => changing.set(undefined));
      write().subscribe({
        error: (failed: unknown) => {
          failure.set({ ...change, error: toApiError(failed) });
          readAgain();
        },
        complete: readAgain,
      });
    };

    return {
      ...collections,
      changing: changing.asReadonly(),
      failure: failure.asReadonly(),
      putOut: (date, member) =>
        run({ kind: 'putOut', date }, () =>
          this.api.put<unknown>(putOutPath(date), undefined, { member }),
        ),
      undo: (date) => run({ kind: 'undo', date }, () => this.api.delete<unknown>(putOutPath(date))),
      editing: corrections.changing,
      setDay: (date, fractions) => correct(this.api.put<unknown>(dayPath(date), { fractions })),
      removeDay: (date) => correct(this.api.delete<unknown>(dayPath(date))),
    };
  }

  /** The names of the members the reminders - and the strip of the shell - are for. Call in an injection context. */
  watchRecipients(): WasteRecipientsControl {
    const recipients = pollingResource(
      () => this.api.get<readonly string[] | null>(RECIPIENTS_PATH),
      { intervalMs: POLL_RECIPIENTS_EVERY_MS },
    );
    const { changing, change } = registryChanges(recipients);
    return {
      ...recipients,
      changing,
      replace: (names) => change([this.api.put<unknown>(RECIPIENTS_PATH, names)]),
    };
  }
}

/** Whether the answer has the day in the state the change asked for; a day it leaves out says nothing. */
function isAsAsked(days: unknown, change: WasteChange): boolean {
  const day = Array.isArray(days)
    ? (days as readonly WasteCollection[]).find((candidate) => candidate?.date === change.date)
    : undefined;
  return day !== undefined && (typeof day.putOutAt === 'string') === (change.kind === 'putOut');
}

const RECIPIENTS_PATH = '/household/waste/recipients';

function dayPath(date: string): string {
  return `/household/waste/collections/${encodeURIComponent(date)}`;
}

function putOutPath(date: string): string {
  return `${dayPath(date)}/put-out`;
}
