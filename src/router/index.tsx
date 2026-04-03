import { lazy, Suspense } from 'react';
import { createBrowserRouter } from 'react-router-dom';

import { MainLayout } from '@/components/Layout';
import { LoadingSpinner } from '@/components/LoadingSpinner';

const DashboardPage = lazy(() =>
  import('@/features/dashboard').then((m) => ({ default: m.DashboardPage }))
);
const FundListPage = lazy(() =>
  import('@/features/fund').then((m) => ({ default: m.FundListPage }))
);
const FundDetailPage = lazy(() =>
  import('@/features/fund').then((m) => ({ default: m.FundDetailPage }))
);
const TransactionPage = lazy(() =>
  import('@/features/transaction').then((m) => ({ default: m.TransactionPage }))
);
const PositionPage = lazy(() =>
  import('@/features/position').then((m) => ({ default: m.PositionPage }))
);
const PositionFloatPage = lazy(() =>
  import('@/features/position').then((m) => ({ default: m.PositionFloatPage }))
);
const MarketPage = lazy(() => import('@/features/market').then((m) => ({ default: m.MarketPage })));
const EstimatePage = lazy(() =>
  import('@/features/estimate').then((m) => ({ default: m.EstimatePage }))
);
const WatchlistPage = lazy(() =>
  import('@/features/watchlist/WatchlistPage').then((m) => ({ default: m.WatchlistPage }))
);
const SettingsPage = lazy(() =>
  import('@/features/settings/SettingsPage').then((m) => ({ default: m.SettingsPage }))
);

function LazyWrapper({ children }: { children: React.ReactNode }) {
  return <Suspense fallback={<LoadingSpinner />}>{children}</Suspense>;
}

export const router = createBrowserRouter([
  {
    path: '/',
    element: <MainLayout />,
    children: [
      {
        index: true,
        element: (
          <LazyWrapper>
            <DashboardPage />
          </LazyWrapper>
        ),
      },
      {
        path: 'funds',
        element: (
          <LazyWrapper>
            <FundListPage />
          </LazyWrapper>
        ),
      },
      {
        path: 'funds/:code',
        element: (
          <LazyWrapper>
            <FundDetailPage />
          </LazyWrapper>
        ),
      },
      {
        path: 'transactions',
        element: (
          <LazyWrapper>
            <TransactionPage />
          </LazyWrapper>
        ),
      },
      {
        path: 'positions',
        element: (
          <LazyWrapper>
            <PositionPage />
          </LazyWrapper>
        ),
      },
      {
        path: 'watchlist',
        element: (
          <LazyWrapper>
            <WatchlistPage />
          </LazyWrapper>
        ),
      },
      {
        path: 'market',
        element: (
          <LazyWrapper>
            <MarketPage />
          </LazyWrapper>
        ),
      },
      {
        path: 'estimate',
        element: (
          <LazyWrapper>
            <EstimatePage />
          </LazyWrapper>
        ),
      },
      {
        path: 'settings',
        element: (
          <LazyWrapper>
            <SettingsPage />
          </LazyWrapper>
        ),
      },
    ],
  },
  {
    path: '/position-float',
    element: (
      <LazyWrapper>
        <PositionFloatPage />
      </LazyWrapper>
    ),
  },
]);
