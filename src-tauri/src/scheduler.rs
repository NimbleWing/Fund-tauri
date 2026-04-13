use crate::database::DbPool;
use crate::services::{is_trading_day, EastmoneyClient};
use chrono::{Datelike, Local, NaiveDate, TimeZone};
use sqlx::Row;
use tauri::State;
use tokio::time::{self, Duration};
use tokio_util::sync::CancellationToken;
use tracing::{error, info, instrument, warn};

/// 获取最近 N 个交易日的日期列表
fn get_recent_trading_days(n: i64) -> Vec<NaiveDate> {
  let today = Local::now().date_naive();
  let mut trading_days = Vec::new();
  let mut date = today;

  // 安全上限：最多回溯 365 天（一年约 250 个交易日，足够覆盖）
  let max_iterations = 365;
  let mut iterations = 0;

  while trading_days.len() < n as usize && iterations < max_iterations {
    let date_str = date.format("%Y-%m-%d").to_string();
    if is_trading_day(&date_str) {
      trading_days.push(date);
    }
    date = match date.pred_opt() {
      Some(d) => d,
      None => break,
    };
    iterations += 1;
  }

  trading_days.reverse();
  trading_days
}

/// 检查指定日期是否有估算净值记录
async fn has_estimate_on_date(pool: &DbPool, date: &NaiveDate) -> Result<bool, String> {
  let date_str = date.format("%Y-%m-%d").to_string();

  let count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM estimated_nav_history WHERE date = ?")
    .bind(&date_str)
    .fetch_one(pool)
    .await
    .map_err(|e| {
      error!(error = %e, date = %date_str, "检查估算净值失败");
      e.to_string()
    })?;

  Ok(count > 0)
}

/// 检查并补救最近几天的估算净值
async fn check_and_remediate_estimates(pool: &DbPool) -> Result<(), String> {
  info!("检查最近交易日的估算净值记录");

  let trading_days = get_recent_trading_days(7);
  let now = Local::now();
  let today = now.date_naive();
  let today_15_00 = today.and_hms_opt(15, 0, 0).ok_or("无法创建时间 15:00:00")?;
  let today_15_00 = Local
    .from_local_datetime(&today_15_00)
    .single()
    .ok_or("无法转换为本地时间")?;

  for date in &trading_days {
    let has_estimate = has_estimate_on_date(pool, date).await?;

    if has_estimate {
      info!(date = %date.format("%Y-%m-%d"), "已有估算净值记录");
      continue;
    }

    // 判断是否可以补救
    if *date == today {
      // 今天的估算净值
      if now >= today_15_00 {
        info!("今日未更新估算净值且已过15:00，执行补救更新");
        if let Err(e) = batch_update_estimate_nav(pool).await {
          error!(error = %e, "补救今日估算净值失败");
        }
      } else {
        info!("今日未到15:00，等待定时任务执行");
      }
    } else {
      // 历史日期的估算净值无法补救
      warn!(
        date = %date.format("%Y-%m-%d"),
        "历史日期估算净值缺失，无法补救（API只返回当前实时估值）"
      );

      // 可选：标记为缺失（在数据库中标记）
      mark_estimate_as_missing(pool, date).await?;
    }
  }

  Ok(())
}

/// 标记历史估算净值为缺失
async fn mark_estimate_as_missing(pool: &DbPool, date: &NaiveDate) -> Result<(), String> {
  let date_str = date.format("%Y-%m-%d").to_string();

  // 获取所有持仓基金的 ID
  let fund_ids: Vec<i64> = sqlx::query_scalar(
    r#"
    SELECT DISTINCT p.fund_id
    FROM positions p
    WHERE p.total_shares > 0
    "#,
  )
  .fetch_all(pool)
  .await
  .map_err(|e| {
    error!(error = %e, "获取持仓基金ID失败");
    e.to_string()
  })?;

  for fund_id in fund_ids {
    // 检查该日期是否有记录
    let has_record: bool = sqlx::query_scalar(
      "SELECT EXISTS(SELECT 1 FROM estimated_nav_history WHERE fund_id = ? AND date = ?)",
    )
    .bind(fund_id)
    .bind(&date_str)
    .fetch_one(pool)
    .await
    .map_err(|e| {
      error!(error = %e, "检查记录失败");
      e.to_string()
    })?;

    if has_record {
      // 已有记录，删除该日期的估算净值
      sqlx::query(
        r#"
        DELETE FROM estimated_nav_history
        WHERE fund_id = ? AND date = ?
        "#,
      )
      .bind(fund_id)
      .bind(&date_str)
      .execute(pool)
      .await
      .map_err(|e| {
        error!(error = %e, "删除估算净值记录失败");
        e.to_string()
      })?;
    }
  }

  info!(date = %date_str, "已标记估算净值缺失");
  Ok(())
}

