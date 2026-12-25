import {
  EnvironmentInjector,
  WritableSignal,
  createEnvironmentInjector,
  signal,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NEVER, Observable, Subject, of, throwError } from 'rxjs';

import { ApiError } from './api-error';
import { PollingResource, pollingResource } from './polling-resource';

describe('pollingResource', () => {
  let owner: EnvironmentInjector;
  let ownerDestroyed: boolean;

  beforeEach(() => {
    vi.useFakeTimers();
    setVisibility('visible');
    // stands for the component that owns the resource: destroying it must stop the polling
    owner = createEnvironmentInjector([], TestBed.inject(EnvironmentInjector));
    ownerDestroyed = false;
  });

  afterEach(() => {
    destroyOwner();
    // the files of the suite share one document: a tab left hidden stops the polling of the next file
    setVisibility('visible');
    vi.useRealTimers();
  });

  function destroyOwner(): void {
    if (!ownerDestroyed) {
      owner.destroy();
      ownerDestroyed = true;
    }
  }

  function create<T>(load: () => Observable<T>, intervalMs = 1_000): PollingResource<T> {
    return owner.runInContext(() => pollingResource(load, { intervalMs }));
  }

  it('loads at once and then at every interval', () => {
    const load = vi.fn(() => of('value'));

    const resource = create(load);
    vi.advanceTimersByTime(0);

    expect(load).toHaveBeenCalledTimes(1);
    expect(resource.value()).toBe('value');
    expect(resource.loading()).toBe(false);
    expect(resource.lastUpdated()).toBe(Date.now());

    vi.advanceTimersByTime(3_000);

    expect(load).toHaveBeenCalledTimes(4);
  });

  it('is loading until the first answer', () => {
    const answers = new Subject<string>();

    const resource = create(() => answers);
    vi.advanceTimersByTime(0);

    expect(resource.loading()).toBe(true);
    expect(resource.value()).toBeUndefined();

    answers.next('value');

    expect(resource.loading()).toBe(false);
  });

  it('keeps the last value when a later call fails, and reports the failure', () => {
    let fail = false;
    const resource = create(() => (fail ? throwError(() => new ApiError('server', 502)) : of(1)));
    vi.advanceTimersByTime(0);

    fail = true;
    vi.advanceTimersByTime(1_000);

    expect(resource.value()).toBe(1);
    expect(resource.error()?.status).toBe(502);
    expect(resource.stale()).toBe(true);

    fail = false;
    vi.advanceTimersByTime(1_000);

    expect(resource.error()).toBeUndefined();
    expect(resource.stale()).toBe(false);
  });

  it('stops loading when the first call fails', () => {
    const resource = create(() => throwError(() => new TypeError('not an api error')));
    vi.advanceTimersByTime(0);

    expect(resource.loading()).toBe(false);
    expect(resource.value()).toBeUndefined();
    expect(resource.error()?.kind).toBe('unexpected');
  });

  it('survives a failure: the next interval calls again', () => {
    const load = vi.fn(() => throwError(() => new ApiError('network', 0)));

    create(load);
    vi.advanceTimersByTime(2_000);

    expect(load).toHaveBeenCalledTimes(3);
  });

  it('survives a loader that throws before it returns its observable', () => {
    let broken = true;
    const resource = create<string>(() => {
      if (broken) {
        throw new TypeError('thrown while building the request');
      }
      return of('value');
    });
    vi.advanceTimersByTime(0);

    expect(resource.loading()).toBe(false);
    expect(resource.error()?.kind).toBe('unexpected');

    broken = false;
    vi.advanceTimersByTime(1_000);

    expect(resource.value()).toBe('value');
    expect(resource.error()).toBeUndefined();
  });

  it('does not start a call while the previous one is still running', () => {
    const load = vi.fn(() => NEVER);

    create(load);
    vi.advanceTimersByTime(5_000);

    expect(load).toHaveBeenCalledTimes(1);
  });

  it('makes no calls while the tab is hidden and calls at once when it is back', () => {
    const load = vi.fn(() => of('value'));
    create(load);
    vi.advanceTimersByTime(0);

    setVisibility('hidden');
    vi.advanceTimersByTime(10_000);

    expect(load).toHaveBeenCalledTimes(1);

    setVisibility('visible');
    vi.advanceTimersByTime(0);

    expect(load).toHaveBeenCalledTimes(2);
  });

  it('turns stale when the value was not refreshed for too long', () => {
    const resource = create(() => of('value'));
    vi.advanceTimersByTime(0);

    expect(resource.stale()).toBe(false);

    setVisibility('hidden');
    vi.advanceTimersByTime(60_000);

    expect(resource.stale()).toBe(true);
  });

  it('refresh calls now, restarts the interval and drops the answer on its way', () => {
    const first = new Subject<string>();
    const load = vi
      .fn<() => Observable<string>>()
      .mockReturnValueOnce(first)
      .mockReturnValue(of('fresh'));
    const resource = create(load);
    vi.advanceTimersByTime(0);

    resource.refresh();
    vi.advanceTimersByTime(0);
    first.next('late answer of the dropped call');

    expect(load).toHaveBeenCalledTimes(2);
    expect(resource.value()).toBe('fresh');

    vi.advanceTimersByTime(999);
    expect(load).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(1);
    expect(load).toHaveBeenCalledTimes(3);
  });

  it('tells whoever asked for a refresh when its call has answered', async () => {
    const answers = [new Subject<string>(), new Subject<string>(), new Subject<string>()];
    const load = vi.fn(() => answers[load.mock.calls.length - 1]);
    const resource = create(load);
    vi.advanceTimersByTime(0);
    let answered = false;

    void resource.refresh().then(() => (answered = true));
    vi.advanceTimersByTime(0);
    // the call the refresh dropped: its answer is nobody's
    answers[0].next('late answer of the dropped call');
    await Promise.resolve();

    expect(answered).toBe(false);

    answers[1].next('fresh');
    await Promise.resolve();

    expect(answered).toBe(true);
    expect(resource.value()).toBe('fresh');
  });

  it('tells it when the call failed, too', async () => {
    const load = vi
      .fn<() => Observable<string>>()
      .mockReturnValueOnce(of('value'))
      .mockReturnValue(throwError(() => new ApiError('server', 502)));
    const resource = create(load);
    vi.advanceTimersByTime(0);
    let answered = false;

    void resource.refresh().then(() => (answered = true));
    vi.advanceTimersByTime(0);
    await Promise.resolve();

    expect(answered).toBe(true);
    expect(resource.error()?.status).toBe(502);
  });

  // a caller that waits must not wait for ever
  it('lets go of whoever waits for a refresh when its owner is destroyed, and afterwards', async () => {
    const resource = create(() => NEVER);
    vi.advanceTimersByTime(0);
    const answered: string[] = [];

    void resource.refresh().then(() => answered.push('asked before'));
    destroyOwner();
    void resource.refresh().then(() => answered.push('asked after'));
    await Promise.resolve();

    expect(answered).toEqual(['asked before', 'asked after']);
  });

  it('stops polling when its owner is destroyed', () => {
    const load = vi.fn(() => of('value'));
    create(load);
    vi.advanceTimersByTime(0);

    destroyOwner();
    vi.advanceTimersByTime(10_000);

    expect(load).toHaveBeenCalledTimes(1);
  });

  // HAS-642: the chart of a room card asks only while the card is on the screen
  describe('while what it feeds is shown', () => {
    let shown: WritableSignal<boolean>;

    beforeEach(() => {
      shown = signal(false);
    });

    function createShown(load: () => Observable<string>): PollingResource<string> {
      const resource = owner.runInContext(() =>
        pollingResource(load, { intervalMs: 1_000, whileShown: shown }),
      );
      advance(0);
      return resource;
    }

    function advance(ms: number): void {
      TestBed.tick();
      vi.advanceTimersByTime(ms);
    }

    function show(value: boolean): void {
      shown.set(value);
      advance(0);
    }

    it('makes no call before it is shown, and polls from then on', () => {
      const load = vi.fn(() => of('value'));
      const resource = createShown(load);
      advance(5_000);
      expect(load).not.toHaveBeenCalled();
      expect(resource.loading()).toBe(true);

      show(true);
      expect(load).toHaveBeenCalledTimes(1);
      expect(resource.value()).toBe('value');

      advance(2_000);
      expect(load).toHaveBeenCalledTimes(3);
    });

    it('stops when it leaves the screen, the last value kept', () => {
      const load = vi.fn(() => of('value'));
      const resource = createShown(load);
      show(true);
      show(false);
      advance(10_000);

      expect(load).toHaveBeenCalledTimes(1);
      expect(resource.value()).toBe('value');
    });

    it('waits out the interval when it comes back to a fresh answer, and asks at once for an old one', () => {
      const load = vi.fn(() => of('value'));
      createShown(load);
      show(true);
      show(false);
      advance(400);

      show(true);
      expect(load).toHaveBeenCalledTimes(1);
      advance(599);
      expect(load).toHaveBeenCalledTimes(1);
      advance(1);
      expect(load).toHaveBeenCalledTimes(2);

      show(false);
      advance(3_000);
      show(true);
      expect(load).toHaveBeenCalledTimes(3);
    });

    it('waits no longer than an interval when the clock of the device was moved back', () => {
      const load = vi.fn(() => of('value'));
      createShown(load);
      show(true);
      show(false);
      vi.setSystemTime(Date.now() - 3_600_000);

      show(true);
      advance(1_000);
      expect(load).toHaveBeenCalledTimes(2);
    });

    it('asks at once when it comes back to a failure', () => {
      const load = vi.fn(() => throwError(() => new ApiError('server', 502)));
      createShown(load);
      show(true);
      show(false);
      show(true);

      expect(load).toHaveBeenCalledTimes(2);
    });

    it('carries out a refresh asked for off the screen once it is shown again', () => {
      const load = vi.fn(() => of('value'));
      const resource = createShown(load);
      show(true);
      show(false);
      void resource.refresh();
      advance(0);
      expect(load).toHaveBeenCalledTimes(1);

      show(true);
      expect(load).toHaveBeenCalledTimes(2);
    });

    it('stays silent in a hidden tab also while it is shown', () => {
      const load = vi.fn(() => of('value'));
      createShown(load);
      show(true);
      setVisibility('hidden');
      advance(5_000);

      expect(load).toHaveBeenCalledTimes(1);
    });
  });
});

function setVisibility(state: DocumentVisibilityState): void {
  Object.defineProperty(document, 'visibilityState', { value: state, configurable: true });
  document.dispatchEvent(new Event('visibilitychange'));
}
