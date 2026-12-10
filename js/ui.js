/**
 * DOM 视图层：
 * - TypingView：字符级文本高亮、错误锁、自动滚动
 * - GameHUD：车速、间距、档位、WPM、进度等 HUD 数据绑定
 * - OverlayView：倒计时、暂停与结算层
 */

import { clamp, formatTime } from './core.js';
import { GEARS } from './content.js';

export class TypingView {
    constructor() {
        this.consoleEl = document.getElementById('typing-console');
        this.viewport = document.getElementById('typing-viewport');
        this.textEl = document.getElementById('typing-text');
        this.errorBanner = document.getElementById('error-banner');
        this.errorCopy = document.getElementById('error-copy');
        this.session = null;
        this.spans = [];
        this.nextDone = 0;
        this.currentSpan = null;
        this.lastLineTop = -1;
        this._shakeTimer = 0;
    }

    mount(session) {
        this.session = session;
        this.textEl.textContent = '';
        this.spans = new Array(session.length);
        this.nextDone = 0;
        this.currentSpan = null;
        this.lastLineTop = -1;
        clearTimeout(this._shakeTimer);
        this.consoleEl.classList.remove('is-error', 'is-complete', 'is-shake');
        this.errorCopy.textContent = '';
        this.viewport.scrollTop = 0;

        const fragment = document.createDocumentFragment();
        for (let index = 0; index < session.length; index += 1) {
            const char = session.text[index];
            const span = document.createElement('span');
            span.className = 'char' + (char === ' ' ? ' is-space' : '');
            span.textContent = char;
            this.spans[index] = span;
            fragment.appendChild(span);
        }
        this.textEl.appendChild(fragment);
        this.sync(session, true);
    }

    sync(session) {
        if (!session || !this.spans.length) {
            return;
        }
        while (this.nextDone < session.index) {
            const doneSpan = this.spans[this.nextDone];
            if (doneSpan) {
                doneSpan.classList.remove('is-current', 'is-error');
                doneSpan.classList.add('is-done');
            }
            this.nextDone += 1;
        }

        if (this.currentSpan) {
            this.currentSpan.classList.remove('is-current', 'is-error');
            this.currentSpan = null;
        }

        if (!session.complete) {
            const span = this.spans[session.index];
            if (span) {
                span.classList.add('is-current');
                if (session.errorLocked) {
                    span.classList.add('is-error');
                }
                this.currentSpan = span;
                this._scrollTo(span);
            }
        }

        this.consoleEl.classList.toggle('is-error', session.errorLocked);
        this.consoleEl.classList.toggle('is-complete', session.complete);

        if (session.errorLocked) {
            const expected = this._displayChar(session.currentChar);
            const received = this._displayChar(session.errorChar);
            this.errorCopy.textContent = '期望「' + expected + '」 · 收到「' + received + '」 · 直接重打正确字母';
        }
        else {
            this.errorCopy.textContent = '';
        }
    }

    _displayChar(char) {
        if (char === ' ') {
            return 'SPACE';
        }
        if (!char) {
            return '—';
        }
        return char;
    }

    _scrollTo(span) {
        if (!span || Math.abs(span.offsetTop - this.lastLineTop) < 4) {
            return;
        }
        this.lastLineTop = span.offsetTop;
        const target = Math.max(0, span.offsetTop - this.viewport.clientHeight * 0.44);
        this.viewport.scrollTo({
            top: target,
            behavior: 'smooth'
        });
    }

    flashError() {
        this.consoleEl.classList.remove('is-shake');
        // 强制回流以重新触发抖动动画。
        void this.consoleEl.offsetWidth;
        this.consoleEl.classList.add('is-shake');
        clearTimeout(this._shakeTimer);
        this._shakeTimer = setTimeout(() => {
            this.consoleEl.classList.remove('is-shake');
        }, 300);
    }
}

