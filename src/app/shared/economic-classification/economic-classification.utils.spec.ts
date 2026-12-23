/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpErrorResponse } from '@angular/common/http';
import {
  activeCatalogVersion,
  catalogFailure,
  economicGroupNumber,
  groupSectors,
  highlightSegments,
  isSelectable,
  nodeCode,
  pathNode,
  searchQueryProblem
} from './economic-classification.utils';
import {
  SCIAN_2018,
  SECTORS,
  catalogUnavailableBody,
  industryClass,
  industryMetadata,
  manufacturingClass
} from './testing/economic-classification.fixtures';

const marked = (segments: { text: string; match: boolean }[]) =>
  segments.filter((segment) => segment.match).map((segment) => segment.text);

describe('economic classification utilities', () => {
  it('groups sectors by their catalog economic group and keeps grouped display codes', () => {
    const groups = groupSectors(SECTORS);

    expect(groups.map((group) => group.group)).toEqual([
      'PRIMARIA',
      'SECUNDARIA',
      'TERCIARIA'
    ]);
    expect(groups[1].sectors.map((sector) => nodeCode(sector))).toEqual([
      '21',
      '31–33'
    ]);
    expect(groups[2].sectors.map((sector) => nodeCode(sector))).toEqual([
      '43',
      '48–49'
    ]);
    expect(economicGroupNumber('SECUNDARIA')).toBe('2');
    expect(economicGroupNumber(null)).toBe('');
  });

  it('never infers a group from the code: a sector the catalog puts elsewhere stays there', () => {
    const groups = groupSectors([{ ...SECTORS[1], economicGroup: 'TERCIARIA' }]);

    expect(groups).toEqual([{ group: 'TERCIARIA', sectors: [expect.objectContaining({ code: '21' })] }]);
  });

  it('highlights every query word ignoring accents and case, on the original characters', () => {
    expect(marked(highlightSegments('Extracción de gas natural no asociado', 'EXTRACCION natural'))).toEqual([
      'Extracción',
      'natural'
    ]);
    expect(marked(highlightSegments('Minería', 'mineria'))).toEqual(['Minería']);
    expect(highlightSegments('Minería', '').map((segment) => segment.text)).toEqual(['Minería']);
  });

  it('highlights only a code prefix for an all-digit query', () => {
    expect(marked(highlightSegments('211112', '2111', true))).toEqual(['2111']);
    expect(marked(highlightSegments('321112', '2111', true))).toEqual([]);
    expect(marked(highlightSegments('211112', 'gas', true))).toEqual([]);
  });

  it('reports queries the backend would reject', () => {
    expect(searchQueryProblem('2111121', 6)).toBe('codeTooLong');
    expect(searchQueryProblem('22711', 4)).toBe('codeTooLong');
    expect(searchQueryProblem('a b c d e f g', 6)).toBe('tooManyWords');
    expect(searchQueryProblem('x'.repeat(101), 6)).toBe('tooLong');
    expect(searchQueryProblem('gas natural', 6)).toBeNull();
    expect(searchQueryProblem('211112', 6)).toBeNull();
  });

  it('allows only active entries of the active catalog version', () => {
    const metadata = industryMetadata();

    expect(activeCatalogVersion(metadata)?.revision).toBe(7);
    expect(isSelectable(industryClass(), metadata)).toBe(true);
    expect(isSelectable(industryClass({ active: false }), metadata)).toBe(false);
    expect(isSelectable(industryClass({ catalog: SCIAN_2018 }), metadata)).toBe(false);
    expect(isSelectable(industryClass(), industryMetadata({ activeVersion: null }))).toBe(false);
  });

  it('reads the hierarchy from the class path', () => {
    const grouped = manufacturingClass();

    expect(nodeCode(pathNode(grouped, 'SECTOR'))).toBe('31–33');
    expect(pathNode(grouped, 'SUBSECTOR')?.code).toBe('336');
    expect(pathNode(null, 'SECTOR')).toBeNull();
  });

  it('maps native Fineract errors to the picker states', () => {
    const failure = (status: number, code = '') =>
      catalogFailure(new HttpErrorResponse({ status, error: { userMessageGlobalisationCode: code } }));

    expect(failure(404, 'error.msg.classification.catalog.unavailable')).toBe('unavailable');
    expect(catalogFailure(new HttpErrorResponse({ status: 404, error: catalogUnavailableBody }))).toBe('unavailable');
    expect(
      catalogFailure(
        new HttpErrorResponse({
          status: 404,
          error: {
            ...catalogUnavailableBody,
            errors: [{ userMessageGlobalisationCode: 'error.msg.resource.not.found' }]
          }
        })
      )
    ).toBe('notFound');
    expect(failure(404, 'error.msg.classification.industry.class.not.found')).toBe('notFound');
    expect(failure(403)).toBe('forbidden');
    expect(failure(400, 'error.msg.classification.search.code.too.long')).toBe('invalid');
    expect(failure(500)).toBe('error');
    expect(failure(0)).toBe('error');
  });
});
