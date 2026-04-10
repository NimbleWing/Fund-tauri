use crate::database::models::{
  DailyFundProfit, Fund, PortfolioSnapshot, PortfolioSummary, Position, PositionWithFund,
  Transaction, TransactionInput,
};
use crate::database::DbPool;
use crate::services::is_trading_day;
use crate::validation::{validate_amount, validate_date, validate_nav, validate_shares};
use sqlx::Row;
use tauri::State;
use tracing::{debug, error, info, instrument};

#[tauri::command]
#[instrument(skip(pool), fields(fund_id = input.fund_id, r#type = %input.r#type, amount = input.amount))]
pub async fn add_transaction(
  input: TransactionInput,
  pool: State<'_, DbPool>,
) -> Result<Transaction, String> {
  info!("添加交易");

  // 输入验证
  validate_nav(input.nav)?;
  validate_amount(input.amount)?;
  validate_date(&input.date)?;
  if let Some(shares) = input.shares {
    validate_shares(shares)?;
  }
  if !["buy", "sell", "dividend"].contains(&input.r#type.as_str()) {
    return Err("交易类型必须是买入、卖出或分红".to_string());
  }
  if input.amount <= 0.0 {
    return Err("金额必须大于0".to_string());
  }
  if !["buy", "sell", "dividend"].contains(&input.r#type.as_str()) {
    return Err("交易类型必须是买入(buy)、卖出(sell)或分红(dividend)".to_string());
  }
  if input.date.is_empty() {
    return Err("日期不能为空".to_string());
  }

  let mut tx = pool.begin().await.map_err(|e| {
    error!(error = %e, "开始数据库事务失败");
    e.to_string()
  })?;

  // 自动计算手续费：手续费 = 买入金额 - 确认份额 × 确认净值
  let fee = match input.fee {
    Some(f) if f > 0.0 => f,
    _ => {
      if let Some(shares) = input.shares {
        let confirmed_amount = shares * input.nav;
        let calculated_fee = input.amount - confirmed_amount;
        if calculated_fee > 0.0 {
          calculated_fee
        } else {
          0.0
        }
      } else {
        0.0
      }
    }
  };

  debug!(fee = fee, shares = ?input.shares, nav = input.nav, "计算手续费");

  let result = sqlx::query(
    r#"
        INSERT INTO transactions (fund_id, type, amount, shares, nav, fee, date, note)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        RETURNING *
        "#,
  )
  .bind(input.fund_id)
  .bind(&input.r#type)
  .bind(input.amount)
  .bind(input.shares)
  .bind(input.nav)
  .bind(fee)
  .bind(&input.date)
  .bind(&input.note)
  .fetch_one(&mut *tx)
  .await
  .map_err(|e| {
    error!(error = %e, "插入交易失败");
    e.to_string()
  })?;

  let shares_change = input.shares.unwrap_or(input.amount / input.nav);

  if input.r#type == "buy" {
    info!(shares = shares_change, "更新持仓(买入)");
    sqlx::query(
      r#"
            INSERT INTO positions (fund_id, total_shares, cost_amount)
            VALUES (?, ?, ?)
            ON CONFLICT(fund_id) DO UPDATE SET
                total_shares = total_shares + ?,
                cost_amount = cost_amount + ?,
                updated_at = datetime('now', 'localtime')
            "#,
    )
    .bind(input.fund_id)
    .bind(shares_change)
    .bind(input.amount)
    .bind(shares_change)
    .bind(input.amount)
    .execute(&mut *tx)
    .await
    .map_err(|e| {
      error!(error = %e, "更新持仓失败");
      e.to_string()
    })?;

    // 自动添加到关注列表
    sqlx::query("INSERT OR IGNORE INTO watchlist (fund_id) VALUES (?)")
      .bind(input.fund_id)
      .execute(&mut *tx)
      .await
      .map_err(|e| {
        error!(error = %e, "自动添加关注失败");
        e.to_string()
      })?;
  } else if input.r#type == "sell" {
    info!(shares = shares_change, "更新持仓(卖出)");

    // 检查当前持仓份额是否足够
    let current_shares: Option<f64> =
      sqlx::query_scalar("SELECT total_shares FROM positions WHERE fund_id = ?")
        .bind(input.fund_id)
        .fetch_optional(&mut *tx)
        .await
        .map_err(|e| {
          error!(error = %e, "查询当前持仓失败");
          e.to_string()
        })?;

    if current_shares.is_none() || current_shares.unwrap() < shares_change {
      return Err("卖出份额不足，当前持仓份额不足".to_string());
    }

    let result_update = sqlx::query(
      r#"
            UPDATE positions SET
                total_shares = total_shares - ?,
                cost_amount = CASE 
                    WHEN total_shares - ? <= 0 THEN 0
                    ELSE cost_amount * (total_shares - ?) / total_shares
                END,
                updated_at = datetime('now', 'localtime')
            WHERE fund_id = ? AND total_shares >= ? AND total_shares > 0
            "#,
    )
    .bind(shares_change)
    .bind(shares_change)
    .bind(shares_change)
    .bind(input.fund_id)
    .bind(shares_change)
    .execute(&mut *tx)
    .await
    .map_err(|e| {
      error!(error = %e, "更新持仓失败");
      e.to_string()
    })?;

    if result_update.rows_affected() == 0 {
      return Err("卖出份额不足，更新持仓失败".to_string());
    }
  }

  tx.commit().await.map_err(|e| {
    error!(error = %e, "提交事务失败");
    e.to_string()
  })?;

  let transaction = Transaction {
    id: result.get("id"),
    fund_id: result.get("fund_id"),
    r#type: result.get("type"),
    amount: result.get("amount"),
    shares: result.get("shares"),
    nav: result.get("nav"),
    fee: result.get("fee"),
    date: result.get("date"),
    note: result.get("note"),
    created_at: result.get("created_at"),
    updated_at: result.get("updated_at"),
  };

  info!(id = transaction.id, "添加交易成功");
  Ok(transaction)
}

