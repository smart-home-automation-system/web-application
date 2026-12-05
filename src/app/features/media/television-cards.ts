import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { TranslocoDirective } from '@jsverse/transloco';

import { MediaApi } from '../../data-access/media/media-api';
import { ApiErrorStrip } from '../../shared/api-error/api-error-strip';
import { DataFreshness } from '../../shared/data-freshness/data-freshness';
import { TelevisionCard } from './television-card';
import { TelevisionDaysCard } from './television-days-card';
import { MediaRoom } from './media-room';
import { describeTelevisionError } from './television-labels';
import { televisionRooms, toTelevisionViews } from './television-views';
import { TreadmillDaysCard } from './treadmill-days-card';
import { TreadmillRule } from './treadmill-rule';
import { TreadmillUsage } from './treadmill-usage';
import { TREADMILL_TELEVISION_ID } from './treadmill-rule-views';

/**
 * The televisions of the house (HAS-536): **a row per room** (`MediaRoom`, its name in a strip on the left - owner, the
 * preview of HAS-536) - in it the card of each television and, beside it, its chart. Holds the one call of their
 * state, `GET /media/televisions` every 30 s, for as long as it is rendered - only for the administrator - and gives
 * every card its television.
 *
 * Until the first answer there is one card, "Televisions", with a progress bar; when the call fails before it ever
 * answered - a media-service older than 0.10.0 answers 404 - that card tells it and the rest of the page works. Once
 * there is a list, the cards stay with their last state when a later call fails, each telling the failure.
 *
 * Holds also the read of the treadmill (`GET /media/treadmill` every 15 s, HAS-539) and puts its television rule with
 * the switch of it - a card of its own, `TreadmillRule` - in the row of the television the rule follows, after its chart;
 * after it the use of the treadmill (HAS-541): `TreadmillUsage`, given the same read, and its chart `TreadmillDaysCard`.
 */
@Component({
  selector: 'app-television-cards',
  imports: [
    MatCardModule,
    MatIconModule,
    MatProgressBarModule,
    TranslocoDirective,
    ApiErrorStrip,
    DataFreshness,
    MediaRoom,
    TelevisionCard,
    TelevisionDaysCard,
    TreadmillRule,
    TreadmillUsage,
    TreadmillDaysCard,
  ],
  template: `
    <ng-container *transloco="let t">
      @let rooms = roomsOf();
      @if (rooms !== undefined && rooms.length > 0) {
        @for (room of rooms; track room.room) {
          <app-media-room
            [room]="room.room ?? t('television.unknown')"
            [attr.data-room]="room.room"
          >
            @for (television of room.televisions; track television.id) {
              <app-television-card [television]="television" [televisions]="televisions" />
              <app-television-days-card [television]="television" />
              @if (television.id === treadmillTelevision) {
                <app-treadmill-usage [treadmill]="treadmill" />
                <app-treadmill-days-card />
                <!-- the rule of the treadmill last in its row (owner, the preview of HAS-541) -->
                <app-treadmill-rule [treadmill]="treadmill" />
              }
            }
          </app-media-room>
        }
      } @else {
        <div class="card-row">
          <mat-card
            appearance="outlined"
            class="placeholder card--domain"
            data-testid="televisions"
          >
            <mat-card-header>
              <div mat-card-avatar class="domain-badge"><mat-icon>tv</mat-icon></div>
              <mat-card-title>{{ t('television.generic') }}</mat-card-title>
              @if (!televisions.loading()) {
                <mat-card-subtitle>
                  <app-data-freshness
                    [lastUpdated]="televisions.lastUpdated()"
                    [stale]="televisions.stale()"
                  />
                </mat-card-subtitle>
              }
            </mat-card-header>
            <mat-card-content class="placeholder__content">
              @if (televisions.loading()) {
                <mat-progress-bar
                  mode="indeterminate"
                  [attr.aria-label]="t('television.loading')"
                />
              } @else if (rooms !== undefined) {
                <p class="note" data-testid="televisions-none">{{ t('television.none') }}</p>
              } @else if (televisions.error() === undefined) {
                <p class="note" data-testid="televisions-unknown">{{ t('television.notKnown') }}</p>
              }
              <app-api-error-strip [error]="televisions.error()" [describeWith]="describe" />
            </mat-card-content>
          </mat-card>
        </div>
      }
    </ng-container>
  `,
  styleUrl: './television-cards.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TelevisionCards {
  protected readonly televisions = inject(MediaApi).watchTelevisions();
  protected readonly treadmill = inject(MediaApi).watchTreadmill();
  protected readonly treadmillTelevision = TREADMILL_TELEVISION_ID;
  protected readonly describe = describeTelevisionError;

  /** `undefined` before the first answer, and for a 200 without a body: which televisions there are is not known. */
  protected readonly roomsOf = computed(() => {
    const answer = this.televisions.value();
    return answer === undefined || answer === null
      ? undefined
      : televisionRooms(toTelevisionViews(answer));
  });
}
