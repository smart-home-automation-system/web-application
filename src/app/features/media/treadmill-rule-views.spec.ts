import { ruleLead, toTreadmillRuleView } from './treadmill-rule-views';

// HAS-539: the television rule of the treadmill (media-service >= 0.9.0) - missing is never off
describe('treadmill rule views', () => {
  it('reads every phase media-service sends by its word', () => {
    const kinds = [
      'idle',
      'waking',
      'switching input',
      'following',
      'input failed',
      'switching plug off',
    ].map((phase) => toTreadmillRuleView({ rule: { automation: true, phase } }).kind);

    expect(kinds).toEqual([
      'idle',
      'waking',
      'switchingInput',
      'following',
      'inputFailed',
      'switchingPlugOff',
    ]);
  });

  it('keeps the since and the off time of a rule that follows the treadmill', () => {
    expect(
      toTreadmillRuleView({
        rule: {
          automation: true,
          phase: 'following',
          since: '2026-12-04T07:02:00',
          offAt: '2026-12-04T07:42:00',
        },
      }),
    ).toEqual({
      automation: true,
      kind: 'following',
      since: '2026-12-04T07:02:00',
      offAt: '2026-12-04T07:42:00',
    });
  });

  // a media-service before 0.9.0 answers without the rule: nothing to switch, never off
  it('reads no answer, no rule or a rule without its phase as not known', () => {
    expect(toTreadmillRuleView(undefined)).toEqual({ automation: undefined, kind: 'unknown' });
    expect(toTreadmillRuleView(null)).toEqual({ automation: undefined, kind: 'unknown' });
    expect(toTreadmillRuleView({ todaySeconds: 0 })).toEqual({
      automation: undefined,
      kind: 'unknown',
    });
    expect(toTreadmillRuleView({ rule: { automation: false } })).toEqual({
      automation: false,
      kind: 'unknown',
    });
  });

  it('keeps a phase this version does not know as the service worded it', () => {
    const view = toTreadmillRuleView({ rule: { automation: true, phase: 'cooling down' } });

    expect(view).toEqual({ automation: true, kind: 'other', phase: 'cooling down' });
    expect(ruleLead(view)).toBeUndefined();
  });

  it('words an idle rule by its switch, the not known switch included', () => {
    const lead = (automation?: boolean) =>
      ruleLead(toTreadmillRuleView({ rule: { automation, phase: 'idle' } }));

    expect(lead(true)).toBe('treadmill.rule.idle');
    expect(lead(false)).toBe('treadmill.rule.idleOff');
    expect(lead(undefined)).toBe('treadmill.rule.idleNotKnown');
  });

  it('words the other phases and the not known rule', () => {
    const lead = (phase: string) =>
      ruleLead(toTreadmillRuleView({ rule: { automation: true, phase } }));

    expect(lead('waking')).toBe('treadmill.rule.waking');
    expect(lead('switching input')).toBe('treadmill.rule.switchingInput');
    expect(lead('following')).toBe('treadmill.rule.following');
    expect(lead('input failed')).toBe('treadmill.rule.inputFailed');
    expect(lead('switching plug off')).toBe('treadmill.rule.switchingPlugOff');
    expect(ruleLead(toTreadmillRuleView(null))).toBe('treadmill.rule.notKnown');
  });
});
