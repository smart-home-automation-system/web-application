import { DOCUMENT } from '@angular/common';
import { DestroyRef, ElementRef, Signal, afterNextRender, inject, signal } from '@angular/core';

/**
 * Whether the element of the component that calls it is on the screen - inside every frame that scrolls around it, the
 * content of the shell included. `false` until the first render has been looked at; a browser that cannot tell
 * (no `IntersectionObserver`) has everything on the screen. Call in an injection context.
 */
export function inView(): Signal<boolean> {
  const document = inject(DOCUMENT);
  const destroyRef = inject(DestroyRef);
  const host = inject<ElementRef<HTMLElement>>(ElementRef);
  const seen = signal(false);

  afterNextRender(() => {
    const view = document.defaultView;
    if (!view || !('IntersectionObserver' in view)) {
      seen.set(true);
      return;
    }
    const observer = new view.IntersectionObserver((entries) => {
      const last = entries.at(-1);
      if (last) {
        seen.set(last.isIntersecting);
      }
    });
    observer.observe(host.nativeElement);
    destroyRef.onDestroy(() => observer.disconnect());
  });
  return seen.asReadonly();
}
