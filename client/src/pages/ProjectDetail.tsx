import { useQuery } from '@tanstack/react-query';
import { useParams, Link } from 'react-router-dom';
import { ArrowLeft, Loader2, AlertCircle } from 'lucide-react';
import { fetchProject } from '../api/projects';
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

export default function ProjectDetail() {
  const { id } = useParams<{ id: string }>();

  const { data: project, isLoading, isError, error } = useQuery({
    queryKey: ['projects', id],
    queryFn: () => fetchProject(id!),
    enabled: !!id,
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
        <Link to="/projects" className="text-sm text-brand-600 hover:underline">← Back to projects</Link>
      </div>
    );
  }

  return (
    <div className="p-8 max-w-4xl mx-auto">
      {/* Back */}
      <Link
        to="/projects"
        className="inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-700 mb-6"
      >
        <ArrowLeft className="h-4 w-4" /> Back to projects
      </Link>

      {/* Header */}
      <div className="flex items-start justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">{project.title}</h1>
          {project.description && (
            <p className="text-gray-500 mt-1">{project.description}</p>
          )}
        </div>
        <Badge variant={statusVariant(project.status)}>{project.status}</Badge>
      </div>

      {/* Story text */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm mb-6">
        <div className="px-6 py-4 border-b border-gray-100">
          <h2 className="font-semibold text-gray-900">Story</h2>
        </div>
        <div className="px-6 py-4">
          {project.story_text ? (
            <p className="text-gray-700 whitespace-pre-wrap leading-relaxed text-sm">
              {project.story_text}
            </p>
          ) : (
            <p className="text-gray-400 text-sm italic">No story text yet.</p>
          )}
        </div>
      </div>

      {/* Meta */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm">
        <div className="px-6 py-4 border-b border-gray-100">
          <h2 className="font-semibold text-gray-900">Details</h2>
        </div>
        <dl className="px-6 py-4 grid grid-cols-2 gap-4 text-sm">
          <div>
            <dt className="text-gray-500">Style</dt>
            <dd className="text-gray-900 font-medium mt-0.5">{project.style}</dd>
          </div>
          <div>
            <dt className="text-gray-500">Status</dt>
            <dd className="mt-0.5">
              <Badge variant={statusVariant(project.status)}>{project.status}</Badge>
            </dd>
          </div>
          <div>
            <dt className="text-gray-500">Created</dt>
            <dd className="text-gray-900 mt-0.5">
              {new Date(project.created_at).toLocaleString()}
            </dd>
          </div>
          <div>
            <dt className="text-gray-500">Last updated</dt>
            <dd className="text-gray-900 mt-0.5">
              {new Date(project.updated_at).toLocaleString()}
            </dd>
          </div>
        </dl>
      </div>
    </div>
  );
}
