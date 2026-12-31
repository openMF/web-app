/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { DocumentationLinksService } from 'app/shared/services/documentation-links.service';
import { DocumentationPage } from 'app/shared/constants/documentation-links';
import { DocumentationLinkPipe } from './documentation-link.pipe';

describe('DocumentationLinkPipe', () => {
  let pipe: DocumentationLinkPipe;
  let documentationLinksServiceMock: { getUrl: jest.Mock };

  beforeEach(() => {
    documentationLinksServiceMock = {
      getUrl: jest.fn()
    };

    TestBed.configureTestingModule({
      providers: [
        DocumentationLinkPipe,
        { provide: DocumentationLinksService, useValue: documentationLinksServiceMock }
      ]
    });

    pipe = TestBed.inject(DocumentationLinkPipe);
  });

  it('should be created', () => {
    expect(pipe).toBeTruthy();
  });

  it('should delegate transform(page) to DocumentationLinksService.getUrl(page) and return the expected URL', () => {
    const page = 'accounting' as DocumentationPage;
    const expectedUrl = 'https://mifosforge.jira.com/wiki/spaces/docs/pages/accounting';
    documentationLinksServiceMock.getUrl.mockReturnValue(expectedUrl);

    const result = pipe.transform(page);

    expect(documentationLinksServiceMock.getUrl).toHaveBeenCalledTimes(1);
    expect(documentationLinksServiceMock.getUrl).toHaveBeenCalledWith(page);
    expect(result).toBe(expectedUrl);
  });

  it('should return whatever URL the service returns, including an empty string', () => {
    const page = 'clients' as DocumentationPage;
    documentationLinksServiceMock.getUrl.mockReturnValueOnce('https://example.com/clients').mockReturnValueOnce('');

    expect(pipe.transform(page)).toBe('https://example.com/clients');
    expect(pipe.transform(page)).toBe('');
  });
});