/// 获取所有持仓基金的代码列表
async fn get_position_fund_codes(pool: &DbPool) -> Result<Vec<String>, String> {
  let rows = sqlx::query(
    r#"
    SELECT DISTINCT f.code
    FROM positions p
    JOIN funds f ON p.fund_id = f.id
    WHERE p.total_shares > 0
    "#,
  )
  .fetch_all(pool)
  .await
  .map_err(|e| {
    error!(error = %e, "获取持仓基金列表失败");
    e.to_string()
  })?;

  Ok(rows.into_iter().map(|row| row.get("code")).collect())
}

/// 批量更新估算净值
async fn batch_update_estimate_nav(pool: &DbPool) -> Result<(), String> {
  info!("开始批量更新估算净值");

  let codes = get_position_fund_codes(pool).await?;
  if codes.is_empty() {
    info!("没有持仓基金，跳过更新");
    return Ok(());
  }

  let client = EastmoneyClient::new();
  let today = Local::now().format("%Y-%m-%d").to_string();
  let mut success_count = 0;
  let mut fail_count = 0;

  for code in &codes {
    // 获取基金 ID
    let fund_id: Option<i64> = sqlx::query_scalar("SELECT id FROM funds WHERE code = ?")
      .bind(code)
      .fetch_optional(pool)
      .await
      .map_err(|e| {
        error!(error = %e, code = %code, "查询基金ID失败");
        e.to_string()
      })?;

    let Some(fund_id) = fund_id else {
      warn!(code = %code, "基金不存在，跳过");
      continue;
    };

    // 获取实时估值
    match client.get_fund_realtime(code).await {
      Ok(realtime) => {
        let estimate_nav: Option<f64> = realtime.gsz.parse().ok();
        let estimate_growth_rate: Option<f64> = realtime.gszzl.parse().ok();

        if let (Some(estimate_nav), Some(estimate_growth_rate)) =
          (estimate_nav, estimate_growth_rate)
        {
          // 写入估算净值
          sqlx::query(
            r#"
            INSERT INTO estimated_nav_history (fund_id, estimate_nav, estimate_growth_rate, estimate_time, date)
            VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(fund_id, date) DO UPDATE SET
                estimate_nav = excluded.estimate_nav,
                estimate_growth_rate = excluded.estimate_growth_rate,
                estimate_time = excluded.estimate_time
            "#,
          )
          .bind(fund_id)
          .bind(estimate_nav)
          .bind(estimate_growth_rate)
          .bind(&realtime.gztime)
          .bind(&today)
          .execute(pool)
          .await
          .map_err(|e| {
            error!(error = %e, code = %code, "写入估算净值失败");
            e.to_string()
          })?;

          success_count += 1;
          info!(code = %code, estimate_nav = estimate_nav, "估算净值更新成功");
        } else {
          warn!(code = %code, "解析估算净值失败");
          fail_count += 1;
        }
      }
      Err(e) => {
        error!(code = %code, error = %e, "获取实时估值失败");
        fail_count += 1;
      }
    }

    // 避免请求过快
    time::sleep(Duration::from_millis(500)).await;
  }

  info!(
    success = success_count,
    fail = fail_count,
    "批量更新估算净值完成"
  );
  Ok(())
}

