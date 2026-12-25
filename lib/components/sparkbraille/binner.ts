
/** @internal */
export class DataBinner {

  private _min!: number;
  private _max!: number;
  private _range!: number;
  private _binnedData!: number[];

  constructor(public readonly data: number[], public readonly binCount: number) {
    this._init()
  }

  get binnedData(): readonly number[] {
    return this._binnedData;
  }

  private _init() {
    this._findMinMax();
    this._binData();
  }

  private _findMinMax() {
    // One loop, not Math.min(...data): a very long series could exceed the
    // engine's limit on arguments. Missing values (NaN) fail both
    // comparisons, so they're skipped.
    this._min = Infinity;
    this._max = -Infinity;
    for (const val of this.data) {
      if (val < this._min) this._min = val;
      if (val > this._max) this._max = val;
    }
    this._range = this._max - this._min;
  }

  private _binData() {
    this._binnedData = [];
    // assign new dataset entries to bins
    this._binnedData = this.data.map(val => {
      // Leave a missing value unbinned
      if (Number.isNaN(val)) return NaN;
      // All values equal: every one is the minimum, so the lowest bin (the
      // formula below would divide by zero)
      if (this._range === 0) return 0;
      return Math.min(
        this.binCount - 1,
        Math.floor(this.binCount*(val - this._min)/this._range));
    });
  }
}
