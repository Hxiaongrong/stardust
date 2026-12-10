/**
 * WebAudio 合成音效系统。
 * 不加载外部音频，所有击键、升档、警报与胜负音效均实时合成。
 */

export class AudioSystem {
    constructor() {
        this.ctx = null;
        this.master = null;
        this.enabled = this._readPreference();
        this.ambience = null;
        this.ambienceGain = null;
        this.ambiencePaused = false;
        this._level = 0;
    }

    _readPreference() {
        try {
            return localStorage.getItem('stardust-muted') !== '1';
        }
        catch (error) {
            return true;
        }
    }

    _writePreference() {
        try {
            localStorage.setItem('stardust-muted', this.enabled ? '0' : '1');
        }
        catch (error) {
            // 隐私模式下 localStorage 可能不可用，忽略即可。
        }
    }

    init() {
        if (this.ctx) {
            if (this.ctx.state === 'suspended') {
                this.ctx.resume();
            }
            return;
        }
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        if (!AudioContextClass) {
            this.enabled = false;
            return;
        }
        this.ctx = new AudioContextClass();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.enabled ? 0.48 : 0;
        this.master.connect(this.ctx.destination);
    }

    setEnabled(enabled) {
        this.enabled = Boolean(enabled);
        this._writePreference();
        if (this.master && this.ctx) {
            this.master.gain.setTargetAtTime(this.enabled ? 0.48 : 0, this.ctx.currentTime, 0.04);
        }
        if (!this.enabled) {
            this.stopAmbience();
        }
        else if (!this.ambiencePaused) {
            this.startAmbience(this._level);
        }
        return this.enabled;
    }

    toggle() {
        this.init();
        return this.setEnabled(!this.enabled);
    }

