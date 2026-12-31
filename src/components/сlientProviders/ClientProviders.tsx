'use client';

import React from 'react';
import CatalogFreshnessListener from '@/shared/components/catalog/CatalogFreshnessListener';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ReactQueryDevtools } from '@tanstack/react-query-devtools';
import { ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
// import { FavoritesProvider } from '@/context/fav/favorites';
import { AuthProvider } from '@/context/auth/auth';
import { AuthModalProvider } from '@/context/authModalProvider/AuthModalContext';
import RouteListener from '../../app/route-listener';
import { NavProgressProvider } from '@/context/nav/nav-progress';

interface ClientProvidersProps {
  children: React.ReactNode;
}

const ClientProviders: React.FC<ClientProvidersProps> = ({ children }) => {
  const [queryClient] = React.useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { staleTime: 0, retry: 2 } },
      }),
  );
  return (
    <QueryClientProvider client={queryClient}>
      <CatalogFreshnessListener />
      <AuthProvider>
        <AuthModalProvider>
          <NavProgressProvider>
            <RouteListener />
            {children}
          </NavProgressProvider>
        </AuthModalProvider>
      </AuthProvider>
      <ReactQueryDevtools initialIsOpen={false} />
      <ToastContainer
        position="top-right"
        autoClose={5000}
        hideProgressBar={false}
        newestOnTop
        closeOnClick
        pauseOnHover
        draggable
        theme="light"
      />
    </QueryClientProvider>
  );
};

export default ClientProviders;
