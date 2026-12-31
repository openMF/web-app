/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { TranslateModule } from '@ngx-translate/core';
import { Subject, of, throwError } from 'rxjs';
import { describe, it, expect, jest, beforeEach } from '@jest/globals';

import { ClientsService } from '../../clients.service';
import { downloadBlob } from 'app/core/utils/file-download.utils';
import { AlertService } from 'app/core/alert/alert.service';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { DocumentPreviewService } from 'app/shared/services/document-preview.service';
import { SpreadsheetPreviewService } from 'app/shared/services/spreadsheet-preview.service';
import { SpreadsheetPreviewDialogComponent } from 'app/shared/documents/spreadsheet-preview-dialog/spreadsheet-preview-dialog.component';
import { VideoPreviewDialogComponent } from 'app/shared/documents/video-preview-dialog/video-preview-dialog.component';
import { captureVideoFrame } from 'app/shared/documents/video.utils';
import { IdentitiesTabComponent } from './identities-tab.component';
import { Dates } from 'app/core/utils/dates';
import { SettingsService } from 'app/settings/settings.service';

jest.mock('app/core/utils/file-download.utils', () => ({
  downloadBlob: jest.fn()
}));

jest.mock('app/shared/documents/video.utils', () => ({
  ...(jest.requireActual('app/shared/documents/video.utils') as object),
  captureVideoFrame: jest.fn()
}));

