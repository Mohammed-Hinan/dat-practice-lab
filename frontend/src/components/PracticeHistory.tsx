import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  BookOpen,
  Camera,
  CheckCircle2,
  Clock,
  Download,
  Flag,
  Image as ImageIcon,
  MonitorCheck,
  Plus,
  Trash2,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  api,
  formatDuration,
  getActiveProfileCode,
  loadLocalProfileCache,
} from '../api';
import {
  deleteSketchById,
  exportSketchbookBackup,
  formatBytesCompact,
  importSketchbookBackup,
  listSketchesForProfile,
  saveSketchToIndexedDB,
  type SketchRecord,
} from '../utils/sketchStorage';
import type {
  AttemptStatus,
  PartAAttemptRecord,
  PartAQuestionProgressItem,
  PracticeAttempt,
  SelfDifficulty,
  TaxonomyData,
  WeakArea,
} from '../types';

interface PracticeHistoryProps {
  taxonomy: TaxonomyData;
  profileCode?: string;
  onDataChanged?: () => void;
}

type LogTab = 'gallery' | 'attempts' | 'part_a';

export const PracticeHistory: React.FC<PracticeHistoryProps> = ({
  taxonomy,
  profileCode,
  onDataChanged,
}) => {
  const activeProfileCode = profileCode || getActiveProfileCode();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const [subTab, setSubTab] = useState<LogTab>(() => {
    const t = searchParams.get('tab');
    return t === 'attempts' || t === 'part_a' ? t : 'gallery';
  });

  useEffect(() => {
    if (!location.pathname.toLowerCase().startsWith('/history')) return;
    const t = searchParams.get('tab');
    if (t === 'gallery' || t === 'attempts' || t === 'part_a') {
      setSubTab(t);
    }
  }, [location.pathname, searchParams]);

  const selectSubTab = (tab: LogTab) => {
    setSubTab(tab);
    setSearchParams({ tab }, { replace: true });
  };

  // Sketchbook Gallery state (IndexedDB)
  const [sketches, setSketches] = useState<SketchRecord[]>([]);
  const [thumbUrls, setThumbUrls] = useState<Record<string, string>>({});
  const [galleryCatFilter, setGalleryCatFilter] = useState('');
  const [zoomSketch, setZoomSketch] = useState<{ record: SketchRecord; url: string } | null>(null);
  const [zoomScale, setZoomScale] = useState(1);
  const [backupMsg, setBackupMsg] = useState<string | null>(null);
  const restoreInputRef = useRef<HTMLInputElement>(null);

  // Part B attempt ledger & Weak Areas
  const [attempts, setAttempts] = useState<PracticeAttempt[]>([]);
  const [weakAreas, setWeakAreas] = useState<WeakArea[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterCat, setFilterCat] = useState('');
  const [filterStatus, setFilterStatus] = useState('');

  // Part A CBT & progress
  const [partAAttempts, setPartAAttempts] = useState<PartAAttemptRecord[]>([]);
  const [partAProgress, setPartAProgress] = useState<Record<string, PartAQuestionProgressItem>>({});

  // Manual weak area flag form
  const [waType, setWaType] = useState<'category' | 'competency' | 'theme' | 'programme'>('category');
  const [waName, setWaName] = useState(taxonomy.categories[0]);
  const [waSeverity, setWaSeverity] = useState<'low' | 'medium' | 'high'>('high');
  const [waNotes, setWaNotes] = useState('');
  const [addingWa, setAddingWa] = useState(false);

  // Manual offline attempt + sketch upload form
  const [showManualLog, setShowManualLog] = useState(false);
  const [mTitle, setMTitle] = useState('');
  const [mCat, setMCat] = useState(taxonomy.categories[0]);
  const [mProg, setMProg] = useState(taxonomy.programme_tags[0]);
  const [mMins, setMMins] = useState(30);
  const [mDiff, setMDiff] = useState<SelfDifficulty>('Medium');
  const [mStatus, setMStatus] = useState<AttemptStatus>('completed');
  const [mNotes, setMNotes] = useState('');
  const [mPhoto, setMPhoto] = useState<File | null>(null);
  const [savingAttempt, setSavingAttempt] = useState(false);
  const manualPhotoRef = useRef<HTMLInputElement>(null);

  const loadSketches = async () => {
    try {
      const list = await listSketchesForProfile(activeProfileCode);
      setSketches(list);
    } catch {
      setSketches([]);
    }
  };

  // Manage object URLs cleanly for thumbnails
  useEffect(() => {
    const next: Record<string, string> = {};
    for (const sk of sketches) {
      next[sk.id] = URL.createObjectURL(sk.thumb_blob);
    }
    setThumbUrls(next);
    return () => {
      Object.values(next).forEach((u) => URL.revokeObjectURL(u));
    };
  }, [sketches]);

  const load = async () => {
    setLoading(true);
    try {
      const localCache = loadLocalProfileCache(activeProfileCode);
      const [att, wa, paAtt, paProg] = await Promise.all([
        api.listAttempts({
          category: filterCat || undefined,
          status: filterStatus || undefined,
        }),
        api.listWeakAreas(),
        api.getPartAAttempts().catch(() => localCache.attempts),
        api.getPartAProgress().catch(() => ({
          profile_code: activeProfileCode,
          by_question: Object.fromEntries(localCache.progressItems.map((x) => [x.question_id, x])),
          by_category: {},
        })),
      ]);
      setAttempts(att);
      setWeakAreas(wa);
      setPartAAttempts(paAtt);
      setPartAProgress(paProg.by_question || {});
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    loadSketches();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterCat, filterStatus, activeProfileCode]);

  const openFullZoom = (sk: SketchRecord) => {
    const url = URL.createObjectURL(sk.full_blob);
    setZoomSketch({ record: sk, url });
    setZoomScale(1);
  };

  const closeFullZoom = () => {
    if (zoomSketch?.url) URL.revokeObjectURL(zoomSketch.url);
    setZoomSketch(null);
    setZoomScale(1);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && zoomSketch) closeFullZoom();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoomSketch]);

  const optionsForWaType = () => {
    if (waType === 'category') return taxonomy.categories;
    if (waType === 'competency') return taxonomy.competencies;
    if (waType === 'theme') return taxonomy.recurring_themes.map((t) => t.label);
    return taxonomy.programme_tags;
  };

  const handleWaTypeChange = (next: 'category' | 'competency' | 'theme' | 'programme') => {
    setWaType(next);
    if (next === 'category') setWaName(taxonomy.categories[0]);
    else if (next === 'competency') setWaName(taxonomy.competencies[0]);
    else if (next === 'theme') setWaName(taxonomy.recurring_themes[0].label);
    else setWaName(taxonomy.programme_tags[0]);
  };

  const handleAddWeakArea = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddingWa(true);
    try {
      await api.createWeakArea({
        area_type: waType,
        name: waName,
        severity: waSeverity,
        notes: waNotes.trim(),
      });
      setWaNotes('');
      await load();
      onDataChanged?.();
    } finally {
      setAddingWa(false);
    }
  };

  const handleDeleteWeakArea = async (id: string) => {
    await api.deleteWeakArea(id);
    await load();
    onDataChanged?.();
  };

  const handleCreateManualAttempt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mTitle.trim()) return;
    setSavingAttempt(true);
    try {
      const created = await api.createAttempt({
        question_id: null,
        question_title: mTitle.trim(),
        category: mCat,
        programme_tags: mProg ? [mProg] : [],
        exam_paper_id: null,
        time_allocated_minutes: 30,
        time_spent_seconds: Math.max(60, mMins * 60),
        self_difficulty: mDiff,
        status: mStatus,
        notes: mNotes.trim(),
        rubric_revealed: true,
      });

      if (mPhoto) {
        const rec = await saveSketchToIndexedDB(mPhoto, {
          profile_code: activeProfileCode,
          attempt_id: created.id,
          question_title: created.question_title,
          category: created.category,
          exam_tag: mProg || 'Sketch',
          time_spent_seconds: created.time_spent_seconds,
          self_difficulty: mDiff,
          notes: mNotes.trim(),
        });
        setBackupMsg(`Sketch compressed to ${formatBytesCompact(rec.size_bytes)} & saved to your Sketchbook.`);
        await loadSketches();
      }

      setMTitle('');
      setMNotes('');
      setMPhoto(null);
      setShowManualLog(false);
      await load();
      onDataChanged?.();
    } finally {
      setSavingAttempt(false);
    }
  };

  const handleDeleteAttempt = async (id: string) => {
    await api.deleteAttempt(id);
    await load();
    onDataChanged?.();
  };

  const handleDeleteSketch = async (sk: SketchRecord) => {
    await deleteSketchById(sk.id);
    if (zoomSketch?.record.id === sk.id) closeFullZoom();
    await loadSketches();
  };

  const handleExportBackup = async () => {
    const count = await exportSketchbookBackup(activeProfileCode);
    setBackupMsg(`Exported ${count} compressed sketch(es) to backup JSON.`);
  };

  const handleImportBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const count = await importSketchbookBackup(file, activeProfileCode);
    await loadSketches();
    setBackupMsg(`Restored ${count} sketch(es) into this browser's Sketchbook.`);
  };

  const filteredSketches = useMemo(
    () => (galleryCatFilter ? sketches.filter((s) => s.category === galleryCatFilter) : sketches),
    [sketches, galleryCatFilter]
  );

  const totalSketchBytes = useMemo(
    () => sketches.reduce((sum, s) => sum + s.size_bytes + s.thumb_blob.size, 0),
    [sketches]
  );

  const partAByCategory = useMemo(() => {
    const map: Record<string, { correct: number; wrong: number; total: number }> = {};
    for (const item of Object.values(partAProgress)) {
      const cat = item.category || 'General';
      if (!map[cat]) map[cat] = { correct: 0, wrong: 0, total: 0 };
      if (item.status === 'correct') {
        map[cat].correct += 1;
        map[cat].total += 1;
      } else if (item.status === 'wrong') {
        map[cat].wrong += 1;
        map[cat].total += 1;
      }
    }
    return Object.entries(map).sort((a, b) => b[1].total - a[1].total);
  }, [partAProgress]);

  return (
    <div className="space-y-7">
      {/* Header */}
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[#dddddd] pb-5">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#777777]">
            Attempts, Drawings &amp; Progress Archive
          </p>
          <h1 className="text-[28px] sm:text-[34px] font-medium tracking-[-0.025em] text-[#111111] mt-1">
            My Log &amp; Sketchbook
          </h1>
          <p className="text-sm text-[#666666] mt-1 max-w-2xl">
            Every drawing you upload (compressed cleanly on your device — zero server bloat), your Part B sketch log,
            and Part A CBT history in one place.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setShowManualLog((s) => !s);
            setSubTab('attempts');
          }}
          className="juice-btn juice-btn-primary !h-10 !px-4 !text-xs"
        >
          <Plus className="w-3.5 h-3.5" />
          Log Sketch / Upload Photo
        </button>
      </header>

      {/* Sub-Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#dddddd]">
        <div className="flex items-center gap-6" role="tablist" aria-label="Archive sections">
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'gallery'}
            onClick={() => selectSubTab('gallery')}
            className={`juice-tab-btn pb-3 text-sm inline-flex items-center gap-1.5 ${
              subTab === 'gallery' ? 'active' : ''
            }`}
          >
            <ImageIcon className="w-4 h-4" />
            Sketchbook ({sketches.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'attempts'}
            onClick={() => selectSubTab('attempts')}
            className={`juice-tab-btn pb-3 text-sm inline-flex items-center gap-1.5 ${
              subTab === 'attempts' ? 'active' : ''
            }`}
          >
            <BookOpen className="w-4 h-4" />
            Sketch Log &amp; Weak Areas ({attempts.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'part_a'}
            onClick={() => selectSubTab('part_a')}
            className={`juice-tab-btn pb-3 text-sm inline-flex items-center gap-1.5 ${
              subTab === 'part_a' ? 'active' : ''
            }`}
          >
            <MonitorCheck className="w-4 h-4" />
            Part A CBT History ({partAAttempts.length})
          </button>
        </div>

        <div className="text-[11.5px] font-mono-exam text-[#777777] pb-2">
          Device Sketchbook: {formatBytesCompact(totalSketchBytes)}
        </div>
      </div>

      {backupMsg && (
        <div className="rounded-[12px] border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-900 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-2 font-medium">
            <CheckCircle2 className="w-4 h-4 text-emerald-700" />
            {backupMsg}
          </span>
          <button type="button" onClick={() => setBackupMsg(null)} className="cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* TAB 1: VISUAL SKETCHBOOK GALLERY */}
      {subTab === 'gallery' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Filter sketchbook by category"
                value={galleryCatFilter}
                onChange={(e) => setGalleryCatFilter(e.target.value)}
                className="h-9 px-3 rounded-[10px] border border-[#dddddd] bg-white text-xs font-medium"
              >
                <option value="">All Categories ({sketches.length})</option>
                {taxonomy.categories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={restoreInputRef}
                type="file"
                accept=".json"
                onChange={handleImportBackup}
                className="hidden"
              />
              <button
                type="button"
                onClick={handleExportBackup}
                disabled={sketches.length === 0}
                className="juice-btn juice-btn-white !h-9 !px-3.5 !text-xs disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
                Export Backup
              </button>
              <button
                type="button"
                onClick={() => restoreInputRef.current?.click()}
                className="juice-btn juice-btn-white !h-9 !px-3.5 !text-xs"
              >
                <Upload className="w-3.5 h-3.5" />
                Restore Backup
              </button>
            </div>
          </div>

          {filteredSketches.length === 0 ? (
            <div className="juice-card p-10 text-center space-y-3">
              <div className="w-12 h-12 rounded-full bg-[#f7f6f4] border border-[#dddddd] flex items-center justify-center mx-auto text-[#111111]">
                <Camera className="w-5 h-5" />
              </div>
              <h2 className="text-lg font-medium text-[#111111]">No drawings uploaded yet</h2>
              <p className="text-xs text-[#666666] max-w-md mx-auto leading-relaxed">
                Upload a photo right from any sketch prompt or from a Today checklist task. Photos are compressed cleanly on your device (~75 KB each) so your database stays fast.
              </p>
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setSubTab('attempts');
                    setShowManualLog(true);
                  }}
                  className="juice-btn juice-btn-primary !h-9 !px-4 !text-xs"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Upload Your First Sketch
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredSketches.map((sk) => {
                const thumbUrl = thumbUrls[sk.id];
                return (
                  <article key={sk.id} className="juice-card overflow-hidden flex flex-col">
                    <button
                      type="button"
                      onClick={() => openFullZoom(sk)}
                      className="relative bg-[#faf9f7] border-b border-[#dddddd] aspect-[4/3] w-full overflow-hidden group cursor-zoom-in"
                    >
                      {thumbUrl && (
                        <img
                          src={thumbUrl}
                          alt={sk.question_title}
                          className="w-full h-full object-contain group-hover:scale-[1.02] transition-transform"
                        />
                      )}
                      <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded bg-black/70 text-white text-[10px] font-mono-exam inline-flex items-center gap-1">
                        <ZoomIn className="w-3 h-3" />
                        {formatBytesCompact(sk.size_bytes)}
                      </span>
                    </button>
                    <div className="p-4 space-y-2 flex-1 flex flex-col justify-between">
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-1.5 text-[10.5px]">
                          <span className="px-2 py-0.5 rounded bg-[#111111] text-white font-semibold">
                            {sk.category}
                          </span>
                          {sk.exam_tag && (
                            <span className="px-2 py-0.5 rounded bg-[#f5f4f2] border border-[#dddddd] text-[#444444] font-medium">
                              {sk.exam_tag}
                            </span>
                          )}
                          <span className="px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-900 font-medium">
                            {sk.self_difficulty}
                          </span>
                        </div>
                        <h3 className="text-sm font-semibold text-[#111111] line-clamp-2">
                          {sk.question_title}
                        </h3>
                        {sk.notes && <p className="text-xs text-[#666666] line-clamp-2 italic">“{sk.notes}”</p>}
                      </div>

                      <div className="pt-2 border-t border-[#eeeeee] flex items-center justify-between text-[11px] text-[#777777]">
                        <span>
                          {sk.time_spent_seconds > 0 ? `${formatDuration(sk.time_spent_seconds)} · ` : ''}
                          {new Date(sk.created_at).toLocaleDateString()}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleDeleteSketch(sk)}
                          className="p-1 rounded text-[#777777] hover:text-[#df2924] cursor-pointer"
                          title="Delete drawing"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: ATTEMPT LEDGER & WEAK AREAS */}
      {subTab === 'attempts' && (
        <div className="space-y-5">
          {showManualLog && (
            <form
              onSubmit={handleCreateManualAttempt}
              className="juice-card p-5 space-y-3 border-[1.5px] border-[#111111]"
            >
              <h3 className="text-sm font-semibold text-[#111111]">
                Log Pen-and-Paper Sketch Attempt
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <input
                  type="text"
                  required
                  value={mTitle}
                  onChange={(e) => setMTitle(e.target.value)}
                  placeholder="Question title / topic"
                  className="sm:col-span-2 text-sm px-3 py-2 rounded-[10px] border border-[#dddddd]"
                />
                <select
                  aria-label="Attempt category"
                  value={mCat}
                  onChange={(e) => setMCat(e.target.value)}
                  className="text-xs px-3 py-2 rounded-[10px] border border-[#dddddd] bg-white"
                >
                  {taxonomy.categories.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Attempt programme tag"
                  value={mProg}
                  onChange={(e) => setMProg(e.target.value)}
                  className="text-xs px-3 py-2 rounded-[10px] border border-[#dddddd] bg-white"
                >
                  {taxonomy.programme_tags.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <input
                  aria-label="Minutes spent"
                  type="number"
                  min={1}
                  max={240}
                  value={mMins}
                  onChange={(e) => setMMins(Number(e.target.value))}
                  placeholder="Minutes spent"
                  className="font-mono-exam text-xs px-3 py-2 rounded-[10px] border border-[#dddddd]"
                />
                <select
                  aria-label="Self difficulty"
                  value={mDiff}
                  onChange={(e) => setMDiff(e.target.value as SelfDifficulty)}
                  className="text-xs px-3 py-2 rounded-[10px] border border-[#dddddd] bg-white"
                >
                  {(['Easy', 'Medium', 'Hard', 'Very Hard'] as const).map((d) => (
                    <option key={d} value={d}>
                      Difficulty: {d}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Attempt status"
                  value={mStatus}
                  onChange={(e) => setMStatus(e.target.value as AttemptStatus)}
                  className="text-xs px-3 py-2 rounded-[10px] border border-[#dddddd] bg-white"
                >
                  <option value="completed">Completed</option>
                  <option value="skipped">Skipped</option>
                  <option value="in_progress">In Progress</option>
                </select>
                <div>
                  <input
                    ref={manualPhotoRef}
                    type="file"
                    accept="image/*"
                    onChange={(e) => setMPhoto(e.target.files?.[0] || null)}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => manualPhotoRef.current?.click()}
                    className="w-full h-full min-h-[36px] inline-flex items-center justify-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-[10px] border border-[#dddddd] bg-[#faf9f7] hover:border-[#111111] cursor-pointer"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    {mPhoto ? `${mPhoto.name.slice(0, 16)}…` : 'Attach Sketch Photo'}
                  </button>
                </div>
              </div>
              <input
                type="text"
                value={mNotes}
                onChange={(e) => setMNotes(e.target.value)}
                placeholder="Notes on composition, time pressure, improvements..."
                className="w-full text-xs px-3 py-2 rounded-[10px] border border-[#dddddd]"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowManualLog(false)}
                  className="juice-btn juice-btn-white !h-9 !px-4 !text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingAttempt}
                  className="juice-btn juice-btn-primary !h-9 !px-4 !text-xs"
                >
                  {savingAttempt ? 'Saving…' : 'Save Attempt'}
                </button>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            {/* Attempt Log Table */}
            <section className="xl:col-span-8 juice-card overflow-hidden">
              <div className="p-4 border-b border-[#dddddd] flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-lg font-medium text-[#111111]">
                  Attempt Log ({attempts.length})
                </h2>
                <div className="flex gap-2">
                  <select
                    aria-label="Filter attempt log by category"
                    value={filterCat}
                    onChange={(e) => setFilterCat(e.target.value)}
                    className="text-xs px-2.5 py-1.5 rounded-[8px] border border-[#dddddd] bg-white"
                  >
                    <option value="">All categories</option>
                    {taxonomy.categories.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Filter attempt log by status"
                    value={filterStatus}
                    onChange={(e) => setFilterStatus(e.target.value)}
                    className="text-xs px-2.5 py-1.5 rounded-[8px] border border-[#dddddd] bg-white"
                  >
                    <option value="">All statuses</option>
                    <option value="completed">Completed</option>
                    <option value="skipped">Skipped</option>
                    <option value="in_progress">In Progress</option>
                  </select>
                </div>
              </div>

              {loading ? (
                <div className="p-10 text-center text-xs text-[#666666]">Loading practice history...</div>
              ) : attempts.length === 0 ? (
                <div className="p-10 text-center space-y-2">
                  <p className="text-sm text-[#555555]">No sketch attempts logged yet.</p>
                  <p className="text-xs text-[#777777]">
                    Upload a drawing from Today/Practice, finish a 1-Hr Mock, or click Log Sketch above.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-[#dddddd]">
                  {attempts.map((a) => (
                    <div key={a.id} className="p-4 flex items-start justify-between gap-4">
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-[#111111]">{a.question_title}</span>
                          <span
                            className={`text-[11px] font-medium px-2 py-0.5 rounded-full inline-flex items-center gap-1 ${
                              a.status === 'completed'
                                ? 'bg-emerald-50 text-emerald-700'
                                : a.status === 'skipped'
                                  ? 'bg-rose-50 text-rose-700'
                                  : 'bg-amber-50 text-amber-800'
                            }`}
                          >
                            {a.status === 'completed' ? (
                              <CheckCircle2 className="w-3 h-3" />
                            ) : (
                              <AlertCircle className="w-3 h-3" />
                            )}
                            {a.status}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 text-xs text-[#666666]">
                          <span className="px-2 py-0.5 rounded bg-[#faf9f7] border border-[#dddddd] text-[#444444]">
                            {a.category}
                          </span>
                          <span className="font-mono-exam inline-flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            {formatDuration(a.time_spent_seconds)}
                          </span>
                          <span>Difficulty: {a.self_difficulty}</span>
                          <span>• {new Date(a.attempted_at).toLocaleDateString()}</span>
                        </div>

                        {a.notes && <p className="text-xs text-[#555555] italic">“{a.notes}”</p>}
                      </div>

                      <button
                        type="button"
                        onClick={() => handleDeleteAttempt(a.id)}
                        className="p-1.5 rounded text-[#666666] hover:text-rose-700 hover:bg-rose-50 cursor-pointer shrink-0"
                        title="Delete attempt"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Weak Areas Flagging Panel */}
            <section className="xl:col-span-4 juice-card p-5 space-y-5">
              <div>
                <h2 className="text-lg font-medium text-[#111111] flex items-center gap-2">
                  <Flag className="w-4 h-4 text-[#df2924]" />
                  My Weak Areas
                </h2>
                <p className="text-xs text-[#666666] mt-1">
                  Flag topics where you want extra weight inside your Today Plan checklist.
                </p>
              </div>

              <form onSubmit={handleAddWeakArea} className="space-y-3 border-b border-[#dddddd] pb-5">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-semibold uppercase text-[#666666] mb-1">
                      Area Type
                    </label>
                    <select
                      aria-label="Weak area type"
                      value={waType}
                      onChange={(e) =>
                        handleWaTypeChange(
                          e.target.value as 'category' | 'competency' | 'theme' | 'programme'
                        )
                      }
                      className="w-full text-xs px-2.5 py-2 rounded-[8px] border border-[#dddddd] bg-white"
                    >
                      <option value="category">Category</option>
                      <option value="competency">Skill / Competency</option>
                      <option value="theme">Theme</option>
                      <option value="programme">Discipline</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold uppercase text-[#666666] mb-1">
                      Severity
                    </label>
                    <select
                      aria-label="Weak area severity"
                      value={waSeverity}
                      onChange={(e) => setWaSeverity(e.target.value as 'low' | 'medium' | 'high')}
                      className="w-full text-xs px-2.5 py-2 rounded-[8px] border border-[#dddddd] bg-white"
                    >
                      <option value="high">High Priority</option>
                      <option value="medium">Medium Priority</option>
                      <option value="low">Low Priority</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold uppercase text-[#666666] mb-1">
                    Topic / Item
                  </label>
                  <select
                    aria-label="Weak area topic"
                    value={waName}
                    onChange={(e) => setWaName(e.target.value)}
                    className="w-full text-xs px-2.5 py-2 rounded-[8px] border border-[#dddddd] bg-white"
                  >
                    {optionsForWaType().map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>

                <input
                  type="text"
                  value={waNotes}
                  onChange={(e) => setWaNotes(e.target.value)}
                  placeholder="Why it needs work (e.g., ellipse perspective)"
                  className="w-full text-xs px-3 py-2 rounded-[8px] border border-[#dddddd]"
                />

                <button
                  type="submit"
                  disabled={addingWa}
                  className="w-full juice-btn juice-btn-white !h-9 !text-xs"
                >
                  {addingWa ? 'Flagging...' : 'Flag as Weak Area'}
                </button>
              </form>

              <div className="space-y-2.5">
                {weakAreas.length === 0 ? (
                  <p className="text-xs text-[#666666] italic">No manual weak areas flagged yet.</p>
                ) : (
                  weakAreas.map((w) => (
                    <div
                      key={w.id}
                      className="p-3 rounded-[10px] border border-[#dddddd] bg-[#faf9f7] flex items-start justify-between gap-2 text-xs"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-[#111111]">{w.name}</span>
                          <span
                            className={`text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded ${
                              w.severity === 'high'
                                ? 'bg-rose-100 text-rose-800'
                                : w.severity === 'medium'
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-stone-200 text-stone-700'
                            }`}
                          >
                            {w.severity}
                          </span>
                        </div>
                        <div className="text-[11px] text-[#666666] uppercase">{w.area_type}</div>
                        {w.notes && <div className="text-[#555555]">{w.notes}</div>}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteWeakArea(w.id)}
                        className="p-1 text-[#666666] hover:text-rose-700 cursor-pointer"
                        title="Remove weak area"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </section>
          </div>
        </div>
      )}

      {/* TAB 3: PART A CBT & TOPIC READINESS */}
      {subTab === 'part_a' && (
        <div className="space-y-5">
          <div className="juice-card p-5 space-y-4">
            <h2 className="text-lg font-medium text-[#111111]">
              Part A Accuracy by Topic
            </h2>
            {partAByCategory.length === 0 ? (
              <p className="text-xs text-[#666666]">
                No Part A questions graded yet. Solve a 10-question diagnostic set in Today&apos;s Plan or Part A CBT to build your topic chart.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {partAByCategory.map(([cat, st]) => {
                  const pct = st.total > 0 ? Math.round((st.correct / st.total) * 100) : 0;
                  return (
                    <div key={cat} className="p-3.5 rounded-[12px] border border-[#dddddd] bg-[#faf9f7] space-y-1.5">
                      <div className="text-xs font-semibold text-[#111111]">{cat}</div>
                      <div className="flex items-center justify-between text-xs font-mono-exam">
                        <span className="text-emerald-700 font-semibold">{st.correct} ✓</span>
                        <span className="text-rose-700 font-semibold">{st.wrong} ✗</span>
                        <span className="font-bold text-[#111111]">{pct}%</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-white border border-[#dddddd] overflow-hidden">
                        <div className="h-full bg-[#2f6e49]" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="juice-card overflow-hidden">
            <div className="p-4 border-b border-[#dddddd]">
              <h2 className="text-lg font-medium text-[#111111]">
                Submitted 1-Hr CBT Mocks ({partAAttempts.length})
              </h2>
            </div>
            {partAAttempts.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#666666]">
                No submitted CBT mocks yet. Launch CEED, UCEED, or NIFT Part A CBT from the sidebar.
              </div>
            ) : (
              <div className="divide-y divide-[#dddddd]">
                {partAAttempts.map((a) => (
                  <div key={a.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="text-sm font-semibold text-[#111111]">{a.paper_title}</div>
                      <div className="text-xs text-[#666666]">
                        {a.exam} · {a.attempted_count}/{a.total_questions} attempted · {a.correct_count} correct · {a.wrong_count} wrong · {formatDuration(a.time_spent_seconds)}
                      </div>
                    </div>
                    <div className="text-right font-mono-exam">
                      <div className="text-base font-bold text-[#111111]">
                        {a.score} <span className="text-xs font-normal text-[#777777]">/ {a.max_score}</span>
                      </div>
                      <div className="text-[11px] text-[#777777]">
                        {new Date(a.created_at).toLocaleDateString()}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Fullscreen Sketch Lightbox */}
      {zoomSketch && (
        <div
          className="fixed inset-0 z-[80] bg-black/80 flex flex-col items-center justify-center p-4"
          onClick={closeFullZoom}
        >
          <div
            className="bg-white rounded-xl max-w-5xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-[#111111] text-white px-4 py-2.5 flex items-center justify-between text-xs">
              <span className="font-semibold truncate">
                {zoomSketch.record.question_title} • {zoomSketch.record.category}
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setZoomScale((s) => Math.max(0.75, s - 0.25))}
                  className="p-1 rounded hover:bg-white/20 cursor-pointer"
                  aria-label="Zoom out"
                >
                  <ZoomOut className="w-4 h-4" />
                </button>
                <span className="font-mono-exam">{Math.round(zoomScale * 100)}%</span>
                <button
                  type="button"
                  onClick={() => setZoomScale((s) => Math.min(2.75, s + 0.25))}
                  className="p-1 rounded hover:bg-white/20 cursor-pointer"
                  aria-label="Zoom in"
                >
                  <ZoomIn className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={closeFullZoom}
                  className="p-1 rounded hover:bg-white/20 cursor-pointer ml-1"
                  aria-label="Close lightbox"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-auto bg-[#f5f5f5] p-4 flex items-start justify-center">
              <img
                src={zoomSketch.url}
                alt={zoomSketch.record.question_title}
                className="bg-white border border-[#dddddd] shadow-sm transition-transform origin-top"
                style={{ width: `${zoomScale * 100}%`, maxWidth: 'none' }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
