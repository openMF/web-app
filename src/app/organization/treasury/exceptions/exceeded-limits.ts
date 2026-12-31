/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import {
  compareDecimal,
  decimalToString,
  floorPercent,
  subtractDecimal,
  toDecimal
} from '../../base-teller/workspace/teller-decimal';
import { LimitEvaluation } from '../treasury.models';

/** How far a batch goes beyond a limit that the backend reported as exceeded. */
export interface LimitExcess {
  check: LimitEvaluation;
  /** Evaluated value less the maximum. */
  excess: string;
  /** Excess in whole percent of the maximum, rounded down. */
  percent: number | null;
  /** Places on a bar that ends at the ceiling, or at the evaluated value where no ceiling is stated. */
  maximumAt: number;
  evaluatedAt: number;
}

/**
 * Compares the limits that the backend found exceeded. Whether they are, and what follows from it,
 * is never decided here.
 */
export function exceededLimits(checks: LimitEvaluation[]): LimitExcess[] {
  return checks
    .filter(({ outcome }) => outcome === 'EXCEEDED' || outcome === 'PROHIBITED')
    .flatMap((check) => {
      const evaluated = toDecimal(check.evaluated);
      const maximum = toDecimal(check.maximum);
      if (!evaluated || !maximum) {
        return [];
      }
      const ceiling = toDecimal(check.ceiling);
      const end = ceiling && compareDecimal(ceiling, evaluated) > 0 ? ceiling : evaluated;
      const excess = subtractDecimal(evaluated, maximum);
      return [
        {
          check,
          excess: decimalToString(excess),
          percent: floorPercent(excess, maximum),
          maximumAt: floorPercent(maximum, end) ?? 0,
          evaluatedAt: floorPercent(evaluated, end) ?? 0
        }
      ];
    });
}
