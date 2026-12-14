import { useState, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Users, Plus, Pencil, Trash2, Loader2,
  ImagePlus, X, User, Upload,
} from 'lucide-react';
import {
  fetchCharacters, createCharacter, updateCharacter, deleteCharacter,
} from '../../api/characters';
import Button from '../ui/Button';
import Modal from '../ui/Modal';
import ConfirmDialog from '../ui/ConfirmDialog';
import { Input, Textarea } from '../ui/Input';
import { useToast, ToastContainer } from '../ui/Toast';
import type { Character } from '../../types';

// ── Constants ─────────────────────────────────────────────────────────────────

const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

// ── Image uploader sub-component ──────────────────────────────────────────────

interface ImageUploaderProps {
  currentPath: string | null;
  onSelect: (file: File | null) => void;
  selectedFile: File | null;
}

function ImageUploader({ currentPath, onSelect, selectedFile }: ImageUploaderProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);
  const [localError, setLocalError] = useState('');

  function validate(file: File): string {
    if (!ALLOWED_TYPES.includes(file.type)) return 'Only JPG, PNG and WebP images are allowed.';
    if (file.size > MAX_SIZE_BYTES) return `File must be under 10 MB (got ${(file.size / 1024 / 1024).toFixed(1)} MB).`;
    return '';
  }

  function handleFiles(files: FileList | null) {
    setLocalError('');
    if (!files || files.length === 0) return;
    const file = files[0];
    const err = validate(file);
    if (err) { setLocalError(err); return; }
    onSelect(file);
  }

  const preview = selectedFile
    ? URL.createObjectURL(selectedFile)
    : currentPath
    ? `/uploads/characters/${currentPath}`
    : null;

  return (
    <div className="flex flex-col gap-2">
      <span className="text-sm font-medium text-gray-700">Reference image</span>

      <div
        className={[
          'relative border-2 border-dashed rounded-xl flex flex-col items-center justify-center',
          'transition-colors cursor-pointer select-none',
          dragOver ? 'border-brand-400 bg-brand-50' : 'border-gray-300 bg-gray-50 hover:border-gray-400',
          'h-40',
        ].join(' ')}
        onClick={() => inputRef.current?.click()}
        onDragOver={e => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={e => { e.preventDefault(); setDragOver(false); handleFiles(e.dataTransfer.files); }}
      >
        {preview ? (
          <>
            <img
              src={preview}
              alt="Reference preview"
              className="h-full w-full object-cover rounded-xl"
            />
            <button
              type="button"
              onClick={e => { e.stopPropagation(); onSelect(null); setLocalError(''); }}
              className="absolute top-2 right-2 p-1 bg-white rounded-full shadow text-gray-600 hover:text-red-600"
              aria-label="Remove image"
            >
              <X className="h-4 w-4" />
            </button>
          </>
        ) : (
          <div className="text-center px-4">
            <Upload className="h-7 w-7 text-gray-400 mx-auto mb-2" />
            <p className="text-sm text-gray-500">Drop image here or click to browse</p>
            <p className="text-xs text-gray-400 mt-1">JPG, PNG or WebP · Max 10 MB</p>
          </div>
        )}
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          onChange={e => handleFiles(e.target.files)}
        />
      </div>

      {localError && <p className="text-xs text-red-600">{localError}</p>}
      <p className="text-xs text-gray-400">
        Used to maintain visual consistency across scenes.
      </p>
    </div>
  );
}

// ── Character form values ─────────────────────────────────────────────────────

interface CharacterFormValues {
  name: string;
  description: string;
  appearance_notes: string;
  referenceFile: File | null;
}

interface CharacterFormProps {
  initial?: Character;
  onSubmit: (v: CharacterFormValues) => void;
  onCancel: () => void;
  isSubmitting: boolean;
  submitLabel?: string;
}

