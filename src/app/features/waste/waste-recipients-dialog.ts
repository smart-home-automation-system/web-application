import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { TranslocoDirective } from '@jsverse/transloco';

import { sameName } from '../../core/profile/profile';
import { ProfileStore } from '../../core/profile/profile-store';
import { WasteRecipientsControl } from '../../data-access/waste/waste-api';
import { ApiErrorStrip } from '../../shared/api-error/api-error-strip';
import { ChangeFailure, changeFailureOf } from '../../shared/api-error/change-failure';
import { describeWasteError } from '../../shared/waste/waste-labels';
import { recipientNames } from '../../shared/waste/waste-views';

/** What the window is opened with; the list has been read by then. */
export interface WasteRecipientsDialogData {
  readonly recipients: WasteRecipientsControl;
}

/**
 * Who the waste reminders go to (HAS-628, the administrator's): a checklist of the active members, saved as a whole.
 * A recipient switched off since is not on the checklist and leaves the list with the save - the service refuses a list
 * that names one; the window says so first. Names are text of the registry: printed, never a parameter of a text.
 */
@Component({
  selector: 'app-waste-recipients-dialog',
  imports: [MatButtonModule, MatCheckboxModule, MatDialogModule, TranslocoDirective, ApiErrorStrip],
  template: `
    <ng-container *transloco="let t">
      <h2 mat-dialog-title>{{ t('waste.recipients.title') }}</h2>
      <mat-dialog-content class="content" data-testid="waste-recipients-form">
        @if (members(); as everybody) {
          <fieldset class="fractions">
            <legend>{{ t('waste.recipients.explain') }}</legend>
            @for (member of everybody; track member.name) {
              <mat-checkbox
                [checked]="isChosen(member.name)"
                [disabled]="busy()"
                [attr.data-member]="member.name"
                (change)="choose(member.name, $event.checked)"
                >{{ member.name }}</mat-checkbox
              >
            }
          </fieldset>
          @if (chosen().length === 0) {
            <p class="note" data-testid="waste-recipients-nobody">
              {{ t('waste.recipients.none') }}
            </p>
          }
          @if (leaving().length > 0) {
            <p class="note" data-testid="waste-recipients-leaving">
              {{ t('waste.recipients.leaving') }}&ngsp;<strong>{{ leaving().join(', ') }}</strong>
            </p>
          }
        } @else if (profiles.error(); as error) {
          <app-api-error-strip [error]="error" [summary]="t('waste.recipients.membersFailed')" />
        } @else {
          <p class="note">{{ t('waste.recipients.membersLoading') }}</p>
        }
        @if (failure(); as failed) {
          <app-api-error-strip
            data-testid="waste-recipients-failure"
            [error]="failed.error"
            [summary]="t(failed.summary)"
            [describeWith]="describe"
          />
        }
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button matButton type="button" mat-dialog-close data-testid="waste-recipients-cancel">
          {{ t('waste.admin.cancel') }}
        </button>
        <button
          matButton="filled"
          type="button"
          data-testid="waste-recipients-save"
          [disabled]="busy() || members() === undefined"
          (click)="save()"
        >
          {{ t('waste.admin.save') }}
        </button>
      </mat-dialog-actions>
    </ng-container>
  `,
  styleUrl: './waste-dialog.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WasteRecipientsDialog {
  private readonly recipients = inject<WasteRecipientsDialogData>(MAT_DIALOG_DATA).recipients;
  private readonly window = inject<MatDialogRef<WasteRecipientsDialog>>(MatDialogRef);
  protected readonly profiles = inject(ProfileStore);

  protected readonly describe = describeWasteError;
  protected readonly busy = this.recipients.changing;
  /** The active members; `undefined` until the registry answered. */
  protected readonly members = this.profiles.members;

  /** The list the window was opened with: a poll meanwhile does not move the checklist under the hand. */
  private readonly atTheStart = recipientNames(this.recipients.value()) ?? [];
  /** What was ticked and unticked since, by the name. */
  private readonly picks = signal<Readonly<Record<string, boolean>>>({});
  protected readonly failure = signal<ChangeFailure | undefined>(undefined);
  /** After a save that failed what is stored is not known for certain: the next one is sent whatever the list says. */
  private attemptFailed = false;

  protected readonly chosen = computed(() =>
    (this.members() ?? []).map(({ name }) => name).filter((name) => this.isChosen(name)),
  );
  /** On the list, and no active member any more. */
  protected readonly leaving = computed(() =>
    this.atTheStart.filter(
      (name) => this.members()?.some((member) => sameName(member.name, name)) === false,
    ),
  );

  constructor() {
    // a member switched on or off a moment ago
    void this.profiles.refresh();
  }

  protected isChosen(name: string): boolean {
    return this.picks()[name] ?? this.atTheStart.some((one) => sameName(one, name));
  }

  protected choose(name: string, checked: boolean): void {
    this.picks.update((picks) => ({ ...picks, [name]: checked }));
  }

  protected async save(): Promise<void> {
    if (this.busy() || this.members() === undefined) {
      return;
    }
    this.failure.set(undefined);
    const wanted = this.chosen();
    // a form nothing was changed in makes no call
    if (!this.attemptFailed && this.isStored(wanted)) {
      this.window.close();
      return;
    }
    const outcome = await this.recipients.replace(wanted);
    // without an answer it may have been carried out: then the list read since is the one chosen
    if (outcome.carriedOut || (outcome.failure?.kind === 'network' && this.isStored(wanted))) {
      this.window.close();
    } else if (outcome.failure) {
      this.attemptFailed = true;
      this.failure.set(
        changeFailureOf(outcome.failure, 'waste.admin.saveFailed', 'waste.admin.saveNoAnswer'),
      );
    }
  }

  private isStored(wanted: readonly string[]): boolean {
    const stored = recipientNames(this.recipients.value());
    return (
      stored?.length === wanted.length &&
      wanted.every((name) => stored.some((one) => sameName(one, name)))
    );
  }
}
