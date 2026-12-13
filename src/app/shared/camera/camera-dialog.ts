import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialog,
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { TranslocoDirective } from '@jsverse/transloco';

import { CAMERA_PLACES, CameraPlace, enlargedQuality } from './camera-places';
import { CameraView } from './camera-view';

/** What the window is opened with. */
export interface CameraDialogData {
  readonly place: CameraPlace;
}

/** Room around the picture in the window: its title, its padding and the margin of the screen. */
const CHROME_PX = 150;

/**
 * The enlarged picture of a camera (HAS-611): a window over the page playing at once the main stream where the relay
 * has one - the front camera its sub stream, a panorama of 1536 x 576 already. The picture as large as the screen
 * lets it be in the ratio of the camera; the stream stops when the window closes (the view is destroyed with it).
 */
@Component({
  selector: 'app-camera-dialog',
  imports: [MatButtonModule, MatDialogModule, MatIconModule, TranslocoDirective, CameraView],
  template: `
    <ng-container *transloco="let t">
      <div class="camera-dialog__head">
        <h2 mat-dialog-title class="camera-dialog__title">{{ t(name) }}</h2>
        <button
          matIconButton
          type="button"
          mat-dialog-close
          data-testid="camera-dialog-close"
          [attr.aria-label]="t('camera.close')"
        >
          <mat-icon>close</mat-icon>
        </button>
      </div>
      <mat-dialog-content class="camera-dialog__content" data-testid="camera-dialog">
        <app-camera-view [place]="data.place" [quality]="quality" [autoplay]="true" />
      </mat-dialog-content>
    </ng-container>
  `,
  styles: `
    .camera-dialog__head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding-right: 8px;
    }
    .camera-dialog__title {
      flex: 1 1 auto;
    }
    .camera-dialog__content {
      max-height: none;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CameraDialog {
  protected readonly data = inject<CameraDialogData>(MAT_DIALOG_DATA);
  protected readonly name = CAMERA_PLACES[this.data.place].name;
  protected readonly quality = enlargedQuality(this.data.place);
}

/** Opens the enlarged picture of `place`, as wide as the screen and its height allow in the ratio of the camera. */
export function openCameraDialog(
  dialog: MatDialog,
  place: CameraPlace,
): MatDialogRef<CameraDialog, unknown> {
  const ratio = CAMERA_PLACES[place].ratio;
  return dialog.open<CameraDialog, CameraDialogData>(CameraDialog, {
    data: { place },
    width: `min(96vw, calc((100dvh - ${CHROME_PX}px) * ${ratio}))`,
    maxWidth: '96vw',
    autoFocus: 'dialog',
  });
}
