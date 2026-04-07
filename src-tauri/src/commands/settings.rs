use crate::database::DbPool;
use crate::services::reload_non_trading_days_cache;
use serde::{Deserialize, Serialize};
use sqlx::Row;
use std::sync::LazyLock;
use std::sync::RwLock;
use tauri::{Manager, State};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut};
use tracing::{error, info, instrument};

pub static CURRENT_POSITION_SHORTCUT: LazyLock<RwLock<Shortcut>> =
  LazyLock::new(|| RwLock::new(Shortcut::new(Some(Modifiers::ALT), Code::KeyP)));

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AppSettings {
  pub float_opacity: f64,
  pub float_always_on_top: bool,
  pub float_background_style: String,
  pub position_shortcut: String,
  pub float_show_total_assets: bool,
  pub float_show_total_profit: bool,
}

#[tauri::command]
pub async fn get_settings(pool: tauri::State<'_, DbPool>) -> Result<AppSettings, String> {
  let rows = sqlx::query(
    "SELECT key, value FROM settings WHERE key IN ('float_opacity', 'float_always_on_top', 'float_background_style', 'position_shortcut', 'float_show_total_assets', 'float_show_total_profit')",
  )
  .fetch_all(&*pool)
  .await
  .map_err(|e| format!("查询设置失败: {}", e))?;

  let mut settings = AppSettings {
    float_opacity: 1.0,
    float_always_on_top: false,
    float_background_style: "glass".to_string(),
    position_shortcut: "Alt+P".to_string(),
    float_show_total_assets: true,
    float_show_total_profit: true,
  };

  for row in rows {
    let key: String = row.get("key");
    let value: String = row.get("value");
    match key.as_str() {
      "float_opacity" => {
        settings.float_opacity = value.parse().unwrap_or(1.0);
      }
      "float_always_on_top" => {
        settings.float_always_on_top = value == "true";
      }
      "float_background_style" => {
        settings.float_background_style = value;
      }
      "position_shortcut" => {
        settings.position_shortcut = value;
      }
      "float_show_total_assets" => {
        settings.float_show_total_assets = value == "true";
      }
      "float_show_total_profit" => {
        settings.float_show_total_profit = value == "true";
      }
      _ => {}
    }
  }

  Ok(settings)
}

#[tauri::command]
pub async fn set_setting(
  pool: tauri::State<'_, DbPool>,
  app: tauri::AppHandle,
  key: String,
  value: String,
) -> Result<(), String> {
  sqlx::query(
    "UPDATE settings SET value = ?, updated_at = datetime('now', 'localtime') WHERE key = ?",
  )
  .bind(&value)
  .bind(&key)
  .execute(&*pool)
  .await
  .map_err(|e| format!("更新设置失败: {}", e))?;

  // 应用设置到浮动窗口
  if let Some(window) = app.get_webview_window("position-float") {
    if key.as_str() == "float_always_on_top" {
      let always_on_top = value == "true";
      let _ = window.set_always_on_top(always_on_top);
    }
  }

  Ok(())
}

pub fn parse_shortcut(shortcut_str: &str) -> Result<Shortcut, String> {
  let parts: Vec<&str> = shortcut_str.split('+').collect();
  if parts.is_empty() {
    return Err("快捷键格式无效".to_string());
  }

  let mut modifiers = Modifiers::empty();
  let mut code = None;

  for part in &parts {
    match part.to_uppercase().as_str() {
      "ALT" => modifiers |= Modifiers::ALT,
      "CTRL" | "CONTROL" => modifiers |= Modifiers::CONTROL,
      "SHIFT" => modifiers |= Modifiers::SHIFT,
      "SUPER" | "WIN" | "CMD" | "COMMAND" => modifiers |= Modifiers::SUPER,
      "A" => code = Some(Code::KeyA),
      "B" => code = Some(Code::KeyB),
      "C" => code = Some(Code::KeyC),
      "D" => code = Some(Code::KeyD),
      "E" => code = Some(Code::KeyE),
      "F" => code = Some(Code::KeyF),
      "G" => code = Some(Code::KeyG),
      "H" => code = Some(Code::KeyH),
      "I" => code = Some(Code::KeyI),
      "J" => code = Some(Code::KeyJ),
      "K" => code = Some(Code::KeyK),
      "L" => code = Some(Code::KeyL),
      "M" => code = Some(Code::KeyM),
      "N" => code = Some(Code::KeyN),
      "O" => code = Some(Code::KeyO),
      "P" => code = Some(Code::KeyP),
      "Q" => code = Some(Code::KeyQ),
      "R" => code = Some(Code::KeyR),
      "S" => code = Some(Code::KeyS),
      "T" => code = Some(Code::KeyT),
      "U" => code = Some(Code::KeyU),
      "V" => code = Some(Code::KeyV),
      "W" => code = Some(Code::KeyW),
      "X" => code = Some(Code::KeyX),
      "Y" => code = Some(Code::KeyY),
      "Z" => code = Some(Code::KeyZ),
      "0" => code = Some(Code::Digit0),
      "1" => code = Some(Code::Digit1),
      "2" => code = Some(Code::Digit2),
      "3" => code = Some(Code::Digit3),
      "4" => code = Some(Code::Digit4),
      "5" => code = Some(Code::Digit5),
      "6" => code = Some(Code::Digit6),
      "7" => code = Some(Code::Digit7),
      "8" => code = Some(Code::Digit8),
      "9" => code = Some(Code::Digit9),
      "F1" => code = Some(Code::F1),
      "F2" => code = Some(Code::F2),
      "F3" => code = Some(Code::F3),
      "F4" => code = Some(Code::F4),
      "F5" => code = Some(Code::F5),
      "F6" => code = Some(Code::F6),
      "F7" => code = Some(Code::F7),
      "F8" => code = Some(Code::F8),
      "F9" => code = Some(Code::F9),
      "F10" => code = Some(Code::F10),
      "F11" => code = Some(Code::F11),
      "F12" => code = Some(Code::F12),
      _ => return Err(format!("不支持的按键: {}", part)),
    }
  }

  let code = code.ok_or("缺少主键".to_string())?;
  Ok(Shortcut::new(
    if modifiers.is_empty() {
      None
    } else {
      Some(modifiers)
    },
    code,
  ))
}

