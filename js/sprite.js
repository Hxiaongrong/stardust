/**
 * 赛车精灵的对象模型。
 *
 * 类层次：
 *   SpriteArt                —— 共用材质字段与 Canvas 绘制原语
 *   └ VehicleArt             —— 载具抽象：绘制、标签高度、徽记挂载点
 *      ├ WalkerArt           —— 徒步
 *      ├ HoverboardArt       —— 光影滑板
 *      ├ HoverbikeArt        —— 磁浮摩托
 *      └ InterceptorArt      —— 天穹拦截车 / 流光飞梭
 *   ├ StarCoreArt            —— 流光携带的星尘核心
 *   └ TracerMarkArt          —— 追迹者的锁定徽记
 *   RacerSprite              —— 外观门面：阴影、尾迹、姿态、标签、载具选择
 *
 * 载具只负责自己那套几何体；RacerSprite 通过多态调用 draw()，
 * 不再用 gear 分支堆叠绘制逻辑。
 */

import { TAU, clamp } from './core.js';

export class SpriteArt {
    constructor(options) {
        this.role = options.role;
        this.color = options.color;
        this.accent = options.accent;
        this.phase = options.phase !== undefined ? options.phase : 0;
    }

    _alpha(hex, alpha) {
        if (hex[0] !== '#') {
            return hex;
        }
        const raw = hex.slice(1);
        const full = raw.length === 3
            ? raw.split('').map(function (char) { return char + char; }).join('')
            : raw;
        const r = parseInt(full.slice(0, 2), 16);
        const g = parseInt(full.slice(2, 4), 16);
        const b = parseInt(full.slice(4, 6), 16);
        return 'rgba(' + r + ',' + g + ',' + b + ',' + alpha + ')';
    }

    _shape(ctx, points, fill, stroke, lineWidth) {
        ctx.beginPath();
        points.forEach((point, index) => {
            if (index === 0) {
                ctx.moveTo(point[0], point[1]);
            }
            else {
                ctx.lineTo(point[0], point[1]);
            }
        });
        ctx.closePath();
        if (fill) {
            ctx.fillStyle = fill;
            ctx.fill();
        }
        if (stroke) {
            // 先压一层深色墨线，让相邻色块之间保持清晰的分界
            ctx.lineJoin = 'round';
            ctx.strokeStyle = 'rgba(3, 8, 15, 0.72)';
            ctx.lineWidth = (lineWidth || 1) + 1.5;
            ctx.stroke();
            ctx.strokeStyle = stroke;
            ctx.lineWidth = lineWidth || 1;
            ctx.stroke();
        }
    }

