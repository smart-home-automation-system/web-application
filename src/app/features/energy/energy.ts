import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { TranslocoDirective } from '@jsverse/transloco';

import { APP_CONFIG } from '../../core/config/app-config';
import { houseDay, houseInstant, parseHouseDateTime } from '../../core/time/house-date-time';
import { Ticker } from '../../core/time/ticker';
import {
  EnergyApi,
  EnergyPhase,
  Inverter,
  PlannedOutage,
} from '../../data-access/energy/energy-api';
import { automationApplies, outageKindLabel, outageScopeLabel } from './energy-charge';
import { MessageKey } from '../../i18n/messages';
import { DomainTile } from '../../shared/domain-tile/domain-tile';
import { historyPeriod } from '../../shared/history-chart/history-period';
import { HouseAgePipe } from '../../shared/house-age/house-age.pipe';
import { HouseDateTimePipe } from '../../shared/house-date-time/house-date-time.pipe';
import { ApiErrorStrip } from '../../shared/api-error/api-error-strip';
import { DisplayTextPipe } from '../../shared/display-text/display-text.pipe';
import { LocalNumberPipe } from '../../shared/local-number/local-number.pipe';
import { EnergyChartCard } from './energy-chart-card';
import { EnergyControl } from './energy-control';
import { ENERGY_CHARTS, ThresholdSpec, energyChart } from './energy-charts';
import { ShownMode, heldLevel, shownModeOf, toppingUpTo } from './energy-reserve';
import { EnergyDays, shiftDay } from './energy-days';
import { EnergyOperator } from './energy-operator';
import { describeEnergyError } from './energy-errors';
import { EnergyFlow } from './energy-flow';
import { EnergyForecastCard } from './energy-forecast';
import { EnergySettlement } from './energy-settlement';
import { EnergySourcesStrip } from './energy-sources-strip';
import { countsOf, plugsOf, sheddingOf } from './energy-shedding';
import {
  alertKindLabel,
  alertsOf,
  batteryDirectionLabel,
  gridDirectionLabel,
  gridFrequencyOf,
  gridStateOf,
  numberOf,
  readingSourceLabel,
  runModeAlarming,
  runModeLabel,
  sourceLabel,
  sourcesOf,
  toFlowView,
} from './energy-views';
import { PowerValue } from './power-value';

/**
 * The current above which a phase of the grid meter is overloaded - `energy.overload.phase-current-warn`
 * of energy-service (22 A), copied: the service warns after three minutes above it, the page
 * colours the phase at once.
 */
export const PHASE_CURRENT_WARN_AMPERES = 22;

/** The phases of the meter and of an inverter, in order. */
const PHASES = ['a', 'b', 'c'] as const;

/** The strings of panels of an inverter, in order, with their names. */
const STRINGS = ['pv1', 'pv2'] as const;
const STRING_LABELS: Readonly<Record<(typeof STRINGS)[number], MessageKey>> = {
  pv1: 'energy.inverter.pv1',
  pv2: 'energy.inverter.pv2',
};

/**
 * The energy of the house (HAS-341, the administrator's): where it goes now, the two inverters, the
 * battery, the grid meter, the sources, the open alarms and the outages of the grid, the history of
 * the powers and of the battery, the closed days and the net-metering of the billing year - in kWh,
 * never money (the owner settles by "opusty").
 *
 * **A card per call**, the rule of the weather page: every card tells the freshness and the
 * failure of its call; the two inverters come from one call and have a card each, so each tells it.
 * **What the answer leaves out is "not known"**, never 0 - the service leaves out what it has not
 * read. The charts share one period; the days and the settlement choose their own.
 */
/** How many outages of the year the card shows at first, and how many more with every "Show more". */
export const OUTAGES_SHOWN = 5;

