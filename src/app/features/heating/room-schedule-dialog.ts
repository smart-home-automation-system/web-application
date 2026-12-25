import { ChangeDetectionStrategy, Component, Signal, computed, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { TranslocoDirective } from '@jsverse/transloco';

import { PollingResource } from '../../core/api/polling-resource';
import { Room } from '../../data-access/heating/heating-api';
import { MessageKey } from '../../i18n/messages';
import { ApiErrorStrip } from '../../shared/api-error/api-error-strip';
import { DataFreshness } from '../../shared/data-freshness/data-freshness';
import { HouseAgePipe } from '../../shared/house-age/house-age.pipe';
import { LocalNumberPipe } from '../../shared/local-number/local-number.pipe';
import {
  heaterKindIcon,
  heaterKindLabel,
  heaterStateLabel,
} from '../../shared/room-heating/heater-labels';
import { HeaterWeek } from '../../shared/room-heating/heater-week';
import { RoomView } from '../../shared/room-heating/room-views';
import { RoomHistory, schedulesOf } from './room-history';
import { HeaterScheduleEditor } from './schedule-editor/heater-schedule-editor';

/** What the window of a room is opened with: signals, so that it follows the polled rooms. */
export interface RoomScheduleDialogData {
  /** The room as the last answer has it; `undefined` once the answer no longer lists it. */
  readonly room: Signal<RoomView | undefined>;
  /** The identifier of the room, which the window is about even while the answer lacks it. */
  readonly name: string;
  readonly floor: MessageKey;
  readonly rooms: PollingResource<readonly Room[] | null>;
}

/**
 * One width for every room: two columns of panels on a wide screen. As tall as its content - it
 * scrolls only when the screen itself is too low (owner, 2026-12-25).
 */
export const ROOM_SCHEDULE_DIALOG_SIZE = {
  width: 'min(1200px, calc(100vw - 32px))',
  maxWidth: '100vw',
  maxHeight: 'calc(100dvh - 24px)',
} as const;

/**
 * The schedule of one room (owner, 2026-10-21, HAS-266): the week of each of its heaters and the
 * history of its temperature with the schedule laid over it. Since HAS-357 the periods of each
 * heater are written here too (`heating-service` 1.14.0): the page is the administrator's, and every
 * write is followed by a read of the rooms, which this window follows.
 */
@Component({
  selector: 'app-room-schedule-dialog',
  imports: [
    MatButtonModule,
    MatDialogModule,
    MatIconModule,
    TranslocoDirective,
    ApiErrorStrip,
    DataFreshness,
    HouseAgePipe,
    LocalNumberPipe,
    HeaterWeek,
    HeaterScheduleEditor,
    RoomHistory,
  ],
  templateUrl: './room-schedule-dialog.html',
  styleUrl: './room-schedule-dialog.scss',
  // "Radiator · heating · reported 4 min ago" are pieces side by side
  preserveWhitespaces: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RoomScheduleDialog {
  protected readonly data = inject<RoomScheduleDialogData>(MAT_DIALOG_DATA);

  protected readonly schedules = schedulesOf(this.data.room);

  /**
   * Where the history stands among the panels: beside the one heater, or under the one of two with the shorter list,
   * where it takes what the longer leaves; across the window when there is no heater to stand beside.
   */
  protected readonly historyPlace = computed(() => {
    const heaters = this.data.room()?.heaters ?? [];
    if (heaters.length !== 2) {
      return heaters.length === 1 ? 'beside' : 'across';
    }
    const [first, second] = heaters.map((heater) => heater.entries?.length ?? 0);
    return first <= second ? 'under-first' : 'under-second';
  });

  /** The rooms read again - what a write of a period waits for before it is over. */
  protected readonly readBack = () => this.data.rooms.refresh();

  protected readonly ONE_DECIMAL: Intl.NumberFormatOptions = {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  };
  protected readonly kindIcon = heaterKindIcon;
  protected readonly kindLabel = heaterKindLabel;
  protected readonly stateLabel = heaterStateLabel;
}
