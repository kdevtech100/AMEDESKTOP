// ── TOKEN ──
export const saveToken = async (token: string) => {
  localStorage.setItem("token", token);
};

export const getToken = async () => {
  return localStorage.getItem("token");
};

export const clearToken = async () => {
  localStorage.removeItem("token");
};

// ── USER (store logged-in user info after login) ──
export const saveUser = async (user: object) => {
  localStorage.setItem("user", JSON.stringify(user));
};

export const getUser = async () => {
  const raw = localStorage.getItem("user");
  return raw ? JSON.parse(raw) : null;
};

export const clearUser = async () => {
  localStorage.removeItem("user");
};

// ── CLEAR ALL (use on logout) ──
export const clearSession = async () => {
  await clearToken();
  await clearUser();
};