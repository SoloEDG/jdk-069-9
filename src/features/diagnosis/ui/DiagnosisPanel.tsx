import { useEffect, useState } from 'react';
import { AlertTriangle, ArrowUpRight, CheckCircle2, RotateCcw, ScanSearch, Undo2, Wrench } from 'lucide-react';
import type { FabricCell, LoomDocument } from '../../../shared/document';
import { faultKey, faultLabel, innerEnds, maxLifts, maxTests, type Hypothesis } from '../model/faults';
import type { Diagnosis } from '../model/diagnosis';

interface Props {
  document: LoomDocument;
  diagnosis: Diagnosis | null;
  activeEnd: number;
  onStart: (end: number) => void;
  onSubmit: (observedInner: boolean[]) => boolean;
  onUndo: () => void;
  onCancel: () => void;
  onLocate: (cell: FabricCell) => void;
}

function endsText(ends: number[]): string {
  return ends.length ? `第 ${ends.map(end => end + 1).join('、')} 根` : '全部落下';
}

function HypothesisChips({ candidates }: { candidates: Hypothesis[] }) {
  return (
    <div className="diag-chips" aria-label="保留的故障解释">
      {candidates.map(hypothesis => (
        <span className="diag-chip" key={faultKey(hypothesis)} data-warn={hypothesis.sameGap || undefined}
          title={hypothesis.sameGap ? '与常落在原织样上缺口相同' : undefined}>
          {faultLabel(hypothesis)}
        </span>
      ))}
    </div>
  );
}

