// Shared by the server layout (no React imports here) and ./theme.ts.
export const THEME_KEY = "rap-theme";
export const MEMBER_KEY = "rap-member";

/** Runs inline in <head> before first paint; keep it dependency-free. */
export const THEME_BOOT_SCRIPT = `(function(){try{var d=document.documentElement;if(location.pathname!=="/")return;if(localStorage.getItem("${MEMBER_KEY}")!=="1")return;var t=localStorage.getItem("${THEME_KEY}")||"system";var k=t==="dark"||(t==="system"&&window.matchMedia&&matchMedia("(prefers-color-scheme: dark)").matches);d.dataset.theme=k?"dark":"light";d.style.colorScheme=k?"dark":"light";}catch(e){}})();`;
