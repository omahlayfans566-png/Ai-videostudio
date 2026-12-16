/**
 * AudioTab — Milestone 6
 *
 * Complete audio production workspace:
 * - Generate all narration + dialogue with one button
 * - Per-segment audio player (HTML5 audio)
 * - Per-segment approve / reject / regenerate controls
 * - Character voice assignment with voice picker
 * - Batch progress bar
 * - Provider status + commercial use warning
 * - Grouped by scene for easy review
 */
import { useState, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Mic2, Loader2, Wand2, Play, Pause, Check, X,
  RefreshCw, AlertTriangle, Info, Users, Sparkles,
  ChevronDown, ChevronUp, MessageSquare, Volume2, ShieldCheck,
} from 'lucide-react';
import {
  fetchAudioStatus, fetchAudioProvider, fetchVoices,
  generateAllAudio, generateSingleSegment,
  approveSegment, rejectSegment, assignCharacterVoice,
  prepareAudioSegments,
} from '../../api/audio';
import { fetchCharacters } from '../../api/characters';
import Button from '../ui/Button';
import { Select } from '../ui/Input';
import { useToast, ToastContainer } from '../ui/Toast';
import type { AudioSegment, TTSVoice, Character } from '../../types';

// ─── Audio player ─────────────────────────────────────────────────────────────

function AudioPlayer({ src, label }: { src: string; label: string }) {
  const ref  = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);

  function toggle() {
    if (!ref.current) return;
    if (playing) { ref.current.pause(); setPlaying(false); }
    else         { ref.current.play().then(() => setPlaying(true)).catch(() => {}); }
  }

  return (
    <div className="flex items-center gap-2">
      <button
        onClick={toggle}
        className="p-1.5 rounded-lg bg-brand-50 hover:bg-brand-100 text-brand-600 transition-colors"
        title={playing ? 'Pause' : 'Play'}
      >
        {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
      </button>
      <audio
        ref={ref}
        src={src}
        onEnded={() => setPlaying(false)}
        className="hidden"
      />
      <span className="text-xs text-gray-400 truncate max-w-[180px]">{label}</span>
    </div>
  );
}

// ─── Segment row ──────────────────────────────────────────────────────────────

