import { useEffect, useMemo, useState } from 'react';
import type { FabricCell, FloatIssue, LoomDocument, Side } from '../shared/document';
import { boundCell } from '../shared/coordinates';
import { advanceReplay, startReplay, type Replay } from '../features/weave';
import { dyeEnd, initialDocument, resizeWarp } from '../features/warp';
import { changeWeft, plainPick, toggleLift } from '../features/draft';
import { changeLimit, findFloats } from '../features/inspection';
import { applyObservation, beginDiagnosis, undoLastTest, type Diagnosis } from '../features/diagnosis';

const defaultCell: FabricCell = { row: 11, end: 13 };

export function useLoom() {
  const [document, setDocument] = useState(initialDocument);
  const [side, setSide] = useState<Side>('face');
  const [selected, setSelected] = useState(defaultCell);
  const [issueId, setIssueId] = useState<string | null>(null);
  const [replay, setReplay] = useState<Replay | null>(null);
  const [diagnosis, setDiagnosis] = useState<Diagnosis | null>(null);
  const issues = useMemo(() => findFloats(document), [document]);
  const cell = boundCell(selected, document.picks.length, document.warp.length);
  const running = replay?.running ?? false;

  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => {
      setReplay(current => current?.running ? advanceReplay(current) : current);
    }, 390);
    return () => window.clearInterval(timer);
  }, [running]);

  function select(next: FabricCell) {
    setSelected(next);
    setIssueId(null);
    setReplay(null);
  }

  function selectIssue(issue: FloatIssue) {
    select(issue.start);
    setIssueId(issue.id);
    setSide(issue.side);
  }

  function setEdited(update: (current: LoomDocument) => LoomDocument) {
    setDocument(update);
    setReplay(null);
    setDiagnosis(null);
  }

  function play(scope: Replay['scope']) {
    setReplay(current => {
      if (!current || current.scope !== scope || current.woven === current.last) {
        return startReplay(cell.row, document.picks.length, true, scope);
      }
      return { ...current, running: !current.running };
    });
  }

  function step() {
    setReplay(current => {
      if (current?.running) return current;
      const segment = current && current.woven !== current.last
        ? current
        : startReplay(cell.row, document.picks.length, false);
      return advanceReplay(segment);
    });
  }

  function reset() {
    setDocument(initialDocument());
    select(defaultCell);
    setSide('face');
    setDiagnosis(null);
  }

  function startDiagnosis(end: number) {
    select({ ...cell, end });
    setDiagnosis(beginDiagnosis(document, end));
  }

  function submitObservation(observedInner: boolean[]): boolean {
    if (!diagnosis) return false;
    const next = applyObservation(document, diagnosis, observedInner);
    if (!next) return false;
    setDiagnosis(next);
    return true;
  }

  function undoDiagnosis() {
    setDiagnosis(current => (current ? undoLastTest(document, current) : current));
  }

  return {
    document, side, cell, issues, issueId, replay, diagnosis,
    setSide,
    select,
    selectIssue,
    selectRow: (row: number) => select({ ...cell, row }),
    selectEnd: (end: number) => select({ ...cell, end }),
    startDiagnosis,
    submitObservation,
    undoDiagnosis,
    cancelDiagnosis: () => setDiagnosis(null),
    onSize: (size: number) => {
      select(boundCell(cell, document.picks.length, size));
      setEdited(current => resizeWarp(current, size));
    },
    onDye: (yarn: number) => setEdited(current => dyeEnd(current, cell.end, yarn)),
    onLift: (end: number) => {
      setSelected({ ...cell, end });
      setEdited(current => toggleLift(current, cell.row, end));
    },
    onWeft: (yarn: number) => setEdited(current => changeWeft(current, cell.row, yarn)),
    onPlain: () => setEdited(current => plainPick(current, cell.row)),
    onLimit: (limit: number) => setDocument(current => changeLimit(current, limit)),
    reset, play, step,
    closeReplay: () => setReplay(null),
  };
}
