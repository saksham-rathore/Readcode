import { useSyncExternalStore } from "react";

declare global {
  interface Window {
    readcodeDesktop?: { openNotch: (project?: string, thread?: string) => Promise<boolean> };
  }
}

const subscribe = () => () => {};
const getDesktopBridge = () => window.readcodeDesktop;
const getServerSnapshot = () => undefined;

export function useReadcodeDesktop() {
  return useSyncExternalStore(subscribe, getDesktopBridge, getServerSnapshot);
}
