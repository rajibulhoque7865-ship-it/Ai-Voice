
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.tsx';

// Shim process.env for browser compatibility if not provided by the bundler
if (typeof (window as any).process === 'undefined') {
  (window as any).process = { env: {} };
}

console.log("AI Voice: System boot sequence initiated...");

const mountApp = () => {
  const rootElement = document.getElementById('root');
  if (!rootElement) {
    console.error("Critical: DOM root not found.");
    return;
  }

  try {
    const root = ReactDOM.createRoot(rootElement);
    root.render(
      <React.StrictMode>
        <App />
      </React.StrictMode>
    );
    console.log("AI Voice: System online.");
  } catch (err) {
    console.error("Critical: System failure during mount:", err);
    rootElement.innerHTML = `
      <div style="height: 100vh; display: flex; flex-direction: column; align-items: center; justify-content: center; background: #030712; color: #ef4444; font-family: monospace; padding: 2rem; text-align: center;">
        <h1 style="font-size: 1.25rem; border-bottom: 1px solid #ef4444; padding-bottom: 0.5rem; margin-bottom: 1rem;">BOOT_FAILURE</h1>
        <p style="color: #9ca3af; font-size: 0.875rem;">Quantum synchronization failed. Check console logs.</p>
        <div style="margin-top: 2rem; background: #111827; padding: 1rem; border-radius: 0.5rem; text-align: left; font-size: 0.75rem; overflow: auto; max-width: 100%;">
          ${err instanceof Error ? err.stack || err.message : String(err)}
        </div>
      </div>
    `;
  }
};

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', mountApp);
} else {
  mountApp();
}