/// 计算下一个交易日的 15:00
/// 返回 None 表示无法找到下一个交易日（交易日历配置异常）
fn next_trading_day_15_00() -> Option<chrono::DateTime<Local>> {
  let now = Local::now();
  let today = now.date_naive();

  // 今天 15:00
  let today_15_00 = today.and_hms_opt(15, 0, 0)?;
  let today_15_00 = Local.from_local_datetime(&today_15_00).single()?;

  // 如果今天是交易日且还没到15:00，返回今天的15:00
  let today_str = today.format("%Y-%m-%d").to_string();
  if is_trading_day(&today_str) && now < today_15_00 {
    return Some(today_15_00);
  }

  // 否则找下一个交易日的15:00
  let mut next_date = today.succ_opt()?;
  let mut next_str = next_date.format("%Y-%m-%d").to_string();

  // 安全上限：最多向前查找 30 天（最长法定假期约 15 天，30 天足够覆盖）
  let max_iterations = 30;
  let mut iterations = 0;

  while !is_trading_day(&next_str) && iterations < max_iterations {
    next_date = next_date.succ_opt()?;
    next_str = next_date.format("%Y-%m-%d").to_string();
    iterations += 1;
  }

  // 如果超过上限仍未找到交易日，说明交易日历有严重问题
  if iterations >= max_iterations {
    error!("无法找到下一个交易日，请检查交易日历配置，24小时后重试");
    return None;
  }

  let next_15_00 = next_date.and_hms_opt(15, 0, 0)?;
  Local.from_local_datetime(&next_15_00).single()
}

/// 启动定时任务
pub async fn start_scheduler(pool: DbPool) -> CancellationToken {
  info!("启动定时任务");

  let cancel_token = CancellationToken::new();
  let cancel_token_clone = cancel_token.clone();

  // 检查并补救最近几天的估算净值
  if let Err(e) = check_and_remediate_estimates(&pool).await {
    error!(error = %e, "检查补救估算净值失败");
  }

  // 启动定时任务循环
  tokio::spawn(async move {
    loop {
      let now = Local::now();

      // 计算下次运行时间，如果失败则等待 24 小时后重试
      let wait_duration = match next_trading_day_15_00() {
        Some(next_run) => {
          let duration = (next_run - now).to_std().unwrap_or(Duration::from_secs(0));
          info!(
            next_run = %next_run.format("%Y-%m-%d %H:%M:%S"),
            wait_seconds = duration.as_secs(),
            "等待下一次更新"
          );
          duration
        }
        None => {
          warn!("无法计算下次更新时间，24小时后重试");
          Duration::from_secs(86400)
        }
      };

      // 使用可取消的 sleep
      tokio::select! {
        _ = cancel_token_clone.cancelled() => {
          info!("调度器收到关闭信号，正在退出");
          break;
        }
        _ = time::sleep(wait_duration) => {
          // 执行更新
          if let Err(e) = batch_update_estimate_nav(&pool).await {
            error!(error = %e, "定时更新失败");
          }
        }
      }
    }
  });

  info!("定时任务已启动");
  cancel_token
}

// =====================================================
// 数据自检功能
// =====================================================

#[derive(Debug, Clone)]
pub struct SelfCheckResult {
  pub watchlist_synced: i32,
  pub nav_history_synced: i32,
  pub estimate_nav_synced: i32,
  pub message: String,
}

/// 获取当前时间字符串
fn get_current_time_str() -> String {
  chrono::Local::now().format("%Y-%m-%d %H:%M:%S").to_string()
}

/// 检查是否需要执行自检
async fn should_run_self_check(pool: &DbPool) -> Result<bool, String> {
  let enabled: Option<String> =
    sqlx::query_scalar("SELECT value FROM settings WHERE key = 'self_check_enabled'")
      .fetch_optional(pool)
      .await
      .map_err(|e| format!("查询设置失败: {}", e))?;

  if enabled.as_deref() != Some("true") {
    info!("自检功能已禁用");
    return Ok(false);
  }

  let last_time: Option<String> =
    sqlx::query_scalar("SELECT value FROM settings WHERE key = 'self_check_last_time'")
      .fetch_optional(pool)
      .await
      .map_err(|e| format!("查询上次执行时间失败: {}", e))?;

  let last_result: Option<String> =
    sqlx::query_scalar("SELECT value FROM settings WHERE key = 'self_check_last_result'")
      .fetch_optional(pool)
      .await
      .map_err(|e| format!("查询上次执行结果失败: {}", e))?;

  // 如果没有执行记录，执行
  if last_time.is_none() || last_time.as_deref() == Some("") {
    return Ok(true);
  }

  // 如果上次失败，执行
  if last_result.as_deref() != Some("success") {
    return Ok(true);
  }

  // 如果上次成功但超过24小时，执行
  if let Some(time_str) = last_time {
    if let Ok(last_dt) = chrono::NaiveDateTime::parse_from_str(&time_str, "%Y-%m-%d %H:%M:%S") {
      let now = chrono::Local::now().naive_local();
      let duration = now.signed_duration_since(last_dt);
      if duration.num_hours() >= 24 {
        return Ok(true);
      }
    }
  }

  info!("自检：距上次成功执行不足24小时，跳过");
  Ok(false)
}

