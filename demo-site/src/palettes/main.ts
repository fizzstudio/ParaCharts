// THE PALETTES PAGE'S SCRIPT: shows the chart chosen in the menu. Palettes are
// made and saved by the chart's own Control Panel.
import '../../../lib/index';
import { CHARTS } from './charts';

const menu = document.querySelector<HTMLSelectElement>('#chart')!;
const place = document.querySelector<HTMLElement>('.chart')!;

menu.append(...CHARTS.map(({ name }, i) => {
  const option = document.createElement('option');
  option.value = String(i);
  option.textContent = name;
  return option;
}));

// A new chart each time, not new data in the same one: a chart reads the
// reader's saved palettes and settings when it starts
function showChart(): void {
  const { data, config } = CHARTS[Number(menu.value)];
  const chart = document.createElement('para-chart');
  chart.config = { 'controlPanel.isControlPanelDefaultOpen': true, ...config };
  chart.setAttribute('manifest', data);
  place.replaceChildren(chart);
}

menu.addEventListener('change', showChart);
showChart();
