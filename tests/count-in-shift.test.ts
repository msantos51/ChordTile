import { describe, expect, it } from 'vitest';
import { countInShift } from '../src/app/metro-inject';

// A música entra no início do bloco de áudio seguinte ao fim da contagem: as batidas atrasam-se essa folga.
describe('countInShift', () => {
  it('100 bpm, 4/4, 44,1 kHz, blocos de 4096: a folga são 656 amostras (≈15 ms)', () => {
    const frames = 4 * 0.6 * 44100; // 105 840
    expect(countInShift(frames, 4096)).toBe(656);
  });

  it('a 75 % da velocidade a contagem é mais longa e a folga muda', () => {
    const frames = 4 * 0.6 / 0.75 * 44100; // 141 120
    expect(countInShift(frames, 4096)).toBe(2240);
  });

  it('sem folga quando a contagem acaba certinha no fim de um bloco', () => {
    expect(countInShift(4096 * 25, 4096)).toBe(0);
  });

  it('valores sem sentido não deslocam nada', () => {
    expect(countInShift(0, 4096)).toBe(0);
    expect(countInShift(1000, 0)).toBe(0);
  });

  it('a folga é sempre menor do que um bloco', () => {
    for (let n = 1; n < 20000; n += 37) {
      const s = countInShift(n, 4096);
      expect(s).toBeGreaterThanOrEqual(0);
      expect(s).toBeLessThan(4096);
      expect((n + s) % 4096).toBe(0);
    }
  });
});