#[tauri::command]
#[instrument(skip(pool), fields(fund_id = ?fund_id, r#type = ?r#type))]
pub async fn get_transactions(
  fund_id: Option<i64>,
  r#type: Option<String>,
  pool: State<'_, DbPool>,
) -> Result<Vec<Transaction>, String> {
  info!("获取交易记录");

  let mut query = String::from("SELECT * FROM transactions WHERE 1=1");
  let mut bindings: Vec<String> = Vec::new();

  if let Some(id) = fund_id {
    query.push_str(" AND fund_id = ?");
    bindings.push(id.to_string());
  }

  if let Some(t) = &r#type {
    query.push_str(" AND type = ?");
    bindings.push(t.clone());
  }

  query.push_str(" ORDER BY date DESC");

  debug!(query = %query, "构建查询");

  let mut q = sqlx::query_as::<_, Transaction>(&query);
  for binding in &bindings {
    q = q.bind(binding);
  }

  let transactions = q.fetch_all(&*pool).await.map_err(|e| {
    error!(error = %e, "获取交易记录失败");
    e.to_string()
  })?;

  info!(count = transactions.len(), "获取交易记录成功");
  Ok(transactions)
}

#[tauri::command]
#[instrument(skip(pool), fields(id = id))]
pub async fn delete_transaction(id: i64, pool: State<'_, DbPool>) -> Result<(), String> {
  info!("删除交易记录");

  // 开启事务处理所有操作
  let mut tx_pool = pool.begin().await.map_err(|e| {
    error!(error = %e, "开始数据库事务失败");
    e.to_string()
  })?;

  // 在事务内查询被删除的交易记录
  let transaction = sqlx::query_as::<_, Transaction>("SELECT * FROM transactions WHERE id = ?")
    .bind(id)
    .fetch_optional(&mut *tx_pool)
    .await
    .map_err(|e| {
      error!(error = %e, "查询交易记录失败");
      e.to_string()
    })?;

  if let Some(tx) = transaction {
    let shares = tx.shares.unwrap_or(tx.amount / tx.nav);

    // 删除交易记录
    sqlx::query("DELETE FROM transactions WHERE id = ?")
      .bind(id)
      .execute(&mut *tx_pool)
      .await
      .map_err(|e| {
        error!(error = %e, "删除交易记录失败");
        e.to_string()
      })?;

    // 逆向更新持仓
    if tx.r#type == "buy" {
      sqlx::query(
        r#"
        UPDATE positions SET
            total_shares = total_shares - ?,
            cost_amount = cost_amount - ?,
            updated_at = datetime('now', 'localtime')
        WHERE fund_id = ?
        "#,
      )
      .bind(shares)
      .bind(tx.amount)
      .bind(tx.fund_id)
      .execute(&mut *tx_pool)
      .await
      .map_err(|e| {
        error!(error = %e, "更新持仓失败");
        e.to_string()
      })?;
    } else if tx.r#type == "sell" {
      sqlx::query(
        r#"
        UPDATE positions SET
            total_shares = total_shares + ?,
            cost_amount = CASE
                WHEN total_shares <= 0 THEN cost_amount
                ELSE cost_amount * (total_shares + ?) / total_shares
            END,
            updated_at = datetime('now', 'localtime')
        WHERE fund_id = ?
        "#,
      )
      .bind(shares)
      .bind(shares)
      .bind(tx.fund_id)
      .execute(&mut *tx_pool)
      .await
      .map_err(|e| {
        error!(error = %e, "更新持仓失败");
        e.to_string()
      })?;
    }

    // 删除后如果持仓为0，删除持仓记录
    sqlx::query("DELETE FROM positions WHERE fund_id = ? AND total_shares <= 0")
      .bind(tx.fund_id)
      .execute(&mut *tx_pool)
      .await
      .map_err(|e| {
        error!(error = %e, "清理空持仓失败");
        e.to_string()
      })?;
  }

  tx_pool.commit().await.map_err(|e| {
    error!(error = %e, "提交事务失败");
    e.to_string()
  })?;

  info!(id = id, "删除交易记录成功");
  Ok(())
}

