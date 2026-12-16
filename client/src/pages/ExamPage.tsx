import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../app/api';
import { takeBootstrap } from '../app/bootstrap';
import { messageOf } from '../app/errors';
import { Link } from '../app/router';
import { safeStorage } from '../app/storage';
import { AutosaveEngine, DEFAULT_CONFIG, type EngineConfig, type EnginePorts, type EngineSnapshot, type PendingValues } from '../core/autosave';
import { BackupStore } from '../core/backup';
import { ServerClock } from '../core/clock';
import { formatCountdown } from '../core/format';
import { ApiError } from '../core/http';
import { isLive, type AttemptResponse, type LiveAttempt } from '../core/types';
import { Layout } from '../components/Layout';
import { Alert, Spinner } from '../components/ui';

type Phase = 'loading' | 'error' | 'exam' | 'submitting' | 'submit_failed' | 'done';

function saveView(s: EngineSnapshot | null): { tone: 'ok' | 'work' | 'warn' | 'bad'; text: string } {
  switch (s?.state ?? 'saved') {
    case 'saved':
      return { tone: 'ok', text: 'All answers saved' };
    case 'unsaved':
    case 'saving':
      return { tone: 'work', text: 'Saving...' };
    case 'retrying':
      return { tone: 'warn', text: 'Connection problem. Trying again...' };
    case 'offline':
      return { tone: 'warn', text: 'No connection. Your answers are kept on this device and will be sent when it returns.' };
    case 'auth_lost':
      return { tone: 'bad', text: 'You were signed out. Sign in again to keep saving; your answers are kept on this device.' };
    case 'error':
      return { tone: 'bad', text: 'Your answers could not be saved. Tell your invigilator. Do not close this page.' };
    default:
      return { tone: 'ok', text: 'Finished' };
  }
}

function ConfirmDialog({ answered, total, onCancel, onConfirm }: { answered: number; total: number; onCancel: () => void; onConfirm: () => void }) {
  const cancelRef = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    cancelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onCancel]);
  const left = total - answered;
  return (
    <div className="overlay">
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="confirm-title">
        <h2 id="confirm-title">Submit your exam?</h2>
        <p>
          You have answered <strong>{answered}</strong> of <strong>{total}</strong> questions.
        </p>
        {left > 0 ? <Alert kind="warn">{left === 1 ? '1 question is' : `${left} questions are`} still unanswered.</Alert> : null}
        <p>After you submit you cannot change your answers.</p>
        <div className="dialog-actions">
          <button type="button" className="btn" ref={cancelRef} onClick={onCancel}>
            Go back
          </button>
          <button type="button" className="btn btn-primary" onClick={onConfirm}>
            Submit exam
          </button>
        </div>
      </div>
    </div>
  );
}

