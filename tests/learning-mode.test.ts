import { describe, expect, it } from 'vitest';
import { START_SPEED, SPEED_RAMP, markMastered, masteryPct, stepOfBar, stepTip } from '../src/app/learning-mode';
import { MASTERED_LOOPS, isMastered } from '../src/app/practice';

const prog = (fullSpeedLoops: number, extra: Partial<{ loops: number; best: number }> = {}) =>
  ({ ms: 0, loops: extra.loops ?? fullSpeedLoops, fullSpeedLoops, best: extra.best ?? 0, lastAt: 0 });

describe('Learning mode', () => {
  it('a rampa de velocidade começa em START_SPEED e acaba em 100 %', () => {
    expect(SPEED_RAMP[0]).toBe(START_SPEED);
    expect(SPEED_RAMP[SPEED_RAMP.length - 1]).toBe(100);
  });

  it('% dominada: cada volta a 100 % conta, dominada = 100', () => {
    expect(masteryPct(undefined)).toBe(0);
    expect(masteryPct(prog(0))).toBe(0);
    expect(masteryPct(prog(1))).toBe(33);
    expect(masteryPct(prog(2))).toBe(67);
    expect(masteryPct(prog(MASTERED_LOOPS))).toBe(100);
    expect(masteryPct(prog(10))).toBe(100);
  });

  it('marcar como dominada põe a secção dominada sem perder o resto do progresso', () => {
    const p = markMastered({ ms: 60_000, loops: 5, fullSpeedLoops: 1, best: 85, lastAt: 0 }, 42);
    expect(isMastered(p)).toBe(true);
    expect(p).toMatchObject({ ms: 60_000, loops: 5, best: 100, lastAt: 42 });
    expect(isMastered(markMastered(undefined))).toBe(true);
  });

  it('o passo é a secção onde está o compasso', () => {
    const starts = [0, 4, 12, 20];
    expect(stepOfBar(starts, 0)).toBe(0);
    expect(stepOfBar(starts, 3)).toBe(0);
    expect(stepOfBar(starts, 4)).toBe(1);
    expect(stepOfBar(starts, 19)).toBe(2);
    expect(stepOfBar(starts, 99)).toBe(3);
  });

  it('a dica acompanha o passo', () => {
    const names = ['Intro', 'Verse 1', 'Chorus', 'Verse 2', 'Solo', 'Outro'];
    const base = { names, bars: 8, speed: 65 };
    expect(stepTip({ ...base, step: 0 })).toMatch(/Start slow, at 65%/);
    expect(stepTip({ ...base, step: 3 })).toMatch(/already played “Verse 1”/);
    expect(stepTip({ ...base, step: 4, bars: 24 })).toMatch(/Long part/);
    expect(stepTip({ ...base, step: 4, bars: 2 })).toMatch(/Short part/);
    expect(stepTip({ ...base, step: 5 })).toMatch(/Last part/);
    expect(stepTip({ ...base, step: 2, progress: prog(MASTERED_LOOPS) })).toMatch(/mastered this part/);
    expect(stepTip({ ...base, step: 5, progress: prog(MASTERED_LOOPS) })).toMatch(/mastered the last part/);
    expect(stepTip({ ...base, step: 2, progress: prog(0, { loops: 4, best: 65 }) })).toMatch(/Move up to the next speed/);
  });
});
