"use client";
import { useSyncExternalStore } from "react";

/**
 * A choice between two values kept in this browser only (the theme, the collapsed sidebar).
 * `on` is the saved value that isn't the default; anything else, or storage that can't be read, means `off`.
 * Everything that reads the setting follows the saved value, in this tab and others, so it can't disagree.
 */
export function browserSetting(key, { on, off }) {
  const event = `setting:${key}`;
  const read = () => {
    try {
      return window.localStorage.getItem(key) === JSON.stringify(on) ? on : off;
    } catch {
      return off;
    }
  };
  // Calls back when the setting changes; returns the unsubscribe function
  const subscribe = (callback) => {
    const otherTab = (e) => { if (e.key === key || e.key === null) callback(); };
    window.addEventListener(event, callback);
    window.addEventListener("storage", otherTab);
    return () => {
      window.removeEventListener(event, callback);
      window.removeEventListener("storage", otherTab);
    };
  };
  const write = (value) => {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch (error) {
      console.error(`The setting "${key}" could not be saved:`, error);
    }
    window.dispatchEvent(new Event(event));
  };
  const useSetting = () => [useSyncExternalStore(subscribe, read, () => off), write];
  return { key, on, read, subscribe, useSetting };
}

export const theme = browserSetting("color-theme", { on: "dark", off: "light" });
export const sidebar = browserSetting("sidebar", { on: "collapsed", off: "open" });
