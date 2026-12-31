/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpErrorResponse } from '@angular/common/http';
import { FormBuilder } from '@angular/forms';
import { normalizeMexicanTaxId, validMexicanCurp, validMexicanRfc } from 'app/shared/validators/mx-tax-id.validators';
import {
  applyFigureRules,
  availableShares,
  createFigureForm,
  daysUntil,
  figurePayload,
  formVisibility,
  hydrateFigure,
  meetsThreshold,
  sectionNames
} from './legal-figure-form';
import { uncertainWrite, writeOutcome } from './legal-figure-write';
import { FigureDetail, FigurePersonType, Template } from './legal-figures.models';

const naturalRoles = [
  'SHAREHOLDER',
  'BENEFICIAL_OWNER',
  'ATTORNEY',
  'LEGAL_REPRESENTATIVE',
  'BOARD_MEMBER',
  'EXECUTIVE'
];
const legalRoles = [
  'SHAREHOLDER',
  'ATTORNEY',
  'LEGAL_REPRESENTATIVE'
];
const businessDate = '2026-12-14';

const template: Template = {
  businessDate,
  capital: { status: 'KNOWN', totalShares: 50, assignedShares: 40, availableShares: 10 },
  personTypes: [
    { code: 'NATURAL', allowedRoles: naturalRoles, identificationRequired: true },
    { code: 'LEGAL', allowedRoles: legalRoles, identificationRequired: false }
  ],
  roles: [],
  controlCriteria: [
    { code: 'DIRECTS_MANAGEMENT', derived: false },
    { code: 'CAPITAL_25', derived: true }
  ],
  beneficialOwnerCapitalThresholdPercentage: 25,
  identificationExpiryWarningDays: 30,
  nationalityOptions: [
    { id: 1, code: 'MEXICANA' },
    { id: 2, code: 'EXTRANJERA' }
  ],
  identificationTypeOptions: [
    { id: 1, typeCode: 'INE', expiryRequired: true },
    { id: 2, typeCode: 'CEDULA_PROFESIONAL', expiryRequired: false }
  ],
  genderOptions: [],
  boardPositionOptions: [{ id: 6 }],
  executivePositionOptions: [
    { id: 3, requiresText: true },
    { id: 4 }
  ],
  removalReasonOptions: [],
  powerStatusOptions: [
    'VALID',
    'REVOKED'
  ],
  capabilities: { shareholdingCatalogAvailable: true, clientSearch: true },
  permissions: { canCreate: true, canUpdate: true, canRemove: true, canLinkClients: true, canUpdateCapital: true },
  catalogs: { states: '', postalCode: '', cities: '' }
};

const detail: FigureDetail = {
  id: 5,
  companyId: 7,
  status: 'ACTIVE',
  personType: 'NATURAL',
  roles: [
    'SHAREHOLDER',
    'ATTORNEY',
    'BENEFICIAL_OWNER'
  ],
  identity: {
    displayName: 'Ana Zárate',
    firstName: 'Ana',
    lastName: 'Zárate',
    rfc: 'ZAXA900228AB5',
    nationality: { id: 2 }
  },
  linkedClient: { id: 17, displayName: 'Ana Zárate', accountNo: 'SYNTH17' },
  shareholding: { shares: 20, industryClassId: 1, occupationId: 2 },
  controlCriteria: [{ code: 'CAPITAL_25', derived: true }],
  powerOfAttorney: {
    deedNumber: '12345',
    volume: 'II',
    registrationDate: businessDate,
    status: 'REVOKED',
    revokedOn: businessDate,
    notaryName: 'Notaría sintética',
    notaryNumber: 9,
    city: { id: '98001001', name: 'Ciudad de prueba' }
  },
  identification: { type: { id: 2 }, folio: 'TEST-01' },
  version: 6
};

