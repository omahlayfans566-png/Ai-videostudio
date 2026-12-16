import { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Loader2, AlertCircle, Pencil, Check, X,
  BookOpen, Users, Film, Clapperboard, Sparkles,
  Wand2, Clock, Mic2, AlertTriangle, ChevronDown, ChevronUp,
  MessageSquare, MapPin, Heart,
} from 'lucide-react';
import { fetchProject, updateProject, deleteProject } from '../api/projects';
import { analyzeStory, fetchProviders } from '../api/analysis';
import Button from '../components/ui/Button';
import Badge from '../components/ui/Badge';
import Breadcrumbs from '../components/ui/Breadcrumbs';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import { Tabs, type TabItem } from '../components/ui/Tabs';
import { Input, Textarea, Select } from '../components/ui/Input';
import { useToast, ToastContainer } from '../components/ui/Toast';
import { ART_STYLES } from '../components/ProjectForm';
import CharactersTab from '../components/project-tabs/CharactersTab';
import ScenesTab from '../components/project-tabs/ScenesTab';
import AudioTab from '../components/project-tabs/AudioTab';
import VideoTab from '../components/project-tabs/VideoTab';
import type { Project, AudioMode, StoryAnalysis, Character, Scene } from '../types';

// ── Helpers ──────────────────────────────────────────────────────────────────

function statusVariant(s: Project['status']): 'success' | 'warning' | 'danger' | 'default' {
  switch (s) {
    case 'completed': return 'success';
    case 'processing': return 'warning';
    case 'failed': return 'danger';
    default: return 'default';
  }
}

const DURATION_OPTIONS = [
  { value: '60', label: '1 minute' },
  { value: '300', label: '5 minutes' },
  { value: '600', label: '10 minutes' },
  { value: '1200', label: '20 minutes' },
  { value: '1800', label: '30 minutes' },
];

const AUDIO_OPTIONS = [
  { value: 'narration_dialogue', label: 'Narrator + character dialogue (default)' },
  { value: 'narration_only', label: 'Narrator only' },
];

function formatDuration(secs: number | null): string {
  if (!secs) return '—';
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return m > 0 ? `${m}m ${s > 0 ? s + 's' : ''}`.trim() : `${s}s`;
}

// ── Storyboard result panel ───────────────────────────────────────────────────

interface StoryboardPanelProps {
  analysis: StoryAnalysis;
  characters: Character[];
  scenes: Scene[];
  note?: string;
}

