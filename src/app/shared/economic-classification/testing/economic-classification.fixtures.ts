/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import {
  CatalogMetadata,
  IndustryChildren,
  IndustryClass,
  IndustryNode,
  IndustrySector,
  Occupation
} from '../economic-classification.models';

/**
 * Synthetic test data in the exact shape of the savings-plugin classification responses
 * (`ClassificationViews`). Codes and names follow the public SCIAN/SINCO structure; ids, versions
 * and risk levels are invented for the tests.
 */
export const SCIAN = { code: 'SCIAN_MX', version: '2023' };
export const SCIAN_2018 = { code: 'SCIAN_MX', version: '2018' };
export const SINCO = { code: 'SINCO_MX', version: '2019' };

export function industryMetadata(overrides: Partial<CatalogMetadata> = {}): CatalogMetadata {
  return {
    code: 'SCIAN_MX',
    activeVersion: '2023',
    activeEntries: 1084,
    defaultRiskLevel: 'LOW',
    versions: [
      { version: '2018', active: false, activeEntries: 1059, revision: 4, updatedOn: '2026-01-10T00:00:00Z' },
      { version: '2023', active: true, activeEntries: 1084, revision: 7, updatedOn: '2026-11-20T00:00:00Z' }
    ],
    ...overrides
  };
}

export function occupationMetadata(): CatalogMetadata {
  return {
    code: 'SINCO_MX',
    activeVersion: '2019',
    activeEntries: 466,
    defaultRiskLevel: 'LOW',
    versions: [{ version: '2019', active: true, activeEntries: 466, revision: 2, updatedOn: '2026-11-20T00:00:00Z' }]
  };
}

/** The native 404 body when no catalog version is active, as returned by the plugin (BE-02 6579003). */
export const catalogUnavailableBody = {
  developerMessage: 'The requested resource is not available.',
  httpStatusCode: '404',
  defaultUserMessage: 'The requested resource is not available.',
  userMessageGlobalisationCode: 'error.msg.resource.not.found',
  errors: [
    {
      developerMessage: 'No SCIAN_MX catalog version is installed and active.',
      defaultUserMessage: 'No SCIAN_MX catalog version is installed and active.',
      userMessageGlobalisationCode: 'error.msg.classification.catalog.unavailable',
      parameterName: 'id',
      args: [] as unknown[]
    }
  ]
};

export const SECTORS: IndustrySector[] = [
  {
    id: 11,
    code: '11',
    displayCode: '11',
    name: 'Agricultura, cría y explotación de animales',
    economicGroup: 'PRIMARIA'
  },
  { id: 21, code: '21', displayCode: '21', name: 'Minería', economicGroup: 'SECUNDARIA' },
  { id: 31, code: '31', displayCode: '31–33', name: 'Industrias manufactureras', economicGroup: 'SECUNDARIA' },
  { id: 43, code: '43', displayCode: '43', name: 'Comercio al por mayor', economicGroup: 'TERCIARIA' },
  {
    id: 48,
    code: '48',
    displayCode: '48–49',
    name: 'Transportes, correos y almacenamiento',
    economicGroup: 'TERCIARIA'
  }
];

const node = (
  id: number,
  code: string,
  level: IndustryNode['level'],
  name: string,
  risk: Pick<IndustryNode, 'riskLevel' | 'riskLevelConfigured'> = { riskLevel: null, riskLevelConfigured: null }
): IndustryNode => ({ id, code, level, name, ...risk });

export const CLASS_211111 = node(211111, '211111', 'CLASE', 'Extracción de petróleo y gas natural asociado', {
  riskLevel: 'LOW',
  riskLevelConfigured: false
});
export const CLASS_211112 = node(211112, '211112', 'CLASE', 'Extracción de gas natural no asociado', {
  riskLevel: 'HIGH',
  riskLevelConfigured: true
});

