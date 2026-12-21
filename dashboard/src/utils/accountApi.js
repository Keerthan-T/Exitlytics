// Keep the cookie on the same hostname as the dashboard, even though the ports differ.
const host = window.location.hostname === '127.0.0.1' ? '127.0.0.1' : 'localhost';
const endpoint = process.env.NODE_ENV === 'production' ? '/api/account/' : 'http://' + host + ':3002/api/account/';

export async function accountRequest(action, data, scope) {
  const headers = { 'X-Exitlytics': 'dashboard' };
  if (scope) headers['X-Exitlytics-Session'] = scope;
  if (data) headers['Content-Type'] = 'application/json';
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 25000);
  try {
    const response = await fetch(endpoint + action, {
      method: data ? 'POST' : 'GET', headers, credentials: 'include',
      signal: controller.signal, cache: 'no-store',
      body: data ? JSON.stringify(data) : undefined
    });
    if (!response.headers.get('content-type')?.includes('application/json')) {
      throw new Error('Account service unavailable. Check the server and try again.');
    }
    const result = await response.json();
    if (!response.ok) {
      const error = new Error(result.error || 'Account request failed. Please try again.');
      error.status = response.status;
      throw error;
    }
    return result;
  } catch (error) {
    if (error.name === 'AbortError') throw new Error('Request timed out. Reload to check the saved state.');
    if (error instanceof TypeError) throw new Error('Cannot reach accounts. Check your connection and retry.');
    throw error;
  } finally { clearTimeout(timeout); }
}
