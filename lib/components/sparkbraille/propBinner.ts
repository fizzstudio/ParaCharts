/**
 * How many cells each part of a whole gets, at most `cellCount` in all, even
 * if that leaves some cells empty. Equal values always get equal shares, so 6
 * equal parts of 20 cells get 3 each, for 18.
 *
 * The parts are as long as they can be, unless shorter ones are much more
 * accurate: 60 and 40 of 14 cells get 6 and 4, which is exact, not 8 and 6.
 * Shortening for less would make different parts feel equal for little gain.
 *
 * Every part gets at least one cell, or it couldn't be felt, so more parts
 * than cells don't fit. One each, too, if `cellCount` isn't a finite number.
 */
export function shareCells(values: readonly number[], cellCount: number): number[] {
    const sum = (numbers: readonly number[]) => numbers.reduce((total, number) => total + number, 0);
    // Every way to scale the parts up together, shortest first, rounding each
    // one's share to the nearest cell. Each step goes to the next scale where
    // a share changes: a part with n cells gets another when its exact share
    // reaches n + 0.5. Equal parts reach it together, which keeps them equal.
    const choices = [values.map(() => 1)];
    // Without a real limit, the loop would never end
    if (!Number.isFinite(cellCount)) return choices[0];
    while (true) {
        const shares = choices.at(-1)!;
        const nextScales = values.map((value, i) => value > 0 ? (shares[i] + 0.5) / value : Infinity);
        const scale = Math.min(...nextScales);
        // The margin is for rounding errors, where two parts should tie
        const next = shares.map((share, i) => nextScales[i] <= scale * (1 + 1e-9) ? share + 1 : share);
        if (scale === Infinity || sum(next) > cellCount) break;
        choices.push(next);
    }
    const longest = choices.at(-1)!;
    /** How far off the worst part is, as a fraction of the whole */
    const error = (shares: readonly number[]) => Math.max(...shares.map((share, i) =>
        Math.abs(share / sum(shares) - values[i] / sum(values))));
    // The most accurate that uses at least half of the cells, or the longest of
    // those just as accurate. It has to at least halve the longest's error.
    const best = choices
        .filter(shares => sum(shares) >= cellCount / 2)
        .reduce((best, shares) => error(shares) <= error(best) + 1e-9 ? shares : best, longest);
    return error(best) <= error(longest) / 2 ? best : longest;
}

/** @internal */
export class ProportionalDataBinner {

    private _letters: LabeledCandidate[] = [];
    protected _returnString: string = ''
    private _cellIndices: number[] = [];
    protected labeledData: LabeledData[] = [];
    constructor(public readonly labeledDataString: string, public readonly binCount: number) {
        this.init()
    }

    get returnString() {
        return this._returnString
    }

    /** Each cell's part, as its index in the data as given (before sorting) */
    get cellIndices(): readonly number[] {
        return this._cellIndices
    }

    private init() {
        const parsed = JSON.parse(this.labeledDataString || '[]')
        // The chart types send '0' when there's nothing to show
        if (!Array.isArray(parsed)) return
        // Copies that remember their place, as sorting loses it
        this.labeledData = parsed.map((data, index) => ({ ...data, index }))
        this.labeledData.sort((a, b) => b.value - a.value)
        for (let datapoints of this.labeledData) {
            this.findCandidateLetter(datapoints.label)
        }
        this.composeString()
    }

    // Choose a letter for a label: the first unused of its own first letter,
    // its second word's initial, and the rest of its letters in order. "?" if
    // they're all taken (two labels that are both "A", for example).
    //
    // Only letters that make one cell, so that each cell matches its point:
    // the capital of "ß" is "SS", and an emoji takes up two characters.
    findCandidateLetter(label: string) {
        const used = this._letters.map(letter => letter.candidate);
        const letters = [...label.replace(/\s+/g, '')];
        const secondInitial = label.trim().match(/\s(\w)/)?.[1];
        const choices = [
            ...letters.slice(0, 1),
            ...(secondInitial ? [secondInitial] : []),
            ...letters.slice(1)
        ].map(letter => letter.toUpperCase()).filter(letter => letter.length === 1);
        const candidate = choices.find(letter => !used.includes(letter)) ?? '?';
        this._letters.push({ label: label, candidate: candidate });
    }

    // Largest part first, as labeledData is sorted; equal parts in the order
    // given. The letters were chosen in this order too. (By position, not
    // label: two points can have the same label.)
    composeString() {
        const shares = shareCells(this.labeledData.map(data => data.value), this.binCount);
        this.labeledData.forEach((data, i) => {
            this._returnString += this._letters[i].candidate.repeat(shares[i]);
            for (let n = 0; n < shares[i]; n++) this._cellIndices.push(data.index!);
        });
    }
}


type LabeledData = {
    label: string,
    value: number,
    /** Place in the data as given */
    index?: number
}

type LabeledCandidate = {
    label: string,
    candidate: string
}