import type { Fact } from '../common/fact';
import { formatBox, type Datapoint } from "@fizz/chartsignal-internal";
import { datapointIdToCursor, SettingsManager } from "../state";
import { PointChartInfo } from "./point_chart";
import { LegendItem, LegendItemsWithPosition } from "../view/legend";
import { DataSymbols } from "../view/symbol";
import { DeepReadonly, LegendConfig } from "../config/config_types";
import { NavMap } from '../view/layers';
import { populateNavMap } from '../navigation/nav_map_builder';

export class BubbleChartInfo extends PointChartInfo {

    minZ = 0;
    medZ = 0;
    maxZ = 0;
    protected _addSettingControls(): void {
        super._addSettingControls();
        const numericVariables = Object.entries(this._paraState.originalManifest!.jim.datasets[0].facets).filter(f =>
            f[1].datatype == 'number').map(f => f[1].label);
        const stringVariables = Object.entries(this._paraState.originalManifest!.jim.datasets[0].facets).filter(f =>
            f[1].datatype == 'string').map(f => f[1].label);
        this._paraState.settingControls.insert('type.bubble.xFacet', {
            options: numericVariables
        });
        this._paraState.settingControls.insert('type.bubble.yFacet', {
            options: numericVariables
        });
        this._paraState.settingControls.insert('type.bubble.bubbleFacet', {
            options: numericVariables
        });
        this._paraState.settingControls.insert('type.bubble.labelFacet', {
            options: ['', ...stringVariables]
        });
        this._paraState.settingControls.insert('type.bubble.maxBubbleSize');
        this._paraState.settingControls.insert('type.bubble.minBubbleSize');
    }


    protected seriesAndVal = (datapointId: string) => {
        const { seriesKey, index } = datapointIdToCursor(datapointId);
        const series = this._paraState.model!.atKey(seriesKey)!;
        const dp = series[index];
        if (this._paraState.config.type.bubble.labelFacet !== '') {
            return `${formatBox(dp.facetBox('label')!, 'raw')} (${formatBox(dp.facetBox('x')!, 'raw')}, ${formatBox(dp.facetBox('y')!, 'raw')}, ${formatBox(dp.facetBox('z')!, 'raw')})`;
        }
        return `${series.label} (${formatBox(dp.facetBox('x')!, 'raw')}, ${formatBox(dp.facetBox('y')!, 'raw')}, ${formatBox(dp.facetBox('z')!, 'raw')})`;
    };

     protected _createNavMap() {
        this._navMap = new NavMap(this._paraState, this);
        this._createChartLandingNode();
    }

    protected _populateNavMap(): void {
        populateNavMap(this._navMap!, this);
    }

    protected _shouldDrawLegendWithConfig(config: DeepReadonly<LegendConfig>): boolean {
        const should = config.isDrawLegend
            && (config.isAlwaysDrawLegend || this._paraState.model!.multi);
        return should;
    }

    legend(): LegendItemsWithPosition[] {
        const model = this._paraState.model!;
        //let symbolType = series.symbol;
        const types = new DataSymbols().types;
        const allZ = this._paraState.model!.allPoints.map(dp => dp.facetValueAsNumber("z")!);
        const maxZ = Math.max(...allZ);
        const minZ = Math.min(...allZ);
        const zRange = maxZ - minZ;
        const medZ = Math.round((zRange / 2 + minZ) * 1000) / 1000;
        const maxSize = this._paraState.config.type.bubble.maxBubbleSize;
        const minSize = this._paraState.config.type.bubble.minBubbleSize;
        const sizeRange = maxSize - minSize;
        const minSymbolSize = minSize ** 2;
        this.minZ = minZ;
        this.medZ = medZ;
        this.maxZ = maxZ;
        const medSymbolSize = ((((zRange / 2) * sizeRange / zRange) + minSize) ** 2)
        const maxSymbolSize = (sizeRange + minSize) ** 2;
        const seriesItems: LegendItem[] = [];
        const sizeItems: LegendItem[] = [];
        for (let i = 0; i < model.seriesKeys.length; i++) {
            const key = model.seriesKeys[i];
            const seriesSymbolItem: LegendItem = {
                label: `${model.atKey(key)!.getLabel()}`,
                seriesKey: key,
                colorIndex: i,
                symbol: types[(i + 8) % 16],
                symbolOptions: { baseSize: 1, lighten: true },
                isHatched: true
            }
            seriesItems.push(seriesSymbolItem);
        }
        const key = model.seriesKeys[0];
        const minSizeSymbolItem: LegendItem = {
            label: `${minZ}`,
            seriesKey: key,
            colorIndex: 0,
            symbol: types[0],
            symbolOptions: { baseSize: minSymbolSize, lighten: true, dashed: true },
            bubbleSize: "small"
        }
        const medSizeSymbolItem: LegendItem = {
            label: `${medZ}`,
            seriesKey: key,
            colorIndex: 0,
            symbol: types[0],
            symbolOptions: { baseSize: medSymbolSize, lighten: true, dashed: true },
            bubbleSize: "medium"
        }
        const maxSizeSymbolItem: LegendItem = {
            label: `${maxZ}`,
            seriesKey: key,
            colorIndex: 0,
            symbol: types[0],
            symbolOptions: { baseSize: maxSymbolSize, lighten: true, dashed: true },
            bubbleSize: "large"
        }
        sizeItems.push(minSizeSymbolItem);
        sizeItems.push(medSizeSymbolItem);
        sizeItems.push(maxSizeSymbolItem);
        const seriesConfig = SettingsManager.getGroupLinkForInstance<LegendConfig>('legend', this._paraState.config, `legend-${0}`)
        const sizeConfig = SettingsManager.getGroupLinkForInstance<LegendConfig>('legend', this._paraState.config, `legend-${1}`)
        const seriesPosition = seriesConfig.position;
        const sizePosition = sizeConfig.position;
        const legendItems = [];
        if (this._shouldDrawLegendWithConfig(seriesConfig)) {
            legendItems.push({ position: seriesPosition ?? "north", items: seriesItems })
        }
        if (this._shouldDrawLegendWithConfig(sizeConfig)) {
            legendItems.push({ position: sizePosition ?? "north", items: sizeItems })
        }
        return legendItems;
    }

    protected _createVerticalNavLinks(): void {

    }

    // Its model has the data's own facets too, so say which three are shown
    get measureKey(): string {
        return 'y';
    }

    get arePointsInOrder(): boolean {
        return false;
    }

    get measureName(): string {
        return this.model!.getFacet('y')!.label;
    }

    // Where it is, on both axes
    nameOf(point: Datapoint): string {
        return ['x', 'y'].map(key => point.facetBox(key)!.raw).join(', ');
    }

    // "7.7 hours, 22.2 centimeters"
    shortText(point: Datapoint, isShort = false): string {
        return ['x', 'y'].map(key => this._facetText(point, key, isShort, this._paraState.globalState.l10n)).join(', ');
    }

    protected _describePoint(point: Datapoint): Fact[] {
        return this._describeNamedValues(point, ['label', 'x', 'y', 'z'].filter(key => point.facetBox(key)));
    }
}
