/**
 * 2.5D 环形高架赛道渲染器。
 * 采用斜俯视椭圆环 + 深度缩放 + 前后景分层模拟透视。
 * 所有视觉元素（城市、全息广告、载具、粒子、雨幕）均由 Canvas 程序化绘制。
 */

import { TAU, TRACK_LENGTH, clamp, lerp, signedDelta } from './core.js';
import { RacerSprite } from './sprite.js';
import { SeededRandom } from './random.js';

class Particle {
    constructor(options) {
        this.x = options.x;
        this.y = options.y;
        this.vx = options.vx;
        this.vy = options.vy;
        this.life = options.life;
        this.maxLife = options.life;
        this.size = options.size;
        this.color = options.color;
        this.drag = options.drag || 0.94;
        this.glow = options.glow !== false;
        this.kind = options.kind || 'spark';
    }

    update(dt) {
        this.life -= dt;
        if (this.life <= 0) {
            return false;
        }
        const damping = Math.pow(this.drag, dt * 60);
        this.vx *= damping;
        this.vy *= damping;
        this.x += this.vx * dt;
        this.y += this.vy * dt;
        return true;
    }

    draw(ctx) {
        const alpha = Math.max(0, this.life / this.maxLife);
        ctx.globalAlpha = alpha;
        if (this.kind === 'line') {
            ctx.strokeStyle = this.color;
            ctx.lineWidth = this.size;
            ctx.beginPath();
            ctx.moveTo(this.x, this.y);
            ctx.lineTo(this.x - this.vx * 0.045, this.y - this.vy * 0.045);
            ctx.stroke();
        }
        else {
            ctx.fillStyle = this.color;
            ctx.beginPath();
            ctx.arc(this.x, this.y, this.size * (0.5 + alpha * 0.5), 0, TAU);
            ctx.fill();
        }
        ctx.globalAlpha = 1;
    }
}

class ParticleSystem {
    constructor(limit) {
        this.particles = [];
        this.limit = limit || 480;
    }

    spawn(options) {
        if (this.particles.length >= this.limit) {
            this.particles.shift();
        }
        this.particles.push(new Particle(options));
    }

    trail(x, y, color, level, tangent, speed) {
        if (level < 1) {
            return;
        }
        const back = tangent + Math.PI;
        const count = level >= 3 ? 3 : level >= 2 ? 2 : 1;
        for (let i = 0; i < count; i += 1) {
            const spread = (Math.random() - 0.5) * 0.5;
            const drift = 70 + Math.random() * speed * 4;
            this.spawn({
                x: x + (Math.random() - 0.5) * 18,
                y: y + (Math.random() - 0.5) * 8,
                vx: Math.cos(back + spread) * drift,
                vy: Math.sin(back + spread) * drift - 8,
                life: 0.28 + Math.random() * 0.36,
                size: 1.1 + Math.random() * 1.8 + level * 0.35,
                color: level >= 3 ? '#fff2bd' : color,
                drag: 0.91,
                kind: Math.random() > 0.55 ? 'line' : 'spark'
            });
        }
    }

    burst(x, y, color, count, power) {
        for (let i = 0; i < count; i += 1) {
            const angle = Math.random() * TAU;
            const speed = power * (0.25 + Math.random() * 0.95);
            this.spawn({
                x: x + (Math.random() - 0.5) * 20,
                y: y + (Math.random() - 0.5) * 12,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed * 0.55,
                life: 0.35 + Math.random() * 0.75,
                size: 1 + Math.random() * 3,
                color: Math.random() > 0.25 ? color : '#ffffff',
                drag: 0.95,
                kind: Math.random() > 0.45 ? 'line' : 'spark'
            });
        }
    }

    update(dt) {
        for (let i = this.particles.length - 1; i >= 0; i -= 1) {
            if (!this.particles[i].update(dt)) {
                this.particles.splice(i, 1);
            }
        }
    }

    draw(ctx) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        this.particles.forEach(function (particle) {
            particle.draw(ctx);
        });
        ctx.restore();
    }
}

class Shockwave {
    constructor(x, y, color) {
        this.x = x;
        this.y = y;
        this.color = color;
        this.age = 0;
        this.life = 1.15;
    }

    update(dt) {
        this.age += dt;
        return this.age < this.life;
    }

    draw(ctx) {
        const progress = this.age / this.life;
        const radius = 12 + progress * 150;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = (1 - progress) * 0.8;
        ctx.strokeStyle = this.color;
        ctx.lineWidth = Math.max(0.5, 5 * (1 - progress));
        ctx.beginPath();
        ctx.ellipse(this.x, this.y, radius, radius * 0.42, 0, 0, TAU);
        ctx.stroke();
        ctx.globalAlpha = (1 - progress) * 0.26;
        ctx.beginPath();
        ctx.ellipse(this.x, this.y, radius * 1.6, radius * 0.68, 0, 0, TAU);
        ctx.stroke();
        ctx.restore();
    }
}

