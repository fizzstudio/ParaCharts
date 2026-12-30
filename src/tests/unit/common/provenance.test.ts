// Where a chart's data came from: what the Data tab says, and our own
// manifests' sources
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { placesAt } from '../../../../lib/common/json_path';
import { linkToWords, sourceDetails, webPage } from '../../../../lib/common/provenance';
import { Localization } from '../../../../lib/l10n/l10n';

const words = new Localization(() => 'en');
const STORIES = join(__dirname, '../../../stories');
const MANIFESTS = [
  ...['coffee-carts', 'global-temperature', 'movie-tickets', 'nfl-salary-cap', 'video-games'].map(name => `uncertainty/${name}`),
  'thresholds/movie-tickets-target',
  ...['highest-mountains', 'ocean-areas', 'shuttle-missions', 'us-electricity'].map(name => `sketch/${name}`),
];
const manifestOf = (name: string) => JSON.parse(readFileSync(join(STORIES, `${name}.json`), 'utf8'));
const detailsOf = (name: string) => sourceDetails(manifestOf(name), words);

const R = '$.jim.datasets[0].series[*].records';
const YEARS = ['2022', '2023', '2024', '2025', '2026'];
/** Series with a value for each of five years, and what's said about them */
const chart = (provenance?: unknown, sources?: unknown, keys = ['Park'], measure = 'interval') => ({
  jim: {
    datasets: [{
      facets: { x: { variableType: 'independent', measure }, y: { variableType: 'dependent' } },
      series: keys.map(key => ({ key, records: YEARS.map((x, i) => ({ x, y: `${i}` })) })),
    }],
    provenance, sources,
  },
});
const textsOf = (manifest: unknown) => sourceDetails(manifest, words).groups.flatMap(({ items }) => items.map(({ values, method }) => `${values}: ${method}`));
const at = (year: string) => `${R}[?(@.x=='${year}')]`;

