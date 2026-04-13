#[allow(dead_code)]
mod benchmark;
mod commands;
mod database;
mod scheduler;
mod services;
mod setup;
mod validation;

use tauri_plugin_global_shortcut::Builder as GlobalShortcutBuilder;
use tracing_appender::rolling;
use tracing_subscriber::{
  fmt::{self, format::FmtSpan},
  layer::SubscriberExt,
  util::SubscriberInitExt,
  EnvFilter,
};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  // 初始化日志系统
  let file_appender = rolling::daily("logs", "app.log");
  let (non_blocking, _guard) = tracing_appender::non_blocking(file_appender);

  tracing_subscriber::registry()
    .with(EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("info")))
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
    .with(
      fmt::Layer::new()
        .with_writer(std::io::stdout)
        .with_target(false)
        .with_span_events(FmtSpan::CLOSE)
        .with_level(true)
        .with_file(true)
        .with_line_number(true)
        .with_timer(fmt::time::ChronoLocal::new("%H:%M:%S".to_string())),
    )
    .init();
  tracing::info!("应用启动中...");

  tauri::Builder::default()
    .plugin(tauri_plugin_opener::init())
    .plugin(tauri_plugin_updater::Builder::new().build())
    .plugin(
      GlobalShortcutBuilder::new()
        .with_handler(setup::global_shortcut_handler)
        .build(),
    )
    .setup(setup::setup)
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
      commands::auth::set_password,
      commands::auth::verify_password,
      commands::auth::remove_password,
      commands::auth::has_password,
      scheduler::trigger_self_check,
      commands::updater::check_for_updates,
      commands::updater::download_update,
      commands::app_info::get_app_version,
    ])
    .run(tauri::generate_context!())
    .expect("error while running tauri application");
}
