import { useCallback, useSyncExternalStore } from "react";

/** Whether a media query is true. Use css where css is enough. */
export function useMedia(query: string): boolean {
  const subscribe = useCallback(
    (act: () => void) => {
      const list = matchMedia(query);
      list.addEventListener("change", act);
      return () => list.removeEventListener("change", act);
    },
    [query],
  );
  return useSyncExternalStore(subscribe, () => matchMedia(query).matches);
}
export const usePhone = () => useMedia("(width < 720px)");
