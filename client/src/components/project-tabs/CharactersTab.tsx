/**
 * CharactersTab — Milestone 4
 *
 * Features:
 * - Full Character Bible display and editing (all 11 Bible fields)
 * - AI-populated fields shown with an "AI" badge
 * - Reference image: upload, AI-generate, preview, approve, revoke, replace
 * - Per-character canonical visual_description prompt block visible to user
 * - Honest consistency note shown when image provider lacks reference-conditioning
 */
import { useState, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Users, Plus, Pencil, Trash2, Loader2, User, Upload,
  Wand2, Check, X, AlertTriangle, Info, Sparkles,
  Eye, ChevronDown, ChevronUp, ShieldCheck, RefreshCw,
} from 'lucide-react';
import {
  fetchCharacters, createCharacter, updateCharacter, deleteCharacter,
  generateReferenceImage, approveReferenceImage, revokeImageApproval,
  fetchImageProviderStatus,
} from '../../api/characters';
import Button from '../ui/Button';
import Modal from '../ui/Modal';
import ConfirmDialog from '../ui/ConfirmDialog';
import { Input, Textarea } from '../ui/Input';
import { useToast, ToastContainer } from '../ui/Toast';
import type { Character } from '../../types';
import type { UpdateCharacterPayload } from '../../api/characters';

// ── Constants ─────────────────────────────────────────────────────────────────

const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_SIZE_BYTES = 10 * 1024 * 1024;

// ── Reference image uploader ──────────────────────────────────────────────────

function ImageUploader({
  currentPath, selectedFile, onSelect,
}: {
  currentPath: string | null;
  selectedFile: File | null;
  onSelect: (f: File | null) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);
  const [err, setErr] = useState('');

  function validate(f: File): string {
    if (!ALLOWED_TYPES.includes(f.type)) return 'Only JPG, PNG and WebP are allowed.';
    if (f.size > MAX_SIZE_BYTES) return `File must be under 10 MB.`;
    return '';
  }

  function pick(files: FileList | null) {
    setErr('');
    if (!files?.length) return;
    const e = validate(files[0]);
    if (e) { setErr(e); return; }
    onSelect(files[0]);
  }

  const preview = selectedFile
    ? URL.createObjectURL(selectedFile)
    : currentPath ? `/uploads/characters/${currentPath}` : null;

  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-medium text-gray-700">Reference image</span>
      <div
        className={[
          'relative border-2 border-dashed rounded-xl flex items-center justify-center',
          'transition-colors cursor-pointer h-44',
          dragOver ? 'border-brand-400 bg-brand-50' : 'border-gray-300 bg-gray-50 hover:border-gray-400',
        ].join(' ')}
        onClick={() => ref.current?.click()}
        onDragOver={e => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={e => { e.preventDefault(); setDragOver(false); pick(e.dataTransfer.files); }}
      >
        {preview ? (
          <>
            <img src={preview} alt="Reference" className="h-full w-full object-cover rounded-xl" />
            <button
              type="button"
              className="absolute top-2 right-2 bg-white rounded-full p-1 shadow text-gray-500 hover:text-red-600"
              onClick={e => { e.stopPropagation(); onSelect(null); setErr(''); }}
              aria-label="Remove"
            ><X className="h-4 w-4" /></button>
          </>
        ) : (
          <div className="text-center px-4">
            <Upload className="h-7 w-7 text-gray-400 mx-auto mb-2" />
            <p className="text-sm text-gray-500">Drop image or click to browse</p>
            <p className="text-xs text-gray-400 mt-1">JPG · PNG · WebP · Max 10 MB</p>
          </div>
        )}
        <input ref={ref} type="file" accept="image/jpeg,image/png,image/webp"
          className="hidden" onChange={e => pick(e.target.files)} />
      </div>
      {err && <p className="text-xs text-red-600">{err}</p>}
    </div>
  );
}

// ── Bible field row ────────────────────────────────────────────────────────────