export class ArenaRenderer {
    constructor(canvas) {
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d');
        this.W = 0;
        this.H = 0;
        this.dpr = 1;
        this.time = 0;
        this.stars = [];
        this.buildings = [];
        this.billboards = [];
        this.rain = [];
        this.particles = new ParticleSystem();
        this.shockwaves = [];
        this.playerSprite = null;
        this.rivalSprite = null;
        this.lastGear = 0;
        this.flash = 0;
        this.pendingImpact = null;
        this._configKey = '';
        this._resizeHandler = this.resize.bind(this);
        window.addEventListener('resize', this._resizeHandler);
        this.resize();
    }

    resize() {
        const width = window.innerWidth;
        const height = window.innerHeight;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        if (width === this.W && height === this.H && dpr === this.dpr) {
            return;
        }
        this.W = width;
        this.H = height;
        this.dpr = dpr;
        this.canvas.width = Math.round(width * dpr);
        this.canvas.height = Math.round(height * dpr);
        this.canvas.style.width = width + 'px';
        this.canvas.style.height = height + 'px';
        this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        this._buildWorld();
    }

    _buildWorld() {
        const random = new SeededRandom(0x5eeda11);
        const W = this.W;
        const H = this.H;
        this.stars = [];
        const starCount = Math.round(Math.min(170, Math.max(70, W / 12)));
        for (let i = 0; i < starCount; i += 1) {
            this.stars.push({
                x: random.next() * W,
                y: random.next() * H * 0.52,
                radius: random.next() * 1.25 + 0.25,
                alpha: 0.18 + random.next() * 0.7,
                phase: random.next() * TAU,
                speed: 0.5 + random.next() * 1.8
            });
        }

        this.buildings = [];
        const layers = [
            {count: Math.round(W / 26), minH: H * 0.08, maxH: H * 0.23, color: '#091124', window: 'rgba(95,220,255,0.22)', speed: 0.018},
            {count: Math.round(W / 40), minH: H * 0.12, maxH: H * 0.31, color: '#07101f', window: 'rgba(255,91,219,0.20)', speed: 0.036},
            {count: Math.round(W / 90), minH: H * 0.20, maxH: H * 0.40, color: '#050b16', window: 'rgba(255,201,113,0.16)', speed: 0.06}
        ];
        layers.forEach((layer, layerIndex) => {
            for (let i = 0; i < layer.count; i += 1) {
                const width = 12 + random.next() * (layerIndex === 2 ? 44 : 28);
                const height = layer.minH + random.next() * (layer.maxH - layer.minH);
                const windows = [];
                const rows = Math.floor(height / 14);
                const cols = Math.max(1, Math.floor(width / 9));
                for (let row = 0; row < rows; row += 1) {
                    for (let col = 0; col < cols; col += 1) {
                        if (random.next() > 0.72) {
                            windows.push({x: 3 + col * 8, y: 7 + row * 13, w: 1.5, h: 2.5});
                        }
                    }
                }
                this.buildings.push({
                    layer: layerIndex,
                    x: (i / layer.count) * W * 2.1 + random.next() * 24,
                    w: width,
                    h: height,
                    color: layer.color,
                    windowColor: layer.window,
                    windows: windows,
                    beacon: random.next() > 0.78,
                    speed: layer.speed
                });
            }
        });

        this.billboards = [
            {x: W * 0.14, y: H * 0.25, w: 164, h: 54, title: 'NOVA / COLA', sub: 'TASTE THE STATIC', tone: '#ff5ad9', phase: 0.3},
            {x: W * 0.79, y: H * 0.19, w: 188, h: 62, title: 'STAR LOOP', sub: 'NEVER LOOK DOWN', tone: '#65f7ff', phase: 1.7},
            {x: W * 0.69, y: H * 0.34, w: 134, h: 44, title: 'SECTOR 07', sub: 'SIGNAL LOST', tone: '#ffc875', phase: 2.4}
        ];

        this.rain = [];
        for (let i = 0; i < 120; i += 1) {
            this.rain.push({
                x: random.next() * W,
                y: random.next() * H,
                length: 6 + random.next() * 18,
                speed: 240 + random.next() * 420,
                alpha: 0.05 + random.next() * 0.16
            });
        }
    }

    configure(options) {
        const key = [options.role, options.playerColor, options.rivalColor].join('|');
        if (key === this._configKey) {
            return;
        }
        this._configKey = key;
        const rivalRole = options.role === 'chaser' ? 'runner' : 'chaser';
        this.playerSprite = new RacerSprite({
            role: options.role,
            isPlayer: true,
            color: options.playerColor,
            accent: options.playerAccent || options.playerColor
        });
        this.rivalSprite = new RacerSprite({
            role: rivalRole,
            isPlayer: false,
            color: options.rivalColor,
            accent: options.rivalAccent || options.rivalColor
        });
    }

    /** 每局开始时清理上一局残留的粒子和闪光。 */
    begin() {
        this.particles.particles.length = 0;
        this.shockwaves.length = 0;
        this.pendingImpact = null;
        this.flash = 0;
        this.lastGear = 0;
        this.time = 0;
    }