function CharacterForm({ initial, onSubmit, onCancel, isSubmitting, submitLabel = 'Save' }: CharacterFormProps) {
  const [name,             setName]           = useState(initial?.name             ?? '');
  const [description,      setDescription]    = useState(initial?.description      ?? '');
  const [appearance_notes, setAppearanceNotes] = useState(initial?.appearance_notes ?? '');
  const [referenceFile,    setReferenceFile]  = useState<File | null>(null);
  const [nameError,        setNameError]      = useState('');
  const [submitted,        setSubmitted]      = useState(false);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitted(true);
    if (!name.trim()) { setNameError('Name is required.'); return; }
    setNameError('');
    onSubmit({ name: name.trim(), description: description.trim(), appearance_notes: appearance_notes.trim(), referenceFile });
  }

  return (
    <form onSubmit={handleSubmit} noValidate>
      <div className="px-6 py-5 flex flex-col gap-5">
        <Input
          label="Character name"
          required
          value={name}
          onChange={e => { setName(e.target.value); if (submitted) setNameError(e.target.value.trim() ? '' : 'Name is required.'); }}
          error={nameError}
          placeholder="e.g. The Hero, Queen Mira"
          autoFocus
          maxLength={100}
        />

        <Textarea
          label="Description"
          value={description}
          onChange={e => setDescription(e.target.value)}
          rows={2}
          placeholder="Brief character background (optional)"
          maxLength={500}
        />

        <Textarea
          label="Appearance notes"
          value={appearance_notes}
          onChange={e => setAppearanceNotes(e.target.value)}
          rows={4}
          placeholder="Describe physical appearance in detail: hair colour, eye colour, clothing, distinguishing features, body type...&#10;&#10;This information is used to keep the character visually consistent across all scenes."
          hint="Be specific. This feeds the future Character Bible system."
          maxLength={2000}
        />

        <ImageUploader
          currentPath={initial?.reference_image_path ?? null}
          onSelect={setReferenceFile}
          selectedFile={referenceFile}
        />
      </div>

      <div className="px-6 py-4 border-t border-gray-100 flex justify-end gap-3">
        <Button type="button" variant="secondary" onClick={onCancel} disabled={isSubmitting}>
          Cancel
        </Button>
        <Button type="submit" loading={isSubmitting}>{submitLabel}</Button>
      </div>
    </form>
  );
}

// ── Character card ────────────────────────────────────────────────────────────

interface CharacterCardProps {
  character: Character;
  onEdit: () => void;
  onDelete: () => void;
}

function CharacterCard({ character, onEdit, onDelete }: CharacterCardProps) {
  const imgSrc = character.reference_image_path
    ? `/uploads/characters/${character.reference_image_path}`
    : null;

  return (
    <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden flex flex-col">
      {/* Reference image */}
      <div className="h-40 bg-gray-100 flex items-center justify-center overflow-hidden">
        {imgSrc ? (
          <img src={imgSrc} alt={character.name} className="w-full h-full object-cover" />
        ) : (
          <div className="flex flex-col items-center gap-2 text-gray-300">
            <User className="h-10 w-10" />
            <span className="text-xs">No reference image</span>
          </div>
        )}
      </div>

      {/* Info */}
      <div className="p-4 flex-1 flex flex-col gap-2">
        <h3 className="font-semibold text-gray-900 truncate">{character.name}</h3>

        {character.description && (
          <p className="text-xs text-gray-500 line-clamp-2">{character.description}</p>
        )}

        {character.appearance_notes && (
          <div className="mt-1">
            <p className="text-xs font-medium text-gray-500 mb-0.5">Appearance</p>
            <p className="text-xs text-gray-600 line-clamp-3">{character.appearance_notes}</p>
          </div>
        )}

        <div className="flex gap-2 mt-auto pt-3">
          <Button variant="secondary" size="sm" onClick={onEdit} className="flex-1">
            <Pencil className="h-3.5 w-3.5" /> Edit
          </Button>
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
  );
}

