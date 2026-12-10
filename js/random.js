/**
 * 可复现的伪随机序列：同一个 seed 每次生成同样的星空、天际线与雨幕，
 * 避免每次进入菜单时背景布局跳变。
 */
export class SeededRandom {
    constructor(seed) {
        this.value = seed >>> 0;
    }

    next() {
        this.value += 0x6D2B79F5;
        let result = this.value;
        result = Math.imul(result ^ (result >>> 15), result | 1);
        result ^= result + Math.imul(result ^ (result >>> 7), result | 61);
        return ((result ^ (result >>> 14)) >>> 0) / 4294967296;
    }
}
