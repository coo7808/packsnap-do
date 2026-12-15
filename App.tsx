import React, { useCallback, useRef, useState } from 'react';
import { ClipboardCheck, Truck } from 'lucide-react';
import { AppSettings, ToastMessage } from './types';
import { getSettings, hasRequiredSettings, saveSettings } from './utils/storage';
import { Header } from './components/Header';
import { SettingsDrawer } from './components/SettingsDrawer';
import { NewPackingTab } from './components/NewPackingTab';
import { PendingWaybillTab } from './components/PendingWaybillTab';
import { Toast } from './components/Toast';

type ActiveTab = 'packing' | 'pending';

export const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<ActiveTab>('packing');
  const [settings, setSettings] = useState<AppSettings>(() => getSettings());
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [checkAttention, setCheckAttention] = useState(0);
  const [sendAttention, setSendAttention] = useState(0);
  const toastTimerRef = useRef<number | null>(null);

  const notify = useCallback(
    (text: string, variant: 'info' | 'success' | 'error' = 'info') => {
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
      setToast({
        id: `${Date.now()}`,
        text,
        variant,
      });
      toastTimerRef.current = window.setTimeout(() => {
        setToast(null);
      }, 4500);
    },
    []
  );

  const handleSaveSettings = (next: AppSettings) => {
    const saved = saveSettings(next);
    setSettings(saved);
  };

  const configured = hasRequiredSettings(settings);

  return (
    <div className="min-h-dvh flex flex-col bg-slate-100 text-slate-900">
      <Toast toast={toast} onDismiss={() => setToast(null)} />

      <Header
        isConfigured={configured}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      <main className="flex-1 w-full max-w-lg mx-auto px-4 pt-4 pb-24">
        <div className={activeTab === 'packing' ? 'block' : 'hidden'}>
          <NewPackingTab
            settings={settings}
            onOpenSettings={() => setSettingsOpen(true)}
            onNotify={notify}
            onAttentionCountChange={setCheckAttention}
          />
        </div>

        <div className={activeTab === 'pending' ? 'block' : 'hidden'}>
          <PendingWaybillTab
            settings={settings}
            onOpenSettings={() => setSettingsOpen(true)}
            onNotify={notify}
            onAttentionCountChange={setSendAttention}
          />
        </div>
      </main>

      {/* Mobile Bottom 2-Tab Navigation */}
      <nav
        aria-label="Primary workflow tabs"
        className="fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur border-t border-slate-200 pb-[env(safe-area-inset-bottom)]"
      >
        <div className="max-w-lg mx-auto grid grid-cols-2 gap-2 px-3 py-2">
          <button
            type="button"
            onClick={() => setActiveTab('packing')}
            className={`min-h-[54px] rounded-2xl flex items-center justify-center gap-2 text-sm font-bold transition-colors ${
              activeTab === 'packing'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <ClipboardCheck className="w-5 h-5" />
            <span>1. Check Items</span>
            {checkAttention > 0 && (
              <span
                className={`min-w-[22px] h-[22px] px-1.5 rounded-full text-[11px] font-bold inline-flex items-center justify-center ${
                  activeTab === 'packing' ? 'bg-white text-blue-700' : 'bg-rose-600 text-white'
                }`}
              >
                {checkAttention}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('pending')}
            className={`min-h-[54px] rounded-2xl flex items-center justify-center gap-2 text-sm font-bold transition-colors ${
              activeTab === 'pending'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Truck className="w-5 h-5" />
            <span>2. Waybill &amp; Send</span>
            {sendAttention > 0 && (
              <span
                className={`min-w-[22px] h-[22px] px-1.5 rounded-full text-[11px] font-bold inline-flex items-center justify-center ${
                  activeTab === 'pending' ? 'bg-white text-blue-700' : 'bg-rose-600 text-white'
                }`}
              >
                {sendAttention}
              </span>
            )}
          </button>
        </div>
      </nav>

      <SettingsDrawer
        isOpen={settingsOpen}
        settings={settings}
        onClose={() => setSettingsOpen(false)}
        onSave={handleSaveSettings}
        onNotify={notify}
      />
    </div>
  );
};

export default App;
