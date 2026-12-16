/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { of } from 'rxjs';

import { NotificationsService } from 'app/notifications/notifications.service';
import { NotificationsTrayComponent } from './notifications-tray.component';

describe('NotificationsTrayComponent', () => {
  let getNotifications: jest.Mock;

  beforeEach(async () => {
    getNotifications = jest.fn((isRead: boolean) =>
      of({ pageItems: isRead ? [{ id: 1, isRead: true }] : [{ id: 2, isRead: false }] })
    );
    await TestBed.configureTestingModule({
      imports: [NotificationsTrayComponent],
      providers: [
        { provide: NotificationsService, useValue: { getNotifications } },
        { provide: Router, useValue: {} }
      ]
    })
      .overrideComponent(NotificationsTrayComponent, { set: { template: '', imports: [] } })
      .compileComponents();
  });

  it('fetches read and unread notifications once each when it starts', () => {
    const fixture = TestBed.createComponent(NotificationsTrayComponent);
    fixture.componentInstance.ngOnInit();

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
    expect(fixture.componentInstance.readNotifications).toEqual([{ id: 1, isRead: true }]);
    expect(fixture.componentInstance.unreadNotifications).toEqual([{ id: 2, isRead: false }]);

    fixture.componentInstance.ngOnDestroy();
  });
});
