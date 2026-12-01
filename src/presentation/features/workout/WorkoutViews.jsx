import { DEFAULT_REST_SECONDS } from '../../../domain/training/training-defaults.js';
import { DurField } from '../../shared/DurField.jsx';
import { ExercisePicker } from '../../shared/ExercisePicker.jsx';
import { ExerciseDetail, NewExerciseForm } from '../exercises/ExerciseViews.jsx';
import React from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { exerciseComparisons, matchingSet, predictGhost, summarizeSession } from '../../../domain/training/workout-intelligence.js';
import { computePlates, epley, findLastEntryForExercise, inheritSet, platesSummary, swapEntryExercise } from '../../../domain/exercises/exercise-utils.js';
import { ArrowLeft, ArrowLeftRight, ArrowUp, Check, ChevronDown, Dumbbell, Edit2, MessageSquare, Pencil, Play, Plus, RotateCcw, Save, SkipForward, Timer, Trash2, X } from 'lucide-react';
import { completedSets, sessionVolume } from '../../../domain/training/session-utils.js';
import { routineDraftFromSession } from '../../../domain/training/routine-from-session.js';
import { fmtDur, formatLong, formatShort, formatTime, parseDur, sessionDuration } from '../../shared/formatters.js';
import { MUSCLE_GROUPS, exerciseMatches } from '../../../domain/exercises/catalog.js';
import { detectSetRecords, setProgress } from '../../../domain/training/records.js';
import { volumeComparison } from '../../../domain/training/motivation.js';
import { GoalCelebration, RecordCelebration } from '../motivation/MotivationUI.jsx';
import { adjustRestTimer, createRestTimer, restSecondsLeft } from '../../../domain/training/rest-timer.js';
import { closeRestNotification, showRestNotification } from '../../../infrastructure/notifications/rest-notification.js';
import { SupersetBadge, SupersetControls } from '../../shared/SupersetControls.jsx';
import { RestChip, RestEditor } from '../../shared/RestSettings.jsx';
import { useBackGuard, useBackLayer } from '../../shared/BrowserNavigation.jsx';
import { joinSuperset, splitSuperset, moveTrainingEntry, moveTrainingBlock, normalizeSupersets, supersetInfo, trainingBlocks, updateTrainingEntry, restDetailAfterSet, nextSupersetSet } from '../../../domain/training/supersets.js';
import { DragHandle, useDragReorder } from '../../shared/DragReorder.jsx';
import { cancelRestChime, finishRestChime, scheduleRestChime, unlockAudio } from '../../../infrastructure/audio/rest-sound.js';

