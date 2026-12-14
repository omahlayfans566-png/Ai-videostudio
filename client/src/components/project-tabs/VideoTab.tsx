import { Film } from 'lucide-react';

interface VideoTabProps {
  projectId: string;
}

export default function VideoTab({ projectId: _projectId }: VideoTabProps) {
  return (
    <div className="p-6 max-w-3xl">
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm flex flex-col items-center justify-center py-20">
        <div className="p-4 bg-gray-50 rounded-full inline-flex mb-4">
          <Film className="h-8 w-8 text-gray-400" />
        </div>
        <h3 className="text-base font-semibold text-gray-700 mb-1">Video generation</h3>
        <p className="text-sm text-gray-400 text-center max-w-xs">
          Once your scenes are ready, you will be able to generate and download the story video here.
        </p>
        <p className="text-xs text-gray-300 mt-4">Coming in Milestone 3</p>
      </div>
    </div>
  );
}