describe('sourceDetails', () => {
  it('says when no source is given, with no details to show', () => {
    for (const manifest of [chart(), chart([], []), {}, null, { jim: { sources: 'x', provenance: 3 } }]) {
      expect(sourceDetails(manifest, words)).toEqual({ summary: 'Source not given', groups: [] });
    }
  });
  it('is about everything, if there\'s no path', () => {
    expect(textsOf(chart([{ method: 'invented' }]))).toEqual(['All values: Made up']);
  });
  it('goes by the last statement about a value', () => {
    const general = { json: `${R}[*]`, method: 'published' };
    const one = { json: at('2026'), method: 'chosen' };
    expect(textsOf(chart([general, one]))).toEqual(['2022 to 2025: As published', '2026: Chosen by the chart\'s author']);
    // The general one replaces the other, so there's nothing left to say about it
    expect(textsOf(chart([one, general]))).toEqual(['All values: As published']);
  });
  it('takes a list of paths, and lists what isn\'t in a row', () => {
    expect(textsOf(chart([{ method: 'published' }, { json: [at('2022'), at('2024')], method: 'invented' }])))
      .toEqual(['2023, 2025, and 2026: As published', '2022 and 2024: Made up']);
  });
  it('lists categories, which have no order', () => {
    expect(textsOf(chart([{ json: `${R}[0:3]`, method: 'invented' }], [], ['Park'], 'nominal'))[0]).toBe('2022, 2023, and 2024: Made up');
  });
  it('names the series, unless it\'s the same for all of them', () => {
    const harbor = `$.jim.datasets[0].series[?(@.key=='Harbor')].records[0:3]`;
    const station = `$.jim.datasets[0].series[?(@.key=='Station')].records[4]`;
    const keys = ['Harbor', 'Station'];
    expect(textsOf(chart([{ json: [harbor, station], method: 'invented' }], [], keys))[0]).toBe('Harbor (2022 to 2024); Station (2026): Made up');
    expect(textsOf(chart([{ json: `${R}[0:3]`, method: 'invented' }], [], keys))[0]).toBe('2022 to 2024: Made up');
  });
  it('says which values have no source given', () => {
    const { groups } = sourceDetails(chart([{ json: at('2022'), method: 'invented' }]), words);
    expect(groups.at(-1)).toMatchObject({ heading: 'Source not given', facts: ['2023 to 2026'] });
  });
  it('adds a later statement to the source, unless it says where the values came from', () => {
    const sources = [{ id: 'a', title: 'A' }, { id: 'b', title: 'B' }];
    const from = (id: string) => ({ method: 'published', sources: [{ source: id, selector: { type: 'text-quote', match: 'Q' } }] });
    const low = { level: 'low', reason: 'Why' };
    const review = { json: at('2026'), confidence: low, note: 'Reviewed.' };
    const { summary, groups } = sourceDetails(chart([{ ...from('a'), note: 'First.' }, review], sources), words);
    expect(summary).toBe('A, and 1 other');
    expect(groups.map(({ heading }) => heading)).toEqual(['A', 'B']);
    expect(groups[0].items).toMatchObject([
      { values: '2022 to 2025', notes: ['First.'], confidence: undefined, quotes: [{ text: 'Q' }] },
      { values: '2026', notes: ['First.', 'Reviewed.'], confidence: { text: 'Low confidence', reason: 'Why' }, quotes: [{ text: 'Q' }] },
    ]);
    // A new source replaces what was said about the old one
    const replaced = sourceDetails(chart([from('a'), review, { json: at('2026'), ...from('b') }], sources), words);
    expect(replaced.groups[1]).toMatchObject({ heading: 'B', items: [{ values: '2026', notes: [], confidence: undefined }] });
    // The last confidence is the one that counts
    const again = sourceDetails(chart([from('a'), { confidence: low }, { confidence: { level: 'high' } }], sources), words);
    expect(again.groups[0].items).toMatchObject([{ values: 'All values', confidence: { text: 'High confidence' } }]);
  });
  it('doesn\'t take confidence for a source', () => {
    const { summary, groups } = sourceDetails(chart([{ json: at('2022'), confidence: { level: 'low' } }]), words);
    expect(summary).toBe('Source not given');
    expect(groups).toMatchObject([{ heading: 'Source not given', facts: ['2023 to 2026'], items: [{ values: '2022', confidence: { text: 'Low confidence' } }] }]);
  });
  it('warns that a path is wrong, since its values are listed with another source', () => {
    const sources = [{ id: 'a', title: 'A' }];
    const general = { method: 'published', sources: ['a'] };
    // A number for a string, a misspelling, more JSONPath than we read, not a path, no path, and one of two
    for (const json of [`${R}[?(@.x==2026)]`, '$.jim.dataset[0]', `${R}[?(@.x>'2025')]`, 3, [], [at('2025'), at('2062')]]) {
      const { summary, groups } = sourceDetails(chart([general, { json, method: 'invented' }], sources), words);
      expect(groups[0], `${json}`).toMatchObject({ heading: 'Some sources may be wrong', facts: [expect.any(String)], items: [] });
      // It still says that something's made up
      expect(summary, `${json}`).toBe('Partly made up, and partly from A');
    }
  });
  it('doesn\'t warn about a path to records that aren\'t loaded, unless it can\'t be read', () => {
    const headingsFor = (json: string) => {
      const manifest = chart([{ json, method: 'published' }]);
      manifest.jim.datasets[0].series.forEach(series => { delete (series as { records?: unknown }).records; });
      return sourceDetails(manifest, words).groups.map(({ heading }) => heading);
    };
    expect(headingsFor(at('2022'))).toEqual([]);
    expect(headingsFor('$..records')).toEqual(['Some sources may be wrong']);
  });
  it('names whoever published the most, and counts the others', () => {
    const sources = [{ id: 'a', publisher: { name: 'A' } }, { id: 'b', publisher: { name: 'B' } }];
    const provenance = [{ sources: ['b'], method: 'published' }, { json: at('2022'), sources: ['a'], method: 'published' }];
    expect(sourceDetails(chart(provenance, sources), words).summary).toBe('B, and 1 other');
  });
  it('says how much the values are trusted, why, and who says so', () => {
    const confidenceFor = (confidence: unknown) => sourceDetails(chart([{ method: 'published', confidence }]), words).groups[0].items[0].confidence;
    expect(confidenceFor({ level: 'very-low', reason: 'It\'s a guess.', by: { name: 'Ada' } })).toEqual({ text: 'Very low confidence, according to Ada', reason: 'It\'s a guess.' });
    expect(confidenceFor({ level: 'high' })).toEqual({ text: 'High confidence' });
    // Nobody has said, or it isn't a level we know
    for (const confidence of [undefined, 'low', { level: 'so-so' }, { reason: 'Why' }]) expect(confidenceFor(confidence)).toBeUndefined();
  });
  it('only links to web pages', () => {
    const sources = [{ id: 'a', title: 'A', url: 'javascript:alert(1)' }];
    const { groups: [group] } = sourceDetails(chart([{ sources: [{ source: 'a', selector: { type: 'text-quote', match: 'Q' } }] }], sources), words);
    expect(group.url).toBeUndefined();
    expect(group.items[0].quotes).toEqual([{ text: 'Q', url: undefined }]);
    expect(['data:text/html,x', 'file:///x', 'nothing', 3, undefined].map(webPage)).toEqual([undefined, undefined, undefined, undefined, undefined]);
  });
  it('links to the words on the page', () => {
    expect(linkToWords('https://example.org/a', '1850-1900, & on')).toBe('https://example.org/a#:~:text=1850%2D1900%2C%20%26%20on');
    expect(linkToWords('https://example.org/a#part', 'x')).toBe('https://example.org/a#part:~:text=x');
  });
});

