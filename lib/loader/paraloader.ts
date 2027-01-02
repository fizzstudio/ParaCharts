import { Dataset, Manifest, type Datatype, type AllSeriesData, hasInlineData, DatasetManifest } from '@fizz/chartsignal-internal';
import { type ChartType, asSubtype } from '../chart_types/chart_type';

import papa from 'papaparse';

import { getLogger } from '@fizz/logger';
import { concatenateSeriesLabels, firstDataset } from './common';

/**
 * Type of data source
 * @public
 */
export type SourceKind = 'fizz-chart-data' | 'url' | 'content';

/**
 * Metadata for a field in a data set
 * @public
 */
export type FieldInfo = {
  name: string;
  type: Datatype;
};

/**
 * The result of parsing a CSV file.
 * Contains both the raw data rows and the information about each field.
 * @public
 */
export type CSVParseResult = {
  data: Record<string, string>[];
  fields: FieldInfo[];
};

/**
 * Error codes for loader errors.
 * @public
 */
export enum LoadErrorCode {
  NETWORK_ERROR = 'NETWORK_ERROR',
  CSV_PARSE_ERROR = 'CSV_PARSE_ERROR',
  CSV_EMPTY = 'CSV_EMPTY',
  CSV_INVALID_FORMAT = 'CSV_INVALID_FORMAT',
  MANIFEST_PARSE_ERROR = 'MANIFEST_PARSE_ERROR',
  BRAILLE_TRANSLATION_ERROR = 'BRAILLE_TRANSLATION_ERROR',
  UNKNOWN = 'UNKNOWN',
}

/**
 * Error thrown by loader functions.
 * @public
 */
export class LoadError extends Error {
  constructor(
    public readonly code: LoadErrorCode,
    message: string
  ) {
    super(message);
    this.name = 'LoadError';
  }
}

/**
 * Parse CSV text into structured data with field information.
 * @param csvText - Raw CSV content
 * @returns Parse result containing an array of records (key-value pairs) and field info
 * @throws LoadError If CSV parsing fails or returns no data
 * @public
 */
export function parseCSV(csvText: string): CSVParseResult {
  const result = papa.parse<Record<string, string>>(csvText, {
    header: true,
    // 'greedy' also skips rows that contain only delimiters/whitespace (e.g.
    // ",,," from a spreadsheet export), which would otherwise become empty
    // datapoints and break numeric value parsing downstream. Rows with partial
    // data (some cells empty) are still preserved.
    skipEmptyLines: 'greedy',
  });
  
  const fatalErrors = result.errors.filter(e => e.type !== 'Delimiter');
  if (fatalErrors.length > 0) {
    throw new LoadError(
      LoadErrorCode.CSV_PARSE_ERROR,
      `Failed to parse CSV: ${fatalErrors[0].message}`
    );
  }
  
  if (result.data.length === 0) {
    throw new LoadError(LoadErrorCode.CSV_EMPTY, 'CSV parsing returned no data');
  }
  
  return {
    data: result.data,
    fields: extractFieldInfo(result.data)
  };
}

/**
 * Transform CSV data into series data format.
 * @param csvData - Parsed CSV rows
 * @param seriesKeys - Keys of series to extract
 * @param indepKey - Independent variable key
 * @returns Series data map
 */
function buildSeriesDataFromCSV(
  csvData: Record<string, string>[],
  seriesKeys: string[],
  indepKey: string
): AllSeriesData {
  const data: AllSeriesData = {};
  
  csvData.forEach((row) => {
    Object.entries(row).forEach(([field, val]) => {
      if (seriesKeys.includes(field)) {
        if (!data[field]) {
          data[field] = [];
        }
        data[field].push({
          x: row[indepKey],
          y: val as string
        });
      }
    });
  });
  
  return data;
}

/**
 * Process external data by loading CSV and converting to series format.
 * @param manifest - Manifest with external data source
 * @returns Series data
 * @throws {LoadError} If data loading or processing fails
 */
