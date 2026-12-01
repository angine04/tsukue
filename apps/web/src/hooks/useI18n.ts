import { useCallback } from "react";
import { DEFAULT_ROUTE_CONFIG, ui, uiFormat, type UIKey } from "@tsukue/config";

export function useI18n(lang: string = DEFAULT_ROUTE_CONFIG.defaultLang) {
  const t = useCallback((key: UIKey) => ui(key, lang), [lang]);

  const tFormat = useCallback(
    (key: UIKey, replacements: Record<string, string | number>) =>
      uiFormat(key, lang, replacements),
    [lang],
  );

  return { t, tFormat, lang };
}
