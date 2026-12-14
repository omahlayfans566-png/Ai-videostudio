import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Users, FolderOpen, ArrowRight, Loader2 } from 'lucide-react';
import { fetchProjects } from '../api/projects';

export default function Characters() {
  const { data: projects = [], isLoading } = useQuery({
    queryKey: ['projects'],
    queryFn: fetchProjects,
  });

  return (
    <div className="p-8 max-w-5xl mx-auto">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-gray-900">Characters</h1>
        <p className="text-gray-500 text-sm mt-1">
          Character profiles are managed inside each project. Open a project and go to the Characters tab.
        </p>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="h-7 w-7 animate-spin text-brand-600" />
        </div>
      ) : projects.length === 0 ? (
        <div className="text-center py-20 bg-white rounded-xl border border-gray-200">
          <Users className="h-12 w-12 text-gray-300 mx-auto mb-3" />
          <p className="text-gray-500 text-sm">No projects yet.</p>
          <Link to="/projects" className="mt-3 inline-block text-brand-600 text-sm hover:underline">
            Create a project first →
          </Link>
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm divide-y divide-gray-100">
          <div className="px-6 py-4 border-b border-gray-100">
            <p className="text-sm font-medium text-gray-700">Select a project to manage its characters</p>
          </div>
          {projects.map(p => (
            <Link
              key={p.id}
              to={`/projects/${p.id}#characters`}
              className="flex items-center justify-between px-6 py-4 hover:bg-gray-50 transition-colors"
            >
              <div className="flex items-center gap-3">
                <div className="p-2 bg-brand-50 rounded-lg">
                  <FolderOpen className="h-4 w-4 text-brand-600" />
                </div>
                <div>
                  <p className="text-sm font-medium text-gray-900">{p.title}</p>
                  <p className="text-xs text-gray-400">{p.style}</p>
                </div>
              </div>
              <div className="flex items-center gap-2 text-xs text-gray-400">
                <span>Characters tab</span>
                <ArrowRight className="h-4 w-4" />
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
