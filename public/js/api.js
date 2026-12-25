// Every request to our server goes through here.

export class ApiError extends Error {
  constructor(status, { error, message, field } = {}) {
    super(message ?? 'The server gave an answer this page does not understand.');
    this.status = status;
    this.code = error;
    this.field = field;
  }
}

export async function api(method, url, { token, body } = {}) {
  let response;
  try {
    response = await fetch(url, {
      method,
      headers: {
        ...(method !== 'GET' && { 'Content-Type': 'application/json' }),
        ...(token && { Authorization: `Bearer ${token}` }),
      },
      body: method === 'GET' ? undefined : JSON.stringify(body ?? {}),
    });
  } catch {
    throw new ApiError(0, { error: 'offline', message: 'The server does not answer. Check your connection, then try again.' });
  }
  // fetch does not treat 404 or 500 as an error, so we check it ourselves.
  const data = await response.json().catch(() => undefined);
  if (!response.ok) throw new ApiError(response.status, data);
  return data;
}

// The run is remembered in this browser, separately for each trial.
const key = (slug) => `run:${slug}`;
export const savedRun = {
  read(slug) {
    try {
      return JSON.parse(localStorage.getItem(key(slug)));
    } catch {
      return null;
    }
  },
  write: (slug, { token, nickname }) => localStorage.setItem(key(slug), JSON.stringify({ token, nickname })),
  forget: (slug) => localStorage.removeItem(key(slug)),
};

// trial.html?t=cart-js
export const slugFromAddress = () => new URLSearchParams(location.search).get('t') ?? 'cart-js';
