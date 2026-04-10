import { Breadcrumbs, Tooltip } from '@heroui/react';
import { useQueryClient } from '@tanstack/react-query';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { useState, useEffect } from 'react';
import { useLocation, Link, useNavigate } from 'react-router-dom';

import { useAppStore } from '@/stores/app';

const routeLabels: Record<string, string> = {
  '/': '总览',
  '/funds': '基金',
  '/transactions': '交易',
  '/positions': '持仓',
  '/watchlist': '关注',
  '/market': '市场',
  '/estimate': '分析',
  '/settings': '设置',
};

export function Header() {
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { toggleSidebar, sidebarCollapsed, toggleMobileMenu } = useAppStore();
  const [isMaximized, setIsMaximized] = useState(false);

  // 检查窗口最大化状态
  useEffect(() => {
    const checkMaximized = async () => {
      try {
        const maximized = await getCurrentWindow().isMaximized();
        setIsMaximized(maximized);
      } catch {
        console.error('Failed to check maximized state');
      }
    };
    checkMaximized();

    // 监听窗口大小变化
    const unlisten = getCurrentWindow().onResized(() => {
      checkMaximized();
    });

    return () => {
      unlisten.then((fn) => fn());
    };
  }, []);

  const pathSegments = location.pathname.split('/').filter(Boolean);

  const breadcrumbs = [{ label: '首页', path: '/' }];

  let currentPath = '';
  for (const segment of pathSegments) {
    currentPath += `/${segment}`;
    if (routeLabels[currentPath]) {
      breadcrumbs.push({
        label: routeLabels[currentPath],
        path: currentPath,
      });
    }
  }

  const handleRefresh = () => {
    queryClient.invalidateQueries();
  };

  const handleGoToSettings = () => {
    navigate('/settings');
  };

  const handleMinimize = () => {
    getCurrentWindow().minimize();
  };

  const handleMaximize = () => {
    getCurrentWindow().toggleMaximize();
  };

  const handleClose = () => {
    getCurrentWindow().close();
  };

  return (
    <header className="flex h-12 items-center border-b border-default/50 bg-content1/80 backdrop-blur-sm">
      {/* 左侧 Logo 和导航按钮 */}
      <div className="flex items-center gap-2 pl-3">
        {/* 移动端菜单按钮 */}
        <button
          className="rounded p-1.5 text-default-500 hover:bg-default-100 md:hidden"
          onClick={toggleMobileMenu}
          aria-label="Toggle menu"
        >
          <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M4 6h16M4 12h16M4 18h16"
            />
          </svg>
        </button>

        {/* 桌面端侧边栏折叠按钮 */}
        <Tooltip delay={0}>
          <Tooltip.Trigger>
            <button
              className="hidden rounded p-1.5 text-default-500 hover:bg-default-100 md:flex"
              onClick={toggleSidebar}
              aria-label="Toggle sidebar"
            >
              <svg
                className={`h-5 w-5 transition-transform duration-300 ${sidebarCollapsed ? '' : 'rotate-180'}`}
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M13 5l7 7-7 7M5 5l7 7-7 7"
                />
              </svg>
            </button>
          </Tooltip.Trigger>
          <Tooltip.Content>
            <p>{sidebarCollapsed ? '展开侧边栏' : '收起侧边栏'}</p>
          </Tooltip.Content>
        </Tooltip>
      </div>

      {/* 中间拖拽区域 + 面包屑 */}
      <div className="flex flex-1 items-center" data-tauri-drag-region>
        <Breadcrumbs className="hidden sm:flex">
          {breadcrumbs.map((crumb, index) => {
            const isLast = index === breadcrumbs.length - 1;
            return isLast ? (
              <Breadcrumbs.Item key={crumb.path} className="text-sm font-medium">
                {crumb.label}
              </Breadcrumbs.Item>
            ) : (
              <Breadcrumbs.Item key={crumb.path}>
                <Link to={crumb.path} className="text-sm text-default-500 hover:text-foreground">
                  {crumb.label}
                </Link>
              </Breadcrumbs.Item>
            );
          })}
        </Breadcrumbs>
      </div>

      {/* 右侧按钮组 */}
      <div className="flex items-center">
        {/* 功能按钮 */}
        <div className="flex items-center gap-1 px-2">
          <Tooltip delay={0}>
            <Tooltip.Trigger>
              <button
                className="rounded p-1.5 text-default-500 hover:bg-default-100 hover:text-foreground"
                onClick={handleRefresh}
                aria-label="Refresh"
              >
                <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
                  />
                </svg>
              </button>
            </Tooltip.Trigger>
            <Tooltip.Content>
              <p>刷新数据</p>
            </Tooltip.Content>
          </Tooltip>
          <Tooltip delay={0}>
            <Tooltip.Trigger>
              <button
                className="rounded p-1.5 text-default-500 hover:bg-default-100 hover:text-foreground"
                onClick={handleGoToSettings}
                aria-label="Settings"
              >
                <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"
                  />
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
                  />
                </svg>
              </button>
            </Tooltip.Trigger>
            <Tooltip.Content>
              <p>设置</p>
            </Tooltip.Content>
          </Tooltip>
        </div>

        {/* 分隔线 */}
        <div className="h-6 w-px bg-default/30" />

        {/* 窗口控制按钮 */}
        <div className="flex items-center">
          {/* 最小化 */}
          <button
            className="flex h-12 w-12 items-center justify-center text-default-500 hover:bg-default-100 hover:text-foreground"
            onClick={handleMinimize}
            aria-label="Minimize"
          >
            <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 12H4" />
            </svg>
          </button>

          {/* 最大化/还原 */}
          <button
            className="flex h-12 w-12 items-center justify-center text-default-500 hover:bg-default-100 hover:text-foreground"
            onClick={handleMaximize}
            aria-label={isMaximized ? 'Restore' : 'Maximize'}
          >
            {isMaximized ? (
              /* 还原图标 - 两个重叠的矩形 */
              <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <rect x="8" y="8" width="12" height="12" rx="1" strokeWidth={2} />
                <path d="M8 16H6a1 1 0 01-1-1V6a1 1 0 011-1h9a1 1 0 011 1v2" strokeWidth={2} />
              </svg>
            ) : (
              /* 最大化图标 - 空心矩形 */
              <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <rect x="4" y="4" width="16" height="16" rx="1" strokeWidth={2} />
              </svg>
            )}
          </button>

          {/* 关闭 */}
          <button
            className="flex h-12 w-12 items-center justify-center text-default-500 hover:bg-destructive hover:text-destructive-foreground"
            onClick={handleClose}
            aria-label="Close"
          >
            <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M6 18L18 6M6 6l12 12"
              />
            </svg>
          </button>
        </div>
      </div>
    </header>
  );
}
