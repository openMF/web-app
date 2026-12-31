/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, Input, OnChanges } from '@angular/core';
import { DagreNodesOnlyLayout, Edge, Layout, Node, GraphModule } from '@swimlane/ngx-graph';
import * as shape from 'd3-shape';
import { Subject } from 'rxjs';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';

export class JobStep {
  id: number;
  stepName: string;
  order: number;
}

@Component({
  selector: 'mifosx-workflow-diagram',
  templateUrl: './workflow-diagram.component.html',
  styleUrls: ['./workflow-diagram.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    GraphModule
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class WorkflowDiagramComponent implements OnChanges {
  @Input() jobStepsData: JobStep[] = [];

  diagramSize: [
    number,
    number
  ] = [
    1024,
    300
  ];
  public nodes: Node[] = [];
  public links: Edge[] = [];
  public layoutSettings = {
    orientation: 'LR'
  };
  public curve: any = shape.curveLinear;
  public layout: Layout = new DagreNodesOnlyLayout();
  colorScheme = {
    domain: [
      '#5AA454',
      '#A10A28',
      '#C7B42C'
    ]
  };
  center$ = new Subject<any>();

  constructor() {}

  /** Builds the diagram again when the steps change. The graph only updates for new arrays. */
  ngOnChanges(): void {
    this.nodes = [];
    this.links = [];
    let nodeCounter = 0;
    for (const jobStep of this.jobStepsData) {
      const currentNode = `node_${jobStep.order}`;
      const node: Node = {
        id: currentNode,
        label: jobStep.stepName,
        data: {
          name: jobStep.stepName,
          order: jobStep.order
        }
      };
      this.nodes.push(node);

      if (nodeCounter > 0) {
        const edge: Edge = {
          id: `link_${jobStep.id}`,
          source: `node_${jobStep.order - 1}`,
          target: currentNode,
          label: '',
          data: {
            linkText: 'Precedes of'
          }
        };

        this.links.push(edge);
      }

      nodeCounter++;
    }
    // trigger center
    this.center$.next(undefined);
  }

  public getStyles(node: Node): any {
    return 'node_odd';
  }
}
