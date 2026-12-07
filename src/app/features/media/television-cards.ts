import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Observable } from 'rxjs';

import { LanguageStore } from '../../core/i18n/language-store';
import { MediaApi } from '../../data-access/media/media-api';
import { ApiErrorStrip } from '../../shared/api-error/api-error-strip';
import { DataFreshness } from '../../shared/data-freshness/data-freshness';
import { TelevisionCard } from './television-card';
import { TelevisionDaysCard } from './television-days-card';
import { MediaRoom } from './media-room';
import { describeTelevisionError } from './television-labels';
import {
  TelevisionView,
  televisionName,
  televisionRooms,
  toTelevisionViews,
} from './television-views';
import { AmplifierCard } from './amplifier-card';
import { AMPLIFIERS_ROOM, AmplifierView, toAmplifierViews } from './amplifier-views';
import { MediaPower } from './media-power';
import { describeTelevisionPowerError } from './power-labels';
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
 *
 * Since HAS-580 the power: on and off in the card of every television (`MediaPower`, read back by the call of the
 * televisions), and the amplifiers with power (`GET /media/amplifiers` every 15 s, media-service >= 0.13.0) - the Denon,
 * a card of its own (`AmplifierCard`) after the televisions of its room, sanctum (`AMPLIFIER_ROOMS`).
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
    AmplifierCard,
    MediaPower,
  ],
  template: `
    <ng-container *transloco="let t">
      @let rooms = roomsOf();
      @if (rooms === undefined || rooms.length === 0) {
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
      @for (row of rows(); track row.room) {
        <app-media-room [room]="row.room ?? t('television.unknown')" [attr.data-room]="row.room">
          @for (television of row.televisions; track television.id) {
            <app-television-card [television]="television" [televisions]="televisions">
              <!-- on and off of the television (HAS-580), between its facts and its sessions -->
              <app-media-power
                [state]="television.state"
                [device]="televisionName(television)"
                [command]="televisionCommand(television.id)"
                [readBack]="readTelevisions"
                [describeWith]="describeTelevisionPower"
                sentKey="power.sentTelevision"
              />
            </app-television-card>
            <app-television-days-card [television]="television" />
            @if (television.id === treadmillTelevision) {
              <app-treadmill-usage [treadmill]="treadmill" />
              <app-treadmill-days-card />
              <!-- the rule of the treadmill last in its row (owner, the preview of HAS-541) -->
              <app-treadmill-rule [treadmill]="treadmill" />
            }
          }
          <!-- the amplifiers with power after the televisions of their room (HAS-580: the Denon in sanctum) -->
          @if (row.amplifiersPending) {
            <app-amplifier-card [amplifiers]="amplifiers" />
          }
          @for (amplifier of row.amplifiers; track amplifier.id) {
            <app-amplifier-card [amplifier]="amplifier" [amplifiers]="amplifiers" />
          }
        </app-media-room>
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

  protected readonly amplifiers = inject(MediaApi).watchAmplifiers();
  protected readonly describeTelevisionPower = describeTelevisionPowerError;
  protected readonly readTelevisions = () => this.televisions.refresh();

  private readonly api = inject(MediaApi);
  private readonly language = inject(LanguageStore).language;
  private readonly transloco = inject(TranslocoService);
  // one command function per television, so the input of its power is the same object at every check
  private readonly commands = new Map<number, (on: boolean, member: string) => Observable<void>>();

  /** `undefined` before the first answer, and for a 200 without a body: which televisions there are is not known. */
  protected readonly roomsOf = computed(() => {
    const answer = this.televisions.value();
    return answer === undefined || answer === null
      ? undefined
      : televisionRooms(toTelevisionViews(answer));
  });

  /**
   * The rows of the page: the rooms of the televisions, and the amplifiers in the row of their room - a room without a
   * television gets a row of its own after them. Before the first answer of the amplifiers their card stands in the
   * row of `AMPLIFIERS_ROOM` with a progress bar (or the failure - a media-service older than 0.13.0).
   */
  protected readonly rows = computed((): readonly MediaRow[] => {
    const rows: MediaRow[] = (this.roomsOf() ?? []).map((room) => ({
      room: room.room,
      televisions: room.televisions,
      amplifiers: [],
      amplifiersPending: false,
    }));
    const answer = this.amplifiers.value();
    const place = (room: string | undefined, add: (row: MediaRow) => MediaRow) => {
      const at = rows.findIndex((row) => row.room === room);
      if (at >= 0) {
        rows[at] = add(rows[at]);
      } else {
        rows.push(add({ room, televisions: [], amplifiers: [], amplifiersPending: false }));
      }
    };
    if (answer === undefined || answer === null) {
      place(AMPLIFIERS_ROOM, (row) => ({ ...row, amplifiersPending: true }));
    } else {
      for (const amplifier of toAmplifierViews(answer)) {
        place(amplifier.room, (row) => ({ ...row, amplifiers: [...row.amplifiers, amplifier] }));
      }
    }
    return rows;
  });

  /** "LG television", for a screen reader beside the words of its power. */
  protected televisionName(television: TelevisionView): string {
    this.language();
    return televisionName(television, (key, params) => this.transloco.translate(key, params));
  }

  protected televisionCommand(id: number): (on: boolean, member: string) => Observable<void> {
    let command = this.commands.get(id);
    if (command === undefined) {
      command = (on, member) => this.api.televisionPower(id, on, member);
      this.commands.set(id, command);
    }
    return command;
  }
}

/** A row of the page: a room with its televisions and its amplifiers. */
interface MediaRow {
  readonly room?: string;
  readonly televisions: readonly TelevisionView[];
  readonly amplifiers: readonly AmplifierView[];
  /** The amplifiers have not answered yet: their card waits in this row. */
  readonly amplifiersPending: boolean;
}