#[tauri::command]
#[instrument(skip(pool), fields(id = id, fund_id = input.fund_id, r#type = %input.r#type, amount = input.amount))]
pub async fn update_transaction(
  id: i64,
  input: TransactionInput,
  pool: State<'_, DbPool>,
) -> Result<Transaction, String> {
  info!("更新交易记录");
  let mut tx = pool.begin().await.map_err(|e| {
    error!(error = %e, "开始数据库事务失败");
    e.to_string()
  })?;

  // 查询旧交易数据
  let old_transaction = sqlx::query_as::<_, Transaction>("SELECT * FROM transactions WHERE id = ?")
    .bind(id)
    .fetch_optional(&mut *tx)
    .await
    .map_err(|e| {
      error!(error = %e, "查询旧交易失败");
      e.to_string()
    })?
    .ok_or_else(|| "交易记录不存在".to_string())?;

  let old_shares = old_transaction
    .shares
    .unwrap_or(old_transaction.amount / old_transaction.nav);

  // 撤销旧交易对持仓的影响
  if old_transaction.r#type == "buy" {
    info!(shares = old_shares, "撤销旧持仓(买入)");
    sqlx::query(
      r#"
            UPDATE positions SET
                total_shares = total_shares - ?,
                cost_amount = cost_amount - ?,
                updated_at = datetime('now', 'localtime')
            WHERE fund_id = ?
            "#,
    )
    .bind(old_shares)
    .bind(old_transaction.amount)
    .bind(old_transaction.fund_id)
    .execute(&mut *tx)
    .await
    .map_err(|e| {
      error!(error = %e, "撤销旧持仓失败");
      e.to_string()
    })?;
  } else if old_transaction.r#type == "sell" {
    info!(shares = old_shares, "撤销旧持仓(卖出)");
    sqlx::query(
      r#"
            UPDATE positions SET
                total_shares = total_shares + ?,
                cost_amount = CASE
                    WHEN total_shares <= 0 THEN 0
                    ELSE cost_amount * (total_shares + ?) / total_shares
                END,
                updated_at = datetime('now', 'localtime')
            WHERE fund_id = ?
            "#,
    )
    .bind(old_shares)
    .bind(old_shares)
    .bind(old_transaction.fund_id)
    .execute(&mut *tx)
    .await
    .map_err(|e| {
      error!(error = %e, "撤销旧持仓失败");
      e.to_string()
    })?;
  }

  // 自动计算手续费
  let fee = match input.fee {
    Some(f) if f > 0.0 => f,
    _ => {
      if let Some(shares) = input.shares {
        let confirmed_amount = shares * input.nav;
        let calculated_fee = input.amount - confirmed_amount;
        if calculated_fee > 0.0 {
          calculated_fee
        } else {
          0.0
        }
      } else {
        0.0
      }
    }
  };

  // 更新交易记录
  let result = sqlx::query(
    r#"
        UPDATE transactions 
        SET fund_id = ?, type = ?, amount = ?, shares = ?, nav = ?, fee = ?, date = ?, note = ?
        WHERE id = ?
        RETURNING *
        "#,
  )
  .bind(input.fund_id)
  .bind(&input.r#type)
  .bind(input.amount)
  .bind(input.shares)
  .bind(input.nav)
  .bind(fee)
  .bind(&input.date)
  .bind(&input.note)
  .bind(id)
  .fetch_one(&mut *tx)
  .await
  .map_err(|e| {
    error!(error = %e, "更新交易记录失败");
    e.to_string()
  })?;

  // 应用新交易对持仓的影响
  let new_shares = input.shares.unwrap_or(input.amount / input.nav);

  if input.r#type == "buy" {
    info!(shares = new_shares, "应用新持仓(买入)");
    sqlx::query(
      r#"
            INSERT INTO positions (fund_id, total_shares, cost_amount)
            VALUES (?, ?, ?)
            ON CONFLICT(fund_id) DO UPDATE SET
                total_shares = total_shares + ?,
                cost_amount = cost_amount + ?,
                updated_at = datetime('now', 'localtime')
            "#,
    )
    .bind(input.fund_id)
    .bind(new_shares)
    .bind(input.amount)
    .bind(new_shares)
    .bind(input.amount)
    .execute(&mut *tx)
    .await
    .map_err(|e| {
      error!(error = %e, "更新持仓失败");
      e.to_string()
    })?;
  } else if input.r#type == "sell" {
    info!(shares = new_shares, "应用新持仓(卖出)");

    // 检查当前持仓份额是否足够
    let current_shares: Option<f64> =
      sqlx::query_scalar("SELECT total_shares FROM positions WHERE fund_id = ?")
        .bind(input.fund_id)
        .fetch_optional(&mut *tx)
        .await
        .map_err(|e| {
          error!(error = %e, "查询当前持仓失败");
          e.to_string()
        })?;

    if current_shares.is_none() || current_shares.unwrap() < new_shares {
      return Err("卖出份额不足，当前持仓份额不足".to_string());
    }

    sqlx::query(
      r#"
            UPDATE positions SET
                total_shares = total_shares - ?,
                cost_amount = CASE 
                    WHEN total_shares - ? <= 0 THEN 0
                    ELSE cost_amount * (total_shares - ?) / total_shares
                END,
                updated_at = datetime('now', 'localtime')
            WHERE fund_id = ? AND total_shares >= ? AND total_shares > 0
            "#,
    )
    .bind(new_shares)
    .bind(new_shares)
    .bind(new_shares)
    .bind(input.fund_id)
    .bind(new_shares)
    .execute(&mut *tx)
    .await
    .map_err(|e| {
      error!(error = %e, "更新持仓失败");
      e.to_string()
    })?;
  }

  tx.commit().await.map_err(|e| {
    error!(error = %e, "提交事务失败");
    e.to_string()
  })?;

  let transaction = Transaction {
    id: result.get("id"),
    fund_id: result.get("fund_id"),
    r#type: result.get("type"),
    amount: result.get("amount"),
    shares: result.get("shares"),
    nav: result.get("nav"),
    fee: result.get("fee"),
    date: result.get("date"),
    note: result.get("note"),
    created_at: result.get("created_at"),
    updated_at: result.get("updated_at"),
  };

  info!(id = transaction.id, "更新交易成功");
  Ok(transaction)
}

