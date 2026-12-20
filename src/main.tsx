import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { ErrorBoundary } from './components/ErrorBoundary';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* どこかでエラーが起きても真っ白にしない（シートなど、タブの外の部分のため。#88） */}
    <ErrorBoundary root>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
