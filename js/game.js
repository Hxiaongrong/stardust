/**
 * 游戏控制类：聚合打字、档位、环形竞速、AI、HUD 与渲染。
 * 状态机：idle -> countdown -> playing <-> paused -> ending -> result
 */
import {
    TypingSession,
    GearMachine,
    RaceModel,
    CATCH_RANGE,
    TRACK_LENGTH,
    GEAR_MULTIPLIERS,
    clamp,
    lerp,
    wrap,
    signedDelta,
    formatTime
} from './core.js';
import { GEARS } from './content.js';
import { ArenaRenderer } from './renderer.js';
import { TypingView, GameHUD, OverlayView } from './ui.js';

const CHAR_DISTANCE = 1.25;

export class Game {
    constructor(options) {
        this.audio = options.audio;
        this.onExit = options.onExit || function () {};
        this.canvas = document.getElementById('arena-canvas');
        this.renderer = new ArenaRenderer(this.canvas);
        this.typingView = new TypingView();
        this.hud = new GameHUD();
        this.overlay = new OverlayView();
        this.state = 'idle';
        this.config = null;
        this.session = null;
        this.gear = null;
        this.race = null;
        this.running = false;
        this.frameId = 0;
        this.lastFrame = 0;
        this.activeTime = 0;
        this.hudAccumulator = 0;
        this.countdownElapsed = 0;
        this.countdownStartedAt = 0;
        this.countdownLabel = '';
        this.endingElapsed = 0;
        this.endingStartedAt = 0;
        this.endingShown = false;
        this.playerSpeed = 0;
        this.rivalSpeed = 0;
        this.aiCurrentSpeed = 0;
        this.visualPlayerPos = 0;
        this.visualRivalPos = 0;
        this.pausedAt = 0;
        this.outcome = null;
        this.resultData = null;
        this.aiPhase = 0;
        this._resultSoundTimer = 0;
        this._boundLoop = this._loop.bind(this);
        this._boundKeyDown = this._onKeyDown.bind(this);
        this._boundBlur = this._onBlur.bind(this);
        this._boundVisibility = this._onVisibilityChange.bind(this);
        this._bind();
    }

    _bind() {
        window.addEventListener('keydown', this._boundKeyDown);
        window.addEventListener('blur', this._boundBlur);
        document.addEventListener('visibilitychange', this._boundVisibility);

        const pauseButton = document.getElementById('game-pause');
        const resumeButton = document.getElementById('resume-btn');
        const pauseRestart = document.getElementById('pause-restart-btn');
        const pauseMenu = document.getElementById('pause-menu-btn');
        const retryButton = document.getElementById('retry-btn');
        const resultMenu = document.getElementById('result-menu-btn');

        if (pauseButton) {
            pauseButton.addEventListener('click', () => {
                pauseButton.blur();
                this.pause();
            });
        }
        if (resumeButton) {
            resumeButton.addEventListener('click', () => this.resume());
        }
        if (pauseRestart) {
            pauseRestart.addEventListener('click', () => this.restart());
        }
        if (pauseMenu) {
            pauseMenu.addEventListener('click', () => this.returnToMenu());
        }
        if (retryButton) {
            retryButton.addEventListener('click', () => this.restart());
        }
        if (resultMenu) {
            resultMenu.addEventListener('click', () => this.returnToMenu());
        }
    }

    start(config) {
        this._stopLoop();
        this._clearResultSound();
        this.config = config;
        this.outcome = null;
        this.resultData = null;
        this.state = 'countdown';
        this.activeTime = 0;
        this.hudAccumulator = 0;
        this.countdownElapsed = 0;
        this.countdownStartedAt = performance.now();
        this.countdownLabel = '3';
        this.endingElapsed = 0;
        this.endingShown = false;
        this.playerSpeed = 0;
        this.rivalSpeed = 0;
        this.aiCurrentSpeed = 0;
        this.aiPhase = Math.random() * Math.PI * 2;
        this.session = new TypingSession(config.article.text);
        this.gear = new GearMachine();
        this.race = new RaceModel({
            role: config.role.id,
            startGap: config.aiTier.startGap,
            catchRange: CATCH_RANGE,
            trackLength: TRACK_LENGTH
        });
        this.visualPlayerPos = this.race.playerPos;
        this.visualRivalPos = this.race.rivalPos;

        this.gear.onChange((level, previous, snapshot) => {
            this._onGearChange(level, previous, snapshot);
        });

        this.renderer.configure({
            role: config.role.id,
            playerColor: config.role.color,
            playerAccent: config.role.accent,
            rivalColor: config.rivalRole.color,
            rivalAccent: config.rivalRole.accent
        });
        this.renderer.begin();

        const hudConfig = Object.assign({}, config, {
            muted: !this.audio.enabled,
            startGap: config.aiTier.startGap
        });
        this.hud.reset();
        this.hud.mount(hudConfig);
        this.typingView.mount(this.session);
        this.overlay.hideAll();
        this.overlay.showCountdown('3', config);

        this.audio.init();
        this.audio.countdown(false);
        this._updateHUD(0, true);
        this._flushRender(0);

        if (document.activeElement && document.activeElement.blur) {
            document.activeElement.blur();
        }

        this.running = true;
        this.lastFrame = performance.now();
        this.frameId = requestAnimationFrame(this._boundLoop);
    }

