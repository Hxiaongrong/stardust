/**
 * 应用编排：主菜单控制器 + 场景切换 + 音频全局状态。
 */

import { AudioSystem } from './audio.js';
import { MenuScene } from './menu-scene.js';
import { Game } from './game.js';
import { ARTICLES, ROLES, VEHICLE_TIERS } from './content.js';

const TONE_COLORS = {
    cyan: '#65f7ff',
    violet: '#9a7bff',
    amber: '#ffc875',
    magenta: '#ff5ad9'
};

const ROMAN = ['I', 'II', 'III'];

export class MenuController {
    constructor(options) {
        this.onLaunch = options.onLaunch;
        this.onSoundToggle = options.onSoundToggle;
        this.roleId = 'chaser';
        this.articleId = ARTICLES[0].id;
        this.playerTier = 2;
        this.aiTier = 2;
        this.clockSeconds = 23 * 3600 + 47 * 60 + 9;
        this.menuScreen = document.getElementById('menu-screen');
        this.menuSound = document.getElementById('menu-sound');
        this.roleCards = Array.from(document.querySelectorAll('.role-card'));
        this.tierButtons = Array.from(document.querySelectorAll('.tier-btn'));
        this.articleList = document.getElementById('article-list');
        this.roleBriefTag = document.getElementById('role-brief-tag');
        this.roleBriefText = document.getElementById('role-brief-text');
        this.roleTips = document.getElementById('role-tips');
        this.playerTierReadout = document.getElementById('player-tier-readout');
        this.rivalTierReadout = document.getElementById('rival-tier-readout');
        this.deploySummary = document.getElementById('deploy-summary');
        this.startButton = document.getElementById('start-btn');
        this.startMain = this.startButton.querySelector('.start-main');
        this.startSub = this.startButton.querySelector('.start-sub');
        this.menuClock = document.getElementById('menu-clock');
        this.articleCards = [];
        this._clockTimer = 0;
        this._bind();
        this._buildArticles();
        this._render();
        this._startClock();
    }

    _bind() {
        this.roleCards.forEach((card) => {
            card.addEventListener('click', () => {
                this.roleId = card.dataset.role;
                this._render();
            });
        });

        this.tierButtons.forEach((button) => {
            button.addEventListener('click', () => {
                const tier = Number(button.dataset.tier);
                if (button.dataset.tierGroup === 'player') {
                    this.playerTier = tier;
                }
                else {
                    this.aiTier = tier;
                }
                this._render();
            });
        });

        this.startButton.addEventListener('click', () => {
            this.onLaunch(this.getConfig());
        });

        this.menuSound.addEventListener('click', () => {
            this.onSoundToggle();
        });
    }

