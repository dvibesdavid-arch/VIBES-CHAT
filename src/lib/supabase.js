const createClient = window.supabase?.createClient;
const projectUrl = window.VIBE_CHAT_CONFIG?.supabaseUrl?.trim();
const publishableKey = window.VIBE_CHAT_CONFIG?.publishableKey?.trim();

function isValidProjectUrl(value) {
  try {
    const parsedUrl = new URL(value);
    return parsedUrl.protocol === "https:" || ["localhost", "127.0.0.1", "::1"].includes(parsedUrl.hostname);
  } catch {
    return false;
  }
}

export const supabaseConfigured = Boolean(
  createClient && projectUrl && publishableKey && isValidProjectUrl(projectUrl),
);

async function fetchWithTimeout(input, init = {}) {
  const controller = new AbortController();
  const originalSignal = init.signal || (input instanceof Request ? input.signal : undefined);
  const abortFromOriginal = () => controller.abort(originalSignal.reason);
  const timeoutId = window.setTimeout(() => {
    controller.abort(new DOMException("Supabase request timed out", "TimeoutError"));
  }, 15_000);

  if (originalSignal?.aborted) {
    abortFromOriginal();
  } else {
    originalSignal?.addEventListener("abort", abortFromOriginal, { once: true });
  }

  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    window.clearTimeout(timeoutId);
    originalSignal?.removeEventListener("abort", abortFromOriginal);
  }
}

export const supabase = supabaseConfigured
  ? createClient(projectUrl, publishableKey, {
      global: { fetch: fetchWithTimeout },
      auth: {
        autoRefreshToken: true,
        detectSessionInUrl: true,
        persistSession: true,
      },
    })
  : null;