    restart() {
        if (!this.config) {
            return;
        }
        const config = this.config;
        this.overlay.hideAll();
        this.start(config);
    }

    stop() {
        this._stopLoop();
        this._clearResultSound();
        this.state = 'idle';
        this.overlay.hideAll();
        this.audio.stopAmbience();
    }

    returnToMenu() {
        this.stop();
        this.onExit();
    }

    pause() {
        if (this.state !== 'playing') {
            return;
        }
        this.state = 'paused';
        this.pausedAt = performance.now();
        this.overlay.showPause();
        this.audio.pauseAmbience();
    }

    resume() {
        if (this.state !== 'paused') {
            return;
        }
        const pausedSeconds = (performance.now() - this.pausedAt) / 1000;
        this.gear.shiftTime(pausedSeconds);
        this.overlay.hidePause();
        this.state = 'playing';
        this.lastFrame = performance.now();
        this.hudAccumulator = 0;
        this.audio.resumeAmbience();
        if (document.activeElement && document.activeElement.blur) {
            document.activeElement.blur();
        }
    }

    _scheduleLoop() {
        this.frameId = requestAnimationFrame(this._boundLoop);
    }

    _stopLoop() {
        this.running = false;
        if (this.frameId) {
            cancelAnimationFrame(this.frameId);
            this.frameId = 0;
        }
    }

    _loop(now) {
        if (!this.running) {
            return;
        }
        const rawDt = (now - this.lastFrame) / 1000;
        this.lastFrame = now;
        const dt = clamp(rawDt, 0, 0.05);

        if (this.state === 'countdown') {
            this._updateCountdown();
        }
        else if (this.state === 'playing') {
            this._updatePlaying(dt);
        }
        else if (this.state === 'ending') {
            this._updateEnding();
        }

        if (this.state === 'playing' || this.state === 'ending') {
            this._updateVisuals(dt);
        }

        this._updateHUD(dt, false);
        this._flushRender(dt);

        if (this.state === 'result') {
            this.running = false;
            this.frameId = 0;
            return;
        }
        this._scheduleLoop();
    }

    _updateCountdown() {
        // 使用真实时间而非帧间隔，避免后台标签页节流把倒计时拉长。
        this.countdownElapsed = (performance.now() - this.countdownStartedAt) / 1000;
        let label = '3';
        if (this.countdownElapsed >= 2.4) {
            label = 'GO';
        }
        else if (this.countdownElapsed >= 1.6) {
            label = '1';
        }
        else if (this.countdownElapsed >= 0.8) {
            label = '2';
        }

        if (label !== this.countdownLabel) {
            this.countdownLabel = label;
            this.overlay.showCountdown(label, this.config);
            this.audio.countdown(label === 'GO');
        }

        if (this.countdownElapsed >= 3.05) {
            this.overlay.hideCountdown();
            this.state = 'playing';
            this.activeTime = 0;
            this.lastFrame = performance.now();
            this.audio.startAmbience(0);
        }
    }

    _updatePlaying(dt) {
        if (this.race.outcome) {
            return;
        }
        this.activeTime += dt;
        const now = performance.now() / 1000;
        this.gear.update(now);

        const targetPlayerSpeed = this.gear.cps
            * CHAR_DISTANCE
            * this.config.playerTier.step
            * GEAR_MULTIPLIERS[this.gear.level];
        this.playerSpeed = lerp(this.playerSpeed, targetPlayerSpeed, clamp(dt * 7, 0, 1));

        const ramp = 0.55 + 0.45 * clamp(this.activeTime / 1.8, 0, 1);
        const wave = 1
            + Math.sin(this.activeTime * 0.78 + this.aiPhase) * 0.065
            + Math.sin(this.activeTime * 2.25 + this.aiPhase * 0.7) * 0.025;
        this.aiCurrentSpeed = this.config.aiTier.aiSpeed * ramp * wave;
        this.rivalSpeed = lerp(this.rivalSpeed, this.aiCurrentSpeed, clamp(dt * 5, 0, 1));

        const outcome = this.race.advanceRival(this.aiCurrentSpeed * dt);
        if (outcome) {
            this._finish(outcome);
        }
    }