// ── Main tab ─────────────────────────────────────────────────────────────────

interface CharactersTabProps {
  projectId: string;
}

export default function CharactersTab({ projectId }: CharactersTabProps) {
  const queryClient = useQueryClient();
  const { toasts, toast, dismiss } = useToast();

  const [createOpen,    setCreateOpen]   = useState(false);
  const [editTarget,    setEditTarget]   = useState<Character | null>(null);
  const [deleteTarget,  setDeleteTarget] = useState<Character | null>(null);

  const { data: characters = [], isLoading } = useQuery({
    queryKey: ['characters', projectId],
    queryFn: () => fetchCharacters(projectId),
  });

  const createMutation = useMutation({
    mutationFn: (v: CharacterFormValues) =>
      createCharacter({ project_id: projectId, ...v }),
    onSuccess: (c) => {
      queryClient.invalidateQueries({ queryKey: ['characters', projectId] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      setCreateOpen(false);
      toast.success(`"${c.name}" added.`);
    },
    onError: (err: Error) => toast.error(`Failed to create character: ${err.message}`),
  });

  const updateMutation = useMutation({
    mutationFn: (v: CharacterFormValues) =>
      updateCharacter(editTarget!.id, v),
    onSuccess: (c) => {
      queryClient.invalidateQueries({ queryKey: ['characters', projectId] });
      setEditTarget(null);
      toast.success(`"${c.name}" updated.`);
    },
    onError: (err: Error) => toast.error(`Failed to update: ${err.message}`),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteCharacter(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['characters', projectId] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      setDeleteTarget(null);
      toast.success('Character deleted.');
    },
    onError: (err: Error) => { toast.error(`Delete failed: ${err.message}`); setDeleteTarget(null); },
  });

  return (
    <>
      <div className="p-6">
        {/* Header */}
        <div className="flex items-center justify-between mb-6">
          <div>
            <h3 className="font-semibold text-gray-900">Characters</h3>
            <p className="text-xs text-gray-400 mt-0.5">
              {characters.length} character{characters.length !== 1 ? 's' : ''} · Reference profiles keep illustrations consistent across scenes
            </p>
          </div>
          <Button size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" /> Add character
          </Button>
        </div>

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
            <p className="text-sm text-gray-400 mb-5 max-w-xs mx-auto">
              Add characters to maintain consistent illustration across all scenes.
            </p>
            <Button size="sm" onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" /> Add your first character
            </Button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {characters.map(char => (
              <CharacterCard
                key={char.id}
                character={char}
                onEdit={() => setEditTarget(char)}
                onDelete={() => setDeleteTarget(char)}
              />
            ))}
            {/* Add card */}
            <button
              onClick={() => setCreateOpen(true)}
              className="border-2 border-dashed border-gray-300 rounded-xl h-full min-h-[200px] flex flex-col items-center justify-center gap-2 text-gray-400 hover:border-brand-400 hover:text-brand-600 transition-colors"
            >
              <ImagePlus className="h-7 w-7" />
              <span className="text-sm font-medium">Add character</span>
            </button>
          </div>
        )}
      </div>

      {/* Create modal */}
      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Add character" size="lg">
        <CharacterForm
          onSubmit={v => createMutation.mutate(v)}
          onCancel={() => setCreateOpen(false)}
          isSubmitting={createMutation.isPending}
          submitLabel="Add character"
        />
      </Modal>

      {/* Edit modal */}
      <Modal
        open={!!editTarget}
        onClose={() => setEditTarget(null)}
        title={`Edit — ${editTarget?.name ?? ''}`}
        size="lg"
      >
        {editTarget && (
          <CharacterForm
            initial={editTarget}
            onSubmit={v => updateMutation.mutate(v)}
            onCancel={() => setEditTarget(null)}
            isSubmitting={updateMutation.isPending}
            submitLabel="Save changes"
          />
        )}
      </Modal>

      {/* Delete confirmation */}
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
