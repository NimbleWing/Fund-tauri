use sqlx::sqlite::{SqliteConnectOptions, SqlitePoolOptions};
use sqlx::SqlitePool;
use std::str::FromStr;
use std::time::Duration;
use tauri::Manager;
use tracing::{error, info, warn};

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
  run_migrations(&pool).await?;

  Ok(pool)
}

async fn run_migrations(pool: &SqlitePool) -> anyhow::Result<()> {
  info!("执行数据库迁移");

  // 使用 include_str! 嵌入 schema.sql，避免运行时依赖文件系统
  let schema_sql = include_str!("../../schema.sql");

  // 清理 schema 文件，移除注释
  let clean_schema = schema_sql
    .lines()
    .filter(|line| !line.trim().starts_with("--"))
    .collect::<Vec<_>>()
    .join("\n");

  // 直接执行整个清理后的 schema
  sqlx::query(&clean_schema)
    .execute(pool)
    .await
    .map_err(|e| {
      error!(error = %e, "执行 schema.sql 失败");
      anyhow::anyhow!("执行 schema.sql 失败: {}", e)
    })?;

  info!("执行 schema.sql 完成");

  // 执行增量迁移（为已有数据库添加新字段）
  run_incremental_migrations(pool).await?;

  info!("数据库迁移完成");
  Ok(())
}

/// 增量迁移：为已有数据库添加新字段
async fn run_incremental_migrations(pool: &SqlitePool) -> anyhow::Result<()> {
  info!("执行增量迁移");

  // 定义需要添加的字段（不带 DEFAULT，分两步迁移以避免 SQLite ALTER TABLE 限制）
  let columns_to_add: &[(&str, &str, &str)] = &[
    ("transactions", "updated_at", "TEXT"),
    ("nav_history", "created_at", "TEXT"),
    ("nav_history", "updated_at", "TEXT"),
    ("portfolio_snapshots", "updated_at", "TEXT"),
    ("settings", "created_at", "TEXT"),
  ];

  for &(table, column, column_type) in columns_to_add {
    let exists: bool =
      sqlx::query_scalar("SELECT COUNT(*) > 0 FROM pragma_table_info(?) WHERE name = ?")
        .bind(table)
        .bind(column)
        .fetch_one(pool)
        .await
        .unwrap_or(false);

    if !exists {
      // 第一步：添加列（不带默认值）
      let alter_sql = format!(
        "ALTER TABLE {} ADD COLUMN {} {}",
        table, column, column_type
      );
      if let Err(e) = sqlx::query(&alter_sql).execute(pool).await {
        info!(table = %table, column = %column, error = %e, "添加字段失败（可能已存在）");
        continue;
      }

      // 第二步：为存量数据填充本地时间默认值
      let update_sql = format!(
        "UPDATE {} SET {} = datetime('now', 'localtime') WHERE {} IS NULL",
        table, column, column
      );
      let _ = sqlx::query(&update_sql).execute(pool).await;
      info!(table = %table, column = %column, "成功添加字段并填充默认值");
    }
  }

  info!("增量迁移完成");

  // 迁移 nav_history 表到新结构
  migrate_nav_history_table(pool).await?;

  Ok(())
}