    _updateEnding() {
        this.endingElapsed = (performance.now() - this.endingStartedAt) / 1000;
        if (!this.endingShown && this.endingElapsed >= 1.25) {
            this.endingShown = true;
            this.state = 'result';
            this.overlay.showResult(this.resultData);
            this._updateHUD(0, true);
        }
    }

    _updateVisuals(dt) {
        const playerDelta = signedDelta(this.visualPlayerPos, this.race.playerPos, TRACK_LENGTH);
        const rivalDelta = signedDelta(this.visualRivalPos, this.race.rivalPos, TRACK_LENGTH);
        const blend = clamp(dt * 9, 0, 1);
        this.visualPlayerPos = wrap(this.visualPlayerPos + playerDelta * blend, TRACK_LENGTH);
        this.visualRivalPos = wrap(this.visualRivalPos + rivalDelta * blend, TRACK_LENGTH);
    }

    _onKeyDown(event) {
        if (this.state === 'result') {
            if (event.key === 'Enter') {
                // 焦点在按钮上时交给浏览器原生 click，避免一次回车触发两次重开。
                if (event.target && event.target.tagName === 'BUTTON') {
                    return;
                }
                event.preventDefault();
                this.restart();
            }
            else if (event.key === 'Escape') {
                event.preventDefault();
                this.returnToMenu();
            }
            return;
        }
        if (this.state === 'paused') {
            if (event.key === 'Escape') {
                event.preventDefault();
                this.resume();
            }
            return;
        }
        if (this.state !== 'playing') {
            return;
        }
        if (event.key === 'Escape') {
            event.preventDefault();
            this.pause();
            return;
        }
        if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing) {
            return;
        }

        if (event.key === 'Backspace') {
            event.preventDefault();
            if (this.session.errorLocked) {
                this.session.backspace();
                this.audio.backspace();
                this.typingView.sync(this.session);
                this._updateHUD(0, true);
            }
            else {
                this.audio.locked();
            }
            return;
        }

        if (event.repeat) {
            return;
        }
        if (event.key.length !== 1) {
            return;
        }
        const code = event.key.charCodeAt(0);
        if (code < 0x20 || code > 0x7E) {
            return;
        }
        event.preventDefault();

        const result = this.session.press(event.key);
        const now = performance.now() / 1000;

        if (result === 'error') {
            this.gear.registerError(now);
            this.playerSpeed = 0;
            this.audio.error();
            this.typingView.sync(this.session);
            this.typingView.flashError();
            this._updateHUD(0, true);
            return;
        }

        this.gear.registerCorrect(now);
        this.audio.key(this.gear.level);
        const step = CHAR_DISTANCE
            * this.config.playerTier.step
            * GEAR_MULTIPLIERS[this.gear.level];
        this.race.advancePlayer(step);
        this.typingView.sync(this.session);
        this._updateHUD(0, true);