function BibleRow({ label, value, aiSourced }: { label: string; value: string | null; aiSourced: boolean }) {
  if (!value) return null;
  return (
    <div className="flex gap-2 py-1.5 border-b border-gray-100 last:border-0">
      <dt className="text-xs text-gray-400 w-32 flex-shrink-0 font-medium mt-0.5">{label}</dt>
      <dd className="text-xs text-gray-700 flex-1 leading-relaxed">
        {value}
        {aiSourced && (
          <span className="ml-1.5 inline-flex items-center gap-0.5 text-[10px] font-semibold text-brand-600 bg-brand-50 rounded-full px-1.5 py-0.5">
            <Sparkles className="h-2.5 w-2.5" /> AI
          </span>
        )}
      </dd>
    </div>
  );
}

// ── Character Bible edit form ─────────────────────────────────────────────────

interface BibleFormValues {
  name: string;
  description: string;
  age: string;
  skin_tone: string;
  facial_features: string;
  hair: string;
  eyes: string;
  body: string;
  clothing: string;
  distinguishing_marks: string;
  personality: string;
  voice_hint: string;
  visual_description: string;
  referenceFile: File | null;
}

function BibleForm({
  initial, onSubmit, onCancel, isSubmitting, submitLabel = 'Save',
}: {
  initial?: Character;
  onSubmit: (v: BibleFormValues) => void;
  onCancel: () => void;
  isSubmitting: boolean;
  submitLabel?: string;
}) {
  const [v, setV] = useState<BibleFormValues>({
    name: initial?.name ?? '',
    description: initial?.description ?? '',
    age: initial?.age ?? '',
    skin_tone: initial?.skin_tone ?? '',
    facial_features: initial?.facial_features ?? '',
    hair: initial?.hair ?? '',
    eyes: initial?.eyes ?? '',
    body: initial?.body ?? '',
    clothing: initial?.clothing ?? '',
    distinguishing_marks: initial?.distinguishing_marks ?? '',
    personality: initial?.personality ?? '',
    voice_hint: initial?.voice_hint ?? '',
    visual_description: initial?.visual_description ?? '',
    referenceFile: null,
  });
  const [nameErr, setNameErr] = useState('');

  function set(field: keyof BibleFormValues, val: string | File | null) {
    setV(p => ({ ...p, [field]: val }));
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!v.name.trim()) { setNameErr('Name is required.'); return; }
    setNameErr('');
    onSubmit(v);
  }

  return (
    <form onSubmit={handleSubmit} noValidate>
      <div className="px-6 py-5 flex flex-col gap-4 max-h-[60vh] overflow-y-auto">

        <Input label="Character name" required value={v.name}
          onChange={e => set('name', e.target.value)} error={nameErr}
          placeholder="e.g. Old Thomas, Queen Mira" maxLength={100} autoFocus />

        <Input label="Role / brief background" value={v.description}
          onChange={e => set('description', e.target.value)}
          placeholder="e.g. Protagonist, veteran lighthouse keeper" maxLength={300} />

        <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide mt-2">
          Character Bible — Appearance
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Input label="Age" value={v.age}
            onChange={e => set('age', e.target.value)} placeholder="e.g. late 60s" maxLength={40} />
          <Input label="Skin tone" value={v.skin_tone}
            onChange={e => set('skin_tone', e.target.value)} placeholder="e.g. weathered tan" maxLength={60} />
        </div>

        <Input label="Facial features" value={v.facial_features}
          onChange={e => set('facial_features', e.target.value)}
          placeholder="e.g. deep wrinkles, kind eyes, thick white beard" maxLength={200} />

        <div className="grid grid-cols-2 gap-3">
          <Input label="Hair" value={v.hair}
            onChange={e => set('hair', e.target.value)} placeholder="e.g. short white hair" maxLength={100} />
          <Input label="Eyes" value={v.eyes}
            onChange={e => set('eyes', e.target.value)} placeholder="e.g. warm blue" maxLength={60} />
        </div>

        <Input label="Body build" value={v.body}
          onChange={e => set('body', e.target.value)}
          placeholder="e.g. sturdy, slightly stooped" maxLength={120} />

        <Input label="Clothing" value={v.clothing}
          onChange={e => set('clothing', e.target.value)}
          placeholder="e.g. heavy wool fisherman sweater, dark trousers, thick boots" maxLength={200} />

        <Input label="Distinguishing marks" value={v.distinguishing_marks}
          onChange={e => set('distinguishing_marks', e.target.value)}
          placeholder="e.g. scar on left knuckles, tattoo on forearm" maxLength={200} />

        <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide mt-2">
          Character Bible — Personality & Voice
        </div>

        <Input label="Personality" value={v.personality}
          onChange={e => set('personality', e.target.value)}
          placeholder="e.g. brave and honourable, quietly determined" maxLength={200} />

        <Input label="Voice identity" value={v.voice_hint}
          onChange={e => set('voice_hint', e.target.value)}
          placeholder="e.g. gravelly warm elderly male, slow deliberate pace" maxLength={200}
          hint="Used by TTS to select a voice and style in Milestone 6." />

        <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide mt-2">
          Canonical visual description
        </div>

        <Textarea label="Visual description (auto-rebuilt on save unless edited)" value={v.visual_description}
          onChange={e => set('visual_description', e.target.value)} rows={4}
          placeholder="Leave blank to auto-generate from appearance fields above."
          hint="This block is injected verbatim into every scene image prompt that includes this character." />

        <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide mt-2">
          Reference image (optional)
        </div>

        <ImageUploader
          currentPath={initial?.reference_image_path ?? null}
          selectedFile={v.referenceFile}
          onSelect={f => set('referenceFile', f)}
        />
      </div>

      <div className="px-6 py-4 border-t border-gray-100 flex justify-end gap-3 flex-shrink-0">
        <Button type="button" variant="secondary" onClick={onCancel} disabled={isSubmitting}>
          Cancel
        </Button>
        <Button type="submit" loading={isSubmitting}>{submitLabel}</Button>
      </div>
    </form>
  );
}

