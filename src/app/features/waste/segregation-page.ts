import { ChangeDetectionStrategy, Component } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';

import { SEGREGATION_RULES } from './segregation-rules';

/**
 * The segregation cheat sheet (HAS-628), a sub-page of Waste for every member: a card per bag of the leaflet in its
 * colour, with what goes in, what does not and what to remember. Texts alone - no call of the backend, so it opens
 * while the house is out of reach too.
 */
@Component({
  selector: 'app-segregation-page',
  imports: [MatButtonModule, MatCardModule, MatIconModule, RouterLink, TranslocoDirective],
  template: `
    <ng-container *transloco="let t">
      <header class="page-header">
        <h1>{{ t('waste.guide.title') }}</h1>
        <a matButton="outlined" routerLink="/waste" data-testid="segregation-back">
          <mat-icon>arrow_back</mat-icon>{{ t('waste.guide.back') }}
        </a>
      </header>

      <!-- the one note of the leaflet that is about every collection, not about a bag -->
      <mat-card
        appearance="outlined"
        class="complaint card--domain"
        data-testid="segregation-complaint"
      >
        <mat-card-content>
          <mat-icon aria-hidden="true">info</mat-icon>
          <p>{{ t('waste.guide.complaint') }}</p>
        </mat-card-content>
      </mat-card>

      <div class="cards">
        @for (rule of rules; track rule.id) {
          <mat-card
            appearance="outlined"
            class="card card--domain"
            data-testid="segregation-card"
            [attr.data-rule]="rule.id"
          >
            <mat-card-header>
              <div
                mat-card-avatar
                class="domain-badge"
                [style.--app-domain]="rule.colour"
                [style.--app-on-domain]="rule.onColour"
              >
                <mat-icon>{{ rule.icon }}</mat-icon>
              </div>
              <mat-card-title>{{ t(rule.title) }}</mat-card-title>
              @if (rule.collectedAs; as collection) {
                <mat-card-subtitle
                  >{{ t('waste.guide.collectedAs') }}&ngsp;{{ t(collection) }}</mat-card-subtitle
                >
              }
            </mat-card-header>
            <mat-card-content>
              <section class="in">
                <h3>
                  <mat-icon aria-hidden="true">check_circle</mat-icon>{{ t('waste.guide.in') }}
                </h3>
                <ul>
                  @for (item of rule.goesIn; track item) {
                    <li>{{ t(item) }}</li>
                  }
                </ul>
              </section>
              <section class="out">
                <h3><mat-icon aria-hidden="true">cancel</mat-icon>{{ t('waste.guide.out') }}</h3>
                <ul>
                  @for (item of rule.staysOut; track item) {
                    <li>{{ t(item) }}</li>
                  }
                </ul>
              </section>
              @if (rule.remember.length > 0) {
                <section class="remember">
                  <h3>
                    <mat-icon aria-hidden="true">lightbulb</mat-icon>{{ t('waste.guide.remember') }}
                  </h3>
                  <ul>
                    @for (item of rule.remember; track item) {
                      <li>{{ t(item) }}</li>
                    }
                  </ul>
                </section>
              }
            </mat-card-content>
          </mat-card>
        }
      </div>
    </ng-container>
  `,
  styleUrl: './segregation-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SegregationPage {
  protected readonly rules = SEGREGATION_RULES;
}
