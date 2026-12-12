import React, { useEffect, useState } from 'react';
import { X, Eye, EyeOff, CheckCircle2, Loader2, KeyRound, Link2, PlugZap } from 'lucide-react';
import { AppSettings } from '../types';
import { testAppsScriptConnection } from '../services/appsScriptService';

interface SettingsDrawerProps {
  isOpen: boolean;
  settings: AppSettings;
  onClose: () => void;
  onSave: (settings: AppSettings) => void;
  onNotify: (text: string, variant?: 'info' | 'success' | 'error') => void;
}

export const SettingsDrawer: React.FC<SettingsDrawerProps> = ({
  isOpen,
  settings,
  onClose,
  onSave,
  onNotify,
}) => {
  const [geminiApiKey, setGeminiApiKey] = useState(settings.geminiApiKey);
  const [appsScriptUrl, setAppsScriptUrl] = useState(settings.appsScriptUrl);
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (isOpen) {
      setGeminiApiKey(settings.geminiApiKey);
      setAppsScriptUrl(settings.appsScriptUrl);
      setTestResult(null);
    }
  }, [isOpen, settings]);

  if (!isOpen) return null;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({
      geminiApiKey: geminiApiKey.trim(),
      appsScriptUrl: appsScriptUrl.trim(),
    });
    onNotify('Settings saved on this device.', 'success');
    onClose();
  };

  const handleTestBackend = async () => {
    const trimmedUrl = appsScriptUrl.trim();
    if (!trimmedUrl) {
      setTestResult({ ok: false, text: 'Paste your Google Apps Script URL first.' });
      return;
    }
    setTesting(true);
    setTestResult(null);
    try {
      const msg = await testAppsScriptConnection(trimmedUrl);
      setTestResult({ ok: true, text: msg });
    } catch (err) {
      setTestResult({
        ok: false,
        text: err instanceof Error ? err.message : 'Connection failed.',
      });
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-40 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs">
      <div
        className="w-full max-w-lg bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-200 max-h-[90vh] overflow-y-auto"
        role="dialog"
        aria-modal="true"
        aria-label="App Settings"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 sticky top-0 bg-white z-10">
          <div>
            <h2 className="text-lg font-bold text-slate-900">App Settings</h2>
            <p className="text-xs text-slate-500">
              Stored locally in this phone&apos;s browser only
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="w-11 h-11 rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="p-5 space-y-5">
          <div>
            <label
              htmlFor="gemini-api-key"
              className="flex items-center gap-1.5 text-sm font-semibold text-slate-800 mb-1.5"
            >
              <KeyRound className="w-4 h-4 text-blue-600" />
              <span>GEMINI_API_KEY</span>
            </label>
            <div className="relative">
              <input
                id="gemini-api-key"
                type={showKey ? 'text' : 'password'}
                value={geminiApiKey}
                onChange={(e) => setGeminiApiKey(e.target.value)}
                placeholder="AIzaSy..."
                autoComplete="off"
                spellCheck={false}
                className="w-full min-h-[48px] pl-3.5 pr-12 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
              />
              <button
                type="button"
                onClick={() => setShowKey((prev) => !prev)}
                aria-label={showKey ? 'Hide API key' : 'Show API key'}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 w-10 h-10 flex items-center justify-center text-slate-500 hover:text-slate-700"
              >
                {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            <p className="mt-1.5 text-xs text-slate-500">
              Free API key from Google AI Studio (used with{' '}
              <code className="bg-slate-100 px-1 py-0.5 rounded">gemini-3.8-flash</code>).
            </p>
          </div>

          <div>
            <label
              htmlFor="apps-script-url"
              className="flex items-center gap-1.5 text-sm font-semibold text-slate-800 mb-1.5"
            >
              <Link2 className="w-4 h-4 text-blue-600" />
              <span>GOOGLE_APPS_SCRIPT_URL</span>
            </label>
            <input
              id="apps-script-url"
              type="url"
              value={appsScriptUrl}
              onChange={(e) => setAppsScriptUrl(e.target.value)}
              placeholder="https://script.google.com/macros/s/.../exec"
              autoComplete="off"
              spellCheck={false}
              className="w-full min-h-[48px] px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            />
            <div className="mt-2 flex items-center justify-between gap-2">
              <p className="text-xs text-slate-500">
                Deployed Web App URL ending in <code className="bg-slate-100 px-1 rounded">/exec</code>
              </p>
              <button
                type="button"
                onClick={handleTestBackend}
                disabled={testing}
                className="inline-flex items-center gap-1.5 px-3 min-h-[38px] rounded-lg border border-slate-300 bg-slate-50 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 shrink-0"
              >
                {testing ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <PlugZap className="w-3.5 h-3.5" />
                )}
                <span>Test Link</span>
              </button>
            </div>
            {testResult && (
              <p
                className={`mt-2 text-xs font-medium px-3 py-2 rounded-lg ${
                  testResult.ok
                    ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                    : 'bg-rose-50 text-rose-800 border border-rose-200'
                }`}
              >
                {testResult.text}
              </p>
            )}
          </div>

          <div className="pt-2 flex gap-3">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 min-h-[50px] rounded-xl border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="flex-[1.5] min-h-[50px] rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 active:bg-blue-800 inline-flex items-center justify-center gap-2 shadow-sm"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Save Settings</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