        if (this.race.outcome) {
            this._finish(this.race.outcome);
            return;
        }
        if (this.session.complete) {
            this._finish(this.race.finishText());
        }
    }

    _onGearChange(level, previous) {
        if (this.state !== 'playing') {
            return;
        }
        const gearDef = GEARS[this.config.role.id][level];
        this.audio.setGear(level);
        if (level > previous) {
            this.hud.showGearShift(gearDef, level);
            this.audio.gearShift(level);
        }
        else if (previous > level && level > 0) {
            this.audio.gearDown();
        }
        this._updateHUD(0, true);
    }

    _finish(outcome) {
        if (!outcome || this.state === 'ending' || this.state === 'result') {
            return;
        }
        this.outcome = outcome;
        this.state = 'ending';
        this.endingElapsed = 0;
        this.endingStartedAt = performance.now();
        this.endingShown = false;
        const win = outcome.result === 'win';
        const impactColor = win ? '#a5ffef' : '#ff536b';
        this.renderer.triggerImpact(impactColor);
        this.audio.catchImpact();
        this.audio.stopAmbience();
        this._resultSoundTimer = setTimeout(() => {
            if (win) {
                this.audio.win();
            }
            else {
                this.audio.lose();
            }
        }, 300);
        this.resultData = this._buildResult(outcome);
        this._updateHUD(0, true);
    }

    _buildResult(outcome) {
        const win = outcome.result === 'win';
        const role = this.config.role;
        const stats = this.session.report(this.activeTime);
        const newRecord = this._storeBest(stats.wpm);
        const gearList = GEARS[role.id];
        const peakGear = gearList[clamp(this.gear.peakLevel, 0, 3)];

        let copy;
        if (role.id === 'chaser') {
            copy = win
                ? '接舷距离归零。星尘核心信号已重新锁定，中央塔正在恢复供能。环城高架重新亮起，你带回了这座城市的夜晚。'
                : '全文同步耗尽，接舷窗口关闭。「流光」带着核心驶入环城盲区，中央塔的最后一盏灯随之熄灭。';
        }
        else {
            copy = win
                ? '最后一枚字符落定。地下传输点亮起，未经删改的城市记忆开始向外扩散。没有人能再把今晚从你身上删掉。'
                : '追迹者在环城高架上完成了接舷。星尘核心离线，真相再次被写回沉默。但某些记忆，已经在雨里留下回声。';
        }

        const quote = role.claim
            + (newRecord
                ? '　//　新纪录 · ' + Math.round(stats.wpm) + ' WPM'
                : '　//　本地最佳 · ' + Math.round(this._readBest().wpm || stats.wpm) + ' WPM');

        return {
            win: win,
            kicker: win ? 'MISSION COMPLETE // 链路完成' : 'MISSION FAILED // 链路中断',
            title: win ? role.win : role.lose,
            copy: copy,
            quote: quote,
            stats: [
                {label: 'WPM / 速度', value: Math.round(stats.wpm), highlight: true},
                {label: 'ACCURACY / 准确率', value: Math.round(stats.accuracy), unit: '%'},
                {label: 'SYNC TIME / 用时', value: formatTime(this.activeTime)},
                {label: 'PEAK DRIVE / 峰值档位', value: peakGear.code},
                {label: 'MAX COMBO / 最高连击', value: stats.maxStreak},
                {label: 'DISTANCE / 里程', value: Math.round(this.race.playerDistance), unit: 'm'}
            ]
        };
    }

    _bestKey() {
        return 'stardust-best-' + this.config.role.id + '-' + this.config.article.id;
    }

    _readBest() {
        try {
            const raw = localStorage.getItem(this._bestKey());
            return raw ? JSON.parse(raw) : {wpm: 0};
        }
        catch (error) {
            return {wpm: 0};
        }
    }

    _storeBest(wpm) {
        const previous = this._readBest();
        if (!previous || wpm > (previous.wpm || 0)) {
            try {
                localStorage.setItem(this._bestKey(), JSON.stringify({
                    wpm: Math.round(wpm),
                    date: Date.now()
                }));
            }
            catch (error) {
                // 本地存储不可用时忽略记录。
            }
            return wpm > 0;
        }
        return false;
    }

    _updateHUD(dt, force) {
        this.hudAccumulator += dt;
        if (!force && this.hudAccumulator < 0.08) {
            return;
        }
        this.hudAccumulator = 0;
        const stats = this.session ? this.session.report(this.activeTime) : {
            wpm: 0,
            accuracy: 100,
            maxStreak: 0,
            progress: 0,
            typed: 0,
            total: this.config ? this.config.article.length : 0,
            errors: 0
        };
        this.hud.update({
            gear: this.gear ? this.gear.snapshot() : {level: 0, cps: 0, peakLevel: 0},
            gearDef: GEARS[this.config.role.id][this.gear ? this.gear.level : 0],
            speed: this.playerSpeed,
            rivalSpeed: this.rivalSpeed,
            wpm: stats.wpm,
            accuracy: stats.accuracy,
            combo: this.session ? this.session.streak : 0,
            progress: stats.progress,
            typed: stats.typed,
            total: stats.total,
            errors: stats.errors,
            timer: this.activeTime,
            gap: this.race ? this.race.gap() : this.config.aiTier.startGap,
            startGap: this.config.aiTier.startGap,
            phase: this.state
        });
    }

    _renderState() {
        return {
            role: this.config.role.id,
            playerColor: this.config.role.color,
            rivalColor: this.config.rivalRole.color,
            playerPos: this.visualPlayerPos,
            rivalPos: this.visualRivalPos,
            visualPlayerPos: this.visualPlayerPos,
            visualRivalPos: this.visualRivalPos,
            trackLength: TRACK_LENGTH,
            gearLevel: this.gear ? this.gear.level : 0,
            rivalGear: this.config.aiTier.level,
            speed: this.playerSpeed,
            rivalSpeed: this.rivalSpeed,
            gap: this.race ? this.race.gap() : this.config.aiTier.startGap,
            startGap: this.config.aiTier.startGap,
            phase: this.state
        };
    }

    _flushRender(dt) {
        this.renderer.draw(this._renderState(), dt || 0);
    }

    _clearResultSound() {
        if (this._resultSoundTimer) {
            clearTimeout(this._resultSoundTimer);
            this._resultSoundTimer = 0;
        }
    }

    _onBlur() {
        if (this.state === 'playing') {
            this.pause();
        }
    }

    _onVisibilityChange() {
        if (document.hidden && this.state === 'playing') {
            this.pause();
        }
    }
}
