import { Users } from 'lucide-react';

export default function Characters() {
  return (
    <div className="p-8 max-w-5xl mx-auto">
      <h1 className="text-2xl font-bold text-gray-900 mb-2">Characters</h1>
      <p className="text-gray-500 text-sm mb-8">
        Manage character profiles and reference images for consistent illustration.
      </p>
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm flex flex-col items-center justify-center py-20">
        <Users className="h-12 w-12 text-gray-300 mb-4" />
        <p className="text-gray-500 text-sm">Character management coming soon.</p>
        <p className="text-gray-400 text-xs mt-1">Open a project to manage its characters.</p>
      </div>
    </div>
  );
}
