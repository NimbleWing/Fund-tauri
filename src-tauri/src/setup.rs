use crate::commands::settings::{parse_shortcut, CURRENT_POSITION_SHORTCUT};
use crate::commands::updater::check_for_updates;
use crate::database;
use crate::scheduler;
use sqlx::SqlitePool;
use std::sync::OnceLock;
use tauri::Emitter;
use tauri::{
  menu::{Menu, MenuItem},
  tray::TrayIconBuilder,
  AppHandle, Manager, WindowEvent,
};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutEvent, ShortcutState};
use tokio::time::{interval, Duration};
use tokio_util::sync::CancellationToken;
use tracing::{error, info, warn};

static SCHEDULER_CANCEL_TOKEN: OnceLock<CancellationToken> = OnceLock::new();

pub fn setup(app: &mut tauri::App) -> Result<(), Box<dyn std::error::Error>> {
  let handle = app.handle().clone();
  info!("初始化数据库...");
  let pool = tauri::async_runtime::block_on(async {
    database::init_db(&handle)
      .await
      .map_err(|e| {
        error!(error = %e, "数据库初始化失败");
        Box::new(std::io::Error::other(e.to_string())) as Box<dyn std::error::Error>
      })
      .map_err(|e| e as Box<dyn std::error::Error>)
  })?;
  app.manage(pool.clone());
  info!("数据库初始化完成");

  // 预加载交易日历
  spawn_load_non_trading_days(pool.clone());

  // 启动定时任务
  spawn_scheduler(pool.clone());

  // 启动后台任务（串行执行，避免连接池争用）
  spawn_background_tasks(pool.clone());

  // 创建系统托盘
  setup_tray(app.handle())?;

  // 窗口关闭时最小化到托盘
  setup_window_close_to_tray(app.handle());

  info!("系统托盘已创建");

  // 从数据库加载当前快捷键配置并初始化全局变量
  spawn_load_shortcut_config(pool.clone());

  // 注册全局快捷键（从全局变量读取）
  register_global_shortcut(app.handle());

  // 读取并应用浮窗置顶设置
  spawn_apply_float_top_setting(app.handle(), pool);

  // 启动更新检查器（启动时检查 + 定时检查）
  let app_handle = app.handle().clone();
  spawn_startup_update_check(app_handle);

  Ok(())
}

pub fn global_shortcut_handler(app: &AppHandle, shortcut: &Shortcut, event: ShortcutEvent) {
  if event.state == ShortcutState::Pressed {
    if let Ok(guard) = CURRENT_POSITION_SHORTCUT.read() {
      if shortcut == &*guard {
        info!(shortcut = %shortcut, "持仓窗口快捷键触发");
        match app.get_webview_window("position-float") {
          Some(window) => {
            let is_visible = window.is_visible().unwrap_or(false);
            if is_visible {
              if let Err(e) = window.hide() {
                error!(error = %e, "隐藏持仓窗口失败");
              }
            } else {
              if let Err(e) = window.show() {
                error!(error = %e, "显示持仓窗口失败");
              }
              let _ = window.set_focus();
            }
          }
          None => {
            error!("未找到 position-float 窗口");
          }
        }
      }
    }
  }
}

fn spawn_load_non_trading_days(pool: SqlitePool) {
  tauri::async_runtime::spawn(async move {
    match crate::services::reload_non_trading_days_cache(&pool).await {
      Ok(_) => {
        info!("非周末休市日期已加载");
        let _ = crate::services::check_current_year_non_trading_days();
      }
      Err(e) => {
        error!(error = %e, "加载非周末休市日期失败");
      }
    }
  });
}

fn spawn_scheduler(pool: SqlitePool) {
  tauri::async_runtime::spawn(async move {
    let cancel_token = scheduler::start_scheduler(pool).await;
    let _ = SCHEDULER_CANCEL_TOKEN.set(cancel_token);
  });
  info!("定时任务已启动");
}

fn spawn_background_tasks(pool: SqlitePool) {
  tauri::async_runtime::spawn(async move {
    // 修复空时间戳
    match scheduler::fix_null_timestamps(&pool).await {
      Ok(count) => {
        if count > 0 {
          info!(fixed = count, "已修复空时间戳数据");
        }
      }
      Err(e) => {
        error!(error = %e, "修复空时间戳失败");
      }
    }

    // 修复 today_profit 数据
    match scheduler::fix_today_profit_data(&pool).await {
      Ok(count) => {
        if count > 0 {
          info!(fixed = count, "已修复 today_profit 错误数据");
        }
      }
      Err(e) => {
        error!(error = %e, "修复 today_profit 数据失败");
      }
    }

    // 执行数据自检
    match scheduler::run_data_self_check(pool).await {
      Ok(result) => {
        info!(
          watchlist = result.watchlist_synced,
          nav_history = result.nav_history_synced,
          estimate_nav = result.estimate_nav_synced,
          "数据自检完成"
        );
      }
      Err(e) => {
        error!(error = %e, "数据自检失败");
      }
    }
  });
}

