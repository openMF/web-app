/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Pipe,
  PipeTransform,
  computed,
  inject,
  input,
  viewChild
} from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { SharedModule } from 'app/shared/shared.module';
import { DateFormatPipe } from '@pipes/date-format.pipe';
import { AccountMoneyPipe } from 'app/clients/clients-view/account-management/account-money.pipe';
import { InvestmentCodePipe, InvestmentFeedbackComponent } from '../investment-feedback.component';
import { SimulationResult, SimulationStatus } from './investment-simulator.models';

/** Exact backend decimals with locale grouping; a missing value reads "Unavailable", never zero. */
@Pipe({ name: 'simulationMoney', standalone: true, pure: false })
export class SimulationMoneyPipe extends AccountMoneyPipe implements PipeTransform {
  private readonly labels = inject(TranslateService);
  override transform(value: string | null | undefined, currency?: string, digits?: number | null): string {
    return value == null
      ? this.labels.instant('Investment.simulator.unavailable')
      : super.transform(value, currency, digits ?? undefined);
  }
  /** Projected values can exceed the 13 integer digits allowed for request input; only the scale is bounded. */
  protected override accepts(value: string, digits?: number): boolean {
    const match = /^-?\d+(?:\.(\d+))?$/.exec(value);
    return !!match && (match[1] ?? '').replace(/0+$/, '').length <= (digits ?? 6);
  }
}

let nextResultId = 0;
@Component({
  selector: 'mifosx-investment-simulation-result',
  standalone: true,
  imports: [
    SharedModule,
    DateFormatPipe,
    InvestmentCodePipe,
    InvestmentFeedbackComponent,
    SimulationMoneyPipe
  ],
  templateUrl: './investment-simulation-result.component.html',
  styleUrls: [
    '../investment-products.scss',
    './investment-simulator.component.scss'
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class InvestmentSimulationResultComponent {
  readonly result = input.required<SimulationResult>();
  readonly productName = input<string | null>(null);
  /** A stored history snapshot, displayed as originally calculated. */
  readonly stored = input(false);
  readonly headingId = 'investment-simulation-result-' + nextResultId++;
  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');
  readonly digits = computed(() => this.result().calculationConvention?.currencyDigits ?? null);
  readonly firstRate = computed(() => this.result().cycles[0]?.rateSelection ?? null);
  readonly renewals = computed(
    () => this.result().request.requestedReinvestmentCount > 0 || this.result().cycles.length > 1
  );
  readonly scheduledCycles = computed(() =>
    this.result().cycles.filter((cycle) => cycle.paymentSchedule.length || cycle.accrualSchedule.length)
  );
  readonly tone = computed(() => tone(this.result().status));
  readonly cycleColumns = [
    'cycle',
    'start',
    'maturity',
    'principal',
    'rate',
    'interest',
    'capitalized',
    'closing',
    'status'
  ];
  readonly paymentColumns = [
    'number',
    'date',
    'interest',
    'capitalized',
    'principal',
    'status'
  ];
  readonly accrualColumns = [
    'number',
    'start',
    'end',
    'posting',
    'interest'
  ];
  focus(): void {
    this.heading()?.nativeElement.focus();
  }
}
function tone(status: SimulationStatus): 'complete' | 'partial' | 'blocked' {
  return status === 'COMPLETE_GROSS_PROJECTION' ? 'complete' : status === 'PARTIAL_PROJECTION' ? 'partial' : 'blocked';
}
