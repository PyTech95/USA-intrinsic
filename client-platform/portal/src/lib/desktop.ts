// The Windows (and macOS) desktop app shows this portal in its own window and adds a few
// abilities through `window.clientDesktop`. In a normal browser the object is missing and
// every function here quietly does nothing.
type Bridge = {
  platform?: string;
  version?: string;
  captureScreen?: () => Promise<string | null>;
  notify?: (title: string, body: string, path: string) => void;
  setBadge?: (count: number) => void;
  onNavigate?: (handler: (path: string) => void) => () => void;
};

const bridge = (): Bridge | undefined => (window as { clientDesktop?: Bridge }).clientDesktop;

export const inDesktopApp = () => !!bridge()?.captureScreen;

/** A picture of the person's screen, as a file ready to attach. Null when it could not be taken. */
export async function captureScreen(): Promise<File | null> {
  const data = await bridge()?.captureScreen?.();
  if (!data) return null;
  const blob = await (await fetch(data)).blob();
  return new File([blob], `screen-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.jpg`, { type: "image/jpeg" });
}

export const desktopNotify = (title: string, body = "", path = "/") => bridge()?.notify?.(title, body, path);
export const desktopBadge = (count: number) => bridge()?.setBadge?.(count);
export const onDesktopNavigate = (handler: (path: string) => void) => bridge()?.onNavigate?.(handler) ?? (() => {});
