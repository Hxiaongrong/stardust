/**
 * 主菜单动态霓虹背景：星环、天际线、雨幕与全息光轨。
 */

import { TAU } from './core.js';
import { SeededRandom } from './random.js';

export class MenuScene {
    constructor(canvas) {
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d');
        this.W = 0;
        this.H = 0;
        this.dpr = 1;
        this.time = 0;
        this.running = false;
        this.frameId = 0;
        this.lastFrame = 0;
        this.pointerX = 0;
        this.pointerY = 0;
        this.stars = [];
        this.buildings = [];
        this.rain = [];
        this.dust = [];
        this._bindEvents();
        this.resize();
    }

    _bindEvents() {
        this._resizeHandler = this.resize.bind(this);
        this._pointerHandler = this._onPointerMove.bind(this);
        window.addEventListener('resize', this._resizeHandler);
        window.addEventListener('pointermove', this._pointerHandler, {passive: true});
    }

    _onPointerMove(event) {
        this.pointerX = (event.clientX / this.W - 0.5) * 2;
        this.pointerY = (event.clientY / this.H - 0.5) * 2;
    }

    resize() {
        this.W = window.innerWidth;
        this.H = window.innerHeight;
        this.dpr = Math.min(window.devicePixelRatio || 1, 2);
        this.canvas.width = Math.round(this.W * this.dpr);
        this.canvas.height = Math.round(this.H * this.dpr);
        this.canvas.style.width = this.W + 'px';
        this.canvas.style.height = this.H + 'px';
        this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
        this._build();
    }

    _build() {
        const random = new SeededRandom(0xc0ffee);
        const W = this.W;
        const H = this.H;

        this.stars = [];
        for (let i = 0; i < 150; i += 1) {
            this.stars.push({
                x: random.next() * W,
                y: random.next() * H * 0.62,
                r: random.next() * 1.2 + 0.2,
                a: 0.15 + random.next() * 0.65,
                phase: random.next() * TAU,
                speed: 0.4 + random.next() * 1.6
            });
        }

        this.buildings = [];
        for (let layer = 0; layer < 3; layer += 1) {
            const count = Math.round(W / (layer === 2 ? 44 : 27));
            for (let i = 0; i < count; i += 1) {
                const width = 10 + random.next() * (layer === 2 ? 38 : 24);
                const height = H * (0.08 + random.next() * (0.13 + layer * 0.11));
                const windows = [];
                for (let row = 0; row < Math.floor(height / 14); row += 1) {
                    for (let col = 0; col < Math.floor(width / 9); col += 1) {
                        if (random.next() > 0.74) {
                            windows.push({x: 3 + col * 8, y: 6 + row * 13});
                        }
                    }
                }
                this.buildings.push({
                    layer: layer,
                    x: (i / count) * W * 2.2 + random.next() * 20,
                    w: width,
                    h: height,
                    color: ['#060b18', '#071021', '#040915'][layer],
                    window: layer === 2 ? 'rgba(255,211,122,0.22)' : layer === 1 ? 'rgba(255,90,217,0.18)' : 'rgba(101,247,255,0.18)',
                    windows: windows,
                    beacon: random.next() > 0.8,
                    speed: 0.5 + layer * 0.8
                });
            }
        }

        this.rain = [];
        for (let i = 0; i < 95; i += 1) {
            this.rain.push({
                x: random.next() * W,
                y: random.next() * H,
                len: 5 + random.next() * 16,
                speed: 180 + random.next() * 360,
                alpha: 0.035 + random.next() * 0.12
            });
        }

        this.dust = [];
        for (let i = 0; i < 36; i += 1) {
            this.dust.push({
                x: random.next() * W,
                y: random.next() * H,
                r: 0.4 + random.next() * 1.4,
                vx: (random.next() - 0.5) * 8,
                vy: -2 - random.next() * 9,
                alpha: 0.1 + random.next() * 0.34,
                phase: random.next() * TAU
            });
        }
    }

