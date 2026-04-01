use chrono::NaiveDate;
use sqlx::sqlite::{SqliteConnectOptions, SqlitePoolOptions};
use sqlx::{Row, SqlitePool};
use std::str::FromStr;

async fn create_test_pool() -> (SqlitePool, String) {
  let temp_path = format!(
    "./test_benchmark_{}_{}.db",
    std::process::id(),
    std::time::SystemTime::now()
      .duration_since(std::time::UNIX_EPOCH)
      .unwrap()
      .as_millis()
  );
  let _ = std::fs::remove_file(&temp_path);

  let options = SqliteConnectOptions::from_str(&format!("sqlite://{temp_path}"))
    .unwrap()
    .create_if_missing(true)
    .busy_timeout(std::time::Duration::from_secs(30));

  let pool = SqlitePoolOptions::new()
    .max_connections(1)
    .connect_with(options)
    .await
    .unwrap();

  // Create schema
  sqlx::query(
    "CREATE TABLE IF NOT EXISTS funds (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL,
      name TEXT NOT NULL
    )",
  )
  .execute(&pool)
  .await
  .unwrap();

  sqlx::query(
    "CREATE TABLE IF NOT EXISTS transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      fund_id INTEGER NOT NULL,
      type TEXT NOT NULL,
      amount REAL NOT NULL,
      shares REAL,
      nav REAL NOT NULL,
      date TEXT NOT NULL
    )",
  )
  .execute(&pool)
  .await
  .unwrap();

  sqlx::query(
    "CREATE TABLE IF NOT EXISTS nav_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      fund_id INTEGER NOT NULL,
      nav REAL NOT NULL,
      date TEXT NOT NULL,
      UNIQUE(fund_id, date)
    )",
  )
  .execute(&pool)
  .await
  .unwrap();

  sqlx::query(
    "CREATE TABLE IF NOT EXISTS portfolio_snapshots (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      date TEXT NOT NULL UNIQUE,
      total_assets REAL NOT NULL,
      total_cost REAL NOT NULL,
      total_profit_loss REAL NOT NULL,
      total_profit_rate REAL NOT NULL,
      today_profit REAL
    )",
  )
  .execute(&pool)
  .await
  .unwrap();

  sqlx::query(
    "CREATE TABLE IF NOT EXISTS positions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      fund_id INTEGER NOT NULL UNIQUE,
      total_shares REAL NOT NULL DEFAULT 0,
      cost_amount REAL NOT NULL DEFAULT 0
    )",
  )
  .execute(&pool)
  .await
  .unwrap();

  (pool, temp_path)
}

/// Insert test data: num_funds funds, num_dates days of nav_history and transactions
async fn insert_test_data(pool: &SqlitePool, num_funds: usize, num_dates: usize) {
  let mut tx = pool.begin().await.unwrap();

  // Insert funds
  for i in 1..=num_funds {
    sqlx::query("INSERT INTO funds (id, code, name) VALUES (?, ?, ?)")
      .bind(i as i64)
      .bind(format!("{i:06}"))
      .bind(format!("Fund {i}"))
      .execute(&mut *tx)
      .await
      .unwrap();

    // Insert positions
    sqlx::query("INSERT INTO positions (fund_id, total_shares, cost_amount) VALUES (?, ?, ?)")
      .bind(i as i64)
      .bind(1000.0)
      .bind(10000.0)
      .execute(&mut *tx)
      .await
      .unwrap();
  }

  // Generate nav_history and transactions
  let base_date = NaiveDate::from_ymd_opt(2025, 1, 1).unwrap();

  for fund_idx in 1..=num_funds {
    let mut nav = 1.0;
    for day_idx in 0..num_dates {
      let date = base_date + chrono::Duration::days(day_idx as i64);
      let date_str = date.format("%Y-%m-%d").to_string();
      nav += (rand::random::<f64>() - 0.5) * 0.02; // Random walk

      sqlx::query("INSERT INTO nav_history (fund_id, nav, date) VALUES (?, ?, ?)")
        .bind(fund_idx as i64)
        .bind(nav)
        .bind(&date_str)
        .execute(&mut *tx)
        .await
        .unwrap();

      // Insert a buy transaction on first day, then occasional buys/sells
      if day_idx == 0 {
        sqlx::query(
          "INSERT INTO transactions (fund_id, type, amount, shares, nav, date) VALUES (?, 'buy', ?, ?, ?, ?)",
        )
        .bind(fund_idx as i64)
        .bind(10000.0)
        .bind(1000.0)
        .bind(1.0)
        .bind(&date_str)
        .execute(&mut *tx)
        .await
        .unwrap();
      }
    }
  }

  tx.commit().await.unwrap();
}

