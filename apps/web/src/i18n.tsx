// 前端双语上下文：默认严格跟随浏览器语言设置（navigator.languages / navigator.language），
// 也支持手动切换中/英覆盖，并同步更新 <html lang>、页面标题和 API 请求头 X-Lang。

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { GAME_TITLE, parseLang, type Lang } from '@pets/shared';
import { setApiLang } from './api.ts';

export type LangMode = 'auto' | Lang;

const LANG_KEY = 'pets_lang_mode';

function detectBrowserLang(): Lang {
  if (typeof navigator === 'undefined') return 'zh';
  const list = navigator.languages?.length ? navigator.languages.join(',') : navigator.language;
  return parseLang(list, 'en');
}

function readMode(): LangMode {
  try {
    const v = localStorage.getItem(LANG_KEY);
    if (v === 'zh' || v === 'en' || v === 'auto') return v;
  } catch { /* ignore */ }
  return 'auto';
}

export interface I18nValue {
  lang: Lang;
  mode: LangMode;
  setMode: (next: LangMode) => void;
  /** 根据当前语言返回中文或英文文案。 */
  p: (zh: string, en: string) => string;
  fmtTime: (ms: number, withSec?: boolean) => string;
  fmtDate: (ms: number) => string;
  fmtDateTime: (ms: number) => string;
  stageText: (stage: string, part?: string) => string;
}

const I18nContext = createContext<I18nValue | null>(null);

const STAGE_NAMES: Record<Lang, Record<string, string>> = {
  zh: {
    art: '像素画室',
    outline: '写大纲',
    outline_pick: '选大纲',
    scene: '写分幕',
    secret: '传八卦',
    diary: '写日记',
    polish: '精修润色',
    lore: '小剧场与传说',
    review: '审稿把关',
    memory: '长进记忆',
  },
  en: {
    art: 'Pixel Studio',
    outline: 'Story Pitch',
    outline_pick: 'Outline Pick',
    scene: 'Scene Script',
    secret: 'Gossip Twist',
    diary: 'Pet Diary',
    polish: 'Voice Polish',
    lore: 'Mini-Show & Lore',
    review: 'Editor Review',
    memory: 'Memories',
  },
};

export function I18nProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<LangMode>(readMode);
  const [browserLang, setBrowserLang] = useState<Lang>(detectBrowserLang);

  useEffect(() => {
    const onChange = () => setBrowserLang(detectBrowserLang());
    window.addEventListener('languagechange', onChange);
    return () => window.removeEventListener('languagechange', onChange);
  }, []);

  const lang: Lang = mode === 'auto' ? browserLang : mode;

  const setMode = useCallback((next: LangMode) => {
    setModeState(next);
    try {
      localStorage.setItem(LANG_KEY, next);
    } catch { /* ignore */ }
  }, []);

  useEffect(() => {
    setApiLang(lang);
    document.documentElement.lang = lang === 'en' ? 'en' : 'zh-CN';
    document.title = `${GAME_TITLE[lang]} · ${lang === 'en' ? 'Pet Cottage' : '小木屋'}`;
  }, [lang]);

  // 首次渲染前同步一次 API 语言，避免首个请求带旧值
  setApiLang(lang);

  const value = useMemo<I18nValue>(() => {
    const locale = lang === 'en' ? 'en-US' : 'zh-CN';
    const p = (zh: string, en: string) => (lang === 'en' ? en : zh);
    const fmtTime = (ms: number, withSec = false) =>
      new Date(ms).toLocaleTimeString(locale, withSec
        ? { hour: '2-digit', minute: '2-digit', second: '2-digit' }
        : { hour: '2-digit', minute: '2-digit' });
    const fmtDate = (ms: number) =>
      new Date(ms).toLocaleDateString(locale, { month: 'short', day: 'numeric' });
    const fmtDateTime = (ms: number) =>
      new Date(ms).toLocaleString(locale, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    const stageText = (stage: string, part = '') => {
      const base = STAGE_NAMES[lang][stage] ?? stage;
      if (!part) return base;
      if (stage === 'outline') return lang === 'en' ? `${base} #${part}` : `${base}·方案${part}`;
      if (stage === 'scene') return lang === 'en' ? `${base} · Act ${part}` : `${base}·第${part}幕`;
      if (stage === 'diary') return lang === 'en' ? `${base} (${part === 'pet_a' ? 'Pet A' : 'Pet B'})` : `${base}·${part === 'pet_a' ? 'A视角' : 'B视角'}`;
      if (stage === 'polish') {
        if (part === 'scenes') return lang === 'en' ? `${base} · Scenes` : `${base}·剧本`;
        return lang === 'en' ? `${base} · ${part === 'pet_a' ? 'Diary A' : 'Diary B'}` : `${base}·${part === 'pet_a' ? 'A日记' : 'B日记'}`;
      }
      return `${base} (${part})`;
    };
    return { lang, mode, setMode, p, fmtTime, fmtDate, fmtDateTime, stageText };
  }, [lang, mode, setMode]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used within I18nProvider');
  return ctx;
}
