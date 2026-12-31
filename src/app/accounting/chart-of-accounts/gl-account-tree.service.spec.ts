/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { GLAccount } from 'app/shared/models/general.model';
import { GLAccountNode } from './gl-account-node.model';
import { GL_ACCOUNT_TYPES, GlAccountTreeService } from './gl-account-tree.service';

describe('GlAccountTreeService', () => {
  let service: GlAccountTreeService;

  const makeAccount = (overrides: Partial<GLAccount> & { id?: any }): GLAccount =>
    ({
      id: 1,
      name: 'Account',
      glCode: '1000',
      type: { id: 1, code: 'accountType.asset', value: 'ASSET' },
      usage: { id: 1, code: 'accountUsage.detail', value: 'DETAIL' },
      manualEntriesAllowed: true,
      disabled: false,
      description: 'Desc',
      ...overrides
    }) as GLAccount;

  const collectDescendants = (node: GLAccountNode): GLAccountNode[] =>
    node.children.reduce<GLAccountNode[]>((acc, child) => acc.concat(child, collectDescendants(child)), []);

  beforeEach(() => {
    service = new GlAccountTreeService();
  });

  it('builds the five type groups in canonical order and nests parent/child accounts', () => {
    const accounts = [
      makeAccount({
        id: 1,
        name: 'Current Assets',
        glCode: '1100',
        type: { id: 1, code: 'asset', value: 'ASSET' },
        tagId: { id: 5, name: 'Cash' }
      }),
      makeAccount({
        id: 2,
        name: 'Petty Cash',
        glCode: '1101',
        parentId: 1,
        disabled: true,
        type: { id: 1, code: 'asset', value: 'ASSET' }
      }),
      makeAccount({
        id: 3,
        name: 'Accounts Payable',
        glCode: '2000',
        type: { id: 2, code: 'liability', value: 'LIABILITY' }
      })
    ];

    const tree = service.buildGLAccountTree(accounts);
    expect(tree.map((g) => g.type)).toEqual([...GL_ACCOUNT_TYPES]);
    expect(tree.every((g) => g.isTypeGroup)).toBe(true);

    const [
      assetGroup,
      liabilityGroup,
      equityGroup,
      incomeGroup,
      expenseGroup
    ] = tree;
    expect(assetGroup.children).toHaveLength(1);
    const parentNode = assetGroup.children[0];
    expect(parentNode.name).toBe('Current Assets');
    expect(parentNode.tagName).toBe('Cash');
    expect(parentNode.children).toHaveLength(1);
    expect(parentNode.children[0].name).toBe('Petty Cash');
    expect(parentNode.children[0].disabled).toBe(true);
    expect(parentNode.children[0].parent).toBe(parentNode);

    expect(liabilityGroup.children).toHaveLength(1);
    expect(liabilityGroup.children[0].name).toBe('Accounts Payable');
    expect(equityGroup.children).toEqual([]);
    expect(incomeGroup.children).toEqual([]);
    expect(expenseGroup.children).toEqual([]);
  });

  it('breaks direct self-references as well as 2-node and 3-node parent cycles without hiding accounts', () => {
    const accounts = [
      makeAccount({ id: 10, name: 'Self Loop', parentId: 10 }),
      makeAccount({ id: 20, name: 'Cycle A', parentId: 21 }),
      makeAccount({ id: 21, name: 'Cycle B', parentId: 20 }),
      makeAccount({ id: 30, name: 'Tri 1', parentId: 31 }),
      makeAccount({ id: 31, name: 'Tri 2', parentId: 32 }),
      makeAccount({ id: 32, name: 'Tri 3', parentId: 30 })
    ];

    const tree = service.buildGLAccountTree(accounts);
    const assetDescendants = collectDescendants(tree[0]);

    expect(assetDescendants.map((n) => n.id)).toEqual(
      expect.arrayContaining([
        10,
        20,
        21,
        30,
        31,
        32
      ])
    );
    expect(assetDescendants).toHaveLength(6);
  });

  it('ignores duplicate IDs, null/missing-ID entries, and non-array inputs safely', () => {
    expect(service.buildGLAccountTree(null as unknown as GLAccount[]).every((g) => g.children.length === 0)).toBe(true);
    expect(
      service.buildGLAccountTree({ bad: true } as unknown as GLAccount[]).every((g) => g.children.length === 0)
    ).toBe(true);

    const accounts = [
      null as unknown as GLAccount,
      makeAccount({ id: undefined as unknown as number, name: 'No ID' }),
      makeAccount({ id: 1, name: 'Original' }),
      makeAccount({ id: 1, name: 'Duplicate' }),
      makeAccount({ id: 2, name: 'Orphan Child', parentId: 999 })
    ];

    const tree = service.buildGLAccountTree(accounts);
    const assetChildren = tree[0].children;
    expect(assetChildren).toHaveLength(2);
    expect(assetChildren.map((n) => n.name)).toEqual([
      'Original',
      'Orphan Child'
    ]);
  });

  it('matches account type groups case-insensitively with surrounding whitespace and updates treeDataChange on initialize', () => {
    const emissions: GLAccountNode[][] = [];
    service.treeDataChange.subscribe((data) => emissions.push(data));

    const accounts = [
      makeAccount({ id: 1, name: 'Mixed Case Asset', type: { id: 1, code: 'asset', value: '  Asset ' } }),
      makeAccount({ id: 2, name: 'Lowercase Expense', type: { id: 5, code: 'expense', value: 'expense' } }),
      makeAccount({ id: 3, name: 'Unknown Type', type: { id: 9, code: 'other', value: 'CUSTOM' } })
    ];

    service.initialize(accounts);

    expect(service.treeData[0].children.map((n) => n.name)).toEqual(['Mixed Case Asset']);
    expect(service.treeData[0].children[0].type).toBe('ASSET');
    expect(service.treeData[4].children.map((n) => n.name)).toEqual(['Lowercase Expense']);
    expect(service.treeData[4].children[0].type).toBe('EXPENSE');
    expect(emissions).toHaveLength(2);
    expect(emissions[0]).toEqual([]);
    expect(emissions[1]).toBe(service.treeData);
  });
});