/** `config` exists for tests (a short debounce); the app always uses the defaults. */
export function ExamPage({ attemptId, config }: { attemptId: string; config?: Partial<EngineConfig> }) {
  const backup = useMemo(() => new BackupStore(safeStorage()), []);
  const clock = useMemo(() => new ServerClock(), []);
  const engineRef = useRef<AutosaveEngine | null>(null);
  const answersRef = useRef<Record<string, string | null>>({});
  const timeUpHandled = useRef(false);
  const submitting = useRef(false);
  const endedByTime = useRef(false);
  const configRef = useRef(config); // read once per load: an inline object from a test must not re-trigger loading

  const [reloadKey, setReloadKey] = useState(0);
  const [phase, setPhase] = useState<Phase>('loading');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [live, setLive] = useState<LiveAttempt | null>(null);
  const [openedOffline, setOpenedOffline] = useState(false);
  const [answers, setAnswers] = useState<Record<string, string | null>>({});
  const [index, setIndex] = useState(0);
  const [endsAt, setEndsAt] = useState('');
  const [snap, setSnap] = useState<EngineSnapshot | null>(null);
  const [now, setNow] = useState(0);
  const [confirm, setConfirm] = useState(false);
  const [announce, setAnnounce] = useState('');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [done, setDone] = useState<{ title: string; message: string } | null>(null);

  const markEnded = useCallback(
    (title: string, message: string) => {
      engineRef.current?.stop();
      backup.clear(attemptId);
      setDone({ title, message });
      setPhase('done');
    },
    [backup, attemptId],
  );

  // ---------------------------------------------------------------- load: from the start response, the server, or (offline) this device
  useEffect(() => {
    let cancelled = false;
    setPhase('loading');
    setLoadError(null);
    backup.sweep();

    const initialise = (resp: LiveAttempt, offline: boolean) => {
      const fromServer: Record<string, string | null> = {};
      for (const a of resp.answers) fromServer[a.questionId] = a.selectedOptionId;
      const unsent = backup.loadPending(attemptId);
      // Choices the server never acknowledged win; everything else follows the server (offline: this device's copy fills the gaps).
      const merged = offline ? { ...fromServer, ...backup.loadAnswers(attemptId), ...unsent } : { ...fromServer, ...unsent };
      const pendingInit: PendingValues = {};
      for (const [q, v] of Object.entries(unsent)) if ((fromServer[q] ?? null) !== v) pendingInit[q] = v;

      answersRef.current = merged;
      backup.saveAnswers(attemptId, merged);
      clock.sync(resp.serverNow);

      const ports: EnginePorts = {
        save: (seq, ans) => api.save(attemptId, seq, ans),
        persist: (p) => backup.savePending(attemptId, p),
        now: () => Date.now(),
        setTimer: (fn, ms) => window.setTimeout(fn, ms),
        clearTimer: (h) => window.clearTimeout(h as number),
        random: () => Math.random(),
        onChange: (s) => setSnap(s),
        onSaved: (r) => {
          clock.sync(r.serverNow); // the timer follows the server, and any extension the teacher grants
          setEndsAt(r.endsAt);
        },
        onFinished: (code) => {
          if (submitting.current) return; // the student's own submit is running and will show the outcome
          markEnded('Your exam has ended', code === 'TIME_UP' ? 'Time is up. The answers saved so far have been submitted.' : 'This attempt has already been submitted.');
        },
      };
      engineRef.current = new AutosaveEngine(ports, { lastSeq: resp.attempt.lastSeq, pending: pendingInit }, configRef.current ? { ...DEFAULT_CONFIG, ...configRef.current } : DEFAULT_CONFIG);
      setLive(resp);
      setAnswers(merged);
      setEndsAt(resp.attempt.endsAt);
      setNow(clock.now());
      setOpenedOffline(offline);
      setSnap(engineRef.current.snapshot());
      setPhase('exam');
    };

    void (async () => {
      let resp: AttemptResponse | null = takeBootstrap(attemptId);
      let offline = false;
      if (!resp) {
        try {
          resp = await api.attempt(attemptId);
        } catch (e) {
          // No connection while (re)opening the page: use the copy kept on this device, if there is one.
          const cached = e instanceof ApiError && e.isNetwork ? backup.loadPayload<LiveAttempt>(attemptId) : null;
          if (cached) {
            resp = { ...cached.payload, serverNow: new Date(Date.parse(cached.payload.serverNow) + (Date.now() - cached.savedAt)).toISOString() };
            offline = true;
          } else {
            if (!cancelled) {
              setLoadError(messageOf(e));
              setPhase('error');
            }
            return;
          }
        }
      }
      if (cancelled || resp === null) return;
      if (!isLive(resp)) {
        markEnded('Your exam has been submitted', resp.attempt.status === 'auto_submitted' ? 'Time ended and your saved answers were submitted.' : 'Your answers were submitted.');
        return;
      }
      backup.savePayload(attemptId, resp);
      initialise(resp, offline);
    })();

    return () => {
      cancelled = true;
      engineRef.current?.stop(); // the device copy stays: the attempt is still running
      engineRef.current = null;
    };
  }, [attemptId, backup, clock, markEnded, reloadKey]);

  // ---------------------------------------------------------------- the clock on screen (display only: the server decides)
  const running = phase === 'exam' || phase === 'submitting' || phase === 'submit_failed';
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => setNow(clock.now()), 1000);
    return () => window.clearInterval(id);
  }, [running, clock]);

  const remaining = endsAt ? Date.parse(endsAt) - now : Number.POSITIVE_INFINITY;
  const minutesLeft = Math.ceil(remaining / 60_000);
  useEffect(() => {
    if (phase === 'exam' && (minutesLeft === 10 || minutesLeft === 5 || minutesLeft === 1)) setAnnounce(`${minutesLeft} ${minutesLeft === 1 ? 'minute' : 'minutes'} remaining`);
  }, [minutesLeft, phase]);

  // ---------------------------------------------------------------- ask the server what the time and state really are
  const resync = useCallback(async (): Promise<'continue' | 'unknown' | 'ended'> => {
    try {
      const r = await api.attempt(attemptId);
      clock.sync(r.serverNow);
      if (!isLive(r)) {
        markEnded('Your exam has ended', r.attempt.status === 'auto_submitted' ? 'Time ended and your saved answers were submitted.' : 'Your answers were submitted.');
        return 'ended';
      }
      setEndsAt(r.attempt.endsAt);
      setNow(clock.now());
      return clock.remainingMs(r.attempt.endsAt) > 0 ? 'continue' : 'unknown';
    } catch {
      return 'unknown';
    }
  }, [attemptId, clock, markEnded]);

  // ---------------------------------------------------------------- submit (by the student, or when the time is up)
  const finishExam = useCallback(
    async (byTime: boolean) => {
      const engine = engineRef.current;
      if (!engine || submitting.current) return;
      submitting.current = true;
      endedByTime.current = byTime;
      setConfirm(false);
      setSubmitError(null);
      setPhase('submitting');
      try {
        // Try to deliver any unsent answers first, then submit the rest together with the request.
        await Promise.race([engine.flush(), new Promise<boolean>((r) => window.setTimeout(() => r(false), 6000))]);
        const payload = engine.submitPayload();
        const r = await api.submit(attemptId, payload ?? {});
        engine.complete();
        markEnded(
          r.lateRejected ? 'Time was up' : 'Your exam has been submitted',
          r.lateRejected ? 'Your exam was submitted automatically with the answers saved before time ended.' : 'Your answers were submitted. Your result will appear under "My results" when your teacher releases it.',
        );
      } catch (e) {
        if (e instanceof ApiError && e.status === 409 && e.code === 'ATTEMPT_FINISHED') markEnded('Your exam has been submitted', 'Your answers were already submitted.');
        else {
          setSubmitError(messageOf(e));
          setPhase('submit_failed');
        }
      } finally {
        submitting.current = false;
      }
    },
    [attemptId, markEnded],
  );

  // Time is up on the screen: check with the server first (a teacher may have extended the time, or this device's clock may be off).
  useEffect(() => {
    if (phase !== 'exam' || !endsAt || remaining > 0 || timeUpHandled.current) return;
    timeUpHandled.current = true;
    void (async () => {
      const outcome = await resync();
      if (outcome === 'continue') timeUpHandled.current = false;
      else if (outcome === 'unknown') await finishExam(true);
    })();
  }, [phase, endsAt, remaining, resync, finishExam]);

  // After time ran out, keep trying to submit until it works.
  useEffect(() => {
    if (phase !== 'submit_failed' || !endedByTime.current) return;
    const id = window.setTimeout(() => void finishExam(true), 5000);
    return () => window.clearTimeout(id);
  }, [phase, finishExam]);

  // ---------------------------------------------------------------- reconnect, tab visible, leaving the page
  useEffect(() => {
    if (!running) return;
    const wake = () => {
      engineRef.current?.kick();
      void resync();
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') wake();
    };
    const onLeave = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = ''; // the browser asks "leave this page?"
    };
    window.addEventListener('online', wake);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('beforeunload', onLeave);
    const every2min = window.setInterval(() => {
      if (document.visibilityState === 'visible') void resync();
    }, 120_000);
    return () => {
      window.removeEventListener('online', wake);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('beforeunload', onLeave);
      window.clearInterval(every2min);
    };
  }, [running, resync]);

  // ---------------------------------------------------------------- choosing an answer
  const choose = (questionId: string, optionId: string | null) => {
    const next = { ...answersRef.current, [questionId]: optionId };
    answersRef.current = next;
    setAnswers(next);
    backup.saveAnswers(attemptId, next); // this device first...
    engineRef.current?.setAnswer(questionId, optionId); // ...then the server (batched, cumulative, retried)
  };

  // ---------------------------------------------------------------- screens
  if (phase === 'loading') {
    return (
      <Layout title="Exam" minimal>
        <Spinner label="Opening your exam..." />
      </Layout>
    );
  }
  if (phase === 'error') {
    return (
      <Layout title="Exam" minimal>
        <Alert>{loadError}</Alert>
        <p>
          <button type="button" className="btn btn-primary" onClick={() => setReloadKey((k) => k + 1)}>
            Try again
          </button>{' '}
          <Link to="/" className="btn">
            Back to my quizzes
          </Link>
        </p>
      </Layout>
    );
  }
  if (phase === 'done' || !live) {
    return (
      <Layout title="Exam finished" minimal>
        <div className="card card-narrow">
          <h1>{done?.title ?? 'Your exam has ended'}</h1>
          <p>{done?.message ?? ''}</p>
          <Link to="/" className="btn btn-primary">
            Back to my quizzes
          </Link>
        </div>
      </Layout>
    );
  }

  const questions = [...live.questions].sort((a, b) => a.sequence - b.sequence);
  const q = questions[Math.min(index, questions.length - 1)];
  if (!q) return null;
  const answeredCount = questions.filter((x) => answers[x.questionId]).length;
  const view = saveView(snap);
  const timerClass = remaining <= 60_000 ? 'timer-danger' : remaining <= 5 * 60_000 ? 'timer-warn' : '';

  return (
    <Layout title={live.quiz.title} minimal>
      <div className="exam">
        <div className="exam-bar">
          <div>
            <h1 className="exam-title">{live.quiz.title}</h1>
            <p className="muted">
              Question {index + 1} of {questions.length} - {answeredCount} answered
            </p>
          </div>
          <div className={`timer ${timerClass}`} role="timer" aria-label="Time remaining">
            {Number.isFinite(remaining) ? formatCountdown(remaining) : '--:--'}
          </div>
        </div>
        <div className="sr-only" aria-live="polite">
          {announce}
        </div>

        <div className={`savebar savebar-${view.tone}`} role="status" aria-live="polite">
          <span className="dot" aria-hidden="true" /> {view.text}
        </div>
        {openedOffline ? <Alert kind="warn">This exam was opened from the copy on this device because the server could not be reached. Your answers will be sent when the connection returns.</Alert> : null}
        {!backup.healthy ? <Alert kind="warn">This browser cannot keep a copy of your answers on this device. Keep your connection stable.</Alert> : null}

        <div className="exam-body">
          <nav aria-label="Questions" className="navigator">
            {questions.map((x, i) => {
              const isAnswered = Boolean(answers[x.questionId]);
              return (
                <button
                  key={x.questionId}
                  type="button"
                  className={`nav-q${isAnswered ? ' answered' : ''}${i === index ? ' current' : ''}`}
                  aria-current={i === index ? 'step' : undefined}
                  aria-label={`Question ${i + 1}, ${isAnswered ? 'answered' : 'not answered'}`}
                  onClick={() => setIndex(i)}
                >
                  {i + 1}
                </button>
              );
            })}
          </nav>

          <section className="question-panel" aria-labelledby="q-title">
            <h2 id="q-title" className="sr-only">
              Question {index + 1}
            </h2>
            <p className="q-text prewrap">{q.text}</p>
            <p className="muted">
              {q.marks} {q.marks === 1 ? 'mark' : 'marks'}
            </p>
            <fieldset className="options">
              <legend className="sr-only">Choose one answer</legend>
              {q.options.map((o) => (
                <label key={o.optionId} className={`option${answers[q.questionId] === o.optionId ? ' selected' : ''}`}>
                  <input type="radio" name={`q-${q.questionId}`} value={o.optionId} checked={answers[q.questionId] === o.optionId} onChange={() => choose(q.questionId, o.optionId)} />
                  <span>{o.text}</span>
                </label>
              ))}
            </fieldset>
            {answers[q.questionId] ? (
              <button type="button" className="btn btn-quiet" onClick={() => choose(q.questionId, null)}>
                Clear my answer
              </button>
            ) : null}
          </section>
        </div>

        <div className="exam-actions">
          <button type="button" className="btn" disabled={index === 0} onClick={() => setIndex((i) => Math.max(0, i - 1))}>
            Previous
          </button>
          <button type="button" className="btn" disabled={index >= questions.length - 1} onClick={() => setIndex((i) => Math.min(questions.length - 1, i + 1))}>
            Next
          </button>
          <span className="spacer" />
          <button type="button" className="btn btn-primary" onClick={() => setConfirm(true)} disabled={phase !== 'exam'}>
            Submit exam
          </button>
        </div>
      </div>

      {confirm ? <ConfirmDialog answered={answeredCount} total={questions.length} onCancel={() => setConfirm(false)} onConfirm={() => void finishExam(false)} /> : null}

      {phase === 'submitting' ? (
        <div className="overlay">
          <div className="dialog" role="alertdialog" aria-modal="true" aria-labelledby="sub-title">
            <h2 id="sub-title">Submitting...</h2>
            <Spinner label="Sending your answers. Please do not close this page." />
          </div>
        </div>
      ) : null}

      {phase === 'submit_failed' ? (
        <div className="overlay">
          <div className="dialog" role="alertdialog" aria-modal="true" aria-labelledby="fail-title">
            <h2 id="fail-title">Could not submit yet</h2>
            <Alert>{submitError}</Alert>
            <p>Your answers are safe on this device.{endedByTime.current ? ' Trying again automatically.' : ''}</p>
            <div className="dialog-actions">
              {!endedByTime.current ? (
                <button type="button" className="btn" onClick={() => setPhase('exam')}>
                  Back to the exam
                </button>
              ) : null}
              <button type="button" className="btn btn-primary" onClick={() => void finishExam(endedByTime.current)}>
                Try again now
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </Layout>
  );
}