function fixture(type: FigurePersonType = 'NATURAL', roles = naturalRoles, current = template) {
  const form = createFigureForm(new FormBuilder(), () => current);
  form.patchValue({
    identity: {
      personType: type,
      firstName: 'Ana María',
      lastName: 'Zárate',
      secondLastName: 'Álvarez',
      rfc: type === 'NATURAL' ? '  zaxa900228ab5  ' : 'ZXÑ951105AB8',
      curp: 'ZAXA900228HNERNS08',
      nationalityId: 1,
      legalName: 'Compañía sintética',
      constitutionDate: businessDate,
      email: 'example@example.test',
      phone: '55 23456789',
      address: { street: 'Calle de prueba', exteriorNumber: '12', settlementId: '980010010001' }
    },
    roles,
    shareholding: { shares: 5, industryClassId: 1, occupationId: 2 },
    control: [
      'DIRECTS_MANAGEMENT',
      'CAPITAL_25'
    ],
    power: {
      deedNumber: '12345',
      volume: 'II',
      registrationDate: businessDate,
      notaryName: 'Notaría sintética',
      notaryNumber: 9,
      cityId: '98001001'
    },
    position: { boardPositionId: 6, executivePositionId: 3, executivePositionOther: 'Cargo sintético' },
    identification: { idTypeId: 2, folio: 'TEST-01', expiryDate: '2030-01-01' }
  });
  const sync = (existing?: FigureDetail) => {
    const visibility = formVisibility(
      form.controls.identity.controls.personType.value,
      form.controls.roles.value,
      current,
      form.controls.identification.controls.idTypeId.value,
      form.controls.position.controls.executivePositionId.value
    );
    applyFigureRules(form, visibility, current, existing);
    return visibility;
  };
  return { form, sync };
}

const combinations = (
  [
    [
      'NATURAL',
      naturalRoles
    ],
    [
      'LEGAL',
      legalRoles
    ]
  ] as const
).flatMap(
  ([
    type,
    allRoles
  ]) =>
    Array.from({ length: 2 ** allRoles.length }, (_, mask) => {
      const roles = allRoles.filter((_, index) => (mask & (1 << index)) !== 0);
      return { type, roles, mask };
    })
);

