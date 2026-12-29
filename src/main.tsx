import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { handleGoogleRedirect } from './lib/googleAuth';
import App from './App';
import './index.css';

handleGoogleRedirect();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