/// 更新自检执行时间和结果
async fn update_self_check_status(pool: &DbPool, result: &SelfCheckResult) -> Result<(), String> {
  let now = get_current_time_str();

  sqlx::query("UPDATE settings SET value = ?, updated_at = datetime('now', 'localtime') WHERE key = 'self_check_last_time'")
        .bind(&now)
        .execute(pool)
        .await
        .map_err(|e| format!("更新自检时间失败: {}", e))?;

  let result_str = if result.message.is_empty() {
    "success"
  } else {
    "fail"
  };

  sqlx::query("UPDATE settings SET value = ?, updated_at = datetime('now', 'localtime') WHERE key = 'self_check_last_result'")
        .bind(result_str)
        .execute(pool)
        .await
        .map_err(|e| format!("更新自检结果失败: {}", e))?;

  Ok(())
}

/// 同步持仓基金到关注列表
async fn sync_watchlist_for_positions(pool: &DbPool) -> Result<i32, String> {
  info!("开始同步关注列表");

  let result = sqlx::query(
    r#"
        INSERT OR IGNORE INTO watchlist (fund_id)
        SELECT DISTINCT p.fund_id
        FROM positions p
        WHERE p.total_shares > 0
        AND NOT EXISTS (SELECT 1 FROM watchlist w WHERE w.fund_id = p.fund_id)
        "#,
  )
  .execute(pool)
  .await
  .map_err(|e| format!("同步关注列表失败: {}", e))?;

  let rows_affected = result.rows_affected();
  info!(count = rows_affected, "关注列表同步完成");
  Ok(rows_affected as i32)
}

/// 补全单个基金的净值历史
async fn sync_nav_history_for_fund(
  pool: &DbPool,
  client: &EastmoneyClient,
  fund_id: i64,
  fund_code: &str,
) -> Result<i32, String> {
  // 获取该基金最早交易日期
  let earliest_transaction_date: Option<String> =
    sqlx::query_scalar("SELECT MIN(date) FROM transactions WHERE fund_id = ?")
      .bind(fund_id)
      .fetch_optional(pool)
      .await
      .map_err(|e| format!("查询最早交易日期失败: {}", e))?;

  let Some(tx_date) = earliest_transaction_date else {
    return Ok(0);
  };

  // 获取本地 nav_history 最早日期
  let local_earliest_date: Option<String> =
    sqlx::query_scalar("SELECT MIN(date) FROM confirmed_nav_history WHERE fund_id = ?")
      .bind(fund_id)
      .fetch_optional(pool)
      .await
      .map_err(|e| format!("查询本地最早日期失败: {}", e))?;

  // 如果本地已有记录，且最早日期 <= 交易最早日期，无需补全
  if let Some(local_date) = &local_earliest_date {
    if local_date <= &tx_date {
      return Ok(0);
    }
  }

  // 需要从 API 获取净值历史
  // 先获取总页数（东方财富API默认返回29条，我们需要获取更多）
  let mut page = 1;
  let mut total_synced = 0;
  let max_pages = 50; // 限制最多50页，避免长时间等待

  while page <= max_pages {
    let records = match client.get_nav_history(fund_code, page, 100).await {
      Ok(r) => r,
      Err(e) => {
        error!(code = fund_code, page = page, error = %e, "获取净值历史失败");
        break;
      }
    };

    if records.is_empty() {
      break;
    }

    for record in &records {
      sqlx::query(
        r#"
                INSERT INTO confirmed_nav_history (fund_id, nav, acc_nav, date, growth_rate)
                VALUES (?, ?, ?, ?, ?)
                ON CONFLICT(fund_id, date) DO UPDATE SET
                    nav = excluded.nav,
                    acc_nav = excluded.acc_nav,
                    growth_rate = excluded.growth_rate
                "#,
      )
      .bind(fund_id)
      .bind(record.nav)
      .bind(record.acc_nav)
      .bind(&record.date)
      .bind(record.growth_rate)
      .execute(pool)
      .await
      .map_err(|e| {
        warn!(error = %e, fund_id = fund_id, date = %record.date, "插入净值历史失败");
        e
      })
      .ok();
    }

    total_synced += records.len();

    // 检查是否已经获取到了交易最早日期之前的数据
    if let Some(first_record_date) = records.last() {
      if first_record_date.date < tx_date {
        // 已经获取到足够早的数据
        break;
      }
    }

    page += 1;
    time::sleep(Duration::from_millis(300)).await;
  }

  info!(code = fund_code, count = total_synced, "净值历史同步完成");
  Ok(total_synced as i32)
}