    _tone(frequency, duration, options) {
        if (!this.enabled || !this.ctx || !this.master) {
            return null;
        }
        const opts = options || {};
        const start = this.ctx.currentTime + (opts.delay || 0);
        const oscillator = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        const filter = this.ctx.createBiquadFilter();
        const peak = typeof opts.gain === 'number' ? opts.gain : 0.08;

        oscillator.type = opts.type || 'sine';
        oscillator.frequency.setValueAtTime(frequency, start);
        if (opts.endFrequency) {
            oscillator.frequency.exponentialRampToValueAtTime(
                Math.max(20, opts.endFrequency),
                start + duration
            );
        }
        if (opts.detune) {
            oscillator.detune.value = opts.detune;
        }

        filter.type = opts.filterType || 'lowpass';
        filter.frequency.value = opts.filterFrequency || 4200;
        filter.Q.value = opts.filterQ || 0.7;

        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), start + 0.008);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

        oscillator.connect(filter);
        filter.connect(gain);
        gain.connect(this.master);
        oscillator.start(start);
        oscillator.stop(start + duration + 0.03);
        return {oscillator: oscillator, gain: gain};
    }

    key(level) {
        const notes = [660, 760, 880, 1040];
        this._tone(notes[level] || notes[0], 0.035, {
            type: 'triangle',
            gain: 0.035,
            filterFrequency: 6400
        });
    }

    error() {
        this._tone(190, 0.16, {
            type: 'sawtooth',
            endFrequency: 80,
            gain: 0.10,
            filterFrequency: 1200
        });
        this._tone(96, 0.2, {
            type: 'square',
            gain: 0.025,
            delay: 0.02,
            filterFrequency: 700
        });
    }

    locked() {
        this._tone(130, 0.06, {
            type: 'square',
            gain: 0.025,
            filterFrequency: 900
        });
    }

    backspace() {
        this._tone(340, 0.055, {
            type: 'triangle',
            endFrequency: 520,
            gain: 0.045
        });
    }

    gearShift(level) {
        const base = 390 + level * 105;
        this._tone(base, 0.22, {
            type: 'sawtooth',
            endFrequency: base * 2.4,
            gain: 0.055,
            filterFrequency: 2400
        });
        this._tone(base * 1.5, 0.16, {
            type: 'sine',
            endFrequency: base * 3.2,
            gain: 0.04,
            delay: 0.04
        });
    }

    gearDown() {
        this._tone(300, 0.13, {
            type: 'triangle',
            endFrequency: 160,
            gain: 0.028
        });
    }

    countdown(isFinal) {
        this._tone(isFinal ? 1180 : 620, isFinal ? 0.18 : 0.06, {
            type: 'sine',
            gain: isFinal ? 0.1 : 0.055,
            filterFrequency: 5000
        });
    }

    win() {
        [523, 659, 784, 1046].forEach((freq, index) => {
            this._tone(freq, 0.5, {
                type: 'triangle',
                gain: 0.065,
                delay: index * 0.11,
                filterFrequency: 5200
            });
        });
    }

    lose() {
        [330, 294, 247, 196].forEach((freq, index) => {
            this._tone(freq, 0.48, {
                type: 'sawtooth',
                gain: 0.04,
                delay: index * 0.1,
                filterFrequency: 1200
            });
        });
    }

    catchImpact() {
        this._tone(90, 0.7, {
            type: 'sine',
            endFrequency: 28,
            gain: 0.22,
            filterFrequency: 500
        });
        this._tone(720, 0.35, {
            type: 'sawtooth',
            endFrequency: 140,
            gain: 0.07,
            delay: 0.02,
            filterFrequency: 3400
        });
    }

    startAmbience(level) {
        if (!this.enabled || !this.ctx || !this.master) {
            return;
        }
        if (this.ambience) {
            this.setGear(level);
            return;
        }

        const now = this.ctx.currentTime;
        const gain = this.ctx.createGain();
        gain.gain.value = 0.0001;
        gain.connect(this.master);

        const filter = this.ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 320;
        filter.Q.value = 2.4;
        filter.connect(gain);

        const droneA = this.ctx.createOscillator();
        droneA.type = 'sawtooth';
        droneA.frequency.value = 42;
        const droneB = this.ctx.createOscillator();
        droneB.type = 'sine';
        droneB.frequency.value = 63;
        droneB.detune.value = 7;
        const droneC = this.ctx.createOscillator();
        droneC.type = 'triangle';
        droneC.frequency.value = 84;

        const droneGain = this.ctx.createGain();
        droneGain.gain.value = 0.25;
        droneA.connect(droneGain);
        droneB.connect(droneGain);
        droneC.connect(droneGain);
        droneGain.connect(filter);

        const lfo = this.ctx.createOscillator();
        const lfoGain = this.ctx.createGain();
        lfo.frequency.value = 0.22;
        lfoGain.gain.value = 8;
        lfo.connect(lfoGain);
        lfoGain.connect(droneA.frequency);

        droneA.start(now);
        droneB.start(now);
        droneC.start(now);
        lfo.start(now);
        gain.gain.exponentialRampToValueAtTime(0.018, now + 1.2);

        this.ambience = {droneA, droneB, droneC, lfo, filter, gain};
        this.ambienceGain = gain;
        this.ambiencePaused = false;
        this.setGear(level);
    }

    setGear(level) {
        this._level = level;
        if (!this.ambience || !this.ctx) {
            return;
        }
        const now = this.ctx.currentTime;
        const frequencies = [42, 49, 58, 69];
        this.ambience.droneA.frequency.setTargetAtTime(frequencies[level], now, 0.2);
        this.ambience.droneB.frequency.setTargetAtTime(frequencies[level] * 1.5, now, 0.2);
        this.ambience.filter.frequency.setTargetAtTime(260 + level * 260, now, 0.25);
    }

    pauseAmbience() {
        if (!this.ambience || !this.ctx) {
            return;
        }
        this.ambiencePaused = true;
        this.ambience.gain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.12);
    }

    resumeAmbience() {
        if (!this.ambience || !this.ctx) {
            return;
        }
        this.ambiencePaused = false;
        if (this.enabled) {
            this.ambience.gain.gain.setTargetAtTime(0.018, this.ctx.currentTime, 0.2);
        }
    }

    stopAmbience() {
        if (!this.ambience || !this.ctx) {
            return;
        }
        const now = this.ctx.currentTime;
        const ambience = this.ambience;
        ambience.gain.gain.cancelScheduledValues(now);
        ambience.gain.gain.setTargetAtTime(0.0001, now, 0.1);
        [ambience.droneA, ambience.droneB, ambience.droneC, ambience.lfo].forEach((oscillator) => {
            try {
                oscillator.stop(now + 0.7);
            }
            catch (error) {
                // 已停止的振荡器再次 stop 会抛错，忽略。
            }
        });
        this.ambience = null;
        this.ambienceGain = null;
    }
}
