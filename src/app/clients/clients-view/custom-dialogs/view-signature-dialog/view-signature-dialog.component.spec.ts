/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { TranslateModule } from '@ngx-translate/core';
import { Subject } from 'rxjs';

import { ClientsService } from 'app/clients/clients.service';
import { ViewSignatureDialogComponent } from './view-signature-dialog.component';

/** Renders the dialog below a parent, as the app does, so only a dialog marked for check is refreshed. */
@Component({
  template: '<mifosx-view-signature-dialog></mifosx-view-signature-dialog>',
  imports: [ViewSignatureDialogComponent]
})
class HostComponent {}

describe('ViewSignatureDialogComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  let image: Subject<any>;
  let clientsService: { getClientSignatureImage: jest.Mock };

  function setup(documents: any[]) {
    image = new Subject<any>();
    clientsService = { getClientSignatureImage: jest.fn(() => image) };
    TestBed.configureTestingModule({
      imports: [
        HostComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        { provide: MatDialogRef, useValue: { close: jest.fn() } },
        { provide: MAT_DIALOG_DATA, useValue: { id: '1', documents } },
        { provide: ClientsService, useValue: clientsService }
      ]
    });
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
  }

  const img = (): HTMLImageElement => fixture.nativeElement.querySelector('img');

  it('shows the signature when the image arrives', async () => {
    setup([{ id: 8, name: 'clientSignature' }]);
    expect(clientsService.getClientSignatureImage).toHaveBeenCalledWith('1', 8);

    const content = new TextEncoder().encode('signature');
    image.next({ type: 'image/png', arrayBuffer: () => Promise.resolve(content.buffer) });
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();

    expect(img().getAttribute('src')).toBe('data:image/png;base64,' + btoa('signature'));
    expect(img().getAttribute('alt')).toBe('labels.alt.Client signature');
  });

  it('offers to upload or draw a signature when the client has none', () => {
    setup([{ id: 9, name: 'passport' }]);

    expect(clientsService.getClientSignatureImage).not.toHaveBeenCalled();
    expect(img()).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('labels.buttons.Upload');
    expect(fixture.nativeElement.textContent).toContain('labels.buttons.Draw');
  });
});
