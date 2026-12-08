import type { LoomDocument } from '../../../shared/document';

export type FaultKind = 'swap' | 'stuck' | 'slip';

export interface Hypothesis {
  kind: FaultKind;
  /** 观测到织错的经线（故障列） */
  end: number;
  /** 穿线对调的另一根经线（仅 swap） */
  partner?: number;
  /** 与原织样上常落缺口相同（仅 swap，提示用） */
  sameGap?: boolean;
}

/** 最多三行诊断指令 */
export const maxTests = 3;
/** 检修时每行最多提起八根（不含保护经线） */
export const maxLifts = 8;

/** 保护经线：布边各四根，试织时仍照原提花指令 */
export function protectionEnd(end: number, width: number): boolean {
  return Math.min(end, width - 1 - end) < 4;
}

export function innerEnds(width: number): number[] {
  const ends: number[] = [];
  for (let end = 0; end < width; end++) {
    if (!protectionEnd(end, width)) ends.push(end);
  }
  return ends;
}

export function faultKey(hypothesis: Hypothesis): string {
  return hypothesis.kind === 'swap'
    ? `swap-${hypothesis.end}-${hypothesis.partner ?? -1}`
    : `${hypothesis.kind}-${hypothesis.end}`;
}

export function faultLabel(hypothesis: Hypothesis): string {
  if (hypothesis.kind === 'swap') return `第 ${hypothesis.end + 1}↔${(hypothesis.partner ?? 0) + 1} 根穿线对调`;
  if (hypothesis.kind === 'stuck') return `第 ${hypothesis.end + 1} 根常落`;
  return `第 ${hypothesis.end + 1} 根连提失灵`;
}

/**
 * 由故障列生成全部保留的故障解释：常落、连提失灵，以及每一种会在织样上
 * 留下痕迹的穿线对调。成对经线一直一起提时换位不可见，不计入候选。
 */
export function candidatesFor(
  document: LoomDocument,
  end: number,
): { candidates: Hypothesis[]; invisibleSwaps: number } {
  const width = document.warp.length;
  const mine = document.picks.map(pick => pick.lift[end]);
  const candidates: Hypothesis[] = [{ kind: 'stuck', end }, { kind: 'slip', end }];
  let invisibleSwaps = 0;
  for (const partner of innerEnds(width)) {
    if (partner === end) continue;
    const other = document.picks.map(pick => pick.lift[partner]);
    if (mine.every((up, row) => up === other[row])) {
      invisibleSwaps++;
      continue;
    }
    // 换位与常落产生相同缺口：对方在故障列抬起时从不抬起
    const sameGap = mine.every((up, row) => !up || !other[row]);
    candidates.push({ kind: 'swap', end, partner, sameGap });
  }
  return { candidates, invisibleSwaps };
}
