// Diagnostic logging is off unless VANTA_DIAG=1. Render's free plan keeps only
// minutes of history, so verbose diagnostics hide the evidence we need later.
const enabled = process.env.VANTA_DIAG === '1';

export const diagLog = (...args) => {
  if (enabled) console.log(...args);
};

export const diagError = (...args) => {
  if (enabled) console.error(...args);
};
