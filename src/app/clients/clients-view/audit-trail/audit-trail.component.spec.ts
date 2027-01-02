/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe } from '@angular/common';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute } from '@angular/router';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { TranslateModule } from '@ngx-translate/core';
import { signal } from '@angular/core';
import { Subject, of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { AlertService } from 'app/core/alert/alert.service';
import { SettingsService } from 'app/settings/settings.service';
import { CreditBureauService } from 'app/credit-bureau/credit-bureau.service';
import { AuditTrailComponent } from './audit-trail.component';

describe('AuditTrailComponent', () => {
  let fixture: ComponentFixture<AuditTrailComponent>;
  let component: AuditTrailComponent;
  let sessionEnded$: Subject<void>;
  let isSignedIn: ReturnType<typeof signal<boolean>>;
  let getAuditTrail: jest.Mock;
  let alertService: { alert: jest.Mock };

  beforeEach(async () => {
    sessionEnded$ = new Subject<void>();
    isSignedIn = signal(true);
    getAuditTrail = jest.fn();
    alertService = { alert: jest.fn() };

    await TestBed.configureTestingModule({
      imports: [
        AuditTrailComponent,
        NoopAnimationsModule,
        TranslateModule.forRoot()
      ],
      providers: [
        { provide: ActivatedRoute, useValue: { parent: { snapshot: { params: { clientId: '10' } } } } },
        DatePipe,
        { provide: AlertService, useValue: alertService },
        { provide: SettingsService, useValue: { dateFormat: 'dd MMMM yyyy', language: { code: 'en' } } },
        {
          provide: CreditBureauService,
          useValue: {
            isSignedIn: isSignedIn.asReadonly(),
            username: signal('officer').asReadonly(),
            sessionEnded$: sessionEnded$.asObservable(),
            getAuditTrail,
            signOut: jest.fn(() => {
              isSignedIn.set(false);
              sessionEnded$.next();
            })
          }
        }
      ]
    }).compileComponents();
  });

  it('keeps the load pipeline alive after a 403 error so subsequent sign-in can load entries', () => {
    getAuditTrail.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 403 }))).mockReturnValueOnce(
      of({
        _embedded: {
          auditEntryDTOList: [
            {
              id: 1,
              clientId: 10,
              action: 'READ',
              entityType: 'BUREAU',
              performedBy: 'compliance_user',
              requestId: 'req-1',
              result: 'SUCCESS',
              durationMs: 12,
              createdAt: '2026-08-01T10:00:00Z'
            }
          ]
        },
        page: { size: 10, totalElements: 1, totalPages: 1, number: 0 }
      })
    );

    fixture = TestBed.createComponent(AuditTrailComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();

    expect(alertService.alert).toHaveBeenCalledTimes(1);
    expect(component.isLoading).toBe(false);
    expect(component.entries).toEqual([]);

    component.onSignedIn();
    expect(getAuditTrail).toHaveBeenCalledTimes(2);
    expect(component.entries.length).toBe(1);
    expect(component.totalElements).toBe(1);
  });

  it('clears retained entries on service-initiated sign-out and ignores late responses', () => {
    const pending$ = new Subject<any>();
    getAuditTrail
      .mockReturnValueOnce(
        of({
          _embedded: {
            auditEntryDTOList: [
              {
                id: 1,
                clientId: 10,
                action: 'READ',
                entityType: 'BUREAU',
                performedBy: 'user_a',
                requestId: 'req-a',
                result: 'SUCCESS',
                durationMs: 10,
                createdAt: '2026-08-01T10:00:00Z'
              }
            ]
          },
          page: { size: 10, totalElements: 1, totalPages: 1, number: 0 }
        })
      )
      .mockReturnValueOnce(pending$.asObservable());

    fixture = TestBed.createComponent(AuditTrailComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    expect(component.entries.length).toBe(1);

    // Start a second request that completes after automatic sign-out.
    component.applyFilter();
    isSignedIn.set(false);
    sessionEnded$.next();

    expect(component.entries).toEqual([]);
    expect(component.totalElements).toBe(0);
    expect(component.isLoading).toBe(false);

    pending$.next({
      _embedded: {
        auditEntryDTOList: [
          {
            id: 2,
            clientId: 10,
            action: 'READ',
            entityType: 'BUREAU',
            performedBy: 'user_a_late',
            requestId: 'req-late',
            result: 'SUCCESS',
            durationMs: 10,
            createdAt: '2026-08-01T11:00:00Z'
          }
        ]
      },
      page: { size: 10, totalElements: 1, totalPages: 1, number: 0 }
    });
    expect(component.entries).toEqual([]);
  });
});