async function processExternalData(
  manifest: Manifest, url: string
): Promise<AllSeriesData> {
  const dataset = firstDataset(manifest);
  /*if (!dataset.href?.path) {
    throw new LoadError(LoadErrorCode.CSV_INVALID_FORMAT, 'External data source requires a path');
  }
  
  const url = dataset.href.path;*/
  const response = await fetch(url);
  if (!response.ok) {
    throw new LoadError(LoadErrorCode.NETWORK_ERROR, `Failed to fetch CSV from ${url}: ${response.status} ${response.statusText}`);
  }
  const csvText = await response.text();
  const parseResult = parseCSV(csvText);
  const csvData = parseResult.data;
  
  if (csvData.length === 0) {
    return {};
  }
  
  const seriesKeys = dataset.series.map(series => series.key);
  const fields = Object.keys(csvData[0]);
  const indepKey = fields.filter(field => !seriesKeys.includes(field))[0];
  
  if (!indepKey) {
    throw new LoadError(LoadErrorCode.CSV_INVALID_FORMAT, 'Unable to determine independent variable from CSV data');
  }
  
  const data = buildSeriesDataFromCSV(csvData, seriesKeys, indepKey);
  return data;
}

/**
 * Extract field information from parsed CSV data.
 * @param data - Parsed CSV rows
 * @returns List of field names and detected types
 */
function extractFieldInfo(data: Record<string, string>[]): FieldInfo[] {
  if (data.length === 0) {
    return [];
  }
  
  const fields = Object.keys(data[0]);
  
  return fields.map(field => ({
    name: field,
    // XXX need to detect date formats
    type: isNaN(parseFloat(data[0][field]))
      ? 'string'
      : 'number'
  }));
}

/**
 * Represents the data loaded from a source, including the manifest and optional series data.
 * @public
 */
export type LoadedData = {
  manifest: Manifest;
  data?: AllSeriesData;
};

const CHART_DATA_MODULE_PREFIX = './node_modules/@fizz/chart-data/data/';

/**
 * Load manifest from content, URL, or fizz-chart-data module.
 * @param kind - Source type
 * @param manifestInput - Manifest content or path
 * @returns Parsed manifest
 * @throws {LoadError} If manifest loading or parsing fails
 * @internal
 */
async function loadManifest(
  kind: SourceKind,
  manifestInput: string
): Promise<Manifest> {
  try {
    if (kind === 'content') {
      return JSON.parse(manifestInput);
    }
    
    let filePath = '';
    if (kind === 'fizz-chart-data') {
      filePath = CHART_DATA_MODULE_PREFIX;
    }
    filePath += manifestInput;
    const manifestRaw = await fetch(filePath);
    
    if (!manifestRaw.ok) {
      throw new LoadError(LoadErrorCode.NETWORK_ERROR, `Failed to fetch manifest from ${filePath}: ${manifestRaw.status} ${manifestRaw.statusText}`);
    }
    
    return await manifestRaw.json() as Manifest;
  } catch (error) {
    if (error instanceof LoadError) {
      throw error;
    }
    throw new LoadError(LoadErrorCode.MANIFEST_PARSE_ERROR, `Failed to load manifest: ${error instanceof Error ? error.message : String(error)}`);
  }
}

/**
 * Apply optional overrides to manifest.
 * @param manifest - Manifest to modify
 * @param chartType - Optional chart type override
 * @param description - Optional description override
 * @internal
 */
function applyManifestOverrides(
  manifest: Manifest,
  chartType?: ChartType,
  description?: string
): void {
  const dataset = firstDataset(manifest);
  if (chartType) {
    dataset.representation = {
      type: 'chart',
      subtype: asSubtype(chartType)
    };
  }
  if (description) {
    dataset.description = description;
  }
}

const log = getLogger('ParaLoader');

/**
 * Load and process a chart manifest.
 * @param kind - Source type for manifest
 * @param manifestInput - Manifest content or path
 * @param chartType - Optional chart type override
 * @param description - Optional description override
 * @returns Loaded manifest and optional external data
 * @throws {LoadError} If loading or processing fails
 * @public
 */
