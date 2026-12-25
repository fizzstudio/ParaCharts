
// Each column's dots, top to bottom. With 3 heights, the bottom row (7 and 8)
// isn't used.
const cellDots =[ [1,2,3,7], [4,5,6,8] ];

/** @internal */
export class BinsToBraille {
  private _cellArray: number[][] = [];

  constructor(private readonly _binnedData: readonly number[], private _isBar = false, private readonly _heights = 4) {
    this._init()
  }

  get cells(): ReadonlyArray<ReadonlyArray<number>> {
    return this._cellArray;
  }

  private _init() {
    this._buildGlyphs();
  }

  private _buildGlyphs() {
    let glyph: number[] = [];
    // The row of the lowest bin
    const bottom = this._heights - 1;
    for (let r = 0; r < this._binnedData.length; ++r) {
      const bin = this._binnedData[r];

      // switch column on every odd number
      const col = r % 2;

      // A missing value (NaN) leaves its column blank
      if (!Number.isNaN(bin)) {
        glyph.push(cellDots[col][bottom - bin]);

        if (this._isBar) {
          // fill in the dots below, down to the lowest row in use
          for (let i = 0; i < bin; i++) {
            glyph.push(cellDots[col][bottom - i]);
          }
        }
      }

      if (col || this._binnedData.length === r + 1) {
        // reset new glyph every 2 records
        this._cellArray.push(glyph);
        glyph = [];
      }
    }
  }
}
