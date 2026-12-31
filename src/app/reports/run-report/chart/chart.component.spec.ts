/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { TranslateModule } from '@ngx-translate/core';
import { Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

import { ReportsService } from '../../reports.service';
import { ChartData } from '../../common-models/chart-data.model';
import { ChartComponent } from './chart.component';

/** Shows the chart the way Run Report does, so an OnPush chart that is not marked stays hidden. */
@Component({
  template: `@if (showChart) {
    <mifosx-chart [dataObject]="dataObject"></mifosx-chart>
  }`,
  imports: [ChartComponent]
})
class HostComponent {
  showChart = true;
  dataObject = { report: { name: 'Demand' }, formData: { R_officeId: 1 } };
}

describe('ChartComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  let reportData: Subject<ChartData>;
  let drawPieChart: ReturnType<typeof jest.spyOn>;

  const chartData = new ChartData({
    columnHeaders: [
      { columnName: 'Office' },
      { columnName: 'Loans' }
    ],
    data: [{ row: [
          'Head Office',
          12
        ] }]
  });

  const output = (): HTMLElement => fixture.nativeElement.querySelector('canvas').parentElement;

  beforeEach(() => {
    reportData = new Subject<ChartData>();
    // jsdom has no canvas to draw on.
    drawPieChart = jest.spyOn(ChartComponent.prototype, 'setPieChart').mockImplementation(() => {});
    TestBed.configureTestingModule({
      imports: [
        HostComponent,
        TranslateModule.forRoot()
      ],
      providers: [{ provide: ReportsService, useValue: { getChartRunReportData: () => reportData } }]
    });
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('shows the chart when the report is loaded', () => {
    expect(output().style.display).toBe('none');

    reportData.next(chartData);
    fixture.detectChanges();

    expect(drawPieChart).toHaveBeenCalledWith(chartData);
    expect(output().style.display).toBe('block');
  });

  it('does not draw a report that arrives after the chart is closed', () => {
    fixture.componentInstance.showChart = false;
    fixture.changeDetectorRef.markForCheck();
    fixture.detectChanges();

    reportData.next(chartData);

    expect(drawPieChart).not.toHaveBeenCalled();
  });

  it('destroys the chart when it is closed', () => {
    const destroy = jest.fn();
    reportData.next(chartData);
    fixture.debugElement.query(By.directive(ChartComponent)).componentInstance.chart = { destroy };

    fixture.componentInstance.showChart = false;
    fixture.changeDetectorRef.markForCheck();
    fixture.detectChanges();

    expect(destroy).toHaveBeenCalledTimes(1);
  });
});
