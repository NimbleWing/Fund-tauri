import { Slider, Label, Switch, Select, ListBox, Button, Spinner } from '@heroui/react';
import { emit } from '@tauri-apps/api/event';
import { useEffect, useState, useRef, useCallback } from 'react';

import { settingsApi, type BackgroundStyle, type NonTradingDay } from '@/api';
import { authApi } from '@/api/auth';
import { LoadingSpinner } from '@/components/ui';
import { useAppVersion } from '@/hooks/useAppVersion';
import { useAuthStore } from '@/stores/auth';
import { useUpdaterStore } from '@/stores/updater';
import { showSuccess, showError } from '@/utils/toast';

export function SettingsPage() {
  const [loading, setLoading] = useState(true);
  const { authEnabled, checkAuth } = useAuthStore();
  const { checkUpdates } = useUpdaterStore();
  const { version: appVersion } = useAppVersion();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');
  const [opacity, setOpacity] = useState(1.0);
  const [alwaysOnTop, setAlwaysOnTop] = useState(false);
  const [backgroundStyle, setBackgroundStyle] = useState<BackgroundStyle>('glass');
  const [positionShortcut, setPositionShortcut] = useState('Alt+P');
  const [isRecording, setIsRecording] = useState(false);
  const [selfCheckLoading, setSelfCheckLoading] = useState(false);
  const shortcutInputRef = useRef<HTMLInputElement>(null);

  // Non-trading days state
  const selectedYear = new Date().getFullYear();
  const [nonTradingDays, setNonTradingDays] = useState<NonTradingDay[]>([]);
  const [newDateStart, setNewDateStart] = useState('');
  const [newDateEnd, setNewDateEnd] = useState('');
  const [newDescription, setNewDescription] = useState('');

  useEffect(() => {
    const fetchSettings = async () => {
      try {
        const data = await settingsApi.getSettings();
        setOpacity(data.float_opacity);
        setAlwaysOnTop(data.float_always_on_top);
        setBackgroundStyle(data.float_background_style);
        setPositionShortcut(data.position_shortcut);
      } catch (error) {
        console.error('Failed to fetch settings:', error);
        showError('加载设置失败');
      } finally {
        setLoading(false);
      }
    };

    fetchSettings();
  }, []);

  const handleOpacityChange = async (value: number | number[]) => {
    const opacityValue = typeof value === 'number' ? value : value[0];
    setOpacity(opacityValue);
    await settingsApi.setSetting('float_opacity', opacityValue.toString());
    await emit('settings-changed', { opacity: opacityValue });
  };

  const handleAlwaysOnTopChange = async (checked: boolean) => {
    setAlwaysOnTop(checked);
    await settingsApi.setSetting('float_always_on_top', checked.toString());
    await emit('settings-changed', { alwaysOnTop: checked });
  };

  const handleBackgroundStyleChange = async (key: string) => {
    const style = key as BackgroundStyle;
    setBackgroundStyle(style);
    await settingsApi.setSetting('float_background_style', style);
    await emit('settings-changed', { backgroundStyle: style });
  };

  const handleShortcutKeyDown = (e: React.KeyboardEvent) => {
    e.preventDefault();

    if (e.key === 'Escape') {
      setIsRecording(false);
      return;
    }

    if (e.key === 'Backspace' || e.key === 'Delete') {
      setPositionShortcut('');
      return;
    }

    const parts: string[] = [];

    if (e.ctrlKey || e.metaKey) parts.push('Ctrl');
    if (e.altKey) parts.push('Alt');
    if (e.shiftKey) parts.push('Shift');

    // 获取主键
    let mainKey = e.key.toUpperCase();
    if (mainKey.length === 1 && /[A-Z0-9]/.test(mainKey)) {
      parts.push(mainKey);
    } else if (/^F\d+$/.test(mainKey)) {
      parts.push(mainKey);
    } else if (e.code.startsWith('Key') || e.code.startsWith('Digit')) {
      parts.push(e.code.replace(/^(Key|Digit)/, ''));
    } else {
      return; // 不支持的按键
    }

    if (parts.length > 0) {
      setPositionShortcut(parts.join('+'));
    }
  };

  const handleShortcutSave = async () => {
    if (!positionShortcut) return;

    try {
      await settingsApi.updatePositionShortcut(positionShortcut);
      setIsRecording(false);
    } catch (error) {
      console.error('Failed to update shortcut:', error);
      showError('保存快捷键失败');
    }
  };

  const handleSelfCheck = async () => {
    setSelfCheckLoading(true);
    try {
      const result = await settingsApi.triggerSelfCheck();
      if (result.message) {
        showError(`数据自检完成：${result.message}`);
      } else {
        showSuccess(
          `数据自检完成：关注列表同步 ${result.watchlist_synced} 条，净值历史同步 ${result.nav_history_synced} 条，估算净值同步 ${result.estimate_nav_synced} 条`
        );
      }
    } catch (error) {
      console.error('Failed to trigger self check:', error);
      showError('数据自检失败，请稍后重试');
    } finally {
      setSelfCheckLoading(false);
    }
  };

  const fetchNonTradingDays = useCallback(async () => {
    try {
      const days = await settingsApi.getNonTradingDays(selectedYear);
      setNonTradingDays(days);
    } catch (error) {
      console.error('Failed to fetch non-trading days:', error);
      showError('加载休市日期失败');
    }
  }, [selectedYear]);

  const handleAddNonTradingDay = async () => {
    if (!newDateStart) {
      showError('请选择开始日期');
      return;
    }
    try {
      const dates: string[] = [];
      const start = new Date(newDateStart);
      const end = newDateEnd ? new Date(newDateEnd) : start;

      const current = new Date(start);
      while (current <= end) {
        const year = current.getFullYear();
        if (year === selectedYear) {
          const dateStr = current.toISOString().split('T')[0];
          dates.push(dateStr);
        }
        current.setDate(current.getDate() + 1);
      }

      if (dates.length === 0) {
        showError('请选择有效日期');
        return;
      }

      await settingsApi.addNonTradingDays(dates, newDescription || '手动设置');
      showSuccess(`已添加 ${dates.length} 个休市日期`);
      setNewDateStart('');
      setNewDateEnd('');
      setNewDescription('');
      fetchNonTradingDays();
    } catch (error) {
      console.error('Failed to add non-trading days:', error);
      showError('添加失败，请稍后重试');
    }
  };

  const handleRemoveNonTradingDay = async (date: string) => {
    try {
      await settingsApi.removeNonTradingDays(date);
      showSuccess('休市日期已删除');
      fetchNonTradingDays();
    } catch (error) {
      console.error('Failed to remove non-trading day:', error);
      showError('删除失败，请稍后重试');
    }
  };

  useEffect(() => {
    fetchNonTradingDays();
  }, [fetchNonTradingDays]);

  const backgroundStyleLabels: Record<BackgroundStyle, string> = {
    transparent: '完全透明',
    glass: '毛玻璃效果',
    solid: '不透明',
  };

  if (loading) {
    return <LoadingSpinner />;
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">设置</h1>

      <div className="rounded-lg border border-default bg-content1 p-4 sm:p-6">
        <h2 className="mb-4 text-lg font-semibold">持仓浮动窗口</h2>

        <div className="space-y-6">
          {/* 背景样式设置 */}
          <Select
            selectedKey={backgroundStyle}
            onSelectionChange={(key) => handleBackgroundStyleChange(String(key))}
            className="w-full sm:w-64"
          >
            <Label>窗口背景样式</Label>
            <Select.Trigger>
              <Select.Value>{backgroundStyleLabels[backgroundStyle]}</Select.Value>
              <Select.Indicator />
            </Select.Trigger>
            <Select.Popover>
              <ListBox>
                <ListBox.Item id="transparent">完全透明</ListBox.Item>
                <ListBox.Item id="glass">毛玻璃效果</ListBox.Item>
                <ListBox.Item id="solid">不透明</ListBox.Item>
              </ListBox>
            </Select.Popover>
          </Select>
          <p className="text-xs text-default-500">
            {backgroundStyle === 'transparent' && '窗口完全透明，只显示卡片内容'}
            {backgroundStyle === 'glass' && '半透明背景，模糊显示桌面内容'}
            {backgroundStyle === 'solid' && '完全不透明的深色背景'}
          </p>

          {/* 透明度设置 */}
          <Slider
            value={opacity}
            onChange={handleOpacityChange}
            minValue={0.3}
            maxValue={1}
            step={0.1}
            formatOptions={{ style: 'percent' }}
          >
            <Label>窗口透明度</Label>
            <Slider.Output />
            <Slider.Track>
              <Slider.Fill />
              <Slider.Thumb />
            </Slider.Track>
          </Slider>

          {/* 置顶设置 */}
          <Switch isSelected={alwaysOnTop} onChange={handleAlwaysOnTopChange}>
            <Switch.Control>
              <Switch.Thumb />
            </Switch.Control>
            <Label>窗口置顶</Label>
          </Switch>
          <p className="text-xs text-default-500">开启后持仓窗口将始终显示在其他窗口上方</p>

          {/* 快捷键设置 */}
          <div>
            <label className="mb-2 block text-sm font-medium text-default-700">
              打开持仓窗口快捷键
            </label>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <input
                ref={shortcutInputRef}
                type="text"
                value={positionShortcut}
                readOnly
                placeholder="点击设置快捷键"
                onFocus={() => setIsRecording(true)}
                onBlur={() => {
                  if (isRecording) {
                    handleShortcutSave();
                  }
                }}
                onKeyDown={handleShortcutKeyDown}
                className={`flex-1 rounded-lg border px-3 py-2 text-sm ${
                  isRecording ? 'border-primary bg-primary/10' : 'border-default bg-content2'
                }`}
              />
              {isRecording ? (
                <button
                  onClick={handleShortcutSave}
                  className="rounded-lg bg-primary px-4 py-2 text-sm text-white hover:bg-primary/90"
                >
                  保存
                </button>
              ) : (
                <button
                  onClick={() => {
                    setIsRecording(true);
                    shortcutInputRef.current?.focus();
                  }}
                  className="rounded-lg border border-default px-4 py-2 text-sm hover:bg-default-100"
                >
                  修改
                </button>
              )}
            </div>
            <p className="mt-2 text-xs text-default-500">
              {isRecording
                ? '按下快捷键组合，按 Esc 取消，按 Backspace 清除'
                : '点击输入框或修改按钮开始录制快捷键'}
            </p>
          </div>
        </div>
      </div>

      {/* 非周末休市日期设置 */}
      <div className="rounded-lg border border-default bg-content1 p-4 sm:p-6">
        <h2 className="mb-4 text-lg font-semibold">休市日期设置</h2>
        <div className="space-y-4">
          <p className="text-sm text-default-600">
            设置非周末的休市日期（如法定节假日）。这些日期将被视为非交易日。当前显示 {selectedYear}{' '}
            年。
          </p>

          {/* 添加新日期 */}
          <div className="flex flex-wrap items-end gap-2">
            <div>
              <Label>开始日期</Label>
              <input
                type="date"
                value={newDateStart}
                onChange={(e) => setNewDateStart(e.target.value)}
                className="rounded-lg border border-default bg-content2 px-3 py-2"
              />
            </div>
            <div>
              <Label>结束日期（可选）</Label>
              <input
                type="date"
                value={newDateEnd}
                onChange={(e) => setNewDateEnd(e.target.value)}
                className="rounded-lg border border-default bg-content2 px-3 py-2"
              />
            </div>
            <div>
              <Label>说明（可选）</Label>
              <input
                type="text"
                placeholder="如：春节、国庆"
                value={newDescription}
                onChange={(e) => setNewDescription(e.target.value)}
                className="rounded-lg border border-default bg-content2 px-3 py-2"
              />
            </div>
            <Button variant="primary" onPress={handleAddNonTradingDay} isDisabled={!newDateStart}>
              添加
            </Button>
          </div>

          {/* 已设置的日期列表 */}
          <div className="mt-4">
            <Label>当前休市日期</Label>
            <div className="mt-2 max-h-48 space-y-2 overflow-y-auto">
              {nonTradingDays.length === 0 ? (
                <div className="rounded-lg border border-warning bg-warning/10 p-3 text-sm text-warning">
                  警告：{selectedYear}
                  年尚未设置任何休市日期。建议添加法定节假日日期，以确保正确判断交易日。
                </div>
              ) : (
                nonTradingDays.map((day) => (
                  <div
                    key={day.id}
                    className="flex items-center justify-between rounded-lg border border-default bg-content2 p-3"
                  >
                    <div>
                      <span className="font-medium">{day.date}</span>
                      {day.description && (
                        <span className="ml-2 text-sm text-default-500">- {day.description}</span>
                      )}
                    </div>
                    <Button
                      size="sm"
                      variant="ghost"
                      onPress={() => handleRemoveNonTradingDay(day.date)}
                    >
                      删除
                    </Button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 应用锁设置 */}
      <div className="rounded-lg border border-default bg-content1 p-4 sm:p-6">
        <h2 className="mb-4 text-lg font-semibold">应用锁</h2>
        <div className="space-y-4">
          <p className="text-sm text-default-600">
            {authEnabled
              ? '应用锁已启用。解锁后如5分钟无操作将自动锁定。'
              : '应用锁未启用。启用后每次打开应用需要输入密码。'}
          </p>

          {!authEnabled ? (
            <div className="space-y-4">
              <div>
                <label className="mb-1 block text-sm text-default-700">设置密码</label>
                <input
                  type="password"
                  placeholder="至少4位密码"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full rounded-lg border border-default bg-content2 px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block text-sm text-default-700">确认密码</label>
                <input
                  type="password"
                  placeholder="再次输入密码"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full rounded-lg border border-default bg-content2 px-3 py-2"
                />
              </div>
              {authError && <p className="text-sm text-danger">{authError}</p>}
              <Button
                isDisabled={
                  !newPassword || !confirmPassword || newPassword !== confirmPassword || authLoading
                }
                onPress={async () => {
                  if (newPassword.length < 4) {
                    setAuthError('密码至少4位');
                    return;
                  }
                  if (newPassword !== confirmPassword) {
                    setAuthError('两次密码不一致');
                    return;
                  }
                  setAuthLoading(true);
                  setAuthError('');
                  try {
                    await authApi.setPassword(newPassword);
                    await checkAuth();
                    showSuccess('应用锁已启用');
                    setNewPassword('');
                    setConfirmPassword('');
                  } catch (e) {
                    setAuthError(String(e));
                  } finally {
                    setAuthLoading(false);
                  }
                }}
              >
                {authLoading ? '提交中...' : '启用应用锁'}
              </Button>
            </div>
          ) : (
            <div className="space-y-4">
              <div>
                <label className="mb-1 block text-sm text-default-700">当前密码</label>
                <input
                  type="password"
                  placeholder="输入当前密码"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="w-full rounded-lg border border-default bg-content2 px-3 py-2"
                />
              </div>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  isDisabled={!currentPassword}
                  onPress={async () => {
                    setAuthLoading(true);
                    setAuthError('');
                    try {
                      const valid = await authApi.verifyPassword(currentPassword);
                      if (valid) {
                        showSuccess('密码验证成功');
                      } else {
                        setAuthError('密码错误');
                      }
                    } catch (e) {
                      setAuthError(String(e));
                    } finally {
                      setAuthLoading(false);
                    }
                  }}
                >
                  {authLoading ? '验证中...' : '验证密码'}
                </Button>
                <Button
                  variant="outline"
                  isDisabled={!currentPassword}
                  onPress={async () => {
                    setAuthLoading(true);
                    setAuthError('');
                    try {
                      const valid = await authApi.verifyPassword(currentPassword);
                      if (valid) {
                        await authApi.removePassword();
                        await checkAuth();
                        showSuccess('应用锁已禁用');
                        setCurrentPassword('');
                      } else {
                        setAuthError('密码错误');
                      }
                    } catch (e) {
                      setAuthError(String(e));
                    } finally {
                      setAuthLoading(false);
                    }
                  }}
                >
                  {authLoading ? '处理中...' : '禁用应用锁'}
                </Button>
              </div>
              {authError && <p className="text-sm text-danger">{authError}</p>}
            </div>
          )}
        </div>
      </div>

      {/* 数据自检 */}
      <div className="rounded-lg border border-default bg-content1 p-4 sm:p-6">
        <h2 className="mb-4 text-lg font-semibold">数据修复</h2>
        <div className="space-y-4">
          <p className="text-sm text-default-600">
            检测并补全持仓基金的净值历史、关注列表等数据。如果数据存在问题，可手动触发修复。
          </p>
          <Button variant="primary" onPress={handleSelfCheck} isDisabled={selfCheckLoading}>
            {selfCheckLoading ? (
              <>
                <Spinner size="sm" className="mr-2" />
                正在修复...
              </>
            ) : (
              '手动修复数据'
            )}
          </Button>
        </div>
      </div>

      {/* 更新信息 */}
      <div className="rounded-lg border border-default bg-content1 p-4 sm:p-6">
        <h2 className="mb-4 text-lg font-semibold">更新</h2>
        <div className="flex items-center justify-between">
          <p className="text-sm text-default-600">基金管理助手 v{appVersion}</p>
          <Button variant="ghost" size="sm" onPress={checkUpdates}>
            检查更新
          </Button>
        </div>
      </div>

      {/* 关于信息 */}
      <div className="rounded-lg border border-default bg-content1 p-4 sm:p-6">
        <h2 className="mb-4 text-lg font-semibold">关于</h2>
        <div className="space-y-2 text-sm text-default-600">
          <p>基金管理助手 v{appVersion}</p>
          <p>通过系统托盘菜单可以快速打开持仓浮动窗口</p>
        </div>
      </div>
    </div>
  );
}
