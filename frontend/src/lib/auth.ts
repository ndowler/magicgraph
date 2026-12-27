import { api } from "./api";

const TOKEN_KEY = "tutor_token";

export interface User {
  id: number;
  email: string;
}

export function getToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string) {
  localStorage.setItem(TOKEN_KEY, token);
}

export function clearToken() {
  localStorage.removeItem(TOKEN_KEY);
}

export function isLoggedIn(): boolean {
  return getToken() !== null;
}

export async function login(email: string, password: string): Promise<User> {
  const data = await api.post<{ access_token: string }>("/auth/login", {
    email,
    password,
  });
  setToken(data.access_token);
  return fetchMe();
}

export async function register(
  email: string,
  password: string,
): Promise<User> {
  const data = await api.post<{ access_token: string }>("/auth/register", {
    email,
    password,
  });
  setToken(data.access_token);
  return fetchMe();
}

export async function fetchMe(): Promise<User> {
  return api.get<User>("/auth/me");
}

export function logout() {
  clearToken();
}
