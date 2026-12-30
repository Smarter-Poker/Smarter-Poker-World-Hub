// A persisted SWR entry may already be populated before React hydrates.
// Keep the server's public summary (or venue seed) for that first render.
// SWR still subscribes immediately and retains its own revalidation lifecycle.
export function detailSnapshot(mounted, response, seed) {
  return mounted ? response : { data: seed, isLoading: true, mutate: response.mutate };
}