export class GameHUD {
    constructor() {
        this.gameScreen = document.getElementById('game-screen');
        this.selfName = document.getElementById('self-role-name');
        this.selfCode = document.getElementById('self-role-code');
        this.rivalName = document.getElementById('rival-role-name');
        this.rivalCode = document.getElementById('rival-role-code');
        this.selfSpeed = document.getElementById('self-speed');
        this.rivalSpeed = document.getElementById('rival-speed');
        this.gapPanel = document.getElementById('gap-panel');
        this.gapCaption = document.getElementById('gap-caption');
        this.gapValue = document.getElementById('gap-value');
        this.gapFill = document.getElementById('gap-fill');
        this.gapMarker = document.getElementById('gap-marker');
        this.gapHint = document.getElementById('gap-hint');
        this.timer = document.getElementById('game-timer');
        this.missionNo = document.getElementById('mission-no');
        this.missionTitle = document.getElementById('mission-title');
        this.gearLabel = document.getElementById('gear-label');
        this.gearCode = document.getElementById('gear-code');
        this.gearPips = Array.from(document.querySelectorAll('#gear-pips i'));
        this.gearFill = document.getElementById('gear-fill');
        this.wpm = document.getElementById('stat-wpm');
        this.acc = document.getElementById('stat-acc');
        this.combo = document.getElementById('stat-combo');
        this.cps = document.getElementById('stat-cps');
        this.progressLabel = document.getElementById('progress-label');
        this.progressFill = document.getElementById('progress-fill');
        this.charCount = document.getElementById('char-count');
        this.errors = document.getElementById('stat-errors');
        this.shiftToast = document.getElementById('shift-toast');
        this.shiftCode = document.getElementById('shift-code');
        this.shiftLabel = document.getElementById('shift-label');
        this.gameSound = document.getElementById('game-sound');
        this._shiftTimer = 0;
        this._lastGear = -1;
        this.config = null;
    }

    mount(config) {
        this.config = config;
        const role = config.role;
        const rivalRole = config.rivalRole;
        const playerColor = config.playerColor || role.color;
        const rivalColor = config.rivalColor || rivalRole.color;
        this.gameScreen.style.setProperty('--player-color', playerColor);
        this.gameScreen.style.setProperty('--rival-color', rivalColor);
        this.gameScreen.style.setProperty('--player-soft', this._rgba(playerColor, 0.16));
        this.gameScreen.style.setProperty('--rival-soft', this._rgba(rivalColor, 0.16));
        this.selfName.textContent = role.name;
        this.selfCode.textContent = role.code;
        this.rivalName.textContent = rivalRole.name;
        this.rivalCode.textContent = rivalRole.code;
        this.missionNo.textContent = 'SYNC ' + config.article.index;
        this.missionTitle.textContent = config.article.title + ' / ' + config.article.en;
        this.gapCaption.textContent = role.id === 'chaser' ? '目标距离' : '追兵距离';
        this.gapHint.textContent = role.id === 'chaser' ? '保持同步以缩短间距' : '维持节奏，别被追上';
        this._lastGear = -1;
        this.setMuted(config.muted);
        this.update({
            gear: {level: 0, cps: 0, peakLevel: 0},
            gearDef: GEARS[role.id][0],
            speed: 0,
            rivalSpeed: 0,
            wpm: 0,
            accuracy: 100,
            combo: 0,
            progress: 0,
            typed: 0,
            total: config.article.length,
            errors: 0,
            timer: 0,
            gap: config.startGap,
            startGap: config.startGap
        });
    }

    _rgba(hex, alpha) {
        const raw = hex.replace('#', '');
        const full = raw.length === 3
            ? raw.split('').map(function (char) { return char + char; }).join('')
            : raw;
        const r = parseInt(full.slice(0, 2), 16);
        const g = parseInt(full.slice(2, 4), 16);
        const b = parseInt(full.slice(4, 6), 16);
        return 'rgba(' + r + ',' + g + ',' + b + ',' + alpha + ')';
    }

    update(state) {
        const gear = state.gear;
        const gearDef = state.gearDef || GEARS[this.config.role.id][gear.level];
        const speed = Math.max(0, state.speed || 0);
        const rivalSpeed = Math.max(0, state.rivalSpeed || 0);

        this.selfSpeed.textContent = Math.round(speed);
        this.rivalSpeed.textContent = Math.round(rivalSpeed);
        this.timer.textContent = formatTime(state.timer || 0);
        this.wpm.textContent = Math.round(state.wpm || 0);
        this.acc.textContent = Math.round(state.accuracy === undefined ? 100 : state.accuracy);
        this.combo.textContent = state.combo || 0;
        this.cps.textContent = (gear.cps || 0).toFixed(1);
        this.errors.textContent = state.errors || 0;

        if (gearDef) {
            this.gearLabel.textContent = gearDef.label;
            this.gearCode.textContent = gearDef.code;
        }
        this.gearPips.forEach((pip, index) => {
            pip.classList.toggle('is-on', index <= gear.level);
        });
        this.gearFill.style.width = Math.round((gear.level / 3) * 100) + '%';

        const progress = clamp(state.progress || 0, 0, 1);
        this.progressFill.style.width = (progress * 100).toFixed(2) + '%';
        this.progressLabel.textContent = '同步 ' + Math.round(progress * 100) + '%';
        this.charCount.textContent = (state.typed || 0) + ' / ' + (state.total || 0);

        const gap = Math.max(0, state.gap || 0);
        const startGap = Math.max(1, state.startGap || 1);
        const ratio = clamp(gap / startGap, 0, 1);
        this.gapValue.textContent = Math.round(gap);
        this.gapFill.style.width = (ratio * 100).toFixed(1) + '%';
        this.gapMarker.style.left = (ratio * 100).toFixed(1) + '%';
        const danger = gap <= 30 && state.phase !== 'result';
        this.gapPanel.classList.toggle('is-danger', danger);

        if (this.config) {
            if (this.config.role.id === 'chaser') {
                this.gapHint.textContent = gap <= 30
                    ? '接舷临界 · 保持节奏'
                    : gap <= 80 ? '目标进入可视距离' : '保持同步以缩短间距';
            }
            else {
                this.gapHint.textContent = gap <= 30
                    ? '追兵贴身 · 立即升档'
                    : gap <= 80 ? '追兵逼近 · 维持节奏' : '保持领先，完成全文';
            }
        }
    }

