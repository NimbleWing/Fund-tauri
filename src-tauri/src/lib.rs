mod api;
#[allow(dead_code)]
mod benchmark;
mod commands;
mod database;
mod scheduler;

use crate::commands::settings::CURRENT_POSITION_SHORTCUT;
use std::sync::OnceLock;
use tauri::{
  menu::{Menu, MenuItem},
  tray::TrayIconBuilder,
  Manager, WindowEvent,
};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};
use tokio_util::sync::CancellationToken;
use tracing_appender::rolling;
use tracing_subscriber::{fmt, layer::SubscriberExt, util::SubscriberInitExt, EnvFilter};

static SCHEDULER_CANCEL_TOKEN: OnceLock<CancellationToken> = OnceLock::new();

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  // 初始化日志系统
  let file_appender = rolling::daily("logs", "app.log");
  let (non_blocking, _guard) = tracing_appender::non_blocking(file_appender);

  tracing_subscriber::registry()
    .with(EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("info")))
    // 控制台：简洁格式，带颜色
    .with(
      fmt::Layer::new()
        .with_writer(std::io::stdout)
        .with_target(false)
        .with_level(true)
        .with_timer(fmt::time::ChronoLocal::new("%H:%M:%S".to_string())),
    )
    // 文件：详细格式，无颜色
    .with(
      fmt::Layer::new()
        .with_writer(non_blocking)
        .with_ansi(false)
        .with_target(true)
        .with_level(true)
        .with_timer(fmt::time::ChronoLocal::new(
          "%Y-%m-%d %H:%M:%S%.3f".to_string(),
        ))
        .with_file(false)
        .with_line_number(false),
    )
    .init();

  tracing::info!("应用启动中...");

  tauri::Builder::default()
    .plugin(tauri_plugin_opener::init())
    .plugin(
      tauri_plugin_global_shortcut::Builder::new()
        .with_handler(|app, shortcut, event| {
          if event.state == ShortcutState::Pressed {
            // 从全局变量获取当前快捷键
            if let Ok(guard) = CURRENT_POSITION_SHORTCUT.read() {
              if shortcut == &*guard {
                tracing::info!(shortcut = %shortcut, "持仓窗口快捷键触发");
                match app.get_webview_window("position-float") {
                  Some(window) => {
                    let is_visible = window.is_visible().unwrap_or(false);
                    if is_visible {
                      if let Err(e) = window.hide() {
                        tracing::error!(error = %e, "隐藏持仓窗口失败");
                      }
                    } else {
                      if let Err(e) = window.show() {
                        tracing::error!(error = %e, "显示持仓窗口失败");
                      }
                      let _ = window.set_focus();
                    }
                  }
                  None => {
                    tracing::error!("未找到 position-float 窗口");
                  }
                }
              }
            }
          }
        })
        .build(),
    )
    .setup(|app| {
      tracing::info!("初始化数据库...");
      let handle = app.handle().clone();
      let pool = tauri::async_runtime::block_on(async {
        database::init_db(&handle)
          .await
          .expect("Failed to initialize database")
      });
      app.manage(pool.clone());
      tracing::info!("数据库初始化完成");

      // 预加载交易日历
      // 加载非周末休市日期缓存
      let pool_for_non_trading = pool.clone();
      tauri::async_runtime::spawn(async move {
        match api::reload_non_trading_days_cache(&pool_for_non_trading).await {
          Ok(_) => {
            tracing::info!("非周末休市日期已加载");
            let _ = api::check_current_year_non_trading_days();
          }
          Err(e) => {
            tracing::error!(error = %e, "加载非周末休市日期失败");
          }
        }
      });

      // 启动定时任务
      let pool_for_scheduler = pool.clone();
      tauri::async_runtime::spawn(async move {
        let cancel_token = scheduler::start_scheduler(pool_for_scheduler).await;
        let _ = SCHEDULER_CANCEL_TOKEN.set(cancel_token);
      });
      tracing::info!("定时任务已启动");

      // 启动后台任务（串行执行，避免连接池争用）
      let pool_for_bg = pool.clone();
      tauri::async_runtime::spawn(async move {
        // 修复空时间戳
        match scheduler::fix_null_timestamps(&pool_for_bg).await {
          Ok(count) => {
            if count > 0 {
              tracing::info!(fixed = count, "已修复空时间戳数据");
            }
          }
          Err(e) => {
            tracing::error!(error = %e, "修复空时间戳失败");
          }
        }

        // 修复 today_profit 数据
        match scheduler::fix_today_profit_data(&pool_for_bg).await {
          Ok(count) => {
            if count > 0 {
              tracing::info!(fixed = count, "已修复 today_profit 错误数据");
            }
          }
          Err(e) => {
            tracing::error!(error = %e, "修复 today_profit 数据失败");
          }
        }

        // 执行数据自检
        match scheduler::run_data_self_check(pool_for_bg).await {
          Ok(result) => {
            tracing::info!(
              watchlist = result.watchlist_synced,
              nav_history = result.nav_history_synced,
              estimate_nav = result.estimate_nav_synced,
              "数据自检完成"
            );
          }
          Err(e) => {
            tracing::error!(error = %e, "数据自检失败");
          }
        }
      });

      // 创建系统托盘菜单
      let show_hide = MenuItem::with_id(app, "show_hide", "显示/隐藏窗口", true, None::<&str>)?;
      let position = MenuItem::with_id(app, "position", "持仓", true, None::<&str>)?;
      let quit = MenuItem::with_id(app, "quit", "退出", true, None::<&str>)?;
      let menu = Menu::with_items(app, &[&show_hide, &position, &quit])?;

      // 创建系统托盘
      let _tray = TrayIconBuilder::new()
        .icon(app.default_window_icon().unwrap().clone())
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
            // 发送关闭信号给调度器
            if let Some(cancel_token) = SCHEDULER_CANCEL_TOKEN.get() {
              cancel_token.cancel();
              tracing::info!("已发送调度器关闭信号");
            }
            app.exit(0);
          }
          _ => {}
        })
        .build(app)?;

      // 窗口关闭时最小化到托盘
      if let Some(window) = app.get_webview_window("main") {
        let window_clone = window.clone();
        window.on_window_event(move |event| {
          if let WindowEvent::CloseRequested { api, .. } = event {
            api.prevent_close();
            let _ = window_clone.hide();
          }
        });
      }

      // 浮动窗口关闭时隐藏而非销毁
      if let Some(window) = app.get_webview_window("position-float") {
        let window_clone = window.clone();
        window.on_window_event(move |event| {
          if let WindowEvent::CloseRequested { api, .. } = event {
            api.prevent_close();
            let _ = window_clone.hide();
          }
        });
      }

      tracing::info!("系统托盘已创建");

      // 从数据库加载当前快捷键配置并初始化全局变量
      let pool_for_shortcut = pool.clone();
      tauri::async_runtime::spawn(async move {
        let pool = pool_for_shortcut;
        let result: Result<Option<String>, _> =
          sqlx::query_scalar("SELECT value FROM settings WHERE key = 'position_shortcut'")
            .fetch_optional(&pool)
            .await;

        if let Ok(Some(shortcut_str)) = result {
          if let Ok(shortcut) = crate::commands::settings::parse_shortcut(&shortcut_str) {
            if let Ok(mut guard) = crate::commands::settings::CURRENT_POSITION_SHORTCUT.write() {
              *guard = shortcut;
              tracing::info!(shortcut = %shortcut_str, "已加载快捷键配置");
            }
          }
        }
      });

      // 注册全局快捷键（从全局变量读取）
      let global_shortcut = app.global_shortcut();
      if let Ok(guard) = crate::commands::settings::CURRENT_POSITION_SHORTCUT.read() {
        if let Err(e) = global_shortcut.register(*guard) {
          tracing::warn!(error = %e, "注册全局快捷键失败");
        } else {
          tracing::info!("全局快捷键已注册");
        }
      }

      // 读取并应用浮窗置顶设置
      if let Some(window) = app.get_webview_window("position-float") {
        let pool_for_top = pool.clone();
        tauri::async_runtime::spawn(async move {
          let pool = pool_for_top;
          let result: Result<Option<String>, _> =
            sqlx::query_scalar("SELECT value FROM settings WHERE key = 'float_always_on_top'")
              .fetch_optional(&pool)
              .await;

          if let Ok(Some(value)) = result {
            let on_top = value == "true";
            let _ = window.set_always_on_top(on_top);
            tracing::info!(on_top, "已应用浮窗置顶设置");
          }
        });
      }

      Ok(())
    })
    .invoke_handler(tauri::generate_handler![
      commands::fund::search_funds,
      commands::fund::get_fund_realtime,
      commands::fund::get_nav_history,
      commands::fund::get_nav_by_date,
      commands::fund::add_fund,
      commands::fund::get_local_funds,
      commands::fund::get_fund_by_code,
      commands::fund::update_fund_nav,
      commands::fund::get_fund_rank,
      commands::fund::refresh_fund_detail,
      commands::fund::update_fund_info,
      commands::transaction::add_transaction,
      commands::transaction::get_transactions,
      commands::transaction::update_transaction,
      commands::transaction::delete_transaction,
      commands::transaction::get_positions,
      commands::transaction::get_portfolio_summary,
      commands::transaction::save_portfolio_snapshot,
      commands::transaction::get_portfolio_history,
      commands::transaction::get_daily_profit_detail,
      commands::transaction::recalculate_today_profit,
      commands::transaction::get_latest_nav_date,
      commands::watchlist::get_watchlist,
      commands::watchlist::add_to_watchlist,
      commands::watchlist::remove_from_watchlist,
      commands::watchlist::is_in_watchlist,
      commands::settings::get_settings,
      commands::settings::set_setting,
      commands::settings::update_position_shortcut,
      commands::settings::get_non_trading_days,
      commands::settings::add_non_trading_days,
      commands::settings::remove_non_trading_days,
      commands::index::get_market_indices,
      scheduler::trigger_self_check,
    ])
    .run(tauri::generate_context!())
    .expect("error while running tauri application");
}