/// 同步所有持仓基金的净值历史
async fn sync_nav_history_for_all_funds(pool: &DbPool) -> Result<i32, String> {
  info!("开始同步净值历史");

  let client = EastmoneyClient::new();

  // 获取所有持仓基金
  let rows = sqlx::query(
    r#"
        SELECT DISTINCT p.fund_id, f.code
        FROM positions p
        JOIN funds f ON p.fund_id = f.id
        WHERE p.total_shares > 0
        "#,
  )
  .fetch_all(pool)
  .await
  .map_err(|e| format!("获取持仓基金失败: {}", e))?;

  let mut total_synced = 0;

  for row in rows {
    let fund_id: i64 = row.get("fund_id");
    let fund_code: String = row.get("code");

    match sync_nav_history_for_fund(pool, &client, fund_id, &fund_code).await {
      Ok(count) => total_synced += count,
      Err(e) => {
        error!(fund_id = fund_id, error = %e, "同步净值历史失败");
      }
    }

    time::sleep(Duration::from_millis(300)).await;
  }

  info!(total_count = total_synced, "净值历史同步完成");
  Ok(total_synced)
}

/// 检查并同步估算净值（仅在15:00后执行）
async fn sync_estimate_nav(pool: &DbPool) -> Result<i32, String> {
  let now = chrono::Local::now();
  let hour: u32 = now.format("%H").to_string().parse().unwrap_or(0);
  let weekday = now.weekday();

  // 检查是否是交易时间（15:00后且非周末）
  let is_trading_time =
    weekday != chrono::Weekday::Sat && weekday != chrono::Weekday::Sun && hour >= 15;

  if !is_trading_time {
    info!("非交易时间（15:00前或周末），跳过估算净值同步");
    return Ok(0);
  }

  info!("交易时间（15:00后），开始同步估算净值");

  // 检查今日是否已同步过
  let today = now.format("%Y-%m-%d").to_string();
  let last_estimate_date: Option<String> =
    sqlx::query_scalar("SELECT value FROM settings WHERE key = 'last_estimate_nav_date'")
      .fetch_optional(pool)
      .await
      .map_err(|e| format!("查询上次估算净值日期失败: {}", e))?;

  if let Some(date) = last_estimate_date {
    if date == today {
      info!("今日估算净值已同步，跳过");
      return Ok(0);
    }
  }

  let client = EastmoneyClient::new();

  // 获取所有持仓基金
  let rows = sqlx::query(
    r#"
        SELECT DISTINCT p.fund_id, f.code
        FROM positions p
        JOIN funds f ON p.fund_id = f.id
        WHERE p.total_shares > 0
        "#,
  )
  .fetch_all(pool)
  .await
  .map_err(|e| format!("获取持仓基金失败: {}", e))?;

  let mut success_count = 0;

  for row in rows {
    let fund_id: i64 = row.get("fund_id");
    let fund_code: String = row.get("code");

    match client.get_fund_realtime(&fund_code).await {
      Ok(realtime) => {
        let estimate_nav: Option<f64> = realtime.gsz.parse().ok();
        let estimate_growth_rate: Option<f64> = realtime.gszzl.parse().ok();
        let nav_date = &realtime.jzrq;

        if let (Some(enav), Some(egrowth)) = (estimate_nav, estimate_growth_rate) {
          sqlx::query(
                        r#"
                        INSERT INTO estimated_nav_history (fund_id, estimate_nav, estimate_growth_rate, estimate_time, date)
                        VALUES (?, ?, ?, ?, ?)
                        ON CONFLICT(fund_id, date) DO UPDATE SET
                            estimate_nav = excluded.estimate_nav,
                            estimate_growth_rate = excluded.estimate_growth_rate,
                            estimate_time = excluded.estimate_time
                        "#,
                    )
                    .bind(fund_id)
                    .bind(enav)
                    .bind(egrowth)
                    .bind(&realtime.gztime)
                    .bind(nav_date)
                    .execute(pool)
                    .await
                    .map_err(|e| {
                      warn!(error = %e, fund_id = fund_id, date = %nav_date, "插入估算净值失败");
                      e
                    })
                    .ok();

          success_count += 1;
        }
      }
      Err(e) => {
        error!(code = fund_code, error = %e, "获取实时估算失败");
      }
    }

    time::sleep(Duration::from_millis(300)).await;
  }

  // 更新今日估算净值同步日期
  sqlx::query("UPDATE settings SET value = ?, updated_at = datetime('now', 'localtime') WHERE key = 'last_estimate_nav_date'")
        .bind(&today)
        .execute(pool)
        .await
        .map_err(|e| {
          warn!(error = %e, "更新估算净值同步日期失败");
          e
        })
        .ok();

  info!(count = success_count, "估算净值同步完成");
  Ok(success_count)
}

