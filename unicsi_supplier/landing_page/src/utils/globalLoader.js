export const GLOBAL_APP_LOADER_EVENT = "global-app-loader:change";

const counts = {
  route: 0,
  api: 0,
};

const clamp = (value) => (value > 0 ? value : 0);

const getSnapshot = () => {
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
    new CustomEvent(GLOBAL_APP_LOADER_EVENT, {
      detail: getSnapshot(),
    }),
  );
};

export const beginGlobalLoad = (source) => {
  if (!Object.prototype.hasOwnProperty.call(counts, source)) return;
  counts[source] = clamp(counts[source]) + 1;
  emit();
};

export const endGlobalLoad = (source) => {
  if (!Object.prototype.hasOwnProperty.call(counts, source)) return;
  counts[source] = clamp(counts[source] - 1);
  emit();
};

export const subscribeGlobalLoader = (listener) => {
  if (typeof window === "undefined") {
    return () => undefined;
  }

  const handler = (event) => {
    listener(event?.detail || getSnapshot());
  };

  window.addEventListener(GLOBAL_APP_LOADER_EVENT, handler);
  listener(getSnapshot());

  return () => {
    window.removeEventListener(GLOBAL_APP_LOADER_EVENT, handler);
  };
};