    _glowLine(ctx, points, color, width, alpha) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = alpha === undefined ? 0.8 : alpha;
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        points.forEach((point, index) => {
            if (index === 0) {
                ctx.moveTo(point[0], point[1]);
            }
            else {
                ctx.lineTo(point[0], point[1]);
            }
        });
        ctx.stroke();
        ctx.restore();
    }

    // 沿法线方向渐宽的肢体，比等宽线条更接近真实的四肢轮廓

    _taper(ctx, from, to, widthFrom, widthTo, fill, edge) {
        const dx = to[0] - from[0];
        const dy = to[1] - from[1];
        const length = Math.hypot(dx, dy) || 1;
        const nx = -dy / length;
        const ny = dx / length;
        const halfA = widthFrom / 2;
        const halfB = widthTo / 2;
        this._shape(ctx, [
            [from[0] + nx * halfA, from[1] + ny * halfA],
            [to[0] + nx * halfB, to[1] + ny * halfB],
            [to[0] - nx * halfB, to[1] - ny * halfB],
            [from[0] - nx * halfA, from[1] - ny * halfA]
        ], fill, edge, 0.5);
        [[from, halfA], [to, halfB]].forEach((joint) => {
            ctx.beginPath();
            ctx.arc(joint[0][0], joint[0][1], joint[1], 0, TAU);
            ctx.fillStyle = fill;
            ctx.fill();
            if (edge) {
                ctx.strokeStyle = edge;
                ctx.lineWidth = 0.5;
                ctx.stroke();
            }
        });
    }

    _curveShape(ctx, path, fill, stroke, lineWidth) {
        ctx.beginPath();
        path();
        ctx.closePath();
        if (fill) {
            ctx.fillStyle = fill;
            ctx.fill();
        }
        if (stroke) {
            ctx.strokeStyle = 'rgba(3, 8, 15, 0.72)';
            ctx.lineWidth = (lineWidth || 1) + 1.5;
            ctx.stroke();
            ctx.strokeStyle = stroke;
            ctx.lineWidth = lineWidth || 1;
            ctx.stroke();
        }
    }

    _thruster(ctx, x, y, width, height, inner, outer) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const flame = ctx.createLinearGradient(x, y, x - width, y);
        flame.addColorStop(0, this._alpha(inner, 0.95));
        flame.addColorStop(0.3, this._alpha(outer, 0.58));
        flame.addColorStop(1, this._alpha(outer, 0));
        ctx.fillStyle = flame;
        ctx.beginPath();
        ctx.moveTo(x, y - height * 0.55);
        ctx.quadraticCurveTo(x - width * 0.42, y - height * 0.95, x - width, y);
        ctx.quadraticCurveTo(x - width * 0.42, y + height * 0.95, x, y + height * 0.55);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = this._alpha(inner, 0.92);
        ctx.beginPath();
        ctx.ellipse(x, y, Math.max(1.5, height * 0.7), Math.max(1, height * 0.38), 0, 0, TAU);
        ctx.fill();
        ctx.restore();
    }

    _helmet(ctx, x, y, radius, visor) {
        ctx.save();

        // 追迹者的头盔脊线
        if (this.role !== 'runner') {
            this._shape(ctx, [
                [x - radius * 0.4, y - radius * 0.86],
                [x + radius * 0.1, y - radius * 1.5],
                [x + radius * 0.45, y - radius * 0.9]
            ], '#31506d', this._alpha(this.accent, 0.65), 0.5);
        }

        // 壳体：左上受光，右下入影
        const shell = ctx.createRadialGradient(
            x - radius * 0.35, y - radius * 0.4, radius * 0.12,
            x, y, radius * 1.15
        );
        shell.addColorStop(0, '#90b6d4');
        shell.addColorStop(0.45, '#47698a');
        shell.addColorStop(1, '#132538');
        ctx.fillStyle = shell;
        ctx.strokeStyle = this._alpha(this.color, 0.55);
        ctx.lineWidth = 0.7;
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, TAU);
        ctx.fill();
        ctx.stroke();

        // 耳部信号舱
        ctx.fillStyle = '#101f2e';
        ctx.beginPath();
        ctx.arc(x - radius * 0.66, y + radius * 0.08, radius * 0.32, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = this._alpha(this.accent, 0.5);
        ctx.lineWidth = 0.5;
        ctx.stroke();

        // 面罩：横向窄带，避免看起来像一只大眼睛
        const visorFill = ctx.createLinearGradient(x, y - radius * 0.5, x + radius, y + radius * 0.3);
        visorFill.addColorStop(0, 'rgba(255,255,255,0.78)');
        visorFill.addColorStop(0.4, visor);
        visorFill.addColorStop(1, this._alpha(this.accent, 0.72));
        ctx.fillStyle = visorFill;
        ctx.beginPath();
        ctx.moveTo(x - radius * 0.12, y - radius * 0.3);
        ctx.lineTo(x + radius * 0.72, y - radius * 0.36);
        ctx.quadraticCurveTo(x + radius * 0.96, y + radius * 0.02, x + radius * 0.66, y + radius * 0.2);
        ctx.lineTo(x - radius * 0.06, y + radius * 0.16);
        ctx.quadraticCurveTo(x - radius * 0.26, y - radius * 0.06, x - radius * 0.12, y - radius * 0.3);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.7)';
        ctx.fillRect(x + radius * 0.12, y - radius * 0.22, radius * 0.42, 0.6);

        // 下颌护甲
        this._shape(ctx, [
            [x - radius * 0.16, y + radius * 0.3],
            [x + radius * 0.7, y + radius * 0.24],
            [x + radius * 0.34, y + radius * 0.78],
            [x - radius * 0.5, y + radius * 0.52]
        ], '#182b3d', this._alpha(this.color, 0.45), 0.5);

        // 顶部高光
        ctx.strokeStyle = 'rgba(210,240,255,0.45)';
        ctx.lineWidth = 0.6;
        ctx.beginPath();
        ctx.arc(x, y, radius * 0.78, Math.PI * 1.1, Math.PI * 1.55);
        ctx.stroke();
        ctx.restore();
    }
}

/** 载具基类：所有档位共享标签与徽记挂载点的接口。 */
export class VehicleArt extends SpriteArt {
    get labelOffset() {
        return 60;
    }

    get emblemMount() {
        return { x: 0, y: -30 };
    }

    draw(ctx, time) {
        throw new Error('VehicleArt.draw() must be implemented by a subclass.');
    }
}

export class WalkerArt extends VehicleArt {
    get labelOffset() {
        return 64;
    }

    get emblemMount() {
        return { x: -11, y: -33 };
    }