// ── Character card ─────────────────────────────────────────────────────────────

function CharacterCard({
  character, projectId, onEdit, onDelete,
}: {
  character: Character;
  projectId: string;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [bibleOpen, setBibleOpen] = useState(false);
  const [confirmReplace, setConfirmReplace] = useState(false);

  const imgSrc = character.reference_image_path
    ? `/uploads/characters/${character.reference_image_path}`
    : null;

  const isAiSource = character.source === 'ai';
  const isApproved = character.reference_image_approved === 1;
  const imgStatus = character.reference_image_status ?? 'none';

  const genMutation = useMutation({
    mutationFn: (force: boolean) => generateReferenceImage(character.id, force),
    onSuccess: ({ character: updated, consistency_note }) => {
      queryClient.invalidateQueries({ queryKey: ['characters', projectId] });
      toast.success(`Reference image generated for "${updated.name}".`);
      if (consistency_note) toast.info(consistency_note.slice(0, 120) + '…');
      setConfirmReplace(false);
    },
    onError: (err: Error) => toast.error(`Generation failed: ${err.message}`),
  });

  const approveMutation = useMutation({
    mutationFn: () => approveReferenceImage(character.id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['characters', projectId] });
      toast.success('Reference image approved.');
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const revokeMutation = useMutation({
    mutationFn: () => revokeImageApproval(character.id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['characters', projectId] });
      toast.info('Approval removed — image can now be replaced.');
    },
    onError: (err: Error) => toast.error(err.message),
  });

  function handleGenerate() {
    if (isApproved) { setConfirmReplace(true); return; }
    genMutation.mutate(false);
  }

  return (
    <>
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden flex flex-col">
        {/* Reference image panel */}
        <div className="relative h-48 bg-gray-100 flex items-center justify-center overflow-hidden">
          {imgStatus === 'generating' || genMutation.isPending ? (
            <div className="flex flex-col items-center gap-2">
              <Loader2 className="h-7 w-7 animate-spin text-brand-500" />
              <p className="text-xs text-gray-500">Generating…</p>
            </div>
          ) : imgSrc ? (
            <img src={imgSrc} alt={character.name} className="w-full h-full object-cover" />
          ) : (
            <div className="flex flex-col items-center gap-2 text-gray-300">
              <User className="h-10 w-10" />
              <span className="text-xs">No reference image</span>
            </div>
          )}

          {/* Approval badge */}
          {isApproved && imgSrc && (
            <div className="absolute top-2 left-2 flex items-center gap-1 bg-green-600 text-white text-[10px] font-semibold rounded-full px-2 py-0.5">
              <ShieldCheck className="h-3 w-3" /> Approved
            </div>
          )}

          {/* AI source badge */}
          {isAiSource && (
            <div className="absolute top-2 right-2 flex items-center gap-0.5 bg-brand-600 text-white text-[10px] font-semibold rounded-full px-2 py-0.5">
              <Sparkles className="h-2.5 w-2.5" /> AI
            </div>
          )}
        </div>

        {/* Body */}
        <div className="p-4 flex flex-col gap-2 flex-1">
          <div className="flex items-start justify-between">
            <h3 className="font-semibold text-gray-900 truncate">{character.name}</h3>
            {character.description && (
              <span className="text-xs text-gray-400 ml-2 flex-shrink-0 truncate max-w-[100px]">{character.description}</span>
            )}
          </div>

          {/* Quick Bible summary */}
          {(character.age || character.skin_tone || character.hair) && (
            <p className="text-xs text-gray-500 leading-relaxed line-clamp-2">
              {[character.age, character.skin_tone && `${character.skin_tone} skin`, character.hair].filter(Boolean).join(' · ')}
            </p>
          )}

          {/* Voice hint */}
          {character.voice_hint && (
            <p className="text-xs text-gray-400 italic line-clamp-1">🎙 {character.voice_hint}</p>
          )}

          {/* Bible expand toggle */}
          <button
            onClick={() => setBibleOpen(!bibleOpen)}
            className="flex items-center gap-1 text-xs text-brand-600 hover:text-brand-700 mt-1 self-start"
          >
            <Eye className="h-3.5 w-3.5" />
            {bibleOpen ? 'Hide' : 'View'} Character Bible
            {bibleOpen ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
          </button>

          {/* Bible detail panel */}
          {bibleOpen && (
            <dl className="mt-1 bg-gray-50 rounded-lg p-3 text-sm">
              <BibleRow label="Age" value={character.age} aiSourced={isAiSource} />
              <BibleRow label="Skin tone" value={character.skin_tone} aiSourced={isAiSource} />
              <BibleRow label="Facial features" value={character.facial_features} aiSourced={isAiSource} />
              <BibleRow label="Hair" value={character.hair} aiSourced={isAiSource} />
              <BibleRow label="Eyes" value={character.eyes} aiSourced={isAiSource} />
              <BibleRow label="Body" value={character.body} aiSourced={isAiSource} />
              <BibleRow label="Clothing" value={character.clothing} aiSourced={isAiSource} />
              <BibleRow label="Marks" value={character.distinguishing_marks} aiSourced={isAiSource} />
              <BibleRow label="Personality" value={character.personality} aiSourced={isAiSource} />
              <BibleRow label="Voice" value={character.voice_hint} aiSourced={isAiSource} />
              {character.visual_description && (
                <div className="mt-2 pt-2 border-t border-gray-200">
                  <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wide mb-1">Consistency prompt block</p>
                  <p className="text-[11px] text-gray-600 font-mono leading-relaxed break-words">{character.visual_description}</p>
                </div>
              )}
            </dl>
          )}

          {/* Action row */}
          <div className="flex flex-wrap gap-2 mt-auto pt-3">
            <Button variant="secondary" size="sm" onClick={onEdit} className="flex-1 min-w-0">
              <Pencil className="h-3.5 w-3.5" /> Edit
            </Button>

            {/* Generate / regenerate */}
            <Button
              variant="ghost" size="sm"
              onClick={handleGenerate}
              loading={genMutation.isPending}
              title={isApproved ? 'Regenerate (will ask confirmation)' : 'Generate AI reference image'}
              className="text-brand-600 hover:bg-brand-50"
            >
              {imgSrc ? <RefreshCw className="h-3.5 w-3.5" /> : <Wand2 className="h-3.5 w-3.5" />}
              {imgSrc ? 'Regen' : 'Generate'}
            </Button>

            {/* Approve / revoke */}
            {imgSrc && !isApproved && (
              <Button variant="ghost" size="sm"
                onClick={() => approveMutation.mutate()}
                loading={approveMutation.isPending}
                className="text-green-600 hover:bg-green-50"
                title="Approve this reference image"
              >
                <Check className="h-3.5 w-3.5" /> Approve
              </Button>
            )}
            {isApproved && (
              <Button variant="ghost" size="sm"
                onClick={() => revokeMutation.mutate()}
                loading={revokeMutation.isPending}
                className="text-yellow-600 hover:bg-yellow-50"
                title="Remove approval to allow replacement"
              >
                <ShieldCheck className="h-3.5 w-3.5" /> Approved
              </Button>
            )}

            <button
              onClick={onDelete}
              className="p-2 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50 transition-colors"
              title="Delete character"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Confirm replace approved image */}
      <ConfirmDialog
        open={confirmReplace}
        title="Regenerate approved image?"
        message={`"${character.name}" has an approved reference image. Generating a new one will replace it. The approval will need to be re-granted.`}
        confirmLabel="Regenerate"
        variant="warning"
        onConfirm={() => genMutation.mutate(true)}
        onCancel={() => setConfirmReplace(false)}
        isConfirming={genMutation.isPending}
      />
    </>
  );
}

