// Turns the BROWSER's own scroll restoration off, as early as possible.
//
// Imported first in main.jsx so it runs before any other module and long
// before React renders. With the default ("auto") the browser puts a page
// back where it was on reload, on a reopened or restored tab (Ctrl+Shift+T),
// and after a session restore, and it does so as soon as the page is tall
// enough. That used to land AFTER the app had already scrolled to the top,
// so pages opened in the middle. ScrollManager now owns scroll position:
// top on a fresh load and on in-app navigation, remembered position only for
// Back/Forward within the same page session.
export const disableBrowserScrollRestoration = () => {
  try {
    if (typeof window !== "undefined" && "scrollRestoration" in window.history) {
      window.history.scrollRestoration = "manual";
    }
  } catch {
    // history can be restricted (sandboxed frame); nothing to do.
  }
};

disableBrowserScrollRestoration();
