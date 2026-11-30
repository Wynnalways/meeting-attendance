// Shared API connection. No credentials or attendance records are stored here.
(() => {
  const originalFetch = window.fetch.bind(window);
  window.fetch = (input, init) => {
    if (typeof input === 'string' && input.startsWith('/api/')) {
      input = window.ATTENDANCE_API_ORIGIN + input;
    }
    return originalFetch(input, init);
  };
})();
