/**
 * 纯逻辑核心：不接触 DOM，可在 Node 中直接测试。
 * - TypingSession：字符级输入、错误锁、连击与准确率
 * - GearMachine：基于 CPS 的四档自动加速状态机（带滞回）
 * - RaceModel：环形位置、间距与胜负判定
 */

export const TAU = Math.PI * 2;
export const TRACK_LENGTH = 2400;
export const CATCH_RANGE = 5;
export const GEAR_THRESHOLDS = [0, 3.0, 4.4, 5.9];
export const GEAR_MULTIPLIERS = [1, 1.55, 2.15, 2.85];

export function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
}

export function lerp(a, b, t) {
    return a + (b - a) * t;
}

export function wrap(value, length) {
    return ((value % length) + length) % length;
}

/** 环形最短有向距离，范围 [-L/2, L/2)。 */
export function signedDelta(from, to, length) {
    let delta = wrap(to - from, length);
    if (delta >= length / 2) {
        delta -= length;
    }
    return delta;
}

export function formatTime(seconds) {
    const safe = Math.max(0, seconds || 0);
    const minutes = Math.floor(safe / 60);
    const rest = Math.floor(safe % 60);
    return String(minutes).padStart(2, '0') + ':' + String(rest).padStart(2, '0');
}

export function formatNumber(value, digits) {
    const precision = typeof digits === 'number' ? digits : 0;
    return Number(value || 0).toFixed(precision);
}

export class TypingSession {
    constructor(text) {
        if (typeof text !== 'string' || !text.length) {
            throw new Error('TypingSession requires a non-empty text.');
        }
        this.text = text;
        this.length = text.length;
        this.index = 0;
        this.errors = 0;
        this.errorLocked = false;
        this.errorChar = '';
        this.streak = 0;
        this.maxStreak = 0;
        this.lastResult = '';
    }

    get currentChar() {
        return this.text[this.index] || '';
    }

    get complete() {
        return this.index >= this.length;
    }

    get progress() {
        return this.length ? this.index / this.length : 0;
    }

    get accuracy() {
        const total = this.index + this.errors;
        return total === 0 ? 100 : (this.index / total) * 100;
    }

    /**
     * 输入一个字符。
     * 输错时只会计错并锁住推进，不要求退格：
     * 直接重新输入当前正确的字符即可继续。退格仍然可以清除错误提示。
     * @returns {'correct'|'complete'|'error'}
     */
    press(char) {
        if (this.complete) {
            return 'complete';
        }

        if (char === this.text[this.index]) {
            if (this.errorLocked) {
                this.errorLocked = false;
                this.errorChar = '';
            }
            this.index += 1;
            this.streak += 1;
            this.maxStreak = Math.max(this.maxStreak, this.streak);
            this.lastResult = this.complete ? 'complete' : 'correct';
            return this.lastResult;
        }

        this.errors += 1;
        this.streak = 0;
        this.errorLocked = true;
        this.errorChar = char;
        this.lastResult = 'error';
        return 'error';
    }

    /** 可选操作：清除错误提示。不按退格也能靠重新输入正确字符恢复。 */
    backspace() {
        if (!this.errorLocked) {
            return 'ignored';
        }
        this.errorLocked = false;
        this.errorChar = '';
        this.lastResult = 'cleared';
        return 'cleared';
    }

    report(elapsedSeconds) {
        const minutes = Math.max(elapsedSeconds / 60, 1 / 600);
        const wpm = (this.index / 5) / minutes;
        return {
            typed: this.index,
            total: this.length,
            errors: this.errors,
            accuracy: this.accuracy,
            wpm: wpm,
            maxStreak: this.maxStreak,
            progress: this.progress,
            complete: this.complete
        };
    }
}

/**
 * 加速状态机。
 * CPS 使用最近 1.8 秒的字符时间戳计算；升降档带 0.55/0.70 秒滞回，
 * 防止玩家在阈值附近抖动。错误立即归零；停手 1.1 秒后逐档掉回步行。
 */
