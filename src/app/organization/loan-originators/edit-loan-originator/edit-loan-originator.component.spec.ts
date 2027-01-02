/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { of } from 'rxjs';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { LoanOriginator } from 'app/loans/models/loan-account.model';
import { OrganizationService } from '../../organization.service';
import { EditLoanOriginatorComponent } from './edit-loan-originator.component';

describe('EditLoanOriginatorComponent', () => {
  let fixture: ComponentFixture<EditLoanOriginatorComponent>;
  let component: EditLoanOriginatorComponent;
  let organizationService: { updateLoanOriginator: jest.Mock };
  let router: Router;
  let route: ActivatedRoute;

  const templateData = {
    externalId: 'generated-template-uuid',
    statusOptions: [
      'ACTIVE',
      'PENDING'
    ],
    originatorTypeOptions: [
      { id: 1, name: 'Merchant' },
      { id: 2, name: 'Broker' }
    ],
    channelTypeOptions: [
      { id: 5, name: 'Online' },
      { id: 6, name: 'Branch' }
    ]
  };

  const savedOriginator: LoanOriginator = {
    id: 7,
    externalId: 'orig1',
    name: 'City Motors',
    status: 'ACTIVE',
    originatorType: { id: 1, name: 'Merchant', active: true, description: '', mandatory: false },
    channelType: { id: 5, name: 'Online', active: true, description: '', mandatory: false }
  };

  async function createComponent(loanOriginatorData: LoanOriginator): Promise<void> {
    organizationService = {
      updateLoanOriginator: jest.fn(() => of({ resourceId: loanOriginatorData.id }))
    };

    await TestBed.configureTestingModule({
      imports: [
        EditLoanOriginatorComponent,
        NoopAnimationsModule,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({
              loanOriginatorData,
              loanOriginatorsTemplateData: templateData
            })
          }
        },
        { provide: OrganizationService, useValue: organizationService },
        {
          provide: AuthenticationService,
          useValue: { getCredentials: () => ({ permissions: ['ALL_FUNCTIONS'] }) }
        }
      ]
    }).compileComponents();

    router = TestBed.inject(Router);
    route = TestBed.inject(ActivatedRoute);
    fixture = TestBed.createComponent(EditLoanOriginatorComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  it('fills externalId from the saved loan originator instead of the template', async () => {
    await createComponent(savedOriginator);

    const externalIdControl = component.loanOriginatorForm?.get('externalId');
    const externalIdInput: HTMLInputElement | null = fixture.nativeElement.querySelector(
      'input[formControlName="externalId"]'
    );

    expect(externalIdControl?.disabled).toBe(true);
    expect(externalIdControl?.value).toBe('orig1');
    expect(externalIdInput?.value).toBe('orig1');
  });

  it('omits externalId from the update payload and navigates back on submit', async () => {
    await createComponent(savedOriginator);
    const navigateSpy = jest.spyOn(router, 'navigate').mockResolvedValue(true);

    component.loanOriginatorForm?.patchValue({ name: 'City Motors Updated' });
    component.submit();

    expect(organizationService.updateLoanOriginator).toHaveBeenCalledWith(7, {
      name: 'City Motors Updated',
      status: 'ACTIVE',
      originatorTypeId: 1,
      channelTypeId: 5
    });
    expect(navigateSpy).toHaveBeenCalledWith(['../..'], { relativeTo: route });
  });

  it('handles loan originators without optional originatorType or channelType', async () => {
    await createComponent({
      id: 9,
      externalId: 'orig2',
      name: 'Partner Bank',
      status: 'PENDING'
    });

    expect(component.loanOriginatorForm?.get('externalId')?.value).toBe('orig2');
    expect(component.loanOriginatorForm?.get('originatorTypeId')?.value).toBeNull();
    expect(component.loanOriginatorForm?.get('channelTypeId')?.value).toBeNull();
  });
});
