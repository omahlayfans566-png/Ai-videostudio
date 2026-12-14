import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Plus, FolderOpen, Loader2, Trash2, ArrowRight } from 'lucide-react';
import { fetchProjects, createProject, deleteProject } from '../api/projects';
import Button from '../components/ui/Button';
import Badge from '../components/ui/Badge';
import type { Project } from '../types';

function statusVariant(status: Project['status']): 'success' | 'warning' | 'danger' | 'default' {
  switch (status) {
    case 'completed':  return 'success';
    case 'processing': return 'warning';
    case 'failed':     return 'danger';
    default:           return 'default';
  }
}

export default function Projects() {
  const queryClient = useQueryClient();

  const { data: projects = [], isLoading } = useQuery({
    queryKey: ['projects'],
    queryFn: fetchProjects,
  });

  const createMutation = useMutation({
    mutationFn: createProject,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['projects'] }),
  });

  const deleteMutation = useMutation({
    mutationFn: deleteProject,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['projects'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });

  const handleQuickCreate = () => {
    const title = prompt('Project title:');
    if (title?.trim()) {
      createMutation.mutate({ title: title.trim() });
    }
  };

  const handleDelete = (project: Project) => {
    if (window.confirm(`Delete "${project.title}"? This cannot be undone.`)) {
      deleteMutation.mutate(project.id);
    }
  };

  return (
    <div className="p-8 max-w-5xl mx-auto">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Projects</h1>
          <p className="text-gray-500 text-sm mt-1">{projects.length} project{projects.length !== 1 ? 's' : ''}</p>
        </div>
        <Button onClick={handleQuickCreate} loading={createMutation.isPending}>
          <Plus className="h-4 w-4" /> New Project
        </Button>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="h-7 w-7 animate-spin text-brand-600" />
        </div>
      ) : projects.length === 0 ? (
        <div className="text-center py-16 bg-white rounded-xl border border-gray-200">
          <FolderOpen className="h-12 w-12 text-gray-300 mx-auto mb-3" />
          <p className="text-gray-500">No projects yet. Create your first one!</p>
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm divide-y divide-gray-100">
          {projects.map((project) => (
            <div key={project.id} className="flex items-center justify-between px-6 py-4 hover:bg-gray-50">
              <div className="flex items-center gap-3 min-w-0">
                <div className="p-2 bg-brand-50 rounded-lg flex-shrink-0">
                  <FolderOpen className="h-4 w-4 text-brand-600" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-medium text-gray-900 truncate">{project.title}</p>
                  {project.description && (
                    <p className="text-xs text-gray-400 truncate">{project.description}</p>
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
                  className="text-gray-400 hover:text-brand-600"
                  title="Open project"
                >
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <button
                  onClick={() => handleDelete(project)}
                  className="text-gray-400 hover:text-red-600 transition-colors"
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
  );
}