    draw(ctx, time) {
        const stride = Math.sin(time * 13 + this.phase);
        const isRunner = this.role === 'runner';
        const edge = this._alpha(this.color, 0.3);
        const bootColor = '#132437';
        const suitDark = '#2b4c68';
        const suitLight = '#4f7a9a';

        // 后臂
        this._taper(ctx, [-3, -36], [-10, -31], 4.2, 3.2, suitDark, this._alpha(this.accent, 0.3));
        this._taper(ctx, [-10, -31], [-12, -25], 3.2, 2.4, suitDark, this._alpha(this.accent, 0.3));

        // 风衣后摆
        this._curveShape(ctx, () => {
            ctx.moveTo(-5, -26);
            ctx.quadraticCurveTo(-12, -24, -17 - stride * 2.2, -13);
            ctx.quadraticCurveTo(-14, -8, -10, -13);
            ctx.quadraticCurveTo(-8, -19, -2, -22);
        }, '#1f3b57', this._alpha(this.accent, 0.36), 0.6);
        this._curveShape(ctx, () => {
            ctx.moveTo(-4, -24);
            ctx.quadraticCurveTo(-9, -21, -13 - stride * 2, -12);
            ctx.quadraticCurveTo(-11, -10, -8, -13);
            ctx.quadraticCurveTo(-6, -18, -1, -21);
        }, '#132539', this._alpha(this.accent, 0.2), 0.5);

        // 后腿
        const rearKnee = [-6.2 - stride * 1.0, -13];
        const rearAnkle = [-9.4 - stride * 3.0, -3];
        this._taper(ctx, [-2, -22], rearKnee, 6.6, 5, '#2e5070', edge);
        this._taper(ctx, rearKnee, rearAnkle, 5, 3.9, '#274763', edge);
        ctx.save();
        ctx.fillStyle = '#1c3247';
        ctx.beginPath();
        ctx.ellipse(rearKnee[0], rearKnee[1], 2.6, 2.9, 0, 0, TAU);
        ctx.fill();
        ctx.restore();
        this._shape(ctx, [
            [rearAnkle[0] - 2.6, rearAnkle[1] - 3.2],
            [rearAnkle[0] + 3, rearAnkle[1] - 3.2],
            [rearAnkle[0] + 5.4, 0.2], [rearAnkle[0] - 4.4, 1.2]
        ], bootColor, this._alpha(this.accent, 0.55), 0.6);

        // 躯干：曲线夹克
        const torso = ctx.createLinearGradient(-8, -40, 10, -20);
        torso.addColorStop(0, '#628cab');
        torso.addColorStop(0.42, '#355771');
        torso.addColorStop(1, '#172b3e');
        this._curveShape(ctx, () => {
            ctx.moveTo(-8, -38.4);
            ctx.quadraticCurveTo(1, -41.4, 9.4, -38.2);
            ctx.quadraticCurveTo(12, -33, 9.8, -26.6);
            ctx.quadraticCurveTo(8.6, -21.6, 6, -20.8);
            ctx.lineTo(-4, -20.8);
            ctx.quadraticCurveTo(-7.6, -24, -8.8, -29);
            ctx.quadraticCurveTo(-9.6, -34, -8, -38.4);
        }, torso, edge, 0.7);

        // 前腿
        const frontKnee = [7.2 + stride * 1.1, -13];
        const frontAnkle = [10.8 + stride * 3.2, -3];
        this._taper(ctx, [3, -22], frontKnee, 7, 5.2, '#3f6a8c', this._alpha(this.color, 0.4));
        this._taper(ctx, frontKnee, frontAnkle, 5.2, 4.1, '#38607f', this._alpha(this.color, 0.4));
        ctx.save();
        ctx.fillStyle = '#325672';
        ctx.beginPath();
        ctx.ellipse(frontKnee[0], frontKnee[1], 2.8, 3.1, 0, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = this._alpha(this.color, 0.55);
        ctx.lineWidth = 0.5;
        ctx.stroke();
        ctx.restore();
        this._shape(ctx, [
            [frontAnkle[0] - 2.8, frontAnkle[1] - 3.6],
            [frontAnkle[0] + 3.6, frontAnkle[1] - 3.6],
            [frontAnkle[0] + 6.2, 0.2], [frontAnkle[0] - 4.8, 1.2]
        ], bootColor, this._alpha(this.color, 0.62), 0.6);
        this._glowLine(ctx, [
            [frontAnkle[0] - 4, -0.6], [frontAnkle[0] + 5, -0.8]
        ], this.accent, 0.8, 0.55);

        // 胸甲、拉链与腰带
        this._curveShape(ctx, () => {
            ctx.moveTo(-1, -36.4);
            ctx.quadraticCurveTo(5, -36.8, 7.6, -33.4);
            ctx.lineTo(6.4, -26);
            ctx.quadraticCurveTo(2, -25, -0.6, -27.6);
            ctx.closePath();
        }, this._alpha(this.color, 0.34), this._alpha(this.color, 0.6), 0.5);
        this._glowLine(ctx, [[0.5, -35.4], [5, -34.2]], this.color, 0.9, 0.6);
        this._glowLine(ctx, [[2, -36], [-3, -23]], this.accent, 0.7, 0.42);
        this._shape(ctx, [
            [-6.5, -24.4], [7.5, -23.4], [7.2, -20.6], [-5.6, -20.8]
        ], '#1b3247', this._alpha(this.accent, 0.5), 0.5);
        this._glowLine(ctx, [[-5.6, -22.6], [6.6, -21.9]], this.accent, 0.8, 0.45);
        ctx.save();
        ctx.fillStyle = this._alpha(this.color, 0.85);
        ctx.beginPath();
        ctx.arc(6.4, -22.1, 1.2, 0, TAU);
        ctx.fill();
        ctx.restore();

        // 前臂
        this._taper(ctx, [5.5, -36.5], [11 + stride * 1.3, -31.5], 4.4, 3.4, suitLight, this._alpha(this.color, 0.4));
        this._taper(ctx, [11 + stride * 1.3, -31.5], [14.5 + stride * 2, -25.5], 3.4, 2.5, suitLight, this._alpha(this.color, 0.4));

        // 流光：兜帽与飘带；追迹者：肩甲与披风
        if (isRunner) {
            this._curveShape(ctx, () => {
                ctx.moveTo(-4, -50);
                ctx.quadraticCurveTo(2, -54, 9, -49);
                ctx.quadraticCurveTo(10.5, -42, 3, -44);
                ctx.quadraticCurveTo(-3, -43, -4, -50);
            }, '#2d4f6e', this._alpha(this.accent, 0.62), 0.6);
            this._curveShape(ctx, () => {
                ctx.moveTo(2, -41.5);
                ctx.quadraticCurveTo(-5, -37.5, -13, -41);
                ctx.quadraticCurveTo(-19, -42, -22, -38);
                ctx.quadraticCurveTo(-15, -36, -8, -38);
                ctx.quadraticCurveTo(-2, -39, 2, -40);
            }, this._alpha(this.accent, 0.34), this._alpha(this.accent, 0.6), 0.5);
            this._glowLine(ctx, [[1, -40.6], [-10, -38.6]], this.accent, 1, 0.62);
        }
        else {
            this._curveShape(ctx, () => {
                ctx.moveTo(-4, -35);
                ctx.quadraticCurveTo(-11, -33, -15, -24);
                ctx.quadraticCurveTo(-16, -20, -12, -19);
                ctx.quadraticCurveTo(-7, -23, -4, -28);
            }, this._alpha(this.color, 0.22), this._alpha(this.color, 0.42), 0.5);
            this._shape(ctx, [
                [-8, -40], [-2, -42.2], [8, -39.6], [10.2, -35],
                [-1, -33.8], [-8.2, -36]
            ], '#436d8e', this._alpha(this.accent, 0.68), 0.6);
            this._glowLine(ctx, [[-5, -39.6], [5, -38.8]], this.color, 1, 0.6);
        }

        // 颈部护甲
        this._shape(ctx, [
            [-2, -42.4], [5.4, -42.2], [6.2, -38.4], [-1.4, -38.6]
        ], '#263f57', this._alpha(this.color, 0.5), 0.5);

        this._helmet(ctx, 2, -46.2, 6, this._alpha(this.color, 0.95));
    }
}

export class HoverboardArt extends VehicleArt {
    get labelOffset() {
        return 66;
    }

