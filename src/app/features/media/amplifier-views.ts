import { Amplifier } from '../../data-access/media/media-api';
import { DisplayText, MessageKey } from '../../i18n/messages';
import { PowerState } from './media-power';

/** The vendors of the amplifiers of media-service in our words; one this version does not know as it came. */
const VENDORS: Readonly<Record<string, MessageKey>> = {
  denon: 'amplifiers.vendor.denon',
};

/**
 * The room each amplifier stands in, by its vendor - media-service names no room of it (owner, 2026-12-07: the Denon in
 * sanctum). An amplifier of a vendor not listed here gets a row of its own, "not known".
 */
export const AMPLIFIER_ROOMS: Readonly<Record<string, string>> = {
  denon: 'sanctum',
};

/** The room of the card of the amplifiers before their first answer: the Denon is the one amplifier with power. */
export const AMPLIFIERS_ROOM = 'sanctum';

/** An amplifier as its card shows it; a field the answer leaves out is `undefined`. */
export interface AmplifierView {
  readonly id: number;
  readonly vendor?: DisplayText;
  /** The room of `AMPLIFIER_ROOMS`, by the vendor. */
  readonly room?: string;
  readonly state: PowerState;
}

const text = (value: unknown): string | undefined =>
  typeof value === 'string' && value !== '' ? value : undefined;

/** The vendor in our words - one this version does not know as it came. */
function vendorText(vendor: string | undefined): DisplayText | undefined {
  if (vendor === undefined) {
    return undefined;
  }
  return Object.hasOwn(VENDORS, vendor) ? { key: VENDORS[vendor] } : { literal: vendor };
}

export function toAmplifierView(amplifier: Amplifier): AmplifierView {
  const vendor = text(amplifier.vendor);
  return {
    id: amplifier.id,
    vendor: vendorText(vendor),
    room:
      vendor !== undefined && Object.hasOwn(AMPLIFIER_ROOMS, vendor)
        ? AMPLIFIER_ROOMS[vendor]
        : undefined,
    state: amplifier.state === 'on' || amplifier.state === 'off' ? amplifier.state : 'unknown',
  };
}

/** The amplifiers of an answer; an entry without its id cannot be commanded. */
export function toAmplifierViews(
  answer: readonly Amplifier[] | null | undefined,
): readonly AmplifierView[] {
  return (Array.isArray(answer) ? answer : [])
    .filter(
      (amplifier): amplifier is Amplifier =>
        typeof amplifier === 'object' &&
        amplifier !== null &&
        Number.isInteger(amplifier.id) &&
        amplifier.id > 0,
    )
    .map(toAmplifierView);
}