export class GearMachine {
    constructor(options) {
        const opts = options || {};
        this.thresholds = opts.thresholds || GEAR_THRESHOLDS.slice();
        this.windowSeconds = opts.windowSeconds || 1.8;
        this.promoteDelay = opts.promoteDelay || 0.55;
        this.demoteDelay = opts.demoteDelay || 0.70;
        this.idleGrace = opts.idleGrace || 1.10;
        this.idleDropDelay = opts.idleDropDelay || 0.34;
        this.level = 0;
        this.cps = 0;
        this.peakLevel = 0;
        this.times = [];
        this.lastCorrectAt = null;
        this._lastTickAt = null;
        this._promote = 0;
        this._demote = 0;
        this._idle = 0;
        this._changeHandler = null;
    }

    onChange(handler) {
        this._changeHandler = typeof handler === 'function' ? handler : null;
    }

    _emit(previous) {
        if (this.level > this.peakLevel) {
            this.peakLevel = this.level;
        }
        if (this._changeHandler) {
            this._changeHandler(this.level, previous, this.snapshot());
        }
    }

    _prune(now) {
        const cutoff = now - this.windowSeconds;
        while (this.times.length && this.times[0] < cutoff) {
            this.times.shift();
        }
    }

    _calcCps() {
        if (this.times.length < 2) {
            return 0;
        }
        const span = this.times[this.times.length - 1] - this.times[0];
        return span > 0 ? (this.times.length - 1) / span : 0;
    }

    _desiredLevel() {
        if (this.cps >= this.thresholds[3]) {
            return 3;
        }
        if (this.cps >= this.thresholds[2]) {
            return 2;
        }
        if (this.cps >= this.thresholds[1]) {
            return 1;
        }
        return 0;
    }

    registerCorrect(now) {
        this.times.push(now);
        this._prune(now);
        this.lastCorrectAt = now;
        this.cps = this._calcCps();
        this._idle = 0;
        return this.snapshot();
    }

    registerError(now) {
        const previous = this.level;
        this.level = 0;
        this.cps = 0;
        this.times.length = 0;
        this.lastCorrectAt = null;
        this._promote = 0;
        this._demote = 0;
        this._idle = 0;
        this._lastTickAt = now;
        if (previous !== 0) {
            this._emit(previous);
        }
        return this.snapshot();
    }

    update(now) {
        if (this._lastTickAt === null) {
            this._lastTickAt = now;
            return this.snapshot();
        }

        const dt = clamp((now - this._lastTickAt) / 1, 0, 0.12);
        this._lastTickAt = now;
        this._prune(now);
        this.cps = this._calcCps();

        const idleFor = this.lastCorrectAt === null ? Infinity : now - this.lastCorrectAt;
        if (idleFor > this.idleGrace) {
            this.cps = 0;
            this._promote = 0;
            this._demote = 0;
            this._idle += dt;
            if (this._idle >= this.idleDropDelay && this.level > 0) {
                const previous = this.level;
                this.level -= 1;
                this._idle = 0;
                this._emit(previous);
            }
            return this.snapshot();
        }

        this._idle = 0;
        const desired = this._desiredLevel();
        if (desired > this.level) {
            this._demote = 0;
            this._promote += dt;
            if (this._promote >= this.promoteDelay) {
                const previous = this.level;
                this.level += 1;
                this._promote = 0;
                this._emit(previous);
            }
        }
        else if (desired < this.level) {
            this._promote = 0;
            this._demote += dt;
            if (this._demote >= this.demoteDelay) {
                const previous = this.level;
                this.level -= 1;
                this._demote = 0;
                this._emit(previous);
            }
        }
        else {
            this._promote = 0;
            this._demote = 0;
        }

        return this.snapshot();
    }

    /** 暂停恢复后平移所有时间戳，避免被误判为长时间停手。 */
    shiftTime(seconds) {
        if (!seconds) {
            return;
        }
        this.times = this.times.map(function (t) {
            return t + seconds;
        });
        if (this.lastCorrectAt !== null) {
            this.lastCorrectAt += seconds;
        }
        if (this._lastTickAt !== null) {
            this._lastTickAt += seconds;
        }
    }