/// 运行数据自检
pub async fn run_data_self_check(pool: DbPool) -> Result<SelfCheckResult, String> {
  use crate::commands::transaction::save_portfolio_snapshot_internal;

  info!("开始数据自检");

  // 检查是否需要执行自检
  if !should_run_self_check(&pool).await? {
    return Ok(SelfCheckResult {
      watchlist_synced: 0,
      nav_history_synced: 0,
      estimate_nav_synced: 0,
      message: "skipped".to_string(),
    });
  }

  let mut result = SelfCheckResult {
    watchlist_synced: 0,
    nav_history_synced: 0,
    estimate_nav_synced: 0,
    message: String::new(),
  };

  // 步骤1：同步关注列表
  match sync_watchlist_for_positions(&pool).await {
    Ok(count) => result.watchlist_synced = count,
    Err(e) => {
      error!(error = %e, "同步关注列表失败");
      result
        .message
        .push_str(&format!("关注列表同步失败: {}; ", e));
    }
  }

  // 步骤2：同步净值历史
  match sync_nav_history_for_all_funds(&pool).await {
    Ok(count) => result.nav_history_synced = count,
    Err(e) => {
      error!(error = %e, "同步净值历史失败");
      result
        .message
        .push_str(&format!("净值历史同步失败: {}; ", e));
    }
  }

  // 步骤2.5：同步净值后立即更新今天快照
  // 这确保即使 fill_missing_snapshots 没有完全处理，今天的快照也会被更新
  if result.nav_history_synced > 0 {
    match save_portfolio_snapshot_internal(&pool).await {
      Ok(_) => {
        info!("净值同步后已更新今天快照");
      }
      Err(e) => {
        error!(error = %e, "更新今天快照失败");
        result
          .message
          .push_str(&format!("更新今天快照失败: {}; ", e));
      }
    }
  }

  // 步骤3：同步估算净值（仅15:00后）
  match sync_estimate_nav(&pool).await {
    Ok(count) => result.estimate_nav_synced = count,
    Err(e) => {
      error!(error = %e, "同步估算净值失败");
      result
        .message
        .push_str(&format!("估算净值同步失败: {}; ", e));
    }
  }

  // 步骤4：补全和更新历史快照
  match fill_missing_snapshots(&pool).await {
    Ok(count) => {
      if count > 0 {
        info!(processed = count, "已处理历史快照");
      }
    }
    Err(e) => {
      error!(error = %e, "处理历史快照失败");
    }
  }

  // 更新自检状态
  if let Err(e) = update_self_check_status(&pool, &result).await {
    error!(error = %e, "更新自检状态失败");
  }

  if result.message.is_empty() {
    info!(
      watchlist = result.watchlist_synced,
      nav_history = result.nav_history_synced,
      estimate_nav = result.estimate_nav_synced,
      "数据自检完成"
    );
  } else {
    warn!(message = %result.message, "数据自检部分完成");
  }

  Ok(result)
}