    _geometry() {
        const W = this.W;
        const H = this.H;
        const topPad = Math.max(72, H * 0.11);
        const bottomPad = Math.min(H * 0.34, 312);
        const available = H - topPad - bottomPad;
        const cy = topPad + available * 0.62;
        const ry = Math.min(available * 0.42, W * 0.145);
        const rx = Math.min(W * 0.43, ry * 3.12);
        const roadWidth = Math.min(72, Math.max(42, rx * 0.09));
        const innerRx = rx - roadWidth;
        const innerRy = ry - roadWidth * 0.36;
        return {
            W: W,
            H: H,
            cx: W * 0.5,
            cy: cy,
            rx: rx,
            ry: ry,
            roadWidth: roadWidth,
            innerRx: innerRx,
            innerRy: innerRy,
            horizon: H * 0.43
        };
    }

    _point(theta, scale) {
        const geo = this.geo;
        const radiusScale = typeof scale === 'number' ? scale : 1;
        return {
            x: geo.cx + geo.rx * radiusScale * Math.cos(theta),
            y: geo.cy + geo.ry * radiusScale * Math.sin(theta)
        };
    }

    /** t=0 为内护栏，t=1 为外护栏；载具默认位于路面中线。 */
    _lanePoint(theta, t) {
        const geo = this.geo;
        const lane = typeof t === 'number' ? t : 0.5;
        const radiusX = lerp(geo.innerRx, geo.rx, lane);
        const radiusY = lerp(geo.innerRy, geo.ry, lane);
        return {
            x: geo.cx + radiusX * Math.cos(theta),
            y: geo.cy + radiusY * Math.sin(theta)
        };
    }

    _tangent(theta) {
        const geo = this.geo;
        return Math.atan2(-geo.ry * Math.cos(theta), geo.rx * Math.sin(theta));
    }

    _worldTheta(worldPos, playerPos, trackLength) {
        const delta = signedDelta(playerPos, worldPos, trackLength);
        return Math.PI / 2 - (delta / trackLength) * TAU;
    }

    draw(state, dt) {
        const ctx = this.ctx;
        this.time += dt;
        this.geo = this._geometry();
        this.geo.playerPos = state.visualPlayerPos;
        this.geo.rivalPos = state.visualRivalPos;

        const gear = clamp(state.gearLevel || 0, 0, 3);
        const rivalGear = clamp(state.rivalGear || 1, 0, 3);
        const intensity = gear / 3;
        const paused = state.phase === 'paused';
        const visualDt = paused ? 0 : dt;

        ctx.clearRect(0, 0, this.W, this.H);
        const shake = paused ? 0 : Math.sin(this.time * 51) * intensity * 1.1;
        ctx.save();
        ctx.translate(shake, Math.cos(this.time * 43) * intensity * 0.55);

        this._drawSky(state);
        this._drawCity(state);
        this._drawGround(state);
        this._drawBillboards(state);
        this._drawCenterHolo(state);
        this._drawPylons(state);
        this._drawTrack(state);
        this._drawChaseLink(state);

        const trackLength = state.trackLength || TRACK_LENGTH;
        const playerPos = state.visualPlayerPos;
        const rivalPos = state.visualRivalPos;
        const playerTheta = Math.PI / 2;
        const playerPoint = this._lanePoint(playerTheta, 0.5);
        const rivalTheta = this._worldTheta(rivalPos, playerPos, trackLength);
        const rivalPoint = this._lanePoint(rivalTheta, 0.5);
        const playerDepth = clamp((playerPoint.y - (this.geo.cy - this.geo.ry)) / (2 * this.geo.ry), 0, 1);
        const rivalDepth = clamp((rivalPoint.y - (this.geo.cy - this.geo.ry)) / (2 * this.geo.ry), 0, 1);
        const playerScale = 1.14 + playerDepth * 0.24;
        const rivalScale = 1.14 + rivalDepth * 0.24;

        if (!paused) {
            this.particles.trail(
                playerPoint.x,
                playerPoint.y,
                state.playerColor,
                gear,
                this._tangent(playerTheta),
                state.speed || 0
            );
            this.particles.trail(
                rivalPoint.x,
                rivalPoint.y,
                state.rivalColor,
                rivalGear,
                this._tangent(rivalTheta),
                state.rivalSpeed || 0
            );
        }
        this.particles.update(visualDt);
        this.particles.draw(ctx);

        if (this.playerSprite) {
            this.playerSprite.draw(ctx, {
                x: playerPoint.x,
                y: playerPoint.y,
                scale: playerScale,
                tangent: this._tangent(playerTheta),
                gear: gear,
                time: this.time,
                speed: state.speed || 0
            });
        }
        if (this.rivalSprite) {
            this.rivalSprite.draw(ctx, {
                x: rivalPoint.x,
                y: rivalPoint.y,
                scale: rivalScale,
                tangent: this._tangent(rivalTheta),
                gear: rivalGear,
                time: this.time + 1.3,
                speed: state.rivalSpeed || 0
            });
        }

        this._drawSpeedLines(state, playerPoint, intensity);
        this._drawRain(visualDt, intensity);
        this._drawShockwaves(visualDt);
        this._drawScreenFx(state, intensity);
        ctx.restore();

        if (gear > this.lastGear && state.phase === 'playing') {
            this.particles.burst(playerPoint.x, playerPoint.y - 12, state.playerColor, 26 + gear * 8, 120);
            this.flash = Math.max(this.flash, 0.12 + gear * 0.05);
            this.lastGear = gear;
        }
        else if (gear !== this.lastGear && state.phase !== 'playing') {
            this.lastGear = gear;
        }

        if (this.pendingImpact) {
            const x = (playerPoint.x + rivalPoint.x) / 2;
            const y = (playerPoint.y + rivalPoint.y) / 2;
            this.shockwaves.push(new Shockwave(x, y, this.pendingImpact));
            this.particles.burst(x, y, this.pendingImpact, 86, 260);
            this.flash = 0.72;
            this.pendingImpact = null;
        }
    }