    start() {
        if (this.running) {
            return;
        }
        this.running = true;
        this.lastFrame = performance.now();
        const loop = (now) => {
            if (!this.running) {
                return;
            }
            const dt = Math.min((now - this.lastFrame) / 1000, 0.05);
            this.lastFrame = now;
            this.time += dt;
            this._draw(dt);
            this.frameId = requestAnimationFrame(loop);
        };
        this.frameId = requestAnimationFrame(loop);
    }

    stop() {
        this.running = false;
        cancelAnimationFrame(this.frameId);
    }

    _draw(dt) {
        const ctx = this.ctx;
        const W = this.W;
        const H = this.H;
        const parallaxX = this.pointerX * 8;
        const parallaxY = this.pointerY * 5;
        const horizon = H * 0.58;

        ctx.clearRect(0, 0, W, H);

        const gradient = ctx.createLinearGradient(0, 0, 0, H);
        gradient.addColorStop(0, '#02040b');
        gradient.addColorStop(0.38, '#050a16');
        gradient.addColorStop(0.72, '#0a1124');
        gradient.addColorStop(1, '#02040a');
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, W, H);

        // 行星与光晕
        const planetX = W * 0.7 + parallaxX;
        const planetY = H * 0.22 + parallaxY;
        const planetR = Math.min(W, H) * 0.16;
        const halo = ctx.createRadialGradient(planetX, planetY, 0, planetX, planetY, planetR * 2.8);
        halo.addColorStop(0, 'rgba(68,105,255,0.15)');
        halo.addColorStop(0.36, 'rgba(100,60,210,0.08)');
        halo.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = halo;
        ctx.fillRect(planetX - planetR * 3, planetY - planetR * 3, planetR * 6, planetR * 6);

        ctx.save();
        ctx.globalAlpha = 0.25;
        ctx.strokeStyle = 'rgba(132,189,255,0.55)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.ellipse(planetX, planetY, planetR * 1.8, planetR * 0.32, -0.3, 0, TAU);
        ctx.stroke();
        ctx.globalAlpha = 0.12;
        ctx.fillStyle = '#5168d8';
        ctx.beginPath();
        ctx.arc(planetX, planetY, planetR * 0.84, 0, TAU);
        ctx.fill();
        ctx.restore();

        // 星星
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        this.stars.forEach((star) => {
            ctx.globalAlpha = star.a * (0.48 + Math.sin(this.time * star.speed + star.phase) * 0.4);
            ctx.fillStyle = star.r > 0.95 ? '#d7f7ff' : '#799be5';
            ctx.beginPath();
            ctx.arc(star.x + parallaxX * 0.3, star.y + parallaxY * 0.3, star.r, 0, TAU);
            ctx.fill();
        });
        ctx.restore();

        // 天际线
        [0, 1, 2].forEach((layer) => {
            const offset = this.time * (1.2 + layer * 1.2) * (layer + 1) * 0.24;
            this.buildings.forEach((building) => {
                if (building.layer !== layer) {
                    return;
                }
                const x = ((building.x - offset) % (W * 2.2) + W * 2.2) % (W * 2.2) - W * 0.6 + parallaxX * (0.2 + layer * 0.2);
                if (x < -70 || x > W + 70) {
                    return;
                }
                const base = horizon + layer * 2;
                const top = base - building.h;
                ctx.fillStyle = building.color;
                ctx.fillRect(x, top, building.w, building.h + 5);
                ctx.fillStyle = building.window;
                building.windows.forEach((window) => {
                    ctx.fillRect(x + window.x, top + window.y, 1.4, 2.4);
                });
                if (building.beacon) {
                    const blink = 0.3 + (Math.sin(this.time * 2.5 + x) * 0.5 + 0.5) * 0.7;
                    ctx.globalAlpha = blink;
                    ctx.fillStyle = layer === 1 ? '#ff5ad9' : '#65f7ff';
                    ctx.beginPath();
                    ctx.arc(x + building.w / 2, top - 8, 1.3, 0, TAU);
                    ctx.fill();
                    ctx.globalAlpha = 1;
                }
            });
        });