@Component({
  selector: 'app-energy',
  imports: [
    NgTemplateOutlet,
    DisplayTextPipe,
    MatButtonModule,
    MatIconModule,
    MatProgressBarModule,
    TranslocoDirective,
    ApiErrorStrip,
    DomainTile,
    EnergyChartCard,
    EnergyControl,
    EnergyDays,
    EnergyOperator,
    EnergyFlow,
    EnergyForecastCard,
    EnergySettlement,
    HouseAgePipe,
    EnergySourcesStrip,
    HouseDateTimePipe,
    LocalNumberPipe,
    PowerValue,
  ],
  templateUrl: './energy.html',
  styleUrl: './energy.scss',
  preserveWhitespaces: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Energy {
  private readonly api = inject(EnergyApi);
  private readonly zone = inject(APP_CONFIG).houseTimeZone;
  private readonly ticker = inject(Ticker);

  protected readonly status = this.api.watchStatus();
  protected readonly flows = this.api.watchFlows();
  protected readonly grid = this.api.watchGrid();
  protected readonly inverters = this.api.watchInverters();
  protected readonly battery = this.api.watchBattery();
  protected readonly alerts = this.api.watchAlerts();

  /** The outages of the last year: from the midnight a year back to the midnight after today. */
  private readonly outageRange = computed(
    () => {
      const today = houseDay(this.ticker.now(), this.zone);
      return { from: `${shiftDay(today, -365)}T00:00:00`, to: `${shiftDay(today, 1)}T00:00:00` };
    },
    { equal: (a, b) => a.from === b.from && a.to === b.to },
  );
  protected readonly outages = this.api.watchOutages(this.outageRange);

  protected readonly period = historyPeriod();
  /** HAS-496: the battery reserve - its card in the control section and its level on the battery chart, one call. */
  protected readonly reserve = this.api.watchReserve();
  /**
   * HAS-527: the load shedding and its plugs - the banner at the top while it lasts and its card in the control section,
   * one call.
   */
  protected readonly shedding = this.api.watchShedding();
  /**
   * Whether it lasts: from `/energy/shedding` (>= 0.26.0), which the card reads back right after its switch; from
   * `/status` (>= 0.25.0, the read of the overview tile) while that answer holds none - an older service, or one just
   * started.
   */
  protected readonly sheddingView = computed(() =>
    sheddingOf(this.shedding.value()?.shedding ?? this.status.value()?.shedding),
  );
  protected readonly sheddingCounts = computed(() => countsOf(plugsOf(this.shedding.value())));
  /** The charge going on - the control section and the mode of the inverter beside the flow, one call (HAS-496). */
  protected readonly charge = this.api.watchCharge();
  /** HAS-519: what the SOLAX runs, read from its dongle - the mode the service wrote only while it is not read. */
  protected readonly workMode = computed(() =>
    shownModeOf(this.charge.value(), this.reserve.value(), this.status.value()?.inverter),
  );
  protected readonly workModeIcon: Readonly<Record<ShownMode['kind'], string>> = {
    charging: 'battery_charging_full',
    backUp: 'battery_saver',
    selfUse: 'solar_power',
    feedIn: 'upload',
    other: 'settings_power',
    notKnown: 'help',
  };
  /** The level the inverter tops the battery up to from the grid by itself, for the charge card (HAS-519). */
  protected readonly toppingUp = computed(() =>
    toppingUpTo(this.reserve.value(), this.charge.value(), this.battery.value(), this.grid.value()),
  );
  private readonly reserveLine = computed((): readonly ThresholdSpec[] => {
    const level = heldLevel(this.reserve.value());
    return level === undefined
      ? []
      : [{ key: 'reserve', name: 'energy.charts.battery.reserve', value: level, color: 4 }];
  });
  protected readonly charts = ENERGY_CHARTS.map((spec) =>
    energyChart(spec, this.period, spec.key === 'battery' ? this.reserveLine : undefined),
  );

  protected readonly phases = PHASES;
  protected readonly strings = STRINGS;
  protected readonly stringLabels = STRING_LABELS;
  protected readonly warnAmperes = PHASE_CURRENT_WARN_AMPERES;

  protected readonly ONE: Intl.NumberFormatOptions = {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  };
  protected readonly TWO: Intl.NumberFormatOptions = {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  };
  protected readonly WHOLE: Intl.NumberFormatOptions = { maximumFractionDigits: 0 };

  protected readonly flow = computed(() => toFlowView(this.flows.value()));
  protected readonly today = computed(() => {
    const today = this.flows.value()?.today;
    return {
      production: numberOf(today?.production),
      houseLoad: numberOf(today?.houseLoad),
      imported: numberOf(today?.imported),
      exported: numberOf(today?.exported),
      charged: numberOf(today?.charged),
      discharged: numberOf(today?.discharged),
      selfConsumption: numberOf(today?.selfConsumption),
      gridShare: numberOf(today?.gridShare),
    };
  });

  protected readonly sources = computed(() => sourcesOf(this.status.value()));
  protected readonly gridState = computed(() => gridStateOf(this.status.value()));
  protected readonly gridSince = computed(() => this.status.value()?.grid?.since);
  /** HAS-504: the frequency of the grid meter as the service judges it - off means a generator, likely. */
  protected readonly gridFrequency = computed(() => gridFrequencyOf(this.status.value()));

  /** An inverter of the answer by its id; `undefined` while the answer does not name it. */
  private inverterOf(id: string): Inverter | undefined {
    const answer: unknown = this.inverters.value();
    return Array.isArray(answer)
      ? (answer as Inverter[]).find((inverter) => inverter?.id === id)
      : undefined;
  }

  protected readonly solax = computed(() => this.inverterOf('solax'));
  protected readonly sofar = computed(() => this.inverterOf('sofar'));

  protected readonly openAlerts = computed(() => alertsOf(this.alerts.value()));

  // ---- the next planned outage (HAS-438): a summary of the card of the planned outages ----
  protected readonly planned = this.api.watchPlannedOutages();
  protected readonly outageKindLabel = outageKindLabel;
  protected readonly outageScopeLabel = outageScopeLabel;
  protected readonly automationApplies = automationApplies;
  /** The outages announced and not over yet, the soonest first; `undefined` while the answer is no list. */
  protected readonly plannedList = computed(() => {
    const answer: unknown = this.planned.value();
    if (!Array.isArray(answer)) {
      return undefined;
    }
    const now = this.ticker.now();
    const instantOf = (text: string | undefined) => {
      const parsed = parseHouseDateTime(text);
      return parsed === undefined ? undefined : houseInstant(parsed, this.zone);
    };
    // an outage is placed by its start: one without a start that can be read is never "the next"
    return (answer as PlannedOutage[])
      .flatMap((outage) => {
        const start = instantOf(outage.startsAt);
        return start !== undefined && (instantOf(outage.endsAt) ?? start) > now
          ? [{ outage, start }]
          : [];
      })
      .sort((a, b) => a.start - b.start)
      .map(({ outage }) => outage);
  });
  protected readonly nextOutage = computed(() => this.plannedList()?.[0]);
  protected readonly outageList = computed(() => {
    const answer: unknown = this.outages.value()?.answer;
    return Array.isArray(answer)
      ? [...answer].sort((a, b) => String(b?.startedAt).localeCompare(String(a?.startedAt)))
      : undefined;
  });
  /**
   * The newest five outages of the year, five more with every "Show more" (owner, 2026-11-24: a card of dozens of
   * entries says nothing more) - back to five when the year moves on a day.
   */
  protected readonly outagesShown = linkedSignal({
    source: this.outageRange,
    computation: () => OUTAGES_SHOWN,
  });
  protected readonly visibleOutages = computed(() =>
    this.outageList()?.slice(0, this.outagesShown()),
  );

  protected showMoreOutages(): void {
    this.outagesShown.update((shown) => shown + OUTAGES_SHOWN);
  }

  protected readonly runModeLabel = runModeLabel;
  protected readonly runModeAlarming = runModeAlarming;
  protected readonly batteryDirectionLabel = batteryDirectionLabel;
  protected readonly gridDirectionLabel = gridDirectionLabel;
  protected readonly readingSourceLabel = readingSourceLabel;
  protected readonly sourceLabel = sourceLabel;
  protected readonly alertKindLabel = alertKindLabel;
  protected readonly numberOf = numberOf;
  protected readonly describe = describeEnergyError;

  /** A phase above the warning current - coloured, and said in words. */
  protected overloaded(phase: EnergyPhase | undefined): boolean {
    const current = numberOf(phase?.current);
    return current !== undefined && current > PHASE_CURRENT_WARN_AMPERES;
  }

  /** The faults of the SOFAR as a list, `undefined` while the answer says nothing of them. */
  protected faultsOf(inverter: Inverter | undefined): readonly string[] | undefined {
    const faults: unknown = inverter?.faults;
    return Array.isArray(faults)
      ? faults.filter((fault): fault is string => typeof fault === 'string')
      : undefined;
  }

  /** The SOC of the battery, 0 to 100 for the gauge; `undefined` while not known. */
  protected readonly soc = computed(() => {
    const soc = numberOf(this.battery.value()?.soc);
    return soc === undefined ? undefined : Math.min(100, Math.max(0, soc));
  });
}