    _drawSky(state) {
        const ctx = this.ctx;
        const W = this.W;
        const H = this.H;
        const sky = ctx.createLinearGradient(0, 0, 0, H * 0.72);
        sky.addColorStop(0, '#02040c');
        sky.addColorStop(0.38, '#070b1a');
        sky.addColorStop(0.72, '#11172f');
        sky.addColorStop(1, '#080b14');
        ctx.fillStyle = sky;
        ctx.fillRect(0, 0, W, H);

        // 巨大冷色行星环
        const planetX = W * 0.78;
        const planetY = H * 0.18;
        const planetR = Math.min(W, H) * 0.12;
        const planetGlow = ctx.createRadialGradient(planetX, planetY, 0, planetX, planetY, planetR * 2.6);
        planetGlow.addColorStop(0, 'rgba(80,109,255,0.16)');
        planetGlow.addColorStop(0.4, 'rgba(87,62,180,0.07)');
        planetGlow.addColorStop(1, 'rgba(20,20,60,0)');
        ctx.fillStyle = planetGlow;
        ctx.fillRect(planetX - planetR * 3, planetY - planetR * 3, planetR * 6, planetR * 6);

        ctx.save();
        ctx.globalAlpha = 0.32;
        ctx.strokeStyle = 'rgba(142,186,255,0.45)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.ellipse(planetX, planetY, planetR * 1.82, planetR * 0.38, -0.28, 0, TAU);
        ctx.stroke();
        ctx.globalAlpha = 0.18;
        ctx.fillStyle = 'rgba(120,95,240,0.35)';
        ctx.beginPath();
        ctx.arc(planetX, planetY, planetR * 0.82, 0, TAU);
        ctx.fill();
        ctx.restore();

        // 星点
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        this.stars.forEach((star) => {
            const twinkle = 0.55 + Math.sin(this.time * star.speed + star.phase) * 0.42;
            ctx.globalAlpha = star.alpha * twinkle * 0.7;
            ctx.fillStyle = star.radius > 1 ? '#bdefff' : '#8aa8e8';
            ctx.beginPath();
            ctx.arc(star.x, star.y, star.radius, 0, TAU);
            ctx.fill();
            if (star.radius > 1.05) {
                ctx.globalAlpha *= 0.26;
                ctx.fillRect(star.x - 3.5, star.y - 0.3, 7, 0.6);
                ctx.fillRect(star.x - 0.3, star.y - 3.5, 0.6, 7);
            }
        });
        ctx.restore();

        // 云层 / 霓虹雾
        const haze = ctx.createLinearGradient(0, H * 0.24, 0, H * 0.58);
        haze.addColorStop(0, 'rgba(61,94,255,0)');
        haze.addColorStop(0.68, 'rgba(61,94,255,0.045)');
        haze.addColorStop(1, 'rgba(255,67,196,0.045)');
        ctx.fillStyle = haze;
        ctx.fillRect(0, H * 0.2, W, H * 0.42);
    }

