import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Plus, FolderOpen, Loader2, Trash2, ArrowRight, BookOpen } from 'lucide-react';
import { fetchProjects, createProject, deleteProject } from '../api/projects';
import Button from '../components/ui/Button';
import Badge from '../components/ui/Badge';
import Modal from '../components/ui/Modal';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import ProjectForm, { type ProjectFormValues } from '../components/ProjectForm';
import { useToast, ToastContainer } from '../components/ui/Toast';
import type { Project } from '../types';

function statusVariant(status: Project['status']): 'success' | 'warning' | 'danger' | 'default' {
  switch (status) {
    case 'completed': return 'success';
    case 'processing': return 'warning';
    case 'failed': return 'danger';
    default: return 'default';
  }
}

export default function Projects() {
  const queryClient = useQueryClient();
  const { toasts, toast, dismiss } = useToast();

  const [createOpen, setCreateOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Project | null>(null);

  const { data: projects = [], isLoading, isError } = useQuery({
    queryKey: ['projects'],
    queryFn: fetchProjects,
  });

  const createMutation = useMutation({
    mutationFn: createProject,
    onSuccess: (project) => {
      queryClient.invalidateQueries({ queryKey: ['projects'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      setCreateOpen(false);
      toast.success(`"${project.title}" created.`);
    },
    onError: (err: Error) => toast.error(`Failed to create project: ${err.message}`),
  });

  const deleteMutation = useMutation({
    mutationFn: deleteProject,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['projects'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      toast.success(`Project deleted.`);
      setDeleteTarget(null);
    },
    onError: (err: Error) => {
      toast.error(`Failed to delete: ${err.message}`);
      setDeleteTarget(null);
    },
  });

  function handleCreate(values: ProjectFormValues) {
    createMutation.mutate({
      title: values.title.trim(),
      description: values.description.trim() || undefined,
      story_text: values.story_text.trim() || undefined,
      style: values.style,
    });
  }

  return (
    <>
      <div className="p-8 max-w-5xl mx-auto">
        {/* Header */}
        <div className="flex items-center justify-between mb-8">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Projects</h1>
            <p className="text-gray-500 text-sm mt-1">
              {projects.length} project{projects.length !== 1 ? 's' : ''}
            </p>
          </div>
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" /> New Project
          </Button>
        </div>

        {/* List */}
        {isLoading ? (
          <div className="flex justify-center py-16">
            <Loader2 className="h-7 w-7 animate-spin text-brand-600" />
          </div>
        ) : isError ? (
          <div className="text-center py-16 bg-white rounded-xl border border-gray-200">
            <p className="text-red-500 text-sm">Failed to load projects. Is the backend running?</p>
          </div>
        ) : projects.length === 0 ? (
          <div className="text-center py-20 bg-white rounded-xl border border-gray-200">
            <div className="p-4 bg-brand-50 rounded-full inline-flex mb-4">
              <BookOpen className="h-8 w-8 text-brand-600" />
            </div>
            <h2 className="text-lg font-semibold text-gray-900 mb-1">No projects yet</h2>
            <p className="text-gray-500 text-sm mb-6">
              Create your first story project to get started.
            </p>
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" /> Create your first project
            </Button>
          </div>
        ) : (
          <div className="bg-white rounded-xl border border-gray-200 shadow-sm divide-y divide-gray-100">
            {projects.map((project) => (
              <div
                key={project.id}
                className="flex items-center justify-between px-6 py-4 hover:bg-gray-50 transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="p-2 bg-brand-50 rounded-lg flex-shrink-0">
                    <FolderOpen className="h-4 w-4 text-brand-600" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-gray-900 truncate">{project.title}</p>
                    {project.description && (
                      <p className="text-xs text-gray-400 truncate max-w-sm">{project.description}</p>
                    )}
                    <p className="text-xs text-gray-400 mt-0.5">
                      Updated {new Date(project.updated_at).toLocaleDateString()}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3 flex-shrink-0 ml-4">
                  <Badge variant={statusVariant(project.status)}>{project.status}</Badge>
                  <Link
                    to={`/projects/${project.id}`}
                    className="p-1.5 rounded-lg text-gray-400 hover:text-brand-600 hover:bg-brand-50 transition-colors"
                    title="Open project"
                  >
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                  <button
                    onClick={() => setDeleteTarget(project)}
                    className="p-1.5 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                    title="Delete project"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Create modal */}
      <Modal
        open={createOpen}
        onClose={() => { if (!createMutation.isPending) setCreateOpen(false); }}
        title="New Project"
        size="lg"
      >
        <ProjectForm
          onSubmit={handleCreate}
          onCancel={() => setCreateOpen(false)}
          submitLabel="Create Project"
          isSubmitting={createMutation.isPending}
        />
      </Modal>

      {/* Delete confirmation */}
      <ConfirmDialog
        open={!!deleteTarget}
        title="Delete project"
        message={`Are you sure you want to delete "${deleteTarget?.title}"? All characters, scenes, and jobs inside it will be permanently removed.`}
        confirmLabel="Delete"
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
        onCancel={() => setDeleteTarget(null)}
        isConfirming={deleteMutation.isPending}
      />

      <ToastContainer toasts={toasts} onDismiss={dismiss} />
    </>
  );
}
