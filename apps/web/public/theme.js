// Apply before styles/React load so the first paint uses the chosen theme.
(() => {
  let preference;
  try { preference = localStorage.getItem('talvy-theme'); } catch { /* Storage may be blocked. */ }
  const theme = preference === 'light' || preference === 'dark'
    ? preference : (window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
})();