function StoryboardPanel({ analysis, characters, scenes, note }: StoryboardPanelProps) {
  const [expanded, setExpanded] = useState<string | null>(null);

  const totalSecs = scenes.reduce((s, sc) => s + (sc.duration_seconds ?? 0), 0);

  return (
    <div className="flex flex-col gap-4">
      {/* Warning if story was short */}
      {(!analysis.sufficient_material || note) && (
        <div className="flex gap-2 bg-yellow-50 border border-yellow-200 rounded-lg px-4 py-3">
          <AlertTriangle className="h-4 w-4 text-yellow-600 flex-shrink-0 mt-0.5" />
          <p className="text-sm text-yellow-800">
            {note ?? 'The story material may be shorter than the requested duration. Scenes reflect the actual narrative content.'}
          </p>
        </div>
      )}

      {/* Logline */}
      {analysis.logline && (
        <div className="bg-brand-50 border border-brand-100 rounded-lg px-4 py-3">
          <p className="text-xs font-semibold text-brand-600 mb-1">LOGLINE</p>
          <p className="text-sm text-brand-900">{analysis.logline}</p>
        </div>
      )}

      {/* Summary stats */}
      <div className="grid grid-cols-3 gap-3">
        <div className="bg-white rounded-lg border border-gray-200 px-4 py-3 text-center">
          <p className="text-2xl font-bold text-gray-900">{scenes.length}</p>
          <p className="text-xs text-gray-500 mt-0.5">Scenes</p>
        </div>
        <div className="bg-white rounded-lg border border-gray-200 px-4 py-3 text-center">
          <p className="text-2xl font-bold text-gray-900">{characters.length}</p>
          <p className="text-xs text-gray-500 mt-0.5">Characters</p>
        </div>
        <div className="bg-white rounded-lg border border-gray-200 px-4 py-3 text-center">
          <p className="text-2xl font-bold text-gray-900">{formatDuration(totalSecs)}</p>
          <p className="text-xs text-gray-500 mt-0.5">Est. duration</p>
        </div>
      </div>

      {/* Characters */}
      {characters.length > 0 && (
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm">
          <div className="px-5 py-3 border-b border-gray-100">
            <h4 className="font-semibold text-gray-900 text-sm">Characters identified</h4>
          </div>
          <div className="p-4 flex flex-wrap gap-2">
            {characters.map(ch => (
              <div key={ch.id} className="bg-gray-50 border border-gray-200 rounded-lg px-3 py-2 text-sm">
                <p className="font-medium text-gray-900">{ch.name}</p>
                {ch.age && <p className="text-xs text-gray-500">{ch.age}{ch.voice_hint ? ` · ${ch.voice_hint}` : ''}</p>}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Scenes */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm">
        <div className="px-5 py-3 border-b border-gray-100">
          <h4 className="font-semibold text-gray-900 text-sm">Storyboard</h4>
          <p className="text-xs text-gray-400 mt-0.5">Click a scene to expand details</p>
        </div>
        <div className="divide-y divide-gray-100">
          {scenes.map((sc, i) => {
            const isOpen = expanded === sc.id;
            let dialogue: Array<{ speaker: string; line: string; emotion?: string }> = [];
            try { dialogue = JSON.parse(sc.dialogue_json ?? '[]'); } catch { /* ok */ }

            return (
              <div key={sc.id}>
                <button
                  className="w-full text-left px-5 py-3 flex items-center gap-3 hover:bg-gray-50"
                  onClick={() => setExpanded(isOpen ? null : sc.id)}
                >
                  <span className="text-xs font-bold text-gray-400 w-5 flex-shrink-0">{i + 1}</span>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-gray-900 truncate">{sc.title ?? `Scene ${i + 1}`}</p>
                    <p className="text-xs text-gray-400 truncate">{sc.narration_text.slice(0, 90)}{sc.narration_text.length > 90 ? '…' : ''}</p>
                  </div>
                  <div className="flex items-center gap-2 flex-shrink-0">
                    {sc.location && (
                      <span className="hidden sm:inline text-xs text-gray-400 flex items-center gap-1">
                        <MapPin className="h-3 w-3" />{sc.location}
                      </span>
                    )}
                    <span className="text-xs text-gray-400">{formatDuration(sc.duration_seconds)}</span>
                    {isOpen ? <ChevronUp className="h-4 w-4 text-gray-400" /> : <ChevronDown className="h-4 w-4 text-gray-400" />}
                  </div>
                </button>

                {isOpen && (
                  <div className="px-5 pb-4 pt-2 bg-gray-50 flex flex-col gap-3 text-sm">
                    {/* Meta row */}
                    <div className="flex flex-wrap gap-3">
                      {sc.location && (
                        <span className="flex items-center gap-1 text-xs text-gray-600">
                          <MapPin className="h-3 w-3 text-gray-400" /> {sc.location}
                        </span>
                      )}
                      {sc.mood && (
                        <span className="flex items-center gap-1 text-xs text-gray-600">
                          <Heart className="h-3 w-3 text-gray-400" /> {sc.mood}
                        </span>
                      )}
                      {sc.duration_seconds && (
                        <span className="flex items-center gap-1 text-xs text-gray-600">
                          <Clock className="h-3 w-3 text-gray-400" /> {formatDuration(sc.duration_seconds)}
                        </span>
                      )}
                    </div>

                    {/* Narration */}
                    <div>
                      <p className="text-xs font-semibold text-gray-500 mb-1">NARRATION</p>
                      <p className="text-gray-700 leading-relaxed whitespace-pre-wrap">{sc.narration_text}</p>
                    </div>

                    {/* Dialogue */}
                    {dialogue.length > 0 && (
                      <div>
                        <p className="text-xs font-semibold text-gray-500 mb-2 flex items-center gap-1">
                          <MessageSquare className="h-3 w-3" /> DIALOGUE
                        </p>
                        <div className="flex flex-col gap-1.5">
                          {dialogue.map((d, di) => (
                            <div key={di} className="flex gap-2">
                              <span className="text-xs font-semibold text-brand-700 flex-shrink-0 min-w-[80px]">{d.speaker}</span>
                              <span className="text-xs text-gray-700">"{d.line}"{d.emotion ? <span className="text-gray-400"> ({d.emotion})</span> : null}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Visual description */}
                    {sc.visual_description && (
                      <div>
                        <p className="text-xs font-semibold text-gray-500 mb-1">VISUAL DESCRIPTION</p>
                        <p className="text-xs text-gray-600 leading-relaxed">{sc.visual_description}</p>
                      </div>
                    )}

                    {/* Image prompt */}
                    {sc.image_prompt && (
                      <div className="bg-white border border-gray-200 rounded-lg p-3">
                        <p className="text-xs font-semibold text-gray-500 mb-1">IMAGE PROMPT</p>
                        <p className="text-xs text-gray-600 leading-relaxed font-mono">{sc.image_prompt}</p>
                      </div>
                    )}

                    {/* Camera + audio notes */}
                    <div className="grid grid-cols-2 gap-3">
                      {sc.camera_notes && (
                        <div>
                          <p className="text-xs font-semibold text-gray-500 mb-0.5">CAMERA</p>
                          <p className="text-xs text-gray-600">{sc.camera_notes}</p>
                        </div>
                      )}
                      {sc.audio_notes && (
                        <div>
                          <p className="text-xs font-semibold text-gray-500 mb-0.5">AUDIO / SFX</p>
                          <p className="text-xs text-gray-600">{sc.audio_notes}</p>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// ── Story tab ────────────────────────────────────────────────────────────────

function StoryTab({ project }: { project: Project }) {
  const queryClient = useQueryClient();
  const { toasts, toast, dismiss } = useToast();

  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(project.title);
  const [description, setDescription] = useState(project.description ?? '');
  const [storyText, setStoryText] = useState(project.story_text ?? '');
  const [style, setStyle] = useState(project.style);

  // Production settings
  const [duration, setDuration] = useState<string>(
    project.target_duration_seconds ? String(project.target_duration_seconds) : '300',
  );
  const [audioMode, setAudioMode] = useState<AudioMode>(
    project.audio_mode ?? 'narration_dialogue',
  );

  // Storyboard result state
  const [storyboardResult, setStoryboardResult] = useState<{
    analysis: StoryAnalysis; characters: Character[]; scenes: Scene[]; note?: string;
  } | null>(null);

  // Provider availability
  const { data: providers } = useQuery({
    queryKey: ['providers'],
    queryFn: fetchProviders,
    staleTime: 60_000,
  });

  const saveMutation = useMutation({
    mutationFn: (payload: Parameters<typeof updateProject>[1]) =>
      updateProject(project.id, payload),
    onSuccess: (updated) => {
      queryClient.setQueryData(['projects', project.id], updated);
      queryClient.invalidateQueries({ queryKey: ['projects'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      setEditing(false);
      toast.success('Project saved.');
    },
    onError: (err: Error) => toast.error(`Save failed: ${err.message}`),
  });

  const analyseMutation = useMutation({
    mutationFn: () =>
      analyzeStory(project.id, {
        target_duration_seconds: Number(duration),
        audio_mode: audioMode,
      }),
    onSuccess: (result) => {
      setStoryboardResult(result);
      queryClient.invalidateQueries({ queryKey: ['projects', project.id] });
      queryClient.invalidateQueries({ queryKey: ['scenes', project.id] });
      queryClient.invalidateQueries({ queryKey: ['characters', project.id] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      toast.success(`Analysis complete — ${result.scenes.length} scenes created.`);
      if (result.note) toast.warning(result.note);
    },
    onError: (err: Error) => toast.error(`Analysis failed: ${err.message}`),
  });

  function handleSave() {
    if (!title.trim()) { toast.error('Title cannot be empty.'); return; }
    saveMutation.mutate({
      title: title.trim(),
      description: description.trim() || undefined,
      story_text: storyText.trim() || undefined,
      style,
    });
  }

  function handleDiscard() {
    setTitle(project.title); setDescription(project.description ?? '');
    setStoryText(project.story_text ?? ''); setStyle(project.style);
    setEditing(false);
  }

  const storyProvider = providers?.storyAnalysis;
  const canAnalyse = !!project.story_text && project.story_text.trim().length >= 50;

  return (
    <>
      <div className="p-6 flex flex-col gap-6 max-w-3xl">

        {/* Project details */}
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm">
          <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
            <h3 className="font-semibold text-gray-900">Project details</h3>
            {!editing && (
              <Button variant="ghost" size="sm" onClick={() => setEditing(true)}>
                <Pencil className="h-3.5 w-3.5" /> Edit
              </Button>
            )}
          </div>
          <div className="px-6 py-5 flex flex-col gap-4">
            {editing ? (
              <>
                <Input label="Title" required value={title} onChange={e => setTitle(e.target.value)} maxLength={120} />
                <Input label="Description" value={description} onChange={e => setDescription(e.target.value)}
                  maxLength={500} hint={`${description.length}/500`} />
                <Select label="Art style" value={style} onChange={e => setStyle(e.target.value)} options={ART_STYLES} />
              </>
            ) : (
              <dl className="grid grid-cols-2 gap-4 text-sm">
                <div>
                  <dt className="text-gray-500">Title</dt>
                  <dd className="text-gray-900 font-medium mt-0.5">{project.title}</dd>
                </div>
                <div>
                  <dt className="text-gray-500">Art style</dt>
                  <dd className="text-gray-900 mt-0.5">
                    {ART_STYLES.find(s => s.value === project.style)?.label ?? project.style}
                  </dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-gray-500">Description</dt>
                  <dd className="text-gray-900 mt-0.5">
                    {project.description ?? <span className="italic text-gray-400">No description</span>}
                  </dd>
                </div>
                <div>
                  <dt className="text-gray-500">Status</dt>
                  <dd className="mt-0.5"><Badge variant={statusVariant(project.status)}>{project.status}</Badge></dd>
                </div>
                <div>
                  <dt className="text-gray-500">Last updated</dt>
                  <dd className="text-gray-900 mt-0.5">{new Date(project.updated_at).toLocaleString()}</dd>
                </div>
              </dl>
            )}
          </div>
        </div>

        {/* Story text */}
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm">
          <div className="px-6 py-4 border-b border-gray-100">
            <h3 className="font-semibold text-gray-900">Story text</h3>
            <p className="text-xs text-gray-400 mt-0.5">
              Write your complete story. AI Analysis will read this to build the storyboard automatically.
            </p>
          </div>
          <div className="px-6 py-5">
            {editing ? (
              <Textarea value={storyText} onChange={e => setStoryText(e.target.value)}
                rows={14} placeholder="Write or paste your story here…" />
            ) : project.story_text ? (
              <p className="text-sm text-gray-700 whitespace-pre-wrap leading-relaxed">{project.story_text}</p>
            ) : (
              <div className="text-center py-8">
                <BookOpen className="h-8 w-8 text-gray-300 mx-auto mb-2" />
                <p className="text-sm text-gray-400 italic">No story text yet.</p>
                <Button variant="ghost" size="sm" className="mt-3" onClick={() => setEditing(true)}>
                  <Pencil className="h-3.5 w-3.5" /> Add story text
                </Button>
              </div>
            )}
          </div>
        </div>

        {/* Save / discard */}
        {editing && (
          <div className="flex justify-end gap-3">
            <Button variant="secondary" onClick={handleDiscard} disabled={saveMutation.isPending}>
              <X className="h-4 w-4" /> Discard
            </Button>
            <Button onClick={handleSave} loading={saveMutation.isPending}>
              <Check className="h-4 w-4" /> Save changes
            </Button>
          </div>
        )}

        {/* ── AI Production settings + Analyse button ─────────────────────── */}
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm">
          <div className="px-6 py-4 border-b border-gray-100 flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-brand-600" />
            <h3 className="font-semibold text-gray-900">AI Production</h3>
          </div>
          <div className="px-6 py-5 flex flex-col gap-5">

            {/* Provider status */}
            {storyProvider && !storyProvider.configured && (
              <div className="flex gap-2 bg-amber-50 border border-amber-200 rounded-lg px-4 py-3">
                <AlertTriangle className="h-4 w-4 text-amber-600 flex-shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-medium text-amber-800">Story analysis not configured</p>
                  <p className="text-xs text-amber-700 mt-0.5">{storyProvider.notConfiguredReason}</p>
                </div>
              </div>
            )}

            {/* Duration */}
            <div className="grid grid-cols-2 gap-4">
              <Select
                label="Target video duration"
                value={duration}
                onChange={e => setDuration(e.target.value)}
                options={DURATION_OPTIONS}
                hint="AI uses this to control pacing"
              />
              <Select
                label="Audio mode"
                value={audioMode}
                onChange={e => setAudioMode(e.target.value as AudioMode)}
                options={AUDIO_OPTIONS}
              />
            </div>

            {/* Analyse button */}
            <div className="flex items-start gap-4">
              <div className="flex-1">
                <Button
                  onClick={() => analyseMutation.mutate()}
                  loading={analyseMutation.isPending}
                  disabled={!canAnalyse || (storyProvider ? !storyProvider.configured : false)}
                  className="w-full sm:w-auto"
                >
                  <Wand2 className="h-4 w-4" />
                  {analyseMutation.isPending ? 'Analysing story…' : 'Analyse Story with AI'}
                </Button>
                {!canAnalyse && (
                  <p className="text-xs text-gray-400 mt-2">
                    Add at least 50 characters of story text first.
                  </p>
                )}
                {analyseMutation.isPending && (
                  <p className="text-xs text-gray-500 mt-2 flex items-center gap-1.5">
                    <Loader2 className="h-3 w-3 animate-spin" />
                    Calling Gemini API · identifying characters · building scenes…
                  </p>
                )}
              </div>
            </div>

            {/* Provider info */}
            {storyProvider?.configured && (
              <p className="text-xs text-gray-400 flex items-center gap-1">
                <Mic2 className="h-3 w-3" />
                Using {storyProvider.name} · Free tier · ~15 RPM quota
              </p>
            )}

            {/* Disclaimer */}
            <div className="bg-gray-50 rounded-lg px-4 py-3 text-xs text-gray-500 leading-relaxed">
              <strong>What AI analysis does:</strong> reads your story, identifies characters with appearance details,
              divides it into cinematic scenes, writes narration and extracts dialogue per scene, generates image
              prompts and camera notes — all stored in your project. You can review and edit everything before
              proceeding to illustration generation.
            </div>
          </div>
        </div>

        {/* Storyboard result */}
        {storyboardResult && (
          <div>
            <div className="flex items-center gap-2 mb-3">
              <Sparkles className="h-4 w-4 text-green-600" />
              <h3 className="font-semibold text-gray-900">Analysis complete</h3>
              <span className="text-xs text-gray-400">
                — go to Characters and Scenes tabs to review and edit
              </span>
            </div>
            <StoryboardPanel
              analysis={storyboardResult.analysis}
              characters={storyboardResult.characters}
              scenes={storyboardResult.scenes}
              note={storyboardResult.note}
            />
          </div>
        )}

        {/* Previous analysis */}
        {!storyboardResult && project.production_status === 'analyzed' && project.analysis_json && (() => {
          let prev: StoryAnalysis | null = null;
          try { prev = JSON.parse(project.analysis_json) as StoryAnalysis; } catch { /* ok */ }
          if (!prev) return null;
          return (
            <div>
              <div className="flex items-center gap-2 mb-3">
                <Check className="h-4 w-4 text-green-500" />
                <h3 className="font-semibold text-gray-900">Previous analysis stored</h3>
                <span className="text-xs text-gray-400">— {prev.scenes?.length ?? 0} scenes · run Analyse again to update</span>
              </div>
              <div className="bg-green-50 border border-green-200 rounded-lg px-4 py-3 text-sm text-green-800">
                {prev.logline ?? 'Story has been analysed. Go to the Characters and Scenes tabs to review.'}
              </div>
            </div>
          );
        })()}

      </div>

      <ToastContainer toasts={toasts} onDismiss={dismiss} />
    </>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────

type TabId = 'story' | 'characters' | 'scenes' | 'audio' | 'video';

export default function ProjectDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { toasts, toast, dismiss } = useToast();

  const [activeTab, setActiveTab] = useState<TabId>('story');
  const [deleteOpen, setDeleteOpen] = useState(false);

  const { data: project, isLoading, isError, error } = useQuery({
    queryKey: ['projects', id],
    queryFn: () => fetchProject(id!),
    enabled: !!id,
  });

  const deleteMutation = useMutation({
    mutationFn: () => deleteProject(id!),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['projects'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      navigate('/projects');
    },
    onError: (err: Error) => {
      toast.error(`Delete failed: ${err.message}`);
      setDeleteOpen(false);
    },
  });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-full">
        <Loader2 className="h-8 w-8 animate-spin text-brand-600" />
      </div>
    );
  }

  if (isError || !project) {
    return (
      <div className="flex flex-col items-center justify-center h-full gap-3 text-red-600">
        <AlertCircle className="h-10 w-10" />
        <p className="font-medium">{(error as Error)?.message ?? 'Project not found'}</p>
        <button onClick={() => navigate('/projects')} className="text-sm text-brand-600 hover:underline">
          ← Back to projects
        </button>
      </div>
    );
  }

  const tabs: TabItem[] = [
    { id: 'story', label: 'Story', icon: <BookOpen className="h-4 w-4" /> },
    { id: 'characters', label: 'Characters', icon: <Users className="h-4 w-4" /> },
    { id: 'scenes', label: 'Scenes', icon: <Clapperboard className="h-4 w-4" /> },
    { id: 'audio', label: 'Audio', icon: <Mic2 className="h-4 w-4" /> },
    { id: 'video', label: 'Video', icon: <Film className="h-4 w-4" /> },
  ];

  return (
    <>
      <div className="flex flex-col h-full overflow-hidden">
        <div className="px-8 pt-6 pb-0 flex-shrink-0">
          <Breadcrumbs items={[{ label: 'Projects', to: '/projects' }, { label: project.title }]} />

          <div className="flex items-start justify-between mb-4">
            <div className="min-w-0">
              <div className="flex items-center gap-3">
                <h1 className="text-2xl font-bold text-gray-900 truncate">{project.title}</h1>
                <Badge variant={statusVariant(project.status)}>{project.status}</Badge>
                {project.production_status === 'analyzed' && (
                  <span className="inline-flex items-center gap-1 text-xs text-green-700 bg-green-50 border border-green-200 rounded-full px-2.5 py-0.5">
                    <Sparkles className="h-3 w-3" /> Analysed
                  </span>
                )}
              </div>
              {project.description && (
                <p className="text-gray-500 text-sm mt-1 truncate">{project.description}</p>
              )}
            </div>
            <Button
              variant="ghost" size="sm" onClick={() => setDeleteOpen(true)}
              className="text-red-500 hover:text-red-700 hover:bg-red-50 flex-shrink-0 ml-4"
            >
              Delete project
            </Button>
          </div>

          <Tabs tabs={tabs} active={activeTab} onChange={id => setActiveTab(id as TabId)} />
        </div>

        <div className="flex-1 overflow-y-auto">
          {activeTab === 'story' && <StoryTab project={project} />}
          {activeTab === 'characters' && <CharactersTab projectId={project.id} />}
          {activeTab === 'scenes' && <ScenesTab project={project} />}
          {activeTab === 'audio' && <AudioTab projectId={project.id} />}
          {activeTab === 'video' && <VideoTab projectId={project.id} />}
        </div>
      </div>

      <ConfirmDialog
        open={deleteOpen}
        title="Delete project"
        message={`Delete "${project.title}"? All characters, scenes, and jobs will be permanently removed.`}
        confirmLabel="Delete project"
        onConfirm={() => deleteMutation.mutate()}
        onCancel={() => setDeleteOpen(false)}
        isConfirming={deleteMutation.isPending}
      />

      <ToastContainer toasts={toasts} onDismiss={dismiss} />
    </>
  );
}
