import { QueryCache, QueryClient, MutationCache } from "@tanstack/react-query";

import { handlePossibleStepUp } from "./lib/session-step-up";
import { isDenial } from "./lib/server-errors";
import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";

export const getRouter = () => {
  // Perf: sensible defaults so heavy lists don't refetch on window focus,
  // and reference data stays cached across route changes.
  // A privileged session that moved networks is refused with a step-up demand;
  // surfacing it once here means every screen gets the TOTP prompt for free.
  const queryCache = new QueryCache({ onError: (error) => handlePossibleStepUp(error) });
  const mutationCache = new MutationCache({ onError: (error) => handlePossibleStepUp(error) });

  const queryClient = new QueryClient({
    queryCache,
    mutationCache,
    defaultOptions: {
      queries: {
        staleTime: 60 * 1000, // 1 minute default
        gcTime: 10 * 60 * 1000, // 10 minutes
        refetchOnWindowFocus: false,
        refetchOnReconnect: "always",
        retry: (failureCount, error) => !isDenial(error) && failureCount < 1,
        // A refused read must never render as "no records": escalate denials to
        // the route error boundary, which names the refusal and its reference.
        // Everything else keeps its local empty/error handling.
        throwOnError: (error: unknown) => isDenial(error),
      },
      mutations: { retry: 0 },
    },
  });

  const router = createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    // Perf: fetch the next page's code as soon as a link is hovered or focused
    // (keyboard users get the same head start), so the click itself is instant.
    // The short delay keeps a mouse sweeping across the menu from fetching
    // every page. Data freshness stays with React Query.
    defaultPreload: "intent",
    defaultPreloadDelay: 80,
    defaultPreloadStaleTime: 0,
  });

  return router;
};
