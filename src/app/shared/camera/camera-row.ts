import {
  ChangeDetectionStrategy,
  Component,
  effect,
  inject,
  input,
  linkedSignal,
  signal,
  untracked,
} from '@angular/core';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatCardModule } from '@angular/material/card';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { TranslocoDirective } from '@jsverse/transloco';

import { MessageKey } from '../../i18n/messages';
import { openCameraDialog } from './camera-dialog';
import { CAMERA_PLACES, CameraPlace } from './camera-places';
import { CameraStreams } from './camera-streams';
import { CameraView } from './camera-view';

/**
 * The cameras of a page (HAS-611): on a desktop a card per camera, side by side in one row whose cards follow the
 * ratio of each picture (the front panorama twice as wide), so every picture is of one height; on a phone one card
 * with a choice of the camera, so one frame is read and one stream can play. "Enlarge" opens the window of the
 * camera; a row of one camera is one card under its name, with no choice. On a desktop the live picture of every
 * card starts by itself while it is seen (owner, 2026-12-13); on a phone a tap starts it. The domain colour is the page's (`--app-domain` set on this element).
 */
@Component({
  selector: 'app-camera-row',
  imports: [MatButtonToggleModule, MatCardModule, MatIconModule, TranslocoDirective, CameraView],
  template: `
    <ng-container *transloco="let t">
      @if (phone()) {
        <mat-card appearance="outlined" class="card--domain camera-card" data-testid="camera-card">
          <mat-card-header>
            <div mat-card-avatar class="domain-badge"><mat-icon>videocam</mat-icon></div>
            <mat-card-title>{{
              places().length === 1 ? t(PLACES[chosen()].name) : t('camera.title')
            }}</mat-card-title>
          </mat-card-header>
          <mat-card-content class="camera-card__content">
            @if (places().length > 1) {
              <mat-button-toggle-group
                class="camera-card__choice"
                hideSingleSelectionIndicator
                data-testid="camera-choice"
                [attr.aria-label]="t('camera.choose')"
                [value]="chosen()"
                (change)="chosen.set($event.value)"
              >
                @for (place of places(); track place) {
                  <mat-button-toggle [value]="place">{{ t(PLACES[place].name) }}</mat-button-toggle>
                }
              </mat-button-toggle-group>
            }
            <!-- a view per choice: the frame and the stream of the camera left behind end with it -->
            @for (place of [chosen()]; track place) {
              <app-camera-view
                #view
                [place]="place"
                [off]="off()[place]"
                [enlargeable]="true"
                (enlarge)="enlarge(place, view)"
              />
            }
          </mat-card-content>
        </mat-card>
      } @else {
        <div class="camera-row">
          @for (place of places(); track place) {
            <mat-card
              appearance="outlined"
              class="card--domain camera-card"
              data-testid="camera-card"
              [attr.data-place]="place"
              [style.flex-grow]="PLACES[place].ratio"
            >
              <mat-card-header>
                <div mat-card-avatar class="domain-badge"><mat-icon>videocam</mat-icon></div>
                <mat-card-title>{{ t(PLACES[place].name) }}</mat-card-title>
              </mat-card-header>
              <mat-card-content>
                <!-- owner, 2026-12-13: on a desktop the live picture starts by itself while it is seen -->
                <app-camera-view
                  #view
                  [place]="place"
                  [off]="off()[place]"
                  [enlargeable]="true"
                  [autoplay]="true"
                  (enlarge)="enlarge(place, view)"
                />
              </mat-card-content>
            </mat-card>
          }
        </div>
      }
    </ng-container>
  `,
  styles: `
    :host {
      display: block;
      width: 100%;
    }
    // one height for every picture: a card grows by the ratio of its camera from a basis that is everything of the
    // card beside its picture (the padding of its content and its edges), so the pictures share the width in that ratio
    // as tall as the host where a grid stretches it (the sauna page: level with the chart beside it - HAS-600)
    .camera-row {
      display: flex;
      gap: 12px;
      height: 100%;
    }
    .camera-row .camera-card {
      flex-shrink: 1;
      flex-basis: var(--camera-card-chrome, 34px);
    }
    .camera-card {
      min-width: 0;
    }
    .camera-card__content {
      display: grid;
      gap: 10px;
    }
    .camera-card__choice {
      justify-self: start;
      // positioned, so a .visually-hidden text inside scrolls and is clipped with it (HAS-616)
      position: relative;
      max-width: 100%;
      overflow-x: auto;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CameraRow {
  /** The cameras, in their order. */
  readonly places = input.required<readonly CameraPlace[]>();
  /**
   * The cameras known to be without power, with the words that say why (HAS-600: the sauna camera while the preheat plug
   * that feeds it is off) - read neither as frames nor as a stream, never told as a failure.
   */
  readonly off = input<Partial<Record<CameraPlace, MessageKey>>>({});

  protected readonly PLACES = CAMERA_PLACES;
  protected readonly phone = inject(CameraStreams).phone;
  private readonly dialog = inject(MatDialog);

  /** The camera of the phone card: the first until another is chosen. */
  protected readonly chosen = linkedSignal<readonly CameraPlace[], CameraPlace>({
    source: this.places,
    computation: (places, previous) =>
      previous && places.includes(previous.value) ? previous.value : places[0],
  });

  /** The enlarged window open from this row, with its camera. */
  private readonly enlarged = signal<
    { readonly place: CameraPlace; readonly ref: MatDialogRef<unknown, unknown> } | undefined
  >(undefined);

  constructor() {
    // a camera that loses its power closes its enlarged window: the card beside says why, calmly (HAS-600)
    effect(() => {
      const open = this.enlarged();
      if (open && this.off()[open.place] !== undefined) {
        untracked(() => open.ref.close());
      }
    });
  }

  /** The card's stream stopped for the window; it plays again (if it plays by itself) once the window closes. */
  protected enlarge(place: CameraPlace, view: CameraView): void {
    const ref = openCameraDialog(this.dialog, place);
    this.enlarged.set({ place, ref });
    ref.afterClosed().subscribe(() => {
      if (this.enlarged()?.ref === ref) {
        this.enlarged.set(undefined);
      }
      view.resume();
    });
  }
}