describe('our manifests', () => {
  it('say who published their data, and what\'s made up', () => {
    expect(Object.fromEntries(MANIFESTS.map(name => [name.split('/')[1], detailsOf(name).summary]))).toEqual({
      'coffee-carts': 'Made up',
      'global-temperature': 'World Meteorological Organization, and 1 other',
      'movie-tickets': 'Screen International, and 2 others',
      'nfl-salary-cap': 'NFL.com, and 3 others',
      'video-games': 'GameDev Reports',
      'movie-tickets-target': 'Partly made up, and partly from Screen International, and 2 others',
      'highest-mountains': 'Wikipedia, and 1 other',
      'ocean-areas': 'National Oceanic and Atmospheric Administration',
      'shuttle-missions': 'Wikipedia',
      'us-electricity': 'U.S. Energy Information Administration',
    });
  });
  it('say that the target is made up, not the sales', () => {
    expect(detailsOf('thresholds/movie-tickets-target').groups.at(-1)).toMatchObject({ heading: 'No source', items: [{ values: 'Target threshold', method: 'Made up' }] });
  });
  it('say when a page was published, or last updated', () => {
    expect(detailsOf('sketch/ocean-areas').groups[0].facts).toEqual([
      'National Oceanic and Atmospheric Administration', 'Updated July 28, 2023', 'Looked up December 30, 2026']);
  });
  it('say that one year\'s ticket sales are less certain', () => {
    const item = detailsOf('uncertainty/movie-tickets').groups.flatMap(({ items }) => items).find(({ values }) => values === '2024');
    expect(item!.confidence).toEqual({ text: 'Low confidence', reason: expect.stringMatching(/^No other source was found/) });
    // The quote shows that it's as published
    expect(item!.method).toBeUndefined();
  });
  it('say how a value was worked out', () => {
    const items = detailsOf('uncertainty/video-games').groups[0].items;
    expect(items[1]).toMatchObject({ values: '2024', method: 'Worked out from other figures', notes: ['Worked out as 201.6 ÷ 1.091', expect.any(String)] });
  });

  describe.each(MANIFESTS)('%s', name => {
    const manifest = manifestOf(name);
    const { sources = [], provenance } = manifest.jim;

    it('accounts for every value', () => {
      expect(detailsOf(name).groups.map(({ heading }) => heading)).not.toContain('Source not given');
      expect(detailsOf(name).groups.map(({ heading }) => heading)).not.toContain('Some sources may be wrong');
    });
    it('has only paths that select something, and sources that are listed', () => {
      const ids = sources.map(({ id }: { id: string }) => id);
      expect(new Set(ids).size).toBe(ids.length);
      for (const { json, sources: cited = [], derivation } of provenance) {
        for (const path of [json, derivation?.from ?? []].flat()) expect(placesAt(manifest, path), path).not.toHaveLength(0);
        for (const each of cited) expect(ids).toContain(each.source ?? each);
      }
      for (const { primarySource } of sources) if (primarySource) expect(ids).toContain(primarySource);
      for (const { url } of sources) if (url) expect(webPage(url)).toBeDefined();
    });
    // Catches a number that was copied wrong. A quote for the whole of a table
    // is its title, with no values in it.
    it('quotes each published value', () => {
      for (const { json, method, sources: cited } of provenance) {
        if (method !== 'published') continue;
        const places = [json].flat().filter(path => !path.endsWith('[*]')).flatMap(path => placesAt(manifest, path) ?? []);
        const quotes = cited.map((each: any) => each.selector.match).join(' ').replace(/(\d),(\d{3})/g, '$1$2');
        const numbers = (quotes.match(/\d+(\.\d+)?/g) ?? []).map(Number);
        for (const place of places) {
          const record = place.reduce((value: any, key) => value[key], manifest);
          expect(numbers, record.x).toContain(Number(record.y));
        }
      }
    });
  });
});
