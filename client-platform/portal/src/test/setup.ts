import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";

afterEach(() => { cleanup(); window.localStorage.clear(); window.sessionStorage.clear(); });

// Parts of the browser that jsdom does not have.
window.matchMedia ??= ((query: string) => ({ matches: false, media: query, onchange: null, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false })) as never;
class Observer { observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } }
globalThis.IntersectionObserver ??= Observer as never;
globalThis.ResizeObserver ??= Observer as never;
Element.prototype.scrollIntoView ??= () => {};
vi.stubGlobal("WebSocket", class { static OPEN = 1; readyState = 0; close() {} send() {} });
