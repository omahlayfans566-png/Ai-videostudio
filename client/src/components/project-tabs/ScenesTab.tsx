import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Clapperboard, Plus, Trash2, Pencil, Loader2,
  ChevronUp, ChevronDown, Scissors, Check, X, Info,
} from 'lucide-react';
import {
  fetchScenes, createScene, updateScene, deleteScene,
  bulkCreateScenes, reorderScenes,
} from '../../api/scenes';
import Button from '../ui/Button';
import ConfirmDialog from '../ui/ConfirmDialog';
import { Input, Textarea } from '../ui/Input';
import { useToast, ToastContainer } from '../ui/Toast';
import type { Project, Scene } from '../../types';

// ─── Helpers ─────────────────────────────────────────────────────────────────

/** Estimated seconds per scene based on average narration reading speed (120 wpm). */
function estimateDuration(scenes: Scene[]): number {
  const totalWords = scenes.reduce((sum, s) => {
    return sum + s.narration_text.trim().split(/\s+/).filter(Boolean).length;
  }, 0);
  return Math.round((totalWords / 120) * 60); // 120 words per minute
}

function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
}

/**
 * Basic scene splitter — splits story text into scenes by paragraph.
 * Paragraphs shorter than MIN_WORDS are merged with the previous one.
 * This is explicit rule-based splitting, NOT AI-powered story understanding.
 */
const MIN_WORDS_PER_SCENE = 10;

function splitIntoScenes(storyText: string): Array<{ narration_text: string; image_prompt: string }> {
  const paragraphs = storyText
    .split(/\n{2,}/)
    .map(p => p.replace(/\n/g, ' ').trim())
    .filter(p => p.length > 0);

  const merged: string[] = [];
  let buffer = '';

  for (const para of paragraphs) {
    const wordCount = para.split(/\s+/).filter(Boolean).length;
    if (buffer === '') {
      buffer = para;
    } else if (wordCount < MIN_WORDS_PER_SCENE) {
      buffer += ' ' + para;
    } else {
      merged.push(buffer);
      buffer = para;
    }
  }
  if (buffer) merged.push(buffer);

  return merged.map(text => ({
    narration_text: text,
    image_prompt:   '', // user fills this in
  }));
}

// ─── Status badge ─────────────────────────────────────────────────────────────

const STATUS_LABEL: Record<Scene['status'], string> = {
  pending:          'Pending',
  generating_image: 'Generating image',
  generating_audio: 'Generating audio',
  ready:            'Ready',
  failed:           'Failed',
};

const STATUS_COLOR: Record<Scene['status'], string> = {
  pending:          'bg-gray-100  text-gray-600',
  generating_image: 'bg-blue-100  text-blue-700',
  generating_audio: 'bg-purple-100 text-purple-700',
  ready:            'bg-green-100 text-green-700',
  failed:           'bg-red-100   text-red-700',
};

// ─── Scene row (view + inline edit) ──────────────────────────────────────────

interface SceneRowProps {
  scene: Scene;
  index: number;
  total: number;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onDelete: () => void;
  onSave: (narration: string, prompt: string) => void;
  isSaving: boolean;
}

