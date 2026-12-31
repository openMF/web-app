/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NgZone } from '@angular/core';
import { DatePipe } from '@angular/common';
import { MatDialog } from '@angular/material/dialog';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faDownload, faExchangeAlt, faEye, faFile, faPlus, faTimes } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule } from '@ngx-translate/core';
import { Subject, of } from 'rxjs';
import { describe, it, expect, jest, beforeEach, afterEach } from '@jest/globals';

import { ClientsService } from 'app/clients/clients.service';
import { downloadBlob } from 'app/core/utils/file-download.utils';
import { AlertService } from 'app/core/alert/alert.service';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { LoansService } from 'app/loans/loans.service';
import { SavingsService } from 'app/savings/savings.service';
import { SettingsService } from 'app/settings/settings.service';
import { DocumentPreviewService } from 'app/shared/services/document-preview.service';
import { SpreadsheetPreviewService } from 'app/shared/services/spreadsheet-preview.service';
import { SpreadsheetPreviewDialogComponent } from 'app/shared/documents/spreadsheet-preview-dialog/spreadsheet-preview-dialog.component';
import { VideoPreviewDialogComponent } from 'app/shared/documents/video-preview-dialog/video-preview-dialog.component';
import { captureVideoFrame } from 'app/shared/documents/video.utils';
import { EntityDocumentsTabComponent } from './entity-documents-tab.component';
import { environment } from '../../../../environments/environment';

jest.mock('app/core/utils/file-download.utils', () => ({
  downloadBlob: jest.fn()
}));

jest.mock('app/shared/documents/video.utils', () => ({
  ...(jest.requireActual('app/shared/documents/video.utils') as object),
  captureVideoFrame: jest.fn()
}));

