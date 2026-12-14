import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  FolderOpen,
  Film,
  Users,
  Loader2,
  AlertCircle,
  Plus,
  ArrowRight,
  Clapperboard,
} from 'lucide-react';
import { fetchDashboardStats } from '../api/dashboard';
import StatCard from '../components/ui/StatCard';
import Badge from '../components/ui/Badge';
import Button from '../components/ui/Button';
import type { Project } from '../types';

function statusVariant(status: Project['status']): 'success' | 'warning' | 'danger' | 'default' {
  switch (status) {
    case 'completed':  return 'success';
    case 'processing': return 'warning';
    case 'failed':     return 'danger';
    default:           return 'default';
  }
}

export default function Dashboard() {
  const { data: stats, isLoading, isError, error } = useQuery({
    queryKey: ['dashboard'],
    queryFn: fetchDashboardStats,
    refetchInterval: 10_000, // refresh every 10 s while page is open
  });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-full">
        <Loader2 className="h-8 w-8 animate-spin text-brand-600" />
      </div>
    );
  }

  if (isError) {
    return (
      <div className="flex flex-col items-center justify-center h-full gap-3 text-red-600">
        <AlertCircle className="h-10 w-10" />
        <p className="font-medium">Failed to load dashboard</p>
        <p className="text-sm text-gray-500">{(error as Error).message}</p>
      </div>
    );
  }

  return (
    <div className="p-8 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Dashboard</h1>
          <p className="text-gray-500 text-sm mt-1">
            Overview of your AI story video projects
          </p>
        </div>
        <Link to="/projects/new">
          <Button size="md">
            <Plus className="h-4 w-4" />
            New Project
          </Button>
        </Link>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <StatCard
          label="Total Projects"
          value={stats!.total_projects}
          icon={<FolderOpen className="h-5 w-5" />}
          color="brand"
        />
        <StatCard
          label="Completed Videos"
          value={stats!.completed_videos}
          icon={<Film className="h-5 w-5" />}
          color="green"
        />
        <StatCard
          label="Processing"
          value={stats!.processing_jobs}
          icon={<Clapperboard className="h-5 w-5" />}
          color="yellow"
        />
        <StatCard
          label="Characters"
          value={stats!.total_characters}
          icon={<Users className="h-5 w-5" />}
          color="purple"
        />
      </div>

      {/* Recent projects */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm">
        <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
          <h2 className="font-semibold text-gray-900">Recent Projects</h2>
          <Link
            to="/projects"
            className="text-sm text-brand-600 hover:text-brand-700 flex items-center gap-1"
          >
            View all <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {stats!.recent_projects.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <FolderOpen className="h-10 w-10 text-gray-300 mx-auto mb-3" />
            <p className="text-gray-500 text-sm">No projects yet.</p>
            <Link to="/projects/new" className="mt-3 inline-block">
              <Button size="sm">Create your first project</Button>
            </Link>
          </div>
        ) : (
          <ul className="divide-y divide-gray-100">
            {stats!.recent_projects.map((project) => (
              <li key={project.id}>
                <Link
                  to={`/projects/${project.id}`}
                  className="flex items-center justify-between px-6 py-4 hover:bg-gray-50 transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <div className="p-2 bg-brand-50 rounded-lg">
                      <FolderOpen className="h-4 w-4 text-brand-600" />
                    </div>
                    <div>
                      <p className="text-sm font-medium text-gray-900">{project.title}</p>
                      <p className="text-xs text-gray-400">
                        {new Date(project.updated_at).toLocaleDateString()}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <Badge variant={statusVariant(project.status)}>
                      {project.status}
                    </Badge>
                    <ArrowRight className="h-4 w-4 text-gray-400" />
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