function SceneRow({ scene, index, total, onMoveUp, onMoveDown, onDelete, onSave, isSaving }: SceneRowProps) {
  const [editing,   setEditing]   = useState(false);
  const [narration, setNarration] = useState(scene.narration_text);
  const [prompt,    setPrompt]    = useState(scene.image_prompt ?? '');

  function handleSave() {
    if (!narration.trim()) return;
    onSave(narration.trim(), prompt.trim());
    setEditing(false);
  }

  function handleDiscard() {
    setNarration(scene.narration_text);
    setPrompt(scene.image_prompt ?? '');
    setEditing(false);
  }

  return (
    <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
      {/* Scene header */}
      <div className="flex items-center gap-3 px-4 py-3 border-b border-gray-100 bg-gray-50">
        <span className="text-xs font-bold text-gray-400 w-6 text-center flex-shrink-0">
          {index + 1}
        </span>
        <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${STATUS_COLOR[scene.status]}`}>
          {STATUS_LABEL[scene.status]}
        </span>
        <div className="flex items-center gap-1 ml-auto">
          <button
            onClick={onMoveUp}
            disabled={index === 0}
            className="p-1 rounded text-gray-400 hover:text-gray-700 disabled:opacity-30 disabled:cursor-not-allowed"
            title="Move up"
          >
            <ChevronUp className="h-4 w-4" />
          </button>
          <button
            onClick={onMoveDown}
            disabled={index === total - 1}
            className="p-1 rounded text-gray-400 hover:text-gray-700 disabled:opacity-30 disabled:cursor-not-allowed"
            title="Move down"
          >
            <ChevronDown className="h-4 w-4" />
          </button>
          {!editing && (
            <button
              onClick={() => setEditing(true)}
              className="p-1 rounded text-gray-400 hover:text-brand-600"
              title="Edit scene"
            >
              <Pencil className="h-4 w-4" />
            </button>
          )}
          <button
            onClick={onDelete}
            className="p-1 rounded text-gray-400 hover:text-red-600"
            title="Delete scene"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Scene body */}
      <div className="p-4 flex flex-col gap-3">
        {editing ? (
          <>
            <Textarea
              label="Narration text"
              value={narration}
              onChange={e => setNarration(e.target.value)}
              rows={4}
              required
            />
            <Input
              label="Image prompt"
              value={prompt}
              onChange={e => setPrompt(e.target.value)}
              placeholder="Describe the scene image for illustration…"
            />
            <div className="flex justify-end gap-2">
              <Button variant="secondary" size="sm" onClick={handleDiscard} disabled={isSaving}>
                <X className="h-3.5 w-3.5" /> Discard
              </Button>
              <Button size="sm" onClick={handleSave} loading={isSaving} disabled={!narration.trim()}>
                <Check className="h-3.5 w-3.5" /> Save
              </Button>
            </div>
          </>
        ) : (
          <>
            <p className="text-sm text-gray-700 leading-relaxed whitespace-pre-wrap">
              {scene.narration_text}
            </p>
            {scene.image_prompt && (
              <div className="bg-gray-50 rounded-lg px-3 py-2">
                <p className="text-xs text-gray-400 font-medium mb-0.5">Image prompt</p>
                <p className="text-xs text-gray-600">{scene.image_prompt}</p>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

// ─── Auto-split preview ───────────────────────────────────────────────────────

interface SplitPreviewProps {
  storyText: string;
  onConfirm: (scenes: Array<{ narration_text: string; image_prompt: string }>) => void;
  onCancel: () => void;
  isCreating: boolean;
}

function SplitPreview({ storyText, onConfirm, onCancel, isCreating }: SplitPreviewProps) {
  const preview = splitIntoScenes(storyText);

  return (
    <div className="flex flex-col gap-4">
      {/* Disclaimer */}
      <div className="flex gap-2 bg-blue-50 border border-blue-200 rounded-lg px-4 py-3">
        <Info className="h-4 w-4 text-blue-500 flex-shrink-0 mt-0.5" />
        <p className="text-xs text-blue-700 leading-relaxed">
          <strong>Basic paragraph splitting</strong> — this splits your story into scenes by
          paragraph breaks. It is rule-based, not AI-powered. Each scene can be edited
          individually after creation.
        </p>
      </div>

      <p className="text-sm text-gray-600">
        Your story will be split into <strong>{preview.length} scene{preview.length !== 1 ? 's' : ''}</strong>.
        Review below, then confirm to create them.
      </p>

      <div className="max-h-72 overflow-y-auto flex flex-col gap-2 pr-1">
        {preview.map((s, i) => (
          <div key={i} className="bg-gray-50 rounded-lg px-3 py-2 border border-gray-200">
            <p className="text-xs font-bold text-gray-400 mb-1">Scene {i + 1}</p>
            <p className="text-sm text-gray-700 line-clamp-3">{s.narration_text}</p>
          </div>
        ))}
      </div>

      <div className="flex justify-end gap-3 pt-2 border-t border-gray-100">
        <Button variant="secondary" onClick={onCancel} disabled={isCreating}>Cancel</Button>
        <Button onClick={() => onConfirm(preview)} loading={isCreating}>
          Create {preview.length} scenes
        </Button>
      </div>
    </div>
  );
}

// ─── Main tab ─────────────────────────────────────────────────────────────────

interface ScenesTabProps {
  project: Project;
}

export default function ScenesTab({ project }: ScenesTabProps) {
  const queryClient = useQueryClient();
  const { toasts, toast, dismiss } = useToast();

  const [deleteTarget,  setDeleteTarget]  = useState<Scene | null>(null);
  const [showSplitPreview, setShowSplitPreview] = useState(false);
  const [savingId,      setSavingId]      = useState<string | null>(null);

  const { data: scenes = [], isLoading } = useQuery({
    queryKey: ['scenes', project.id],
    queryFn: () => fetchScenes(project.id),
  });

  // ── Mutations ──────────────────────────────────────────────────────────────

  const addMutation = useMutation({
    mutationFn: () => createScene({
      project_id:    project.id,
      scene_order:   scenes.length + 1,
      narration_text: 'New scene — click Edit to add narration.',
    }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['scenes', project.id] });
      toast.success('Scene added.');
    },
    onError: (err: Error) => toast.error(`Failed to add scene: ${err.message}`),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, narration, prompt }: { id: string; narration: string; prompt: string }) =>
      updateScene(id, { narration_text: narration, image_prompt: prompt }),
    onMutate: ({ id }) => setSavingId(id),
    onSuccess: (updated) => {
      queryClient.setQueryData(['scenes', project.id], (old: Scene[] = []) =>
        old.map(s => (s.id === updated.id ? updated : s))
      );
      toast.success('Scene saved.');
    },
    onError:   (err: Error) => toast.error(`Save failed: ${err.message}`),
    onSettled: () => setSavingId(null),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteScene(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['scenes', project.id] });
      setDeleteTarget(null);
      toast.success('Scene deleted.');
    },
    onError: (err: Error) => { toast.error(`Delete failed: ${err.message}`); setDeleteTarget(null); },
  });

  const bulkMutation = useMutation({
    mutationFn: (items: Array<{ narration_text: string; image_prompt: string }>) =>
      bulkCreateScenes(
        project.id,
        items.map((s, i) => ({ ...s, scene_order: scenes.length + i + 1 })),
      ),
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ['scenes', project.id] });
      setShowSplitPreview(false);
      toast.success(`${created.length} scenes created.`);
    },
    onError: (err: Error) => toast.error(`Bulk create failed: ${err.message}`),
  });

  const reorderMutation = useMutation({
    mutationFn: (order: Array<{ id: string; scene_order: number }>) =>
      reorderScenes(project.id, order),
    onSuccess: (updated) => {
      queryClient.setQueryData(['scenes', project.id], updated);
    },
    onError: (err: Error) => toast.error(`Reorder failed: ${err.message}`),
  });

  // ── Move helpers ───────────────────────────────────────────────────────────

  function move(index: number, direction: 'up' | 'down') {
    const newScenes = [...scenes];
    const swapIndex = direction === 'up' ? index - 1 : index + 1;
    if (swapIndex < 0 || swapIndex >= newScenes.length) return;

    [newScenes[index], newScenes[swapIndex]] = [newScenes[swapIndex], newScenes[index]];

    const order = newScenes.map((s, i) => ({ id: s.id, scene_order: i + 1 }));
    reorderMutation.mutate(order);
  }

  // ── Stats ──────────────────────────────────────────────────────────────────

  const estimatedSecs = estimateDuration(scenes);

  return (
    <>
      <div className="p-6 max-w-3xl">
        {/* Header */}
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="font-semibold text-gray-900">Scenes</h3>
            {scenes.length > 0 && (
              <p className="text-xs text-gray-400 mt-0.5">
                {scenes.length} scene{scenes.length !== 1 ? 's' : ''} ·{' '}
                Est. duration: {formatDuration(estimatedSecs)} at 120 wpm
              </p>
            )}
          </div>
          <div className="flex gap-2">
            {project.story_text && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setShowSplitPreview(true)}
                title="Auto-split story text into scenes by paragraph"
              >
                <Scissors className="h-4 w-4" /> Auto-split
              </Button>
            )}
            <Button size="sm" onClick={() => addMutation.mutate()} loading={addMutation.isPending}>
              <Plus className="h-4 w-4" /> Add scene
            </Button>
          </div>
        </div>

        {/* Scene list */}
        {isLoading ? (
          <div className="flex justify-center py-16">
            <Loader2 className="h-7 w-7 animate-spin text-brand-600" />
          </div>
        ) : scenes.length === 0 ? (
          <div className="text-center py-16 bg-white rounded-xl border border-dashed border-gray-300">
            <div className="p-4 bg-gray-50 rounded-full inline-flex mb-4">
              <Clapperboard className="h-8 w-8 text-gray-400" />
            </div>
            <h4 className="font-medium text-gray-700 mb-1">No scenes yet</h4>
            <p className="text-sm text-gray-400 mb-5 max-w-xs mx-auto">
              Add scenes manually or use Auto-split to create scenes from your story text.
            </p>
            <div className="flex justify-center gap-3">
              {project.story_text && (
                <Button variant="secondary" size="sm" onClick={() => setShowSplitPreview(true)}>
                  <Scissors className="h-4 w-4" /> Auto-split story
                </Button>
              )}
              <Button size="sm" onClick={() => addMutation.mutate()}>
                <Plus className="h-4 w-4" /> Add manually
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {scenes.map((scene, i) => (
              <SceneRow
                key={scene.id}
                scene={scene}
                index={i}
                total={scenes.length}
                onMoveUp={()   => move(i, 'up')}
                onMoveDown={()  => move(i, 'down')}
                onDelete={()   => setDeleteTarget(scene)}
                onSave={(narration, prompt) =>
                  updateMutation.mutate({ id: scene.id, narration, prompt })
                }
                isSaving={savingId === scene.id}
              />
            ))}
          </div>
        )}
      </div>

      {/* Auto-split preview modal */}
      {showSplitPreview && project.story_text && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => setShowSplitPreview(false)} />
          <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-xl p-6 max-h-[85vh] overflow-y-auto">
            <h2 className="text-lg font-semibold text-gray-900 mb-4">Auto-split preview</h2>
            <SplitPreview
              storyText={project.story_text}
              onConfirm={scenes => bulkMutation.mutate(scenes)}
              onCancel={() => setShowSplitPreview(false)}
              isCreating={bulkMutation.isPending}
            />
          </div>
        </div>
      )}

      {/* Delete confirmation */}
      <ConfirmDialog
        open={!!deleteTarget}
        title="Delete scene"
        message={`Delete Scene ${(scenes.findIndex(s => s.id === deleteTarget?.id) ?? 0) + 1}? This cannot be undone.`}
        confirmLabel="Delete"
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
        onCancel={() => setDeleteTarget(null)}
        isConfirming={deleteMutation.isPending}
      />

      <ToastContainer toasts={toasts} onDismiss={dismiss} />
    </>
  );
}
