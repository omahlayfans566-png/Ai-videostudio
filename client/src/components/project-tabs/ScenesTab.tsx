/**
 * ScenesTab — Milestone 5
 *
 * Preserves all M2 functionality (manual edit, reorder, auto-split).
 * Adds M5 scene illustration generation:
 *   - "Generate All Illustrations" batch button
 *   - Per-scene generate / regenerate / approve / reject controls
 *   - Scene image preview with approval status badge
 *   - Prompt preview (expandable)
 *   - Honest provider and consistency notes
 *   - Progress counter during batch generation
 */
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Clapperboard, Plus, Trash2, Pencil, Loader2,
  ChevronUp, ChevronDown, Scissors, Check, X, Info,
  Wand2, Image, AlertTriangle, Eye, EyeOff,
  ShieldCheck, RefreshCw, ThumbsUp, ThumbsDown, Sparkles,
} from 'lucide-react';
import {
  fetchScenes, createScene, updateScene, deleteScene,
  bulkCreateScenes, reorderScenes,
} from '../../api/scenes';
import {
  fetchIllustrationStatus, generateAllIllustrations,
  generateSingleSceneImage, approveSceneImage, rejectSceneImage,
  fetchIllustrationProvider,
} from '../../api/illustrations';
import Button from '../ui/Button';
import ConfirmDialog from '../ui/ConfirmDialog';
import { Input, Textarea } from '../ui/Input';
import { useToast, ToastContainer } from '../ui/Toast';
import type { Project, Scene } from '../../types';

// ─── Helpers ─────────────────────────────────────────────────────────────────

function estimateDuration(scenes: Scene[]): number {
  const words = scenes.reduce((s, sc) =>
    s + sc.narration_text.trim().split(/\s+/).filter(Boolean).length, 0);
  return Math.round((words / 120) * 60);
}

function formatDuration(s: number): string {
  const m = Math.floor(s / 60); const sec = s % 60;
  return m > 0 ? `${m}m ${sec}s` : `${sec}s`;
}

const MIN_WORDS = 10;
function splitIntoScenes(text: string): Array<{ narration_text: string; image_prompt: string }> {
  const paras = text.split(/\n{2,}/).map(p => p.replace(/\n/g, ' ').trim()).filter(Boolean);
  const merged: string[] = [];
  let buf = '';
  for (const p of paras) {
    if (!buf) { buf = p; continue; }
    if (p.split(/\s+/).length < MIN_WORDS) buf += ' ' + p;
    else { merged.push(buf); buf = p; }
  }
  if (buf) merged.push(buf);
  return merged.map(t => ({ narration_text: t, image_prompt: '' }));
}

const IMG_STATUS_COLOR: Record<string, string> = {
  pending: 'bg-gray-100 text-gray-500',
  generating_image: 'bg-blue-100 text-blue-700',
  ready: 'bg-green-100 text-green-700',
  failed: 'bg-red-100 text-red-700',
};

const APPROVAL_BADGE: Record<string, { color: string; label: string }> = {
  pending: { color: 'bg-yellow-100 text-yellow-700', label: 'Awaiting review' },
  approved: { color: 'bg-green-100  text-green-700', label: 'Approved' },
  rejected: { color: 'bg-red-100    text-red-700', label: 'Rejected' },
};

// ─── Scene row ────────────────────────────────────────────────────────────────

interface SceneRowProps {
  scene: Scene;
  index: number;
  total: number;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onDelete: () => void;
  onSave: (narration: string, prompt: string) => void;
  isSaving: boolean;
  projectId: string;
}