fn setup_tray(app: &tauri::AppHandle) -> Result<(), Box<dyn std::error::Error>> {
  let show_hide = MenuItem::with_id(app, "show_hide", "显示/隐藏窗口", true, None::<&str>)?;
  let position = MenuItem::with_id(app, "position", "持仓", true, None::<&str>)?;
  let quit = MenuItem::with_id(app, "quit", "退出", true, None::<&str>)?;
  let menu = Menu::with_items(app, &[&show_hide, &position, &quit])?;

  let default_icon = app
    .default_window_icon()
    .ok_or_else(|| {
      Box::new(std::io::Error::new(
        std::io::ErrorKind::NotFound,
        "No default window icon",
      ))
    })?
    .clone();

  let _tray = TrayIconBuilder::new()
    .icon(default_icon)
    .menu(&menu)
    .show_menu_on_left_click(true)
    .tooltip("基金投资助手")
    .on_menu_event(|app, event| match event.id.as_ref() {
      "show_hide" => {
        if let Some(window) = app.get_webview_window("main") {
          if window.is_visible().unwrap_or(false) {
            let _ = window.hide();
          } else {
            let _ = window.show();
            let _ = window.set_focus();
          }
        }
      }
      "position" => {
        if let Some(window) = app.get_webview_window("position-float") {
          let _ = window.show();
          let _ = window.set_focus();
        }
      }
      "quit" => {
        if let Some(cancel_token) = SCHEDULER_CANCEL_TOKEN.get() {
          cancel_token.cancel();
          info!("已发送调度器关闭信号");
        }
        app.exit(0);
      }
      _ => {}
    })
    .build(app)?;

  Ok(())
}

fn setup_window_close_to_tray(app: &tauri::AppHandle) {
  if let Some(window) = app.get_webview_window("main") {
    let window_clone = window.clone();
    window.on_window_event(move |event| {
      if let WindowEvent::CloseRequested { api, .. } = event {
        api.prevent_close();
        let _ = window_clone.hide();
      }
    });
  }

  if let Some(window) = app.get_webview_window("position-float") {
    let window_clone = window.clone();
    window.on_window_event(move |event| {
      if let WindowEvent::CloseRequested { api, .. } = event {
        api.prevent_close();
        let _ = window_clone.hide();
      }
    });
  }
}

fn spawn_load_shortcut_config(pool: SqlitePool) {
  tauri::async_runtime::spawn(async move {
    let result: Result<Option<String>, _> =
      sqlx::query_scalar("SELECT value FROM settings WHERE key = 'position_shortcut'")
        .fetch_optional(&pool)
        .await;

    if let Ok(Some(shortcut_str)) = result {
      if let Ok(shortcut) = parse_shortcut(&shortcut_str) {
        if let Ok(mut guard) = CURRENT_POSITION_SHORTCUT.write() {
          *guard = shortcut;
          info!(shortcut = %shortcut_str, "已加载快捷键配置");
        }
      }
    }
  });
}

fn register_global_shortcut(app: &tauri::AppHandle) {
  let global_shortcut = app.global_shortcut();
  if let Ok(guard) = CURRENT_POSITION_SHORTCUT.read() {
    if let Err(e) = global_shortcut.register(*guard) {
      warn!(error = %e, "注册全局快捷键失败");
    } else {
      info!("全局快捷键已注册");
    }
  }
}

fn spawn_startup_update_check(app: AppHandle) {
  tauri::async_runtime::spawn(async move {
    tokio::time::sleep(Duration::from_secs(5)).await;

    info!("启动时检查更新...");
    match check_for_updates(app.clone()).await {
      Ok(Some(info)) => {
        info!(version = %info.version, "发现新版本");
        app.emit("update-available", &info).ok();
      }
      Ok(None) => {
        info!("当前已是最新版本");
      }
      Err(e) => {
        error!(error = %e, "检查更新失败");
      }
    }

    spawn_update_checker(app);
  });
}

fn spawn_apply_float_top_setting(app: &AppHandle, pool: SqlitePool) {
  if let Some(window) = app.get_webview_window("position-float") {
    tauri::async_runtime::spawn(async move {
      let result: Result<Option<String>, _> =
        sqlx::query_scalar("SELECT value FROM settings WHERE key = 'float_always_on_top'")
          .fetch_optional(&pool)
          .await;

      if let Ok(Some(value)) = result {
        let on_top = value == "true";
        let _ = window.set_always_on_top(on_top);
        info!(on_top, "已应用浮窗置顶设置");
      }
    });
  }
}

fn spawn_update_checker(app: AppHandle) {
  tauri::async_runtime::spawn(async move {
    let check_interval = interval(Duration::from_secs(4 * 60 * 60));

    tokio::select! {
      _ = async {
        let mut tick = check_interval;
        loop {
          tick.tick().await;
          info!("开始定期检查更新...");
          match check_for_updates(app.clone()).await {
            Ok(Some(info)) => {
              info!(version = %info.version, "发现新版本");
            }
            Ok(None) => {
              info!("当前已是最新版本");
            }
            Err(e) => {
              error!(error = %e, "检查更新失败");
            }
          }
        }
      } => {}
    }
  });
  info!("定时更新检查已启动");
}
