import type { LoomDocument } from '../../../shared/document';
import { groundLift } from '../../warp';
import { innerEnds, maxLifts, protectionEnd, type Hypothesis } from '../model/faults';

/**
 * 单行实际抬落：
 * - 常落：故障列永远落下；
 * - 连提失灵：上一行实际抬起过，本行再提才会失灵；
 * - 穿线对调：故障列与对调列互换指令。
 */
export function actualRow(hypothesis: Hypothesis, instructed: boolean[], prevActual: boolean[] | null): boolean[] {
  return instructed.map((up, end) => {
    if (hypothesis.kind === 'stuck' && end === hypothesis.end) return false;
    if (hypothesis.kind === 'slip' && end === hypothesis.end) return up && !(prevActual?.[end] ?? false);
    if (hypothesis.kind === 'swap' && hypothesis.partner !== undefined) {
      if (end === hypothesis.end) return instructed[hypothesis.partner];
      if (end === hypothesis.partner) return instructed[hypothesis.end];
    }
    return up;
  });
}

/** 依次模拟织样各行与已试织行，返回逐行实际抬落 */
export function simulate(document: LoomDocument, hypothesis: Hypothesis, testPlans: boolean[][]): boolean[][] {
  const rows: boolean[][] = [];
  const instructed = [...document.picks.map(pick => pick.lift), ...testPlans];
  instructed.forEach((lift, row) => {
    rows.push(actualRow(hypothesis, lift, row > 0 ? rows[row - 1] : null));
  });
  return rows;
}

export interface PlanBucket {
  /** 该组假设共同预览到的实际抬落（全幅） */
  lifts: boolean[];
  hypotheses: Hypothesis[];
}

export interface PlannedRow {
  /** 绝对行号（接在织样与已试织行之后） */
  row: number;
  /** 全幅指令：保护经线照原提花，其余为试织选择 */
  lift: boolean[];
  /** 试织抬起的内经（不超过 maxLifts 根） */
  chosen: number[];
  /** 预览对照：按预测结果分组的保留假设 */
  buckets: PlanBucket[];
  /** 本行能否区分保留假设 */
  decisive: boolean;
}

/**
 * 从当前保留的故障解释中选择能区分它们的试织行。
 * 只需在候选涉及的经线中挑选：其余经线在各假设下表现一致，不提供证据。
 */
export function planTestRow(
  document: LoomDocument,
  candidates: Hypothesis[],
  priorPlans: boolean[][],
): PlannedRow | null {
  if (!candidates.length) return null;
  const width = document.warp.length;
  const row = document.picks.length + priorPlans.length;
  const inner = innerEnds(width);
  const involved = [...new Set(candidates.flatMap(hypothesis =>
    hypothesis.kind === 'swap' && hypothesis.partner !== undefined
      ? [hypothesis.end, hypothesis.partner]
      : [hypothesis.end],
  ))].sort((a, b) => a - b);
  const prevs = candidates.map(hypothesis => simulate(document, hypothesis, priorPlans).at(-1) ?? null);

  const buildLift = (chosen: number[]): boolean[] => {
    const lift = Array.from({ length: width }, (_, end) =>
      protectionEnd(end, width) ? groundLift(row, end) : false);
    for (const end of chosen) lift[end] = true;
    return lift;
  };

  const choices: number[][] = involved.map(end => [end]);
  for (let a = 0; a < involved.length; a++) {
    for (let b = a + 1; b < involved.length; b++) choices.push([involved[a], involved[b]]);
  }

  // 字典序比较：区分数越多越好，最大组越小越好，抬起根数越少越好
  const better = (a: number[], b: number[]): boolean => {
    for (let index = 0; index < a.length; index++) {
      if (a[index] !== b[index]) return a[index] > b[index];
    }
    return false;
  };

  let best: { lift: boolean[]; chosen: number[]; groups: Map<string, Hypothesis[]>; score: number[] } | null = null;
  for (const chosen of choices) {
    if (chosen.length > maxLifts) continue;
    const lift = buildLift(chosen);
    const groups = new Map<string, Hypothesis[]>();
    candidates.forEach((hypothesis, index) => {
      const actual = actualRow(hypothesis, lift, prevs[index]);
      const key = inner.map(end => (actual[end] ? '1' : '0')).join('');
      const group = groups.get(key);
      if (group) group.push(hypothesis);
      else groups.set(key, [hypothesis]);
    });
    const sizes = [...groups.values()].map(group => group.length);
    const score = [groups.size, -Math.max(...sizes), -chosen.length];
    if (!best || better(score, best.score)) best = { lift, chosen, groups, score };
  }
  if (!best) return null;

  const buckets: PlanBucket[] = [...best.groups.values()].map(hypotheses => ({
    lifts: actualRow(hypotheses[0], best!.lift, prevs[candidates.indexOf(hypotheses[0])]),
    hypotheses,
  }));
  return { row, lift: best.lift, chosen: best.chosen, buckets, decisive: best.groups.size > 1 };
}

export interface RecordEntry {
  /** 实际错误织点 */
  row: number;
  end: number;
  /** 指令应抬（true）还是应落（false） */
  expected: boolean;
  /** 触发故障的上一行（仅连提失灵） */
  triggerRow?: number;
}

/** 逐行记录：按确认的故障核对原织样，定位每一处实际错误织点 */
export function weaveRecord(document: LoomDocument, hypothesis: Hypothesis): RecordEntry[] {
  const actual = simulate(document, hypothesis, []);
  const entries: RecordEntry[] = [];
  document.picks.forEach((pick, row) => {
    pick.lift.forEach((up, end) => {
      if (up === actual[row][end]) return;
      entries.push({
        row,
        end,
        expected: up,
        triggerRow: hypothesis.kind === 'slip' ? row - 1 : undefined,
      });
    });
  });
  return entries;
}
