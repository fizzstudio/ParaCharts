/* ParaCharts: Areas
Copyright (C) 2026 Fizz Studio

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as published
by the Free Software Foundation, either version 3 of the License, or
(at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program.  If not, see <https://www.gnu.org/licenses/>.*/

import { Vec2 } from '../common/vector';

/**
 * The corners of the area between a line and the baseline. It can cross the
 * baseline: what's above it and what's below it are both filled.
 */
export function areaCorners(line: readonly { x: number, y: number }[], baselineY: number): Vec2[] {
  if (line.length < 2) return [];
  return [
    ...line.map(({ x, y }) => new Vec2(x, y)),
    new Vec2(line.at(-1)!.x, baselineY),
    new Vec2(line[0].x, baselineY),
  ];
}
