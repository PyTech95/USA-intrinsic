// Invisible spam protection for the public forms (see backend/inquiry_guard.py). Nothing here
// is shown to visitors. A signed token is fetched the first time someone uses a form, and it is
// sent with the submission together with the value of a hidden field that people never fill.
import axios from "axios";

export const TRAP_FIELD = "subject_line";
const GUARDED = /\/(inquiries|applications|brief-download)$/;
const REFRESH_AFTER = 6 * 60 * 60 * 1000;

let current = null;   // { token, readyAt, fetchedAt }
let pending = null;

const fetchToken = () => {
  if (!pending) {
    pending = axios.get(`${process.env.REACT_APP_BACKEND_URL}/api/inquiries/form-token`, { timeout: 4000 })
      .then(({ data }) => { current = { token: data.token, readyAt: Date.now() + (data.wait_ms || 2000) + 200, fetchedAt: Date.now() }; })
      .catch(() => { current = null; })
      .finally(() => { pending = null; });
  }
  return pending;
};

const stale = () => !current || Date.now() - current.fetchedAt > REFRESH_AFTER;

// Called when a visitor first touches a form, so the token is ready long before they finish.
export const prepareFormToken = () => { if (stale()) fetchToken(); };

const guardFields = async () => {
  if (pending) await pending;
  if (stale()) await fetchToken();
  const fields = {};
  if (current) {
    const wait = current.readyAt - Date.now();
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
    fields.form_token = current.token;
  }
  const trap = Array.from(document.querySelectorAll(`input[name="${TRAP_FIELD}"]`)).map((el) => el.value).find(Boolean);
  if (trap) fields[TRAP_FIELD] = trap;
  return fields;
};

// Adds the token and the hidden field to form submissions made through this axios instance.
export const attachFormGuard = (instance) => instance.interceptors.request.use(async (config) => {
  if ((config.method || "").toLowerCase() !== "post" || !GUARDED.test(config.url || "")) return config;
  try {
    const fields = await guardFields();
    if (typeof FormData !== "undefined" && config.data instanceof FormData) Object.entries(fields).forEach(([key, value]) => config.data.set(key, value));
    else if (config.data && typeof config.data === "object") config.data = { ...config.data, ...fields };
  } catch { /* A problem here never blocks a real submission. */ }
  return config;
});