    _drawCity(state) {
        const ctx = this.ctx;
        const W = this.W;
        const H = this.H;
        const horizon = this.geo.horizon;
        const progress = (state.playerPos || 0) / (state.trackLength || TRACK_LENGTH);

        [0, 1, 2].forEach((layerIndex) => {
            const layerBuildings = this.buildings.filter(function (building) {
                return building.layer === layerIndex;
            });
            const offset = progress * W * (0.5 + layerIndex * 1.4) + this.time * (0.2 + layerIndex * 0.25);
            layerBuildings.forEach((building) => {
                const x = ((building.x - offset) % (W * 2.1) + W * 2.1) % (W * 2.1) - W * 0.55;
                if (x < -80 || x > W + 80) {
                    return;
                }
                const base = horizon + layerIndex * 3;
                const top = base - building.h;
                ctx.fillStyle = building.color;
                ctx.fillRect(x, top, building.w, building.h + 6);

                // 楼顶天线与信标
                if (building.beacon) {
                    ctx.strokeStyle = layerIndex === 2 ? 'rgba(255,90,217,0.4)' : 'rgba(101,247,255,0.3)';
                    ctx.lineWidth = 0.7;
                    ctx.beginPath();
                    ctx.moveTo(x + building.w / 2, top);
                    ctx.lineTo(x + building.w / 2, top - 12 - layerIndex * 5);
                    ctx.stroke();
                    ctx.fillStyle = layerIndex === 2 ? 'rgba(255,90,217,0.85)' : 'rgba(101,247,255,0.8)';
                    const blink = 0.5 + Math.sin(this.time * 2.2 + x) * 0.5;
                    ctx.globalAlpha = blink * 0.75;
                    ctx.beginPath();
                    ctx.arc(x + building.w / 2, top - 13 - layerIndex * 5, 1.5, 0, TAU);
                    ctx.fill();
                    ctx.globalAlpha = 1;
                }

                ctx.fillStyle = building.windowColor;
                building.windows.forEach((window) => {
                    ctx.fillRect(x + window.x, top + window.y, window.w, window.h);
                });
            });
        });

        // 中央巨塔
        const towerX = W * 0.545 + Math.sin(progress * TAU) * 18;
        const towerTop = horizon - H * 0.42;
        ctx.save();
        const towerGradient = ctx.createLinearGradient(0, towerTop, 0, horizon);
        towerGradient.addColorStop(0, 'rgba(12,25,47,0.3)');
        towerGradient.addColorStop(0.7, 'rgba(10,20,38,0.88)');
        towerGradient.addColorStop(1, 'rgba(6,12,24,0.98)');
        ctx.fillStyle = towerGradient;
        ctx.beginPath();
        ctx.moveTo(towerX - 26, horizon + 3);
        ctx.lineTo(towerX - 13, towerTop + 44);
        ctx.lineTo(towerX - 5, towerTop);
        ctx.lineTo(towerX + 5, towerTop);
        ctx.lineTo(towerX + 13, towerTop + 44);
        ctx.lineTo(towerX + 27, horizon + 3);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(101,247,255,0.25)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = 'rgba(101,247,255,0.5)';
        ctx.fillRect(towerX - 1, towerTop - 2, 2, H * 0.16);
        ctx.globalAlpha = 0.25;
        ctx.fillRect(towerX - 8, towerTop - 2, 16, 2);
        ctx.restore();
    }

    _drawGround(state) {
        const ctx = this.ctx;
        const W = this.W;
        const H = this.H;
        const horizon = this.geo.horizon;
        const ground = ctx.createLinearGradient(0, horizon, 0, H);
        ground.addColorStop(0, 'rgba(8, 13, 25, 0.4)');
        ground.addColorStop(0.5, 'rgba(5, 9, 18, 0.82)');
        ground.addColorStop(1, '#02040a');
        ctx.fillStyle = ground;
        ctx.fillRect(0, horizon, W, H - horizon);

        // 透视网格
        ctx.save();
        ctx.globalAlpha = 0.12;
        ctx.strokeStyle = '#2d7dbb';
        ctx.lineWidth = 0.7;
        for (let i = -12; i <= 12; i += 1) {
            ctx.beginPath();
            ctx.moveTo(W / 2 + i * 22, horizon);
            ctx.lineTo(W / 2 + i * W * 0.17, H);
            ctx.stroke();
        }
        for (let i = 1; i <= 9; i += 1) {
            const t = i / 9;
            const y = horizon + Math.pow(t, 2.2) * (H - horizon);
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(W, y);
            ctx.stroke();
        }
        ctx.restore();

        // 远处道路光雾
        const glow = ctx.createRadialGradient(W / 2, horizon + H * 0.1, 0, W / 2, horizon + H * 0.1, W * 0.48);
        glow.addColorStop(0, 'rgba(65,121,255,0.08)');
        glow.addColorStop(1, 'rgba(65,121,255,0)');
        ctx.fillStyle = glow;
        ctx.fillRect(0, horizon, W, H - horizon);
    }

    _drawBillboards(state) {
        const ctx = this.ctx;
        const progress = (state.playerPos || 0) / (state.trackLength || TRACK_LENGTH);
        this.billboards.forEach((board) => {
            const drift = Math.sin(progress * TAU + board.phase) * 16;
            const x = board.x + drift;
            const y = board.y;
            const flicker = 0.66 + Math.sin(this.time * 2.4 + board.phase) * 0.16
                + (Math.sin(this.time * 19 + board.phase) > 0.96 ? -0.3 : 0);
            ctx.save();
            ctx.globalAlpha = flicker * 0.8;
            ctx.fillStyle = 'rgba(5,10,20,0.68)';
            ctx.fillRect(x, y, board.w, board.h);
            ctx.strokeStyle = board.tone;
            ctx.lineWidth = 1;
            ctx.strokeRect(x + 0.5, y + 0.5, board.w - 1, board.h - 1);
            ctx.globalAlpha = flicker * 0.18;
            ctx.fillStyle = board.tone;
            for (let line = 0; line < board.h; line += 4) {
                ctx.fillRect(x + 2, y + line, board.w - 4, 1);
            }
            ctx.globalAlpha = flicker;
            ctx.fillStyle = board.tone;
            ctx.font = '700 13px ui-monospace, "SF Mono", Menlo, monospace';
            ctx.textAlign = 'left';
            ctx.fillText(board.title, x + 12, y + 24);
            ctx.font = '500 7px ui-monospace, monospace';
            ctx.globalAlpha = flicker * 0.68;
            ctx.fillText(board.sub, x + 12, y + 37);
            ctx.globalAlpha = flicker * 0.6;
            ctx.fillRect(x + 12, y + board.h - 10, board.w * 0.45, 2);
            ctx.restore();
        });
    }