#[tauri::command]
#[instrument(skip(pool))]
pub async fn get_positions(pool: State<'_, DbPool>) -> Result<Vec<PositionWithFund>, String> {
  info!("获取持仓列表");
  let rows = sqlx::query(
    r#"
        SELECT 
            p.id as p_id, p.fund_id, p.total_shares, p.cost_amount,
            (p.total_shares * COALESCE(cnh.nav, f.nav, 0)) as current_value,
            ((p.total_shares * COALESCE(cnh.nav, f.nav, 0)) - p.cost_amount) as profit_loss,
            CASE 
                WHEN p.cost_amount > 0 
                THEN (((p.total_shares * COALESCE(cnh.nav, f.nav, 0)) - p.cost_amount) / p.cost_amount) * 100
                ELSE 0 
            END as profit_rate,
            p.updated_at as p_updated_at,
            f.id as f_id, f.code, f.name, f.type, f.company, f.manager,
            COALESCE(cnh.nav, f.nav) as nav,
            COALESCE(cnh.acc_nav, f.acc_nav) as acc_nav,
            COALESCE(cnh.date, f.nav_date) as nav_date,
            f.created_at, f.updated_at
        FROM positions p
        JOIN funds f ON p.fund_id = f.id
        LEFT JOIN confirmed_nav_history cnh ON f.id = cnh.fund_id 
            AND cnh.date = (SELECT MAX(date) FROM confirmed_nav_history WHERE fund_id = f.id)
        WHERE p.total_shares > 0
        ORDER BY p.updated_at DESC
        "#,
  )
  .fetch_all(&*pool)
  .await
  .map_err(|e| {
    error!(error = %e, "获取持仓列表失败");
    e.to_string()
  })?;

  let positions: Vec<PositionWithFund> = rows
    .into_iter()
    .map(|row| {
      let position = Position {
        id: row.get("p_id"),
        fund_id: row.get("fund_id"),
        total_shares: row.get("total_shares"),
        cost_amount: row.get("cost_amount"),
        current_value: row.get("current_value"),
        profit_loss: row.get("profit_loss"),
        profit_rate: row.get("profit_rate"),
        updated_at: row.get("p_updated_at"),
      };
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
      PositionWithFund { position, fund }
    })
    .collect();

  info!(count = positions.len(), "获取持仓列表成功");
  Ok(positions)
}

