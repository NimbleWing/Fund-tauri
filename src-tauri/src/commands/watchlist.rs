use crate::database::models::Fund;
use crate::database::DbPool;
use sqlx::Row;
use tauri::State;
use tracing::{error, info, instrument};

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct WatchlistItem {
  pub fund: Fund,
  pub day_growth: Option<f64>,
  pub added_at: String,
}

#[tauri::command]
#[instrument(skip(pool))]
pub async fn get_watchlist(pool: State<'_, DbPool>) -> Result<Vec<WatchlistItem>, String> {
  info!("获取关注列表");
  let rows = sqlx::query(
    r#"
        SELECT
            w.added_at,
            f.id as f_id, f.code, f.name, f.type, f.company, f.manager,
            f.nav, f.acc_nav, f.nav_date, f.created_at, f.updated_at,
            nh.growth_rate as day_growth
        FROM watchlist w
        JOIN funds f ON w.fund_id = f.id
        LEFT JOIN nav_history nh ON f.id = nh.fund_id
            AND nh.date = (
                SELECT MAX(date) FROM nav_history WHERE fund_id = f.id
            )
        ORDER BY w.added_at DESC
        "#,
  )
  .fetch_all(&*pool)
  .await
  .map_err(|e| {
    error!(error = %e, "获取关注列表失败");
    e.to_string()
  })?;

  let items: Vec<WatchlistItem> = rows
    .into_iter()
    .map(|row| {
      let fund = Fund {
        id: row.get("f_id"),
        code: row.get("code"),
        name: row.get("name"),
        r#type: row.get("type"),
        company: row.get("company"),
        manager: row.get("manager"),
        nav: row.get("nav"),
        acc_nav: row.get("acc_nav"),
        nav_date: row.get("nav_date"),
        created_at: row.get("created_at"),
        updated_at: row.get("updated_at"),
      };

      WatchlistItem {
        fund,
        day_growth: row.get("day_growth"),
        added_at: row.get("added_at"),
      }
    })
    .collect();

  info!(count = items.len(), "获取关注列表成功");
  Ok(items)
}

#[tauri::command]
#[instrument(skip(pool), fields(fund_id = fund_id))]
pub async fn add_to_watchlist(fund_id: i64, pool: State<'_, DbPool>) -> Result<bool, String> {
  info!("添加到关注列表");

  sqlx::query(
    r#"
        INSERT OR IGNORE INTO watchlist (fund_id)
        VALUES (?)
        "#,
  )
  .bind(fund_id)
  .execute(&*pool)
  .await
  .map_err(|e| {
    error!(error = %e, "添加到关注列表失败");
    e.to_string()
  })?;

  info!(fund_id = fund_id, "添加到关注列表成功");
  Ok(true)
}

#[tauri::command]
#[instrument(skip(pool), fields(fund_id = fund_id))]
pub async fn remove_from_watchlist(fund_id: i64, pool: State<'_, DbPool>) -> Result<bool, String> {
  info!("从关注列表移除");

  // 检查是否还有持仓，如果有则不允许移除
  let has_position: bool = sqlx::query_scalar::<_, bool>(
    "SELECT EXISTS(SELECT 1 FROM positions WHERE fund_id = ? AND total_shares > 0)",
  )
  .bind(fund_id)
  .fetch_one(&*pool)
  .await
  .map_err(|e| {
    error!(error = %e, "检查持仓失败");
    e.to_string()
  })?;

  if has_position {
    info!(fund_id = fund_id, "基金仍有持仓，无法从关注列表移除");
    return Err("基金仍有持仓，无法从关注列表移除".to_string());
  }

  sqlx::query("DELETE FROM watchlist WHERE fund_id = ?")
    .bind(fund_id)
    .execute(&*pool)
    .await
    .map_err(|e| {
      error!(error = %e, "从关注列表移除失败");
      e.to_string()
    })?;

  info!(fund_id = fund_id, "从关注列表移除成功");
  Ok(true)
}

#[tauri::command]
#[instrument(skip(pool), fields(fund_id = fund_id))]
pub async fn is_in_watchlist(fund_id: i64, pool: State<'_, DbPool>) -> Result<bool, String> {
  let exists: bool =
    sqlx::query_scalar::<_, bool>("SELECT EXISTS(SELECT 1 FROM watchlist WHERE fund_id = ?)")
      .bind(fund_id)
      .fetch_one(&*pool)
      .await
      .map_err(|e| {
        error!(error = %e, "检查关注状态失败");
        e.to_string()
      })?;

  Ok(exists)
}