/** Let a chain of awaited promises settle — whenStable() does not drain the parse's own chain. */
const flushMicrotasks = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('EntityDocumentsTabComponent', () => {
  let fixture: ComponentFixture<EntityDocumentsTabComponent>;
  let component: EntityDocumentsTabComponent;
  let clientsService: jest.Mocked<ClientsService>;
  let documentPreviewService: jest.Mocked<DocumentPreviewService>;
  let spreadsheetPreviewService: jest.Mocked<SpreadsheetPreviewService>;
  let dialog: jest.Mocked<MatDialog>;
  let alertService: { alert: jest.Mock };

  beforeEach(async () => {
    clientsService = {
      downloadClientDocument: jest.fn()
    } as any;
    dialog = {
      open: jest.fn(() => ({ afterClosed: () => of(null) }))
    } as any;
    alertService = { alert: jest.fn() };
    spreadsheetPreviewService = {
      load: jest.fn(() =>
        Promise.resolve({
          sheets: [
            {
              name: 'Balances',
              rows: [
                [
                  'Client',
                  'Amount'
                ],
                [
                  'Aisha',
                  '1200'
                ]
              ],
              hiddenRows: 0,
              hiddenColumns: 0
            }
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
        return Promise.resolve({ url: 'blob:document', type: 'image' });
      }),
      release: jest.fn()
    } as any;

    await TestBed.configureTestingModule({
      imports: [
        EntityDocumentsTabComponent,
        NoopAnimationsModule,
        TranslateModule.forRoot()
      ],
      providers: [
        { provide: ClientsService, useValue: clientsService },
        { provide: LoansService, useValue: {} },
        { provide: SavingsService, useValue: {} },
        { provide: SettingsService, useValue: { dateFormat: 'dd MMMM yyyy', language: { code: 'en' } } },
        DatePipe,
        { provide: DocumentPreviewService, useValue: documentPreviewService },
        { provide: SpreadsheetPreviewService, useValue: spreadsheetPreviewService },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: ['ALL_FUNCTIONS'] }) } },
        { provide: MatDialog, useValue: dialog },
        { provide: AlertService, useValue: alertService }
      ]
    }).compileComponents();

    TestBed.inject(FaIconLibrary).addIcons(faDownload, faExchangeAlt, faEye, faFile, faPlus, faTimes);

    fixture = TestBed.createComponent(EntityDocumentsTabComponent);
    component = fixture.componentInstance;
    component.entityId = '3616';
    component.entityType = 'clients';
    component.callbackUpload = jest.fn(() => of({}));
    component.callbackDelete = jest.fn();
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    jest.restoreAllMocks();
  });

  it.each([
    -1,
    Number.POSITIVE_INFINITY,
    'Infinity'
  ])('does not prefetch a thumbnail for an invalid client document id: %s', (documentId) => {
    component.entityDocuments = [{ id: documentId, name: 'profile-image.png', fileName: 'profile-image.png' }];

    fixture.detectChanges();

    expect(component.isPreviewable(component.entityDocuments[0])).toBe(false);
    expect(documentPreviewService.resolvePreviewUrl).not.toHaveBeenCalled();
    expect(clientsService.downloadClientDocument).not.toHaveBeenCalled();
  });

  it('prefetches a thumbnail for a valid client document id', async () => {
    component.entityDocuments = [{ id: 45, name: 'profile-image.png', fileName: 'profile-image.png' }];
    clientsService.downloadClientDocument.mockReturnValue(of(new Blob(['image'], { type: 'image/png' })) as any);

    fixture.detectChanges();
    await fixture.whenStable();

    expect(component.isPreviewable(component.entityDocuments[0])).toBe(true);
    expect(documentPreviewService.resolvePreviewUrl).toHaveBeenCalled();
    expect(clientsService.downloadClientDocument).toHaveBeenCalledWith('3616', 45);
  });

  it('shows a PDF card as an embedded viewer with the browser chrome switched off', async () => {
    component.entityId = '3616';
    component.entityDocuments = [{ id: 51, name: 'Statement', fileName: 'statement.pdf' }];
    clientsService.downloadClientDocument.mockReturnValue(of(new Blob(['%PDF-1.4'])));
    documentPreviewService.resolvePreviewUrl.mockResolvedValue({ url: 'blob:statement', type: 'pdf' } as never);

    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const iframe = fixture.nativeElement.querySelector('iframe.pdf-thumb');
    expect(iframe).toBeTruthy();
    expect(iframe.getAttribute('src')).toBe('blob:statement#toolbar=0&navpanes=0&scrollbar=0&view=FitH');
    // The card, not the viewer, must receive the click that opens the lightbox.
    expect(fixture.nativeElement.querySelector('.thumb.has-pdf')).toBeTruthy();
  });

  it('falls back to the placeholder for file types that cannot be previewed', async () => {
    component.entityDocuments = [{ id: 52, name: 'Ledger', fileName: 'ledger.xlsx' }];
    documentPreviewService.isPreviewable.mockReturnValue(false);

    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('iframe.pdf-thumb')).toBeNull();
    expect(fixture.nativeElement.querySelector('.placeholder')).toBeTruthy();
  });

  it('uploads a document with issuance and expiry dates', () => {
    const file = new File(['content'], 'statement.pdf', { type: 'application/pdf' });
    component.entityDocuments = [];
    component.callbackUpload = jest.fn(() => of({ resourceId: 99 }));
    dialog.open.mockReturnValue({
      afterClosed: () =>
        of({
          fileName: 'statement.pdf',
          description: 'Monthly statement',
          issuanceDate: new Date(2024, 0, 2),
          expiryDate: new Date(2030, 5, 30),
          file
        })
    } as any);

    component.uploadDocument();

    const formData = (component.callbackUpload as jest.Mock).mock.calls[0][0] as FormData;
    expect(formData.get('name')).toBe('statement.pdf');
    expect(formData.get('description')).toBe('Monthly statement');
    expect(formData.get('file')).toBe(file);
    expect(formData.get('dateFormat')).toBe('yyyy-MM-dd');
    expect(formData.get('locale')).toBe('en');
    expect(formData.get('issuanceDate')).toBe('2024-01-02');
    expect(formData.get('expiryDate')).toBe('2030-06-30');
    expect(component.entityDocuments[0]).toEqual(
      expect.objectContaining({
        id: 99,
        issuanceDate: '2024-01-02',
        expiryDate: '2030-06-30'
      })
    );
  });

  it('uploads a document without optional dates', () => {
    const file = new File(['content'], 'receipt.pdf', { type: 'application/pdf' });
    component.entityDocuments = [];
    component.callbackUpload = jest.fn(() => of({ resourceId: 100 }));
    dialog.open.mockReturnValue({
      afterClosed: () =>
        of({
          fileName: 'receipt.pdf',
          description: '',
          issuanceDate: '',
          expiryDate: '',
          file
        })
    } as any);

    component.uploadDocument();

    const formData = (component.callbackUpload as jest.Mock).mock.calls[0][0] as FormData;
    expect(formData.has('issuanceDate')).toBe(false);
    expect(formData.has('expiryDate')).toBe(false);
    expect(formData.get('file')).toBe(file);
  });

  it('saves a document that cannot be previewed under its stored file name', () => {
    component.entityDocuments = [{ id: 52, name: 'Ledger', fileName: 'ledger.xlsx' }];
    documentPreviewService.isPreviewable.mockReturnValue(false);
    const blob = new Blob(['rows'], { type: 'application/vnd.ms-excel' });
    clientsService.downloadClientDocument.mockReturnValue(of(blob) as any);

    fixture.detectChanges();

    const downloadButton: HTMLButtonElement = fixture.nativeElement.querySelector('.actions button[color="primary"]');
    expect(downloadButton).toBeTruthy();
    downloadButton.click();

    expect(clientsService.downloadClientDocument).toHaveBeenCalledWith('3616', 52);
    expect(downloadBlob).toHaveBeenCalledWith(blob, 'ledger.xlsx');
  });

  it('falls back to the document name when the stored file name is missing', () => {
    component.entityDocuments = [{ id: 53, name: 'Ledger' }];
    documentPreviewService.isPreviewable.mockReturnValue(false);
    clientsService.downloadClientDocument.mockReturnValue(of(new Blob(['rows'])) as any);

    component.downloadDocument(component.entityDocuments[0]);

    expect(downloadBlob).toHaveBeenCalledWith(expect.any(Blob), 'Ledger');
  });

  it('does not request an attachment for an invalid document id', () => {
    component.downloadDocument({ id: -1, name: 'Ledger', fileName: 'ledger.xlsx' });

    expect(clientsService.downloadClientDocument).not.toHaveBeenCalled();
    expect(downloadBlob).not.toHaveBeenCalled();
  });

  it('explains that a file type has no preview rather than leaving the card inert', () => {
    component.entityDocuments = [{ id: 54, name: 'Ledger', fileName: 'ledger.xlsx' }];
    documentPreviewService.isPreviewable.mockReturnValue(false);

    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.placeholder .hint').textContent).toContain('PreviewNotAvailable');
    // A thumbnail that opens nothing must not be announced as a Preview button.
    const thumb: HTMLElement = fixture.nativeElement.querySelector('.thumb');
    expect(thumb.getAttribute('role')).toBeNull();
    expect(thumb.getAttribute('tabindex')).toBeNull();
    expect(thumb.getAttribute('aria-label')).toBeNull();
  });

  it('does not claim a previewable document has no preview while its thumbnail is still loading', () => {
    component.entityDocuments = [{ id: 55, name: 'Statement', fileName: 'statement.pdf' }];
    clientsService.downloadClientDocument.mockReturnValue(of(new Blob(['%PDF-1.4'])) as any);

    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.placeholder')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('.placeholder .hint')).toBeNull();
    expect(fixture.nativeElement.querySelector('.thumb').getAttribute('role')).toBe('button');
  });

  it('loads the file with the download callback when there is one', () => {
    const blob = new Blob(['%PDF-1.4']);
    component.entityType = 'groups';
    component.callbackDownload = jest.fn(() => of(blob));

    component.downloadDocument({ id: 56, name: 'Rules', fileName: 'rules.pdf' });

    expect(component.callbackDownload).toHaveBeenCalledWith(56);
    expect(clientsService.downloadClientDocument).not.toHaveBeenCalled();
    expect(downloadBlob).toHaveBeenCalledWith(blob, 'rules.pdf');
  });

  it('loads the thumbnail again when a document comes back after a failed delete', async () => {
    const kept = { id: 58, name: 'Minutes', fileName: 'minutes.pdf' };
    const restored = { id: 59, name: 'Rules', fileName: 'rules.pdf' };
    documentPreviewService.resolvePreviewUrl.mockImplementation((document: any) =>
      Promise.resolve({ url: `blob:${document.id}`, type: 'pdf' })
    );
    dialog.open.mockReturnValue({ afterClosed: () => of({ delete: true }) } as any);
    fixture.componentRef.setInput('entityDocuments', [
      kept,
      restored
    ]);
    fixture.detectChanges();
    await flushMicrotasks();
    const keptThumbnail = component.pdfThumbnails[58];

    component.deleteDocument(59 as any, 'Rules');
    expect(component.pdfThumbnails[59]).toBeUndefined();
    fixture.componentRef.setInput('entityDocuments', [
      kept,
      restored
    ]);
    fixture.detectChanges();
    await flushMicrotasks();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelectorAll('iframe.pdf-thumb')).toHaveLength(2);
    // The other card keeps its viewer instead of loading it again.
    expect(component.pdfThumbnails[58]).toBe(keptThumbnail);
    expect(documentPreviewService.resolvePreviewUrl).toHaveBeenCalledTimes(3);
  });

  describe('replacing a document', () => {
    const stored = {
      id: 57,
      name: 'Rules',
      fileName: 'rules.png',
      description: 'First version',
      issuanceDate: '2024-01-02'
    };
    const file = new File(['new'], 'rules-signed.png', { type: 'image/png' });
    const replaceButton = (): HTMLButtonElement =>
      fixture.nativeElement.querySelector('.actions button[title="labels.buttons.Replace"]');

    beforeEach(() => {
      component.entityDocuments = [stored];
      component.callbackDownload = jest.fn(() => of(new Blob(['image'])));
    });

    it('is not offered when the record has no replace callback', () => {
      fixture.detectChanges();

      expect(replaceButton()).toBeNull();
    });

    it('is hidden from a user without the update permission', () => {
      const rbacEnabled = environment.productionModeEnableRBAC;
      environment.productionModeEnableRBAC = true;
      TestBed.inject(AuthenticationService).getCredentials = () => ({ permissions: [
            'READ_DOCUMENT',
            'CREATE_DOCUMENT'
          ] }) as any;
      component.callbackReplace = jest.fn(() => of({}));

      fixture.detectChanges();
      environment.productionModeEnableRBAC = rbacEnabled;

      expect(replaceButton()).toBeNull();
      expect(fixture.nativeElement.querySelector('.actions button[color="warn"]')).toBeNull();
    });

    it('sends the new file, keeps what was left empty and loads the preview again', async () => {
      component.callbackReplace = jest.fn(() => of({ resourceId: 57 }));
      dialog.open.mockReturnValue({
        afterClosed: () =>
          of({ fileName: 'Signed rules', description: '', issuanceDate: '', expiryDate: new Date(2030, 5, 30), file })
      } as any);
      fixture.detectChanges();
      await flushMicrotasks();
      documentPreviewService.resolvePreviewUrl.mockResolvedValue({ url: 'blob:signed', type: 'image' });

      replaceButton().click();
      await flushMicrotasks();
      fixture.detectChanges();

      expect((dialog.open.mock.calls[0][1] as any).data).toMatchObject({ replaceDocument: true, document: stored });
      const [
        documentId,
        formData
      ] = (component.callbackReplace as jest.Mock).mock.calls[0] as [
        number,
        FormData
      ];
      expect(documentId).toBe(57);
      expect(formData.get('name')).toBe('Signed rules');
      expect(formData.get('file')).toBe(file);
      expect(formData.get('expiryDate')).toBe('2030-06-30');
      // The server answers an empty date with an error.
      expect(formData.has('issuanceDate')).toBe(false);
      expect(formData.has('description')).toBe(false);
      expect(component.entityDocuments).toEqual([
        expect.objectContaining({
          id: 57,
          name: 'Signed rules',
          fileName: 'rules.png',
          description: 'First version',
          issuanceDate: '2024-01-02',
          expiryDate: '2030-06-30'
        })
      ]);
      expect(documentPreviewService.release).toHaveBeenCalledWith(57);
      expect(fixture.nativeElement.querySelector('.thumb img').getAttribute('src')).toBe('blob:signed');
    });

    it('keeps the new spreadsheet preview when the old file is read last', async () => {
      const sheet = (name: string) => ({ sheets: [{ name, rows: [[name]], hiddenRows: 0, hiddenColumns: 0 }] }) as any;
      const reads: ((preview: any) => void)[] = [];
      documentPreviewService.getPreviewType.mockReturnValue('spreadsheet');
      spreadsheetPreviewService.load.mockImplementation(() => new Promise((resolve) => reads.push(resolve)));
      component.callbackReplace = jest.fn(() => of({ resourceId: 57 }));
      dialog.open.mockReturnValue({ afterClosed: () => of({ fileName: 'Rules', file }) } as any);
      fixture.detectChanges();
      await flushMicrotasks();

      component.replaceDocument(stored);
      await flushMicrotasks();
      expect(reads).toHaveLength(2);
      reads[0](sheet('Old'));
      await flushMicrotasks();
      expect(component.spreadsheetPreviews[57]).toBeUndefined();

      // The old read must also leave the pending new one in place, or it would be downloaded twice.
      const opened = component.openPreview(component.entityDocuments[0]);
      reads[1](sheet('New'));
      await opened;

      expect(spreadsheetPreviewService.load).toHaveBeenCalledTimes(2);
      expect(component.spreadsheetPreviews[57].sheets[0].name).toBe('New');
    });

    describe('while its spreadsheet preview is loading', () => {
      const sheet = (name: string) => ({ sheets: [{ name, rows: [[name]], hiddenRows: 0, hiddenColumns: 0 }] }) as any;
      let reads: { resolve: (preview: any) => void; reject: (error: Error) => void }[];
      const openedSheets = () =>
        dialog.open.mock.calls
          .filter(([dialogComponent]) => dialogComponent === SpreadsheetPreviewDialogComponent)
          .map(
            ([
              ,
              config
            ]) => (config as any).data.preview.sheets[0].name
          );

      beforeEach(() => {
        reads = [];
        documentPreviewService.getPreviewType.mockReturnValue('spreadsheet');
        spreadsheetPreviewService.load.mockImplementation(
          () => new Promise((resolve, reject) => reads.push({ resolve, reject }))
        );
        component.callbackReplace = jest.fn(() => of({ resourceId: 57 }));
        dialog.open.mockReturnValue({ afterClosed: () => of({ fileName: 'Rules', file, delete: true }) } as any);
        jest.spyOn(console, 'error').mockImplementation(() => {});
      });

      const clickPreview = async () => {
        fixture.detectChanges();
        const opened = component.openPreview(component.entityDocuments[0]);
        await flushMicrotasks();
        return opened;
      };

      /** Clicks the preview and replaces the document before the file has been read. */
      const replaceWhileOpening = async () => {
        fixture.detectChanges();
        const opened = component.openPreview(stored);
        await flushMicrotasks();
        component.replaceDocument(stored);
        await flushMicrotasks();
        expect(reads).toHaveLength(2);
        return { opened };
      };

      it.each([
        { last: 'new', order: [
            0,
            1
          ] },
        { last: 'old', order: [
            1,
            0
          ] }
      ])('does not open the viewer with the old file when the $last one is read last', async ({ order }) => {
        const { opened } = await replaceWhileOpening();

        for (const index of order) {
          reads[index].resolve(sheet(index ? 'New' : 'Old'));
          await flushMicrotasks();
        }
        await opened;
        expect(openedSheets()).toEqual([]);

        await clickPreview();
        expect(openedSheets()).toEqual(['New']);
        expect(reads).toHaveLength(2);
      });

      it('opens the viewer with the new file when it is clicked before that file is read', async () => {
        const { opened } = await replaceWhileOpening();

        const reopened = component.openPreview(component.entityDocuments[0]);
        reads[0].resolve(sheet('Old'));
        await opened;
        reads[1].resolve(sheet('New'));
        await reopened;

        expect(openedSheets()).toEqual(['New']);
      });

      it('does not report a failure to read the old file', async () => {
        const { opened } = await replaceWhileOpening();

        reads[0].reject(new Error('not a spreadsheet'));
        await opened;

        expect(openedSheets()).toEqual([]);
        expect(alertService.alert).not.toHaveBeenCalled();
      });

      it.each([
        'read',
        'failed'
      ])('does not open the viewer or an alert for a deleted document once its file is %s', async (result) => {
        fixture.detectChanges();
        const opened = component.openPreview(stored);
        await flushMicrotasks();
        component.deleteDocument(57 as any, 'Rules');

        if (result === 'read') {
          reads[0].resolve(sheet('Old'));
        } else {
          reads[0].reject(new Error('not found'));
        }
        await opened;

        expect(openedSheets()).toEqual([]);
        expect(alertService.alert).not.toHaveBeenCalled();
      });

      it('still opens the viewer when the parent reloads the list with the same document', async () => {
        fixture.detectChanges();
        const opened = component.openPreview(stored);
        await flushMicrotasks();
        fixture.componentRef.setInput('entityDocuments', [{ ...stored }]);
        fixture.detectChanges();

        reads[0].resolve(sheet('Current'));
        await opened;

        expect(openedSheets()).toEqual(['Current']);
        expect(reads).toHaveLength(1);
      });
    });

    it('keeps the new video frame when the old one is taken last', async () => {
      const frames: ((frame: string) => void)[] = [];
      const video = { ...stored, fileName: 'rules.webm', size: 1024 };
      component.entityDocuments = [video];
      documentPreviewService.getPreviewType.mockReturnValue('video');
      jest
        .mocked(captureVideoFrame)
        .mockReset()
        .mockImplementation(() => new Promise((resolve) => frames.push(resolve)));
      component.callbackReplace = jest.fn(() => of({ resourceId: 57 }));
      dialog.open.mockReturnValue({ afterClosed: () => of({ fileName: 'Rules', file }) } as any);
      fixture.detectChanges();
      await flushMicrotasks();

      component.replaceDocument(video);
      await flushMicrotasks();
      frames[1]('data:new');
      await flushMicrotasks();
      frames[0]('data:old');
      await flushMicrotasks();

      expect(component.previewThumbnails[57]).toBe('data:new');
    });

    it('changes nothing when the dialog is cancelled', () => {
      component.callbackReplace = jest.fn(() => of({}));

      component.replaceDocument(stored);

      expect(component.callbackReplace).not.toHaveBeenCalled();
      expect(component.entityDocuments).toEqual([stored]);
    });
  });

  describe('spreadsheet documents', () => {
    const asSpreadsheet = () => {
      documentPreviewService.getPreviewType.mockReturnValue('spreadsheet' as never);
      documentPreviewService.isGalleryPreviewable.mockReturnValue(false);
    };

    it('parses the sheet and shows the first rows on the card', async () => {
      asSpreadsheet();
      component.entityDocuments = [{ id: 60, name: 'Ledger', fileName: 'ledger.xlsx' }];
      const blob = new Blob(['xlsx-bytes']);
      clientsService.downloadClientDocument.mockReturnValue(of(blob) as any);

      fixture.detectChanges();
      await flushMicrotasks();
      fixture.detectChanges();

      expect(spreadsheetPreviewService.load).toHaveBeenCalledWith(blob, 'ledger.xlsx');
      const cells = Array.from(fixture.nativeElement.querySelectorAll('table.spreadsheet-thumb td')).map((cell: any) =>
        cell.textContent.trim()
      );
      expect(cells).toEqual([
        'Client',
        'Amount',
        'Aisha',
        '1200'
      ]);
      // A spreadsheet is not a gallery slide, so no image or PDF frame should be built for it.
      expect(documentPreviewService.resolvePreviewUrl).not.toHaveBeenCalled();
      expect(fixture.nativeElement.querySelector('iframe.pdf-thumb')).toBeNull();
    });

    it('opens the viewer dialog instead of the lightbox carousel', async () => {
      asSpreadsheet();
      const document = { id: 61, name: 'Ledger', fileName: 'ledger.xlsx' };
      component.entityDocuments = [document];
      clientsService.downloadClientDocument.mockReturnValue(of(new Blob(['xlsx-bytes'])) as any);

      await component.openPreview(document);

      expect(dialog.open).toHaveBeenCalledWith(
        SpreadsheetPreviewDialogComponent,
        expect.objectContaining({
          data: expect.objectContaining({ name: 'ledger.xlsx' })
        })
      );
    });

    it('downloads and parses the document only once across the card and the dialog', async () => {
      asSpreadsheet();
      const document = { id: 62, name: 'Ledger', fileName: 'ledger.xlsx' };
      component.entityDocuments = [document];
      clientsService.downloadClientDocument.mockReturnValue(of(new Blob(['xlsx-bytes'])) as any);

      fixture.detectChanges();
      await flushMicrotasks();
      await component.openPreview(document);

      expect(clientsService.downloadClientDocument).toHaveBeenCalledTimes(1);
      expect(spreadsheetPreviewService.load).toHaveBeenCalledTimes(1);
      expect(dialog.open).toHaveBeenCalledTimes(1);
    });

    it('does not open a dialog when the spreadsheet cannot be read', async () => {
      asSpreadsheet();
      jest.spyOn(console, 'error').mockImplementation(() => {});
      const document = { id: 63, name: 'Broken', fileName: 'broken.xlsx' };
      component.entityDocuments = [document];
      clientsService.downloadClientDocument.mockReturnValue(of(new Blob(['bad'])) as any);
      spreadsheetPreviewService.load.mockRejectedValue(new Error('not a spreadsheet') as never);

      await component.openPreview(document);

      expect(dialog.open).not.toHaveBeenCalled();
    });

    it('publishes the parsed sheet inside the Angular zone so the view is actually flushed', async () => {
      // The reader arrives through a dynamic import, whose promise zone.js does not patch: work
      // resumed after that await lands outside the zone, where markForCheck() never gets flushed.
      asSpreadsheet();
      const document = { id: 65, name: 'Ledger', fileName: 'ledger.xlsx' };
      component.entityDocuments = [document];
      clientsService.downloadClientDocument.mockReturnValue(of(new Blob(['xlsx-bytes'])) as any);
      const zone = TestBed.inject(NgZone);
      const insideZone: boolean[] = [];
      jest.spyOn(zone, 'run').mockImplementation((fn: any) => {
        insideZone.push(true);
        return fn();
      });

      await component.openPreview(document);

      // Once to publish the parsed grid, once to open the dialog.
      expect(insideZone).toHaveLength(2);
      expect(dialog.open).toHaveBeenCalled();
    });

    it('tells the user when a spreadsheet cannot be read instead of failing silently', async () => {
      asSpreadsheet();
      jest.spyOn(console, 'error').mockImplementation(() => {});
      const document = { id: 66, name: 'Broken', fileName: 'broken.xlsx' };
      component.entityDocuments = [document];
      clientsService.downloadClientDocument.mockReturnValue(of(new Blob(['bad'])) as any);
      spreadsheetPreviewService.load.mockRejectedValue(new Error('not a spreadsheet') as never);

      await component.openPreview(document);

      expect(alertService.alert).toHaveBeenCalledWith(
        expect.objectContaining({ message: expect.stringContaining('SpreadsheetPreviewFailed') })
      );
    });

    it('still offers a download for a spreadsheet', async () => {
      asSpreadsheet();
      component.entityDocuments = [{ id: 64, name: 'Ledger', fileName: 'ledger.xlsx' }];
      clientsService.downloadClientDocument.mockReturnValue(of(new Blob(['xlsx-bytes'])) as any);

      fixture.detectChanges();
      await flushMicrotasks();
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('.actions button[color="primary"]')).toBeTruthy();
    });
  });

  describe('video documents', () => {
    const frame = 'data:image/jpeg;base64,ZnJhbWU=';
    const video = { id: 70, name: 'Liveness', fileName: 'liveness.webm', size: 1024 };

    beforeEach(() => {
      documentPreviewService.getPreviewType.mockReturnValue('video' as never);
      documentPreviewService.isGalleryPreviewable.mockReturnValue(false);
      documentPreviewService.resolvePreviewUrl.mockResolvedValue({ url: 'blob:liveness', type: 'video' } as never);
      jest.mocked(captureVideoFrame).mockReset().mockResolvedValue(frame);
    });

    const render = async () => {
      fixture.detectChanges();
      await flushMicrotasks();
      fixture.detectChanges();
    };

    it('shows a frame of the video on the card', async () => {
      component.entityDocuments = [video];

      await render();

      expect(captureVideoFrame).toHaveBeenCalledWith('blob:liveness');
      expect(fixture.nativeElement.querySelector('.thumb img').getAttribute('src')).toBe(frame);
      expect(fixture.nativeElement.querySelector('.placeholder')).toBeNull();
    });

    it('keeps the icon, still clickable, when no frame can be taken', async () => {
      jest.mocked(captureVideoFrame).mockRejectedValue(new Error('unknown codec'));
      component.entityDocuments = [video];

      await render();

      expect(fixture.nativeElement.querySelector('.placeholder')).toBeTruthy();
      expect(fixture.nativeElement.querySelector('.placeholder .hint')).toBeNull();
      expect(fixture.nativeElement.querySelector('.thumb').getAttribute('role')).toBe('button');
    });

    it.each([
      200 * 1024 * 1024,
      undefined
    ])('does not download a video of %s bytes just for its card', async (size) => {
      component.entityDocuments = [{ ...video, size }];

      await render();

      expect(documentPreviewService.resolvePreviewUrl).not.toHaveBeenCalled();
    });

    it.each([
      { leaves: false, downloads: 1 },
      { leaves: true, downloads: 0 }
    ])('starts $downloads downloads when an upload ends (tab left: $leaves)', ({ leaves, downloads }) => {
      const upload = new Subject<any>();
      component.entityDocuments = [];
      component.callbackUpload = () => upload;
      const file = new File(['clip'], 'liveness.webm', { type: 'video/webm' });
      dialog.open.mockReturnValue({ afterClosed: () => of({ fileName: 'Liveness', description: '', file }) } as any);
      fixture.detectChanges();

      component.uploadDocument();
      if (leaves) {
        fixture.destroy();
      }
      upload.next({ resourceId: 71 });

      expect(component.entityDocuments).toHaveLength(1);
      expect(documentPreviewService.resolvePreviewUrl).toHaveBeenCalledTimes(downloads);
    });

    it('opens the player dialog instead of the lightbox carousel', async () => {
      component.entityDocuments = [video];

      await component.openPreview(video);

      expect(dialog.open).toHaveBeenCalledWith(
        VideoPreviewDialogComponent,
        expect.objectContaining({ data: expect.objectContaining({ name: 'liveness.webm' }) })
      );
      await expect((dialog.open.mock.calls[0][1] as any).data.url).resolves.toBe('blob:liveness');
    });
  });

  it('displays issuance and expiry dates with the date format pipe', () => {
    component.entityDocuments = [
      {
        id: 101,
        name: 'license.pdf',
        fileName: 'license.pdf',
        issuanceDate: '2024-01-02',
        expiryDate: '2030-06-30'
      }
    ];
    documentPreviewService.isPreviewable.mockReturnValue(false);

    fixture.detectChanges();

    const text = fixture.nativeElement.textContent;
    expect(text).toContain('Issuance Date: 02 January 2024');
    expect(text).toContain('Expiry Date: 30 June 2030');
  });
});