export function WorkoutSession({ mode, session, setSession, exercises, exMap, onCreateExercise, onFinish, onCancel, previousSessions, plateConfig, showConfirm, finishing = false }) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [replaceIndex, setReplaceIndex] = useState(null);
  const [creatingExercise, setCreatingExercise] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [inputError, setInputError] = useState('');
  const [recordAlert, setRecordAlert] = useState(null);
  const closeRecordAlert = useCallback(() => setRecordAlert(null), []);
  const recordEditTimer = useRef(null);
  useEffect(() => () => clearTimeout(recordEditTimer.current), []);
  const [elapsed, setElapsed] = useState(0);
  const isEdit = mode === 'edit';
  useBackGuard(isEdit, () => { onCancel(); return true; });
  useBackLayer(creatingExercise, () => { setCreatingExercise(false); setPickerOpen(true); });
  const [now, setNow] = useState(Date.now);
  const [pageVisible, setPageVisible] = useState(() => document.visibilityState === 'visible');
  const [notificationState, setNotificationState] = useState('idle');
  const restTimer = isEdit ? null : session.restTimer;
  const restRemaining = restSecondsLeft(restTimer, now);
  const [showSessionNotes, setShowSessionNotes] = useState(!!session.notes);

  const publishRestNotification = (timer, requestPermission = false) => {
    setNotificationState('pending');
    void showRestNotification(timer, requestPermission).then(result => {
      if (result.status !== 'cancelled') setNotificationState(result.status);
    });
  };

  // Live timer (active mode only)
  useEffect(() => {
    if (isEdit) {
      setElapsed(session.duration || 0);
      return;
    }
    const tick = () => setElapsed(Math.round((Date.now() - session.startedAt) / 1000));
    tick();
    const i = setInterval(tick, 1000);
    return () => clearInterval(i);
  }, [session.startedAt, session.duration, isEdit]);

  // Wall-clock deadline survives throttled background tabs and app restarts.
  useEffect(() => {
    const tick = () => {
      setNow(Date.now());
      setPageVisible(document.visibilityState === 'visible');
    };
    const interval = setInterval(tick, 1000);
    document.addEventListener('visibilitychange', tick);
    window.addEventListener('focus', tick);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', tick);
      window.removeEventListener('focus', tick);
    };
  }, []);

  useEffect(() => {
    if (!restTimer || restRemaining > 0 || !pageVisible) return;
    setSession(current => current.restTimer?.endsAt === restTimer.endsAt
      ? { ...current, restTimer: null } : current);
    void closeRestNotification();
    finishRestChime(restTimer.endsAt, { late: now - restTimer.endsAt >= 15000 });
    vibrateRestEnd(now - restTimer.endsAt < 15000);
  }, [restTimer, restRemaining, pageVisible, now, setSession]);

  useEffect(() => {
    if (isEdit || !restTimer || restSecondsLeft(restTimer) === 0 ||
        typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    publishRestNotification(restTimer);
  // A restored session needs to restore its notification once on mount.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const beginRest = (seconds, exerciseName, progress = null) => {
    if (seconds <= 0) return;
    const timer = { ...createRestTimer(seconds, exerciseName), ...(progress ? { progress } : {}) };
    unlockAudio();
    scheduleRestChime(timer.endsAt);
    setNow(Date.now());
    setSession(current => ({ ...current, restTimer: timer }));
    publishRestNotification(timer, true);
  };

  const startRest = (entryIndex) => {
    const entry = session.entries[entryIndex];
    const ex = exMap[entry.exerciseId];
    const seconds = entry?.restSeconds || 0;
    if (seconds <= 0) return;
    beginRest(seconds, supersetInfo(session.entries, entryIndex) ? 'Superserie' : ex?.name || '');
  };

  const dismissRest = () => {
    cancelRestChime();
    setSession(current => ({ ...current, restTimer: null }));
    void closeRestNotification();
  };
  const adjustRest = delta => {
    const timer = adjustRestTimer(restTimer, delta);
    unlockAudio();
    if (timer) scheduleRestChime(timer.endsAt);
    else cancelRestChime();
    setNow(Date.now());
    setSession(current => ({ ...current, restTimer: timer }));
    if (timer) publishRestNotification(timer);
    else void closeRestNotification();
  };

  const addExercise = ex => {
    setSession(s => {
      const last = findLastEntryForExercise(ex.id, previousSessions);
      // If we found history, mirror the previous session's set count and
      // pre-fill weight/reps/etc per set. Otherwise create one empty set
      // as before.
      const sets = (last && last.sets?.length)
        ? last.sets.map(ps => inheritSet(ex, ps, null))
        : [defaultSet(ex)];
      return {
        ...s,
        entries: [...s.entries, {
          exerciseId: ex.id,
          restSeconds: DEFAULT_REST_SECONDS,
          notes: '',
          sets,
        }],
      };
    });
    setPickerOpen(false);
  };

  const removeEntry = (idx) => {
    showConfirm({
      title: 'Quitar ejercicio',
      body: `Se eliminará este ejercicio y sus series del entrenamiento.`,
      confirmLabel: 'Quitar',
      danger: true,
      onConfirm: () => setSession(s => ({ ...s, entries: normalizeSupersets(s.entries.filter((_, i) => i !== idx)) })),
    });
  };

  const moveEntry = (idx, dir) => {
    setSession(s => ({ ...s, entries: moveTrainingEntry(s.entries, idx, dir) }));
  };

  const blocks = trainingBlocks(session.entries);
  const blockOf = index => blocks.findIndex(block => index >= block.start && index <= block.end);
  const reorder = useDragReorder({
    blocks: blocks.map(block => {
      const members = session.entries.slice(block.start, block.end + 1).map(e => exMap[e.exerciseId]);
      const info = supersetInfo(session.entries, block.start);
      return { key: `${block.start}-${session.entries[block.start].exerciseId}`,
        title: members.map(ex => ex?.name || '?').join(' + ').toUpperCase(),
        subtitle: info ? `Superserie ${info.number}` : (MUSCLE_GROUPS[members[0]?.muscleGroup] || members[0]?.muscleGroup || '') };
    }),
    onReorder: (from, to) => setSession(s => ({ ...s, entries: moveTrainingBlock(s.entries, from, to) })),
  });

  const replaceEntry = (idx, ex) => {
    const entry = session.entries[idx];
    setReplaceIndex(null);
    if (!entry || entry.exerciseId === ex.id) return;
    const apply = () => setSession(s => ({ ...s,
      entries: s.entries.map((e, i) => i !== idx ? e : swapEntryExercise(e, ex, previousSessions)) }));
    if (entry.sets.some(set => set.done)) {
      showConfirm({
        title: 'Cambiar ejercicio',
        body: `Las series ya completadas de ${exMap[entry.exerciseId]?.name || 'este ejercicio'} se perderán.`,
        confirmLabel: 'Cambiar',
        danger: true,
        onConfirm: apply,
      });
    } else apply();
  };

  const updateEntry = (idx, patch) => {
    setSession(s => ({
      ...s,
      entries: updateTrainingEntry(s.entries, idx, patch),
    }));
  };

  const updateSet = (entryIdx, setIdx, patch) => {
    const entry = session.entries[entryIdx];
    const previous = entry?.sets[setIdx];
    if (!previous) return false;
    const next = { ...previous, ...patch };
    if (patch.done === true && !validCompletedSet(next, exMap[entry.exerciseId]?.type)) {
      setInputError('Completa los valores reales antes de marcar la serie.');
      return false;
    }
    setInputError('');
    const setBecameDone = patch.done === true && !previous.done;
    const performanceChanged = ['weight', 'reps', 'distance', 'duration']
      .some(field => Object.hasOwn(patch, field) && patch[field] !== previous[field]);
    if (performanceChanged || Object.hasOwn(patch, 'done')) {
      clearTimeout(recordEditTimer.current);
      recordEditTimer.current = null;
    }
    const refreshRecords = !isEdit && (setBecameDone || (previous.done && performanceChanged));
    const records = refreshRecords ? detectSetRecords({
      exercise: exMap[entry.exerciseId], set: { ...next, done: true },
      previousSessions, currentSession: session, entryIndex: entryIdx, setIndex: setIdx,
    }) : previous.personalRecords || [];
    const recordSnapshot = { weight: next.weight, reps: next.reps,
      distance: next.distance, duration: next.duration };
    const samePerformance = previous.recordSnapshot &&
      Object.keys(recordSnapshot).every(key => previous.recordSnapshot[key] === recordSnapshot[key]);
    const ghost = setBecameDone && !isEdit ? predictGhost({
      exercise: exMap[entry.exerciseId], setIndex: setIdx,
      sessions: previousSessions, routineId: session.routineId,
      targetSet: previous, currentEntry: entry,
    }) : previous.ghost;
    setSession(s => ({
      ...s,
      entries: s.entries.map((e, ei) => ei !== entryIdx ? e : {
        ...e,
        sets: e.sets.map((st, si) => {
          if (si !== setIdx) return st;
          return { ...st, ...patch, ...(setBecameDone && ghost ? { ghost } : {}),
            ...(refreshRecords ? { personalRecords: records, recordSnapshot } : {}) };
        }),
      }),
    }));
    if (!isEdit && records.length && !samePerformance && (setBecameDone || (previous.done && performanceChanged))) {
      const alert = { exerciseName: exMap[entry.exerciseId]?.name || entry.exerciseId,
        records, id: `${session.id}-${entryIdx}-${setIdx}-${Date.now()}` };
      if (setBecameDone) setRecordAlert(alert);
      else recordEditTimer.current = setTimeout(() => setRecordAlert(alert), 700);
    }
    if (setBecameDone && !isEdit) {
      const updated = session.entries.map((e, i) => i !== entryIdx ? e : {
        ...e, sets: e.sets.map((set, si) => si === setIdx ? next : set),
      });
      const rest = restDetailAfterSet(updated, entryIdx, setIdx);
      // Beating the same set of last time shows on the rest timer.
      const reference = exerciseComparisons(previousSessions, entry.exerciseId, session.routineId).preferred;
      const gain = setProgress(next, matchingSet(reference?.entry, setIdx), exMap[entry.exerciseId]?.type);
      const progress = gain ? { setNumber: setIdx + 1, gain, date: reference.session.date,
        exerciseName: exMap[entry.exerciseId]?.name || '' } : null;
      // Mid-superset, the label says which exercise comes next.
      const upcoming = rest.transition ? nextSupersetSet(updated, entryIdx) : null;
      const label = upcoming ? `Cambio → ${exMap[updated[upcoming.entryIndex].exerciseId]?.name || ''}`
        : supersetInfo(updated, entryIdx) ? 'Superserie' : exMap[entry.exerciseId]?.name || '';
      if (rest.seconds > 0) beginRest(rest.seconds, label, progress);
    }
    return true;
  };

  const addSet = entryIdx => {
    setSession(s => ({
      ...s,
      entries: s.entries.map((e, ei) => {
        if (ei !== entryIdx) return e;
        const ex = exMap[e.exerciseId];
        const last = e.sets[e.sets.length - 1] || {};
        // Inherit weight/reps but reset done; preserve targets if existed
        const newSet = {
          ...defaultSet(ex),
          weight: last.weight ?? '',
          reps: last.reps ?? '',
          distance: last.distance ?? '',
          duration: last.duration ?? 0,
          repsMin: last.repsMin ?? null,
          repsMax: last.repsMax ?? null,
          rir: last.rir ?? null,
          done: false,
        };
        return { ...e, sets: [...e.sets, newSet] };
      }),
    }));
  };

  const removeSet = (entryIdx, setIdx) => {
    setSession(s => ({
      ...s,
      entries: s.entries.map((e, ei) => ei !== entryIdx ? e : { ...e, sets: e.sets.filter((_, i) => i !== setIdx) }),
    }));
  };

  const updateDuration = (newDur) => {
    setSession(s => ({ ...s, duration: newDur }));
    setElapsed(newDur);
  };

  const updateDate = (newIso) => {
    setSession(s => ({ ...s, date: newIso }));
  };

  return (
    <div className="min-h-screen flex flex-col">
      <header className="sticky top-0 bg-zinc-950/95 backdrop-blur-md border-b border-zinc-800 z-20">
        <div className="px-5 py-3 flex items-center justify-between">
          <button onClick={onCancel} className="text-zinc-400 hover:text-zinc-200 p-1 -ml-1" aria-label="Cerrar">
            <X className="w-5 h-5" />
          </button>
          <div className="flex items-center gap-2 font-mono text-lg text-lime-300">
            {isEdit ? (
              <DurationInput value={elapsed} onChange={updateDuration} />
            ) : (
              <><Timer className="w-4 h-4" />{fmtDur(elapsed)}</>
            )}
          </div>
          <button
            onClick={onFinish}
            disabled={session.entries.length === 0 || finishing}
            className="bg-lime-300 disabled:bg-zinc-800 disabled:text-zinc-600 text-zinc-950 px-4 py-1.5 rounded-full text-sm font-bold flex items-center gap-1 hover:bg-lime-400 transition"
          >
            {isEdit ? <><Save className="w-4 h-4" strokeWidth={3} /> GUARDAR</> : <><Check className="w-4 h-4" strokeWidth={3} /> FIN</>}
          </button>
        </div>
        <div className="px-5 pb-3">
          {editingName ? (
            <input
              autoFocus
              value={session.name}
              onChange={e => setSession(s => ({ ...s, name: e.target.value }))}
              onBlur={() => setEditingName(false)}
              onKeyDown={e => e.key === 'Enter' && setEditingName(false)}
              className="bg-zinc-900 border border-zinc-700 rounded px-2 py-1 font-display text-2xl w-full"
            />
          ) : (
            <button onClick={() => setEditingName(true)} className="font-display text-3xl text-zinc-100 leading-none flex items-center gap-2 group">
              {session.name} <Edit2 className="w-4 h-4 text-zinc-600 group-hover:text-zinc-400" />
            </button>
          )}
          {isEdit && (
            <div className="mt-2">
              <input
                type="datetime-local"
                value={toLocalInput(session.date)}
                onChange={e => updateDate(fromLocalInput(e.target.value))}
                className="bg-zinc-900 border border-zinc-800 rounded px-2 py-1 text-xs font-mono text-zinc-400 outline-none focus:border-lime-300/50"
              />
            </div>
          )}
        </div>
      </header>

      <div className="flex-1 p-5 space-y-4">
        {inputError && <div role="alert" className="text-xs text-red-300">{inputError}</div>}
        {session.entries.length === 0 && (
          <div className="text-center py-12 text-zinc-500">
            <Dumbbell className="w-10 h-10 mx-auto mb-3 opacity-40" />
            <div className="text-sm">Añade tu primer ejercicio para empezar.</div>
          </div>
        )}

        {session.entries.map((entry, ei) => {
          const ex = exMap[entry.exerciseId];
          if (!ex) return null;
          return (
            <ExerciseEntryCard
              key={ei}
              entry={entry}
              exercise={ex}
              routineId={session.routineId}
              showGhost={!isEdit}
              previousSessions={previousSessions}
              plateConfig={plateConfig}
              isFirst={(supersetInfo(session.entries, ei)?.start ?? ei) === 0}
              isLast={(supersetInfo(session.entries, ei)?.end ?? ei) === session.entries.length - 1}
              superset={!!supersetInfo(session.entries, ei)}
              supersetControls={<SupersetControls entries={session.entries} index={ei} exMap={exMap}
                next={isEdit ? null : nextSupersetSet(session.entries, ei)}
                onJoin={() => { dismissRest(); setSession(s => ({ ...s, entries: joinSuperset(s.entries, ei, `ss_${Date.now()}`) })); }}
                onSplit={() => { dismissRest(); setSession(s => ({ ...s, entries: splitSuperset(s.entries, ei) })); }} />}
              onAddSet={() => addSet(ei)}
              onUpdateSet={(si, patch) => updateSet(ei, si, patch)}
              onRemoveSet={si => removeSet(ei, si)}
              onUpdateEntry={patch => updateEntry(ei, patch)}
              onRemove={() => removeEntry(ei)}
              onReplace={() => setReplaceIndex(ei)}
              dragProps={reorder.handleProps(blockOf(ei))}
              onMoveUp={() => moveEntry(ei, -1)}
              onMoveDown={() => moveEntry(ei, +1)}
              onStartRestNow={isEdit ? null : () => startRest(ei)}
              showConfirm={showConfirm}
            />
          );
        })}

        <button
          onClick={() => setPickerOpen(true)}
          className="w-full border-2 border-dashed border-zinc-700 hover:border-lime-300 hover:bg-lime-300/5 rounded-2xl py-6 text-zinc-400 hover:text-lime-300 transition flex flex-col items-center gap-1 font-bold"
        >
          <Plus className="w-6 h-6" /> AÑADIR EJERCICIO
        </button>

        {/* Session notes */}
        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl overflow-hidden">
          <button
            onClick={() => setShowSessionNotes(v => !v)}
            className="w-full flex items-center justify-between p-4 hover:bg-zinc-800/50 transition"
          >
            <div className="flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-zinc-400" />
              <span className="font-bold text-sm">Notas de la sesión</span>
              {session.notes && <span className="text-[10px] bg-lime-300/20 text-lime-300 px-1.5 py-0.5 rounded font-bold">CON NOTAS</span>}
            </div>
            <ChevronDown className={`w-4 h-4 text-zinc-500 transition-transform ${showSessionNotes ? 'rotate-180' : ''}`} />
          </button>
          {showSessionNotes && (
            <div className="px-4 pb-4">
              {session.routineNotes && <p className="text-[11px] text-zinc-500 italic mb-2 whitespace-pre-wrap">Rutina: {session.routineNotes}</p>}
              <textarea
                value={session.notes || ''}
                onChange={e => setSession(s => ({ ...s, notes: e.target.value }))}
                placeholder="Cómo te has sentido, energía, sueño, comentarios generales..."
                rows={3}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-sm outline-none focus:border-lime-300/50 resize-none"
              />
            </div>
          )}
        </div>

      </div>

      {replaceIndex != null && (
        <ExercisePicker exercises={exercises} title="CAMBIAR POR"
          currentId={session.entries[replaceIndex]?.exerciseId}
          onPick={ex => replaceEntry(replaceIndex, ex)} onClose={() => setReplaceIndex(null)} />
      )}
      {reorder.overlay}
      {pickerOpen && (
        <ExercisePicker exercises={exercises} onPick={addExercise} onClose={() => setPickerOpen(false)}
          onCreate={() => { setPickerOpen(false); setCreatingExercise(true); }} />
      )}
      {creatingExercise && <div className="fixed inset-0 z-50 overflow-y-auto bg-zinc-950">
        <div className="max-w-md mx-auto">
          <NewExerciseForm onCancel={() => { setCreatingExercise(false); setPickerOpen(true); }}
            onSave={async values => {
              const created = await onCreateExercise(values);
              if (created) {
                addExercise(created);
                setCreatingExercise(false);
              }
              return created;
            }} />
        </div>
      </div>}

      <RecordCelebration alert={recordAlert} onClose={closeRecordAlert} />

      {restTimer && restRemaining > 0 && (
        <RestTimerWidget
          timer={{ ...restTimer, secondsLeft: restRemaining }}
          notificationState={notificationState}
          onEnableNotification={() => publishRestNotification(restTimer, true)}
          onDismiss={dismissRest}
          onAdjust={adjustRest}
        />
      )}
    </div>
  );
}

export function validCompletedSet(set, type) {
  const isPositive = value => value !== '' && value !== null && value !== undefined &&
    Number.isFinite(Number(value)) && Number(value) > 0;
  if (type === 'weight_reps') return isPositive(set.weight) && isPositive(set.reps);
  if (type === 'reps') return isPositive(set.reps);
  if (type === 'distance_duration') return isPositive(set.distance) && isPositive(set.duration);
  if (type === 'duration') return isPositive(set.duration);
  return false;
}

export function setBrief(set, type) {
  if (!set) return '—';
  if (type === 'weight_reps') return `${set.weight ?? '—'} kg × ${set.reps ?? '—'}${set.rir != null ? ` @${set.rir}` : ''}`;
  if (type === 'reps') return `${set.reps ?? '—'} reps${set.rir != null ? ` @${set.rir}` : ''}`;
  if (type === 'distance_duration') return `${set.distance ?? '—'} · ${set.duration ? fmtDur(set.duration) : '—'}`;
  return set.duration ? fmtDur(set.duration) : '—';
}

// Date input helpers
export function toLocalInput(iso) {
  const d = new Date(iso);
  const pad = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
export function fromLocalInput(str) {
  if (!str) return new Date().toISOString();
  return new Date(str).toISOString();
}

// Editable duration input (mm:ss or h:mm:ss)
export function DurationInput({ value, onChange }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(fmtDur(value));
  useEffect(() => { if (!editing) setText(fmtDur(value)); }, [value, editing]);
  if (editing) {
    return (
      <input
        autoFocus
        value={text}
        onChange={e => setText(e.target.value)}
        onBlur={() => { onChange(parseDur(text)); setEditing(false); }}
        onKeyDown={e => { if (e.key === 'Enter') { onChange(parseDur(text)); setEditing(false); } }}
        className="bg-zinc-900 border border-zinc-700 rounded px-2 py-0.5 font-mono text-base text-lime-300 w-24 text-center outline-none"
        placeholder="mm:ss"
      />
    );
  }
  return (
    <button onClick={() => setEditing(true)} className="flex items-center gap-2 hover:text-lime-200 transition">
      <Timer className="w-4 h-4" />
      <span>{fmtDur(value)}</span>
      <Edit2 className="w-3 h-3 opacity-50" />
    </button>
  );
}

// Inline duration input — user types raw digits, we only re-format on blur (avoids cursor jump)

function vibrateRestEnd(recent) {
  try { if (recent && navigator.vibrate) navigator.vibrate([200, 80, 200]); } catch {}
}

export function RestTimerWidget({ timer, notificationState, onEnableNotification, onDismiss, onAdjust }) {
  const pct = timer.total > 0 ? ((timer.total - timer.secondsLeft) / timer.total) * 100 : 0;
  const endTime = new Date(timer.endsAt).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  return (
    <div className="fixed bottom-4 left-1/2 -translate-x-1/2 max-w-md w-[calc(100%-1rem)] bg-zinc-900 border border-lime-300/40 rounded-2xl shadow-2xl shadow-lime-300/10 z-40 anim-slide-up overflow-hidden">
      <div className="absolute inset-x-0 top-0 h-1 bg-zinc-800">
        <div className="h-full bg-lime-300 transition-all duration-1000 ease-linear" style={{ width: `${pct}%` }} />
      </div>
      {timer.progress && (
        <div role="status" className="rest-gain flex items-start gap-2 bg-lime-300/10 border-b border-lime-300/20 text-lime-300 text-xs font-semibold px-3 pt-3 pb-2">
          <ArrowUp className="w-3.5 h-3.5 shrink-0 mt-px" strokeWidth={3} />
          <span>
            {(timer.exerciseName === 'Superserie' || timer.exerciseName?.startsWith('Cambio')) && timer.progress.exerciseName ? `${timer.progress.exerciseName} · ` : ''}
            Serie {timer.progress.setNumber} mejor que el {formatShort(timer.progress.date)} · <span className="font-mono">{timer.progress.gain}</span>
          </span>
        </div>
      )}
      <div className={`flex items-center gap-3 p-3 ${timer.progress ? '' : 'pt-4'}`}>
        <div className="bg-lime-300/15 text-lime-300 rounded-full p-2 shrink-0">
          <Timer className="w-5 h-5" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="text-[10px] text-zinc-500 uppercase tracking-wider font-bold">DESCANSO</div>
          <div className="font-mono text-2xl text-lime-300 leading-none">{fmtDur(timer.secondsLeft)}</div>
          {timer.exerciseName && <div className="text-[10px] text-zinc-500 truncate mt-0.5">{timer.exerciseName}</div>}
          <div className="text-[10px] text-zinc-400 mt-1">Termina a las {endTime}</div>
          {notificationState === 'pending' && <div role="status" className="text-[10px] text-zinc-400 mt-1">Enviando aviso…</div>}
          {notificationState === 'shown' && <div role="status" className="text-[10px] text-zinc-400 mt-1">Aviso enviado a las notificaciones del móvil.</div>}
          {['unavailable', 'failed'].includes(notificationState) && <div role="alert" className="text-[10px] text-amber-300 mt-1">
            No se pudo mostrar el aviso fuera de la app, aunque tengas permiso.
          </div>}
          {notificationState === 'denied' && <div className="text-[10px] text-amber-300 mt-1">Las notificaciones están bloqueadas en el navegador.</div>}
          {notificationState === 'unsupported' && <div className="text-[10px] text-amber-300 mt-1">Este navegador no admite avisos fuera de la app.</div>}
          {['idle', 'permission', 'unavailable', 'failed', 'shown'].includes(notificationState) && (
            <button onClick={onEnableNotification} className="text-[10px] text-lime-300 underline mt-1">
              {notificationState === 'shown' ? 'Probar aviso otra vez' : ['failed', 'unavailable'].includes(notificationState)
                ? 'Reintentar aviso' : 'Activar aviso fuera de la app'}
            </button>
          )}
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button onClick={() => onAdjust(-15)} className="bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-bold rounded-full w-8 h-8 flex items-center justify-center">-15</button>
          <button onClick={() => onAdjust(+15)} className="bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-bold rounded-full w-8 h-8 flex items-center justify-center">+15</button>
          <button onClick={onDismiss} className="bg-zinc-800 hover:bg-red-500 text-zinc-200 hover:text-white rounded-full w-8 h-8 flex items-center justify-center" aria-label="Saltar descanso">
            <SkipForward className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

export function defaultSet(ex) {
  if (!ex) return { done: false };
  switch (ex.type) {
    case 'weight_reps': return { weight: '', reps: '', done: false };
    case 'reps': return { reps: '', done: false };
    case 'distance_duration': return { distance: '', duration: 0, done: false };
    case 'duration': return { duration: 0, done: false };
    default: return { done: false };
  }
}

export function ExerciseEntryCard({ entry, exercise, routineId, showGhost, previousSessions, plateConfig, isFirst, isLast, superset, supersetControls, dragProps, onAddSet, onUpdateSet, onRemoveSet, onUpdateEntry, onRemove, onReplace, onMoveUp, onMoveDown, onStartRestNow, showConfirm }) {
  const [showNotes, setShowNotes] = useState(!!entry.notes);
  const [showRestEdit, setShowRestEdit] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  useBackLayer(showHistory, () => setShowHistory(false));
  useEffect(() => {
    if (!showHistory) return;
    const previousFocus = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const dialog = document.querySelector('[role="dialog"][data-exercise-history]');
    dialog?.querySelector('button')?.focus();
    const onKey = event => { if (event.key === 'Escape') setShowHistory(false); };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus();
    };
  }, [showHistory]);

  const comparison = useMemo(() =>
    exerciseComparisons(previousSessions, exercise.id, routineId),
  [previousSessions, exercise.id, routineId]);
  const lastSession = comparison.preferred
    ? { date: comparison.preferred.session.date, sets: comparison.preferred.entry.sets } : null;

  // Plate breakdown only makes sense for barbell weight-rep work.
  const showPlates = exercise.type === 'weight_reps' && exercise.equipment === 'Barra' && !!plateConfig;

  return (
    <div className="bg-zinc-900 border border-zinc-800 rounded-2xl overflow-hidden">
      {showHistory && <div role="dialog" data-exercise-history aria-modal="true" aria-label={`Historial de ${exercise.name}`}
        className="fixed inset-0 z-50 bg-zinc-950/90 backdrop-blur-sm">
        <div className="max-w-md mx-auto h-full overflow-y-auto overscroll-contain bg-zinc-950">
          <ExerciseDetail exercise={exercise} sessions={previousSessions} onBack={() => setShowHistory(false)} />
        </div>
      </div>}
      <div {...dragProps} className="flex items-center justify-between p-4 border-b border-zinc-800 gap-2">
        {!(isFirst && isLast) && <DragHandle onMoveUp={() => !isFirst && onMoveUp()} onMoveDown={() => !isLast && onMoveDown()} />}
        <div className="flex-1 min-w-0">
          <div className="font-display text-xl leading-tight">{exercise.name.toUpperCase()}</div>
          <div className="text-[10px] text-zinc-500 uppercase tracking-wide mt-0.5">
            {MUSCLE_GROUPS[exercise.muscleGroup] || exercise.muscleGroup} • {exercise.equipment}
          </div>
        </div>
        {onReplace && <button onClick={onReplace} className="text-zinc-500 hover:text-lime-300 p-1 shrink-0" aria-label="Cambiar ejercicio">
          <ArrowLeftRight className="w-4 h-4" />
        </button>}
        <button onClick={onRemove} className="text-zinc-500 hover:text-red-400 p-1 shrink-0" aria-label="Quitar ejercicio">
          <Trash2 className="w-4 h-4" />
        </button>
      </div>

      {/* Rest + notes mini-toolbar */}
      {supersetControls}
      <div className="flex items-center gap-1 px-3 pt-3 flex-wrap">
        <button onClick={() => setShowHistory(true)}
          className="text-[10px] uppercase tracking-wider font-bold px-2 py-1 rounded-full bg-zinc-800 text-zinc-300 hover:text-lime-300">
          Historial de series
        </button>
        <RestChip entry={entry} superset={superset} onClick={() => setShowRestEdit(v => !v)} />
        <button
          onClick={() => setShowNotes(v => !v)}
          className={`flex items-center gap-1 text-[10px] uppercase tracking-wider font-bold px-2 py-1 rounded-full transition ${entry.notes ? 'bg-lime-300/15 text-lime-300' : 'bg-zinc-800 text-zinc-400 hover:text-zinc-200'}`}
        >
          <MessageSquare className="w-3 h-3" /> Notas
        </button>
        {entry.restSeconds > 0 && onStartRestNow && (
          <button
            onClick={onStartRestNow}
            className="flex items-center gap-1 text-[10px] uppercase tracking-wider font-bold px-2 py-1 rounded-full bg-zinc-800 text-zinc-400 hover:text-lime-300 transition ml-auto"
          >
            <Play className="w-3 h-3 fill-current" /> Iniciar
          </button>
        )}
      </div>

      {showRestEdit && <RestEditor entry={entry} superset={superset} onUpdate={onUpdateEntry} />}

      {entry.routineNote && (
        <p className="px-3 pt-2 text-[11px] text-zinc-500 italic whitespace-pre-wrap">Rutina: {entry.routineNote}</p>
      )}
      {showNotes && (
        <div className="px-3 pt-2">
          <textarea
            value={entry.notes || ''}
            onChange={e => onUpdateEntry({ notes: e.target.value })}
            placeholder="Notas de hoy para este ejercicio (sensaciones, técnica...). Las verás en el historial de series."
            rows={2}
            className="w-full bg-zinc-800 border border-zinc-700 rounded px-2 py-1.5 text-xs outline-none focus:border-lime-300/50 resize-none"
          />
        </div>
      )}

      <div className="p-3 space-y-1.5 mt-2">
        <SetHeader type={exercise.type} unit={exercise.distanceUnit} />
        {entry.sets.map((s, si) => (
          <SetRow
            key={si}
            idx={si}
            set={s}
            type={exercise.type}
            unit={exercise.distanceUnit}
            previous={matchingSet(comparison.preferred?.entry, si)}
            ghost={showGhost ? (s.done ? s.ghost || null : predictGhost({ exercise, setIndex: si,
              sessions: previousSessions, routineId, targetSet: s, currentEntry: entry })) : null}
            plateConfig={showPlates ? plateConfig : null}
            onUpdate={patch => onUpdateSet(si, patch)}
            onRemove={() => onRemoveSet(si)}
            showConfirm={showConfirm}
          />
        ))}
        <button
          onClick={onAddSet}
          className="w-full text-sm text-zinc-400 hover:text-lime-300 hover:bg-zinc-800 py-2 rounded transition flex items-center justify-center gap-1 mt-2 font-semibold"
        >
          <Plus className="w-4 h-4" /> Añadir serie
        </button>
        <SetComparisonSummary sets={entry.sets} type={exercise.type}
          previousEntry={comparison.preferred?.entry || null} previousDate={lastSession?.date}
          scopeLabel={comparison.scope === 'rutina' ? 'en esta rutina' : '(general)'} />
        {comparison.routine && comparison.general?.session.id !== comparison.routine.session.id && (
          <div className="text-[10px] text-zinc-600 italic text-center">
            Última general: {formatShort(comparison.general.session.date)}
          </div>
        )}
      </div>
    </div>
  );
}

export function SetHeader({ type, unit, editable = true }) {
  const cols = [];
  if (editable) cols.push({ label: '', w: 'w-7' }); // delete column
  cols.push({ label: '#', w: editable ? 'w-5' : 'w-7' });
  if (type === 'weight_reps') {
    cols.push({ label: 'KG', w: 'flex-1' });
    cols.push({ label: 'REPS', w: 'flex-1' });
    cols.push({ label: 'RIR', w: 'w-11' });
  } else if (type === 'reps') {
    cols.push({ label: 'REPS', w: 'flex-1' });
    cols.push({ label: 'RIR', w: 'w-11' });
  } else if (type === 'distance_duration') {
    cols.push({ label: (unit || 'KM').toUpperCase(), w: 'flex-1' });
    cols.push({ label: 'TIEMPO', w: 'flex-1' });
  } else if (type === 'duration') {
    cols.push({ label: 'TIEMPO', w: 'flex-1' });
  }
  cols.push({ label: '', w: 'w-9' }); // check column
  return (
    <div className="flex items-center gap-1.5 text-[10px] text-zinc-500 font-bold tracking-wider px-1">
      {cols.map((c, i) => <div key={i} className={`${c.w} text-center`}>{c.label}</div>)}
    </div>
  );
}

// A completed set's number becomes ★ (record) or ▲ (beat the same set last
// time). The detail lives in the exercise's comparison summary.
export function setMarker(set, previous, type) {
  if (!set?.done) return null;
  if (set.personalRecords?.length) return 'record';
  return setProgress(set, previous, type) ? 'progress' : null;
}

function SetNumber({ idx, marker }) {
  if (marker === 'record') return (
    <div className="w-5 flex justify-center shrink-0" role="img" aria-label={`Serie ${idx + 1}: récord`}>
      <span className="w-5 h-5 rounded-full bg-amber-300 text-zinc-950 text-[10px] font-bold flex items-center justify-center">★</span>
    </div>);
  if (marker === 'progress') return (
    <div className="w-5 flex justify-center shrink-0" role="img" aria-label={`Serie ${idx + 1}: mejor que la última vez`}>
      <span className="w-5 h-5 rounded-full bg-lime-300/15 text-lime-300 text-[10px] font-bold flex items-center justify-center">▲</span>
    </div>);
  return <div className="w-5 text-center font-mono text-xs text-zinc-500 shrink-0">{idx + 1}</div>;
}

// Footer of an exercise card: how today's completed sets compare with last
// time. Tapping the tags opens the set-by-set detail.
export function SetComparisonSummary({ sets, type, previousEntry, previousDate, scopeLabel }) {
  const [open, setOpen] = useState(false);
  const done = sets.map((set, i) => ({ set, i, previous: matchingSet(previousEntry, i) })).filter(x => x.set.done);
  const records = done.filter(x => x.set.personalRecords?.length);
  const improved = done.filter(x => x.set.personalRecords?.length || setProgress(x.set, x.previous, type));
  const onlyFirst = records.length > 0 && records.every(x => x.set.personalRecords.every(r => r.kind === 'first'));
  const dateText = previousDate ? formatShort(previousDate) : null;
  const showTags = done.length > 0 && (records.length > 0 || !!previousEntry);

  if (!showTags) {
    return dateText ? (
      <div className="text-[10px] text-zinc-600 italic mt-1 text-center">Última vez {scopeLabel}: {dateText}</div>
    ) : null;
  }
  const tag = 'text-[10px] font-bold rounded-full px-2.5 py-1.5';
  return (
    <div className="mt-1">
      <button type="button" onClick={() => setOpen(v => !v)} aria-expanded={open} aria-label="Ver comparación serie a serie"
        className="w-full flex flex-wrap items-center gap-1.5 text-left">
        {records.length > 0 && <span className={`${tag} bg-amber-300/15 text-amber-300`}>
          ★ {onlyFirst ? 'Primera marca' : `${records.length} ${records.length === 1 ? 'récord' : 'récords'}`}
        </span>}
        {previousEntry && (improved.length > 0
          ? <span className={`${tag} bg-lime-300/15 text-lime-300`}>▲ {improved.length} de {sets.length} mejoradas</span>
          : <span className={`${tag} bg-zinc-800 text-zinc-400`}>{done.length} de {sets.length} sin mejora</span>)}
        <ChevronDown className={`w-3.5 h-3.5 text-zinc-500 transition ${open ? 'rotate-180' : ''}`} />
        {dateText && <span className="ml-auto text-[10px] text-zinc-500">frente al {dateText}</span>}
      </button>
      {open && (
        <div className="mt-2 bg-zinc-800 rounded-lg p-2.5 space-y-2" data-set-comparison>
          {dateText && <div className="text-[10px] text-zinc-500 font-bold tracking-wider">FRENTE A LA SESIÓN DEL {dateText.toUpperCase()}</div>}
          {done.map(({ set, i, previous }) => {
            const progress = setProgress(set, previous, type);
            const recs = set.personalRecords || [];
            return (
              <div key={i} className="flex gap-2 text-[11px] leading-snug">
                <SetNumber idx={i} marker={setMarker(set, previous, type)} />
                <div className="min-w-0">
                  <div>
                    <span className="font-semibold text-zinc-100">Serie {i + 1}</span>{' '}
                    <span className="font-mono text-zinc-200">{setBrief(set, type)}</span>
                    <span className="text-zinc-500"> · {previous ? `antes ${setBrief(previous, type)}` : 'sin serie anterior'}</span>
                  </div>
                  {recs.length > 0 && <div className="text-amber-300">
                    <span className="font-bold">{recs.every(r => r.kind === 'first') ? 'Primera marca' : 'Récord personal'}</span>
                    {recs.some(r => r.kind !== 'first') && <span className="text-zinc-300"> · {recs.map(r => `${r.label}: ${r.detail}`).join(' · ')}</span>}
                  </div>}
                  {progress ? <div className="text-lime-300 font-semibold">{progress}</div>
                    : previous && !recs.length && <div className="text-zinc-400">Sin mejora</div>}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function SetRow({ idx, set, type, unit, previous, ghost, plateConfig, onUpdate, onRemove, showConfirm }) {
  const marker = setMarker(set, previous, type);
  // Grey hints: today's suggestion (ghost) when there is one, else last time.
  const hint = (!set.done && ghost) || previous;
  const placeholder = previous ? {
    weight: hint?.weight ? String(hint.weight) : '',
    reps: ghost && !set.done && ghost.reps ? String(ghost.reps) : '',
    distance: previous.distance ? String(previous.distance) : '',
    duration: previous.duration ? fmtDur(previous.duration) : '',
    rir: previous.rir != null ? String(previous.rir) : '',
  } : {};
  const repRangePh = placeholder.reps || ((set.repsMin && set.repsMax) ? `${set.repsMin}-${set.repsMax}`
    : (set.repsMin || set.repsMax || (previous?.reps ? String(previous.reps) : '–')));
  const cellCls = `bg-zinc-800 focus:bg-zinc-700 border border-zinc-700 focus:border-lime-300/60 rounded text-center font-mono text-sm py-2 outline-none min-w-0 transition placeholder:text-zinc-500`;

  const handleRemoveClick = () => {
    if (showConfirm) {
      showConfirm({
        title: 'Eliminar serie',
        body: `Se eliminará la serie #${idx + 1}.`,
        confirmLabel: 'Eliminar',
        danger: true,
        onConfirm: onRemove,
      });
    } else {
      onRemove();
    }
  };

  // Extras (1RM + plate breakdown) only when both weight & reps inputs have
  // concrete numbers. We re-derive the values here rather than reading them
  // off the input DOM to keep the source of truth in `set`.
  const w = Number(set.weight);
  const r = Number(set.reps);
  const hasW = Number.isFinite(w) && w > 0;
  const hasR = Number.isFinite(r) && r > 0;
  const oneRm = (type === 'weight_reps' && hasW && hasR) ? Math.round(epley(w, r)) : null;
  const plateInfo = (type === 'weight_reps' && plateConfig && hasW) ? computePlates(w, plateConfig) : null;
  const plateText = plateInfo && !plateInfo.belowBar
    ? (plateInfo.exact
        ? `${platesSummary(plateInfo.perSide)}/lado`
        : (plateInfo.perSide.length
            ? `${platesSummary(plateInfo.perSide)}/lado · faltan ${plateInfo.remainder.toFixed(2).replace(/\.?0+$/, '')} kg`
            : `no entra con tus discos`))
    : null;
  const showExtras = !set.done && (oneRm != null || plateText != null);

  // Reusable RIR input — placeholder shows previous session's RIR if any,
  // so the user can quickly confirm or override.
  const rirInput = (
    <input
      className={`${cellCls} w-11 shrink-0`}
      type="number"
      inputMode="numeric"
      value={set.rir ?? ''}
      placeholder={placeholder.rir || '–'}
      onChange={e => onUpdate({ rir: e.target.value === '' ? null : parseInt(e.target.value) })}
    />
  );

  return (
    <div className="flex flex-col">
      <div className={`flex items-center gap-1.5 ${set.done ? 'bg-lime-300/5' : ''} rounded transition`}>
        <button
          onClick={handleRemoveClick}
          className="w-7 h-9 flex items-center justify-center text-zinc-500 hover:text-red-400 hover:bg-red-500/10 rounded transition shrink-0"
          aria-label="Eliminar serie"
        >
          <X className="w-3.5 h-3.5" strokeWidth={2.5} />
        </button>
        <SetNumber idx={idx} marker={marker} />
        {type === 'weight_reps' && (
          <>
            <input className={`${cellCls} flex-1 w-0`} type="number" step="0.5" inputMode="decimal" value={set.weight ?? ''} placeholder={placeholder.weight || '–'} onChange={e => onUpdate({ weight: e.target.value === '' ? '' : parseFloat(e.target.value) })} />
            <input className={`${cellCls} flex-1 w-0`} type="number" inputMode="numeric" value={set.reps ?? ''} placeholder={repRangePh} onChange={e => onUpdate({ reps: e.target.value === '' ? '' : parseInt(e.target.value) })} />
            {rirInput}
          </>
        )}
        {type === 'reps' && (
          <>
            <input className={`${cellCls} flex-1 w-0`} type="number" inputMode="numeric" value={set.reps ?? ''} placeholder={repRangePh} onChange={e => onUpdate({ reps: e.target.value === '' ? '' : parseInt(e.target.value) })} />
            {rirInput}
          </>
        )}
        {type === 'distance_duration' && (
          <>
            <input className={`${cellCls} flex-1 w-0`} type="number" step="0.01" inputMode="decimal" value={set.distance ?? ''} placeholder={placeholder.distance || '–'} onChange={e => onUpdate({ distance: e.target.value === '' ? '' : parseFloat(e.target.value) })} />
            <DurField value={set.duration || 0} onChange={v => onUpdate({ duration: v })} placeholder={placeholder.duration || 'mm:ss'} className={`${cellCls} flex-1 w-0`} />
          </>
        )}
        {type === 'duration' && (
          <DurField value={set.duration || 0} onChange={v => onUpdate({ duration: v })} placeholder={placeholder.duration || 'mm:ss'} className={`${cellCls} flex-1 w-0`} />
        )}
        <button
          onClick={() => onUpdate({ done: !set.done })}
          className={`w-9 h-9 rounded flex items-center justify-center transition shrink-0 ${set.done ? 'bg-lime-300 text-zinc-950' : 'bg-zinc-800 text-zinc-500 hover:text-zinc-300 border border-zinc-700'}`}
          aria-label={set.done ? 'Desmarcar' : 'Marcar completada'}
        >
          <Check className="w-4 h-4" strokeWidth={3} />
        </button>
      </div>
      {showExtras && (
        <div className="flex items-center gap-2 pl-12 pr-11 text-[10px] text-zinc-500 font-mono leading-tight pt-0.5 pb-1">
          {oneRm != null && <span>≈ {oneRm} kg</span>}
          {oneRm != null && plateText && <span className="text-zinc-700">·</span>}
          {plateText && <span className="truncate">{plateText}</span>}
        </div>
      )}
    </div>
  );
}


// ============================================================
// SESSION DETAIL
// ============================================================

export function SessionDetail({ session, exMap, onBack, onDelete, onEdit, onRepeat, onSaveAsRoutine, hasActive }) {
  const dur = sessionDuration(session);
  const vol = sessionVolume(session);
  const canSaveAsRoutine = routineDraftFromSession(session, exMap).exercises.length > 0;
  return (
    <div>
      <header className="sticky top-0 bg-zinc-950/95 backdrop-blur-md border-b border-zinc-800 z-20 px-5 py-3 flex items-center gap-2">
        <button onClick={onBack} className="text-zinc-400 hover:text-zinc-200 p-1 -ml-1">
          <ArrowLeft className="w-5 h-5" />
        </button>
        <h2 className="font-display text-xl flex-1 truncate">DETALLE</h2>
        <button onClick={onEdit} className="bg-zinc-800 hover:bg-zinc-700 text-zinc-200 px-3 py-1.5 rounded-full text-xs font-bold flex items-center gap-1">
          <Pencil className="w-3.5 h-3.5" /> EDITAR
        </button>
        <button onClick={onDelete} className="text-zinc-500 hover:text-red-400 p-1" aria-label="Eliminar entrenamiento">
          <Trash2 className="w-5 h-5" />
        </button>
      </header>

      <div className="px-5 py-5">
        <div className="text-xs text-zinc-500 mb-1">{formatLong(session.date)} • {formatTime(session.date)}</div>
        <h1 className="font-display text-4xl leading-none mb-4">{session.name || 'Entrenamiento'}</h1>
        <div className="grid grid-cols-3 gap-3 mb-6">
          <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-3">
            <div className="text-[10px] text-zinc-500 uppercase font-bold">Duración</div>
            <div className="font-mono text-lg text-lime-300">{fmtDur(dur)}</div>
          </div>
          <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-3">
            <div className="text-[10px] text-zinc-500 uppercase font-bold">Ejercicios</div>
            <div className="font-display text-2xl">{session.entries?.length || 0}</div>
          </div>
          <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-3">
            <div className="text-[10px] text-zinc-500 uppercase font-bold">Volumen</div>
            <div className="font-mono text-sm text-zinc-300">{vol > 0 ? `${vol.toLocaleString('es-ES')} kg` : '—'}</div>
          </div>
        </div>

        <button onClick={onRepeat} disabled={hasActive}
          className="w-full bg-lime-300 disabled:bg-zinc-800 disabled:text-zinc-500 text-zinc-950 rounded-xl py-3 mb-5 font-bold flex items-center justify-center gap-2">
          <RotateCcw className="w-4 h-4" /> REPETIR ENTRENAMIENTO
        </button>
        {hasActive && <p className="text-xs text-zinc-500 -mt-3 mb-5 text-center">Termina la sesión en curso para repetir esta.</p>}

        <button onClick={onSaveAsRoutine} disabled={!canSaveAsRoutine}
          className="w-full border border-lime-300/50 text-lime-300 disabled:border-zinc-800 disabled:text-zinc-600 rounded-xl py-3 mb-5 font-bold flex items-center justify-center gap-2 hover:bg-lime-300/10 transition">
          <Save className="w-4 h-4" /> GUARDAR COMO RUTINA
        </button>
        {!canSaveAsRoutine && <p className="text-xs text-zinc-500 -mt-3 mb-5 text-center">Necesitas al menos una serie completada de un ejercicio disponible.</p>}

        {session.notes && (
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 mb-4">
            <div className="flex items-center gap-2 text-[10px] text-zinc-500 uppercase tracking-wider font-bold mb-2">
              <MessageSquare className="w-3 h-3" /> Notas de la sesión
            </div>
            <p className="text-sm text-zinc-300 whitespace-pre-wrap">{session.notes}</p>
          </div>
        )}

        <div className="space-y-4">
          {session.entries?.map((entry, i) => {
            const ex = exMap[entry.exerciseId];
            if (!ex) return null;
            return (
              <div key={i} className="bg-zinc-900 border border-zinc-800 rounded-2xl overflow-hidden">
                <div className="px-4 py-3 border-b border-zinc-800">
                  <SupersetBadge entries={session.entries} index={i} />
                  <div className="font-display text-lg leading-tight">{ex.name.toUpperCase()}</div>
                  <div className="text-[10px] text-zinc-500 uppercase tracking-wide mt-0.5 flex items-center gap-2 flex-wrap">
                    <span>{MUSCLE_GROUPS[ex.muscleGroup] || ex.muscleGroup}</span>
                    {entry.restSeconds > 0 && <span className="flex items-center gap-1"><Timer className="w-3 h-3" /> {fmtDur(entry.restSeconds)}</span>}
                    {entry.transitionSeconds > 0 && supersetInfo(session.entries, i) && <span>Cambio {fmtDur(entry.transitionSeconds)}</span>}
                  </div>
                </div>
                {entry.notes && (
                  <div className="px-4 py-2 border-b border-zinc-800 bg-zinc-800/30">
                    <p className="text-xs text-zinc-300 whitespace-pre-wrap italic">{entry.notes}</p>
                  </div>
                )}
                <div className="p-4">
                  <SetHeader type={ex.type} unit={ex.distanceUnit} editable={false} />
                  <div className="space-y-1.5 mt-2">
                    {entry.sets.map((s, si) => (
                      <div key={si} className="flex items-center gap-1.5 font-mono text-sm">
                        <div className="w-7 text-center text-xs text-zinc-500">{si + 1}</div>
                        {ex.type === 'weight_reps' && (<>
                          <div className="flex-1 min-w-0 text-center bg-zinc-800/50 py-1.5 rounded">{s.weight || '–'}</div>
                          <div className="flex-1 min-w-0 text-center bg-zinc-800/50 py-1.5 rounded">{s.reps || '–'}</div>
                          <div className="w-11 text-center bg-zinc-800/50 py-1.5 rounded text-xs">{s.rir != null ? s.rir : '–'}</div>
                        </>)}
                        {ex.type === 'reps' && (<>
                          <div className="flex-1 min-w-0 text-center bg-zinc-800/50 py-1.5 rounded">{s.reps || '–'}</div>
                          <div className="w-11 text-center bg-zinc-800/50 py-1.5 rounded text-xs">{s.rir != null ? s.rir : '–'}</div>
                        </>)}
                        {ex.type === 'distance_duration' && (<><div className="flex-1 min-w-0 text-center bg-zinc-800/50 py-1.5 rounded">{s.distance || '–'}</div><div className="flex-1 min-w-0 text-center bg-zinc-800/50 py-1.5 rounded">{s.duration ? fmtDur(s.duration) : '–'}</div></>)}
                        {ex.type === 'duration' && (<div className="flex-1 min-w-0 text-center bg-zinc-800/50 py-1.5 rounded">{s.duration ? fmtDur(s.duration) : '–'}</div>)}
                        <div className={`w-9 h-9 rounded flex items-center justify-center shrink-0 ${s.done ? 'bg-lime-300/20 text-lime-300' : 'bg-zinc-800/30 text-zinc-700'}`}>
                          <Check className="w-3.5 h-3.5" strokeWidth={3} />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function SessionSummary({ session, previousSessions, allSessions, exMap, celebration, weeklyGoal, onClose, onDetail }) {
  const summary = summarizeSession(session, previousSessions, exMap);
  const comparison = volumeComparison(summary.volume, session.id);
  const recordSets = (session.entries || []).flatMap(completedSets)
    .filter(set => set.personalRecords?.length).length;
  return (
    <div className="px-5 pt-8 pb-8">
      <div className="text-xs text-lime-300 font-bold tracking-widest">ENTRENAMIENTO GUARDADO</div>
      <h1 className="font-display text-4xl mt-1">{session.name.toUpperCase()}</h1>
      {celebration && <div className="mt-5"><GoalCelebration message={celebration} goal={weeklyGoal} /></div>}
      <div className="grid grid-cols-3 gap-2 mt-5">
        <div className="bg-zinc-900 rounded-xl p-3"><div className="text-[10px] text-zinc-500">SERIES</div><div className="font-display text-2xl">{summary.sets}</div></div>
        <div className="bg-zinc-900 rounded-xl p-3"><div className="text-[10px] text-zinc-500">EJERCICIOS</div><div className="font-display text-2xl">{summary.exercises}</div></div>
        <div className="bg-zinc-900 rounded-xl p-3"><div className="text-[10px] text-zinc-500">VOLUMEN</div><div className="font-display text-xl">{summary.volume.toLocaleString('es-ES')}<span className="text-xs"> kg</span></div></div>
      </div>
      {comparison && (
        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 mt-4">
          <div className="text-[10px] font-bold tracking-[0.2em] text-lime-300">TODO LO QUE HAS MOVIDO HOY</div>
          <div className="font-display text-3xl mt-1">{summary.volume.toLocaleString('es-ES')} KG</div>
          <p className="text-sm text-zinc-300 mt-1">Aproximadamente el peso de <span className="text-lime-300 font-semibold">{comparison.amount.toLocaleString('es-ES')} {comparison.label}</span>.</p>
          <p className="text-[10px] text-zinc-500 mt-2">Comparación ilustrativa: el volumen suma peso × repeticiones de las series completadas.</p>
        </div>
      )}
      {recordSets > 0 && <div className="mt-4 rounded-xl bg-amber-300/10 border border-amber-300/30 px-4 py-3 text-sm text-amber-200 font-semibold">
        ★ {recordSets} {recordSets === 1 ? 'serie con récord' : 'series con récord'} en esta sesión
      </div>}
      <h2 className="font-display text-xl mt-7 mb-3">HOY Y LA PRÓXIMA VEZ</h2>
      <div className="space-y-3">
        {summary.rows.map(row => {
          const exercise = exMap[row.exerciseId];
          const entry = session.entries[row.entryIndex];
          const next = exercise ? predictGhost({ exercise, setIndex: 0,
            sessions: allSessions, routineId: session.routineId,
            targetSet: entry?.sets[0], currentEntry: null }) : null;
          const records = completedSets(entry).flatMap(set => set.personalRecords || []);
          return (
            <div key={`${row.exerciseId}-${row.entryIndex}`} className="bg-zinc-900 border border-zinc-800 rounded-xl p-4">
              <div className="font-bold text-zinc-100">{row.name}</div>
              <div className="text-xs text-zinc-400 mt-1">{row.sets} serie(s) · primera: {setBrief(row.first, exercise?.type)}</div>
              {row.before && <div className="text-xs text-zinc-500 mt-1">Anterior {row.scope === 'rutina' ? 'en esta rutina' : 'general'}: {setBrief(row.before, exercise?.type)}</div>}
              {next && <div className="text-xs text-lime-300 mt-2">Próximo ghost: {setBrief(next, exercise.type)}</div>}
              {records.length > 0 && <div className="text-xs text-amber-300 mt-2">★ {[...new Set(records.map(record => record.label))].join(' · ')}</div>}
            </div>
          );
        })}
      </div>
      <button onClick={onDetail} className="w-full mt-6 bg-zinc-800 text-zinc-100 py-3 rounded-xl font-bold">VER DETALLE</button>
      <button onClick={onClose} className="w-full mt-2 bg-lime-300 text-zinc-950 py-3 rounded-xl font-bold">VOLVER AL INICIO</button>
    </div>
  );
}