    _buildArticles() {
        this.articleList.textContent = '';
        this.articleCards = ARTICLES.map((article) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'article-card';
            button.dataset.article = article.id;
            button.setAttribute('role', 'option');
            button.style.setProperty('--article-tone', TONE_COLORS[article.tone] || TONE_COLORS.cyan);

            const top = document.createElement('span');
            top.className = 'article-top';
            const index = document.createElement('span');
            index.className = 'article-index';
            index.textContent = '// ' + article.index;
            const length = document.createElement('span');
            length.className = 'article-length';
            length.textContent = article.length + ' CH';
            top.appendChild(index);
            top.appendChild(length);

            const title = document.createElement('strong');
            title.textContent = article.title;
            const meta = document.createElement('small');
            meta.textContent = article.en + ' · ' + article.tag;

            button.appendChild(top);
            button.appendChild(title);
            button.appendChild(meta);
            button.title = article.blurb;
            button.addEventListener('click', () => {
                this.articleId = article.id;
                this._render();
            });
            this.articleList.appendChild(button);
            return button;
        });
    }

    _startClock() {
        clearInterval(this._clockTimer);
        this._clockTimer = setInterval(() => {
            this.clockSeconds = (this.clockSeconds + 1) % 86400;
            const hours = Math.floor(this.clockSeconds / 3600);
            const minutes = Math.floor((this.clockSeconds % 3600) / 60);
            const seconds = this.clockSeconds % 60;
            this.menuClock.textContent = [hours, minutes, seconds]
                .map(function (value) { return String(value).padStart(2, '0'); })
                .join(':');
        }, 1000);
    }

    _render() {
        const role = ROLES[this.roleId];
        const rival = ROLES[role.rivalRole];
        const article = this.getArticle();
        const playerTier = VEHICLE_TIERS[this.playerTier - 1];
        const aiTier = VEHICLE_TIERS[this.aiTier - 1];

        this.menuScreen.classList.toggle('role-runner', this.roleId === 'runner');
        this.menuScreen.style.setProperty('--role-color', role.color);
        this.menuScreen.style.setProperty('--role-soft', this._rgba(role.color, 0.13));

        this.roleCards.forEach((card) => {
            const selected = card.dataset.role === this.roleId;
            card.classList.toggle('is-selected', selected);
            card.setAttribute('aria-pressed', String(selected));
        });

        this.tierButtons.forEach((button) => {
            const group = button.dataset.tierGroup;
            const selected = Number(button.dataset.tier) === (group === 'player' ? this.playerTier : this.aiTier);
            button.classList.toggle('is-selected', selected);
            button.setAttribute('aria-pressed', String(selected));
        });

        this.articleCards.forEach((card) => {
            const selected = card.dataset.article === this.articleId;
            card.classList.toggle('is-selected', selected);
            card.setAttribute('aria-selected', String(selected));
        });

        this.roleBriefTag.textContent = 'MISSION BRIEF / ' + role.name;
        this.roleBriefText.textContent = role.brief;
        this.roleTips.textContent = '';
        role.tips.forEach((tip) => {
            const item = document.createElement('li');
            item.textContent = tip;
            this.roleTips.appendChild(item);
        });

        this.playerTierReadout.textContent = ROMAN[this.playerTier - 1] + ' / ' + playerTier.code;
        this.rivalTierReadout.textContent = ROMAN[this.aiTier - 1] + ' / ' + aiTier.code;
        this.startMain.textContent = role.id === 'chaser' ? '接入环城高架' : '冲入下层传输线';
        this.startSub.textContent = 'ENGAGE AS ' + role.code + ' // ' + article.en;

        const gapText = '初始间距 ' + aiTier.startGap + 'm';
        const articleNote = article.length <= 380
            ? '短篇 · 追截窗口更紧'
            : article.length >= 580 ? '长篇 · 持久同步' : '中篇 · 节奏优先';
        this.deploySummary.textContent = [
            '你 · ' + role.name + ' / ' + playerTier.name + '（推进 ' + playerTier.step.toFixed(2) + '×）',
            '对手 · ' + rival.name + ' / ' + aiTier.name + '（巡航 ' + aiTier.aiSpeed.toFixed(1) + ' m/s）',
            gapText,
            articleNote
        ].join('　//　');
    }

    getArticle() {
        return ARTICLES.find((article) => article.id === this.articleId) || ARTICLES[0];
    }

    getConfig() {
        const role = ROLES[this.roleId];
        return {
            role: role,
            rivalRole: ROLES[role.rivalRole],
            article: this.getArticle(),
            playerTier: VEHICLE_TIERS[this.playerTier - 1],
            aiTier: VEHICLE_TIERS[this.aiTier - 1]
        };
    }

    setMuted(muted) {
        if (!this.menuSound) {
            return;
        }
        this.menuSound.textContent = muted ? 'SND OFF' : 'SND ON';
        this.menuSound.classList.toggle('is-muted', Boolean(muted));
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
}

export class App {
    constructor() {
        this.audio = new AudioSystem();
        this.menuScreen = document.getElementById('menu-screen');
        this.gameScreen = document.getElementById('game-screen');
        this.menuCanvas = document.getElementById('menu-canvas');
        this.menuScene = new MenuScene(this.menuCanvas);
        this.launching = false;
        this.game = new Game({
            audio: this.audio,
            onExit: () => this.returnToMenu()
        });
        this.menu = new MenuController({
            onLaunch: (config) => this.launchGame(config),
            onSoundToggle: () => this.toggleSound()
        });
        this.menu.setMuted(!this.audio.enabled);
        this.game.hud.setMuted(!this.audio.enabled);
        this._bindGlobal();
    }

    _bindGlobal() {
        const gameSound = document.getElementById('game-sound');
        if (gameSound) {
            gameSound.addEventListener('click', () => {
                gameSound.blur();
                this.toggleSound();
            });
        }
    }

    start() {
        this.menuScene.start();
        this.gameScreen.classList.add('is-hidden');
    }

    toggleSound() {
        this.audio.init();
        const enabled = this.audio.toggle();
        this.menu.setMuted(!enabled);
        this.game.hud.setMuted(!enabled);
        if (enabled && this.game.state === 'playing') {
            this.audio.resumeAmbience();
        }
    }

    launchGame(config) {
        if (this.launching) {
            return;
        }
        this.launching = true;
        this.audio.init();
        this.menuScreen.classList.add('is-launching');
        this.gameScreen.classList.remove('is-hidden');
        this.gameScreen.style.opacity = '0';
        this.game.start(config);
        requestAnimationFrame(() => {
            this.gameScreen.style.opacity = '1';
        });
        window.setTimeout(() => {
            this.menuScreen.classList.add('is-hidden');
            this.menuScreen.classList.remove('is-launching');
            this.menuScene.stop();
            this.gameScreen.style.opacity = '';
            this.launching = false;
        }, 440);
    }

    returnToMenu() {
        this.game.stop();
        this.gameScreen.classList.add('is-hidden');
        this.gameScreen.style.opacity = '';
        this.menuScreen.classList.remove('is-hidden', 'is-launching');
        this.menuScene.start();
        this.menu.setMuted(!this.audio.enabled);
        this.game.hud.setMuted(!this.audio.enabled);
    }
}

const app = new App();
app.start();
window.stardustApp = app;
