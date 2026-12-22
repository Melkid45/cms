"use client";
import { useEffect, useState } from "react";
import { withSite } from "@/lib/builder/site-client";
import type { NavigationFeatures as Features } from "@/lib/builder/admin-navigation";
export function useNavigationFeatures(
  siteId: string | undefined,
  enabled: boolean,
  path: string,
) {
  const [state, setState] = useState<{
    site: string;
    features: Features;
  } | null>(null);
  useEffect(() => {
    if (!siteId || !enabled) return;
    let live = true;
    const load = async () => {
      try {
        const response = await fetch(
          withSite("/api/builder/navigation", siteId),
          { cache: "no-store" },
        );
        if (!response.ok) throw Error();
        const features = (await response.json()) as Features;
        if (live) setState({ site: siteId, features });
      } catch {
        // A temporary storage failure must not make existing work unreachable.
        if (live)
          setState({
            site: siteId,
            features: {
              shop: true,
              bookings: true,
              crm: true,
              onboarding: true,
            },
          });
      }
    };
    void load();
    const refresh = () => {
      if (document.visibilityState === "visible") void load();
    };
    window.addEventListener("focus", refresh);
    return () => {
      live = false;
      window.removeEventListener("focus", refresh);
    };
  }, [siteId, enabled, path]);
  return state && state.site === siteId ? state.features : null;
}
