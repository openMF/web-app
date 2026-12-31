/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TranslateModule } from '@ngx-translate/core';
import { BehaviorSubject, Observable, Subject, of } from 'rxjs';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { TreasuryService } from '../treasury.service';
import { TreasuryUserComponent } from './treasury-user.component';

describe('TreasuryUserComponent', () => {
  let fixture: ComponentFixture<TreasuryUserComponent>;
  let credentials: { userId: number; permissions: string[] } | null;
  let signedIn: BehaviorSubject<boolean>;
  let getUserName: jest.Mock<Observable<string | null>, [number]>;

  const text = () => (fixture.nativeElement as HTMLElement).textContent!;
  const show = (userId: number) => {
    fixture ??= TestBed.createComponent(TreasuryUserComponent);
    fixture.componentRef.setInput('userId', userId);
    fixture.detectChanges();
  };
  const signIn = (next: typeof credentials) => {
    credentials = next;
    signedIn.next(true);
    fixture.detectChanges();
  };

  beforeEach(() => {
    fixture = undefined!;
    credentials = { userId: 4, permissions: ['READ_USER'] };
    signedIn = new BehaviorSubject(true);
    getUserName = jest.fn((id) => of(`Person ${id}`));
    TestBed.configureTestingModule({
      imports: [
        TreasuryUserComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        { provide: TreasuryService, useValue: { getUserName } },
        {
          provide: AuthenticationService,
          useValue: { getCredentials: () => credentials, isAuthenticated$: signedIn }
        }
      ]
    });
  });

  it('never shows the name of the person before while the next one is looked up', () => {
    const names: Record<number, Subject<string | null>> = { 4: new Subject(), 5: new Subject() };
    getUserName.mockImplementation((id) => names[id]);
    show(4);
    names[4].next('Ana Maker');
    fixture.detectChanges();
    expect(text()).toContain('Ana Maker');

    show(5);
    expect(text()).not.toContain('Ana Maker');
    names[5].next('Mariana Checker');
    fixture.detectChanges();
    expect(text()).toContain('Mariana Checker');
  });

  it('marks whoever is signed in now, also after another tab replaced the sign-in', () => {
    show(4);
    expect(text()).toContain('treasury.fields.you');

    signIn({ userId: 9, permissions: ['READ_USER'] });
    expect(text()).not.toContain('treasury.fields.you');

    show(9);
    expect(text()).toContain('treasury.fields.you');
  });

  it('drops the name when the new sign-in may not read users, and looks it up when it may', () => {
    show(4);
    expect(text()).toContain('Person 4');

    signIn({ userId: 9, permissions: [] });
    expect(text()).not.toContain('Person 4');
    expect(text()).toContain('treasury.fields.userNumber');
    expect(getUserName).toHaveBeenCalledTimes(1);

    signIn({ userId: 9, permissions: ['READ_USER'] });
    expect(text()).toContain('Person 4');
    expect(getUserName).toHaveBeenCalledTimes(2);
  });

  it('ignores a name that was requested for the sign-in before', () => {
    const names = [
      new Subject<string | null>(),
      new Subject<string | null>()
    ];
    getUserName.mockReturnValueOnce(names[0]).mockReturnValueOnce(names[1]);
    show(4);
    signIn({ userId: 9, permissions: ['READ_USER'] });

    names[0].next('Ana Maker');
    fixture.detectChanges();
    expect(text()).not.toContain('Ana Maker');
    names[1].next('Mariana Checker');
    fixture.detectChanges();
    expect(text()).toContain('Mariana Checker');
  });
});