function SegmentRow({
  segment,
  charName,
  onGenerate,
  onApprove,
  onReject,
  isGenerating,
}: {
  segment:     AudioSegment;
  charName?:   string;
  onGenerate:  (force: boolean) => void;
  onApprove:   () => void;
  onReject:    () => void;
  isGenerating: boolean;
}) {
  const isNarration = segment.segment_type === 'narration';
  const hasAudio    = !!segment.audio_path;
  const isApproved  = segment.approval_status === 'approved';
  const isRejected  = segment.approval_status === 'rejected';
  const isFailed    = segment.status === 'failed';
  const [confirmRegen, setConfirmRegen] = useState(false);

  const statusColor = {
    pending:    'bg-gray-100  text-gray-500',
    generating: 'bg-blue-100  text-blue-700',
    ready:      'bg-green-100 text-green-700',
    failed:     'bg-red-100   text-red-700',
  }[segment.status] ?? 'bg-gray-100 text-gray-500';

  const approvalColor = isApproved
    ? 'bg-green-100 text-green-700'
    : isRejected
    ? 'bg-red-100 text-red-700'
    : '';

  return (
    <div className={`rounded-lg border p-3 flex flex-col gap-2 ${
      isNarration ? 'bg-white border-gray-200' : 'bg-indigo-50 border-indigo-200'
    }`}>
      {/* Header */}
      <div className="flex items-center gap-2 flex-wrap">
        <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${statusColor}`}>
          {segment.status}
        </span>
        {isNarration ? (
          <span className="flex items-center gap-1 text-xs text-gray-500">
            <Volume2 className="h-3 w-3" /> Narrator
          </span>
        ) : (
          <span className="flex items-center gap-1 text-xs text-indigo-700 font-medium">
            <MessageSquare className="h-3 w-3" /> {charName ?? 'Character'}
          </span>
        )}
        {approvalColor && (
          <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${approvalColor}`}>
            {segment.approval_status}
          </span>
        )}
        {segment.voice_id && (
          <span className="text-xs text-gray-400 ml-auto truncate max-w-[120px]">{segment.voice_id}</span>
        )}
      </div>

      {/* Text */}
      <p className="text-xs text-gray-700 leading-relaxed line-clamp-3">{segment.text}</p>

      {/* Error */}
      {isFailed && segment.error_message && (
        <p className="text-xs text-red-600 bg-red-50 rounded px-2 py-1">{segment.error_message.slice(0, 120)}</p>
      )}

      {/* Audio player */}
      {hasAudio && (
        <AudioPlayer
          src={`/uploads/audio/${segment.audio_path}`}
          label={`${segment.duration_seconds ? segment.duration_seconds.toFixed(1) + 's' : ''}`}
        />
      )}

      {/* Actions */}
      <div className="flex gap-1.5 flex-wrap">
        {/* Generate / Regenerate */}
        <Button
          variant="ghost" size="sm"
          onClick={() => {
            if (isApproved) { setConfirmRegen(true); return; }
            onGenerate(false);
          }}
          loading={isGenerating}
          className="text-brand-600 hover:bg-brand-50 text-xs"
        >
          {hasAudio ? <RefreshCw className="h-3 w-3" /> : <Wand2 className="h-3 w-3" />}
          {hasAudio ? 'Regen' : 'Generate'}
        </Button>

        {/* Approve */}
        {hasAudio && !isApproved && (
          <Button variant="ghost" size="sm" onClick={onApprove}
            className="text-green-600 hover:bg-green-50 text-xs">
            <Check className="h-3 w-3" /> Approve
          </Button>
        )}

        {/* Reject / unapprove */}
        {isApproved && (
          <Button variant="ghost" size="sm" onClick={onReject}
            className="text-yellow-600 hover:bg-yellow-50 text-xs">
            <X className="h-3 w-3" /> Reject
          </Button>
        )}
      </div>

      {/* Confirm regenerate approved */}
      {confirmRegen && (
        <div className="bg-yellow-50 border border-yellow-200 rounded p-2 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 text-yellow-600 flex-shrink-0" />
          <p className="text-xs text-yellow-800 flex-1">Regenerate approved audio?</p>
          <Button size="sm" variant="secondary" onClick={() => setConfirmRegen(false)}>Cancel</Button>
          <Button size="sm" onClick={() => { setConfirmRegen(false); onGenerate(true); }} loading={isGenerating}>Yes</Button>
        </div>
      )}
    </div>
  );
}

// ─── Scene audio section ──────────────────────────────────────────────────────

