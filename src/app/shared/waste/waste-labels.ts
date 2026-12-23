import { ApiError } from '../../core/api/api-error';
import { FailedWasteChange } from '../../data-access/waste/waste-api';
import { DisplayText, MessageKey } from '../../i18n/messages';
import { describeApiError } from '../api-error/describe-api-error';

/**
 * A copy of `WasteFraction` of `smart-home-sdk` 1.32.0, in the order the dashboard names them. A value this version does
 * not know is shown as it comes.
 */
export const WASTE_FRACTIONS = [
  'mixed',
  'bio',
  'selective',
  'bulky',
  'textiles',
  'christmas trees',
] as const;

export type WasteFraction = (typeof WASTE_FRACTIONS)[number];

/** The word and the icon of a fraction; its colour, the one of the leaflet, is in `waste-fractions.ts`. */
export const FRACTION_LOOK: Readonly<
  Record<WasteFraction, { readonly label: MessageKey; readonly icon: string }>
> = {
  mixed: { label: 'waste.fraction.mixed', icon: 'delete' },
  bio: { label: 'waste.fraction.bio', icon: 'compost' },
  selective: { label: 'waste.fraction.selective', icon: 'recycling' },
  bulky: { label: 'waste.fraction.bulky', icon: 'chair' },
  textiles: { label: 'waste.fraction.textiles', icon: 'apparel' },
  'christmas trees': { label: 'waste.fraction.christmasTrees', icon: 'park' },
};

export function isWasteFraction(value: string): value is WasteFraction {
  return (WASTE_FRACTIONS as readonly string[]).includes(value);
}

/** The word for a fraction; one this version does not know is printed as the service wrote it. */
export function fractionText(fraction: string): DisplayText {
  return isWasteFraction(fraction) ? { key: FRACTION_LOOK[fraction].label } : { literal: fraction };
}

/** The refusals of the waste endpoints of `database-service` the dashboard can meet, by their code. */
export const WASTE_ERROR_TEXTS: Readonly<Record<string, MessageKey>> = {
  NOT_FOUND_WASTE_COLLECTION: 'waste.error.noCollection',
  NOT_FOUND_HOUSEHOLD_MEMBER: 'waste.error.noMember',
  // the corrections of the administrator (HAS-628)
  INVALID_WASTE_SCHEDULE: 'waste.error.invalidDay',
  INVALID_WASTE_RECIPIENTS: 'waste.error.invalidRecipients',
};

export function describeWasteError(error: ApiError): DisplayText {
  const named = Object.entries(WASTE_ERROR_TEXTS).find(([code]) => error.hasCode(code));
  return named ? { key: named[1] } : describeApiError(error);
}

/** A failed change in words: one that got no answer may have been carried out all the same. */
export function wasteFailureText(failure: FailedWasteChange): DisplayText {
  if (failure.error.kind === 'network') {
    return {
      key: failure.kind === 'putOut' ? 'waste.change.putOutNoAnswer' : 'waste.change.undoNoAnswer',
    };
  }
  return describeWasteError(failure.error);
}
