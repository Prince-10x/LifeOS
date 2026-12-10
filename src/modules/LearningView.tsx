import React, { useMemo, useState } from 'react';
import { AlertTriangle, BookOpen, Clock, Edit3, FilePlus2, GraduationCap, Plus, RefreshCw, RotateCw, Send, Sparkles, ThumbsDown, ThumbsUp, Trash2, X } from 'lucide-react';
import { useLifeOS } from '../context/LifeOSContext';
import { AiServiceError, askAiTutor, normalizeAiModel } from '../services/aiService';
import { createRecord, deleteRecord, makeId, updateRecord } from '../services/lifeosService';
import type { LearningSession, LearningSubject, LearningTopic } from '../types/lifeos';
import { toDateKey } from '../utils/lifeosLogic';
import { getMaxCardSurface, MAX_JEWEL_HEX, MAX_JEWEL_WASHES } from '../utils/themeStyles';

export function LearningView() {
  const { user, preferences, learningSubjects, learningSessions, goals, aiHealth, refreshAiHealth, notify } = useLifeOS();

  const [subjectModalOpen, setSubjectModalOpen] = useState(false);
  const [editingSubject, setEditingSubject] = useState<LearningSubject | null>(null);
  const [subTitle, setSubTitle] = useState('');
  const [subCategory, setSubCategory] = useState('Computer Science');
  const [subSource, setSubSource] = useState('');
  const [subTargetHours, setSubTargetHours] = useState(20);
  const [subExamDate, setSubExamDate] = useState('');
  const [subStatus, setSubStatus] = useState<LearningSubject['status']>('active');
  const [subGoalId, setSubGoalId] = useState('');
  const [subTopicsRaw, setSubTopicsRaw] = useState('');
  const [subNotes, setSubNotes] = useState('');

  const [sessionModalOpen, setSessionModalOpen] = useState(false);
  const [sessSubjectId, setSessSubjectId] = useState('');
  const [sessTopic, setSessTopic] = useState('');
  const [sessDate, setSessDate] = useState(toDateKey());
  const [sessDuration, setSessDuration] = useState(45);
  const [sessType, setSessType] = useState<LearningSession['sessionType']>('study');
  const [sessNotes, setSessNotes] = useState('');

  // AI Study Tutor state
  const [tutorSubjectId, setTutorSubjectId] = useState('');
  const [tutorMode, setTutorMode] = useState<'explain' | 'quiz' | 'study_plan' | 'solve'>('explain');
  const [tutorQuestion, setTutorQuestion] = useState('');
  const [tutorAnswer, setTutorAnswer] = useState('');
  const [tutorModelUsed, setTutorModelUsed] = useState('');
  const [tutorLoading, setTutorLoading] = useState(false);
  const [tutorError, setTutorError] = useState<{ message: string; retryable: boolean } | null>(null);
  const [tutorFeedback, setTutorFeedback] = useState<'up' | 'down' | null>(null);

  const cardSurface = getMaxCardSurface(preferences.cardStyle);

  const openCreateSubject = () => {
    setEditingSubject(null);
    setSubTitle('');
    setSubCategory('Programming');
    setSubSource('');
    setSubTargetHours(20);
    setSubExamDate('');
    setSubStatus('active');
    setSubGoalId('');
    setSubTopicsRaw('');
    setSubNotes('');
    setSubjectModalOpen(true);
  };

  const openEditSubject = (s: LearningSubject) => {
    setEditingSubject(s);
    setSubTitle(s.title);
    setSubCategory(s.category);
    setSubSource(s.source || '');
    setSubTargetHours(s.targetHours);
    setSubExamDate(s.examDate || '');
    setSubStatus(s.status);
    setSubGoalId(s.linkedGoalId || '');
    setSubTopicsRaw((s.topics || []).map((t) => t.title).join('\n'));
    setSubNotes(s.notes || '');
    setSubjectModalOpen(true);
  };

  const handleSaveSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !subTitle.trim()) return;
    const topicLines = subTopicsRaw
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);

    const existingTopics = editingSubject?.topics || [];
    const topics: LearningTopic[] = topicLines.map((line, idx) => {
      const match = existingTopics.find((t) => t.title === line);
      return (
        match || {
          id: `top_${idx}_${Date.now()}`,
          title: line,
          completed: false,
          revisedCount: 0,
        }
      );
    });

    const payload = {
      title: subTitle.trim(),
      category: subCategory.trim() || 'General',
      source: subSource.trim(),
      targetHours: Math.max(1, Number(subTargetHours) || 10),
      status: subStatus,
      examDate: subExamDate || '',
      linkedGoalId: subGoalId || undefined,
      topics,
      notes: subNotes.trim(),
    };

    if (editingSubject) {
      await updateRecord(user.uid, 'learning_subjects', editingSubject.id, payload);
      notify('Subject updated.');
    } else {
      await createRecord(user.uid, 'learning_subjects', makeId('sub'), {
        ...payload,
        loggedMinutes: 0,
      });
      notify('Subject added.');
    }
    setSubjectModalOpen(false);
  };

  const toggleTopicDone = async (sub: LearningSubject, topicId: string) => {
    if (!user) return;
    const updatedTopics = (sub.topics || []).map((t) =>
      t.id === topicId ? { ...t, completed: !t.completed } : t
    );
    await updateRecord(user.uid, 'learning_subjects', sub.id, { topics: updatedTopics });
  };

  const bumpRevision = async (sub: LearningSubject, topicId: string) => {
    if (!user) return;
    const updatedTopics = (sub.topics || []).map((t) =>
      t.id === topicId ? { ...t, revisedCount: (t.revisedCount || 0) + 1 } : t
    );
    await updateRecord(user.uid, 'learning_subjects', sub.id, { topics: updatedTopics });
    notify('Revision logged.');
  };

  const handleLogSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const subject = learningSubjects.find((s) => s.id === sessSubjectId);
    if (!subject) return;

    const mins = Math.max(1, Number(sessDuration) || 30);
    await createRecord(
      user.uid,
      'learning_sessions',
      makeId('lsn'),
      {
        subjectId: subject.id,
        subjectTitle: subject.title,
        topic: sessTopic.trim() || undefined,
        date: sessDate,
        durationMinutes: mins,
        sessionType: sessType,
        notes: sessNotes.trim() || undefined,
      },
      { hasUpdatedAt: false }
    );

    await updateRecord(user.uid, 'learning_subjects', subject.id, {
      loggedMinutes: (subject.loggedMinutes || 0) + mins,
    });

    notify(`Logged ${mins} min study session for ${subject.title}.`);
    setSessionModalOpen(false);
  };

  const totalHoursLogged = useMemo(
    () => Number((learningSubjects.reduce((s, sub) => s + (sub.loggedMinutes || 0), 0) / 60).toFixed(1)),
    [learningSubjects]
  );

  const sortedSessions = useMemo(
    () => [...learningSessions].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 15),
    [learningSessions]
  );

  const handleAskTutor = async (e?: React.FormEvent, presetQuestion?: string, overrideModel?: string) => {
    if (e) e.preventDefault();
    const q = (presetQuestion ?? tutorQuestion).trim();
    if (!q || tutorLoading) return;

    setTutorError(null);
    setTutorFeedback(null);
    setTutorLoading(true);
    if (presetQuestion) setTutorQuestion(presetQuestion);

    try {
      const selectedSub = learningSubjects.find((s) => s.id === tutorSubjectId) || null;
      const res = await askAiTutor({
        subject: selectedSub
          ? {
              title: selectedSub.title,
              category: selectedSub.category,
              source: selectedSub.source,
              examDate: selectedSub.examDate,
              loggedHours: Number(((selectedSub.loggedMinutes || 0) / 60).toFixed(1)),
              targetHours: selectedSub.targetHours,
              topics: (selectedSub.topics || []).map((t) => ({
                title: t.title,
                completed: t.completed,
                revisedCount: t.revisedCount,
              })),
            }
          : null,
        mode: tutorMode,
        question: q,
        model: overrideModel || normalizeAiModel(preferences.aiModel),
      });
      setTutorAnswer(res.answer);
      setTutorModelUsed(res.modelUsed);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to reach AI Study Tutor.';
      const retryable = err instanceof AiServiceError ? err.retryable : true;
      setTutorError({ message: msg, retryable });
      notify(msg, 'error');
    } finally {
      setTutorLoading(false);
    }
  };

  const handleSaveTutorToNote = async () => {
    if (!user || !tutorAnswer.trim()) return;
    const selectedSub = learningSubjects.find((s) => s.id === tutorSubjectId);
    const title = `${selectedSub ? `${selectedSub.title}: ` : 'Study Note: '}${tutorQuestion.slice(0, 60)}`;
    await createRecord(user.uid, 'notes', makeId('not'), {
      title,
      content: `## Question\n${tutorQuestion}\n\n## AI Tutor Explanation (${tutorMode})\n${tutorAnswer}`,
      folder: 'Study',
      tags: ['study', 'ai-tutor'],
      pinned: false,
      archived: false,
    });
    notify('Saved AI Tutor explanation to Notes (Study folder).');
  };

  const handleTutorFeedback = async (helpful: boolean) => {
    if (!user || !tutorAnswer.trim() || tutorFeedback) return;
    setTutorFeedback(helpful ? 'up' : 'down');
    await createRecord(
      user.uid,
      'ai_action_logs',
      makeId('ail'),
      {
        actionType: 'ai_feedback',
        summary: `${helpful ? 'Helpful' : 'Needs revision'} AI Tutor (${tutorMode} · ${tutorModelUsed || normalizeAiModel(preferences.aiModel)}): ${tutorQuestion.slice(0, 120)}`.slice(0, 295),
        status: helpful ? 'executed' : 'rejected',
      },
      { hasUpdatedAt: false }
    );
    notify(helpful ? 'Tutor feedback saved.' : 'Feedback logged.');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[var(--neu-hairline)]">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[var(--lifeos-ink)]">Academic & Learning</h1>
          <p className="text-xs font-medium text-[var(--lifeos-muted)] mt-0.5">
            Track courses, syllabus topics, spaced revisions, exam dates, and focused study sessions.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {learningSubjects.length > 0 && (
            <button
              onClick={() => {
                setSessSubjectId(learningSubjects[0].id);
                setSessTopic('');
                setSessDate(toDateKey());
                setSessDuration(45);
                setSessType('study');
                setSessNotes('');
                setSessionModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--neu-surface)] px-4 py-2 text-xs font-bold text-[var(--lifeos-ink)] max-btn whitespace-nowrap shrink-0"
            >
              <Clock className="h-3.5 w-3.5" />
              Log Study Session
            </button>
          )}
          <button
            onClick={openCreateSubject}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#2446F5] hover:bg-[#1B36C7] px-4 py-2 text-xs font-bold text-white max-btn whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            New Subject
          </button>
        </div>
      </div>

      {/* Summary Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className={`${cardSurface} rounded-3xl p-4 ${MAX_JEWEL_WASHES[0]}`}>
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#2446F5] dark:text-[#93A8FF]">Subjects</div>
          <div className="font-display text-2xl font-extrabold text-[var(--lifeos-ink)] tabular-nums mt-0.5">{learningSubjects.length}</div>
        </div>
        <div className={`${cardSurface} rounded-3xl p-4 ${MAX_JEWEL_WASHES[2]}`}>
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#0E8A5E] dark:text-[#5CD6A9]">Study Hours Logged</div>
          <div className="font-display text-2xl font-extrabold text-[var(--lifeos-ink)] tabular-nums mt-0.5">{totalHoursLogged}h</div>
        </div>
        <div className={`${cardSurface} rounded-3xl p-4 ${MAX_JEWEL_WASHES[1]}`}>
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#9A6500] dark:text-[#F4A900]">Study Sessions</div>
          <div className="font-display text-2xl font-extrabold text-[var(--lifeos-ink)] tabular-nums mt-0.5">{learningSessions.length}</div>
        </div>
      </div>

      {/* Subjects Grid */}
      {learningSubjects.length === 0 ? (
        <div className={`${cardSurface} rounded-3xl p-10 text-center space-y-3`}>
          <p className="text-sm font-medium text-[var(--lifeos-muted)]">
            No learning subjects added yet. Add a course, book, exam syllabus, or technical skill.
          </p>
          <button
            onClick={openCreateSubject}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#2446F5] hover:bg-[#1B36C7] px-4 py-2 text-xs font-bold text-white max-btn whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            Add First Subject
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {learningSubjects.map((sub, idx) => {
            const hoursLogged = Number(((sub.loggedMinutes || 0) / 60).toFixed(1));
            const pct = sub.targetHours > 0 ? Math.min(100, Math.round((hoursLogged / sub.targetHours) * 100)) : 0;
            const topics = sub.topics || [];
            const doneTopics = topics.filter((t) => t.completed).length;
            const barColor = MAX_JEWEL_HEX[idx % MAX_JEWEL_HEX.length];

            return (
              <div key={sub.id} className={`${cardSurface} rounded-3xl p-5 space-y-4`}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <BookOpen className="h-4 w-4 text-[#2446F5] dark:text-[#93A8FF]" />
                      <h3 className="font-display text-lg font-bold text-[var(--lifeos-ink)]">{sub.title}</h3>
                    </div>
                    <p className="text-xs font-medium text-[var(--lifeos-muted)] mt-0.5 tabular-nums capitalize">
                      {sub.category} · {sub.status}
                      {sub.source ? ` · ${sub.source}` : ''}
                      {sub.examDate ? ` · Exam: ${sub.examDate}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    <button onClick={() => openEditSubject(sub)} className="p-1.5 text-[var(--lifeos-muted)] hover:text-[var(--lifeos-ink)]">
                      <Edit3 className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => user && deleteRecord(user.uid, 'learning_subjects', sub.id).then(() => notify('Subject deleted.'))}
                      className="p-1.5 text-[var(--lifeos-muted)] hover:text-[#EA4C2B]"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between text-xs font-mono font-bold text-[var(--lifeos-muted)] mb-1.5 tabular-nums">
                    <span>
                      {hoursLogged}h / {sub.targetHours}h target
                    </span>
                    <span className="text-[var(--lifeos-ink)]">{pct}%</span>
                  </div>
                  <div className="h-3 w-full rounded-full neu-inset overflow-hidden p-0.5">
                    <div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: barColor }} />
                  </div>
                </div>

                {topics.length > 0 && (
                  <div className="border-t border-[var(--neu-hairline)] pt-3">
                    <div className="text-xs font-bold text-[var(--lifeos-ink)] mb-2 tabular-nums">
                      Topics ({doneTopics}/{topics.length} completed)
                    </div>
                    <div className="space-y-1.5 max-h-40 overflow-y-auto">
                      {topics.map((t) => (
                        <div key={t.id} className="flex items-center justify-between gap-2 text-xs">
                          <label className="flex items-center gap-2 cursor-pointer min-w-0">
                            <input
                              type="checkbox"
                              checked={t.completed}
                              onChange={() => toggleTopicDone(sub, t.id)}
                              className="h-3.5 w-3.5 accent-[#0E8A5E]"
                            />
                            <span className={`truncate font-medium ${t.completed ? 'line-through opacity-55 text-[var(--lifeos-muted)]' : 'text-[var(--lifeos-ink)]'}`}>
                              {t.title}
                            </span>
                          </label>
                          <button
                            onClick={() => bumpRevision(sub, t.id)}
                            className="inline-flex items-center gap-1 text-[11px] font-mono font-bold text-[#2446F5] dark:text-[#93A8FF] hover:underline shrink-0 tabular-nums"
                            title="Record revision pass"
                          >
                            <RotateCw className="h-3 w-3" />
                            {t.revisedCount}×
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* AI Study Tutor */}
      <div className={`${cardSurface} rounded-3xl overflow-hidden`}>
        <div className={`${MAX_JEWEL_WASHES[4]} px-5 py-4 border-b border-[var(--neu-hairline)] flex flex-wrap items-center justify-between gap-3`}>
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-2xl bg-[#7C2AE8] shadow-xs flex items-center justify-center text-white">
              <GraduationCap className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-base font-extrabold text-[var(--lifeos-ink)]">
                AI Study Tutor
              </h2>
              <p className="text-xs text-[var(--lifeos-muted)]">
                Ask for concept explanations, practice quizzes, study plans, or step-by-step problem solving.
              </p>
            </div>
          </div>
          {tutorModelUsed && (
            <span className="text-[11px] font-mono font-bold px-2.5 py-1 rounded-xl max-card-flat text-[var(--lifeos-muted)]">
              Model: {tutorModelUsed}
            </span>
          )}
        </div>

        <div className="p-5 space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex flex-wrap items-center gap-1 rounded-2xl neu-inset p-1">
              {(
                [
                  { id: 'explain', label: 'Explain Concept' },
                  { id: 'quiz', label: 'Quiz Me' },
                  { id: 'study_plan', label: 'Study Plan' },
                  { id: 'solve', label: 'Solve Step-by-Step' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setTutorMode(m.id)}
                  className={`rounded-xl px-3 py-1.5 text-xs font-bold whitespace-nowrap shrink-0 transition-all ${
                    tutorMode === m.id
                      ? 'bg-[#7C2AE8] text-white shadow-xs'
                      : 'text-[var(--lifeos-muted)] hover:text-[var(--lifeos-ink)]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {learningSubjects.length > 0 && (
              <select
                value={tutorSubjectId}
                onChange={(e) => setTutorSubjectId(e.target.value)}
                aria-label="Tutor subject context"
                className="rounded-xl neu-inset px-3 py-2 text-xs font-bold text-[var(--lifeos-ink)] outline-none"
              >
                <option value="">General Topic (No Subject Linked)</option>
                {learningSubjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    Context: {s.title}
                  </option>
                ))}
              </select>
            )}
          </div>

          <form onSubmit={(e) => handleAskTutor(e)} className="flex flex-col sm:flex-row gap-2.5">
            <input
              value={tutorQuestion}
              onChange={(e) => setTutorQuestion(e.target.value)}
              placeholder="Ask anything (e.g., Explain binary search trees with a walkthrough, or Quiz me on Chapter 2)..."
              className="flex-1 rounded-xl neu-inset px-4 py-2.5 text-sm font-medium text-[var(--lifeos-ink)] placeholder:text-[var(--lifeos-muted)] outline-none"
            />
            <button
              type="submit"
              disabled={tutorLoading || !tutorQuestion.trim()}
              className="max-btn inline-flex items-center justify-center gap-2 rounded-xl bg-[#7C2AE8] px-5 py-2.5 text-xs font-bold text-white disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {tutorLoading ? <Sparkles className="h-4 w-4" /> : <Send className="h-4 w-4" />}
              {tutorLoading ? 'Tutoring...' : 'Ask AI Tutor'}
            </button>
          </form>

          {aiHealth.checked && (!aiHealth.aiConfigured || aiHealth.error) && (
            <div className={`rounded-2xl max-card-flat ${MAX_JEWEL_WASHES[3]} p-3 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-[#B91C1C] dark:text-[#FCA5A5]`}>
              <span className="inline-flex items-center gap-1.5">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                {aiHealth.error || 'Gemini AI service is currently unavailable. Check GEMINI_API_KEY configuration.'}
              </span>
              <button
                type="button"
                onClick={refreshAiHealth}
                className="max-btn inline-flex items-center gap-1 rounded-xl bg-[var(--neu-surface)] px-3 py-1 text-xs font-bold text-[var(--lifeos-ink)] whitespace-nowrap shrink-0"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Re-check Health
              </button>
            </div>
          )}

          {tutorError && (
            <div className={`rounded-2xl max-card-flat ${MAX_JEWEL_WASHES[3]} p-3 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-[#B91C1C] dark:text-[#FCA5A5]`}>
              <span>{tutorError.message}</span>
              {tutorError.retryable && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={tutorLoading}
                    onClick={() => handleAskTutor(undefined, tutorQuestion)}
                    className="max-btn rounded-xl bg-[var(--neu-surface)] px-3 py-1 text-xs font-bold text-[var(--lifeos-ink)] whitespace-nowrap shrink-0"
                  >
                    Retry Tutor
                  </button>
                  {normalizeAiModel(preferences.aiModel) !== 'gemini-3.5-flash-lite' && (
                    <button
                      type="button"
                      disabled={tutorLoading}
                      onClick={() => handleAskTutor(undefined, tutorQuestion, 'gemini-3.5-flash-lite')}
                      className="max-btn rounded-xl bg-[#7C2AE8] px-3 py-1 text-xs font-bold text-white whitespace-nowrap shrink-0"
                    >
                      Try Flash Lite
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {tutorAnswer && (
            <div className="rounded-2xl neu-inset p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--neu-hairline)]">
                <span className="text-xs font-bold uppercase tracking-wider text-[#7C2AE8] dark:text-[#C084FC]">
                  Tutor Response
                </span>
                <button
                  type="button"
                  onClick={handleSaveTutorToNote}
                  className="max-btn inline-flex items-center gap-1.5 rounded-xl bg-[var(--neu-surface)] px-3 py-1.5 text-xs font-bold text-[var(--lifeos-ink)] whitespace-nowrap shrink-0"
                >
                  <FilePlus2 className="h-3.5 w-3.5 text-[#0E8A5E]" />
                  Save to Study Notes
                </button>
              </div>
              <div className="text-sm text-[var(--lifeos-ink)] whitespace-pre-wrap leading-relaxed">
                {tutorAnswer}
              </div>
              <div className="pt-2 border-t border-[var(--neu-hairline)] flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-[var(--lifeos-muted)]">
                  {tutorFeedback === 'up'
                    ? 'Thanks — marked helpful'
                    : tutorFeedback === 'down'
                      ? 'Feedback logged'
                      : 'Was this Tutor explanation helpful?'}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={Boolean(tutorFeedback)}
                    onClick={() => handleTutorFeedback(true)}
                    aria-label="Mark Tutor response helpful"
                    className={`max-btn p-1.5 rounded-lg ${
                      tutorFeedback === 'up' ? 'bg-[#0E8A5E] text-white' : 'bg-[var(--neu-surface)] text-[var(--lifeos-ink)]'
                    } disabled:opacity-70`}
                  >
                    <ThumbsUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(tutorFeedback)}
                    onClick={() => handleTutorFeedback(false)}
                    aria-label="Mark Tutor response needs revision"
                    className={`max-btn p-1.5 rounded-lg ${
                      tutorFeedback === 'down' ? 'bg-[#E04628] text-white' : 'bg-[var(--neu-surface)] text-[var(--lifeos-ink)]'
                    } disabled:opacity-70`}
                  >
                    <ThumbsDown className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Recent Study Sessions */}
      {sortedSessions.length > 0 && (
        <div className={`${cardSurface} rounded-3xl p-5`}>
          <h2 className="font-display text-base font-bold text-[var(--lifeos-ink)] mb-3">Recent Study & Revision Logs</h2>
          <div className="divide-y divide-[var(--neu-hairline)]">
            {sortedSessions.map((s) => (
              <div key={s.id} className="py-2.5 flex items-center justify-between text-xs">
                <div>
                  <span className="font-bold text-[var(--lifeos-ink)]">{s.subjectTitle}</span>
                  {s.topic && <span className="text-[var(--lifeos-muted)]"> · {s.topic}</span>}
                </div>
                <div className="flex items-center gap-3 font-mono font-medium text-[var(--lifeos-muted)] tabular-nums">
                  <span className="capitalize">{s.sessionType.replace('_', ' ')}</span>
                  <span>{s.durationMinutes} min</span>
                  <span>{s.date}</span>
                  <button
                    onClick={() => user && deleteRecord(user.uid, 'learning_sessions', s.id)}
                    className="text-[var(--lifeos-muted)] hover:text-[#EA4C2B]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Subject Modal */}
      {subjectModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="w-full max-w-md rounded-3xl bg-[var(--neu-surface)] max-card overflow-hidden my-8">
            <div className="flex items-center justify-between px-6 py-4 bg-[var(--neu-surface-alt)] border-b border-[var(--neu-hairline)]">
              <h2 className="font-display text-lg font-bold text-[var(--lifeos-ink)]">
                {editingSubject ? 'Edit Subject' : 'Add Learning Subject'}
              </h2>
              <button
                onClick={() => setSubjectModalOpen(false)}
                className="p-1.5 rounded-xl max-card-flat text-[var(--lifeos-ink)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSaveSubject} className="p-6 space-y-3.5">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-[var(--lifeos-muted)] mb-1">Subject / Course Title</label>
                <input
                  required
                  value={subTitle}
                  onChange={(e) => setSubTitle(e.target.value)}
                  placeholder="System Design / Linear Algebra"
                  className="w-full rounded-xl neu-inset px-3 py-2 text-sm font-medium text-[var(--lifeos-ink)] placeholder:text-[var(--lifeos-muted)] outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-[var(--lifeos-muted)] mb-1">Category</label>
                  <input
                    value={subCategory}
                    onChange={(e) => setSubCategory(e.target.value)}
                    className="w-full rounded-xl neu-inset px-3 py-2 text-sm font-medium text-[var(--lifeos-ink)] outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-[var(--lifeos-muted)] mb-1">Target Hours</label>
                  <input
                    type="number"
                    min={1}
                    value={subTargetHours}
                    onChange={(e) => setSubTargetHours(Number(e.target.value))}
                    className="w-full rounded-xl neu-inset px-3 py-2 text-sm font-mono font-bold text-[var(--lifeos-ink)] tabular-nums outline-none"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-[var(--lifeos-muted)] mb-1">Source / Platform</label>
                  <input
                    value={subSource}
                    onChange={(e) => setSubSource(e.target.value)}
                    placeholder="Book, Coursera, University"
                    className="w-full rounded-xl neu-inset px-3 py-2 text-sm font-medium text-[var(--lifeos-ink)] placeholder:text-[var(--lifeos-muted)] outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-[var(--lifeos-muted)] mb-1">Exam Date (optional)</label>
                  <input
                    type="date"
                    value={subExamDate}
                    onChange={(e) => setSubExamDate(e.target.value)}
                    className="w-full rounded-xl neu-inset px-3 py-2 text-sm font-mono font-bold text-[var(--lifeos-ink)] outline-none"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-[var(--lifeos-muted)] mb-1">Status</label>
                  <select
                    value={subStatus}
                    onChange={(e) => setSubStatus(e.target.value as LearningSubject['status'])}
                    className="w-full rounded-xl neu-inset px-3 py-2 text-sm font-medium text-[var(--lifeos-ink)] capitalize outline-none"
                  >
                    <option value="active">Active</option>
                    <option value="paused">Paused</option>
                    <option value="completed">Completed</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-[var(--lifeos-muted)] mb-1">Linked Goal</label>
                  <select
                    value={subGoalId}
                    onChange={(e) => setSubGoalId(e.target.value)}
                    className="w-full rounded-xl neu-inset px-3 py-2 text-sm font-medium text-[var(--lifeos-ink)] outline-none"
                  >
                    <option value="">None</option>
                    {goals.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.title}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-[var(--lifeos-muted)] mb-1">
                  Topics Checklist (one per line)
                </label>
                <textarea
                  rows={4}
                  value={subTopicsRaw}
                  onChange={(e) => setSubTopicsRaw(e.target.value)}
                  placeholder={'Chapter 1: Foundations\nChapter 2: Practice Problems'}
                  className="w-full rounded-xl neu-inset px-3 py-2 text-sm font-medium text-[var(--lifeos-ink)] placeholder:text-[var(--lifeos-muted)] outline-none"
                />
              </div>
              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setSubjectModalOpen(false)}
                  className="rounded-xl max-card-flat px-4 py-2 text-xs font-bold text-[var(--lifeos-ink)] whitespace-nowrap shrink-0"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-[#2446F5] hover:bg-[#1B36C7] px-5 py-2 text-xs font-bold text-white max-btn whitespace-nowrap shrink-0"
                >
                  Save Subject
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Session Modal */}
      {sessionModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-3xl bg-[var(--neu-surface)] max-card overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 bg-[var(--neu-surface-alt)] border-b border-[var(--neu-hairline)]">
              <h2 className="font-display text-lg font-bold text-[var(--lifeos-ink)]">Log Study Session</h2>
              <button
                onClick={() => setSessionModalOpen(false)}
                className="p-1.5 rounded-xl max-card-flat text-[var(--lifeos-ink)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleLogSession} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-[var(--lifeos-muted)] mb-1">Subject</label>
                <select
                  required
                  value={sessSubjectId}
                  onChange={(e) => setSessSubjectId(e.target.value)}
                  className="w-full rounded-xl neu-inset px-3 py-2 text-sm font-medium text-[var(--lifeos-ink)] outline-none"
                >
                  {learningSubjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.title}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-[var(--lifeos-muted)] mb-1">Session Type</label>
                  <select
                    value={sessType}
                    onChange={(e) => setSessType(e.target.value as LearningSession['sessionType'])}
                    className="w-full rounded-xl neu-inset px-3 py-2 text-sm font-medium text-[var(--lifeos-ink)] capitalize outline-none"
                  >
                    <option value="study">Study</option>
                    <option value="revision">Revision</option>
                    <option value="practice">Practice</option>
                    <option value="assignment">Assignment</option>
                    <option value="exam_prep">Exam Prep</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-[var(--lifeos-muted)] mb-1">Duration (min)</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={sessDuration}
                    onChange={(e) => setSessDuration(Number(e.target.value))}
                    className="w-full rounded-xl neu-inset px-3 py-2 text-sm font-mono font-bold text-[var(--lifeos-ink)] tabular-nums outline-none"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-[var(--lifeos-muted)] mb-1">Topic (optional)</label>
                  <input
                    value={sessTopic}
                    onChange={(e) => setSessTopic(e.target.value)}
                    className="w-full rounded-xl neu-inset px-3 py-2 text-sm font-medium text-[var(--lifeos-ink)] outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-[var(--lifeos-muted)] mb-1">Date</label>
                  <input
                    type="date"
                    required
                    value={sessDate}
                    onChange={(e) => setSessDate(e.target.value)}
                    className="w-full rounded-xl neu-inset px-3 py-2 text-sm font-mono font-bold text-[var(--lifeos-ink)] outline-none"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setSessionModalOpen(false)}
                  className="rounded-xl max-card-flat px-4 py-2 text-xs font-bold text-[var(--lifeos-ink)] whitespace-nowrap shrink-0"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-[#2446F5] hover:bg-[#1B36C7] px-5 py-2 text-xs font-bold text-white max-btn whitespace-nowrap shrink-0"
                >
                  Save Session
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
