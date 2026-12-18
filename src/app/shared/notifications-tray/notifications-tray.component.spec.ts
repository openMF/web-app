/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Component } from '@angular/core';
import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faBell } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule } from '@ngx-translate/core';
import { delay, of } from 'rxjs';

import { NotificationsService } from 'app/notifications/notifications.service';
import { NotificationsTrayComponent } from './notifications-tray.component';

/** The toolbar only hosts the bell. It never redraws the bell by itself. */
@Component({
  template: '<mifosx-notifications-tray></mifosx-notifications-tray>',
  imports: [NotificationsTrayComponent]
})
class ToolbarComponent {}

describe('NotificationsTrayComponent', () => {
  let unread: any[];
  let fixture: ComponentFixture<ToolbarComponent>;

  const badge = () => {
    const button = fixture.nativeElement.querySelector('button');
    return button.classList.contains('mat-badge-hidden')
      ? 'hidden'
      : button.querySelector('.mat-badge-content').textContent;
  };
  const notifications = (count: number) =>
    Array.from({ length: count }, (_, id) => ({ id, content: 'New client created', createdAt: '2026-12-16' }));

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [
        ToolbarComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        {
          provide: NotificationsService,
          useValue: {
            getNotifications: (isRead: boolean) => of({ pageItems: isRead ? [] : unread }).pipe(delay(100))
          }
        }
      ]
    });
    TestBed.inject(FaIconLibrary).addIcons(faBell);
  });

  it('shows the number of unread notifications as soon as they arrive', fakeAsync(() => {
    unread = notifications(3);
    fixture = TestBed.createComponent(ToolbarComponent);
    fixture.detectChanges();
    expect(badge()).toBe('hidden');

    tick(100);
    fixture.detectChanges();

    expect(badge()).toBe('3');
    fixture.destroy();
  }));

  it('updates the number when the next check finds a new notification', fakeAsync(() => {
    unread = notifications(1);
    fixture = TestBed.createComponent(ToolbarComponent);
    fixture.detectChanges();
    tick(100);
    fixture.detectChanges();

    unread = notifications(2);
    tick(60 * 1000 + 100);
    fixture.detectChanges();

    expect(badge()).toBe('2');
    fixture.destroy();
  }));

  it('fetches read and unread notifications once each when it starts', fakeAsync(() => {
    const getNotifications = jest
      .spyOn(TestBed.inject(NotificationsService), 'getNotifications')
      .mockImplementation((isRead: boolean) =>
        of({ pageItems: isRead ? [{ id: 1, isRead: true }] : [{ id: 2, isRead: false }] })
      );
    fixture = TestBed.createComponent(ToolbarComponent);
    fixture.detectChanges();

    expect(getNotifications.mock.calls).toEqual([
      [
        true,
        9
      ],
      [
        false,
        9
      ]
    ]);
    const tray = fixture.debugElement.query(By.directive(NotificationsTrayComponent)).componentInstance;
    expect(tray.readNotifications).toEqual([{ id: 1, isRead: true }]);
    expect(tray.unreadNotifications).toEqual([{ id: 2, isRead: false }]);
    fixture.destroy();
  }));
});