export function childrenOf(code: string): IndustryChildren {
  const parent = (level: string, name: string, displayCode = code) => ({
    id: Number(code),
    level: level as IndustryNode['level'],
    code,
    displayCode,
    name
  });
  switch (code) {
    case '21':
      return {
        catalog: SCIAN,
        parent: parent('SECTOR', 'Minería'),
        childLevel: 'SUBSECTOR',
        nodes: [
          node(211, '211', 'SUBSECTOR', 'Extracción de petróleo y gas'),
          node(212, '212', 'SUBSECTOR', 'Minería de minerales metálicos y no metálicos, excepto petróleo y gas'),
          node(213, '213', 'SUBSECTOR', 'Servicios relacionados con la minería')
        ],
        subramas: []
      };
    case '31':
      return {
        catalog: SCIAN,
        parent: parent('SECTOR', 'Industrias manufactureras', '31–33'),
        childLevel: 'SUBSECTOR',
        nodes: [
          node(311, '311', 'SUBSECTOR', 'Industria alimentaria'),
          node(336, '336', 'SUBSECTOR', 'Fabricación de equipo de transporte')
        ],
        subramas: []
      };
    case '211':
      return {
        catalog: SCIAN,
        parent: parent('SUBSECTOR', 'Extracción de petróleo y gas'),
        childLevel: 'RAMA',
        nodes: [node(2111, '2111', 'RAMA', 'Extracción de petróleo y gas')],
        subramas: []
      };
    case '212':
      return {
        catalog: SCIAN,
        parent: parent('SUBSECTOR', 'Minería de minerales metálicos y no metálicos, excepto petróleo y gas'),
        childLevel: 'RAMA',
        nodes: [node(2122, '2122', 'RAMA', 'Minería de minerales metálicos')],
        subramas: []
      };
    case '2111':
      return {
        catalog: SCIAN,
        parent: parent('RAMA', 'Extracción de petróleo y gas'),
        childLevel: 'SUBRAMA',
        nodes: [],
        subramas: [
          {
            subrama: node(21111, '21111', 'SUBRAMA', 'Extracción de petróleo y gas'),
            classes: [
              CLASS_211111,
              CLASS_211112
            ]
          }
        ]
      };
    case '2122':
      return {
        catalog: SCIAN,
        parent: parent('RAMA', 'Minería de minerales metálicos'),
        childLevel: 'SUBRAMA',
        nodes: [],
        subramas: [
          {
            subrama: node(21221, '21221', 'SUBRAMA', 'Minería de hierro'),
            classes: [
              node(212210, '212210', 'CLASE', 'Minería de hierro', { riskLevel: 'MEDIUM', riskLevelConfigured: true })
            ]
          },
          {
            subrama: node(21222, '21222', 'SUBRAMA', 'Minería de oro, plata y otros metales'),
            classes: [
              node(212221, '212221', 'CLASE', 'Minería de oro', { riskLevel: 'HIGH', riskLevelConfigured: true }),
              node(212222, '212222', 'CLASE', 'Minería de plata', { riskLevel: 'LOW', riskLevelConfigured: true })
            ]
          }
        ]
      };
    default:
      throw new Error(`No fixture for ${code}`);
  }
}

export function industryClass(overrides: Partial<IndustryClass> = {}): IndustryClass {
  return {
    id: 211112,
    code: '211112',
    name: 'Extracción de gas natural no asociado',
    economicGroup: 'SECUNDARIA',
    riskLevel: 'HIGH',
    riskLevelConfigured: true,
    active: true,
    catalog: SCIAN,
    path: [
      { id: 21, level: 'SECTOR', code: '21', displayCode: '21', name: 'Minería' },
      { id: 211, level: 'SUBSECTOR', code: '211', displayCode: '211', name: 'Extracción de petróleo y gas' },
      { id: 2111, level: 'RAMA', code: '2111', displayCode: '2111', name: 'Extracción de petróleo y gas' },
      { id: 21111, level: 'SUBRAMA', code: '21111', displayCode: '21111', name: 'Extracción de petróleo y gas' }
    ],
    ...overrides
  };
}

/** A class under the grouped sector 31–33. */
export function manufacturingClass(): IndustryClass {
  return industryClass({
    id: 336110,
    code: '336110',
    name: 'Fabricación de automóviles y camionetas',
    riskLevel: 'LOW',
    riskLevelConfigured: false,
    path: [
      { id: 31, level: 'SECTOR', code: '31', displayCode: '31–33', name: 'Industrias manufactureras' },
      { id: 336, level: 'SUBSECTOR', code: '336', displayCode: '336', name: 'Fabricación de equipo de transporte' },
      { id: 3361, level: 'RAMA', code: '3361', displayCode: '3361', name: 'Fabricación de automóviles y camiones' },
      {
        id: 33611,
        level: 'SUBRAMA',
        code: '33611',
        displayCode: '33611',
        name: 'Fabricación de automóviles y camionetas'
      }
    ]
  });
}

export function occupation(overrides: Partial<Occupation> = {}): Occupation {
  return {
    id: 2271,
    code: '2271',
    name: 'Ingenieros en sistemas y en informática',
    majorGroup: '2',
    riskLevel: 'LOW',
    riskLevelConfigured: true,
    active: true,
    catalog: SINCO,
    ...overrides
  };
}
