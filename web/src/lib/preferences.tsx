"use client";

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

import { runtimeChineseToEnglish, uiText, type AppLanguage } from "@/lib/translations";

export type AppTheme = "dark" | "light";

const LANGUAGE_KEY = "prysmilo:language";
const THEME_KEY = "prysmilo:theme";

type PreferencesContextValue = {
  language: AppLanguage;
  theme: AppTheme;
  text: (typeof uiText)[AppLanguage];
  setLanguage: (language: AppLanguage) => void;
  setTheme: (theme: AppTheme) => void;
  toggleTheme: () => void;
};

const PreferencesContext = createContext<PreferencesContextValue | null>(null);

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<AppLanguage>("en");
  const [theme, setThemeState] = useState<AppTheme>("dark");

  useEffect(() => {
    const storedLanguage = window.localStorage.getItem(LANGUAGE_KEY);
    const storedTheme = window.localStorage.getItem(THEME_KEY);
    if (storedLanguage === "en" || storedLanguage === "zh") {
      setLanguageState(storedLanguage);
    }
    if (storedTheme === "dark" || storedTheme === "light") {
      setThemeState(storedTheme);
    }
  }, []);

  useEffect(() => {
    document.documentElement.lang = language === "zh" ? "zh-CN" : "en";
    window.localStorage.setItem(LANGUAGE_KEY, language);
  }, [language]);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
    document.documentElement.style.colorScheme = theme;
    const themeColor = theme === "dark" ? "#020617" : "#f7fafc";
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", themeColor);
    window.localStorage.setItem(THEME_KEY, theme);
  }, [theme]);

  useRuntimeTranslation(language);

  const value = useMemo<PreferencesContextValue>(
    () => ({
      language,
      theme,
      text: uiText[language],
      setLanguage: setLanguageState,
      setTheme: setThemeState,
      toggleTheme: () => setThemeState((current) => (current === "dark" ? "light" : "dark")),
    }),
    [language, theme],
  );

  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>;
}

export function usePreferences() {
  const value = useContext(PreferencesContext);
  if (!value) {
    throw new Error("usePreferences must be used inside PreferencesProvider");
  }
  return value;
}

function useRuntimeTranslation(language: AppLanguage) {
  useEffect(() => {
    const originals = new WeakMap<Node, string>();
    const originalAttributes = new WeakMap<Element, Record<string, string>>();
    const runtimeEnglishToChinese = Object.fromEntries(
      Object.entries(runtimeChineseToEnglish).map(([chinese, english]) => [english, chinese]),
    ) as Record<string, string>;

    const translateText = (value: string) => {
      const trimmed = value.trim();
      const translated = language === "zh" ? runtimeEnglishToChinese[trimmed] : runtimeChineseToEnglish[trimmed];
      if (!translated) {
        return value;
      }
      return value.replace(trimmed, translated);
    };

    const translateNode = (node: Node) => {
      if (node.nodeType === Node.TEXT_NODE) {
        const original = originals.get(node) ?? node.textContent ?? "";
        if (!originals.has(node)) {
          originals.set(node, original);
        }
        const nextText = translateText(original);
        if (node.textContent !== nextText) {
          node.textContent = nextText;
        }
        return;
      }

      if (!(node instanceof Element)) {
        return;
      }

      if (["SCRIPT", "STYLE", "TEXTAREA"].includes(node.tagName)) {
        return;
      }

      const attrs = ["placeholder", "aria-label", "title"];
      const snapshot = originalAttributes.get(node) ?? {};
      attrs.forEach((attr) => {
        const current = node.getAttribute(attr);
        if (current === null) {
          return;
        }
        if (!snapshot[attr]) {
          snapshot[attr] = current;
        }
        const nextValue = translateText(snapshot[attr]);
        if (node.getAttribute(attr) !== nextValue) {
          node.setAttribute(attr, nextValue);
        }
      });
      if (Object.keys(snapshot).length) {
        originalAttributes.set(node, snapshot);
      }

      node.childNodes.forEach(translateNode);
    };

    const apply = () => {
      if (document.body) {
        translateNode(document.body);
      }
    };

    apply();
    const observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        mutation.addedNodes.forEach(translateNode);
        if (mutation.type === "characterData") {
          translateNode(mutation.target);
        }
        if (mutation.type === "attributes") {
          translateNode(mutation.target);
        }
      }
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
    });
    return () => observer.disconnect();
  }, [language]);
}
