// Vercel and Vite proxy /api. A production build hosted elsewhere can use a separate API origin.
const onVercel = window.location.hostname === 'admin.getmedconnects.com'
  || window.location.hostname.endsWith('.vercel.app');
const base = onVercel ? '' : (import.meta.env.VITE_API_URL || '').trim().replace(/\/+$/, '');
export const apiUrl = path => base + path;
export async function apiFetch(path, options) {
  const response = await fetch(apiUrl(path), options);
  if (!response.headers.get('content-type')?.includes('application/json')) {
    throw new Error('The API returned an unexpected response. Please try again or contact support.');
  }
  return response;
}
