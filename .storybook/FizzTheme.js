/* ParaCharts: Fizz Studio Theme
Copyright (C) 2025 Fizz Studio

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

import { create } from 'storybook/theming/create';

export default create({
  base: 'light',
  brandTitle: 'Fizz Studio',
  // Relative, so it's also found when Storybook is published in a subfolder
  brandImage: './fizz-logo.svg',
  brandTarget: '_self',
});