export async function load(
  kind: SourceKind,
  manifestInput: string,
  chartType?: ChartType,
  description?: string,
  url?: string
): Promise<LoadedData> {
  const manifest = await loadManifest(kind, manifestInput);
  let data: AllSeriesData | undefined = undefined;

  if (!hasInlineData(manifest)) {
    data = await processExternalData(manifest, url!);
  }

  log.info('manifest loaded');
  applyManifestOverrides(manifest, chartType, description);
  if (chartType) {
    log.info('manifest chart type changed');
  }
  if (description) {
    log.info('manifest description changed');
  }
  return { manifest, data };
}

/** @public */
export type CsvDataType = 'string' | 'number' | 'date';

/** @public */
export interface CsvInferredDefaults {
  chartTitle: string;
  xAxis: {
    title: string;
    dataType: CsvDataType;
  };
  yAxis: {
    title: string;
    dataType: CsvDataType;
  };
}

function generateTitleFromFileName(fileName: string): string {
  if (!fileName) return '';
  return fileName
    .replace(/\.[^.]+$/, '')
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
}

function isDateFormat(value: string): boolean {
  if (!value || value.trim() === '') return false;
  const trimmed = value.trim();

  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
    return !isNaN(new Date(trimmed).getTime());
  }

  if (/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(trimmed)) {
    return !isNaN(new Date(trimmed).getTime());
  }

  return false;
}

function isFourDigitYear(value: string): boolean {
  if (!value || value.trim() === '') return false;
  // Strip trailing asterisks or other markers (e.g., "2018*")
  const cleaned = value.trim().replace(/\*+$/, '');
  return /^\d{4}$/.test(cleaned);
}

function headerSuggestsYear(header: string): boolean {
  const lower = header.toLowerCase();
  const alphaOnly = lower.replace(/[^a-z]/g, '');
  return lower.includes('year') || lower.includes('date') || alphaOnly === 'yr';
}

function isValidNumber(value: string): boolean {
  if (!value || value.trim() === '') return false;
  const num = Number(value.trim());
  return !isNaN(num) && isFinite(num);
}

function inferColumnDataType(values: string[], header: string): CsvDataType {
  if (values.length === 0) return 'string';

  if (values.every(isDateFormat)) {
    return 'date';
  }

  if (headerSuggestsYear(header) && values.every(isFourDigitYear)) {
    return 'date';
  }

  if (values.every(isValidNumber)) {
    return 'number';
  }

  return 'string';
}

/** @public */
export function inferDefaultsFromCsvText(csvText: string, fileName?: string): CsvInferredDefaults {
  // Drop blank lines and rows that contain only delimiters/whitespace (e.g.
  // ",,," from a spreadsheet export); keep rows that have any non-empty cell so
  // partial data is preserved. Mirrors parseCSV's 'greedy' empty-line handling.
  const lines = csvText
    .split('\n')
    .filter(line => line.split(',').some(cell => cell.trim() !== ''));

  if (lines.length < 2) {
    throw new LoadError(LoadErrorCode.CSV_INVALID_FORMAT, 'CSV must have at least a header row and one data row');
  }

  const headers = lines[0].split(',').map(h => h.trim());

  if (headers.length < 2) {
    throw new LoadError(LoadErrorCode.CSV_INVALID_FORMAT, 'CSV must have at least two columns');
  }

  const dataRows = lines.slice(1).map(line => line.split(',').map(v => v.trim()));

  const xValues = dataRows.map(row => row[0] || '');
  const yValues = dataRows.map(row => row[1] || '');

  // Build y-axis title by concatenating all series headers (excluding x-axis)
  const yAxisTitle = concatenateSeriesLabels(headers.slice(1));

  return {
    chartTitle: generateTitleFromFileName(fileName || ''),
    xAxis: {
      title: headers[0],
      dataType: inferColumnDataType(xValues, headers[0]),
    },
    yAxis: {
      title: yAxisTitle,
      dataType: inferColumnDataType(yValues, headers[1] || ''),
    },
  };
}

/** @public */
export type ChartTypeInput = 'line' | 'horizontal_bar' | 'vertical_bar' | 'pie' | 'donut';

/** @public */
export interface ManifestBuilderInput {
  csvText: string;
  chartType: ChartTypeInput;
  chartTitle: string;
  xAxis?: {
    variableType: CsvDataType;
    title: string;
    /** Optional unit label for the X-axis (e.g., 'year', 'km'). */
    units?: string;
  };
  yAxis?: {
    title: string;
    /** Optional unit label for the Y-axis (e.g., 'dollars', 'feet'). */
    units?: string;
    /** Optional scale multiplier for Y-axis values (e.g., 1000 for thousands, 1000000 for millions). */
    multiplier?: number;
  };
}

