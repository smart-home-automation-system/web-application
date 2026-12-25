import { DOCUMENT } from '@angular/common';
import { DestroyRef, Signal, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import {
  EMPTY,
  Observable,
  Subject,
  catchError,
  defer,
  distinctUntilChanged,
  exhaustMap,
  fromEvent,
  map,
  of,
  startWith,
  switchMap,
  timer,
} from 'rxjs';

import { Ticker } from '../time/ticker';
import { ApiError, toApiError } from './api-error';

export interface PollingOptions {
  /** Pause between two calls. */
  readonly intervalMs: number;
  /** Age after which the value counts as stale; 2.5 intervals by default. */
  readonly staleAfterMs?: number;
  /**
   * Whether what the resource feeds is on the screen (HAS-642: the chart of a room card). While it says no there is
   * no call - a refresh asked for then is made once it says yes again; the last value stays. Coming back asks at once
   * only when there is something to ask: nothing answered yet, a failure, a refresh waiting, or an answer older than
   * the interval. Left out, the visible tab alone decides.
   */
  readonly whileShown?: Signal<boolean>;
}

/** A backend resource kept fresh by polling, as signals. */
export interface PollingResource<T> {
  /** The last value received; kept when a later call fails. */
  readonly value: Signal<T | undefined>;
  /** The failure of the last call; cleared by the next success. */
  readonly error: Signal<ApiError | undefined>;
  /** Epoch milliseconds of the last successful call. */
  readonly lastUpdated: Signal<number | undefined>;
  /** True until the first call has answered, one way or the other. */
  readonly loading: Signal<boolean>;
  /** True when the value on screen can no longer be trusted: too old, or the last call failed. */
  readonly stale: Signal<boolean>;
  /**
   * Calls now and restarts the interval; an answer still on its way is dropped. Resolves once
   * that call has answered, one way or the other - in a hidden tab, which makes no calls, when
   * the tab is looked at again, and at once when the owner of the resource is gone.
   */
  refresh(): Promise<void>;
}

/**
 * Polls `load` for as long as the caller lives and the tab is visible. A hidden tab makes no
 * calls; coming back triggers one at once. A slow answer delays the next call instead of
 * overlapping with it.
 *
 * Must be called in an injection context (a field initialiser or constructor): the polling
 * stops with the component or service that created it.
 *
 * This is the one place that knows the transport - a move to server-sent events replaces this
 * function and nothing that uses it.
 */
export function pollingResource<T>(
  load: () => Observable<T>,
  options: PollingOptions,
): PollingResource<T> {
  const document = inject(DOCUMENT);
  const ticker = inject(Ticker);
  const destroyRef = inject(DestroyRef);
  const staleAfterMs = options.staleAfterMs ?? options.intervalMs * 2.5;

  const value = signal<T | undefined>(undefined);
  const error = signal<ApiError | undefined>(undefined);
  const lastUpdated = signal<number | undefined>(undefined);
  const loading = signal(true);
  const refreshRequests = new Subject<void>();
  // whoever asked for a refresh and waits for its answer
  let awaitingAnswer: (() => void)[] = [];

  const visible$ = fromEvent(document, 'visibilitychange').pipe(
    startWith(undefined),
    map(() => document.visibilityState !== 'hidden'),
    distinctUntilChanged(),
  );

  type Outcome = { ok: true; value: T } | { ok: false; error: ApiError };

  // one attempt; a failure becomes a value, so it never ends the polling
  // - not even when the loader throws before it returns its observable, hence defer
  const attempt = () =>
    defer(load).pipe(
      map((loaded): Outcome => ({ ok: true, value: loaded })),
      catchError((failure: unknown) => of<Outcome>({ ok: false, error: toApiError(failure) })),
    );
  // every refresh request restarts the interval, dropping the call that is on its way
  const whileVisible$ = refreshRequests.pipe(
    startWith(undefined),
    switchMap(() => timer(0, options.intervalMs).pipe(exhaustMap(attempt))),
  );

  /**
   * How long the answer on screen still holds: scrolling back to it is no reason for a call. Never more than an
   * interval, also when the clock of the device was moved back since.
   */
  const restMs = () => {
    const updated = lastUpdated();
    return updated === undefined || error() !== undefined || awaitingAnswer.length > 0
      ? 0
      : Math.min(options.intervalMs, Math.max(0, updated + options.intervalMs - Date.now()));
  };
  const whileShown$ = refreshRequests.pipe(
    map(() => 0),
    // read when it is subscribed to: at the moment the view comes back
    (requests) => defer(() => requests.pipe(startWith(restMs()))),
    switchMap((delay) => timer(delay, options.intervalMs).pipe(exhaustMap(attempt))),
  );
  const asking$ =
    options.whileShown === undefined
      ? whileVisible$
      : toObservable(options.whileShown).pipe(switchMap((shown) => (shown ? whileShown$ : EMPTY)));

  visible$
    .pipe(
      // the interval lives inside this switchMap, so hiding the tab really stops it
      switchMap((visible) => (visible ? asking$ : EMPTY)),
      takeUntilDestroyed(destroyRef),
    )
    .subscribe((outcome) => {
      if (outcome.ok) {
        value.set(outcome.value);
        error.set(undefined);
        lastUpdated.set(Date.now());
      } else {
        error.set(outcome.error);
      }
      loading.set(false);
      // a refresh drops the call on its way, so this answer is that of the call it asked for
      const answered = awaitingAnswer;
      awaitingAnswer = [];
      answered.forEach((resolve) => resolve());
    });

  // nobody is left to answer: whoever waits is let go instead of waiting for ever
  let ended = false;
  destroyRef.onDestroy(() => {
    ended = true;
    awaitingAnswer.forEach((resolve) => resolve());
    awaitingAnswer = [];
  });

  const stale = computed(() => {
    if (error() !== undefined) {
      return true;
    }
    const updated = lastUpdated();
    return updated !== undefined && ticker.now() - updated > staleAfterMs;
  });

  return {
    value: value.asReadonly(),
    error: error.asReadonly(),
    lastUpdated: lastUpdated.asReadonly(),
    loading: loading.asReadonly(),
    stale,
    refresh: () =>
      new Promise<void>((resolve) => {
        if (ended) {
          resolve();
          return;
        }
        awaitingAnswer.push(resolve);
        refreshRequests.next();
      }),
  };
}
