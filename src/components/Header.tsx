import React from 'react';
import { PackageCheck, Settings, AlertTriangle } from 'lucide-react';

interface HeaderProps {
  isConfigured: boolean;
  onOpenSettings: () => void;
}

export const Header: React.FC<HeaderProps> = ({ isConfigured, onOpenSettings }) => {
  return (
    <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200 px-4 py-3">
      <div className="max-w-lg mx-auto flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0 shadow-sm">
            <PackageCheck className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-base font-bold text-slate-900 leading-tight truncate">
              PackSnap DO
            </h1>
            <p className="text-xs text-slate-500 truncate">
              Warehouse Packing &amp; Waybill Sync
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenSettings}
          className={`flex items-center gap-1.5 px-3 min-h-[44px] rounded-xl border text-xs font-semibold transition-colors shrink-0 ${
            isConfigured
              ? 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
              : 'bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100'
          }`}
        >
          {!isConfigured && <AlertTriangle className="w-4 h-4 text-amber-600" />}
          <Settings className="w-4 h-4" />
          <span>{isConfigured ? 'Settings' : 'Setup Keys'}</span>
        </button>
      </div>
    </header>
  );
};
