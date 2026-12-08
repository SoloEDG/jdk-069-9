import type { LoomDocument } from '../../../shared/document';
import { candidatesFor, innerEnds, maxTests, type Hypothesis } from './faults';
import { actualRow, planTestRow, simulate, weaveRecord, type PlannedRow, type RecordEntry } from '../lib/loomSim';

export interface DiagnosticTest {
  plan: PlannedRow;
  /** 用户录入的真实抬落（全幅；保护经线照原提花指令） */
  observed: boolean[];
  /** 录入前的保留假设（用于撤销） */
  before: Hypothesis[];
  /** 与录入对照后保留的假设 */
  matched: Hypothesis[];
}

export type DiagnosisStatus = 'testing' | 'concluded' | 'exhausted';

export interface Diagnosis {
  /** 故障列 */
  end: number;
  /** 当前保留的故障解释 */
  candidates: Hypothesis[];
  /** 成对同提而不可见的换位种数 */
  invisibleSwaps: number;
  tests: DiagnosticTest[];
  /** 待试织的下一行 */
  proposal: PlannedRow | null;
  status: DiagnosisStatus;
  conclusion: Hypothesis | null;
  /** 确认故障后的逐行记录 */
  record: RecordEntry[];
}

export function beginDiagnosis(document: LoomDocument, end: number): Diagnosis {
  const { candidates, invisibleSwaps } = candidatesFor(document, end);
  return {
    end,
    candidates,
    invisibleSwaps,
    tests: [],
    proposal: planTestRow(document, candidates, []),
    status: 'testing',
    conclusion: null,
    record: [],
  };
}

function remainingTests(diagnosis: Diagnosis): number {
  return maxTests - diagnosis.tests.length;
}

/**
 * 将用户录入的真实抬落与预览对照，排除不符的假设。
 * 录入与全部保留假设矛盾时返回 null（不消耗试织次数）。
 */
export function applyObservation(
  document: LoomDocument,
  diagnosis: Diagnosis,
  observedInner: boolean[],
): Diagnosis | null {
  const { proposal } = diagnosis;
  if (!proposal || diagnosis.status !== 'testing') return null;
  const width = document.warp.length;
  const inner = innerEnds(width);
  const observed = proposal.lift.map((up, end) => {
    const index = inner.indexOf(end);
    return index >= 0 ? observedInner[index] : up;
  });

  const priorPlans = diagnosis.tests.map(test => test.plan.lift);
  const matched = diagnosis.candidates.filter(hypothesis => {
    const prev = simulate(document, hypothesis, priorPlans).at(-1) ?? null;
    const actual = actualRow(hypothesis, proposal.lift, prev);
    return inner.every((end, index) => actual[end] === observedInner[index]);
  });
  if (!matched.length) return null;

  const test: DiagnosticTest = { plan: proposal, observed, before: diagnosis.candidates, matched };
  const tests = [...diagnosis.tests, test];

  if (matched.length === 1) {
    const conclusion = matched[0];
    return {
      ...diagnosis,
      tests,
      candidates: matched,
      proposal: null,
      status: 'concluded',
      conclusion,
      record: weaveRecord(document, conclusion),
    };
  }
  if (remainingTests(diagnosis) <= 1) {
    // 剩余次数用完而证据不足：保留可能原因
    return { ...diagnosis, tests, candidates: matched, proposal: null, status: 'exhausted' };
  }
  return {
    ...diagnosis,
    tests,
    candidates: matched,
    proposal: planTestRow(document, matched, tests.map(entry => entry.plan.lift)),
  };
}

/** 撤销最近一次录入，恢复该行的保留假设与试织次数 */
export function undoLastTest(document: LoomDocument, diagnosis: Diagnosis): Diagnosis {
  const last = diagnosis.tests.at(-1);
  if (!last) return diagnosis;
  const tests = diagnosis.tests.slice(0, -1);
  const candidates = last.before;
  return {
    ...diagnosis,
    tests,
    candidates,
    proposal: planTestRow(document, candidates, tests.map(test => test.plan.lift)),
    status: 'testing',
    conclusion: null,
    record: [],
  };
}