#[tauri::command]
#[instrument(skip(pool))]
pub async fn get_portfolio_summary(pool: State<'_, DbPool>) -> Result<PortfolioSummary, String> {
  info!("获取投资组合摘要");
  let row = sqlx::query(
    r#"
        SELECT 
            COALESCE(CAST(SUM(p.total_shares * COALESCE(f.nav, 0)) AS REAL), 0.0) as total_assets,
            COALESCE(CAST(SUM(p.cost_amount) AS REAL), 0.0) as total_cost,
            COUNT(*) as fund_count
        FROM positions p
        JOIN funds f ON p.fund_id = f.id
        WHERE p.total_shares > 0
        "#,
  )
  .fetch_one(&*pool)
  .await
  .map_err(|e| {
    error!(error = %e, "获取投资组合摘要失败");
    e.to_string()
  })?;

  let total_assets: f64 = row.get("total_assets");
  let total_cost: f64 = row.get("total_cost");
  let total_profit_loss = total_assets - total_cost;
  let total_profit_rate = if total_cost > 0.0 {
    (total_profit_loss / total_cost) * 100.0
  } else {
    0.0
  };

  let summary = PortfolioSummary {
    total_assets,
    total_cost,
    total_profit_loss,
    total_profit_rate,
    fund_count: row.get("fund_count"),
    today_profit: None,
  };

  info!(
    total_assets = total_assets,
    total_cost = total_cost,
    "获取投资组合摘要成功"
  );
  Ok(summary)
}

#[tauri::command]
#[instrument(skip(pool))]
pub async fn save_portfolio_snapshot(pool: State<'_, DbPool>) -> Result<PortfolioSnapshot, String> {
  save_portfolio_snapshot_internal(&pool).await
}

/// 保存指定日期的投资组合快照（内部函数）
pub async fn save_snapshot_for_date(
  pool: &DbPool,
  date: &str,
) -> Result<PortfolioSnapshot, String> {
  info!(date = %date, "保存投资组合快照");

  // 获取该日期的持仓数据
  // 注意：对于历史日期，需要考虑当时的持仓状态
  // 这里简化处理：使用当前持仓和该日期的净值
  let row = sqlx::query(
    r#"
        SELECT 
            COALESCE(CAST(SUM(p.total_shares * COALESCE(cnh.nav, f.nav, 0)) AS REAL), 0.0) as total_assets,
            COALESCE(CAST(SUM(p.cost_amount) AS REAL), 0.0) as total_cost
        FROM positions p
        JOIN funds f ON p.fund_id = f.id
        LEFT JOIN confirmed_nav_history cnh ON f.id = cnh.fund_id AND cnh.date = ?
        WHERE p.total_shares > 0
        "#,
  )
  .bind(date)
  .fetch_one(pool)
  .await
  .map_err(|e| {
    error!(error = %e, "获取投资组合数据失败");
    e.to_string()
  })?;

  let total_assets: f64 = row.get("total_assets");
  let total_cost: f64 = row.get("total_cost");
  let total_profit_loss = total_assets - total_cost;
  let total_profit_rate = if total_cost > 0.0 {
    (total_profit_loss / total_cost) * 100.0
  } else {
    0.0
  };

  // 获取前一日日期
  let prev_date = {
    let d = chrono::NaiveDate::parse_from_str(date, "%Y-%m-%d")
      .map_err(|e| format!("日期格式错误: {}", e))?;
    let prev = d - chrono::Duration::days(1);
    prev.format("%Y-%m-%d").to_string()
  };

  // 检查是否为交易日
  let is_trading = is_trading_day(date);

  // 计算当日收益
  // 非交易日：today_profit = 0.0（无净值数据）
  // 交易日：正常计算收益，可能为0（首日持有或净值持平）
  let today_profit: Option<f64> = if is_trading {
    let profit: f64 = sqlx::query_scalar(
      r#"
      SELECT COALESCE(SUM(
        CASE 
          WHEN nh_prev.nav IS NOT NULL THEN (nh_today.nav - nh_prev.nav) * p.total_shares
          ELSE 0
        END
      ), 0.0)
      FROM positions p
      JOIN funds f ON p.fund_id = f.id
      JOIN confirmed_nav_history nh_today ON f.id = nh_today.fund_id AND nh_today.date = ?
      LEFT JOIN confirmed_nav_history nh_prev ON f.id = nh_prev.fund_id AND nh_prev.date = ?
      WHERE p.total_shares > 0
      "#,
    )
    .bind(date)
    .bind(&prev_date)
    .fetch_one(pool)
    .await
    .map_err(|e| format!("计算收益失败: {}", e))?;
    Some(profit)
  } else {
    None // 非交易日，无净值数据
  };

  let snapshot = sqlx::query_as::<_, PortfolioSnapshot>(
    r#"
        INSERT INTO portfolio_snapshots (date, total_assets, total_cost, total_profit_loss, total_profit_rate, today_profit)
        VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(date) DO UPDATE SET
            total_assets = excluded.total_assets,
            total_cost = excluded.total_cost,
            total_profit_loss = excluded.total_profit_loss,
            total_profit_rate = excluded.total_profit_rate,
            today_profit = excluded.today_profit,
            updated_at = datetime('now', 'localtime')
        RETURNING *
        "#,
  )
  .bind(date)
  .bind(total_assets)
  .bind(total_cost)
  .bind(total_profit_loss)
  .bind(total_profit_rate)
  .bind(today_profit)
  .fetch_one(pool)
  .await
  .map_err(|e| {
    error!(error = %e, "保存投资组合快照失败");
    e.to_string()
  })?;

  info!(date = %date, "保存投资组合快照成功");
  Ok(snapshot)
}