    _drawCenterHolo(state) {
        const ctx = this.ctx;
        const geo = this.geo;
        const pulse = 0.5 + Math.sin(this.time * 1.4) * 0.12;
        ctx.save();
        ctx.translate(geo.cx, geo.cy + geo.ry * 0.03);
        ctx.scale(1, 0.42);
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = 'rgba(101,247,255,' + (0.1 + pulse * 0.07) + ')';
        ctx.lineWidth = 1;
        [0.42, 0.56, 0.67].forEach((radius, index) => {
            ctx.beginPath();
            ctx.arc(0, 0, geo.rx * radius, this.time * (0.03 + index * 0.015), this.time * (0.03 + index * 0.015) + Math.PI * 1.4);
            ctx.stroke();
        });
        ctx.strokeStyle = 'rgba(255,90,217,0.08)';
        ctx.setLineDash([3, 12]);
        ctx.lineDashOffset = this.time * 8;
        ctx.beginPath();
        ctx.arc(0, 0, geo.rx * 0.47, 0, TAU);
        ctx.stroke();
        ctx.setLineDash([]);

        // 中心菱形核心徽记
        ctx.strokeStyle = 'rgba(190,245,255,0.35)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(0, -geo.ry * 0.36);
        ctx.lineTo(geo.rx * 0.06, 0);
        ctx.lineTo(0, geo.ry * 0.36);
        ctx.lineTo(-geo.rx * 0.06, 0);
        ctx.closePath();
        ctx.stroke();
        ctx.restore();

        ctx.save();
        ctx.globalAlpha = 0.22 + pulse * 0.12;
        ctx.fillStyle = '#a9f6ff';
        ctx.font = '600 8px ui-monospace, "SF Mono", Menlo, monospace';
        ctx.textAlign = 'center';
        ctx.fillText('STAR CORE // SIGNAL LOST', geo.cx, geo.cy + geo.ry * 0.25);
        ctx.restore();
    }

    _drawPylons(state) {
        const ctx = this.ctx;
        const geo = this.geo;
        const trackLength = state.trackLength || TRACK_LENGTH;
        const playerPos = state.visualPlayerPos;
        for (let i = 0; i < 6; i += 1) {
            const world = (i / 6) * trackLength + 90;
            const theta = this._worldTheta(world, playerPos, trackLength);
            if (Math.sin(theta) < 0.05) {
                continue;
            }
            const point = this._lanePoint(theta, 1.0);
            const length = geo.H - point.y - 15;
            if (length < 18) {
                continue;
            }
            const gradient = ctx.createLinearGradient(0, point.y, 0, point.y + length);
            gradient.addColorStop(0, 'rgba(21,38,62,0.62)');
            gradient.addColorStop(0.6, 'rgba(7,13,24,0.34)');
            gradient.addColorStop(1, 'rgba(3,6,13,0)');
            ctx.fillStyle = gradient;
            const width = 8 + Math.max(0, Math.sin(theta)) * 8;
            ctx.beginPath();
            ctx.moveTo(point.x - width, point.y);
            ctx.lineTo(point.x + width, point.y);
            ctx.lineTo(point.x + width * 1.8, point.y + length);
            ctx.lineTo(point.x - width * 1.8, point.y + length);
            ctx.closePath();
            ctx.fill();
            ctx.fillStyle = 'rgba(101,247,255,0.18)';
            ctx.fillRect(point.x - width * 0.35, point.y + 4, 1.2, Math.min(56, length));
        }
    }

    _ringPath() {
        const geo = this.geo;
        const path = new Path2D();
        path.ellipse(geo.cx, geo.cy, geo.rx, geo.ry, 0, 0, TAU, false);
        path.ellipse(geo.cx, geo.cy, geo.innerRx, geo.innerRy, 0, 0, TAU, true);
        return path;
    }