function SceneRow({ scene, index, total, onMoveUp, onMoveDown, onDelete, onSave, isSaving, projectId }: SceneRowProps) {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [editing, setEditing] = useState(false);
  const [narration, setNarration] = useState(scene.narration_text);
  const [prompt, setPrompt] = useState(scene.image_prompt ?? '');
  const [showPrompt, setShowPrompt] = useState(false);
  const [confirmRegen, setConfirmRegen] = useState(false);

  const imgSrc = scene.image_path ? `/uploads/scenes/${scene.image_path}` : null;
  const isGenerating = scene.image_status === 'generating_image';

  const genMutation = useMutation({
    mutationFn: (force: boolean) => generateSingleSceneImage(scene.id, force),
    onSuccess: ({ scene: updated, consistency_note }) => {
      queryClient.setQueryData(['scenes', projectId], (old: Scene[] = []) =>
        old.map(s => s.id === updated.id ? updated : s));
      queryClient.invalidateQueries({ queryKey: ['illustration-status', projectId] });
      toast.success(`Scene ${index + 1} illustrated.`);
      if (consistency_note) toast.info(consistency_note.slice(0, 100) + '…');
      setConfirmRegen(false);
    },
    onError: (e: Error) => toast.error(`Scene ${index + 1}: ${e.message}`),
  });

  const approveMutation = useMutation({
    mutationFn: () => approveSceneImage(scene.id),
    onSuccess: (updated) => {
      queryClient.setQueryData(['scenes', projectId], (old: Scene[] = []) =>
        old.map(s => s.id === updated.id ? updated : s));
      queryClient.invalidateQueries({ queryKey: ['illustration-status', projectId] });
      toast.success(`Scene ${index + 1} approved.`);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const rejectMutation = useMutation({
    mutationFn: () => rejectSceneImage(scene.id),
    onSuccess: (updated) => {
      queryClient.setQueryData(['scenes', projectId], (old: Scene[] = []) =>
        old.map(s => s.id === updated.id ? updated : s));
      queryClient.invalidateQueries({ queryKey: ['illustration-status', projectId] });
      toast.info(`Scene ${index + 1} marked for regeneration.`);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  function handleSave() {
    if (!narration.trim()) return;
    onSave(narration.trim(), prompt.trim());
    setEditing(false);
  }

  function handleGenerate() {
    if (scene.approval_status === 'approved') { setConfirmRegen(true); return; }
    genMutation.mutate(false);
  }

  const approvalBadge = APPROVAL_BADGE[scene.approval_status] ?? APPROVAL_BADGE.pending;

  return (
    <>
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        {/* Header */}
        <div className="flex items-center gap-2 px-4 py-2.5 border-b border-gray-100 bg-gray-50">
          <span className="text-xs font-bold text-gray-400 w-5 flex-shrink-0 text-center">{index + 1}</span>

          <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${IMG_STATUS_COLOR[scene.image_status] ?? IMG_STATUS_COLOR.pending}`}>
            {scene.image_status === 'generating_image' ? 'Generating…' : scene.image_status}
          </span>

          {imgSrc && (
            <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${approvalBadge.color}`}>
              {approvalBadge.label}
            </span>
          )}

          <div className="flex items-center gap-0.5 ml-auto">
            <button onClick={onMoveUp} disabled={index === 0} title="Move up"
              className="p-1 rounded text-gray-400 hover:text-gray-700 disabled:opacity-30">
              <ChevronUp className="h-3.5 w-3.5" />
            </button>
            <button onClick={onMoveDown} disabled={index === total - 1} title="Move down"
              className="p-1 rounded text-gray-400 hover:text-gray-700 disabled:opacity-30">
              <ChevronDown className="h-3.5 w-3.5" />
            </button>
            {!editing && (
              <button onClick={() => setEditing(true)} title="Edit"
                className="p-1 rounded text-gray-400 hover:text-brand-600">
                <Pencil className="h-3.5 w-3.5" />
              </button>
            )}
            <button onClick={onDelete} title="Delete"
              className="p-1 rounded text-gray-400 hover:text-red-600">
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div className="flex gap-0">
          {/* Illustration panel */}
          <div className="w-40 flex-shrink-0 bg-gray-100 flex items-center justify-center overflow-hidden min-h-[88px] relative">
            {isGenerating || genMutation.isPending ? (
              <div className="flex flex-col items-center gap-1 p-3">
                <Loader2 className="h-5 w-5 animate-spin text-brand-500" />
                <span className="text-xs text-gray-400">Generating…</span>
              </div>
            ) : imgSrc ? (
              <>
                <img src={imgSrc} alt={`Scene ${index + 1}`} className="w-full h-full object-cover" />
                {scene.approval_status === 'approved' && (
                  <div className="absolute top-1 left-1 bg-green-600 rounded-full p-0.5">
                    <ShieldCheck className="h-3 w-3 text-white" />
                  </div>
                )}
              </>
            ) : (
              <div className="flex flex-col items-center gap-1 p-3 text-gray-300">
                <Image className="h-6 w-6" />
                <span className="text-xs">No image</span>
              </div>
            )}
          </div>

          {/* Content panel */}
          <div className="flex-1 p-3 flex flex-col gap-2">
            {editing ? (
              <>
                <Textarea label="Narration" value={narration}
                  onChange={e => setNarration(e.target.value)} rows={3} required />
                <Input label="Image prompt" value={prompt}
                  onChange={e => setPrompt(e.target.value)}
                  placeholder="Describe the scene for illustration…" />
                <div className="flex justify-end gap-2">
                  <Button variant="secondary" size="sm" onClick={() => { setNarration(scene.narration_text); setPrompt(scene.image_prompt ?? ''); setEditing(false); }} disabled={isSaving}>
                    <X className="h-3 w-3" /> Discard
                  </Button>
                  <Button size="sm" onClick={handleSave} loading={isSaving} disabled={!narration.trim()}>
                    <Check className="h-3 w-3" /> Save
                  </Button>
                </div>
              </>
            ) : (
              <>
                {scene.title && <p className="text-xs font-semibold text-gray-700">{scene.title}</p>}
                <p className="text-xs text-gray-600 leading-relaxed line-clamp-3">{scene.narration_text}</p>

                {/* Prompt preview toggle */}
                {scene.image_prompt && (
                  <button onClick={() => setShowPrompt(!showPrompt)}
                    className="flex items-center gap-1 text-xs text-gray-400 hover:text-gray-600 self-start">
                    {showPrompt ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                    {showPrompt ? 'Hide prompt' : 'Show prompt'}
                  </button>
                )}
                {showPrompt && scene.image_prompt && (
                  <p className="text-xs text-gray-500 font-mono bg-gray-50 rounded px-2 py-1.5 leading-relaxed line-clamp-4">
                    {scene.image_prompt}
                  </p>
                )}

                {/* Illustration action row */}
                <div className="flex flex-wrap gap-1.5 mt-auto pt-1">
                  <Button variant="ghost" size="sm" onClick={handleGenerate}
                    loading={genMutation.isPending}
                    className="text-brand-600 hover:bg-brand-50 text-xs"
                    title={imgSrc ? 'Regenerate illustration' : 'Generate illustration'}>
                    {imgSrc ? <RefreshCw className="h-3 w-3" /> : <Wand2 className="h-3 w-3" />}
                    {imgSrc ? 'Regen' : 'Generate'}
                  </Button>

                  {imgSrc && scene.approval_status !== 'approved' && (
                    <Button variant="ghost" size="sm"
                      onClick={() => approveMutation.mutate()} loading={approveMutation.isPending}
                      className="text-green-600 hover:bg-green-50 text-xs">
                      <ThumbsUp className="h-3 w-3" /> Approve
                    </Button>
                  )}

                  {imgSrc && scene.approval_status === 'approved' && (
                    <Button variant="ghost" size="sm"
                      onClick={() => rejectMutation.mutate()} loading={rejectMutation.isPending}
                      className="text-yellow-600 hover:bg-yellow-50 text-xs">
                      <ThumbsDown className="h-3 w-3" /> Reject
                    </Button>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={confirmRegen}
        title="Regenerate approved illustration?"
        message={`Scene ${index + 1} already has an approved illustration. Regenerating will replace it.`}
        confirmLabel="Regenerate"
        variant="warning"
        onConfirm={() => genMutation.mutate(true)}
        onCancel={() => setConfirmRegen(false)}
        isConfirming={genMutation.isPending}
      />
    </>
  );
}

// ─── Auto-split preview ───────────────────────────────────────────────────────

function SplitPreview({ storyText, onConfirm, onCancel, isCreating }:
  { storyText: string; onConfirm: (s: Array<{ narration_text: string; image_prompt: string }>) => void; onCancel: () => void; isCreating: boolean }) {
  const preview = splitIntoScenes(storyText);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex gap-2 bg-blue-50 border border-blue-200 rounded-lg px-4 py-3">
        <Info className="h-4 w-4 text-blue-500 flex-shrink-0 mt-0.5" />
        <p className="text-xs text-blue-700"><strong>Basic paragraph splitting</strong> — rule-based, not AI-powered. Use Story Analysis for intelligent scene division.</p>
      </div>
      <p className="text-sm text-gray-600">Will create <strong>{preview.length} scene{preview.length !== 1 ? 's' : ''}</strong>.</p>
      <div className="max-h-64 overflow-y-auto flex flex-col gap-2">
        {preview.map((s, i) => (
          <div key={i} className="bg-gray-50 rounded-lg px-3 py-2 border border-gray-200">
            <p className="text-xs font-bold text-gray-400 mb-1">Scene {i + 1}</p>
            <p className="text-sm text-gray-700 line-clamp-2">{s.narration_text}</p>
          </div>
        ))}
      </div>
      <div className="flex justify-end gap-3 border-t border-gray-100 pt-2">
        <Button variant="secondary" onClick={onCancel} disabled={isCreating}>Cancel</Button>
        <Button onClick={() => onConfirm(preview)} loading={isCreating}>Create {preview.length} scenes</Button>
      </div>
    </div>
  );
}

// ─── Main tab ─────────────────────────────────────────────────────────────────

export default function ScenesTab({ project }: { project: Project }) {
  const queryClient = useQueryClient();
  const { toasts, toast, dismiss } = useToast();

  const [deleteTarget, setDeleteTarget] = useState<Scene | null>(null);
  const [showSplitPreview, setShowSplitPreview] = useState(false);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [showProviderInfo, setShowProviderInfo] = useState(false);
  const [batchRunning, setBatchRunning] = useState(false);

  const { data: scenes = [], isLoading } = useQuery({
    queryKey: ['scenes', project.id],
    queryFn: () => fetchScenes(project.id),
    refetchInterval: batchRunning ? 3000 : false,
  });

  const { data: illustrationStatus } = useQuery({
    queryKey: ['illustration-status', project.id],
    queryFn: () => fetchIllustrationStatus(project.id),
    enabled: scenes.length > 0,
    refetchInterval: batchRunning ? 3000 : false,
  });

  const { data: imgProvider } = useQuery({
    queryKey: ['illustration-provider'],
    queryFn: fetchIllustrationProvider,
    staleTime: 60_000,
  });

  // ── Mutations ──────────────────────────────────────────────────────────────

  const addMutation = useMutation({
    mutationFn: () => createScene({ project_id: project.id, scene_order: scenes.length + 1, narration_text: 'New scene — click Edit to add narration.' }),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['scenes', project.id] }); toast.success('Scene added.'); },
    onError: (e: Error) => toast.error(e.message),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, narration, prompt }: { id: string; narration: string; prompt: string }) =>
      updateScene(id, { narration_text: narration, image_prompt: prompt }),
    onMutate: ({ id }) => setSavingId(id),
    onSuccess: (updated) => {
      queryClient.setQueryData(['scenes', project.id], (old: Scene[] = []) => old.map(s => s.id === updated.id ? updated : s));
      toast.success('Scene saved.');
    },
    onError: (e: Error) => toast.error(e.message),
    onSettled: () => setSavingId(null),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteScene(id),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['scenes', project.id] }); setDeleteTarget(null); toast.success('Scene deleted.'); },
    onError: (e: Error) => { toast.error(e.message); setDeleteTarget(null); },
  });

  const bulkMutation = useMutation({
    mutationFn: (items: Array<{ narration_text: string; image_prompt: string }>) =>
      bulkCreateScenes(project.id, items.map((s, i) => ({ ...s, scene_order: scenes.length + i + 1 }))),
    onSuccess: (created) => { queryClient.invalidateQueries({ queryKey: ['scenes', project.id] }); setShowSplitPreview(false); toast.success(`${created.length} scenes created.`); },
    onError: (e: Error) => toast.error(e.message),
  });

  const reorderMutation = useMutation({
    mutationFn: (order: Array<{ id: string; scene_order: number }>) => reorderScenes(project.id, order),
    onSuccess: (updated) => queryClient.setQueryData(['scenes', project.id], updated),
    onError: (e: Error) => toast.error(e.message),
  });

  const batchMutation = useMutation({
    mutationFn: (force: boolean) => generateAllIllustrations(project.id, { forceRegenerate: force }),
    onMutate: () => setBatchRunning(true),
    onSuccess: (result) => {
      setBatchRunning(false);
      queryClient.invalidateQueries({ queryKey: ['scenes', project.id] });
      queryClient.invalidateQueries({ queryKey: ['illustration-status', project.id] });
      const msg = `Generated ${result.generated} illustration${result.generated !== 1 ? 's' : ''}` +
        (result.skipped ? `, skipped ${result.skipped} approved` : '') +
        (result.errors.length ? `, ${result.errors.length} failed` : '');
      toast.success(msg);
      if (result.errors.length) {
        result.errors.forEach(e => toast.error(`Scene ${e.scene_id.slice(0, 8)}…: ${e.error}`));
      }
      if (result.consistency_note) toast.info(result.consistency_note.slice(0, 110) + '…');
    },
    onError: (e: Error) => { setBatchRunning(false); toast.error(`Batch generation failed: ${e.message}`); },
  });

  function move(i: number, dir: 'up' | 'down') {
    const arr = [...scenes];
    const swap = dir === 'up' ? i - 1 : i + 1;
    if (swap < 0 || swap >= arr.length) return;
    [arr[i], arr[swap]] = [arr[swap], arr[i]];
    reorderMutation.mutate(arr.map((s, idx) => ({ id: s.id, scene_order: idx + 1 })));
  }

  const estimatedSecs = estimateDuration(scenes);
  const summary = illustrationStatus?.summary;
  const allReady = summary ? summary.ready === summary.total && summary.total > 0 : false;
  const noneGenerated = summary ? summary.ready === 0 : true;

  return (
    <>
      <div className="p-6 max-w-3xl">
        {/* Header */}
        <div className="flex items-start justify-between mb-5">
          <div>
            <h3 className="font-semibold text-gray-900">Scenes</h3>
            {scenes.length > 0 && (
              <p className="text-xs text-gray-400 mt-0.5">
                {scenes.length} scene{scenes.length !== 1 ? 's' : ''} · Est. {formatDuration(estimatedSecs)}
                {summary && summary.total > 0 && ` · ${summary.ready}/${summary.total} illustrated`}
                {summary && summary.approved > 0 && ` · ${summary.approved} approved`}
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-2 justify-end">
            <button onClick={() => setShowProviderInfo(!showProviderInfo)}
              className="p-2 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100" title="Provider info">
              <Info className="h-4 w-4" />
            </button>
            {project.story_text && (
              <Button variant="secondary" size="sm" onClick={() => setShowSplitPreview(true)}>
                <Scissors className="h-4 w-4" /> Auto-split
              </Button>
            )}
            <Button size="sm" onClick={() => addMutation.mutate()} loading={addMutation.isPending}>
              <Plus className="h-4 w-4" /> Add scene
            </Button>
            {scenes.length > 0 && imgProvider?.configured && (
              <Button size="sm" onClick={() => batchMutation.mutate(false)} loading={batchMutation.isPending || batchRunning}
                className="bg-brand-700 hover:bg-brand-800">
                <Wand2 className="h-4 w-4" />
                {batchRunning ? 'Generating…' : allReady ? 'Regenerate all' : 'Generate illustrations'}
              </Button>
            )}
          </div>
        </div>

        {/* Provider info banner */}
        {showProviderInfo && imgProvider && (
          <div className={`flex gap-3 rounded-lg px-4 py-3 mb-4 border text-sm ${imgProvider.configured ? 'bg-blue-50 border-blue-200' : 'bg-amber-50 border-amber-200'}`}>
            {imgProvider.configured ? <Info className="h-4 w-4 text-blue-500 mt-0.5 flex-shrink-0" /> : <AlertTriangle className="h-4 w-4 text-amber-500 mt-0.5 flex-shrink-0" />}
            <div>
              <p className="font-medium text-gray-800 text-xs">{imgProvider.configured ? imgProvider.name : 'Image generation not configured'}</p>
              {imgProvider.configured
                ? <p className="text-xs text-gray-500 mt-0.5">{imgProvider.freeQuotaNote}</p>
                : <p className="text-xs text-gray-600 mt-0.5">{imgProvider.notConfiguredReason}</p>}
              <p className="text-xs text-gray-500 mt-1 italic">{imgProvider.consistencyNote}</p>
            </div>
          </div>
        )}

        {/* Not-configured warning */}
        {imgProvider && !imgProvider.configured && scenes.length > 0 && (
          <div className="flex gap-2 bg-amber-50 border border-amber-200 rounded-lg px-4 py-2.5 mb-4">
            <AlertTriangle className="h-4 w-4 text-amber-500 mt-0.5 flex-shrink-0" />
            <p className="text-xs text-amber-700">Add <strong>CF_ACCOUNT_ID</strong> and <strong>CF_API_TOKEN</strong> to <code>server/.env</code> to enable illustration generation.</p>
          </div>
        )}

        {/* Batch progress */}
        {(batchRunning || batchMutation.isPending) && summary && (
          <div className="flex items-center gap-3 bg-brand-50 border border-brand-200 rounded-lg px-4 py-3 mb-4">
            <Loader2 className="h-4 w-4 animate-spin text-brand-600 flex-shrink-0" />
            <div className="flex-1">
              <p className="text-sm font-medium text-brand-800">Generating illustrations…</p>
              <div className="mt-1.5 h-1.5 bg-brand-200 rounded-full overflow-hidden">
                <div className="h-full bg-brand-600 rounded-full transition-all"
                  style={{ width: `${summary.total > 0 ? Math.round((summary.ready / summary.total) * 100) : 0}%` }} />
              </div>
              <p className="text-xs text-brand-600 mt-1">{summary.ready} of {summary.total} complete</p>
            </div>
          </div>
        )}

        {/* Scene list */}
        {isLoading ? (
          <div className="flex justify-center py-16"><Loader2 className="h-7 w-7 animate-spin text-brand-600" /></div>
        ) : scenes.length === 0 ? (
          <div className="text-center py-16 bg-white rounded-xl border border-dashed border-gray-300">
            <div className="p-4 bg-gray-50 rounded-full inline-flex mb-4"><Clapperboard className="h-8 w-8 text-gray-400" /></div>
            <h4 className="font-medium text-gray-700 mb-1">No scenes yet</h4>
            <p className="text-sm text-gray-400 mb-5 max-w-xs mx-auto">Use Story Analysis to create scenes automatically, or add them manually.</p>
            <div className="flex justify-center gap-3">
              {project.story_text && <Button variant="secondary" size="sm" onClick={() => setShowSplitPreview(true)}><Scissors className="h-4 w-4" /> Auto-split</Button>}
              <Button size="sm" onClick={() => addMutation.mutate()}><Plus className="h-4 w-4" /> Add manually</Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {scenes.map((scene, i) => (
              <SceneRow key={scene.id} scene={scene} index={i} total={scenes.length}
                onMoveUp={() => move(i, 'up')} onMoveDown={() => move(i, 'down')}
                onDelete={() => setDeleteTarget(scene)}
                onSave={(n, p) => updateMutation.mutate({ id: scene.id, narration: n, prompt: p })}
                isSaving={savingId === scene.id}
                projectId={project.id}
              />
            ))}
          </div>
        )}

        {/* Consistency note footer */}
        {scenes.length > 0 && imgProvider?.configured && (
          <div className="flex gap-2 mt-4 bg-gray-50 border border-gray-200 rounded-lg px-4 py-3">
            <Sparkles className="h-4 w-4 text-brand-500 flex-shrink-0 mt-0.5" />
            <p className="text-xs text-gray-500 leading-relaxed">{imgProvider.consistencyNote}</p>
          </div>
        )}
      </div>

      {/* Auto-split modal */}
      {showSplitPreview && project.story_text && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => setShowSplitPreview(false)} />
          <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-xl p-6 max-h-[85vh] overflow-y-auto">
            <h2 className="text-lg font-semibold text-gray-900 mb-4">Auto-split preview</h2>
            <SplitPreview storyText={project.story_text}
              onConfirm={s => bulkMutation.mutate(s)} onCancel={() => setShowSplitPreview(false)}
              isCreating={bulkMutation.isPending} />
          </div>
        </div>
      )}

      <ConfirmDialog open={!!deleteTarget} title="Delete scene"
        message={`Delete Scene ${(scenes.findIndex(s => s.id === deleteTarget?.id) ?? 0) + 1}? This cannot be undone.`}
        confirmLabel="Delete"
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
        onCancel={() => setDeleteTarget(null)} isConfirming={deleteMutation.isPending} />

      <ToastContainer toasts={toasts} onDismiss={dismiss} />
    </>
  );
}