// ── Main tab ──────────────────────────────────────────────────────────────────

export default function CharactersTab({ projectId }: { projectId: string }) {
  const queryClient = useQueryClient();
  const { toasts, toast, dismiss } = useToast();

  const [createOpen, setCreateOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<Character | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Character | null>(null);
  const [showProviderInfo, setShowProviderInfo] = useState(false);

  const { data: characters = [], isLoading } = useQuery({
    queryKey: ['characters', projectId],
    queryFn: () => fetchCharacters(projectId),
  });

  const { data: imgProvider } = useQuery({
    queryKey: ['image-provider-status'],
    queryFn: fetchImageProviderStatus,
    staleTime: 60_000,
  });

  function bibleFormToPayload(v: BibleFormValues): UpdateCharacterPayload {
    return {
      name: v.name.trim(),
      description: v.description.trim() || undefined,
      age: v.age.trim() || undefined,
      skin_tone: v.skin_tone.trim() || undefined,
      facial_features: v.facial_features.trim() || undefined,
      hair: v.hair.trim() || undefined,
      eyes: v.eyes.trim() || undefined,
      body: v.body.trim() || undefined,
      clothing: v.clothing.trim() || undefined,
      distinguishing_marks: v.distinguishing_marks.trim() || undefined,
      personality: v.personality.trim() || undefined,
      voice_hint: v.voice_hint.trim() || undefined,
      visual_description: v.visual_description.trim() || undefined,
      referenceImage: v.referenceFile ?? undefined,
    };
  }

  const createMutation = useMutation({
    mutationFn: (v: BibleFormValues) =>
      createCharacter({
        project_id: projectId, name: v.name.trim(),
        description: v.description.trim() || undefined,
        appearance_notes: undefined, referenceImage: v.referenceFile ?? undefined
      }),
    onSuccess: c => {
      queryClient.invalidateQueries({ queryKey: ['characters', projectId] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      setCreateOpen(false);
      toast.success(`"${c.name}" added.`);
    },
    onError: (e: Error) => toast.error(`Failed to create: ${e.message}`),
  });

  const updateMutation = useMutation({
    mutationFn: (v: BibleFormValues) =>
      updateCharacter(editTarget!.id, bibleFormToPayload(v)),
    onSuccess: c => {
      queryClient.invalidateQueries({ queryKey: ['characters', projectId] });
      setEditTarget(null);
      toast.success(`"${c.name}" updated.`);
    },
    onError: (e: Error) => toast.error(`Failed to update: ${e.message}`),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteCharacter(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['characters', projectId] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      setDeleteTarget(null);
      toast.success('Character deleted.');
    },
    onError: (e: Error) => { toast.error(`Delete failed: ${e.message}`); setDeleteTarget(null); },
  });

  return (
    <>
      <div className="p-6">
        {/* Header */}
        <div className="flex items-center justify-between mb-5">
          <div>
            <h3 className="font-semibold text-gray-900">Character Bible</h3>
            <p className="text-xs text-gray-400 mt-0.5">
              {characters.length} character{characters.length !== 1 ? 's' : ''}
              {characters.some(c => c.source === 'ai') ? ' · populated by AI analysis' : ''}
            </p>
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => setShowProviderInfo(!showProviderInfo)}
              className="p-2 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100"
              title="Image generation provider info"
            >
              <Info className="h-4 w-4" />
            </button>
            <Button size="sm" onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" /> Add character
            </Button>
          </div>
        </div>

        {/* Provider info banner */}
        {showProviderInfo && imgProvider && (
          <div className={`flex gap-3 rounded-lg px-4 py-3 mb-5 border text-sm ${imgProvider.configured
              ? 'bg-blue-50 border-blue-200'
              : 'bg-amber-50 border-amber-200'
            }`}>
            {imgProvider.configured
              ? <Info className="h-4 w-4 text-blue-500 flex-shrink-0 mt-0.5" />
              : <AlertTriangle className="h-4 w-4 text-amber-500 flex-shrink-0 mt-0.5" />}
            <div>
              <p className="font-medium text-gray-800">{imgProvider.configured ? imgProvider.name : 'Image generation not configured'}</p>
              {imgProvider.configured
                ? <p className="text-xs text-gray-500 mt-0.5">{imgProvider.freeQuotaNote}</p>
                : <p className="text-xs text-gray-600 mt-0.5">{imgProvider.notConfiguredReason}</p>}
              <p className="text-xs text-gray-500 mt-1 italic">{imgProvider.consistencyNote}</p>
            </div>
          </div>
        )}

        {/* Characters not configured warning */}
        {imgProvider && !imgProvider.configured && characters.length > 0 && (
          <div className="flex gap-2 bg-amber-50 border border-amber-200 rounded-lg px-4 py-2.5 mb-5">
            <AlertTriangle className="h-4 w-4 text-amber-500 flex-shrink-0 mt-0.5" />
            <p className="text-xs text-amber-700">
              AI image generation needs <strong>CF_ACCOUNT_ID</strong> and <strong>CF_API_TOKEN</strong> in <code>server/.env</code>.
              Get them free at <a href="https://dash.cloudflare.com" target="_blank" rel="noreferrer" className="underline">dash.cloudflare.com</a>.
            </p>
          </div>
        )}

        {/* Grid */}
        {isLoading ? (
          <div className="flex justify-center py-16">
            <Loader2 className="h-7 w-7 animate-spin text-brand-600" />
          </div>
        ) : characters.length === 0 ? (
          <div className="text-center py-16 bg-white rounded-xl border border-dashed border-gray-300">
            <div className="p-4 bg-gray-50 rounded-full inline-flex mb-4">
              <Users className="h-8 w-8 text-gray-400" />
            </div>
            <h4 className="font-medium text-gray-700 mb-1">No characters yet</h4>
            <p className="text-sm text-gray-400 mb-2 max-w-xs mx-auto">
              Run AI Story Analysis on the Story tab to auto-populate characters, or add them manually.
            </p>
            <Button size="sm" onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" /> Add manually
            </Button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {characters.map(ch => (
              <CharacterCard
                key={ch.id}
                character={ch}
                projectId={projectId}
                onEdit={() => setEditTarget(ch)}
                onDelete={() => setDeleteTarget(ch)}
              />
            ))}
            <button
              onClick={() => setCreateOpen(true)}
              className="border-2 border-dashed border-gray-300 rounded-xl min-h-[200px] flex flex-col items-center justify-center gap-2 text-gray-400 hover:border-brand-400 hover:text-brand-600 transition-colors"
            >
              <Plus className="h-7 w-7" />
              <span className="text-sm font-medium">Add character</span>
            </button>
          </div>
        )}
      </div>

      {/* Create */}
      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Add character" size="lg">
        <BibleForm
          onSubmit={v => createMutation.mutate(v)}
          onCancel={() => setCreateOpen(false)}
          isSubmitting={createMutation.isPending}
          submitLabel="Add character"
        />
      </Modal>

      {/* Edit */}
      <Modal
        open={!!editTarget}
        onClose={() => setEditTarget(null)}
        title={`Edit — ${editTarget?.name ?? ''}`}
        size="lg"
      >
        {editTarget && (
          <BibleForm
            initial={editTarget}
            onSubmit={v => updateMutation.mutate(v)}
            onCancel={() => setEditTarget(null)}
            isSubmitting={updateMutation.isPending}
            submitLabel="Save changes"
          />
        )}
      </Modal>

      {/* Delete */}
      <ConfirmDialog
        open={!!deleteTarget}
        title="Delete character"
        message={`Delete "${deleteTarget?.name}"? The reference image will also be removed.`}
        confirmLabel="Delete"
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
        onCancel={() => setDeleteTarget(null)}
        isConfirming={deleteMutation.isPending}
      />

      <ToastContainer toasts={toasts} onDismiss={dismiss} />
    </>
  );
}