    get emblemMount() {
        return { x: 16, y: -27 };
    }

    draw(ctx, time) {
        const hover = Math.sin(time * 8 + this.phase) * 1.5;
        const isRunner = this.role === 'runner';
        const edge = this._alpha(this.color, 0.5);
        const suit = '#37607f';
        const suitDark = '#284963';
        ctx.save();
        ctx.translate(0, hover);

        // 悬浮托举光
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const lift = ctx.createRadialGradient(0, 7, 0, 0, 7, 36);
        lift.addColorStop(0, this._alpha(this.color, 0.2));
        lift.addColorStop(1, this._alpha(this.color, 0));
        ctx.fillStyle = lift;
        ctx.beginPath();
        ctx.ellipse(0, 7, 36, 8, 0, 0, TAU);
        ctx.fill();
        ctx.restore();

        this._thruster(ctx, -30, 1, 26, 7, '#fffdf2', this.color);

        // 板身
        const deck = ctx.createLinearGradient(0, -8, 0, 8);
        deck.addColorStop(0, '#527a9a');
        deck.addColorStop(0.4, '#24405a');
        deck.addColorStop(1, '#0e1b29');
        this._shape(ctx, [
            [-30, -1], [-22, -6.5], [10, -7.5], [27, -3.5],
            [30, 0.5], [18, 5], [-18, 5.5], [-28, 2.5]
        ], deck, edge, 1);
        this._shape(ctx, [
            [-22, -5.6], [-13, -7.4], [12, -7.4], [24, -3.8],
            [10, -2.6], [-14, -2.6]
        ], 'rgba(150, 195, 230, 0.16)', this._alpha(this.color, 0.32), 0.5);
        this._glowLine(ctx, [[-24, 1.6], [22, 0.6]], this.color, 1, 0.85);
        this._glowLine(ctx, [[-20, 4.2], [16, 3.8]], this.accent, 0.8, 0.45);

        // 前后稳定鳍
        this._shape(ctx, [
            [-27, -3], [-38, -11], [-33, -1], [-26, 2.5]
        ], '#2b4a66', this._alpha(this.accent, 0.7), 0.6);
        this._shape(ctx, [
            [18, -4], [29, -12], [27, -2.5], [21, 1.5]
        ], '#2b4a66', this._alpha(this.accent, 0.55), 0.6);

        // 后腿（更暗，位于躯干之后）
        this._taper(ctx, [-1, -22], [-5, -14.5], 6, 4.6, suitDark, this._alpha(this.accent, 0.35));
        this._taper(ctx, [-5, -14.5], [-8.5, -6.5], 4.6, 3.6, suitDark, this._alpha(this.accent, 0.35));
        this._shape(ctx, [
            [-11.5, -8.5], [-6.4, -8.5], [-5, -5], [-12, -5]
        ], '#132437', this._alpha(this.accent, 0.5), 0.5);

        // 前腿
        this._taper(ctx, [1, -22], [7, -15], 6.4, 4.8, suit, this._alpha(this.color, 0.42));
        this._taper(ctx, [7, -15], [10.5, -6.5], 4.8, 3.8, suit, this._alpha(this.color, 0.42));
        this._shape(ctx, [
            [7.4, -8.5], [12.6, -8.5], [14.4, -5], [6.6, -5]
        ], '#132437', this._alpha(this.color, 0.6), 0.5);

        // 躯干：前倾冲刺姿态
        const rider = ctx.createLinearGradient(-4, -38, 12, -22);
        rider.addColorStop(0, '#5d87a8');
        rider.addColorStop(0.5, '#31526e');
        rider.addColorStop(1, '#172b3e');
        this._curveShape(ctx, () => {
            ctx.moveTo(-3, -23);
            ctx.quadraticCurveTo(-3.6, -30, 1.4, -34.6);
            ctx.quadraticCurveTo(6, -38, 11, -35.2);
            ctx.quadraticCurveTo(13, -31, 10.4, -26.6);
            ctx.quadraticCurveTo(7, -23, 3, -22);
        }, rider, this._alpha(this.color, 0.5), 0.7);
        this._shape(ctx, [
            [5.4, -35.6], [10.4, -33.6], [10, -28.6], [5.2, -29.4]
        ], this._alpha(this.color, 0.32), this._alpha(this.color, 0.55), 0.5);
        this._glowLine(ctx, [[7, -33.4], [9.4, -30.6]], this.color, 0.8, 0.55);

        // 手臂：前手扶板沿，后手平衡
        this._taper(ctx, [9.2, -34.4], [15.5, -30.2], 4.2, 3.2, '#4a7796', this._alpha(this.color, 0.4));
        this._taper(ctx, [15.5, -30.2], [20.5, -26], 3.2, 2.6, '#4a7796', this._alpha(this.color, 0.4));
        this._taper(ctx, [2.6, -33.4], [7.4, -28.4], 4, 3, suitDark, this._alpha(this.accent, 0.35));
        this._taper(ctx, [7.4, -28.4], [12.4, -24.6], 3, 2.4, suitDark, this._alpha(this.accent, 0.35));

        if (isRunner) {
            this._curveShape(ctx, () => {
                ctx.moveTo(6, -38.4);
                ctx.quadraticCurveTo(-2, -35.6, -10, -39);
                ctx.quadraticCurveTo(-16, -40, -20, -36.6);
                ctx.quadraticCurveTo(-13, -35, -6, -36.6);
                ctx.quadraticCurveTo(1, -37, 6, -37.4);
            }, this._alpha(this.accent, 0.34), this._alpha(this.accent, 0.6), 0.5);
            this._glowLine(ctx, [[5, -37.6], [-8, -36.6]], this.accent, 0.9, 0.6);
        }
        else {
            this._shape(ctx, [
                [2.4, -36.6], [9.4, -38.6], [13, -34.6], [7.4, -32.8], [2, -33.8]
            ], '#456f8f', this._alpha(this.accent, 0.62), 0.6);
        }

        this._helmet(ctx, 9.6, -41.4, 5.7, this._alpha(this.color, 0.95));
        ctx.restore();
    }
}

export class HoverbikeArt extends VehicleArt {
    get labelOffset() {
        return 62;
    }