/// 保存当天的投资组合快照（内部函数）
pub async fn save_portfolio_snapshot_internal(pool: &DbPool) -> Result<PortfolioSnapshot, String> {
  let today = chrono::Local::now().format("%Y-%m-%d").to_string();
  save_snapshot_for_date(pool, &today).await
}

#[tauri::command]
#[instrument(skip(pool))]
pub async fn get_portfolio_history(
  pool: State<'_, DbPool>,
  days: Option<i64>,
) -> Result<Vec<PortfolioSnapshot>, String> {
  info!(days = ?days, "获取投资组合历史数据");

  let limit = days.unwrap_or(30);

  let snapshots = sqlx::query_as::<_, PortfolioSnapshot>(
    r#"
        SELECT *
        FROM portfolio_snapshots
        ORDER BY date DESC
        LIMIT ?
        "#,
  )
  .bind(limit)
  .fetch_all(&*pool)
  .await
  .map_err(|e| {
    error!(error = %e, "获取投资组合历史数据失败");
    e.to_string()
  })?;

  info!(count = snapshots.len(), "获取投资组合历史数据成功");
  Ok(snapshots)
}

#[tauri::command]
#[instrument(skip(pool), fields(date = %date))]
pub async fn get_daily_profit_detail(
  date: String,
  pool: State<'_, DbPool>,
) -> Result<Vec<DailyFundProfit>, String> {
  info!(date = %date, "获取单日收益明细");

  let rows = sqlx::query(
    r#"
    SELECT 
      f.id as fund_id,
      f.code as fund_code,
      f.name as fund_name,
      nh.nav as today_nav,
      prev_nav.max_date as prev_nav_date,
      prev.nav as prev_nav,
      COALESCE(SUM(
        CASE 
          WHEN t.type = 'buy' THEN t.shares 
          WHEN t.type = 'sell' THEN -t.shares 
          ELSE 0 
        END
      ), 0.0) as shares
    FROM positions p
    JOIN funds f ON p.fund_id = f.id
    JOIN confirmed_nav_history nh ON nh.fund_id = f.id AND nh.date = ?
    LEFT JOIN (
      SELECT fund_id, MAX(date) as max_date
      FROM confirmed_nav_history
      WHERE date < ?
      GROUP BY fund_id
    ) prev_nav ON prev_nav.fund_id = f.id
    LEFT JOIN confirmed_nav_history prev ON prev.fund_id = prev_nav.fund_id AND prev.date = prev_nav.max_date
    LEFT JOIN transactions t ON t.fund_id = f.id AND t.date <= ?
    WHERE p.total_shares > 0
    GROUP BY f.id, f.code, f.name, nh.nav, prev_nav.max_date, prev.nav
    "#,
  )
  .bind(&date)
  .bind(&date)
  .bind(&date)
  .fetch_all(&*pool)
  .await
  .map_err(|e| format!("获取单日收益明细失败: {}", e))?;

  let mut daily_profits = Vec::new();

  for row in rows {
    let fund_id: i64 = row.get("fund_id");
    let fund_code: String = row.get("fund_code");
    let fund_name: String = row.get("fund_name");
    let today_nav: f64 = row.get("today_nav");
    let prev_nav: Option<f64> = row.try_get("prev_nav").ok().flatten();
    let shares: f64 = row.get("shares");

    let profit = if let Some(prev) = prev_nav {
      (today_nav - prev) * shares
    } else {
      0.0
    };

    let profit_rate = prev_nav.and_then(|prev| {
      if prev > 0.0 {
        Some(((today_nav - prev) / prev) * 100.0)
      } else {
        None
      }
    });

    daily_profits.push(DailyFundProfit {
      fund_id,
      fund_code,
      fund_name,
      nav: Some(today_nav),
      prev_nav,
      shares,
      profit,
      profit_rate,
    });
  }

  // 按收益金额降序排列
  daily_profits.sort_by(|a, b| {
    b.profit
      .partial_cmp(&a.profit)
      .unwrap_or(std::cmp::Ordering::Equal)
  });

  info!(count = daily_profits.len(), "获取单日收益明细成功");
  Ok(daily_profits)
}

