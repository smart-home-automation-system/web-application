import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { TranslocoDirective } from '@jsverse/transloco';

import { sameName } from '../../core/profile/profile';
import { ProfileStore } from '../../core/profile/profile-store';
import { WasteStore } from '../../data-access/waste/waste-store';
import { recipientNames } from '../../shared/waste/waste-views';
import { WASTE_DIALOG_SIZE } from './waste-day-dialog';
import { WasteRecipientsDialog, WasteRecipientsDialogData } from './waste-recipients-dialog';

/**
 * Who the waste reminders go to (HAS-628), one line across the Waste page of the administrator, with the way to change
 * it in a window. A list that was not read is not known - never "nobody" - and cannot be changed then: the checklist
 * would start empty. A recipient switched off since stays on the stored list and gets nothing (notification-service
 * skips them), so the name says so.
 */
@Component({
  selector: 'app-waste-recipients-card',
  imports: [MatButtonModule, MatCardModule, MatIconModule, TranslocoDirective],
  template: `
    <ng-container *transloco="let t">
      <mat-card appearance="outlined" class="card--domain" data-testid="waste-recipients">
        <mat-card-content class="line">
          <div class="domain-badge badge"><mat-icon>notifications</mat-icon></div>
          <div class="who">
            <h2>{{ t('waste.recipients.title') }}</h2>
            @if (names(); as list) {
              @if (list.length === 0) {
                <p data-testid="waste-recipients-none">{{ t('waste.recipients.none') }}</p>
              } @else {
                <ul>
                  @for (recipient of list; track recipient.name) {
                    <li data-testid="waste-recipient">
                      {{ recipient.name }}
                      @if (recipient.off) {
                        <span class="off">&ngsp;({{ t('waste.recipients.off') }})</span>
                      }
                    </li>
                  }
                </ul>
              }
            } @else {
              <p data-testid="waste-recipients-unknown">{{ t('waste.recipients.unknown') }}</p>
            }
          </div>
          <button
            matButton="outlined"
            type="button"
            data-testid="waste-recipients-change"
            [disabled]="names() === undefined || recipients.changing()"
            (click)="change()"
          >
            <mat-icon>edit</mat-icon>{{ t('waste.admin.change') }}
          </button>
        </mat-card-content>
      </mat-card>
    </ng-container>
  `,
  styles: `
    :host {
      display: block;
      width: min(100%, 1200px);
      margin-inline: auto;
      --app-domain: var(--app-domain-waste);
    }

    .line {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 12px;
      padding: 12px;
    }

    .badge {
      flex: none;
      width: 40px;
      height: 40px;
      border-radius: 50%;
    }

    .who {
      flex: 1 1 200px;
      min-width: 0;
    }

    h2 {
      margin: 0;
      font: var(--mat-sys-title-medium);
      color: var(--mat-sys-on-surface);
    }

    p,
    ul {
      margin: 0;
      font: var(--mat-sys-body-medium);
      color: var(--mat-sys-on-surface-variant);
    }

    ul {
      display: flex;
      flex-wrap: wrap;
      gap: 2px 16px;
      padding: 0;
      list-style: none;
    }

    li {
      overflow-wrap: anywhere;
      font: var(--mat-sys-title-small);
      color: var(--mat-sys-on-surface);
    }

    .off {
      font: var(--mat-sys-body-small);
      color: var(--mat-sys-on-surface-variant);
    }

    button {
      margin-inline-start: auto;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WasteRecipientsCard {
  private readonly dialog = inject(MatDialog);
  private readonly profiles = inject(ProfileStore);
  private readonly members = this.profiles.members;
  protected readonly recipients = inject(WasteStore).recipients;

  /** The recipients; `undefined` while the list is not known. Who is switched off is said only once the members are. */
  protected readonly names = computed(() =>
    recipientNames(this.recipients.value())?.map((name) => ({
      name,
      off: this.members()?.some((member) => sameName(member.name, name)) === false,
    })),
  );

  protected change(): void {
    // a member switched on or off a moment ago
    void this.profiles.refresh();
    this.dialog.open<WasteRecipientsDialog, WasteRecipientsDialogData>(WasteRecipientsDialog, {
      ...WASTE_DIALOG_SIZE,
      data: { recipients: this.recipients },
    });
  }
}
