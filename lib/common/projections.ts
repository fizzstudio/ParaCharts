// PROJECTIONS: points that are forecasts or estimates, not actual values: the
// chart.projections setting, their x-axis labels separated by semicolons
// ("2026; 2027"; '' for none). Not colons or commas, which times and dates
// have in them.

/** The projected points' labels */
export function projectedLabels(setting: string): string[] {
  return setting.split(';').map(label => label.trim()).filter(label => label);
}

/** Whether the point with this label, as it is in the data, is a projection */
export function isProjectedLabel(setting: string, label: string | undefined): boolean {
  return label !== undefined && projectedLabels(setting).includes(label.trim());
}
