// Small script that runs in <head>, before React. Kept out of "use client" files: the server needs the text itself.

/** Dark is the default (app/layout.tsx); this applies a saved light theme before the first paint, so the page never flashes the wrong one. The phone's status bar follows. */
const theme = `try{if(localStorage.getItem("theme")==="light"){delete document.documentElement.dataset.theme;addEventListener("DOMContentLoaded",function(){var m=document.querySelector('meta[name="theme-color"]');if(m)m.content=getComputedStyle(document.documentElement).getPropertyValue("--k-surface").trim()})}}catch(e){}`;

/** The browser may offer "Install app" before React has started: keep the offer for the button (app/pwa.tsx). */
const install = `addEventListener("beforeinstallprompt",function(e){e.preventDefault();window.kavachInstall=e;dispatchEvent(new Event("kavach-install"))});addEventListener("appinstalled",function(){window.kavachInstall=null;dispatchEvent(new Event("kavach-install"))})`;

export const headScript = `${theme};${install}`;
