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
      // the strip and at most two cards of a row and the narrow card of the treadmill beside them (owner, the preview of
      // HAS-539), and the gaps between them (.card-row: 480 px a card, 12 px a gap; the treadmill 360 px at most)
      grid-template-columns: 44px minmax(0, calc(2 * 480px + 360px + 2 * 12px));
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

    // the cards start beside the strip in columns shared by every room, so the cards of all rooms stand under one
    // another (owner, the preview of HAS-539): two cards of a television and the narrow card of the treadmill in a row
    // where they fit, two columns, then one
    .cards {
      display: grid;
      grid-template-columns: minmax(0, 480px);
      justify-content: start;
    }

    @container media-room (min-width: 788px) {
      .cards {
        grid-template-columns: repeat(2, minmax(0, 480px));
      }
    }

    @container media-room (min-width: 1060px) {
      .cards {
        grid-template-columns: repeat(2, minmax(360px, 480px)) minmax(260px, 360px);
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MediaRoom {
  /** The identifier of the room in the registry. */
  readonly room = input.required<string>();
}