#[derive(Debug, Clone, serde::Serialize, serde:: Deserialize)]
pub struct SelfCheckResultVO {
  pub watchlist_synced: i32,
  pub nav_history_synced: i32,
  pub estimate_nav_synced: i32,
  pub message: String,
}

#[tauri::command]
#[instrument(skip(pool))]
pub async fn trigger_self_check(pool: State<'_, DbPool>) -> Result<SelfCheckResultVO, String> {
  info!("手动触发数据自检");

  // 重置自检时间，强制执行
  sqlx::query("UPDATE settings SET value = '' WHERE key = 'self_check_last_time'")
    .execute(&*pool)
    .await
    .map_err(|e| {
      warn!(error = %e, "重置自检时间失败");
      e
    })
    .ok();

  let result = run_data_self_check(pool.inner().clone()).await?;

  Ok(SelfCheckResultVO {
    watchlist_synced: result.watchlist_synced,
    nav_history_synced: result.nav_history_synced,
    estimate_nav_synced: result.estimate_nav_synced,
    message: result.message,
  })
}

/// 修复已有数据的空时间戳
pub async fn fix_null_timestamps(pool: &DbPool) -> Result<i32, String> {
  info!("开始修复空时间戳");

  let mut total_fixed = 0;

  // 修复 confirmed_nav_history 空时间戳
  let result = sqlx::query(
    r#"
        UPDATE confirmed_nav_history SET
            created_at = datetime('now', 'localtime'),
            updated_at = datetime('now', 'localtime')
        WHERE created_at IS NULL OR updated_at IS NULL
        "#,
  )
  .execute(pool)
  .await
  .map_err(|e| format!("修复 confirmed_nav_history 时间戳失败: {}", e))?;

  let nav_count = result.rows_affected() as i32;
  total_fixed += nav_count;

  // 修复 transactions 空时间戳
  let result = sqlx::query(
    r#"
        UPDATE transactions SET
            created_at = datetime('now', 'localtime'),
            updated_at = datetime('now', 'localtime')
        WHERE created_at IS NULL OR updated_at IS NULL
        "#,
  )
  .execute(pool)
  .await
  .map_err(|e| format!("修复 transactions 时间戳失败: {}", e))?;

  let tx_count = result.rows_affected() as i32;
  total_fixed += tx_count;

  // 修复 portfolio_snapshots 空时间戳
  let result = sqlx::query(
    r#"
        UPDATE portfolio_snapshots SET
            created_at = datetime('now', 'localtime'),
            updated_at = datetime('now', 'localtime')
        WHERE created_at IS NULL OR updated_at IS NULL
        "#,
  )
  .execute(pool)
  .await
  .map_err(|e| format!("修复 portfolio_snapshots 时间戳失败: {}", e))?;

  let ps_count = result.rows_affected() as i32;
  total_fixed += ps_count;

  info!(
    nav_history = nav_count,
    transactions = tx_count,
    portfolio_snapshots = ps_count,
    total = total_fixed,
    "修复空时间戳完成"
  );

  Ok(total_fixed)
}

/// 修复 today_profit 数据：由于 NOT NULL 约束，不再设置为 NULL
pub async fn fix_today_profit_data(_pool: &DbPool) -> Result<i32, String> {
  info!("开始修复 today_profit 数据");

  // 由于数据库有 NOT NULL 约束，today_profit 不能为 NULL
  // 现在使用 0.0 代替，不再需要此修复
  // 保留函数以保持兼容性

  info!("无需修复，today_profit 使用 0.0 表示无收益");

  Ok(0)
}

