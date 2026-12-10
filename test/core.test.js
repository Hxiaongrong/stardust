/* 无依赖核心逻辑测试：node test/core.test.js */

import assert from 'node:assert';
import * as Core from '../js/core.js';

let passed = 0;

function test(name, fn) {
    try {
        fn();
        passed += 1;
        console.log('  ok  ' + name);
    }
    catch (error) {
        console.error('  FAIL ' + name);
        console.error(error);
        process.exitCode = 1;
    }
}

function simulateGear(cps, seconds, startAt) {
    const gear = new Core.GearMachine();
    let now = startAt || 0;
    let nextKey = now;
    const frame = 1 / 60;
    const interval = 1 / cps;
    const end = now + seconds;
    while (now < end) {
        if (now >= nextKey) {
            gear.registerCorrect(now);
            nextKey += interval;
        }
        gear.update(now);
        now += frame;
    }
    return gear;
}

console.log('\nTypingSession');
test('correct characters advance and complete the session', function () {
    const session = new Core.TypingSession('nova');
    assert.strictEqual(session.press('n'), 'correct');
    assert.strictEqual(session.press('o'), 'correct');
    assert.strictEqual(session.press('v'), 'correct');
    assert.strictEqual(session.press('a'), 'complete');
    assert.strictEqual(session.complete, true);
    assert.strictEqual(session.progress, 1);
    assert.strictEqual(session.accuracy, 100);
});

test('a wrong key blocks progress, retyping the right key recovers', function () {
    const session = new Core.TypingSession('core');
    assert.strictEqual(session.press('c'), 'correct');
    assert.strictEqual(session.press('x'), 'error');
    assert.strictEqual(session.index, 1);
    assert.strictEqual(session.errorLocked, true);
    // 不需要退格：再次输入正确字符即可继续
    assert.strictEqual(session.press('o'), 'correct');
    assert.strictEqual(session.errorLocked, false);
    assert.strictEqual(session.errorChar, '');
    assert.strictEqual(session.index, 2);
    assert.strictEqual(session.errors, 1);
    assert.strictEqual(session.streak, 1);
});

test('repeated wrong keys stay locked and each one counts as an error', function () {
    const session = new Core.TypingSession('core');
    session.press('c');
    assert.strictEqual(session.press('x'), 'error');
    assert.strictEqual(session.press('y'), 'error');
    assert.strictEqual(session.press('z'), 'error');
    assert.strictEqual(session.index, 1);
    assert.strictEqual(session.errors, 3);
    assert.strictEqual(session.press('o'), 'correct');
    assert.strictEqual(session.index, 2);
});

test('backspace can still clear an error without advancing', function () {
    const session = new Core.TypingSession('core');
    session.press('c');
    session.press('x');
    assert.strictEqual(session.backspace(), 'cleared');
    assert.strictEqual(session.index, 1);
    assert.strictEqual(session.errors, 1);
    assert.strictEqual(session.press('o'), 'correct');
    assert.strictEqual(session.index, 2);
});

test('accuracy drops by exactly one press per error', function () {
    const session = new Core.TypingSession('ab');
    session.press('a');
    session.press('z');
    session.press('b');
    assert.strictEqual(session.index, 2);
    assert.strictEqual(session.errors, 1);
    assert.ok(Math.abs(session.accuracy - 66.666) < 0.01);
});

console.log('\nGearMachine');
test('fast sustained typing reaches the top gear', function () {
    const gear = simulateGear(7, 2.2);
    assert.strictEqual(gear.level, 3);
    assert.strictEqual(gear.peakLevel, 3);
    assert.ok(gear.cps > 6.5);
});

test('medium typing settles into mid gear', function () {
    const gear = simulateGear(4.8, 2.2);
    assert.strictEqual(gear.level, 2);
});

test('slow typing stays on foot', function () {
    const gear = simulateGear(2.5, 3);
    assert.strictEqual(gear.level, 0);
});

test('error forces gear back to zero immediately', function () {
    const gear = simulateGear(7, 2.2);
    assert.strictEqual(gear.level, 3);
    gear.registerError(100);
    assert.strictEqual(gear.level, 0);
    assert.strictEqual(gear.cps, 0);
});

test('idling after a sprint degrades back to foot', function () {
    const gear = simulateGear(7, 2.2);
    assert.strictEqual(gear.level, 3);
    let now = 2.2;
    const frame = 1 / 60;
    for (let i = 0; i < 60 * 4; i += 1) {
        now += frame;
        gear.update(now);
    }
    assert.strictEqual(gear.level, 0);
});

test('shiftTime preserves gear across a pause', function () {
    const gear = simulateGear(7, 2.2);
    const before = gear.level;
    gear.shiftTime(12);
    gear.update(14.21);
    assert.strictEqual(gear.level, before);
});

console.log('\nRaceModel');
test('chaser closes the ring gap and wins', function () {
    const race = new Core.RaceModel({role: 'chaser', startGap: 190});
    assert.strictEqual(race.gap(), 190);
    race.advancePlayer(100);
    assert.strictEqual(race.gap(), 90);
    race.advancePlayer(84);
    assert.strictEqual(race.outcome, null);
    race.advancePlayer(1);
    assert.strictEqual(race.outcome.result, 'win');
    assert.strictEqual(race.outcome.reason, 'caught');
});

test('a single large step cannot jump over the catch point', function () {
    const race = new Core.RaceModel({role: 'chaser', startGap: 190});
    race.advancePlayer(240);
    assert.strictEqual(race.gap(), 5);
    assert.strictEqual(race.outcome.result, 'win');
});

test('runner is caught when the chaser closes in', function () {
    const race = new Core.RaceModel({role: 'runner', startGap: 190});
    assert.strictEqual(race.gap(), 190);
    race.advanceRival(100);
    race.advanceRival(84);
    assert.strictEqual(race.outcome, null);
    race.advanceRival(1);
    assert.strictEqual(race.outcome.result, 'lose');
    assert.strictEqual(race.outcome.reason, 'caught');
});

test('finishing the text means escape for the runner', function () {
    const race = new Core.RaceModel({role: 'runner', startGap: 190});
    const outcome = race.finishText();
    assert.strictEqual(outcome.result, 'win');
    assert.strictEqual(outcome.reason, 'escaped');
});

test('finishing the text means failure for the chaser', function () {
    const race = new Core.RaceModel({role: 'chaser', startGap: 190});
    const outcome = race.finishText();
    assert.strictEqual(outcome.result, 'lose');
    assert.strictEqual(outcome.reason, 'escaped');
});

test('ring wrap keeps the chase distance stable', function () {
    const race = new Core.RaceModel({role: 'chaser', startGap: 190});
    race.playerPos = 10;
    race.rivalPos = 10 + 190;
    assert.strictEqual(race.gap(), 190);
    race.advancePlayer(10);
    assert.ok(race.gap() < 181);
});

console.log('\n' + passed + ' checks passed' + (process.exitCode ? ' (with failures)' : ''));
