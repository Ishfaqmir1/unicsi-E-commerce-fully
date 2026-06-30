export const GLOBAL_APP_LOADER_EVENT = "global-app-loader:change";

type LoaderSource = "route" | "api";

export type GlobalLoaderState = {
  routePending: number;
  apiPending: number;
  totalPending: number;
  active: boolean;
};

const counts: Record<LoaderSource, number> = {
  route: 0,
  api: 0,
};

const clamp = (value: number) => (value > 0 ? value : 0);

const snapshot = (): GlobalLoaderState => {
  const routePending = clamp(counts.route);
  const apiPending = clamp(counts.api);
  const totalPending = routePending + apiPending;

  return {
    routePending,
    apiPending,
    totalPending,
    active: totalPending > 0,
  };
};

const emit = () => {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<GlobalLoaderState>(GLOBAL_APP_LOADER_EVENT, {
      detail: snapshot(),
    }),
  );
};

export const beginGlobalLoad = (source: LoaderSource) => {
  counts[source] = clamp(counts[source]) + 1;
  emit();
};

export const endGlobalLoad = (source: LoaderSource) => {
  counts[source] = clamp(counts[source] - 1);
  emit();
};

export const getGlobalLoaderState = (): GlobalLoaderState => snapshot();

export const subscribeGlobalLoader = (
  listener: (state: GlobalLoaderState) => void,
) => {
  if (typeof window === "undefined") {
    return () => undefined;
  }

  const handler = (event: Event) => {
    const customEvent = event as CustomEvent<GlobalLoaderState>;
    listener(customEvent.detail ?? snapshot());
  };

  window.addEventListener(GLOBAL_APP_LOADER_EVENT, handler);
  listener(snapshot());

  return () => {
    window.removeEventListener(GLOBAL_APP_LOADER_EVENT, handler);
  };
};
