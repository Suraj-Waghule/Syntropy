import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'react-hot-toast';
import { SettingsProvider } from './context/SettingsContext';
import { Layout } from './components/Layout';
import { SchemasPage } from './pages/SchemasPage';
import { UploadPage }  from './pages/UploadPage';
import { RecordsPage } from './pages/RecordsPage';

const qc = new QueryClient({
  defaultOptions: { queries: { staleTime: 10_000, retry: 1 } },
});

export default function App() {
  return (
    <QueryClientProvider client={qc}>
      <SettingsProvider>
        <BrowserRouter>
          <Routes>
            <Route element={<Layout />}>
              <Route index element={<Navigate to="/schemas" replace />} />
              <Route path="schemas" element={<SchemasPage />} />
              <Route path="upload"  element={<UploadPage />} />
              <Route path="records" element={<RecordsPage />} />
            </Route>
          </Routes>
        </BrowserRouter>
        <Toaster
          position="bottom-right"
          toastOptions={{
            style: { fontSize: '13px' },
            success: { iconTheme: { primary: '#6366f1', secondary: '#fff' } },
          }}
        />
      </SettingsProvider>
    </QueryClientProvider>
  );
}
