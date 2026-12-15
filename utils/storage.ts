import { AppSettings } from '../types';

const STORAGE_KEY = 'packsnap_pwa_settings_v1';

export function getSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return { geminiApiKey: '', appsScriptUrl: '' };
    }
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return {
      geminiApiKey: typeof parsed.geminiApiKey === 'string' ? parsed.geminiApiKey.trim() : '',
      appsScriptUrl: typeof parsed.appsScriptUrl === 'string' ? parsed.appsScriptUrl.trim() : '',
    };
  } catch {
    return { geminiApiKey: '', appsScriptUrl: '' };
  }
}

export function saveSettings(settings: AppSettings): AppSettings {
  const normalized: AppSettings = {
    geminiApiKey: settings.geminiApiKey.trim(),
    appsScriptUrl: settings.appsScriptUrl.trim(),
  };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
  return normalized;
}

export function hasRequiredSettings(settings: AppSettings): boolean {
  return Boolean(settings.geminiApiKey && settings.appsScriptUrl);
}