describe('IdentitiesTabComponent', () => {
  let component: IdentitiesTabComponent;
  let clientsService: jest.Mocked<ClientsService>;
  let documentPreviewService: jest.Mocked<DocumentPreviewService>;
  let spreadsheetPreviewService: jest.Mocked<SpreadsheetPreviewService>;
  let markForCheck: jest.Mock;
  let dialog: { open: jest.Mock };
  let dateUtils: { formatDate: jest.Mock; parseDate: jest.Mock };
  let alertService: { alert: jest.Mock };

  beforeEach(async () => {
    clientsService = {
      addClientIdentifier: jest.fn(() => of({ resourceId: 'identifier-3' })),
      editClientIdentifier: jest.fn(() => of({})),
      deleteClientIdentifier: jest.fn(() => of({ resourceId: 'identifier-1' })),
      uploadClientIdentifierDocument: jest.fn(() => of({ resourceId: 'doc-3' })),
      downloadClientIdentificationDocument: jest.fn(() => of(new Blob(['image'], { type: 'image/png' })))
    } as any;
    spreadsheetPreviewService = {
      load: jest.fn(() =>
        Promise.resolve({
          sheets: [
            { name: 'Sheet1', rows: [['A1']], hiddenRows: 0, hiddenColumns: 0 }
          ],
          truncated: false
        })
      )
    } as any;
    documentPreviewService = {
      isPreviewable: jest.fn(() => true),
      getPreviewType: jest.fn(() => 'image'),
      isGalleryPreviewable: jest.fn(() => true),
      resolvePreviewUrl: jest.fn((document: any, downloadFn: any) => {
        downloadFn(document);
        return Promise.resolve({ url: `blob:${document.id}`, type: 'image' });
      }),
      release: jest.fn()
    } as any;
    dialog = { open: jest.fn() };
    alertService = { alert: jest.fn() };
    dateUtils = {
      formatDate: jest.fn(
        (value: Date) =>
          `formatted:${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(
            value.getDate()
          ).padStart(2, '0')}`
      ),
      parseDate: jest.fn()
    };

    await TestBed.configureTestingModule({
      imports: [
        IdentitiesTabComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        { provide: ClientsService, useValue: clientsService },
        {
          provide: AuthenticationService,
          useValue: { getCredentials: jest.fn(() => ({ permissions: ['ALL_FUNCTIONS'] })) }
        },
        { provide: DocumentPreviewService, useValue: documentPreviewService },
        { provide: SpreadsheetPreviewService, useValue: spreadsheetPreviewService },
        { provide: MatDialog, useValue: dialog },
        { provide: AlertService, useValue: alertService },
        { provide: Dates, useValue: dateUtils },
        { provide: SettingsService, useValue: { dateFormat: 'dd MMMM yyyy', language: { code: 'en' } } },
        {
          provide: ActivatedRoute,
          useValue: {
            parent: {
              snapshot: {
                paramMap: {
                  get: jest.fn(() => 'client-99')
                }
              }
            },
            data: of({ clientIdentities: [], clientIdentifierTemplate: { allowedDocumentTypes: [] } })
          }
        }
      ]
    }).compileComponents();

    const fixture = TestBed.createComponent(IdentitiesTabComponent);
    component = fixture.componentInstance;
    markForCheck = jest.fn();
    (component as any).changeDetectorRef = { markForCheck };
    (component as any).identifiersTable = { renderRows: jest.fn() };
    component.clientIdentifierTemplate = {
      allowedDocumentTypes: [
        {
          id: 5,
          name: 'Passport'
        }
      ]
    };
  });

  it('uses document parentEntityId when resolving a thumbnail', async () => {
    (component as any).setThumbnail({
      id: 'doc-1',
      parentEntityId: 'identifier-1',
      fileName: 'front.png'
    });

    await Promise.resolve();

    expect(clientsService.downloadClientIdentificationDocument).toHaveBeenCalledWith('identifier-1', 'doc-1');
    expect(clientsService.downloadClientIdentificationDocument).not.toHaveBeenCalledWith('client-99', 'doc-1');
    expect(component.previewThumbnails).toEqual({ 'doc-1': 'blob:doc-1' });
    expect(markForCheck).toHaveBeenCalledTimes(1);
  });

  it('falls back to identity id instead of client id when document parentEntityId is absent', async () => {
    (component as any).setThumbnail(
      {
        id: 'doc-2',
        fileName: 'back.png'
      },
      { id: 'identifier-2' }
    );

    await Promise.resolve();

    expect(clientsService.downloadClientIdentificationDocument).toHaveBeenCalledWith('identifier-2', 'doc-2');
    expect(clientsService.downloadClientIdentificationDocument).not.toHaveBeenCalledWith('client-99', 'doc-2');
    expect(component.previewThumbnails).toEqual({ 'doc-2': 'blob:doc-2' });
    expect(markForCheck).toHaveBeenCalledTimes(1);
  });

  it('adds issuance and expiry dates to the create payload using Fineract date settings', () => {
    const issuanceDate = new Date('2026-01-15T00:00:00');
    const expiryDate = new Date('2028-01-15T00:00:00');
    dialog.open.mockReturnValue({
      afterClosed: () =>
        of({
          documentTypeId: 5,
          status: 'Active',
          documentKey: 'A-123',
          description: 'Passport',
          issuanceDate,
          expiryDate
        })
    });

    component.addIdentifier();

    expect(dateUtils.formatDate).toHaveBeenCalledWith(issuanceDate, 'dd MMMM yyyy');
    expect(dateUtils.formatDate).toHaveBeenCalledWith(expiryDate, 'dd MMMM yyyy');
    expect(clientsService.addClientIdentifier).toHaveBeenCalledWith('client-99', {
      documentTypeId: 5,
      status: 'Active',
      documentKey: 'A-123',
      description: 'Passport',
      dateFormat: 'dd MMMM yyyy',
      locale: 'en',
      issuanceDate: 'formatted:2026-01-15',
      expiryDate: 'formatted:2028-01-15'
    });
  });

  it('updates identifier dates without sending status and sends null when optional dates are cleared', () => {
    const identity: any = {
      id: 'identifier-4',
      documentType: { id: 5, name: 'Passport' },
      documentKey: 'OLD',
      description: 'Old value',
      issuanceDate: [
        2026,
        1,
        15
      ],
      expiryDate: [
        2028,
        1,
        15
      ],
      status: 'clientIdentifierStatusType.active'
    };
    dialog.open.mockReturnValue({
      afterClosed: () =>
        of({
          documentTypeId: 5,
          documentKey: 'NEW',
          description: 'New value',
          issuanceDate: '',
          expiryDate: null
        })
    });

    component.editIdentifier(identity);

    expect(clientsService.editClientIdentifier).toHaveBeenCalledWith('client-99', 'identifier-4', {
      documentTypeId: 5,
      documentKey: 'NEW',
      description: 'New value',
      dateFormat: 'dd MMMM yyyy',
      locale: 'en',
      issuanceDate: null,
      expiryDate: null
    });
    expect(identity).toMatchObject({
      description: 'New value',
      documentKey: 'NEW',
      issuanceDate: null,
      expiryDate: null,
      status: 'clientIdentifierStatusType.active'
    });
  });

  it('saves an identifier document under its stored file name', () => {
    const blob = new Blob(['rows'], { type: 'application/vnd.ms-excel' });
    clientsService.downloadClientIdentificationDocument.mockReturnValue(of(blob) as any);

    component.downloadDocument({ id: 'identifier-6' }, { id: 'doc-6', fileName: 'ledger.xlsx' });

    expect(clientsService.downloadClientIdentificationDocument).toHaveBeenCalledWith('identifier-6', 'doc-6');
    expect(downloadBlob).toHaveBeenCalledWith(blob, 'ledger.xlsx');
  });

  it('downloads against the document parentEntityId rather than the client id', () => {
    clientsService.downloadClientIdentificationDocument.mockReturnValue(of(new Blob(['rows'])) as any);

    component.downloadDocument(
      { id: 'identifier-7' },
      { id: 'doc-7', parentEntityId: 'identifier-8', fileName: 'passport.docx' }
    );

    expect(clientsService.downloadClientIdentificationDocument).toHaveBeenCalledWith('identifier-8', 'doc-7');
    expect(clientsService.downloadClientIdentificationDocument).not.toHaveBeenCalledWith('client-99', 'doc-7');
  });

  it('does not request an attachment when the identifier cannot be resolved', () => {
    component.downloadDocument({}, { id: 'doc-9', fileName: 'ledger.xlsx' });

    expect(clientsService.downloadClientIdentificationDocument).not.toHaveBeenCalled();
    expect(downloadBlob).not.toHaveBeenCalled();
  });

  describe('spreadsheet identifier documents', () => {
    beforeEach(() => {
      documentPreviewService.getPreviewType.mockReturnValue('spreadsheet' as never);
      documentPreviewService.isGalleryPreviewable.mockReturnValue(false);
    });

    it('parses the sheet against the identifier id and caches it for the card', async () => {
      const blob = new Blob(['xlsx-bytes']);
      clientsService.downloadClientIdentificationDocument.mockReturnValue(of(blob) as any);
      const document = { id: 'doc-20', parentEntityId: 'identifier-20', fileName: 'ledger.xlsx' };

      (component as any).setThumbnail(document);
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(clientsService.downloadClientIdentificationDocument).toHaveBeenCalledWith('identifier-20', 'doc-20');
      expect(spreadsheetPreviewService.load).toHaveBeenCalledWith(blob, 'ledger.xlsx');
      expect(component.spreadsheetThumbnailRows(document)).toEqual([['A1']]);
      // A spreadsheet must not be resolved as a gallery slide.
      expect(documentPreviewService.resolvePreviewUrl).not.toHaveBeenCalled();
    });

    it('opens the viewer dialog rather than the lightbox', async () => {
      clientsService.downloadClientIdentificationDocument.mockReturnValue(of(new Blob(['xlsx-bytes'])) as any);
      const document = { id: 'doc-21', fileName: 'ledger.xlsx' };

      await component.openDocumentPreview({ id: 'identifier-21', documents: [document] }, document);

      expect(dialog.open).toHaveBeenCalledWith(
        SpreadsheetPreviewDialogComponent,
        expect.objectContaining({ data: expect.objectContaining({ name: 'ledger.xlsx' }) })
      );
    });

    it('does not open a dialog when the identifier cannot be resolved', async () => {
      jest.spyOn(console, 'error').mockImplementation(() => {});
      const document = { id: 'doc-22', fileName: 'ledger.xlsx' };

      await component.openDocumentPreview({}, document);

      expect(clientsService.downloadClientIdentificationDocument).not.toHaveBeenCalled();
      expect(dialog.open).not.toHaveBeenCalled();
    });
  });

  describe('video identifier documents', () => {
    const video = { id: 'doc-30', parentEntityId: 'identifier-30', fileName: 'liveness.webm', size: 1024 };

    beforeEach(() => {
      documentPreviewService.getPreviewType.mockReturnValue('video' as never);
      documentPreviewService.isGalleryPreviewable.mockReturnValue(false);
      jest.mocked(captureVideoFrame).mockReset().mockResolvedValue('data:image/jpeg;base64,ZnJhbWU=');
    });

    it('shows a frame of the video on the card', async () => {
      (component as any).setThumbnail(video);
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(clientsService.downloadClientIdentificationDocument).toHaveBeenCalledWith('identifier-30', 'doc-30');
      expect(captureVideoFrame).toHaveBeenCalledWith('blob:doc-30');
      expect(component.previewThumbnails['doc-30']).toBe('data:image/jpeg;base64,ZnJhbWU=');
    });

    it.each([
      200 * 1024 * 1024,
      undefined
    ])('does not download a video of %s bytes just for its card', (size) => {
      (component as any).setThumbnail({ ...video, size });

      expect(clientsService.downloadClientIdentificationDocument).not.toHaveBeenCalled();
    });

    it.each([
      { leaves: false, downloads: 1 },
      { leaves: true, downloads: 0 }
    ])('starts $downloads downloads when an upload ends (tab left: $leaves)', ({ leaves, downloads }) => {
      const upload = new Subject<any>();
      const identity: any = { id: 'identifier-30', documentType: { id: 5, name: 'Passport' }, documents: [] };
      const file = new File(['clip'], 'liveness.webm', { type: 'video/webm' });
      clientsService.uploadClientIdentifierDocument.mockReturnValue(upload as any);
      dialog.open.mockReturnValue({
        afterClosed: () => of({ documentTypeId: 5, documentKey: 'A-1', description: '', fileName: 'Liveness', file })
      });

      component.editIdentifier(identity);
      if (leaves) {
        component.ngOnDestroy();
      }
      upload.next({ resourceId: 31 });

      expect(identity.documents).toHaveLength(1);
      expect(clientsService.downloadClientIdentificationDocument).toHaveBeenCalledTimes(downloads);
    });

    it('opens the player dialog rather than the lightbox', async () => {
      await component.openDocumentPreview({ id: 'identifier-30', documents: [video] }, video);

      expect(dialog.open).toHaveBeenCalledWith(
        VideoPreviewDialogComponent,
        expect.objectContaining({ data: expect.objectContaining({ name: 'liveness.webm' }) })
      );
      await expect((dialog.open.mock.calls[0][1] as any).data.url).resolves.toBe('blob:doc-30');
    });
  });

  it('keeps identifier edits and reports an error when replacement document upload fails', () => {
    const identity: any = {
      id: 'identifier-5',
      documentType: { id: 5, name: 'Passport' },
      documentKey: 'OLD',
      description: 'Old value',
      status: 'clientIdentifierStatusType.active',
      documents: []
    };
    const replacement = new File(['replacement'], 'replacement.pdf', { type: 'application/pdf' });
    jest.spyOn(console, 'error').mockImplementation(() => {});
    clientsService.uploadClientIdentifierDocument.mockReturnValue(throwError(() => new Error('upload failed')) as any);
    dialog.open.mockReturnValue({
      afterClosed: () =>
        of({
          documentTypeId: 5,
          documentKey: 'NEW',
          description: 'New value',
          issuanceDate: '',
          expiryDate: '',
          fileName: 'replacement.pdf',
          file: replacement
        })
    });

    component.editIdentifier(identity);

    expect(clientsService.editClientIdentifier).toHaveBeenCalled();
    expect(clientsService.uploadClientIdentifierDocument).toHaveBeenCalledWith('identifier-5', expect.any(FormData));
    expect(identity).toMatchObject({
      description: 'New value',
      documentKey: 'NEW'
    });
    expect(alertService.alert).toHaveBeenCalledWith({
      type: 'error',
      message: 'errors.documents.uploadFailed'
    });
  });

  describe('when maker-checker holds the command', () => {
    const held = { commandId: 9, resourceId: null as null, rollbackTransaction: true };
    const file = new File(['scan'], 'scan.pdf', { type: 'application/pdf' });

    it('does not add a row or upload the file for a held create', () => {
      clientsService.addClientIdentifier.mockReturnValue(of(held) as any);
      component.clientIdentities = [];
      dialog.open.mockReturnValue({
        afterClosed: () => of({ documentTypeId: 5, status: 'Active', documentKey: 'A-1', fileName: 'scan', file })
      });

      component.addIdentifier();

      expect(clientsService.uploadClientIdentifierDocument).not.toHaveBeenCalled();
      expect(component.clientIdentities).toEqual([]);
      expect(alertService.alert).toHaveBeenCalledWith(expect.objectContaining({ type: 'Pending Approval' }));
    });

    it('keeps the row unchanged and does not upload the file for a held edit', () => {
      clientsService.editClientIdentifier.mockReturnValue(of(held) as any);
      const identity: any = {
        id: 'identifier-10',
        documentType: { id: 5, name: 'Passport' },
        documentKey: 'OLD',
        description: 'Old value',
        status: 'clientIdentifierStatusType.active',
        documents: []
      };
      dialog.open.mockReturnValue({
        afterClosed: () =>
          of({ documentTypeId: 5, documentKey: 'NEW', description: 'New value', fileName: 'scan', file })
      });

      component.editIdentifier(identity);

      expect(clientsService.uploadClientIdentifierDocument).not.toHaveBeenCalled();
      expect(identity).toMatchObject({ documentKey: 'OLD', description: 'Old value', documents: [] });
    });

    it('keeps the row for a held delete', () => {
      clientsService.deleteClientIdentifier.mockReturnValue(of(held) as any);
      const identity: any = { id: 'identifier-11' };
      component.clientIdentities = [identity];
      dialog.open.mockReturnValue({ afterClosed: () => of({ delete: true }) });

      component.deleteIdentifier('client-99', 'identifier-11', 0);

      expect(clientsService.deleteClientIdentifier).toHaveBeenCalledWith('client-99', 'identifier-11');
      expect(component.clientIdentities).toEqual([identity]);
    });

    it('removes the row for a delete that ran', () => {
      component.clientIdentities = [{ id: 'identifier-12' }];
      dialog.open.mockReturnValue({ afterClosed: () => of({ delete: true }) });

      component.deleteIdentifier('client-99', 'identifier-12', 0);

      expect(component.clientIdentities).toEqual([]);
    });
  });
});
