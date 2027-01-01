/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { Component, EventEmitter, Input, Output, forwardRef } from '@angular/core';
import { FormControl, FormGroup } from '@angular/forms';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router } from '@angular/router';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { fas } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule } from '@ngx-translate/core';
import { of, Subject, throwError } from 'rxjs';
import { Dates } from 'app/core/utils/dates';
import { GroupsService } from 'app/groups/groups.service';
import { SettingsService } from 'app/settings/settings.service';
import { SavingsService } from '../../savings.service';
import { SavingsAccountChargesStepComponent } from '../../savings-account-stepper/savings-account-charges-step/savings-account-charges-step.component';
import { SavingsAccountDetailsStepComponent } from '../../savings-account-stepper/savings-account-details-step/savings-account-details-step.component';
import { SavingsAccountPreviewStepComponent } from '../../savings-account-stepper/savings-account-preview-step/savings-account-preview-step.component';
import { SavingsAccountTermsStepComponent } from '../../savings-account-stepper/savings-account-terms-step/savings-account-terms-step.component';
import { SavingsActiveClientMembersComponent } from '../../savings-account-stepper/savings-active-client-members/savings-active-client-members.component';
import { CreateGsimAccountComponent } from './create-gsim-account.component';

describe('CreateGsimAccountComponent', () => {
  let router: { navigate: jest.Mock };
  let savingsService: { createGsimAcccount: jest.Mock };
  let groupsService: { getGSIMAccountsData: jest.Mock };

  /** Builds the component with the given number of selected group members. */
  function create(memberCount: number): CreateGsimAccountComponent {
    router = { navigate: jest.fn() };
    // POST /savingsaccounts/gsim answers with the savings id of the last member and the id of the GSIM account
    savingsService = { createGsimAcccount: jest.fn().mockReturnValue(of({ resourceId: 21, gsimId: 3 })) };
    groupsService = {
      getGSIMAccountsData: jest.fn().mockReturnValue(
        of([
          { gsimId: 1, accountNumber: '000000014' },
          { gsimId: 3, accountNumber: '000000019' }
        ])
      )
    };
    TestBed.configureTestingModule({
      providers: [
        {
          provide: ActivatedRoute,
          useValue: { data: of({ savingsAccountTemplate: { groupId: 6 }, groupsData: { activeClientMembers: [] } }) }
        },
        { provide: Router, useValue: router },
        { provide: SavingsService, useValue: savingsService },
        { provide: GroupsService, useValue: groupsService },
        { provide: SettingsService, useValue: { language: { code: 'en' }, dateFormat: 'dd MMMM yyyy' } },
        { provide: Dates, useValue: { formatDate: (): string => '20 October 2026' } }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new CreateGsimAccountComponent());
    const members = Array.from({ length: memberCount }, (_, index) => ({ id: index + 8, selected: true }));
    component.savingsActiveClientMembers = { selectedClientMembers: { selectedMembers: members } } as any;
    component.savingsAccountDetailsStep = {
      savingsAccountDetails: { productId: 1, submittedOnDate: new Date() }
    } as any;
    component.savingsAccountTermsStep = { savingsAccountTerms: {} } as any;
    component.savingsAccountChargesStep = { savingsAccountCharges: { charges: [] } } as any;
    // the preview step reads savingsAccount, which takes the selection from the members step
    expect(component.savingsAccount.productId).toBe(1);
    return component;
  }

  it('links all members to one application: the first is the parent and the last one closes it', () => {
    const bodies = create(3).buildRequestData();

    expect(bodies.map((body) => body.clientId)).toEqual([
      8,
      9,
      10
    ]);
    expect(bodies.map((body) => body.isParentAccount)).toEqual([
      true,
      false,
      false
    ]);
    expect(bodies.map((body) => body.lastApplication)).toEqual([
      undefined,
      undefined,
      true
    ]);
    expect(new Set(bodies.map((body) => body.applicationId)).size).toBe(1);
    expect(bodies[0].applicationId).toBeGreaterThan(0);
  });

  it('marks a single-member application as both parent and last', () => {
    const [body] = create(1).buildRequestData();

    expect(body.isParentAccount).toBe(true);
    expect(body.lastApplication).toBe(true);
  });

  it('uses a new application id for every application', () => {
    const first = create(1).buildRequestData()[0].applicationId;
    TestBed.resetTestingModule();

    expect(create(1).buildRequestData()[0].applicationId).not.toBe(first);
  });

  it('opens the new GSIM account by its account number after submitting', () => {
    const component = create(3);

    component.submit();

    expect(savingsService.createGsimAcccount).toHaveBeenCalledWith({ clientArray: expect.any(Array) });
    expect(groupsService.getGSIMAccountsData).toHaveBeenCalledWith(6);
    expect(router.navigate).toHaveBeenCalledWith(
      [
        '../',
        '000000019'
      ],
      expect.anything()
    );
  });

  it('opens the group page when the new GSIM account is not in the list', () => {
    const component = create(3);
    groupsService.getGSIMAccountsData.mockReturnValue(of([{ gsimId: 1, accountNumber: '000000014' }]));

    component.submit();

    expect(router.navigate).toHaveBeenCalledWith([
      '/groups',
      6,
      'general'
    ]);
  });

  it('opens the group page when loading the GSIM accounts fails after they were created', () => {
    const component = create(3);
    groupsService.getGSIMAccountsData.mockReturnValue(throwError(() => new Error('lookup failed')));

    component.submit();

    expect(router.navigate).toHaveBeenCalledWith([
      '/groups',
      6,
      'general'
    ]);
  });
});

const GSIM_MEMBERS = [
  { id: 7, selected: true },
  { id: 8, selected: true }
];

describe('CreateGsimAccountComponent submit', () => {
  let gsimAnswer: Subject<any>;
  let savingsService: { createGsimAcccount: jest.Mock };
  let router: { navigate: jest.Mock };

  function createComponent(): CreateGsimAccountComponent {
    gsimAnswer = new Subject<any>();
    savingsService = { createGsimAcccount: jest.fn(() => gsimAnswer) };
    router = { navigate: jest.fn() };
    TestBed.configureTestingModule({
      providers: [
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({ savingsAccountTemplate: { groupId: 2 }, groupsData: { activeClientMembers: GSIM_MEMBERS } })
          }
        },
        { provide: Router, useValue: router },
        { provide: SavingsService, useValue: savingsService },
        {
          provide: GroupsService,
          useValue: { getGSIMAccountsData: jest.fn(() => of([{ gsimId: 3, accountNumber: '000000012' }])) }
        },
        { provide: SettingsService, useValue: { language: { code: 'en' }, dateFormat: 'dd MMMM yyyy' } },
        { provide: Dates, useValue: { formatDate: (): string => '01 January 2027' } }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new CreateGsimAccountComponent());
    component.savingsActiveClientMembers = { selectedClientMembers: { selectedMembers: GSIM_MEMBERS } } as any;
    component.savingsAccountDetailsStep = {
      savingsAccountDetails: { productId: 1, submittedOnDate: new Date(2027, 0, 1) }
    } as any;
    component.savingsAccountTermsStep = { savingsAccountTerms: {} } as any;
    component.savingsAccountChargesStep = { savingsAccountCharges: { charges: [] } } as any;
    // submit() takes the selection from the members step, as the preview step does through savingsAccount
    expect(component.savingsAccount.productId).toBe(1);
    return component;
  }

  it('sends one GSIM application when Submit is clicked again before Fineract answers', () => {
    const component = createComponent();

    component.submit();
    component.submit();

    expect(savingsService.createGsimAcccount).toHaveBeenCalledTimes(1);
    expect(component.isSubmitting()).toBe(true);

    gsimAnswer.next({ groupId: 2, savingsId: 14, gsimId: 3 });
    expect(router.navigate).toHaveBeenCalledWith(
      [
        '../',
        '000000012'
      ],
      expect.anything()
    );
  });

  it('sends nothing more after the GSIM account was created, while the page is still open', () => {
    const component = createComponent();

    component.submit();
    gsimAnswer.next({ groupId: 2, savingsId: 14, gsimId: 3 });
    component.submit();

    expect(savingsService.createGsimAcccount).toHaveBeenCalledTimes(1);
  });

  it('lets the officer send the application again after Fineract refuses it', () => {
    const component = createComponent();

    component.submit();
    gsimAnswer.error({ status: 400 });

    expect(component.isSubmitting()).toBe(false);
    component.submit();
    expect(savingsService.createGsimAcccount).toHaveBeenCalledTimes(2);
    const sentMembers = savingsService.createGsimAcccount.mock.calls.map(([gsimData]) =>
      gsimData.clientArray.map((body: any) => body.clientId)
    );
    expect(sentMembers[1]).toEqual(sentMembers[0]);
  });
});

/** Stands in for the Details step, with a valid form. */
@Component({
  selector: 'mifosx-savings-account-details-step',
  template: '',
  providers: [{ provide: SavingsAccountDetailsStepComponent, useExisting: forwardRef(() => DetailsStepStub) }]
})
class DetailsStepStub {
  @Input() savingsAccountTemplate: any;
  @Output() savingsAccountProductTemplate = new EventEmitter<any>();
  savingsAccountDetailsForm = new FormGroup({});
  savingsAccountDetails = { productId: 1, submittedOnDate: new Date(2027, 0, 1) };
}

/** Stands in for the Terms step, with a valid form. */
@Component({
  selector: 'mifosx-savings-account-terms-step',
  template: '',
  providers: [{ provide: SavingsAccountTermsStepComponent, useExisting: forwardRef(() => TermsStepStub) }]
})
class TermsStepStub {
  @Input() savingsAccountProductTemplate: any;
  savingsAccountTermsForm = new FormGroup({ currencyCode: new FormControl('USD') });
  savingsAccountTerms = {};
}

/** Stands in for the Charges step, with no charges. */
@Component({
  selector: 'mifosx-savings-account-charges-step',
  template: '',
  providers: [{ provide: SavingsAccountChargesStepComponent, useExisting: forwardRef(() => ChargesStepStub) }]
})
class ChargesStepStub {
  @Input() savingsAccountProductTemplate: any;
  @Input() savingsAccountTemplate: any;
  @Input() currencyCode: any;
  @Input() activeClientMembers: any;
  savingsAccountCharges = { charges: [] as any[] };
}

/** Stands in for the members step, with both members picked. */
@Component({
  selector: 'mifosx-savings-active-client-members',
  template: '',
  providers: [{ provide: SavingsActiveClientMembersComponent, useExisting: forwardRef(() => MembersStepStub) }]
})
class MembersStepStub {
  @Input() activeClientMembers: any;
  selectedClientMembers = { selectedMembers: GSIM_MEMBERS };
}

/** Stands in for the Preview step: like the real one, its Submit is disabled while `submitting` is set. */
@Component({
  selector: 'mifosx-savings-account-preview-step',
  template: '<button type="button" [disabled]="submitting" (click)="submitEvent.emit()">Submit</button>'
})
class PreviewStepStub {
  @Input() savingsAccountProductTemplate: any;
  @Input() savingsAccountTemplate: any;
  @Input() savingsAccountTermsForm: any;
  @Input() savingsAccount: any;
  @Input() activeClientMembers: any;
  @Input() submitting = false;
  @Output() submitEvent = new EventEmitter<void>();
}

describe('CreateGsimAccountComponent Submit on the Preview step', () => {
  it('turns Submit off while the application is sent, and on again after Fineract refuses it', () => {
    const gsimAnswer = new Subject<any>();
    const savingsService = { createGsimAcccount: jest.fn(() => gsimAnswer) };
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        provideNoopAnimations(),
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({ savingsAccountTemplate: { groupId: 2 }, groupsData: { activeClientMembers: GSIM_MEMBERS } })
          }
        },
        { provide: Router, useValue: { navigate: jest.fn() } },
        { provide: SavingsService, useValue: savingsService },
        { provide: GroupsService, useValue: { getGSIMAccountsData: jest.fn(() => of([])) } },
        { provide: SettingsService, useValue: { language: { code: 'en' }, dateFormat: 'dd MMMM yyyy' } },
        { provide: Dates, useValue: { formatDate: (): string => '01 January 2027' } }
      ]
    });
    TestBed.overrideComponent(CreateGsimAccountComponent, {
      remove: {
        imports: [
          SavingsAccountDetailsStepComponent,
          SavingsAccountTermsStepComponent,
          SavingsAccountChargesStepComponent,
          SavingsActiveClientMembersComponent,
          SavingsAccountPreviewStepComponent
        ]
      },
      add: {
        imports: [
          DetailsStepStub,
          TermsStepStub,
          ChargesStepStub,
          MembersStepStub,
          PreviewStepStub
        ]
      }
    });
    TestBed.inject(FaIconLibrary).addIconPacks(fas);
    const fixture = TestBed.createComponent(CreateGsimAccountComponent);
    fixture.detectChanges();
    const submit = (): HTMLButtonElement =>
      fixture.debugElement.query(By.directive(PreviewStepStub)).nativeElement.querySelector('button');

    expect(submit().disabled).toBe(false);
    submit().click();
    fixture.detectChanges();
    expect(submit().disabled).toBe(true);
    expect(savingsService.createGsimAcccount).toHaveBeenCalledTimes(1);

    gsimAnswer.error({ status: 400 });
    fixture.detectChanges();
    expect(submit().disabled).toBe(false);
  });
});