/// 补全和更新投资组合快照数据
pub async fn fill_missing_snapshots(pool: &DbPool) -> Result<i32, String> {
  use crate::commands::transaction::save_snapshot_for_date;

  info!("开始补全和更新投资组合快照");

  // 获取第一笔交易的日期
  let first_transaction_date: Option<String> =
    sqlx::query_scalar("SELECT MIN(date) FROM transactions")
      .fetch_optional(pool)
      .await
      .map_err(|e| format!("获取第一笔交易日期失败: {}", e))?;

  let Some(first_date) = first_transaction_date else {
    info!("没有交易记录，无需补全快照");
    return Ok(0);
  };

  // 获取今天（遍历到今天，包括今天）
  let today = chrono::Local::now()
    .date_naive()
    .format("%Y-%m-%d")
    .to_string();

  // 遍历从第一笔交易到今天
  let start_date = chrono::NaiveDate::parse_from_str(&first_date, "%Y-%m-%d")
    .map_err(|e| format!("日期格式错误: {}", e))?;
  let end_date = chrono::NaiveDate::parse_from_str(&today, "%Y-%m-%d")
    .map_err(|e| format!("日期格式错误: {}", e))?;

  let mut processed_count = 0;
  let mut current_date = start_date;

  while current_date <= end_date {
    let date_str = current_date.format("%Y-%m-%d").to_string();

    // 使用交易日历判断是否为交易日
    let is_trading = is_trading_day(&date_str);

    if is_trading {
      // 检查该日期是否有任何持仓基金的净值记录
      let has_nav_records: bool = sqlx::query_scalar(
        r#"
        SELECT EXISTS(
          SELECT 1 FROM confirmed_nav_history cnh
          JOIN positions p ON cnh.fund_id = p.fund_id
          WHERE cnh.date = ? AND p.total_shares > 0
        )
        "#,
      )
      .bind(&date_str)
      .fetch_one(pool)
      .await
      .map_err(|e| format!("检查净值记录失败: {}", e))?;

      if has_nav_records {
        // 检查快照是否需要创建或更新
        let snapshot_exists: bool =
          sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM portfolio_snapshots WHERE date = ?)")
            .bind(&date_str)
            .fetch_one(pool)
            .await
            .map_err(|e| format!("检查快照存在性失败: {}", e))?;

        // 检查快照中 today_profit 是否与当前净值记录匹配
        // 简化逻辑：如果快照存在但某些基金有新的净值记录，重新计算
        let needs_update = if snapshot_exists {
          // 检查快照之后是否有新的净值入库
          let snapshot_updated_at: Option<String> =
            sqlx::query_scalar("SELECT updated_at FROM portfolio_snapshots WHERE date = ?")
              .bind(&date_str)
              .fetch_optional(pool)
              .await
              .map_err(|e| format!("获取快照更新时间失败: {}", e))?;

          if let Some(updated_at) = snapshot_updated_at {
            // 检查是否有在快照更新后入库的净值
            let has_new_nav: bool = sqlx::query_scalar(
              r#"
              SELECT EXISTS(
                SELECT 1 FROM confirmed_nav_history cnh
                JOIN positions p ON cnh.fund_id = p.fund_id
                WHERE cnh.date = ? AND p.total_shares > 0
                AND cnh.updated_at > ?
              )
              "#,
            )
            .bind(&date_str)
            .bind(&updated_at)
            .fetch_one(pool)
            .await
            .map_err(|e| format!("检查新净值记录失败: {}", e))?;

            has_new_nav
          } else {
            true // 快照没有 updated_at，需要更新
          }
        } else {
          true // 快照不存在，需要创建
        };

        if needs_update {
          match save_snapshot_for_date(pool, &date_str).await {
            Ok(_) => {
              processed_count += 1;
              if snapshot_exists {
                info!(date = %date_str, "已更新快照");
              } else {
                info!(date = %date_str, "已创建快照");
              }
            }
            Err(e) => {
              error!(error = %e, date = %date_str, "保存快照失败");
            }
          }
        }
      }
    }

    current_date = match current_date.succ_opt() {
      Some(d) => d,
      None => break,
    };
  }

  info!(count = processed_count, "补全和更新快照完成");

  Ok(processed_count)
}
