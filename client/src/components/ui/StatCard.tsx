import type { ReactNode } from 'react';

interface StatCardProps {
  label: string;
  value: number | string;
  icon: ReactNode;
  color?: string;
}

export default function StatCard({ label, value, icon, color = 'brand' }: StatCardProps) {
  const colorMap: Record<string, string> = {
    brand: 'bg-brand-50  text-brand-600',
    green: 'bg-green-50  text-green-600',
    yellow: 'bg-yellow-50 text-yellow-600',
    purple: 'bg-purple-50 text-purple-600',
  };
  const iconClass = colorMap[color] ?? colorMap['brand'];

  return (
    <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6 flex items-center gap-4">
      <div className={`p-3 rounded-lg ${iconClass}`}>{icon}</div>
      <div>
        <p className="text-sm text-gray-500">{label}</p>
        <p className="text-2xl font-bold text-gray-900">{value}</p>
      </div>
    </div>
  );
}
