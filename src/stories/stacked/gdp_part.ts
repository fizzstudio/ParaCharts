// Parts of the GDP chart (gdp.json), for stories that need fewer values.
import gdp from './gdp.json';

/**
 * A manifest with one series of the GDP chart, or only one of its years, as a
 * URL. It keeps its own citations.
 */
export function gdpPart(key: string, title: string, year?: string): string {
  const manifest = structuredClone(gdp) as any;
  const [dataset] = manifest.jim.datasets;
  dataset.title = title;
  dataset.series = dataset.series.filter((series: { key: string }) => series.key === key);
  if (year) {
    dataset.series[0].records = dataset.series[0].records.filter((record: { x: string }) => record.x === year);
  }
  manifest.jim.provenance = manifest.jim.provenance.filter((statement: { json: string }) =>
    statement.json.includes(`'${key}'`) && (!year || statement.json.includes(`'${year}'`)));
  const cited = new Set(manifest.jim.provenance.flatMap((statement: { sources: { source: string }[] }) =>
    statement.sources.map(({ source }) => source)));
  manifest.jim.sources = manifest.jim.sources.filter((source: { id: string }) => cited.has(source.id));
  delete manifest.extensions;
  return `data:application/json,${encodeURIComponent(JSON.stringify(manifest))}`;
}