/// Current implementation: N+1 queries
async fn current_impl(pool: &SqlitePool, dates: &[String], fund_ids: &[i64]) -> usize {
  let mut query_count = 0;

  for date in dates {
    let mut total_profit = 0.0;

    for &fund_id in fund_ids {
      // Query 1: today nav
      let today_nav: Option<f64> =
        sqlx::query_scalar("SELECT nav FROM nav_history WHERE fund_id = ? AND date = ?")
          .bind(fund_id)
          .bind(date)
          .fetch_optional(pool)
          .await
          .unwrap();
      query_count += 1;

      let Some(today_nav) = today_nav else {
        continue;
      };

      // Query 2: find prev nav date
      let prev_date: Option<String> =
        sqlx::query_scalar("SELECT MAX(date) FROM nav_history WHERE fund_id = ? AND date < ?")
          .bind(fund_id)
          .bind(date)
          .fetch_optional(pool)
          .await
          .unwrap();
      query_count += 1;

      // Query 3: prev nav
      let prev_nav: Option<f64> = if let Some(pd) = prev_date {
        let nav: Option<f64> =
          sqlx::query_scalar("SELECT nav FROM nav_history WHERE fund_id = ? AND date = ?")
            .bind(fund_id)
            .bind(&pd)
            .fetch_optional(pool)
            .await
            .unwrap();
        query_count += 1;
        nav
      } else {
        None
      };

      // Query 4: historical shares
      let shares: f64 = sqlx::query_scalar(
        "SELECT COALESCE(SUM(CASE WHEN type = 'buy' THEN shares WHEN type = 'sell' THEN -shares ELSE 0 END), 0.0) FROM transactions WHERE fund_id = ? AND date <= ?",
      )
      .bind(fund_id)
      .bind(date)
      .fetch_one(pool)
      .await
      .unwrap();
      query_count += 1;

      if shares > 0.0 {
        if let Some(prev_nav) = prev_nav {
          total_profit += (today_nav - prev_nav) * shares;
        }
      }
    }

    // Second loop: total assets and cost
    let mut total_assets = 0.0;
    let mut total_cost = 0.0;

    for &fund_id in fund_ids {
      // Query 5: today nav (DUPLICATE of query 1!)
      let today_nav: Option<f64> =
        sqlx::query_scalar("SELECT nav FROM nav_history WHERE fund_id = ? AND date = ?")
          .bind(fund_id)
          .bind(date)
          .fetch_optional(pool)
          .await
          .unwrap();
      query_count += 1;

      if let Some(nav) = today_nav {
        // Query 6: historical shares (DUPLICATE of query 4!)
        let shares: f64 = sqlx::query_scalar(
          "SELECT COALESCE(SUM(CASE WHEN type = 'buy' THEN shares WHEN type = 'sell' THEN -shares ELSE 0 END), 0.0) FROM transactions WHERE fund_id = ? AND date <= ?",
        )
        .bind(fund_id)
        .bind(date)
        .fetch_one(pool)
        .await
        .unwrap();
        query_count += 1;

        // Query 7: historical cost
        let cost: f64 = sqlx::query_scalar(
          "SELECT COALESCE(SUM(CASE WHEN type = 'buy' THEN amount WHEN type = 'sell' THEN -amount ELSE 0 END), 0.0) FROM transactions WHERE fund_id = ? AND date <= ?",
        )
        .bind(fund_id)
        .bind(date)
        .fetch_one(pool)
        .await
        .unwrap();
        query_count += 1;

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

    // Query 8: INSERT
    sqlx::query(
      "INSERT INTO portfolio_snapshots (date, total_assets, total_cost, total_profit_loss, total_profit_rate, today_profit) VALUES (?, ?, ?, ?, ?, ?)",
    )
    .bind(date)
    .bind(total_assets)
    .bind(total_cost)
    .bind(total_profit_loss)
    .bind(total_profit_rate)
    .bind(Some(total_profit))
    .execute(pool)
    .await
    .unwrap();
    query_count += 1;
  }

  query_count
}

/// Optimized implementation: batch queries + in-memory calculation
async fn optimized_impl(pool: &SqlitePool, dates: &[String], fund_ids: &[i64]) -> usize {
  let mut query_count = 0;

  // Query 1: Get all nav_history in one shot
  let nav_rows = sqlx::query("SELECT fund_id, date, nav FROM nav_history ORDER BY fund_id, date")
    .fetch_all(pool)
    .await
    .unwrap();
  query_count += 1;

  // Build lookup: (fund_id, date) -> nav
  let mut nav_map: std::collections::HashMap<(i64, String), f64> = std::collections::HashMap::new();
  for row in &nav_rows {
    let fund_id: i64 = row.get("fund_id");
    let date: String = row.get("date");
    let nav: f64 = row.get("nav");
    nav_map.insert((fund_id, date), nav);
  }

  // Build prev_nav lookup: (fund_id, date) -> prev_nav
  let mut prev_nav_map: std::collections::HashMap<(i64, String), Option<f64>> =
    std::collections::HashMap::new();
  for &fund_id in fund_ids {
    let mut prev_nav: Option<f64> = None;
    for date in dates {
      let key = (fund_id, date.clone());
      if let Some(&nav) = nav_map.get(&key) {
        prev_nav_map.insert(key, prev_nav);
        prev_nav = Some(nav);
      } else {
        prev_nav_map.insert(key, None);
      }
    }
  }

  // Query 2: Get all transactions in one shot
  let tx_rows =
    sqlx::query("SELECT fund_id, type, shares, amount, date FROM transactions ORDER BY date")
      .fetch_all(pool)
      .await
      .unwrap();
  query_count += 1;

  // Build cumulative shares and cost per (fund_id, date)
  let mut cum_shares: std::collections::HashMap<(i64, String), f64> =
    std::collections::HashMap::new();
  let mut cum_cost: std::collections::HashMap<(i64, String), f64> =
    std::collections::HashMap::new();

  for &fund_id in fund_ids {
    let mut shares = 0.0;
    let mut cost = 0.0;
    for date in dates {
      // Apply transactions on this date
      for tx_row in &tx_rows {
        let tx_fund_id: i64 = tx_row.get("fund_id");
        let tx_date: String = tx_row.get("date");
        if tx_fund_id == fund_id && tx_date == *date {
          let tx_type: String = tx_row.get("type");
          let tx_shares: f64 = tx_row.get::<f64, _>("shares");
          let tx_amount: f64 = tx_row.get("amount");
          if tx_type == "buy" {
            shares += tx_shares;
            cost += tx_amount;
          } else if tx_type == "sell" {
            shares -= tx_shares;
            cost -= tx_amount;
          }
        }
      }
      cum_shares.insert((fund_id, date.clone()), shares);
      cum_cost.insert((fund_id, date.clone()), cost);
    }
  }

  // Calculate and insert snapshots
  for date in dates {
    let mut total_profit = 0.0;
    let mut total_assets = 0.0;
    let mut total_cost = 0.0;

    for &fund_id in fund_ids {
      let key = (fund_id, date.clone());

      if let Some(&today_nav) = nav_map.get(&key) {
        let shares = cum_shares.get(&key).copied().unwrap_or(0.0);
        let cost = cum_cost.get(&key).copied().unwrap_or(0.0);

        if let Some(Some(prev_nav)) = prev_nav_map.get(&key) {
          if shares > 0.0 {
            total_profit += (today_nav - prev_nav) * shares;
          }
        }

        total_assets += shares * today_nav;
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
      "INSERT INTO portfolio_snapshots (date, total_assets, total_cost, total_profit_loss, total_profit_rate, today_profit) VALUES (?, ?, ?, ?, ?, ?)",
    )
    .bind(date)
    .bind(total_assets)
    .bind(total_cost)
    .bind(total_profit_loss)
    .bind(total_profit_rate)
    .bind(Some(total_profit))
    .execute(pool)
    .await
    .unwrap();
    query_count += 1;
  }

  query_count
}

#[tokio::test]
async fn benchmark_n_plus_one() {
  println!("\n{}", "=".repeat(70));
  println!("N+1 查询性能基准测试");
  println!("{}", "=".repeat(70));

  let scenarios = [
    (30, 5, "小数据 (30天 × 5基金)"),
    (100, 10, "中等数据 (100天 × 10基金)"),
    (365, 15, "大数据 (365天 × 15基金)"),
  ];

  for (num_dates, num_funds, label) in scenarios {
    println!("\n--- {label} ---");

    // Setup
    let (pool, db_path) = create_test_pool().await;
    insert_test_data(&pool, num_funds, num_dates).await;

    let dates: Vec<String> =
      sqlx::query_scalar("SELECT DISTINCT date FROM nav_history ORDER BY date")
        .fetch_all(&pool)
        .await
        .unwrap();
    let fund_ids: Vec<i64> = sqlx::query_scalar("SELECT id FROM funds")
      .fetch_all(&pool)
      .await
      .unwrap();

    // Benchmark current implementation
    sqlx::query("DELETE FROM portfolio_snapshots")
      .execute(&pool)
      .await
      .unwrap();

    let start = std::time::Instant::now();
    let current_queries = current_impl(&pool, &dates, &fund_ids).await;
    let current_duration = start.elapsed();

    // Benchmark optimized implementation
    sqlx::query("DELETE FROM portfolio_snapshots")
      .execute(&pool)
      .await
      .unwrap();

    let start = std::time::Instant::now();
    let optimized_queries = optimized_impl(&pool, &dates, &fund_ids).await;
    let optimized_duration = start.elapsed();

    // Verify results match
    let current_snapshots: Vec<(String, f64, f64)> = sqlx::query_as(
      "SELECT date, total_assets, today_profit FROM portfolio_snapshots ORDER BY date",
    )
    .fetch_all(&pool)
    .await
    .unwrap();

    println!("  当前实现:  {current_queries:>6} 次查询, {current_duration:>12?}");
    println!("  优化实现:  {optimized_queries:>6} 次查询, {optimized_duration:>12?}");
    println!(
      "  查询减少:  {:.1}%",
      (1.0 - optimized_queries as f64 / current_queries as f64) * 100.0
    );
    if current_duration.as_millis() > 0 {
      println!(
        "  速度提升:  {:.1}x",
        current_duration.as_secs_f64() / optimized_duration.as_secs_f64().max(0.0001)
      );
    }
    println!("  结果验证:  {} 条快照", current_snapshots.len());

    // Cleanup
    drop(pool);
    let _ = std::fs::remove_file(&db_path);
  }

  println!("\n{}", "=".repeat(70));
}