describe('Legal figure role combinations', () => {
  it.each(combinations)('$type role mask $mask validates and serializes only visible fields', ({ type, roles }) => {
    const { form, sync } = fixture(type, roles);
    const visible = sync();
    const sections = [
      'identity',
      'roles',
      ...(roles.includes('SHAREHOLDER') ? ['shareholding'] : []),
      ...(roles.includes('BENEFICIAL_OWNER') ? ['control'] : []),
      ...(roles.some((role) => [
          'ATTORNEY',
          'LEGAL_REPRESENTATIVE'
        ].includes(role))
        ? ['power']
        : []),
      ...(roles.some((role) => [
          'BOARD_MEMBER',
          'EXECUTIVE'
        ].includes(role))
        ? ['position']
        : []),
      ...(type === 'NATURAL' ? ['identification'] : [])
    ];
    expect(sectionNames.filter((key) => visible.sections[key])).toEqual(sections);
    expect(sectionNames.filter((key) => form.controls[key].enabled)).toEqual(sections);
    expect(form.valid).toBe(roles.length > 0);
    const payload = JSON.parse(JSON.stringify(figurePayload(form, visible, 6)));
    expect(payload.roles).toEqual(roles);
    expect(payload.version).toBe(6);
    for (const [
      group,
      block
    ] of Object.entries({
      shareholding: 'shareholding',
      control: 'controlCriteria',
      power: 'powerOfAttorney',
      position: 'position',
      identification: 'identification'
    })) {
      expect(Object.hasOwn(payload, block)).toBe(sections.includes(group));
    }
    expect(Object.hasOwn(payload, 'curp')).toBe(type === 'NATURAL');
    expect(Object.hasOwn(payload, 'address')).toBe(type === 'LEGAL');
    expect(payload.shareholding?.occupationId).toBe(type === 'NATURAL' && payload.shareholding ? 2 : undefined);
    expect(payload.shareholding?.ownershipPercentage).toBeUndefined();
    expect(payload.controlCriteria).toEqual(sections.includes('control') ? ['DIRECTS_MANAGEMENT'] : undefined);
    expect(payload.position?.boardPositionId).toBe(roles.includes('BOARD_MEMBER') ? 6 : undefined);
    expect(payload.position?.executivePositionId).toBe(roles.includes('EXECUTIVE') ? 3 : undefined);
    expect(payload.position?.executivePositionOther).toBe(roles.includes('EXECUTIVE') ? 'Cargo sintético' : undefined);
    if (!roles.includes('EXECUTIVE')) {
      expect(Object.hasOwn(payload.position ?? {}, 'executivePositionId')).toBe(false);
      expect(Object.hasOwn(payload.position ?? {}, 'executivePositionOther')).toBe(false);
    }
    expect(payload.identification?.expiryDate).toBeUndefined();
  });

  it('restores a hidden power draft while rejecting missing required fields once visible', () => {
    const { form, sync } = fixture('NATURAL', [
      'ATTORNEY',
      'BOARD_MEMBER'
    ]);
    const power = form.controls.power.controls;
    power.notaryNumber.setValue(null);
    expect(sync().sections.power).toBe(true);
    expect(form.invalid).toBe(true);
    form.controls.roles.setValue(['BOARD_MEMBER']);
    expect(sync().sections.power).toBe(false);
    expect(form.valid).toBe(true);
    form.controls.roles.setValue(['LEGAL_REPRESENTATIVE']);
    sync();
    expect(power.deedNumber.value).toBe('12345');
    expect(form.invalid).toBe(true);
  });

  it('filters incompatible roles and omits executive other text when an ordinary position is selected', () => {
    const legal = fixture('LEGAL');
    expect(figurePayload(legal.form, legal.sync()).roles).toEqual(legalRoles);
    const natural = fixture();
    natural.form.controls.position.controls.executivePositionId.setValue(4);
    expect(figurePayload(natural.form, natural.sync()).position).toEqual({
      boardPositionId: 6,
      executivePositionId: 4
    });
  });

  it('hydrates authorized identity, current allocation, version and allows the backend to preserve a revoked deed', () => {
    const { form, sync } = fixture();
    form.reset();
    hydrateFigure(form, detail);
    const payload = figurePayload(form, sync(detail), detail.version);
    expect(payload).toMatchObject({
      version: 6,
      linkedClientId: 17,
      shareholding: { shares: 20 },
      controlCriteria: []
    });
    expect(payload.powerOfAttorney).toMatchObject({ deedNumber: '12345', cityId: '98001001' });
    expect(payload.powerOfAttorney).not.toHaveProperty('status');
    expect(form.valid).toBe(true);
    expect(availableShares(template, detail)).toBe(30);
  });

  it('checks capital exactly and invalidates a derived-only criterion below the threshold', () => {
    expect(meetsThreshold(5, 20, 25)).toBe(true);
    expect(meetsThreshold(24999, 100000, 25)).toBe(false);
    const { form, sync } = fixture('NATURAL', [
      'SHAREHOLDER',
      'BENEFICIAL_OWNER'
    ]);
    const shares = form.controls.shareholding.controls.shares;
    form.controls.control.setValue([]);
    shares.setValue(11);
    sync();
    expect(shares.hasError('max')).toBe(true);
    expect(form.controls.control.invalid).toBe(true);
    // 13 of 50 shares meets the threshold, but over the 10 available it is not a valid allocation.
    shares.setValue(13);
    sync();
    expect(shares.hasError('max')).toBe(true);
    expect(form.controls.control.invalid).toBe(true);
    form.controls.control.setValue(['DIRECTS_MANAGEMENT']);
    sync();
    expect(form.controls.control.valid).toBe(true);
    form.controls.control.setValue([]);
    sync(detail);
    expect(form.controls.control.valid).toBe(true);
    shares.setValue(12);
    sync(detail);
    expect(form.controls.control.invalid).toBe(true);
    expect(
      availableShares({
        ...template,
        capital: { status: 'UNKNOWN', totalShares: null, availableShares: null, assignedShares: 0 }
      })
    ).toBeNull();
  });

  it('requires CURP only for Mexican nationals and uses the business date for expiry boundaries', () => {
    const { form, sync } = fixture();
    const { curp, nationalityId } = form.controls.identity.controls;
    curp.setValue('');
    sync();
    expect(curp.hasError('required')).toBe(true);
    nationalityId.setValue(2);
    sync();
    expect(curp.valid).toBe(true);
    const { idTypeId, expiryDate, folio } = form.controls.identification.controls;
    idTypeId.setValue(1);
    folio.setValue('123456789');
    expiryDate.setValue('2026-12-13');
    sync();
    expect(expiryDate.hasError('expired')).toBe(true);
    expiryDate.setValue(businessDate);
    sync();
    expect(expiryDate.valid).toBe(true);
    expect(daysUntil('2027-01-13', businessDate)).toBe(30);
    expect(daysUntil('2027-01-14', businessDate)).toBe(31);
  });
});

