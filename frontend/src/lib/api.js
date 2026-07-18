import axios from "axios";

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
export const API = `${BACKEND_URL}/api`;

export const api = axios.create({ baseURL: API });

api.interceptors.request.use((cfg) => {
  const t = localStorage.getItem("continuum_token");
  if (t) cfg.headers.Authorization = `Bearer ${t}`;
  return cfg;
});

export const saveAuth = (token, user) => {
  localStorage.setItem("continuum_token", token);
  localStorage.setItem("continuum_user", JSON.stringify(user));
};
export const clearAuth = () => {
  localStorage.removeItem("continuum_token");
  localStorage.removeItem("continuum_user");
};
export const getUser = () => {
  try { return JSON.parse(localStorage.getItem("continuum_user") || "null"); }
  catch { return null; }
};
