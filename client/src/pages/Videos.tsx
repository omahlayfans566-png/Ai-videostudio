import { Film } from 'lucide-react';

export default function Videos() {
  return (
    <div className="p-8 max-w-5xl mx-auto">
      <h1 className="text-2xl font-bold text-gray-900 mb-2">Videos</h1>
      <p className="text-gray-500 text-sm mb-8">
        Track and download your generated story videos.
      </p>
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm flex flex-col items-center justify-center py-20">
        <Film className="h-12 w-12 text-gray-300 mb-4" />
        <p className="text-gray-500 text-sm">No videos generated yet.</p>
        <p className="text-gray-400 text-xs mt-1">Complete a project to generate your first video.</p>
      </div>
    </div>
  );
}