describe('Mexican identifiers shared with the backend synthetic fixtures', () => {
  it.each([
    [
      'ZAXA900228AB5',
      true,
      true
    ],
    [
      'ZAXA900228AB4',
      true,
      false
    ],
    [
      'ZAXA900230ABA',
      true,
      false
    ],
    [
      'ZAXA000229AA7',
      true,
      true
    ],
    [
      'ZXÑ951105AB8',
      false,
      true
    ],
    [
      'ZXÑ951105AB9',
      false,
      false
    ],
    [
      'ZXN951105AB8',
      false,
      false
    ],
    [
      'XEXX010101000',
      true,
      false
    ],
    [
      'XAXX010101000',
      true,
      false
    ]
  ])('validates RFC %s', (rfc, natural, valid) => {
    expect(validMexicanRfc(normalizeMexicanTaxId(rfc), natural, businessDate)).toBe(valid);
  });
  it.each([
    [
      'ZAXA900228HNERNS08',
      'ZAXA900228AB5',
      true
    ],
    [
      'ZAXA900228HNERNS09',
      'ZAXA900228AB5',
      false
    ],
    [
      'ZAXA900228HZZRNS08',
      'ZAXA900228AB5',
      false
    ],
    [
      'ZAXA000229MDFRNSA9',
      'ZAXA000229AA7',
      true
    ],
    [
      'ZAXA000230MDFRNSA0',
      'ZAXA000230AA7',
      false
    ],
    [
      'ZAXA000229MDFRNSA9',
      'ZAXA900228AB5',
      false
    ]
  ])('validates CURP %s against RFC %s', (curp, rfc, valid) => {
    expect(validMexicanCurp(curp, rfc, businessDate)).toBe(valid);
  });
});

describe('Native legal figure command acknowledgments', () => {
  it('distinguishes committed, maker-checker and unrecognized responses', () => {
    expect(writeOutcome({ resourceId: 5, changes: { version: 0 } })).toBe('committed');
    expect(writeOutcome({ commandId: 17 }, 5)).toBe('pending');
    expect(writeOutcome({ resourceId: 5, commandId: 17, rollbackTransaction: true }, 5)).toBe('pending');
    expect(writeOutcome({ resourceId: 6, changes: { version: 1 } }, 5)).toBe('uncertain');
    expect(
      writeOutcome({ resourceId: 7, changes: { totalShares: 50 } }, 7, { totalShares: 50, expectedTotalShares: null })
    ).toBe('committed');
  });

  it('retains attempt identity for an ambiguous response and releases it for an authoritative conflict', () => {
    expect(uncertainWrite(new HttpErrorResponse({ status: 0 }), false)).toBe(true);
    expect(uncertainWrite(new HttpErrorResponse({ status: 403 }), true)).toBe(true);
    expect(uncertainWrite(new HttpErrorResponse({ status: 409 }), false)).toBe(true);
    expect(
      uncertainWrite(
        new HttpErrorResponse({
          status: 409,
          error: { userMessageGlobalisationCode: 'error.msg.legal.figure.version.stale' }
        }),
        false
      )
    ).toBe(false);
  });
});
