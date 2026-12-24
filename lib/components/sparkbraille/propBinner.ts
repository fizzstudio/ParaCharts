
/** @internal */
export class ProportionalDataBinner {

    private total!: number;
    private _letters: LabeledCandidate[] = [];
    private _proportions: LabeledData[] = [];
    protected _returnString: string = ''
    protected labeledData: LabeledData[] = [];
    constructor(public readonly labeledDataString: string, public readonly binCount: number) {
        this.init()
    }

    get returnString() {
        return this._returnString
    }

    private init() {
        const parsed = JSON.parse(this.labeledDataString || '[]')
        // The chart types send '0' when there's nothing to show
        if (!Array.isArray(parsed)) return
        this.labeledData = parsed
        this.labeledData.sort((a, b) => b.value - a.value)
        this.findTotal()
        for (let datapoints of this.labeledData) {
            this.findCandidateLetter(datapoints.label)
        }
        this.assignProportions()
        this.composeString()
    }

    private findTotal() {
        let total = 0
        for (let d of this.labeledData) {
            total += d.value
        }
        this.total = total
    }

    // Choose a letter for a label: the first unused of its own first letter,
    // its second word's initial, and the rest of its letters in order. "?" if
    // they're all taken (two labels that are both "A", for example).
    findCandidateLetter(label: string) {
        const used = this._letters.map(letter => letter.candidate);
        const letters = [...label.replace(/\s+/g, '')];
        const secondInitial = label.trim().match(/\s(\w)/)?.[1];
        const choices = [
            ...letters.slice(0, 1),
            ...(secondInitial ? [secondInitial] : []),
            ...letters.slice(1)
        ].map(letter => letter.toUpperCase());
        const candidate = choices.find(letter => !used.includes(letter)) ?? '?';
        this._letters.push({ label: label, candidate: candidate });
    }

    assignProportions() {
        let total = this.binCount;
        for (let i = this.labeledData.length - 1; i > -1; i--) {
            let data = this.labeledData[i]
            const proportion = data.value / this.total
            let share = Math.max(1, Math.round(proportion * this.binCount))
            if (this.labeledData[0] == data) {
                share = total;
            }
            // By position, not label: two points can have the same label. The
            // letters were chosen in this order.
            const letter = this._letters[i].candidate
            this._proportions.push({ label: letter, value: share })
            total -= share;
        }
        this._proportions.sort((a, b) => b.value - a.value)
    }

    composeString() {
        for (let data of this._proportions) {
            this._returnString = this._returnString.concat(data.label.repeat(data.value))
        }
    }
}


type LabeledData = {
    label: string,
    value: number
}

type LabeledCandidate = {
    label: string,
    candidate: string
}