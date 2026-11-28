// Applies the saved (or OS) colour theme before React renders, so there is no light flash.
// Kept as an external file because the API's Content-Security-Policy blocks inline scripts.
(function () {
  try {
    var t = localStorage.getItem('shop.theme');
    if (t === 'dark' || (t !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches)) {
      document.documentElement.classList.add('dark');
    }
  } catch (e) {
    /* storage unavailable: keep light theme */
  }
})();
