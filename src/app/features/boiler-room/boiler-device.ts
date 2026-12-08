import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslocoDirective } from '@jsverse/transloco';

import { BoilerDeviceStatus, BoilerPowerGuard } from '../../data-access/boiler/boiler-api';
import { houseInstant, parseHouseDateTime } from '../../core/time/house-date-time';
import { isRecord } from '../../core/util/is-record';
import { MessageKey } from '../../i18n/messages';
import { HouseAgePipe } from '../../shared/house-age/house-age.pipe';

/** A device of the boiler room as the schematic shows it. */
export interface DeviceView {
  /** The relay is on; `undefined` when the answer does not say. */
  readonly working: boolean | undefined;
  /** The furnace burns; `undefined` when the answer does not say (a pump, an older service). */
  readonly burning?: boolean;
  /** What the service last noted about the device, in its own words. */
  readonly message?: string;
  /** House wall-clock time of that note. */
  readonly at?: string;
}

/**
 * Reads a device out of the answer. Nothing checks an answer at runtime: whatever is not what
 * the service is documented to send - no device, a text where the flag should be - reads as
 * "does not say", never as "off".
 */
export function toDeviceView(status: BoilerDeviceStatus | undefined): DeviceView {
  const device: unknown = status;
  if (!isRecord(device)) {
    return { working: undefined };
  }
  const note = isRecord(device['lastMessageReply']) ? device['lastMessageReply'] : {};
  const message = note['message'];
  const at = note['timestamp'];
  return {
    working: typeof device['working'] === 'boolean' ? device['working'] : undefined,
    burning: typeof device['burning'] === 'boolean' ? device['burning'] : undefined,
    message: typeof message === 'string' && message !== '' ? message : undefined,
    at: typeof at === 'string' ? at : undefined,
  };
}

/**
 * A furnace read older than this does not say whether it burns now. The service reads the furnace
 * when its last read is older than a minute, and a pass may take about two minutes; the same 5 min
 * after which it alerts that the Shelly of the furnace fails its calls.
 */
export const FURNACE_READ_STALE_AFTER_MS = 5 * 60_000;

/** What the furnace does, beyond its relay: enabled and waiting, or burning. */
export type FurnacePhase = 'idle' | 'burning';

/**
 * Whether an enabled furnace burns (HAS-572): `undefined` - the words of before - while that cannot
 * be told: the relay is not on, the answer leaves `burning` out (boiler-service older than 1.8.0, or
 * not read since a switch-on), or the read is too old to say anything of now (`burning` survives a
 * read that failed, with the time of the last good one). Never "not burning" for not knowing.
 */
export function furnacePhase(
  furnace: DeviceView,
  now: number,
  zone: string,
): FurnacePhase | undefined {
  const read = parseHouseDateTime(furnace.at);
  if (furnace.working !== true || furnace.burning === undefined || read === undefined) {
    return undefined;
  }
  if (now - houseInstant(read, zone) > FURNACE_READ_STALE_AFTER_MS) {
    return undefined;
  }
  return furnace.burning ? 'burning' : 'idle';
}

/**
 * Reads the power guard out of the answer, as a device whose relay is its `output`. Left out -
 * the service has not read it yet - or not what the service is documented to send, it "does not
 * say", never "off".
 */
export function toGuardView(status: BoilerPowerGuard | undefined): DeviceView {
  const guard: unknown = status;
  if (!isRecord(guard)) {
    return { working: undefined };
  }
  return toDeviceView({
    working: guard['output'] as boolean | undefined,
    lastMessageReply: guard['lastMessage'] as BoilerDeviceStatus['lastMessageReply'],
  });
}

/**
 * One device in the schematic of the boiler room: its name, whether it runs, and the last thing
 * the service noted about it with how long ago that was. A running device is tinted with the
 * colour of the domain; what says so to somebody who does not see colours is the word.
 */
@Component({
  selector: 'app-boiler-device',
  imports: [MatIconModule, TranslocoDirective, HouseAgePipe],
  template: `
    <ng-container *transloco="let t">
      <div class="device__head">
        <mat-icon class="device__icon">{{ icon() }}</mat-icon>
        <h3 class="device__name">{{ t(name()) }}</h3>
      </div>
      <p class="device__state">{{ t(state()) }}</p>
      @if (remark(); as remark) {
        <p class="device__remark">{{ t(remark) }}</p>
      }
      <!-- the words of the service: printed as they are, never through the translations -->
      @if (device().message; as message) {
        <p class="device__message">{{ message }}</p>
      }
      @if (device().at | houseAge; as age) {
        <p class="device__age">{{ age }}</p>
      }
    </ng-container>
  `,
  styleUrl: './boiler-device.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class.device--working]': "device().working === true && phase() !== 'idle' && !alert()",
    '[class.device--enabled]': "device().working === true && phase() === 'idle' && !alert()",
    '[class.device--alert]': 'alert()',
    '[attr.data-state]':
      "device().working === undefined ? 'unknown' : device().working ? 'on' : 'off'",
    '[attr.data-phase]': 'phase() ?? null',
  },
})
export class BoilerDevice {
  /** Name of a Material Symbols icon. */
  readonly icon = input.required<string>();
  readonly name = input.required<MessageKey>();
  readonly device = input.required<DeviceView>();
  /** The words for a device that runs and one that does not: a furnace is on, a pump runs. */
  readonly onLabel = input.required<MessageKey>();
  readonly offLabel = input.required<MessageKey>();
  /** A line of our own under the state - what the state means (the power guard). */
  readonly remark = input<MessageKey | undefined>(undefined);
  /** Something here needs a look: the box takes the colours of an error container instead of the domain. */
  readonly alert = input(false);
  /**
   * The furnace alone (HAS-572): what an enabled furnace does - its words replace `onLabel`, and
   * only a burning one takes the colour of the domain. Left out, the box says what it said before.
   */
  readonly phase = input<FurnacePhase | undefined>(undefined);

  protected readonly state = computed((): MessageKey => {
    const working = this.device().working;
    if (working === undefined) {
      return 'boilerRoom.noStatus';
    }
    if (!working) {
      return this.offLabel();
    }
    const phase = this.phase();
    if (phase === 'burning') {
      return 'boilerRoom.burning';
    }
    return phase === 'idle' ? 'boilerRoom.idle' : this.onLabel();
  });
}