/**
 * Build a Paracharts manifest from CSV text and chart configuration.
 * 
 * @param input - Chart configuration including CSV text, type, and axis settings
 * @returns A Manifest object ready to be loaded by ParaHeadless
 * @public
 */
export function buildManifestFromCsv(input: ManifestBuilderInput): Manifest {
  const { csvText, chartType, chartTitle, xAxis, yAxis } = input;
  
  const { data: rows, fields } = parseCSV(csvText);
  const headers = fields.map(f => f.name);
  
  // First column is the independent variable (x), rest are series keys
  const indepKey = headers[0];
  const seriesKeys = headers.slice(1).filter(h => h.length > 0);

  const isPastryChart = chartType === 'pie' || chartType === 'donut';
  const isHorizontalBar = chartType === 'horizontal_bar';

  // For bar/line charts, axis config is required
  if (!isPastryChart && (!xAxis || !yAxis)) {
    throw new LoadError(
      LoadErrorCode.CSV_INVALID_FORMAT,
      `xAxis and yAxis parameters are required for ${chartType} charts`
    );
  }

  // Map xAxis.variableType to manifest measure/datatype
  const variableTypeMap: Record<CsvDataType, { measure: 'nominal' | 'interval'; datatype: Datatype }> = {
    'string': { measure: 'nominal', datatype: 'string' },
    'number': { measure: 'interval', datatype: 'number' },
    'date': { measure: 'interval', datatype: 'date' }
  };

  // Map chartType to manifest type
  const manifestTypeMap: Record<ChartTypeInput, ChartType> = {
    'horizontal_bar': 'bar',
    'vertical_bar': 'column',
    'line': 'line',
    'pie': 'pie',
    'donut': 'donut'
  };

  // Build facets based on chart type
  let facets: DatasetManifest['facets'];

  if (isPastryChart) {
    // Pie/donut charts: derive facets from series keys
    facets = {
      x: {
        label: 'Category',
        variableType: 'independent',
        measure: 'nominal',
        datatype: 'string',
        displayType: {
          type: 'marking'
        }
      },
      y: {
        label: 'Value',
        variableType: 'dependent',
        measure: 'ratio',
        datatype: 'number',
        displayType: {
          type: 'angle'
        }
      }
    };
  } else {
    // Bar/line charts: use provided axis config
    const xTypeConfig = variableTypeMap[xAxis!.variableType];
    
    facets = {
      x: {
        label: xAxis!.title,
        variableType: 'independent',
        measure: xTypeConfig.measure,
        datatype: xTypeConfig.datatype,
        units: xAxis!.units,
        displayType: {
          type: 'axis',
          orientation: 'horizontal'
        }
      },
      y: {
        label: yAxis!.title,
        variableType: 'dependent',
        measure: 'ratio',
        datatype: 'number',
        units: yAxis!.units,
        multiplier: yAxis!.multiplier,
        displayType: {
          type: 'axis',
          orientation: 'vertical'
        }
      }
    };
  }

  const yBaseKind: 'dimensioned' | 'number' = yAxis?.units ? 'dimensioned' : 'number';

  // Build inline records for each series
  const seriesWithRecords = seriesKeys.map(key => {
    const records = rows.map(row => ({
      x: row[indepKey],
      y: row[key]
    }));
    return {
      key,
      topic: {
        baseQuantity: key.toLowerCase(),
        baseKind: yBaseKind
      },
      records
    };
  });

  const datasetTopic = yAxis?.units ? {
    baseQuantity: chartTitle,
    baseKind: 'dimensioned' as const,
  } : undefined;

  return {
    jim: {
      datasets: [
        {
          representation: {
            type: 'chart',
            subtype: asSubtype(manifestTypeMap[chartType])
          },
          title: chartTitle,
          ...(datasetTopic && { topic: datasetTopic }),
          facets,
          series: seriesWithRecords
        }
      ]
    }
  };
}
