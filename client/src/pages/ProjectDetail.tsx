import { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Loader2, AlertCircle, Pencil, Check, X,
  BookOpen, Users, Film, Clapperboard,
} from 'lucide-react';
import { fetchProject, updateProject, deleteProject } from '../api/projects';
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
import VideoTab from '../components/project-tabs/VideoTab';
import type { Project } from '../types';

function statusVariant(s: Project['status']): 'success' | 'warning' | 'danger' | 'default' {
  switch (s) {
    case 'completed': return 'success';
    case 'processing': return 'warning';
    case 'failed': return 'danger';
    default: return 'default';
  }
}

// ── Story tab (inline edit) ──────────────────────────────────────────────────

function StoryTab({ project }: { project: Project }) {
  const queryClient = useQueryClient();
  const { toasts, toast, dismiss } = useToast();
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(project.title);
  const [description, setDescription] = useState(project.description ?? '');
  const [storyText, setStoryText] = useState(project.story_text ?? '');
  const [style, setStyle] = useState(project.style);

  const mutation = useMutation({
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

  function handleSave() {
    if (!title.trim()) { toast.error('Title cannot be empty.'); return; }
    mutation.mutate({
      title: title.trim(),
      description: description.trim() || undefined,
      story_text: storyText.trim() || undefined,
      style,
    });
  }

  function handleDiscard() {
    setTitle(project.title);
    setDescription(project.description ?? '');
    setStoryText(project.story_text ?? '');
    setStyle(project.style);
    setEditing(false);
  }

  return (
    <>
      <div className="p-6 flex flex-col gap-6 max-w-3xl">

        {/* Title + description */}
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
                <Input
                  label="Title"
                  required
                  value={title}
                  onChange={e => setTitle(e.target.value)}
                  maxLength={120}
                />
                <Input
                  label="Description"
                  value={description}
                  onChange={e => setDescription(e.target.value)}
                  maxLength={500}
                  hint={`${description.length}/500`}
                />
                <Select
                  label="Art style"
                  value={style}
                  onChange={e => setStyle(e.target.value)}
                  options={ART_STYLES}
                />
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
                  <dd className="mt-0.5">
                    <Badge variant={statusVariant(project.status)}>{project.status}</Badge>
                  </dd>
                </div>
                <div>
                  <dt className="text-gray-500">Last updated</dt>
                  <dd className="text-gray-900 mt-0.5">
                    {new Date(project.updated_at).toLocaleString()}
                  </dd>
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
              Write your full story here. Use the Scenes tab to split it into scenes for illustration.
            </p>
          </div>
          <div className="px-6 py-5">
            {editing ? (
              <Textarea
                value={storyText}
                onChange={e => setStoryText(e.target.value)}
                rows={14}
                placeholder="Write or paste your story text here..."
              />
            ) : project.story_text ? (
              <p className="text-sm text-gray-700 whitespace-pre-wrap leading-relaxed">
                {project.story_text}
              </p>
            ) : (
              <div className="text-center py-8">
                <BookOpen className="h-8 w-8 text-gray-300 mx-auto mb-2" />
                <p className="text-sm text-gray-400 italic">No story text yet.</p>
                <Button
                  variant="ghost"
                  size="sm"
                  className="mt-3"
                  onClick={() => setEditing(true)}
                >
                  <Pencil className="h-3.5 w-3.5" /> Add story text
                </Button>
              </div>
            )}
          </div>
        </div>

        {/* Save / discard */}
        {editing && (
          <div className="flex justify-end gap-3">
            <Button variant="secondary" onClick={handleDiscard} disabled={mutation.isPending}>
              <X className="h-4 w-4" /> Discard
            </Button>
            <Button onClick={handleSave} loading={mutation.isPending}>
              <Check className="h-4 w-4" /> Save changes
            </Button>
          </div>
        )}
      </div>

      <ToastContainer toasts={toasts} onDismiss={dismiss} />
    </>
  );
}

// ── Main page ────────────────────────────────────────────────────────────────

type TabId = 'story' | 'characters' | 'scenes' | 'video';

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
        <button
          onClick={() => navigate('/projects')}
          className="text-sm text-brand-600 hover:underline"
        >
          ← Back to projects
        </button>
      </div>
    );
  }

  const tabs: TabItem[] = [
    { id: 'story', label: 'Story', icon: <BookOpen className="h-4 w-4" /> },
    { id: 'characters', label: 'Characters', icon: <Users className="h-4 w-4" /> },
    { id: 'scenes', label: 'Scenes', icon: <Clapperboard className="h-4 w-4" /> },
    { id: 'video', label: 'Video', icon: <Film className="h-4 w-4" /> },
  ];

  return (
    <>
      <div className="flex flex-col h-full overflow-hidden">
        {/* Top bar */}
        <div className="px-8 pt-6 pb-0 flex-shrink-0">
          <Breadcrumbs items={[
            { label: 'Projects', to: '/projects' },
            { label: project.title },
          ]} />

          <div className="flex items-start justify-between mb-4">
            <div className="min-w-0">
              <div className="flex items-center gap-3">
                <h1 className="text-2xl font-bold text-gray-900 truncate">{project.title}</h1>
                <Badge variant={statusVariant(project.status)}>{project.status}</Badge>
              </div>
              {project.description && (
                <p className="text-gray-500 text-sm mt-1 truncate">{project.description}</p>
              )}
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setDeleteOpen(true)}
              className="text-red-500 hover:text-red-700 hover:bg-red-50 flex-shrink-0 ml-4"
            >
              Delete project
            </Button>
          </div>

          <Tabs
            tabs={tabs}
            active={activeTab}
            onChange={id => setActiveTab(id as TabId)}
          />
        </div>

        {/* Tab content */}
        <div className="flex-1 overflow-y-auto">
          {activeTab === 'story' && <StoryTab project={project} />}
          {activeTab === 'characters' && <CharactersTab projectId={project.id} />}
          {activeTab === 'scenes' && <ScenesTab project={project} />}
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
