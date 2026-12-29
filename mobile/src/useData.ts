import { useCallback, useEffect, useRef, useState } from "react";
import { useFocusEffect } from "expo-router";
import { api } from "./api";

/** Loads a GET endpoint, reloads when the screen comes back into view, and supports pull-to-refresh. */
export function useData<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const mounted = useRef(true);

  const load = useCallback(
    async (mode: "first" | "refresh" | "quiet" = "quiet") => {
      if (!path) return;
      if (mode === "refresh") setRefreshing(true);
      try {
        const result = await api.get<T>(path);
        if (!mounted.current) return;
        setData(result);
        setError(null);
      } catch (err) {
        if (mounted.current) setError(err instanceof Error ? err.message : "Something went wrong");
      } finally {
        if (mounted.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [path],
  );

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load(data ? "quiet" : "first");
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [load]),
  );

  return { data, error, loading, refreshing, refresh: () => load("refresh"), reload: () => load("quiet") };
}
