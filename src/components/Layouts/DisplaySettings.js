"use client";
import { useEffect, useLayoutEffect } from "react";
import { sidebar, theme } from "@/hooks/browserSetting";

const useBrowserLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

// Each setting is a class on <body>; the look itself is in globals.css and Tailwind's dark: classes
const CLASSES = [[theme, "dark"], [sidebar, "sidebar-collapsed"]];

// Runs while the page is still loading, so it never appears in the wrong theme or width first
const BEFORE_PAINT = `try{${CLASSES.map(([setting, name]) =>
  `if(localStorage.getItem(${JSON.stringify(setting.key)})===${JSON.stringify(JSON.stringify(setting.on))})document.body.classList.add(${JSON.stringify(name)});`).join("")}}catch(e){}`;

// Puts the saved theme and sidebar width on every dashboard page. The sign-in and public pages are always light.
export default function DisplaySettings() {
  useBrowserLayoutEffect(() => {
    const stops = CLASSES.map(([setting, name]) => {
      const apply = () => document.body.classList.toggle(name, setting.read() === setting.on);
      apply();
      return setting.subscribe(apply);
    });
    return () => {
      stops.forEach((stop) => stop());
      CLASSES.forEach(([, name]) => document.body.classList.remove(name));
    };
  }, []);
  return <script dangerouslySetInnerHTML={{ __html: BEFORE_PAINT }} />;
}
