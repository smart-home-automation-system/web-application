import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { inView } from './in-view';

@Component({ template: '', changeDetection: ChangeDetectionStrategy.OnPush })
class Seen {
  readonly now = inView();
}

describe('inView', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('follows the observer of its element, and lets go of it with the component', async () => {
    let tell: (entries: { isIntersecting: boolean }[]) => void = () => undefined;
    const observe = vi.fn();
    const disconnect = vi.fn();
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        readonly observe = observe;
        readonly disconnect = disconnect;
        constructor(callback: typeof tell) {
          tell = callback;
        }
      },
    );
    const fixture = TestBed.createComponent(Seen);
    await fixture.whenStable();

    expect(observe).toHaveBeenCalledWith(fixture.nativeElement);
    expect(fixture.componentInstance.now()).toBe(false);

    tell([{ isIntersecting: true }]);
    expect(fixture.componentInstance.now()).toBe(true);

    // several changes at once: the last one holds
    tell([{ isIntersecting: true }, { isIntersecting: false }]);
    expect(fixture.componentInstance.now()).toBe(false);

    fixture.destroy();
    expect(disconnect).toHaveBeenCalled();
  });

  it('has everything on the screen in a browser that cannot tell', async () => {
    const fixture = TestBed.createComponent(Seen);
    await fixture.whenStable();

    expect(fixture.componentInstance.now()).toBe(true);
  });
});
