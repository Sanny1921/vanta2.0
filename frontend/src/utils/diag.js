// Diagnostic logging is off unless VITE_VANTA_DIAG=1 at build time.
// Render's free plan keeps only minutes of log history, so chatty diagnostics
// push the real evidence out of the window. Keep the calls, gate the noise.
const enabled =
  typeof import.meta !== 'undefined' &&
  import.meta.env &&
  import.meta.env.VITE_VANTA_DIAG === '1';

export const diagLog = (...args) => {
  if (enabled) console.log(...args);
};

export const diagError = (...args) => {
  if (enabled) console.error(...args);
};
