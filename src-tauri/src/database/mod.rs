use sqlx::sqlite::{SqliteConnectOptions, SqlitePoolOptions};
use sqlx::SqlitePool;
use std::str::FromStr;
use std::time::Duration;
use tauri::Manager;
use tracing::{error, info};

pub mod migrations;
pub mod models;

pub type DbPool = SqlitePool;

pub async fn init_db(app_handle: &tauri::AppHandle) -> anyhow::Result<DbPool> {
  info!("初始化数据库连接");

  // 开发模式：使用当前工作目录；生产模式：使用标准应用数据目录
  let db_path = if cfg!(debug_assertions) {
    std::env::current_dir()?.join("fund.db")
  } else {
    let app_data_dir = app_handle.path().app_data_dir()?;
    std::fs::create_dir_all(&app_data_dir)?;
    app_data_dir.join("fund.db")
  };

  // 生产模式首次运行时，尝试从旧路径迁移数据库
  if !cfg!(debug_assertions) && !db_path.exists() {
    let old_path = std::env::current_dir()?.join("fund.db");
    if old_path.exists() && old_path != db_path {
      if let Err(e) = std::fs::copy(&old_path, &db_path) {
        error!(error = %e, from = %old_path.display(), to = %db_path.display(), "数据库迁移失败");
      } else {
        info!(from = %old_path.display(), to = %db_path.display(), "已迁移数据库文件");
      }
    }
  }

  info!(path = %db_path.display(), "数据库路径");

  let options = SqliteConnectOptions::from_str(&format!("sqlite://{}", db_path.display()))?
    .create_if_missing(true)
    .busy_timeout(Duration::from_secs(30))
    .pragma("foreign_keys", "ON");

  let pool = SqlitePoolOptions::new()
    .max_connections(5)
    .connect_with(options)
    .await?;

  info!("数据库连接成功");
  migrations::run_migrations(&pool).await?;

  Ok(pool)
}
