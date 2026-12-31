/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { NgModule } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { WorkflowDiagramComponent } from './workflow-diagram.component';

// Jest can not load d3. These tests only look at the nodes and links that are given to the graph.
jest.mock('d3-shape', () => ({ curveLinear: {} }));
jest.mock('@swimlane/ngx-graph', () => {
  @NgModule({})
  class GraphModule {}
  return { GraphModule, DagreNodesOnlyLayout: class {} };
});

describe('WorkflowDiagramComponent', () => {
  let fixture: ComponentFixture<WorkflowDiagramComponent>;

  beforeEach(() => {
    TestBed.overrideComponent(WorkflowDiagramComponent, { set: { template: '', imports: [] } });
    fixture = TestBed.createComponent(WorkflowDiagramComponent);
  });

  function show(...names: string[]) {
    fixture.componentRef.setInput(
      'jobStepsData',
      names.map((stepName, index) => ({ stepName, order: index + 1 }))
    );
    fixture.detectChanges();
  }

  const labels = () => fixture.componentInstance.nodes.map((node) => node.label);
  const links = () => fixture.componentInstance.links.map((link) => `${link.source} > ${link.target}`);

  it('shows the steps in order', () => {
    show('APPLY_CHARGE', 'CHECK_DUE', 'UPDATE_ARREARS');

    expect(labels()).toEqual([
      'APPLY_CHARGE',
      'CHECK_DUE',
      'UPDATE_ARREARS'
    ]);
    expect(links()).toEqual([
      'node_1 > node_2',
      'node_2 > node_3'
    ]);
  });

  it('shows only the new steps when they change', () => {
    show('APPLY_CHARGE', 'CHECK_DUE', 'UPDATE_ARREARS');
    show('WC_BREACH', 'WC_FEE');

    expect(labels()).toEqual([
      'WC_BREACH',
      'WC_FEE'
    ]);
    expect(links()).toEqual(['node_1 > node_2']);
  });
});