function TestLog({ diagnosis, inner }: { diagnosis: Diagnosis; inner: number[] }) {
  if (!diagnosis.tests.length) return null;
  return (
    <div className="diag-block">
      <p className="field-label">已试织 {diagnosis.tests.length} 行</p>
      <ul className="diag-tests">
        {diagnosis.tests.map((test, index) => (
          <li key={index}>
            <b>试织 {index + 1}</b>
            <span>指令抬 {endsText(test.plan.chosen)} · 实际抬 {endsText(inner.filter(end => test.observed[end]))} · 保留 {test.matched.length} 种</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function DiagnosisPanel({ document, diagnosis, activeEnd, onStart, onSubmit, onUndo, onCancel, onLocate }: Props) {
  const inner = innerEnds(document.warp.length);
  const [end, setEnd] = useState(activeEnd);
  const [entered, setEntered] = useState<boolean[]>([]);
  const [mismatch, setMismatch] = useState(false);

  useEffect(() => {
    if (innerEnds(document.warp.length).includes(activeEnd)) setEnd(activeEnd);
  }, [activeEnd, document.warp.length]);

  const proposal = diagnosis?.status === 'testing' ? diagnosis.proposal : null;
  useEffect(() => {
    setMismatch(false);
    if (!proposal) {
      setEntered([]);
      return;
    }
    setEntered(innerEnds(document.warp.length).map(each => proposal.lift[each]));
  }, [proposal, document.warp.length]);

  const startEnd = inner.includes(end) ? end : inner[0];

  function submit() {
    if (!onSubmit(entered)) setMismatch(true);
  }

  function refill() {
    if (proposal) setEntered(inner.map(each => proposal.lift[each]));
    setMismatch(false);
  }

  const head = (
    <header className="panel-head">
      <div><p className="kicker">REPAIR</p><h2 id="diagnosis-heading">检修诊断</h2></div>
      <Wrench size={18} aria-hidden="true" />
    </header>
  );

  if (!diagnosis) {
    return (
      <section className="panel diagnosis-panel" aria-labelledby="diagnosis-heading">
        {head}
        <p className="diag-note">试样有一列总织错？用至多 {maxTests} 行试织指令，区分穿线对调、经线常落与连提失灵。实际只存在一种故障。</p>
        <label className="field"><span>故障列</span>
          <select value={startEnd} onChange={event => setEnd(Number(event.target.value))}>
            {inner.map(each => <option key={each} value={each}>第 {each + 1} 根</option>)}
          </select>
        </label>
        <button className="button primary diag-start" type="button" onClick={() => onStart(startEnd)}>开始诊断</button>
      </section>
    );
  }

  const used = diagnosis.tests.length;

  return (
    <section className="panel diagnosis-panel" aria-labelledby="diagnosis-heading">
      {head}
      <p className="diag-status" data-testid="diagnosis-status">
        {diagnosis.status === 'testing' && `故障列 第 ${diagnosis.end + 1} 根 · 剩余试织 ${maxTests - used}/${maxTests} 行`}
        {diagnosis.status === 'concluded' && `故障列 第 ${diagnosis.end + 1} 根 · 已确认`}
        {diagnosis.status === 'exhausted' && `故障列 第 ${diagnosis.end + 1} 根 · 证据不足`}
      </p>
      {diagnosis.invisibleSwaps > 0 && (
        <p className="diag-note">成对同提的 {diagnosis.invisibleSwaps} 种换位在织样上不可见，未列入。</p>
      )}

      {diagnosis.status === 'testing' && (
        <>
          <div className="diag-block">
            <p className="field-label">保留假设 {diagnosis.candidates.length} 种</p>
            <HypothesisChips candidates={diagnosis.candidates} />
          </div>

          {proposal && (
            <div className="diag-block">
              <p className="field-label">
                试织第 {used + 1} 行（全幅第 {proposal.row + 1} 行）· 请抬起 {endsText(proposal.chosen)}（{proposal.chosen.length}/{maxLifts} 根）
              </p>
              <p className="diag-note">
                保护经线照原提花指令，不计入抬根。
                {!proposal.decisive && '本行各假设预览一致，用于复位连提状态，区分见下一行。'}
              </p>
              <div className="diag-buckets" aria-label="各假设预览">
                {proposal.buckets.map((bucket, index) => (
                  <div className="diag-bucket" key={index}>
                    <b>{endsText(inner.filter(each => bucket.lifts[each]))}</b>
                    <span>{bucket.hypotheses.map(faultLabel).join('；')}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {proposal && (
            <div className="diag-block">
              <p className="field-label">录入真实抬落（虚线＝指令应抬，绿底＝实际抬起）</p>
              <div className="lift-strip diag-entry" aria-label="录入实际抬落">
                {inner.map((each, index) => (
                  <button type="button" key={each}
                    className={proposal.lift[each] ? 'expected' : ''}
                    aria-pressed={entered[index] ?? false}
                    title={`第 ${each + 1} 根经线 · 指令${proposal.lift[each] ? '抬' : '落'} · 录入${entered[index] ? '抬' : '落'}`}
                    onClick={() => setEntered(current => current.map((up, at) => (at === index ? !up : up)))}>
                    {each + 1}
                  </button>
                ))}
              </div>
              <div className="diag-actions">
                <button className="button primary" type="button" onClick={submit}><ScanSearch size={15} /> 对照排除</button>
                <button className="button" type="button" onClick={refill}>照指令重填</button>
              </div>
              {mismatch && <p className="diag-alert" role="alert">与全部保留假设不符，请核对录入（未消耗次数）。</p>}
            </div>
          )}
        </>
      )}

      {diagnosis.status === 'concluded' && diagnosis.conclusion && (
        <>
          <p className="diag-result ok"><CheckCircle2 size={16} aria-hidden="true" /> 确认故障：{faultLabel(diagnosis.conclusion)}</p>
          {diagnosis.conclusion.kind === 'slip' && (
            <p className="diag-note">该经线仅在连续两次提起时失灵，逐行记录已标出触发故障的上一行。</p>
          )}
          <div className="diag-block">
            <p className="field-label">逐行记录 · 共 {diagnosis.record.length} 处织错</p>
            <ul className="diag-record">
              {diagnosis.record.map((entry, index) => (
                <li key={index}>
                  <button type="button" onClick={() => onLocate({ row: entry.row, end: entry.end })}>
                    <span>
                      <strong>第 {entry.row + 1} 行 · 第 {entry.end + 1} 根经线</strong>
                      <small>
                        {entry.expected ? '应抬未抬' : '应落误抬'}
                        {entry.triggerRow !== undefined && ` · 第 ${entry.triggerRow + 1} 行连提触发`}
                      </small>
                    </span>
                    <ArrowUpRight size={14} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </>
      )}

      {diagnosis.status === 'exhausted' && (
        <>
          <p className="diag-result warn"><AlertTriangle size={16} aria-hidden="true" /> 证据不足：{maxTests} 行试织已用完，保留 {diagnosis.candidates.length} 种可能原因</p>
          <HypothesisChips candidates={diagnosis.candidates} />
        </>
      )}

      <TestLog diagnosis={diagnosis} inner={inner} />

      <div className="diag-actions">
        <button className="button" type="button" disabled={!used} onClick={onUndo}><Undo2 size={15} /> 撤销上一行</button>
        <button className="button" type="button" onClick={() => onStart(diagnosis.end)}><RotateCcw size={15} /> 重新诊断</button>
        <button className="text-button" type="button" onClick={onCancel}>结束诊断</button>
      </div>
    </section>
  );
}