#[tauri::command]
pub async fn update_position_shortcut(
  pool: tauri::State<'_, DbPool>,
  app: tauri::AppHandle,
  shortcut: String,
) -> Result<(), String> {
  // 验证快捷键格式
  let new_shortcut = parse_shortcut(&shortcut)?;

  // 更新数据库
  sqlx::query(
    "UPDATE settings SET value = ?, updated_at = datetime('now', 'localtime') WHERE key = 'position_shortcut'",
  )
  .bind(&shortcut)
  .execute(&*pool)
  .await
  .map_err(|e| format!("更新快捷键设置失败: {}", e))?;

  // 重新注册快捷键
  let global_shortcut = app.global_shortcut();

  // 注销所有已注册的快捷键
  global_shortcut
    .unregister_all()
    .map_err(|e| format!("注销快捷键失败: {}", e))?;

  // 注册新快捷键
  global_shortcut
    .register(new_shortcut)
    .map_err(|e| format!("注册快捷键失败: {}", e))?;

  // 更新全局快捷键变量
  if let Ok(mut guard) = CURRENT_POSITION_SHORTCUT.write() {
    *guard = new_shortcut;
  }

  tracing::info!(shortcut = %shortcut, "全局快捷键已更新");

  Ok(())
}

// =====================================================
// 非周末休市日期管理
// =====================================================

#[derive(Debug, Clone, Serialize, Deserialize, sqlx::FromRow)]
pub struct NonTradingDay {
  pub id: i64,
  pub date: String,
  pub description: Option<String>,
}

#[tauri::command]
#[instrument(skip(pool))]
pub async fn get_non_trading_days(
  year: i32,
  pool: State<'_, DbPool>,
) -> Result<Vec<NonTradingDay>, String> {
  info!(year = year, "获取非周末休市日期");

  let start_date = format!("{}-01-01", year);
  let end_date = format!("{}-12-31", year);

  let rows = sqlx::query_as::<_, NonTradingDay>(
    "SELECT id, date, description FROM non_trading_days WHERE date >= ? AND date <= ? ORDER BY date ASC"
  )
  .bind(&start_date)
  .bind(&end_date)
  .fetch_all(&*pool)
  .await
  .map_err(|e| {
    error!(error = %e, "获取非周末休市日期失败");
    e.to_string()
  })?;

  info!(count = rows.len(), "获取成功");
  Ok(rows)
}

#[tauri::command]
#[instrument(skip(pool))]
pub async fn add_non_trading_days(
  dates: Vec<String>,
  description: String,
  pool: State<'_, DbPool>,
) -> Result<i32, String> {
  info!(dates = ?dates, description = %description, "添加非周末休市日期");

  let mut tx = pool.begin().await.map_err(|e| {
    error!(error = %e, "开始数据库事务失败");
    e.to_string()
  })?;

  let mut added_count = 0;

  for date in dates {
    if date.is_empty() {
      continue;
    }

    let result =
      sqlx::query("INSERT OR IGNORE INTO non_trading_days (date, description) VALUES (?, ?)")
        .bind(&date)
        .bind(&description)
        .execute(&mut *tx)
        .await;

    if let Ok(r) = result {
      if r.rows_affected() > 0 {
        added_count += 1;
      }
    }
  }

  tx.commit().await.map_err(|e| {
    error!(error = %e, "提交事务失败");
    e.to_string()
  })?;

  info!(added = added_count, "添加成功");

  // 刷新缓存
  let _ = reload_non_trading_days_cache(&pool).await;

  Ok(added_count)
}

#[tauri::command]
#[instrument(skip(pool))]
pub async fn remove_non_trading_days(date: String, pool: State<'_, DbPool>) -> Result<(), String> {
  info!(date = %date, "删除非周末休市日期");

  sqlx::query("DELETE FROM non_trading_days WHERE date = ?")
    .bind(&date)
    .execute(&*pool)
    .await
    .map_err(|e| {
      error!(error = %e, "删除非周末休市日期失败");
      e.to_string()
    })?;

  info!("删除成功");

  // 刷新缓存
  let _ = reload_non_trading_days_cache(&pool).await;

  Ok(())
}