    showGearShift(gearDef, level) {
        clearTimeout(this._shiftTimer);
        this.shiftCode.textContent = gearDef.code + ' SHIFT // LV.' + level;
        this.shiftLabel.textContent = gearDef.label;
        this.shiftToast.classList.remove('is-active');
        void this.shiftToast.offsetWidth;
        this.shiftToast.classList.add('is-active');
        this._shiftTimer = setTimeout(() => {
            this.shiftToast.classList.remove('is-active');
        }, 1200);
    }

    setMuted(muted) {
        if (!this.gameSound) {
            return;
        }
        this.gameSound.textContent = muted ? 'SND OFF' : 'SND';
        this.gameSound.classList.toggle('is-muted', Boolean(muted));
    }

    reset() {
        clearTimeout(this._shiftTimer);
        this.shiftToast.classList.remove('is-active');
        this.gapPanel.classList.remove('is-danger');
        this.gearPips.forEach(function (pip) {
            pip.classList.remove('is-on');
        });
    }
}

export class OverlayView {
    constructor() {
        this.countdownLayer = document.getElementById('countdown-layer');
        this.countdownValue = document.getElementById('countdown-value');
        this.countdownSub = document.getElementById('countdown-sub');
        this.pauseLayer = document.getElementById('pause-layer');
        this.resultLayer = document.getElementById('result-layer');
        this.resultCard = document.getElementById('result-card');
        this.resultKicker = document.getElementById('result-kicker');
        this.resultTitle = document.getElementById('result-title');
        this.resultCopy = document.getElementById('result-copy');
        this.resultStats = document.getElementById('result-stats');
        this.resultQuote = document.getElementById('result-quote');
        this._lastCountdown = '';
    }

    showCountdown(value, config) {
        this.countdownLayer.classList.remove('is-hidden');
        if (value !== this._lastCountdown) {
            this._lastCountdown = value;
            this.countdownValue.textContent = value;
            this.countdownValue.classList.toggle('is-go', value === 'GO');
            this.countdownValue.classList.remove('is-tick');
            void this.countdownValue.offsetWidth;
            this.countdownValue.classList.add('is-tick');
            this.countdownSub.textContent = value === 'GO'
                ? '链路锁定 · 开始输入'
                : config.article.title + ' · ' + config.role.faction;
        }
    }

    hideCountdown() {
        this.countdownLayer.classList.add('is-hidden');
        this._lastCountdown = '';
    }

    showPause() {
        this.pauseLayer.classList.remove('is-hidden');
    }

    hidePause() {
        this.pauseLayer.classList.add('is-hidden');
    }

    showResult(data) {
        this.pauseLayer.classList.add('is-hidden');
        this.countdownLayer.classList.add('is-hidden');
        this.resultCard.classList.toggle('is-win', data.win);
        this.resultCard.classList.toggle('is-lose', !data.win);
        this.resultKicker.textContent = data.kicker;
        this.resultTitle.textContent = data.title;
        this.resultCopy.textContent = data.copy;
        this.resultQuote.textContent = data.quote;
        this.resultStats.textContent = '';
        data.stats.forEach((stat) => {
            const cell = document.createElement('div');
            cell.className = 'stat-cell' + (stat.highlight ? ' is-highlight' : '');
            const label = document.createElement('span');
            label.textContent = stat.label;
            const value = document.createElement('b');
            value.textContent = stat.value;
            if (stat.unit) {
                const unit = document.createElement('small');
                unit.textContent = stat.unit;
                value.appendChild(unit);
            }
            cell.appendChild(label);
            cell.appendChild(value);
            this.resultStats.appendChild(cell);
        });
        this.resultLayer.classList.remove('is-hidden');
        const primary = document.getElementById('retry-btn');
        if (primary) {
            primary.focus({preventScroll: true});
        }
    }

    hideResult() {
        this.resultLayer.classList.add('is-hidden');
    }

    hideAll() {
        this.hideCountdown();
        this.hidePause();
        this.hideResult();
    }
}