    get emblemMount() {
        return { x: 20, y: -23 };
    }

    draw(ctx, time) {
        const hover = Math.sin(time * 10 + this.phase) * 1.2;
        const isRunner = this.role === 'runner';
        const edge = this._alpha(this.color, 0.55);
        const suit = '#37607f';
        const suitDark = '#294a65';
        ctx.save();
        ctx.translate(0, hover);

        // 底部悬浮光与推进器
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const lift = ctx.createRadialGradient(0, 5, 0, 0, 5, 48);
        lift.addColorStop(0, this._alpha(this.color, 0.2));
        lift.addColorStop(1, this._alpha(this.color, 0));
        ctx.fillStyle = lift;
        ctx.beginPath();
        ctx.ellipse(0, 5, 48, 10, 0, 0, TAU);
        ctx.fill();
        ctx.restore();
        this._thruster(ctx, -35, 0, 30, 9, '#fff9e8', this.color);

        // 尾鳍
        this._shape(ctx, [
            [-27, -12], [-42, -24], [-35, -8], [-24, -4]
        ], '#2b4a66', this._alpha(this.accent, 0.66), 0.6);

        // 主车体
        const body = ctx.createLinearGradient(-12, -22, 20, 6);
        body.addColorStop(0, '#5a83a3');
        body.addColorStop(0.35, '#2a4761');
        body.addColorStop(1, '#0e1b29');
        this._shape(ctx, [
            [-36, -2], [-30, -12], [-14, -18], [8, -18],
            [26, -14], [40, -10], [43, -5], [32, 2],
            [10, 4], [-22, 4], [-34, 2]
        ], body, edge, 1.1);

        // 油箱与座垫
        this._shape(ctx, [
            [-16, -16], [-8, -22], [6, -23], [16, -18], [8, -14], [-8, -14]
        ], 'rgba(150, 195, 230, 0.18)', this._alpha(this.color, 0.42), 0.6);
        this._shape(ctx, [
            [-26, -14], [-8, -16], [-5, -12], [-22, -10.5]
        ], '#1a2f43', this._alpha(this.accent, 0.4), 0.5);

        // 风挡
        const glass = ctx.createLinearGradient(16, -28, 32, -12);
        glass.addColorStop(0, 'rgba(225, 250, 255, 0.62)');
        glass.addColorStop(0.5, this._alpha(this.color, 0.34));
        glass.addColorStop(1, this._alpha(this.accent, 0.08));
        this._shape(ctx, [
            [17, -16], [24, -26], [31, -17], [25, -11]
        ], glass, this._alpha(this.color, 0.6), 0.6);

        // 车头灯与侧线
        this._glowLine(ctx, [[27, -10], [40, -8]], '#f4ffff', 1.3, 0.9);
        this._glowLine(ctx, [[-10, -4], [26, -3.6]], this.color, 0.9, 0.7);
        this._glowLine(ctx, [[-30, 1], [6, 2]], this.accent, 0.7, 0.4);

        // 后腿
        this._taper(ctx, [-2, -17], [5, -13], 6, 4.6, suitDark, this._alpha(this.accent, 0.35));
        this._taper(ctx, [5, -13], [10, -5.5], 4.6, 3.6, suitDark, this._alpha(this.accent, 0.35));
        this._shape(ctx, [
            [7.4, -7.5], [13, -7.5], [14.6, -3.6], [6.6, -3.6]
        ], '#132437', this._alpha(this.accent, 0.5), 0.5);

        // 前腿
        this._taper(ctx, [2, -17], [10, -13.4], 6.2, 4.8, suit, this._alpha(this.color, 0.42));
        this._taper(ctx, [10, -13.4], [15, -6], 4.8, 3.8, suit, this._alpha(this.color, 0.42));
        this._shape(ctx, [
            [12.4, -8], [18, -8], [19.4, -4], [11.6, -4]
        ], '#132437', this._alpha(this.color, 0.6), 0.5);

        // 躯干：前倾握把
        const rider = ctx.createLinearGradient(-4, -36, 14, -16);
        rider.addColorStop(0, '#5d87a8');
        rider.addColorStop(0.5, '#31526e');
        rider.addColorStop(1, '#172b3e');
        this._curveShape(ctx, () => {
            ctx.moveTo(-1, -17);
            ctx.quadraticCurveTo(-2.6, -26, 2.4, -31.6);
            ctx.quadraticCurveTo(7, -36, 12, -32.6);
            ctx.quadraticCurveTo(13.6, -28, 10.6, -23);
            ctx.quadraticCurveTo(7, -19, 3, -17);
        }, rider, this._alpha(this.color, 0.5), 0.7);
        this._shape(ctx, [
            [6, -33], [11, -31], [10.6, -26], [5.8, -27]
        ], this._alpha(this.color, 0.3), this._alpha(this.color, 0.55), 0.5);
        this._glowLine(ctx, [[7.4, -30.6], [9.8, -28.4]], this.color, 0.8, 0.55);

        // 手臂：伸向车把
        this._taper(ctx, [10, -32], [17, -28], 4.2, 3.2, '#4a7796', this._alpha(this.color, 0.4));
        this._taper(ctx, [17, -28], [23, -24.4], 3.2, 2.6, '#4a7796', this._alpha(this.color, 0.4));
        this._taper(ctx, [3.4, -31], [9.4, -27], 4, 3, suitDark, this._alpha(this.accent, 0.35));
        this._taper(ctx, [9.4, -27], [16, -23.6], 3, 2.4, suitDark, this._alpha(this.accent, 0.35));

        if (isRunner) {
            this._curveShape(ctx, () => {
                ctx.moveTo(7, -36);
                ctx.quadraticCurveTo(-2, -33.6, -11, -37);
                ctx.quadraticCurveTo(-18, -38, -23, -34.6);
                ctx.quadraticCurveTo(-15, -33, -7, -34.6);
                ctx.quadraticCurveTo(1, -35, 7, -35);
            }, this._alpha(this.accent, 0.34), this._alpha(this.accent, 0.6), 0.5);
            this._glowLine(ctx, [[6, -35.2], [-9, -34.4]], this.accent, 0.9, 0.6);
        }
        else {
            this._shape(ctx, [
                [2.6, -32.4], [10, -34.6], [13.4, -30.6], [7.6, -28.8], [2, -30]
            ], '#456f8f', this._alpha(this.accent, 0.62), 0.6);
        }

        this._helmet(ctx, 11, -38.6, 5.6, this._alpha(this.color, 0.95));
        ctx.restore();
    }
}

export class InterceptorArt extends VehicleArt {
    get labelOffset() {
        return 58;
    }

