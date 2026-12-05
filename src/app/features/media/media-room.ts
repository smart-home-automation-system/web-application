import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { MatCardModule } from '@angular/material/card';

/**
 * A room of the media page (HAS-536): a narrow card on the left with the room written upwards, its cards beside it -
 * owner, the preview of HAS-536: no heading over a row and no room in the name of a card, the room is said once, by
 * this strip. The room is its identifier of the registry, as everywhere in the application. The strip is as tall as the
 * cards beside it, also when they wrap one under the other.
 */
@Component({
  selector: 'app-media-room',
  imports: [MatCardModule],
  template: `
    <mat-card appearance="outlined" class="strip card--domain" data-testid="media-room-name">
      <span class="strip__name">{{ room() }}</span>
    </mat-card>
    <div class="card-row cards">
      <ng-content />
    </div>
  `,
  styles: `
    :host {
      container: media-room / inline-size;
      display: grid;
      // the strip and the cards of the room beside it: at most four cards of 480 px, the narrow card of the treadmill rule
      // (360 px) and the gaps between them (.card-row: 12 px)
      grid-template-columns: 44px minmax(0, calc(4 * 480px + 360px + 4 * 12px));
      justify-content: center;
      gap: 12px;
    }

    .strip {
      --app-domain: var(--app-domain-household);
      display: flex;
      align-items: center;
      justify-content: center;
      height: 100%;
      box-sizing: border-box;
    }

    // written upwards, read with the head turned left - as the spine of a book
    .strip__name {
      writing-mode: vertical-rl;
      transform: rotate(180deg);
      font: var(--mat-sys-title-medium);
      letter-spacing: 0.08em;
      color: var(--mat-sys-on-surface);
      white-space: nowrap;
    }

    // the cards of a room in the middle of its row, as on the other pages (.card-row, owner, the preview of HAS-541 -
    // HAS-539 had shared columns, the cards of every room under one another): every card of the bedroom in one line
    // where they fit at 240 px a card at least, wrapped and centred below that
    @container media-room (min-width: 1300px) {
      .cards {
        --app-card-basis: 240px;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MediaRoom {
  /** The identifier of the room in the registry. */
  readonly room = input.required<string>();
}
