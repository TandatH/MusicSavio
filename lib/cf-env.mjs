// Default Node.js fallback (overridden by cf-env.workers.mjs in Vite/Cloudflare builds)
export function getCloudflareEnv() {
  return null;
}
