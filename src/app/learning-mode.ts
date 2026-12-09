// Learning mode: aprender a música no próprio leitor da tab, uma secção (passo) de cada vez (módulo puro, testado).
//
// O leitor normal é a base. Com o modo ligado, cada secção da música é um passo: só ela fica em foco na tab
// (as outras ficam esbatidas), o loop liga-se nela e a velocidade começa baixa e sobe em degraus (SPEED_RAMP).
// O que aqui se decide (a % dominada e a dica de cada passo) vem do progresso por secção (practice.ts).

import { MASTERED_LOOPS, isMastered, type SectionProgress } from './practice';

/** Degraus de velocidade do modo (%): começa-se no primeiro e sobe-se até 100 %. */
export const SPEED_RAMP = [65, 85, 100] as const;
/** Velocidade a que o modo põe o leitor ao ligar (se estiver acima). */
export const START_SPEED = SPEED_RAMP[0];

/** Quanto da secção está dominado (0–100): cada volta completa a 100 % conta um terço; dominada = 100. */
export function masteryPct(p: SectionProgress | undefined): number {
  if (!p) return 0;
  if (isMastered(p)) return 100;
  return Math.round((Math.min(p.fullSpeedLoops, MASTERED_LOOPS) / MASTERED_LOOPS) * 100);
}

/** Progresso de uma secção marcada à mão como dominada (as voltas a 100 % que faltavam ficam feitas). */
export function markMastered(p: SectionProgress | undefined, now = Date.now()): SectionProgress {
  const s = p ?? { ms: 0, loops: 0, fullSpeedLoops: 0, best: 0, lastAt: 0 };
  return { ...s, fullSpeedLoops: Math.max(s.fullSpeedLoops, MASTERED_LOOPS), best: Math.max(s.best, 100), lastAt: now };
}

/** O passo da secção onde está o compasso `bar` (secções por ordem do primeiro compasso). */
export function stepOfBar(starts: number[], bar: number): number {
  let k = 0;
  for (let i = 0; i < starts.length; i++) if (starts[i] <= bar) k = i;
  return k;
}

/** "Verse 2" → "verse": para saber se uma secção repete outra já tocada. */
const baseName = (n: string) => n.toLowerCase().replace(/[\s\d#.:()-]+$/g, '').trim();

export interface StepContext {
  /** Nomes de todas as secções, por ordem. */
  names: string[];
  /** Passo (secção) atual. */
  step: number;
  /** Compassos da secção. */
  bars: number;
  /** Progresso da secção (se houver). */
  progress?: SectionProgress;
  /** Velocidade atual do leitor (%). */
  speed: number;
}

/** Uma dica curta de prática para o passo, a partir do que se sabe dele. */
export function stepTip(c: StepContext): string {
  const p = c.progress, name = c.names[c.step] ?? '';
  if (isMastered(p)) {
    return c.step < c.names.length - 1
      ? 'You’ve mastered this part. Play it once more at 100% to warm up, then move on to the next step.'
      : 'You’ve mastered the last part. Turn learning mode off and play the whole song from the start.';
  }
  // Uma secção com o mesmo nome de outra já tocada (Verse 2 depois de Verse 1): parte-se do que já se sabe
  const base = baseName(name);
  const before = base ? c.names.slice(0, c.step).find(n => baseName(n) === base) : undefined;
  if (before) return 'You’ve already played “' + before + '” earlier in the song: this part is probably the same or close to it. Listen for what changes.';
  if (c.speed < 100 && (p?.best ?? 0) >= c.speed && (p?.loops ?? 0) >= 3) {
    return 'Clean at ' + c.speed + '%? Move up to the next speed. At 100%, ' + MASTERED_LOOPS + ' full loops mark it as mastered.';
  }
  if (c.step === 0) return 'Start slow, at ' + START_SPEED + '%. When you get through it cleanly, go up to ' + SPEED_RAMP[1] + '%, then 100%.';
  if (c.bars >= 16) return 'Long part: if it doesn’t hold together, click the bar that trips you up in the tab and loop only that bar, then come back to the whole section.';
  if (c.bars <= 4) return 'Short part: repeat it until your hands play it on their own, then take the speed up a step.';
  if (c.step === c.names.length - 1) return 'Last part. Once it’s clean, turn learning mode off and play the whole song through.';
  return 'Play along with the loop. ' + MASTERED_LOOPS + ' clean loops at 100% and this part is mastered.';
}
