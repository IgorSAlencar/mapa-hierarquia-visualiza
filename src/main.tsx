import { createRoot } from 'react-dom/client'
import App from './App.tsx'
import { ensureMapboxRuntime } from '@/lib/mapboxRuntime'
import './index.css'

// Pré-aquece apenas os workers. O componente carrega o estilo escolhido.
ensureMapboxRuntime()

createRoot(document.getElementById("root")!).render(<App />);