function SceneAudioSection({
  sceneId,
  segments,
  charMap,
  onGenerate,
  onApprove,
  onReject,
  generatingId,
}: {
  sceneId:     string;
  segments:    AudioSegment[];
  charMap:     Map<string, string>;
  onGenerate:  (segId: string, force: boolean) => void;
  onApprove:   (segId: string) => void;
  onReject:    (segId: string) => void;
  generatingId: string | null;
}) {
  const [open, setOpen] = useState(true);
  const readyCount    = segments.filter(s => s.status === 'ready').length;
  const approvedCount = segments.filter(s => s.approval_status === 'approved').length;

  return (
    <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden mb-3">
      <button
        onClick={() => setOpen(!open)}
        className="w-full flex items-center gap-3 px-4 py-3 bg-gray-50 hover:bg-gray-100 border-b border-gray-100"
      >
        <span className="text-xs font-bold text-gray-400 w-5 flex-shrink-0 text-left">
          {segments[0]?.scene_id?.slice(-4)}
        </span>
        <div className="flex-1 text-left">
          <span className="text-sm font-medium text-gray-800">
            {segments.length} segment{segments.length !== 1 ? 's' : ''}
          </span>
          <span className="text-xs text-gray-400 ml-2">{readyCount}/{segments.length} ready · {approvedCount} approved</span>
        </div>
        {open ? <ChevronUp className="h-4 w-4 text-gray-400" /> : <ChevronDown className="h-4 w-4 text-gray-400" />}
      </button>

      {open && (
        <div className="p-3 flex flex-col gap-2">
          {segments.map(seg => (
            <SegmentRow
              key={seg.id}
              segment={seg}
              charName={seg.character_id ? charMap.get(seg.character_id) : undefined}
              onGenerate={force => onGenerate(seg.id, force)}
              onApprove={() => onApprove(seg.id)}
              onReject={() => onReject(seg.id)}
              isGenerating={generatingId === seg.id}
            />
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Character voice picker ───────────────────────────────────────────────────

function CharacterVoicePicker({
  character,
  voices,
  onAssign,
}: {
  character: Character;
  voices:    TTSVoice[];
  onAssign:  (charId: string, voiceId: string) => void;
}) {
  const options = voices.map(v => ({ value: v.id, label: `${v.name} (${v.language})` }));
  const current = character.voice_id ?? '';

  return (
    <div className="flex items-center gap-3 py-2 border-b border-gray-100 last:border-0">
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium text-gray-900 truncate">{character.name}</p>
        {character.voice_hint && (
          <p className="text-xs text-gray-400 truncate">{character.voice_hint}</p>
        )}
      </div>
      <div className="flex-shrink-0 w-56">
        <Select
          value={current}
          onChange={e => onAssign(character.id, e.target.value)}
          options={[{ value: '', label: '— Select voice —' }, ...options]}
        />
      </div>
    </div>
  );
}

// ─── Main AudioTab ─────────────────────────────────────────────────────────────

export default function AudioTab({ projectId }: { projectId: string }) {
  const queryClient = useQueryClient();
  const { toasts, toast, dismiss } = useToast();

  const [generatingId,  setGeneratingId]  = useState<string | null>(null);
  const [batchRunning,  setBatchRunning]  = useState(false);
  const [showProvider,  setShowProvider]  = useState(false);
  const [showVoices,    setShowVoices]    = useState(false);

  // Queries
  const { data: status, isLoading } = useQuery({
    queryKey: ['audio-status', projectId],
    queryFn:  () => fetchAudioStatus(projectId),
    refetchInterval: batchRunning ? 3000 : false,
  });

  const { data: provider } = useQuery({
    queryKey: ['audio-provider'],
    queryFn:  fetchAudioProvider,
    staleTime: 60_000,
  });

  const { data: voices = [] } = useQuery({
    queryKey: ['tts-voices'],
    queryFn:  () => fetchVoices('en'),
    staleTime: 300_000,
    enabled:  showVoices,
  });

  const { data: characters = [] } = useQuery({
    queryKey: ['characters', projectId],
    queryFn:  () => fetchCharacters(projectId),
  });

  // Build charId → name map
  const charMap = new Map<string, string>(characters.map(c => [c.id, c.name]));

  // Group segments by scene
  const byScene = status?.by_scene ?? {};
  const sceneIds = Object.keys(byScene).sort((a, b) => {
    const oa = byScene[a]?.[0]?.segment_order ?? 0;
    const ob = byScene[b]?.[0]?.segment_order ?? 0;
    return oa - ob;
  });

  // Mutations
  const batchMutation = useMutation({
    mutationFn: (force: boolean) => generateAllAudio(projectId, { forceRegenerate: force }),
    onMutate:  () => setBatchRunning(true),
    onSuccess: (result) => {
      setBatchRunning(false);
      queryClient.invalidateQueries({ queryKey: ['audio-status', projectId] });
      toast.success(`Generated ${result.generated} segment${result.generated !== 1 ? 's' : ''}` +
        (result.skipped ? `, skipped ${result.skipped} approved` : '') +
        (result.errors.length ? `, ${result.errors.length} failed` : ''));
      if (result.errors.length) {
        result.errors.slice(0, 3).forEach(e => toast.error(e.error.slice(0, 100)));
      }
    },
    onError: (e: Error) => {
      setBatchRunning(false);
      toast.error(`Audio generation failed: ${e.message}`);
    },
  });

  const prepareMutation = useMutation({
    mutationFn: () => prepareAudioSegments(projectId),
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ['audio-status', projectId] });
      toast.success(`Prepared ${result.count} audio segments.`);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const singleMutation = useMutation({
    mutationFn: ({ id, force }: { id: string; force: boolean }) =>
      generateSingleSegment(id, force),
    onMutate: ({ id }) => setGeneratingId(id),
    onSuccess: (updated) => {
      setGeneratingId(null);
      queryClient.setQueryData(['audio-status', projectId], (old: typeof status) => {
        if (!old) return old;
        return {
          ...old,
          segments: old.segments.map(s => s.id === updated.id ? updated : s),
          by_scene: Object.fromEntries(
            Object.entries(old.by_scene).map(([k, v]) => [k, v.map(s => s.id === updated.id ? updated : s)])
          ),
        };
      });
      toast.success('Segment audio generated.');
    },
    onError: (e: Error) => { setGeneratingId(null); toast.error(e.message); },
  });

  const approveMutation = useMutation({
    mutationFn: (id: string) => approveSegment(id),
    onSuccess: (updated) => {
      queryClient.setQueryData(['audio-status', projectId], (old: typeof status) => {
        if (!old) return old;
        return { ...old, segments: old.segments.map(s => s.id === updated.id ? updated : s),
          by_scene: Object.fromEntries(Object.entries(old.by_scene).map(([k, v]) => [k, v.map(s => s.id === updated.id ? updated : s)])) };
      });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const rejectMutation = useMutation({
    mutationFn: (id: string) => rejectSegment(id),
    onSuccess: (updated) => {
      queryClient.setQueryData(['audio-status', projectId], (old: typeof status) => {
        if (!old) return old;
        return { ...old, segments: old.segments.map(s => s.id === updated.id ? updated : s),
          by_scene: Object.fromEntries(Object.entries(old.by_scene).map(([k, v]) => [k, v.map(s => s.id === updated.id ? updated : s)])) };
      });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const voiceMutation = useMutation({
    mutationFn: ({ charId, voiceId }: { charId: string; voiceId: string }) =>
      assignCharacterVoice(charId, voiceId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['characters', projectId] });
      toast.success('Voice assigned.');
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const summary = status?.summary;
  const noSegments = !summary || summary.total === 0;

  return (
    <>
      <div className="p-6 max-w-3xl">
        {/* Header */}
        <div className="flex items-start justify-between mb-5">
          <div>
            <h3 className="font-semibold text-gray-900">Audio Production</h3>
            {summary && summary.total > 0 && (
              <p className="text-xs text-gray-400 mt-0.5">
                {summary.total} segment{summary.total !== 1 ? 's' : ''} ·{' '}
                {summary.ready}/{summary.total} generated · {summary.approved} approved
              </p>
            )}
          </div>
          <div className="flex gap-2 flex-wrap justify-end">
            <button onClick={() => setShowProvider(!showProvider)}
              className="p-2 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100" title="Provider info">
              <Info className="h-4 w-4" />
            </button>
            <button onClick={() => setShowVoices(!showVoices)}
              className="p-2 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100" title="Character voice settings">
              <Users className="h-4 w-4" />
            </button>
            {noSegments && (
              <Button size="sm" variant="secondary" onClick={() => prepareMutation.mutate()} loading={prepareMutation.isPending}>
                <Mic2 className="h-4 w-4" /> Prepare segments
              </Button>
            )}
            {!noSegments && (
              <Button size="sm" onClick={() => batchMutation.mutate(false)}
                loading={batchMutation.isPending || batchRunning}
                className="bg-brand-700 hover:bg-brand-800">
                <Wand2 className="h-4 w-4" />
                {batchRunning ? 'Generating…' : 'Generate All Audio'}
              </Button>
            )}
          </div>
        </div>

        {/* Provider info */}
        {showProvider && provider && (
          <div className="mb-4 bg-blue-50 border border-blue-200 rounded-lg px-4 py-3 flex gap-3">
            <Info className="h-4 w-4 text-blue-500 flex-shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-medium text-gray-800">{provider.name}</p>
              <p className="text-xs text-gray-500 mt-0.5">{provider.voice_count} voices available</p>
              <p className="text-xs text-amber-700 mt-1 bg-amber-50 border border-amber-200 rounded px-2 py-1">
                ⚠ {provider.commercialUseNote}
              </p>
            </div>
          </div>
        )}

        {/* Character voice assignment */}
        {showVoices && (
          <div className="mb-4 bg-white border border-gray-200 rounded-xl shadow-sm">
            <div className="px-4 py-3 border-b border-gray-100 flex items-center gap-2">
              <Users className="h-4 w-4 text-brand-600" />
              <h4 className="text-sm font-semibold text-gray-900">Character voices</h4>
              <span className="text-xs text-gray-400 ml-auto">Select a distinct voice per character</span>
            </div>
            <div className="px-4 py-2">
              {characters.length === 0 ? (
                <p className="text-sm text-gray-400 py-3">No characters found. Run story analysis first.</p>
              ) : (
                characters.map(ch => (
                  <CharacterVoicePicker
                    key={ch.id}
                    character={ch}
                    voices={voices.length ? voices : (provider?.sample_voices ?? [])}
                    onAssign={(charId, voiceId) => voiceId && voiceMutation.mutate({ charId, voiceId })}
                  />
                ))
              )}
            </div>
          </div>
        )}

        {/* Batch progress */}
        {batchRunning && summary && (
          <div className="flex items-center gap-3 bg-brand-50 border border-brand-200 rounded-lg px-4 py-3 mb-4">
            <Loader2 className="h-4 w-4 animate-spin text-brand-600 flex-shrink-0" />
            <div className="flex-1">
              <p className="text-sm font-medium text-brand-800">Generating audio…</p>
              <div className="mt-1.5 h-1.5 bg-brand-200 rounded-full overflow-hidden">
                <div className="h-full bg-brand-600 rounded-full transition-all"
                  style={{ width: `${summary.total > 0 ? Math.round((summary.ready / summary.total) * 100) : 0}%` }} />
              </div>
              <p className="text-xs text-brand-600 mt-1">{summary.ready} of {summary.total} complete</p>
            </div>
          </div>
        )}

        {/* Empty state */}
        {isLoading ? (
          <div className="flex justify-center py-16"><Loader2 className="h-7 w-7 animate-spin text-brand-600" /></div>
        ) : noSegments ? (
          <div className="text-center py-16 bg-white rounded-xl border border-dashed border-gray-300">
            <div className="p-4 bg-gray-50 rounded-full inline-flex mb-4">
              <Mic2 className="h-8 w-8 text-gray-400" />
            </div>
            <h4 className="font-medium text-gray-700 mb-1">No audio segments yet</h4>
            <p className="text-sm text-gray-400 mb-5 max-w-xs mx-auto">
              Click "Prepare segments" to build narration and dialogue segments from the storyboard,
              then generate audio.
            </p>
            <Button size="sm" onClick={() => prepareMutation.mutate()} loading={prepareMutation.isPending}>
              <Mic2 className="h-4 w-4" /> Prepare segments
            </Button>
          </div>
        ) : (
          <div>
            {sceneIds.map(sid => (
              <SceneAudioSection
                key={sid}
                sceneId={sid}
                segments={byScene[sid] ?? []}
                charMap={charMap}
                onGenerate={(segId, force) => singleMutation.mutate({ id: segId, force })}
                onApprove={(segId) => approveMutation.mutate(segId)}
                onReject={(segId) => rejectMutation.mutate(segId)}
                generatingId={generatingId}
              />
            ))}
          </div>
        )}

        {/* Commercial use note footer */}
        {!noSegments && provider && (
          <div className="flex gap-2 mt-4 bg-amber-50 border border-amber-200 rounded-lg px-4 py-3">
            <AlertTriangle className="h-4 w-4 text-amber-500 flex-shrink-0 mt-0.5" />
            <p className="text-xs text-amber-700 leading-relaxed">{provider.commercialUseNote}</p>
          </div>
        )}
      </div>

      <ToastContainer toasts={toasts} onDismiss={dismiss} />
    </>
  );
}
