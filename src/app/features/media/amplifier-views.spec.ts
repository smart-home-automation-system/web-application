import { Amplifier } from '../../data-access/media/media-api';
import { toAmplifierViews } from './amplifier-views';

// HAS-580: the amplifiers of GET /media/amplifiers as their cards read them
describe('amplifier views', () => {
  it('reads the Denon in sanctum with its state', () => {
    expect(toAmplifierViews([{ id: 1, vendor: 'denon', state: 'on' }])).toEqual([
      { id: 1, vendor: { key: 'amplifiers.vendor.denon' }, room: 'sanctum', state: 'on' },
    ]);
  });

  // missing is never off; a vendor this version does not know is printed as it came, in no room
  it('reads a state left out or not a word it knows as not known', () => {
    expect(
      toAmplifierViews([
        { id: 1, vendor: 'denon' },
        { id: 2, vendor: 'yamaha', state: 'standby' },
      ]),
    ).toEqual([
      { id: 1, vendor: { key: 'amplifiers.vendor.denon' }, room: 'sanctum', state: 'unknown' },
      { id: 2, vendor: { literal: 'yamaha' }, room: undefined, state: 'unknown' },
    ]);
  });

  it('leaves out an entry it could not command, and reads no list as none', () => {
    expect(toAmplifierViews([{ vendor: 'denon' } as unknown as Amplifier, { id: 0 }])).toEqual([]);
    expect(toAmplifierViews(null)).toEqual([]);
  });
});