    get emblemMount() {
        return { x: 2, y: -32 };
    }

    draw(ctx, time) {
        const hover = Math.sin(time * 12 + this.phase) * 0.9;
        const isRunner = this.role === 'runner';
        ctx.save();
        ctx.translate(0, hover);

        // 车底悬浮光毯
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const lift = ctx.createRadialGradient(0, 7, 0, 0, 7, 66);
        lift.addColorStop(0, this._alpha(this.color, 0.18));
        lift.addColorStop(0.42, this._alpha(this.color, 0.06));
        lift.addColorStop(1, this._alpha(this.color, 0));
        ctx.fillStyle = lift;
        ctx.beginPath();
        ctx.ellipse(0, 8, 68, 13, 0, 0, TAU);
        ctx.fill();
        ctx.restore();

        // 主推进器与两侧微推进
        this._thruster(ctx, -48, -2, 42, 13, '#fff9e4', this.color);
        this._thruster(ctx, -44, 5, 25, 5, '#ffffff', this.accent);

        // 尾部双翼
        if (isRunner) {
            this._shape(ctx, [
                [-35, -15], [-52, -29], [-43, -13], [-31, -12]
            ], this._alpha(this.accent, 0.45), this._alpha(this.accent, 0.72), 0.7);
            this._shape(ctx, [
                [-34, -12], [-49, -19], [-39, -7], [-30, -8]
            ], this._alpha(this.accent, 0.28), this._alpha(this.accent, 0.5), 0.6);
        }
        else {
            this._shape(ctx, [
                [-33, -17], [-46, -27], [-38, -16], [-30, -14]
            ], this._alpha(this.accent, 0.52), this._alpha(this.accent, 0.88), 0.7);
            this._shape(ctx, [
                [-30, -15], [-42, -22], [-34, -11], [-27, -11]
            ], this._alpha(this.color, 0.34), this._alpha(this.color, 0.62), 0.6);
        }

        // 下承力车身
        const hull = ctx.createLinearGradient(0, -24, 0, 7);
        hull.addColorStop(0, '#4b7090');
        hull.addColorStop(0.3, '#22394f');
        hull.addColorStop(1, '#0a1420');
        this._shape(ctx, [
            [-48, -8], [-40, -16], [-23, -20], [4, -20], [26, -16],
            [45, -10], [49, -5], [36, 2], [12, 5], [-28, 5], [-43, 2]
        ], hull, this._alpha(this.color, 0.94), 1.4);

        // 上层机背
        this._shape(ctx, [
            [-37, -15], [-27, -24], [-11, -27], [8, -26],
            [25, -21], [36, -14], [17, -12], [-15, -13], [-29, -14]
        ], this._alpha(this.color, 0.16), this._alpha(this.color, 0.6), 0.9);

        // 驾驶舱内的飞行员剪影
        ctx.save();
        ctx.globalAlpha = 0.8;
        ctx.fillStyle = '#050b13';
        ctx.beginPath();
        ctx.arc(-1, -22, 3.4, 0, TAU);
        ctx.fill();
        this._shape(ctx, [
            [-7, -20], [-2, -21], [3, -18], [1, -13], [-6, -14]
        ], '#07101b', null, 0);
        ctx.restore();

        // 座舱玻璃
        const glass = ctx.createLinearGradient(-14, -30, 22, -14);
        glass.addColorStop(0, this._alpha('#dffcff', 0.56));
        glass.addColorStop(0.4, this._alpha(this.color, 0.24));
        glass.addColorStop(1, this._alpha(this.accent, 0.07));
        this._shape(ctx, [
            [-17, -18], [-8, -29], [6, -30], [20, -20], [12, -16], [-8, -16]
        ], glass, this._alpha(this.color, 0.78), 0.8);
        this._glowLine(ctx, [[-10, -25], [8, -26]], 'rgba(255,255,255,0.8)', 0.9, 0.55);

        // 前部灯带与侧线
        this._glowLine(ctx, [[27, -15], [45, -9]], '#f2ffff', 1.7, 0.95);
        this._glowLine(ctx, [[-32, -9], [37, -8]], this.color, 1.3, 0.82);
        this._glowLine(ctx, [[-29, 1], [28, 1]], this.accent, 0.9, 0.48);

        // 侧裙进气口
        this._shape(ctx, [
            [-21, -5], [-9, -7], [-7, -3], [-18, -1]
        ], '#050b13', this._alpha(this.color, 0.45), 0.6);
        this._shape(ctx, [
            [14, -5], [25, -6], [27, -3], [17, -1]
        ], '#050b13', this._alpha(this.color, 0.42), 0.6);

        // 前翼 / 侧稳定翼
        if (isRunner) {
            this._shape(ctx, [
                [20, -13], [40, -17], [46, -11], [30, -8]
            ], this._alpha(this.accent, 0.3), this._alpha(this.accent, 0.5), 0.6);
        }
        else {
            this._shape(ctx, [
                [22, -14], [40, -12], [46, -7], [26, -8]
            ], this._alpha(this.accent, 0.38), this._alpha(this.accent, 0.64), 0.6);
        }

        // 悬浮脚架
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        [-28, 28].forEach((podX) => {
            ctx.fillStyle = this._alpha(this.color, 0.78);
            ctx.beginPath();
            ctx.ellipse(podX, 4, 7, 2.2, 0, 0, TAU);
            ctx.fill();
            ctx.fillStyle = 'rgba(255,255,255,0.8)';
            ctx.beginPath();
            ctx.ellipse(podX, 4, 2.6, 0.9, 0, 0, TAU);
            ctx.fill();
        });
        ctx.restore();
        ctx.restore();
    }
}

/** 流光的星尘核心：挂在骑手手上或车顶，带脉冲光晕。 */
export class StarCoreArt extends SpriteArt {
    draw(ctx, time, mount) {
        const sway = Math.sin(time * 3.1 + this.phase) * 1.2;
        const x = mount.x + sway;
        const y = mount.y;
        const pulse = 1 + Math.sin(time * 5.4) * 0.13;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';

        // 外层光晕
        const glow = ctx.createRadialGradient(x, y, 0, x, y, 11);
        glow.addColorStop(0, 'rgba(255,255,255,0.95)');
        glow.addColorStop(0.16, 'rgba(255,116,232,0.85)');
        glow.addColorStop(0.5, 'rgba(255,66,220,0.22)');
        glow.addColorStop(1, 'rgba(255,66,220,0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(x, y, 11 * pulse, 0, TAU);
        ctx.fill();

        // 晶体本体：菱形碎面
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(time * 1.4);
        this._shape(ctx, [
            [0, -3.2 * pulse], [2.7 * pulse, 0], [0, 3.2 * pulse], [-2.7 * pulse, 0]
        ], 'rgba(255,235,255,0.95)', 'rgba(255,140,240,0.9)', 0.6);
        ctx.restore();

        // 旋转能量环
        ctx.strokeStyle = 'rgba(255,190,245,0.72)';
        ctx.lineWidth = 0.8;
        for (let i = 0; i < 2; i += 1) {
            const angle = time * (1.1 + i * 0.6) + i * Math.PI;
            ctx.beginPath();
            ctx.arc(x, y, 5.6 + i * 3, angle, angle + 1.1);
            ctx.stroke();
        }
        ctx.restore();
    }
}

/** 追迹者的锁定徽记：悬浮在头盔或座舱侧上方。 */
export class TracerMarkArt extends SpriteArt {
    draw(ctx, time, mount) {
        const pulse = 0.7 + Math.sin(time * 3.2) * 0.16;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.translate(mount.x, mount.y);
        ctx.strokeStyle = this.color;
        ctx.lineWidth = 1.1;
        ctx.globalAlpha = pulse;

        // 菱形准星
        ctx.beginPath();
        ctx.moveTo(0, -6);
        ctx.lineTo(4.4, 0);
        ctx.lineTo(0, 6);
        ctx.lineTo(-4.4, 0);
        ctx.closePath();
        ctx.stroke();

        // 外圈锁定弧
        ctx.globalAlpha = 0.35 + Math.sin(time * 3) * 0.1;
        ctx.beginPath();
        ctx.arc(0, 0, 10, time * 0.8, time * 0.8 + 1.3);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, 10, time * 0.8 + Math.PI, time * 0.8 + Math.PI + 1.3);
        ctx.stroke();