    snapshot() {
        return {
            level: this.level,
            multiplier: GEAR_MULTIPLIERS[this.level],
            cps: this.cps,
            peakLevel: this.peakLevel,
            desiredLevel: this._desiredLevel(),
            promoteProgress: clamp(this._promote / this.promoteDelay, 0, 1),
            demoteProgress: clamp(this._demote / this.demoteDelay, 0, 1)
        };
    }
}

export class RaceModel {
    constructor(options) {
        const opts = options || {};
        this.role = opts.role === 'runner' ? 'runner' : 'chaser';
        this.trackLength = opts.trackLength || TRACK_LENGTH;
        this.catchRange = typeof opts.catchRange === 'number' ? opts.catchRange : CATCH_RANGE;
        this.startGap = typeof opts.startGap === 'number' ? opts.startGap : 190;
        this.playerPos = this.role === 'chaser' ? 0 : this.startGap;
        this.rivalPos = this.role === 'chaser' ? this.startGap : 0;
        this.playerDistance = 0;
        this.rivalDistance = 0;
        this.outcome = null;
    }

    get playerIsRunner() {
        return this.role === 'runner';
    }

    get runnerPos() {
        return this.playerIsRunner ? this.playerPos : this.rivalPos;
    }

    get chaserPos() {
        return this.playerIsRunner ? this.rivalPos : this.playerPos;
    }

    /** 追迹者到逃亡者的正向环形距离。 */
    gap() {
        return wrap(this.runnerPos - this.chaserPos, this.trackLength);
    }

    /** 对手相对玩家的有向距离，用于画面定位。 */
    rivalDelta() {
        return signedDelta(this.playerPos, this.rivalPos, this.trackLength);
    }

    _finish(result, reason) {
        if (!this.outcome) {
            this.outcome = {
                result: result,
                reason: reason,
                gap: this.gap(),
                playerDistance: this.playerDistance,
                rivalDistance: this.rivalDistance
            };
        }
        return this.outcome;
    }

    checkCatch() {
        if (this.outcome) {
            return this.outcome;
        }
        if (this.gap() <= this.catchRange) {
            return this._finish(this.role === 'chaser' ? 'win' : 'lose', 'caught');
        }
        return null;
    }

    advancePlayer(meters) {
        if (this.outcome) {
            return this.outcome;
        }
        // 追击方一次推进可能跨过接舷阈值，必须精确截停在追上点，
        // 否则大帧/高速输入会让环形间距从 5m 直接绕回 2395m。
        if (this.role === 'chaser') {
            const gap = this.gap();
            if (meters >= gap - this.catchRange) {
                const catchAdvance = Math.max(0, gap - this.catchRange);
                this.playerPos = wrap(this.playerPos + catchAdvance, this.trackLength);
                this.playerDistance += catchAdvance;
                return this._finish('win', 'caught');
            }
        }
        this.playerPos = wrap(this.playerPos + meters, this.trackLength);
        this.playerDistance += meters;
        return this.checkCatch();
    }

    advanceRival(meters) {
        if (this.outcome) {
            return this.outcome;
        }
        if (this.role === 'runner') {
            const gap = this.gap();
            if (meters >= gap - this.catchRange) {
                const catchAdvance = Math.max(0, gap - this.catchRange);
                this.rivalPos = wrap(this.rivalPos + catchAdvance, this.trackLength);
                this.rivalDistance += catchAdvance;
                return this._finish('lose', 'caught');
            }
        }
        this.rivalPos = wrap(this.rivalPos + meters, this.trackLength);
        this.rivalDistance += meters;
        return this.checkCatch();
    }

    finishText() {
        if (this.outcome) {
            return this.outcome;
        }
        if (this.role === 'chaser') {
            return this._finish('lose', 'escaped');
        }
        return this._finish('win', 'escaped');
    }
}
