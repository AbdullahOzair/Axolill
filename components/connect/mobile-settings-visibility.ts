"use client";

import { useSyncExternalStore } from "react";
import { isAppleMobile } from "./settings-api";

const query = "(max-width: 767px)";
function subscribe(callback: () => void) {
  const media = window.matchMedia(query);
  media.addEventListener("change", callback);
  return () => media.removeEventListener("change", callback);
}
function read() {
  return window.matchMedia(query).matches || isAppleMobile() || /Android/i.test(navigator.userAgent);
}

export function useMobileSettingsVisibility() {
  return useSyncExternalStore<boolean | null>(subscribe, read, () => null);
}
