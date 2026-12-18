import '@fontsource-variable/bricolage-grotesque/wdth.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { App } from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Gate } from './Gate';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <BrowserRouter>
        <Gate>
          <App />
        </Gate>
      </BrowserRouter>
    </ErrorBoundary>
  </StrictMode>,
);