#[tauri::command]
pub async fn recalculate_today_profit(pool: State<'_, DbPool>) -> Result<i64, String> {
  info!("重新计算历史收益数据");

  // 只获取需要更新的日期：完全没有快照的日期
  let dates: Vec<String> = sqlx::query_scalar(
    r#"
    SELECT DISTINCT nh.date 
    FROM confirmed_nav_history nh
    LEFT JOIN portfolio_snapshots ps ON nh.date = ps.date
    WHERE ps.date IS NULL
    ORDER BY nh.date ASC
    "#,
  )
  .fetch_all(&*pool)
  .await
  .map_err(|e| {
    error!(error = %e, "获取日期列表失败");
    e.to_string()
  })?;

  // 获取所有有持仓的基金
  let fund_ids: Vec<i64> =
    sqlx::query_scalar("SELECT DISTINCT fund_id FROM positions WHERE total_shares > 0")
      .fetch_all(&*pool)
      .await
      .map_err(|e| {
        error!(error = %e, "获取持仓基金失败");
        e.to_string()
      })?;

  if fund_ids.is_empty() {
    return Ok(0);
  }

  let mut updated_count = 0;

  for date in &dates {
    // 检查是否为交易日
    let is_trading = is_trading_day(date);

    // 批量获取所有基金的当日净值
    let placeholders = fund_ids.iter().map(|_| "?").collect::<Vec<_>>().join(",");
    let nav_query = format!(
      "SELECT fund_id, nav FROM confirmed_nav_history WHERE date = ? AND fund_id IN ({})",
      placeholders
    );
    let mut nav_builder = sqlx::query(&nav_query).bind(date);
    for &fund_id in &fund_ids {
      nav_builder = nav_builder.bind(fund_id);
    }
    let nav_rows = nav_builder.fetch_all(&*pool).await.map_err(|e| {
      error!(error = %e, "获取当日净值失败");
      e.to_string()
    })?;

    let nav_map: std::collections::HashMap<i64, f64> = nav_rows
      .into_iter()
      .map(|row| (row.get("fund_id"), row.get::<f64, _>("nav")))
      .collect();

    // 批量获取所有基金的前一交易日净值日期
    let prev_date_query = format!(
      "SELECT fund_id, MAX(date) as prev_date FROM confirmed_nav_history WHERE date < ? AND fund_id IN ({}) GROUP BY fund_id",
      placeholders
    );
    let mut prev_date_builder = sqlx::query(&prev_date_query).bind(date);
    for &fund_id in &fund_ids {
      prev_date_builder = prev_date_builder.bind(fund_id);
    }
    let prev_date_rows = prev_date_builder.fetch_all(&*pool).await.map_err(|e| {
      error!(error = %e, "获取前一交易日日期失败");
      e.to_string()
    })?;

    let prev_date_map: std::collections::HashMap<i64, String> = prev_date_rows
      .into_iter()
      .filter_map(|row| {
        let fund_id: i64 = row.get("fund_id");
        let prev_date: Option<String> = row.get("prev_date");
        prev_date.map(|d| (fund_id, d))
      })
      .collect();

    // 批量获取所有基金的前一交易日净值
    if !prev_date_map.is_empty() {
      let prev_placeholders: Vec<String> =
        prev_date_map.values().map(|d| format!("'{}'", d)).collect();
      let prev_fund_placeholders = fund_ids.iter().map(|_| "?").collect::<Vec<_>>().join(",");
      let prev_nav_query = format!(
        "SELECT fund_id, date, nav FROM confirmed_nav_history WHERE fund_id IN ({}) AND date IN ({})",
        prev_fund_placeholders,
        prev_placeholders.join(",")
      );
      let mut prev_nav_builder = sqlx::query(&prev_nav_query);
      for &fund_id in &fund_ids {
        prev_nav_builder = prev_nav_builder.bind(fund_id);
      }
      let prev_nav_rows = prev_nav_builder.fetch_all(&*pool).await.ok();

      if let Some(rows) = prev_nav_rows {
        let prev_nav_map: std::collections::HashMap<(i64, String), f64> = rows
          .into_iter()
          .map(|row| {
            (
              row.get("fund_id"),
              row.get::<String, _>("date"),
              row.get::<f64, _>("nav"),
            )
          })
          .map(|(fid, d, nav)| ((fid, d), nav))
          .collect();

        // 批量获取所有基金的当日持有份额
        let shares_query = format!(
          "SELECT fund_id, COALESCE(SUM(CASE WHEN type = 'buy' THEN shares WHEN type = 'sell' THEN -shares ELSE 0 END), 0.0) as shares FROM transactions WHERE date <= ? AND fund_id IN ({}) GROUP BY fund_id",
          placeholders
        );
        let mut shares_builder = sqlx::query(&shares_query).bind(date);
        for &fund_id in &fund_ids {
          shares_builder = shares_builder.bind(fund_id);
        }
        let shares_rows = shares_builder.fetch_all(&*pool).await.map_err(|e| {
          error!(error = %e, "获取持有份额失败");
          e.to_string()
        })?;

        let shares_map: std::collections::HashMap<i64, f64> = shares_rows
          .into_iter()
          .map(|row| (row.get("fund_id"), row.get::<f64, _>("shares")))
          .collect();

        // 计算当日收益
        let today_profit: Option<f64> = if is_trading {
          let mut total_profit = 0.0;
          for &fund_id in &fund_ids {
            if let (Some(&today_nav), Some(prev_date)) =
              (nav_map.get(&fund_id), prev_date_map.get(&fund_id))
            {
              if let Some(&prev_nav) = prev_nav_map.get(&(fund_id, prev_date.clone())) {
                let shares = shares_map.get(&fund_id).copied().unwrap_or(0.0);
                if shares > 0.0 {
                  total_profit += (today_nav - prev_nav) * shares;
                }
              }
            }
          }
          Some(total_profit)
        } else {
          Some(0.0)
        };

        // 批量计算总资产和总成本
        let cost_query = format!(
          "SELECT fund_id, COALESCE(SUM(CASE WHEN type = 'buy' THEN amount WHEN type = 'sell' THEN -amount ELSE 0 END), 0.0) as cost FROM transactions WHERE date <= ? AND fund_id IN ({}) GROUP BY fund_id",
          placeholders
        );
        let mut cost_builder = sqlx::query(&cost_query).bind(date);
        for &fund_id in &fund_ids {
          cost_builder = cost_builder.bind(fund_id);
        }
        let cost_rows = cost_builder.fetch_all(&*pool).await.map_err(|e| {
          error!(error = %e, "获取持有成本失败");
          e.to_string()
        })?;

        let cost_map: std::collections::HashMap<i64, f64> = cost_rows
          .into_iter()
          .map(|row| (row.get("fund_id"), row.get::<f64, _>("cost")))
          .collect();

        let mut total_assets = 0.0;
        let mut total_cost = 0.0;
        for &fund_id in &fund_ids {
          if let Some(&nav) = nav_map.get(&fund_id) {
            let shares = shares_map.get(&fund_id).copied().unwrap_or(0.0);
            let cost = cost_map.get(&fund_id).copied().unwrap_or(0.0);
            total_assets += shares * nav;
            total_cost += cost;
          }
        }

        let total_profit_loss = total_assets - total_cost;
        let total_profit_rate = if total_cost > 0.0 {
          (total_profit_loss / total_cost) * 100.0
        } else {
          0.0
        };

        sqlx::query(
          r#"
          INSERT INTO portfolio_snapshots (date, total_assets, total_cost, total_profit_loss, total_profit_rate, today_profit)
          VALUES (?, ?, ?, ?, ?, ?)
          ON CONFLICT(date) DO UPDATE SET 
            total_assets = excluded.total_assets,
            total_cost = excluded.total_cost,
            total_profit_loss = excluded.total_profit_loss,
            total_profit_rate = excluded.total_profit_rate,
            today_profit = excluded.today_profit
          "#
        )
        .bind(date)
        .bind(total_assets)
        .bind(total_cost)
        .bind(total_profit_loss)
        .bind(total_profit_rate)
        .bind(today_profit)
        .execute(&*pool)
        .await
        .map_err(|e| {
          error!(error = %e, date = %date, "插入快照失败");
          e.to_string()
        })?;

        updated_count += 1;
      }
    }
  }

  info!(count = updated_count, "重新计算历史收益数据完成");
  Ok(updated_count)
}

#[tauri::command]
#[instrument(skip(pool))]
pub async fn get_latest_nav_date(pool: State<'_, DbPool>) -> Result<Option<String>, String> {
  info!("获取最新净值日期");

  let date: Option<String> = sqlx::query_scalar("SELECT MAX(date) FROM confirmed_nav_history")
    .fetch_optional(&*pool)
    .await
    .map_err(|e| {
      error!(error = %e, "获取最新净值日期失败");
      e.to_string()
    })?;

  info!(date = ?date, "获取最新净值日期成功");
  Ok(date)
}
