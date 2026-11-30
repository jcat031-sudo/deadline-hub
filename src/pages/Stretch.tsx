import { useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "../data/AppContext";
import Card from "../components/Card";
import ActivityRing from "../components/ActivityRing";

type Step = { type: "hold"; idx: number } | { type: "transition"; nextIdx: number };

interface WakeLockLike {
  release: () => Promise<void>;
}

function buildTimeline(count: number): Step[] {
  const steps: Step[] = [];
  for (let i = 0; i < count; i++) {
    steps.push({ type: "hold", idx: i });
    if (i < count - 1) steps.push({ type: "transition", nextIdx: i + 1 });
  }
  return steps;
}

function formatTotal(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  if (m === 0) return `${s} sec`;
  return s === 0 ? `${m} min` : `${m} min ${s} sec`;
}

export default function Stretch() {
  const { data } = useApp();
  const stretches = data.stretchProgram;
  const transitionSeconds = data.settings.stretchTransitionSeconds;

  const timeline = useMemo(() => buildTimeline(stretches.length), [stretches.length]);

  const [running, setRunning] = useState(false);
  const [done, setDone] = useState(false);
  const [paused, setPaused] = useState(false);
  const [stepPos, setStepPos] = useState(0);
  const [remaining, setRemaining] = useState(0);

  const wakeLockRef = useRef<WakeLockLike | null>(null);

  function stepDuration(pos: number): number {
    const step = timeline[pos];
    if (!step) return 0;
    return step.type === "hold" ? (stretches[step.idx]?.seconds ?? 0) : transitionSeconds;
  }

  async function acquireWakeLock() {
    try {
      const nav = navigator as Navigator & {
        wakeLock?: { request: (type: "screen") => Promise<WakeLockLike> };
      };
      if (nav.wakeLock) {
        wakeLockRef.current = await nav.wakeLock.request("screen");
      }
    } catch {
      // Wake Lock isn't critical to the feature — fail silently if unsupported/denied.
    }
  }

  function releaseWakeLock() {
    wakeLockRef.current?.release().catch(() => {});
    wakeLockRef.current = null;
  }

  useEffect(() => {
    function handleVisibility() {
      if (document.visibilityState === "visible" && running && !paused) acquireWakeLock();
    }
    document.addEventListener("visibilitychange", handleVisibility);
    return () => document.removeEventListener("visibilitychange", handleVisibility);
  }, [running, paused]);

  useEffect(() => () => releaseWakeLock(), []);

  function start() {
    if (timeline.length === 0) return;
    setStepPos(0);
    setRemaining(stepDuration(0));
    setRunning(true);
    setPaused(false);
    setDone(false);
    acquireWakeLock();
  }

  function advance() {
    setStepPos((pos) => {
      const next = pos + 1;
      if (next >= timeline.length) {
        setRunning(false);
        setDone(true);
        releaseWakeLock();
        return pos;
      }
      setRemaining(stepDuration(next));
      return next;
    });
  }

  function stop() {
    setRunning(false);
    setPaused(false);
    setDone(false);
    releaseWakeLock();
  }

  useEffect(() => {
    if (!running || paused) return;
    if (remaining <= 0) {
      advance();
      return;
    }
    const t = setTimeout(() => setRemaining((r) => r - 1), 1000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, paused, remaining, stepPos]);

  const totalSeconds = useMemo(
    () =>
      stretches.reduce((sum, s) => sum + s.seconds, 0) + Math.max(0, stretches.length - 1) * transitionSeconds,
    [stretches, transitionSeconds]
  );

  if (done) {
    return (
      <div>
        <Card>
          <p className="card__title">Nice work</p>
          <p className="card__main">Stretch complete</p>
          <p className="card__sub">
            {stretches.length} stretch{stretches.length === 1 ? "" : "es"} &middot; {formatTotal(totalSeconds)}
          </p>
        </Card>
        <button className="btn btn-primary btn-block" onClick={start}>
          Start again
        </button>
      </div>
    );
  }

  if (!running) {
    return (
      <div>
        <Card>
          <p className="card__title">Full body routine</p>
          <p className="card__main">{stretches.length} stretches</p>
          <p className="card__sub">
            {formatTotal(totalSeconds)} total &middot; {transitionSeconds}s to switch between each
          </p>
        </Card>

        {stretches.length === 0 ? (
          <p className="empty-state">
            No stretches yet. Add some in Settings under Stretch routine.
          </p>
        ) : (
          <div className="grouped-card" style={{ padding: "0 14px", marginBottom: 16 }}>
            {stretches.map((s) => (
              <div className="list-row" key={s.id}>
                <div className="list-row__main">
                  <p className="list-row__title">{s.name}</p>
                </div>
                <span className="badge badge--neutral">{s.seconds}s</span>
              </div>
            ))}
          </div>
        )}

        <button className="btn btn-primary btn-block" onClick={start} disabled={stretches.length === 0}>
          Start
        </button>
      </div>
    );
  }

  const step = timeline[stepPos];
  const isHold = step?.type === "hold";
  const duration = stepDuration(stepPos) || 1;
  const currentIdx = step ? (step.type === "hold" ? step.idx : step.nextIdx) : 0;
  const currentName = stretches[currentIdx]?.name ?? "";
  const ringColor = isHold ? "var(--accent)" : "#5e9eff";

  return (
    <div className="stretch-running">
      <p className="stretch-phase-label">{isHold ? "Hold" : "Get ready"}</p>
      <div className="stretch-ring-wrap">
        <ActivityRing progress={remaining / duration} size={220} stroke={14} color={ringColor} />
        <div className="stretch-ring-center">
          <p className="stretch-timer-number">{remaining}</p>
        </div>
      </div>
      <p className="stretch-name">{isHold ? currentName : `Next: ${currentName}`}</p>
      <p className="stretch-progress-label">
        Stretch {currentIdx + 1} of {stretches.length}
      </p>

      <div className="stretch-controls">
        <button className="btn btn-secondary" onClick={() => setPaused((p) => !p)}>
          {paused ? "Resume" : "Pause"}
        </button>
        <button className="btn btn-secondary" onClick={advance}>
          Skip
        </button>
        <button className="btn btn-danger" onClick={stop}>
          End
        </button>
      </div>
    </div>
  );
}