        // 中心信号点
        ctx.globalAlpha = 0.9;
        ctx.fillStyle = '#eaffff';
        ctx.beginPath();
        ctx.arc(0, 0, 1.4, 0, TAU);
        ctx.fill();
        ctx.restore();
    }
}

/** 对外的精灵门面：负责姿态、阴影、尾迹与标签，载具本身多态绘制。 */
export class RacerSprite extends SpriteArt {
    constructor(options) {
        super(options);
        this.isPlayer = options.isPlayer;
        this.phase = Math.random() * TAU;
        this.vehicles = [
            new WalkerArt(this),
            new HoverboardArt(this),
            new HoverbikeArt(this),
            new InterceptorArt(this)
        ];
        this.emblem = this.role === 'runner' ? new StarCoreArt(this) : new TracerMarkArt(this);
    }

    draw(ctx, options) {
        const x = options.x;
        const y = options.y;
        const scale = options.scale;
        const tangent = options.tangent;
        const gear = clamp(options.gear || 0, 0, 3);
        const time = options.time;
        const speed = options.speed || 0;
        const vehicle = this.vehicles[gear];
        const bob = Math.sin(time * (7 + gear * 2.2) + this.phase) * (gear >= 2 ? 1.6 : 2.6);
        const lean = Math.sin(time * 4.2 + this.phase) * 0.025 * (gear + 1);

        // 地面阴影
        ctx.save();
        ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
        ctx.filter = 'blur(3px)';
        ctx.beginPath();
        ctx.ellipse(x + 2, y + 8 * scale, (22 + gear * 7) * scale, 6 * scale, 0, 0, TAU);
        ctx.fill();
        ctx.restore();

        // 尾迹底光
        if (gear > 0) {
            ctx.save();
            ctx.globalCompositeOperation = 'lighter';
            const trail = ctx.createLinearGradient(x, y, x - 120 * scale, y);
            trail.addColorStop(0, this._alpha(this.color, 0.28 + gear * 0.05));
            trail.addColorStop(1, this._alpha(this.color, 0));
            ctx.fillStyle = trail;
            ctx.beginPath();
            ctx.moveTo(x - 8 * scale, y - 5 * scale);
            ctx.lineTo(x - (60 + gear * 28) * scale, y - 14 * scale);
            ctx.lineTo(x - (76 + gear * 34) * scale, y + 8 * scale);
            ctx.lineTo(x - 8 * scale, y + 6 * scale);
            ctx.closePath();
            ctx.fill();
            ctx.restore();
        }

        ctx.save();
        ctx.translate(x, y + bob);
        ctx.rotate(tangent + lean);
        ctx.scale(scale, scale);
        ctx.shadowColor = this._alpha(this.color, 0.32);
        ctx.shadowBlur = 4 + gear * 1.5;

        vehicle.draw(ctx, time);
        this.emblem.draw(ctx, time, vehicle.emblemMount);
        ctx.restore();

        this._drawLabel(ctx, x, y - vehicle.labelOffset * scale + bob, scale, speed);
    }

    _drawLabel(ctx, x, y, scale, speed) {
        ctx.save();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.font = '600 ' + Math.round(9 * Math.min(scale, 1.18)) + 'px ui-monospace, "SF Mono", Menlo, monospace';
        const label = (this.isPlayer ? 'YOU // ' : 'AI // ')
            + (this.role === 'chaser' ? 'TRACER' : 'LIUGUANG');
        ctx.fillStyle = 'rgba(3, 8, 16, 0.72)';
        const width = ctx.measureText(label).width + 12;
        ctx.fillRect(x - width / 2, y - 12, width, 14);
        ctx.strokeStyle = this._alpha(this.color, 0.38);
        ctx.lineWidth = 0.6;
        ctx.strokeRect(x - width / 2, y - 12, width, 14);
        ctx.fillStyle = this.color;
        ctx.fillText(label, x, y);
        if (speed > 1) {
            ctx.font = '500 ' + Math.round(8 * Math.min(scale, 1.16)) + 'px ui-monospace, monospace';
            ctx.fillStyle = this._alpha(this.color, 0.72);
            ctx.fillText(Math.round(speed) + ' M/S', x, y + 10);
        }
        ctx.restore();
    }
}
