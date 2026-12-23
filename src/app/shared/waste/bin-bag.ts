import { ChangeDetectionStrategy, Component } from '@angular/core';

/**
 * A tied bin bag in the colour of the text around it (HAS-627): Material Symbols has a bin and a shopping bag, but no
 * bag of waste, and the strip has to be told from the one of the appliances at a glance. Decoration only - the words
 * stand beside it.
 */
@Component({
  selector: 'app-bin-bag',
  template: `
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path
        d="M8.2 2.6c1 .7 1.6.4 2.3-.3.5.8 1 1 1.5 1s1-.2 1.5-1c.7.7 1.3 1 2.3.3.3 1.6-.4 3-1.7 4h-4.2c-1.3-1-2-2.4-1.7-4Z"
      />
      <path
        d="M9.7 8h4.6c3.9 2.2 6.7 6 6.7 9.6 0 2.9-1.7 4.4-4.6 4.4H7.6c-2.9 0-4.6-1.5-4.6-4.4C3 14 5.8 10.2 9.7 8Z"
      />
    </svg>
  `,
  styles: `
    :host {
      display: inline-flex;
      width: 24px;
      height: 24px;
    }

    svg {
      width: 100%;
      height: 100%;
      fill: currentcolor;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BinBag {}
