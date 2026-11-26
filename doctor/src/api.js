// Vite and Vercel route same-origin API requests to the backend by default.
const base = (import.meta.env.VITE_API_URL || '').trim().replace(/\/+$/, '');
export const apiUrl = path => base + path;
export async function apiFetch(path, options) {
  let response;
  try {
    response = await fetch(apiUrl(path), options);
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new Error('Could not reach the doctor portal server. Please try again.');
  }
  if (!response.headers.get('content-type')?.includes('application/json')) {
    throw new Error('The doctor portal server is unavailable. Please try again or contact support.');
  }
  return response;
}