    _drawTrack(state) {
        const ctx = this.ctx;
        const geo = this.geo;
        const ring = this._ringPath();
        const trackLength = state.trackLength || TRACK_LENGTH;
        const playerPos = state.visualPlayerPos;

        // 悬浮高架的柔和外发光
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = 'rgba(58,110,255,0.06)';
        ctx.lineWidth = 32;
        ctx.beginPath();
        ctx.ellipse(geo.cx, geo.cy, geo.rx, geo.ry, 0, 0, TAU);
        ctx.stroke();
        ctx.restore();

        // 路面
        const roadGradient = ctx.createLinearGradient(0, geo.cy - geo.ry, 0, geo.cy + geo.ry);
        roadGradient.addColorStop(0, '#0a1120');
        roadGradient.addColorStop(0.45, '#111b2c');
        roadGradient.addColorStop(0.68, '#162033');
        roadGradient.addColorStop(1, '#070c15');
        ctx.fillStyle = roadGradient;
        ctx.fill(ring);

        ctx.save();
        ctx.clip(ring);

        // 纵向路面纹理
        for (let i = 1; i < 8; i += 1) {
            const scale = 1 - (i / 8) * (geo.roadWidth / geo.rx);
            ctx.strokeStyle = i % 2 === 0 ? 'rgba(101,247,255,0.028)' : 'rgba(255,255,255,0.023)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.ellipse(geo.cx, geo.cy, geo.rx * scale, geo.ry * (1 - (i / 8) * (geo.roadWidth * 0.36 / geo.ry)), 0, 0, TAU);
            ctx.stroke();
        }

        // 横向伸缩缝
        for (let world = 0; world < trackLength; world += 55) {
            const theta = this._worldTheta(world, playerPos, trackLength);
            const inner = this._lanePoint(theta, 0);
            const outer = this._lanePoint(theta, 1);
            ctx.strokeStyle = 'rgba(128,170,220,0.085)';
            ctx.lineWidth = 0.8;
            ctx.beginPath();
            ctx.moveTo(inner.x, inner.y);
            ctx.lineTo(outer.x, outer.y);
            ctx.stroke();
        }

        // 中轴虚线，产生向前流动的速度感
        ctx.save();
        ctx.strokeStyle = 'rgba(113,232,255,0.28)';
        ctx.lineWidth = 1.1;
        ctx.setLineDash([11, 35]);
        ctx.lineDashOffset = -((playerPos || 0) * 1.45 + this.time * 12) % 46;
        ctx.beginPath();
        ctx.ellipse(geo.cx, geo.cy, geo.rx - geo.roadWidth * 0.5, geo.ry - geo.roadWidth * 0.18, 0, 0, TAU);
        ctx.stroke();
        ctx.restore();

        // 路面方向箭头
        for (let world = 0; world < trackLength; world += 120) {
            const theta = this._worldTheta(world, playerPos, trackLength);
            const point = this._lanePoint(theta, 0.5);
            const tangent = this._tangent(theta);
            ctx.save();
            ctx.translate(point.x, point.y);
            ctx.rotate(tangent);
            ctx.strokeStyle = 'rgba(118,226,255,0.16)';
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            ctx.moveTo(-4, -3);
            ctx.lineTo(2, 0);
            ctx.lineTo(-4, 3);
            ctx.stroke();
            ctx.restore();
        }

        // 远端暗化 + 近端反光
        ctx.fillStyle = 'rgba(1,4,11,0.34)';
        ctx.fillRect(0, 0, geo.W, geo.cy);
        const reflection = ctx.createLinearGradient(0, geo.cy, 0, geo.cy + geo.ry);
        reflection.addColorStop(0, 'rgba(101,247,255,0)');
        reflection.addColorStop(0.65, 'rgba(81,132,255,0.035)');
        reflection.addColorStop(1, 'rgba(255,90,217,0.045)');
        ctx.fillStyle = reflection;
        ctx.fillRect(0, geo.cy - 6, geo.W, geo.ry + 12);

        ctx.restore();

        // 内外护栏霓虹
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const railGradient = ctx.createLinearGradient(0, geo.cy - geo.ry, 0, geo.cy + geo.ry);
        railGradient.addColorStop(0, 'rgba(73,147,255,0.18)');
        railGradient.addColorStop(0.55, 'rgba(101,247,255,0.42)');
        railGradient.addColorStop(1, 'rgba(255,90,217,0.42)');
        ctx.strokeStyle = railGradient;
        ctx.lineWidth = 1.6;
        ctx.shadowColor = '#55dfff';
        ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.ellipse(geo.cx, geo.cy, geo.rx, geo.ry, 0, 0, TAU);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255,90,217,0.36)';
        ctx.shadowColor = '#ff5ad9';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.ellipse(geo.cx, geo.cy, geo.innerRx, geo.innerRy, 0, 0, TAU);
        ctx.stroke();
        ctx.restore();

