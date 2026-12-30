// Use the local dev proxy or the deployment's own origin unless explicitly configured.
export const api = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '') + '/api';