        // 中央塔
        const towerX = W * 0.57 + parallaxX;
        const towerTop = H * 0.12;
        ctx.save();
        const towerGradient = ctx.createLinearGradient(0, towerTop, 0, horizon);
        towerGradient.addColorStop(0, 'rgba(12,23,44,0.18)');
        towerGradient.addColorStop(0.72, 'rgba(8,16,32,0.8)');
        towerGradient.addColorStop(1, 'rgba(4,9,18,0.94)');
        ctx.fillStyle = towerGradient;
        ctx.beginPath();
        ctx.moveTo(towerX - 34, horizon + 2);
        ctx.lineTo(towerX - 12, towerTop + 80);
        ctx.lineTo(towerX - 4, towerTop);
        ctx.lineTo(towerX + 4, towerTop);
        ctx.lineTo(towerX + 12, towerTop + 80);
        ctx.lineTo(towerX + 36, horizon + 2);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(101,247,255,0.16)';
        ctx.stroke();
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = 'rgba(101,247,255,0.38)';
        ctx.fillRect(towerX - 0.7, towerTop - 8, 1.4, H * 0.28);
        ctx.restore();

        // 巨型环城高架
        this._drawRing(ctx, W * 0.7 + parallaxX * 1.4, H * 0.53 + parallaxY, Math.min(W * 0.37, H * 0.52), parallaxX);

        // 地面透视网格
        ctx.save();
        ctx.globalAlpha = 0.15;
        ctx.strokeStyle = '#245a91';
        ctx.lineWidth = 0.6;
        for (let i = -14; i <= 14; i += 1) {
            ctx.beginPath();
            ctx.moveTo(W / 2 + i * 22 + parallaxX, horizon);
            ctx.lineTo(W / 2 + i * W * 0.18 + parallaxX, H);
            ctx.stroke();
        }
        for (let i = 1; i <= 8; i += 1) {
            const y = horizon + Math.pow(i / 8, 2.1) * (H - horizon);
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(W, y);
            ctx.stroke();
        }
        ctx.restore();

        // 底部霓虹雾
        const fog = ctx.createRadialGradient(W * 0.62, H * 0.86, 0, W * 0.62, H * 0.86, W * 0.55);
        fog.addColorStop(0, 'rgba(48,102,214,0.09)');
        fog.addColorStop(0.55, 'rgba(158,46,162,0.035)');
        fog.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = fog;
        ctx.fillRect(0, H * 0.58, W, H * 0.42);

        // 漂浮尘埃
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        this.dust.forEach((dust) => {
            dust.x += dust.vx * dt;
            dust.y += dust.vy * dt;
            if (dust.y < -10) {
                dust.y = H + 10;
                dust.x = Math.random() * W;
            }
            if (dust.x < -10) {
                dust.x = W + 10;
            }
            if (dust.x > W + 10) {
                dust.x = -10;
            }
            ctx.globalAlpha = dust.alpha * (0.65 + Math.sin(this.time + dust.phase) * 0.35);
            ctx.fillStyle = '#9bdfff';
            ctx.beginPath();
            ctx.arc(dust.x, dust.y, dust.r, 0, TAU);
            ctx.fill();
        });
        ctx.restore();

        // 雨
        ctx.save();
        ctx.strokeStyle = 'rgba(156,208,255,0.4)';
        ctx.lineWidth = 0.6;
        this.rain.forEach((drop) => {
            drop.y += drop.speed * dt;
            drop.x += 30 * dt;
            if (drop.y > H + 20) {
                drop.y = -20;
                drop.x = Math.random() * W;
            }
            if (drop.x > W + 20) {
                drop.x = -10;
            }
            ctx.globalAlpha = drop.alpha;
            ctx.beginPath();
            ctx.moveTo(drop.x, drop.y);
            ctx.lineTo(drop.x - drop.len * 0.18, drop.y + drop.len);
            ctx.stroke();
        });
        ctx.restore();

