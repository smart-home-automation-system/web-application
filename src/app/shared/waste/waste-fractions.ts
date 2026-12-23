import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslocoDirective } from '@jsverse/transloco';

import { DisplayTextPipe } from '../display-text/display-text.pipe';
import { FRACTION_LOOK, fractionText, isWasteFraction } from './waste-labels';

/**
 * The fractions of a collection day, each a word beside its icon on the colour the leaflet gives it (`--app-waste-…` in
 * `_seasons.scss`) - so the colour is never the only sign. Fractions the answer leaves out are "not known", never none.
 */
@Component({
  selector: 'app-waste-fractions',
  imports: [MatIconModule, TranslocoDirective, DisplayTextPipe],
  template: `
    <ng-container *transloco="let t">
      @if (looks(); as named) {
        <ul class="fractions" [class.fractions--muted]="muted()">
          @for (fraction of named; track $index) {
            <li class="fraction" [attr.data-fraction]="fraction.value">
              <span class="fraction__badge" aria-hidden="true">
                <mat-icon>{{ fraction.icon }}</mat-icon>
              </span>
              <span class="fraction__name">{{ fraction.text | displayText }}</span>
            </li>
          }
        </ul>
      } @else {
        <span class="unknown">{{ t('waste.fractionsUnknown') }}</span>
      }
    </ng-container>
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
    }

    .fractions {
      display: flex;
      flex-wrap: wrap;
      gap: 6px 12px;
      margin: 0;
      padding: 0;
      list-style: none;
    }

    .fraction {
      --fraction: var(--mat-sys-on-surface-variant);
      --on-fraction: var(--app-on-domain);
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font: var(--mat-sys-body-medium);
      color: var(--mat-sys-on-surface);
    }

    .fraction__badge {
      display: inline-flex;
      flex: none;
      align-items: center;
      justify-content: center;
      width: 24px;
      height: 24px;
      border-radius: 50%;
      background: var(--fraction);
      color: var(--on-fraction);
    }

    .mat-icon {
      width: 16px;
      height: 16px;
      font-size: 16px;
    }

    .unknown {
      font: var(--mat-sys-body-medium);
      color: var(--mat-sys-on-surface-variant);
    }

    // the colours of the leaflet
    .fraction[data-fraction='mixed'] {
      --fraction: var(--app-waste-mixed);
    }

    .fraction[data-fraction='bio'] {
      --fraction: var(--app-waste-bio);
    }

    .fraction[data-fraction='selective'] {
      --fraction: var(--app-waste-selective);
      --on-fraction: var(--app-on-waste-selective);
    }

    .fraction[data-fraction='bulky'] {
      --fraction: var(--app-waste-bulky);
    }

    .fraction[data-fraction='textiles'] {
      --fraction: var(--app-waste-textiles);
    }

    .fraction[data-fraction='christmas trees'] {
      --fraction: var(--app-waste-christmas-trees);
    }

    .fractions--muted .fraction[data-fraction] {
      --fraction: var(--mat-sys-outline);
      --on-fraction: var(--app-on-domain);
      color: var(--mat-sys-on-surface-variant);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WasteFractions {
  readonly fractions = input.required<readonly string[] | undefined>();
  /** A collection gone by: the discs grey, the names in the quieter text colour. */
  readonly muted = input(false);

  protected readonly looks = computed(() =>
    this.fractions()?.map((value) => ({
      value,
      text: fractionText(value),
      icon: isWasteFraction(value) ? FRACTION_LOOK[value].icon : 'help',
    })),
  );
}
