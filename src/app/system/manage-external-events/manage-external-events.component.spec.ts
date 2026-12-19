/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { of } from 'rxjs';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { SystemService } from '../system.service';
import { ManageExternalEventsComponent } from './manage-external-events.component';

describe('ManageExternalEventsComponent', () => {
  let component: ManageExternalEventsComponent;
  let fixture: ComponentFixture<ManageExternalEventsComponent>;

  const shownEvents = () =>
    Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll('td.mat-column-eventType')).map((cell) =>
      cell.textContent.trim()
    );

  const clickHeader = (column: string) => {
    fixture.nativeElement.querySelector(`th.mat-column-${column}`).click();
    fixture.detectChanges();
  };

  const typeFilter = (value: string) => {
    const input: HTMLInputElement = fixture.nativeElement.querySelector('input[matInput]');
    input.value = value;
    input.dispatchEvent(new Event('keyup'));
    fixture.detectChanges();
  };

  const changeLanguage = (language: string) => {
    TestBed.inject(TranslateService).use(language);
    fixture.detectChanges();
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [
        ManageExternalEventsComponent,
        NoopAnimationsModule,
        TranslateModule.forRoot()
      ],
      providers: [
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({
              events: {
                externalEventConfiguration: [
                  { type: 'LoanApprovedBusinessEvent', enabled: true },
                  { type: 'ClientCreateBusinessEvent', enabled: false },
                  { type: 'SavingsCloseBusinessEvent', enabled: true }
                ]
              }
            })
          }
        },
        { provide: SystemService, useValue: { putExternalEventConfiguration: jest.fn() } },
        {
          provide: AuthenticationService,
          useValue: { getCredentials: () => ({ permissions: ['ALL_FUNCTIONS'] }) }
        }
      ]
    }).compileComponents();

    const translateService = TestBed.inject(TranslateService);
    translateService.setTranslation('en', {
      labels: {
        text: {
          LoanApprovedBusinessEvent: 'Loan Approved Business Event',
          ClientCreateBusinessEvent: 'Client Create Business Event',
          SavingsCloseBusinessEvent: 'Savings Close Business Event'
        }
      }
    });
    translateService.setTranslation('es', {
      labels: {
        text: {
          LoanApprovedBusinessEvent: 'Préstamo aprobado',
          ClientCreateBusinessEvent: 'Nuevo cliente',
          SavingsCloseBusinessEvent: 'Ahorros cerrados'
        }
      }
    });
    translateService.use('en');

    fixture = TestBed.createComponent(ManageExternalEventsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('sorts by the event name shown in the table', () => {
    clickHeader('eventType');
    expect(shownEvents()).toEqual([
      'Client Create Business Event',
      'Loan Approved Business Event',
      'Savings Close Business Event'
    ]);

    clickHeader('eventType');
    expect(shownEvents()[0]).toBe('Savings Close Business Event');
  });

  it('sorts by status', () => {
    clickHeader('status');
    expect(shownEvents()[0]).toBe('Client Create Business Event');

    clickHeader('status');
    expect(shownEvents()[2]).toBe('Client Create Business Event');
  });

  it('filters by the event name shown in the table', () => {
    typeFilter('Client Create');
    expect(shownEvents()).toEqual(['Client Create Business Event']);
  });

  it('still filters by the event type value', () => {
    typeFilter('SavingsClose');
    expect(shownEvents()).toEqual(['Savings Close Business Event']);
  });

  it('shows every event again when the filter is cleared', () => {
    typeFilter('Client Create');
    typeFilter('');
    expect(component.dataSource.filteredData).toHaveLength(3);
  });

  it('sorts again when the language changes', () => {
    clickHeader('eventType');
    changeLanguage('es');
    expect(shownEvents()).toEqual([
      'Ahorros cerrados',
      'Nuevo cliente',
      'Préstamo aprobado'
    ]);
  });

  it('filters again when the language changes and keeps unsaved changes', () => {
    component.dataSource.data[0].enabled = false;
    typeFilter('Loan Approved');
    expect(shownEvents()).toHaveLength(1);

    changeLanguage('es');
    expect(shownEvents()).toEqual([]);
    expect(component.dataSource.data[0].enabled).toBe(false);
  });
});