        // 扫描扫过的亮带
        const scanY = ((this.time * 46) % (H + 300)) - 150;
        const scan = ctx.createLinearGradient(0, scanY - 60, 0, scanY + 60);
        scan.addColorStop(0, 'rgba(101,247,255,0)');
        scan.addColorStop(0.5, 'rgba(101,247,255,0.024)');
        scan.addColorStop(1, 'rgba(101,247,255,0)');
        ctx.fillStyle = scan;
        ctx.fillRect(0, scanY - 60, W, 120);
    }

    _drawRing(ctx, cx, cy, rx, parallax) {
        const ry = rx * 0.38;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';

        // 外层光晕
        ctx.globalAlpha = 0.11;
        ctx.strokeStyle = '#4f9bff';
        ctx.lineWidth = 28;
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, 0, 0, TAU);
        ctx.stroke();

        // 路面暗带
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 0.72;
        ctx.strokeStyle = '#07101d';
        ctx.lineWidth = 18;
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, 0, 0, TAU);
        ctx.stroke();

        // 内外光轨
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.36;
        ctx.strokeStyle = '#65f7ff';
        ctx.lineWidth = 1;
        ctx.shadowColor = '#65f7ff';
        ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx + 7, ry + 2.7, 0, 0, TAU);
        ctx.stroke();
        ctx.strokeStyle = '#ff5ad9';
        ctx.shadowColor = '#ff5ad9';
        ctx.globalAlpha = 0.28;
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx - 7, ry - 2.7, 0, 0, TAU);
        ctx.stroke();
        ctx.shadowBlur = 0;

        // 流动虚线
        ctx.globalAlpha = 0.34;
        ctx.strokeStyle = '#a4f8ff';
        ctx.lineWidth = 1;
        ctx.setLineDash([8, 38]);
        ctx.lineDashOffset = -this.time * 30;
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, 0, 0, TAU);
        ctx.stroke();
        ctx.setLineDash([]);

        // 两个光点沿环运行
        for (let i = 0; i < 2; i += 1) {
            const theta = this.time * (0.18 + i * 0.05) + i * Math.PI;
            const px = cx + rx * Math.cos(theta);
            const py = cy + ry * Math.sin(theta);
            const color = i === 0 ? '#65f7ff' : '#ff5ad9';
            const glow = ctx.createRadialGradient(px, py, 0, px, py, 26);
            glow.addColorStop(0, i === 0 ? 'rgba(101,247,255,0.7)' : 'rgba(255,90,217,0.65)');
            glow.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = glow;
            ctx.beginPath();
            ctx.arc(px, py, 26, 0, TAU);
            ctx.fill();
            ctx.fillStyle = color;
            ctx.beginPath();
            ctx.arc(px, py, 2.2, 0, TAU);
            ctx.fill();

            // 尾迹弧
            ctx.globalAlpha = 0.26;
            ctx.strokeStyle = color;
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.ellipse(cx, cy, rx, ry, 0, theta - 0.18, theta);
            ctx.stroke();
            ctx.globalAlpha = 1;
        }

        // 内圈全息刻度
        ctx.globalAlpha = 0.1;
        ctx.strokeStyle = '#b6f3ff';
        ctx.lineWidth = 0.6;
        for (let i = 0; i < 36; i += 1) {
            const theta = (i / 36) * TAU + this.time * 0.02;
            const innerX = cx + (rx - 15) * Math.cos(theta);
            const innerY = cy + (ry - 7) * Math.sin(theta);
            const outerX = cx + (rx - 8) * Math.cos(theta);
            const outerY = cy + (ry - 3) * Math.sin(theta);
            ctx.beginPath();
            ctx.moveTo(innerX, innerY);
            ctx.lineTo(outerX, outerY);
            ctx.stroke();
        }
        ctx.restore();
    }
}