        // 护栏灯珠
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (let world = 0; world < trackLength; world += 32) {
            const theta = this._worldTheta(world, playerPos, trackLength);
            const point = this._lanePoint(theta, 1.015);
            const front = Math.sin(theta) > 0;
            ctx.globalAlpha = front ? 0.56 : 0.2;
            ctx.fillStyle = front ? '#9ffaff' : '#578dff';
            ctx.beginPath();
            ctx.arc(point.x, point.y, 1.1, 0, TAU);
            ctx.fill();
        }
        ctx.restore();
    }

    _drawChaseLink(state) {
        if (state.gap === undefined || state.gap > 80) {
            return;
        }
        const ctx = this.ctx;
        const trackLength = state.trackLength || TRACK_LENGTH;
        const playerPos = state.visualPlayerPos;
        const rivalPos = state.visualRivalPos;
        const playerPoint = this._lanePoint(Math.PI / 2, 0.5);
        const rivalTheta = this._worldTheta(rivalPos, playerPos, trackLength);
        const rivalPoint = this._lanePoint(rivalTheta, 0.5);
        const midX = (playerPoint.x + rivalPoint.x) / 2;
        const midY = (playerPoint.y + rivalPoint.y) / 2 - 4;
        const danger = state.gap < 24;
        const color = danger ? '#ff5d6c' : '#ffd479';
        const alpha = 0.42 + Math.sin(this.time * 6) * 0.12;

        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = color;
        ctx.lineWidth = 1;
        ctx.setLineDash([2, 5]);
        ctx.beginPath();
        ctx.moveTo(playerPoint.x, playerPoint.y - 34);
        ctx.lineTo(rivalPoint.x, rivalPoint.y - 34);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = 'rgba(6,10,18,0.72)';
        ctx.strokeStyle = color;
        ctx.lineWidth = 0.8;
        const label = Math.round(state.gap) + ' M';
        ctx.font = '600 9px ui-monospace, "SF Mono", Menlo, monospace';
        const width = ctx.measureText(label).width + 14;
        ctx.fillRect(midX - width / 2, midY - 16, width, 15);
        ctx.strokeRect(midX - width / 2 + 0.5, midY - 15.5, width - 1, 14);
        ctx.fillStyle = color;
        ctx.textAlign = 'center';
        ctx.fillText(label, midX, midY - 5);
        ctx.restore();
    }

    _drawSpeedLines(state, playerPoint, intensity) {
        if (intensity < 0.2) {
            return;
        }
        const ctx = this.ctx;
        const W = this.W;
        const H = this.H;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.06 + intensity * 0.1;
        ctx.strokeStyle = state.playerColor;
        ctx.lineWidth = 0.8;
        const count = 12 + Math.round(intensity * 16);
        for (let i = 0; i < count; i += 1) {
            const y = (i / count) * H + Math.sin(this.time * 8 + i * 4.7) * 14;
            const x = ((this.time * (180 + i * 23) + i * 97) % (W + 300)) - 150;
            const length = 20 + (i % 5) * 13 + intensity * 40;
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.lineTo(x + length, y - 1.2);
            ctx.stroke();
        }
        // 玩家周围的切线速度弧
        ctx.globalAlpha = intensity * 0.22;
        ctx.lineWidth = 1.2;
        for (let i = 0; i < 5; i += 1) {
            const radius = 40 + i * 20 + Math.sin(this.time * 5 + i) * 5;
            ctx.beginPath();
            ctx.arc(playerPoint.x, playerPoint.y - 18, radius, Math.PI * 1.06, Math.PI * 1.34);
            ctx.stroke();
        }
        ctx.restore();
    }

    _drawRain(dt, intensity) {
        const ctx = this.ctx;
        const W = this.W;
        const H = this.H;
        const speedBoost = 1 + intensity * 0.8;
        ctx.save();
        ctx.lineWidth = 0.7;
        this.rain.forEach((drop) => {
            if (dt > 0) {
                drop.y += drop.speed * dt * speedBoost;
                drop.x += (38 + intensity * 28) * dt * speedBoost;
                if (drop.y > H + 30) {
                    drop.y = -30;
                    drop.x = Math.random() * W;
                }
                if (drop.x > W + 30) {
                    drop.x = -20;
                }
            }
            ctx.strokeStyle = 'rgba(150,205,255,' + drop.alpha * (0.55 + intensity * 0.45) + ')';
            ctx.beginPath();
            ctx.moveTo(drop.x, drop.y);
            ctx.lineTo(drop.x - drop.length * 0.22, drop.y + drop.length);
            ctx.stroke();
        });
        ctx.restore();
    }

    _drawShockwaves(dt) {
        const ctx = this.ctx;
        for (let i = this.shockwaves.length - 1; i >= 0; i -= 1) {
            if (!this.shockwaves[i].update(dt)) {
                this.shockwaves.splice(i, 1);
                continue;
            }
            this.shockwaves[i].draw(ctx);
        }
    }

    _drawScreenFx(state, intensity) {
        const ctx = this.ctx;
        const W = this.W;
        const H = this.H;

        if (intensity > 0.05) {
            const edge = ctx.createRadialGradient(W / 2, H * 0.52, Math.min(W, H) * 0.20, W / 2, H * 0.52, Math.max(W, H) * 0.72);
            edge.addColorStop(0, 'rgba(0,0,0,0)');
            edge.addColorStop(0.72, 'rgba(20,68,130,0.02)');
            edge.addColorStop(1, 'rgba(45,121,255,' + (0.055 + intensity * 0.06) + ')');
            ctx.fillStyle = edge;
            ctx.fillRect(0, 0, W, H);
        }

        if (state.gap !== undefined && state.gap < 20 && state.phase === 'playing') {
            const danger = 1 - state.gap / 20;
            const red = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.25, W / 2, H / 2, Math.max(W, H) * 0.68);
            red.addColorStop(0, 'rgba(255,20,50,0)');
            red.addColorStop(1, 'rgba(255,20,50,' + (0.08 + danger * 0.1) + ')');
            ctx.fillStyle = red;
            ctx.fillRect(0, 0, W, H);
        }

        if (this.flash > 0.002) {
            ctx.save();
            ctx.globalCompositeOperation = 'lighter';
            ctx.fillStyle = 'rgba(178,240,255,' + this.flash * 0.32 + ')';
            ctx.fillRect(0, 0, W, H);
            ctx.restore();
            this.flash *= 0.88;
        }
    }

    triggerImpact(color) {
        this.pendingImpact = color || '#bdf7ff';
    }
}