/// 迁移 nav_history 表到新结构（confirmed_nav_history + estimated_nav_history）
async fn migrate_nav_history_table(pool: &SqlitePool) -> anyhow::Result<()> {
  // 检查是否需要迁移（是否存在旧的 nav_history 表）
  let has_old_table: bool = sqlx::query_scalar(
    "SELECT COUNT(*) > 0 FROM sqlite_master WHERE type='table' AND name='nav_history'",
  )
  .fetch_one(pool)
  .await
  .unwrap_or(false);

  if !has_old_table {
    info!("无需迁移 nav_history 表（旧表不存在）");
    return Ok(());
  }

  info!("检测到旧表 nav_history，开始迁移");

  // 检查新表是否已存在
  let has_confirmed_table: bool = sqlx::query_scalar(
    "SELECT COUNT(*) > 0 FROM sqlite_master WHERE type='table' AND name='confirmed_nav_history'",
  )
  .fetch_one(pool)
  .await
  .unwrap_or(false);

  if !has_confirmed_table {
    info!("创建 confirmed_nav_history 表");
    sqlx::query(
      r#"
      CREATE TABLE IF NOT EXISTS confirmed_nav_history (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          fund_id INTEGER NOT NULL,
          nav REAL NOT NULL,
          acc_nav REAL,
          growth_rate REAL,
          date TEXT NOT NULL,
          created_at TEXT DEFAULT (datetime('now', 'localtime')),
          updated_at TEXT DEFAULT (datetime('now', 'localtime')),
          FOREIGN KEY (fund_id) REFERENCES funds(id),
          UNIQUE(fund_id, date)
      )
      "#,
    )
    .execute(pool)
    .await?;
  }

  let has_estimated_table: bool = sqlx::query_scalar(
    "SELECT COUNT(*) > 0 FROM sqlite_master WHERE type='table' AND name='estimated_nav_history'",
  )
  .fetch_one(pool)
  .await
  .unwrap_or(false);

  if !has_estimated_table {
    info!("创建 estimated_nav_history 表");
    sqlx::query(
      r#"
      CREATE TABLE IF NOT EXISTS estimated_nav_history (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          fund_id INTEGER NOT NULL,
          estimate_nav REAL NOT NULL,
          estimate_growth_rate REAL,
          estimate_time TEXT,
          date TEXT NOT NULL,
          created_at TEXT DEFAULT (datetime('now', 'localtime')),
          FOREIGN KEY (fund_id) REFERENCES funds(id),
          UNIQUE(fund_id, date)
      )
      "#,
    )
    .execute(pool)
    .await?;
  }

  // 迁移确认净值数据
  let confirmed_count: i64 = sqlx::query_scalar(
    r#"
    SELECT COUNT(*) FROM nav_history WHERE nav IS NOT NULL
    "#,
  )
  .fetch_one(pool)
  .await?;

  if confirmed_count > 0 {
    info!(count = confirmed_count, "开始迁移确认净值数据");
    sqlx::query(
      r#"
      INSERT OR IGNORE INTO confirmed_nav_history (fund_id, nav, acc_nav, growth_rate, date, created_at, updated_at)
      SELECT fund_id, nav, acc_nav, growth_rate, date, created_at, updated_at
      FROM nav_history
      WHERE nav IS NOT NULL
      "#,
    )
    .execute(pool)
    .await?;
    info!("确认净值数据迁移完成");
  }

  // 迁移估算净值数据
  let estimated_count: i64 = sqlx::query_scalar(
    r#"
    SELECT COUNT(*) FROM nav_history WHERE estimate_nav IS NOT NULL
    "#,
  )
  .fetch_one(pool)
  .await?;

  if estimated_count > 0 {
    info!(count = estimated_count, "开始迁移估算净值数据");
    sqlx::query(
      r#"
      INSERT OR IGNORE INTO estimated_nav_history (fund_id, estimate_nav, estimate_growth_rate, estimate_time, date, created_at)
      SELECT fund_id, estimate_nav, estimate_growth_rate, estimate_time, date, created_at
      FROM nav_history
      WHERE estimate_nav IS NOT NULL
      "#,
    )
    .execute(pool)
    .await?;
    info!("估算净值数据迁移完成");
  }

  // 重命名旧表（保留备份）
  let rename_result = sqlx::query("ALTER TABLE nav_history RENAME TO nav_history_backup")
    .execute(pool)
    .await;

  match rename_result {
    Ok(_) => {
      info!("已将 nav_history 表重命名为 nav_history_backup");
    }
    Err(e) => {
      // 如果表已重命名，忽略错误
      if e.to_string().contains("no such table") {
        info!("nav_history 表已不存在，跳过重命名");
      } else {
        warn!(error = %e, "重命名 nav_history 表失败");
      }
    }
  }

  info!("nav_history 表迁移完成");
  Ok(())
}
