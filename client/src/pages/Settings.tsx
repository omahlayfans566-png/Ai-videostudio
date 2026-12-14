import { Settings as SettingsIcon } from 'lucide-react';

export default function Settings() {
  return (
    <div className="p-8 max-w-3xl mx-auto">
      <h1 className="text-2xl font-bold text-gray-900 mb-2">Settings</h1>
      <p className="text-gray-500 text-sm mb-8">
        Configure AI providers, FFmpeg paths, and generation options.
      </p>
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm flex flex-col items-center justify-center py-20">
        <SettingsIcon className="h-12 w-12 text-gray-300 mb-4" />
        <p className="text-gray-500 text-sm">Settings panel coming soon.</p>
      </div>
    </div>
  );
}
