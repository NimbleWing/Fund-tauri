use crate::database::models::{Fund, FundInput};
use crate::database::DbPool;
use crate::services::{EastmoneyClient, FundListItem, FundRankItem, FundRealtime, NavRecord};
use crate::validation::validate_keyword;
use sqlx::Row;
use tauri::State;
use tracing::{error, info, instrument, warn};

/// 估算净值数据类型
type EstimateData = (Option<f64>, Option<f64>, Option<String>);

#[tauri::command]
#[instrument(fields(keyword = %keyword))]
pub async fn search_funds(keyword: String) -> Result<Vec<FundListItem>, String> {
  validate_keyword(&keyword)?;
  info!("搜索基金");
  let client = EastmoneyClient::new();
  let result = client.search_funds(&keyword).await.map_err(|e| {
    error!(error = %e, "搜索基金失败");
    e.to_string()
  })?;

  info!(count = result.len(), "搜索基金成功");
  Ok(result)
}

#[tauri::command]
#[instrument(fields(code = %code))]
pub async fn get_fund_realtime(code: String) -> Result<FundRealtime, String> {
  info!("获取基金实时数据");
  let client = EastmoneyClient::new();
  let result = client.get_fund_realtime(&code).await.map_err(|e| {
    error!(error = %e, "获取基金实时数据失败");
    e.to_string()
  })?;

  info!("获取基金实时数据成功");
  Ok(result)
}

#[tauri::command]
#[instrument(skip(pool), fields(code = %code, page = ?page, per_page = ?per_page))]
pub async fn get_nav_history(
  code: String,
  page: Option<usize>,
  per_page: Option<usize>,
  pool: State<'_, DbPool>,
) -> Result<Vec<NavRecord>, String> {
  info!("获取基金净值历史");
  let client = EastmoneyClient::new();
  let mut result = client
    .get_nav_history(&code, page.unwrap_or(1), per_page.unwrap_or(20))
    .await
    .map_err(|e| {
      error!(error = %e, "获取基金净值历史失败");
      e.to_string()
    })?;

  // 获取基金 ID
  let fund_id: Option<i64> = sqlx::query_scalar("SELECT id FROM funds WHERE code = ?")
    .bind(&code)
    .fetch_optional(&*pool)
    .await
    .map_err(|e| {
      error!(error = %e, "查询基金ID失败");
      e.to_string()
    })?;

  // 如果基金存在，将净值历史写入本地数据库，并获取估算净值数据
  if let Some(fund_id) = fund_id {
    // 使用事务批量插入，避免 N+1 查询
    let mut tx = pool.begin().await.map_err(|e| {
      error!(error = %e, "开始数据库事务失败");
      e.to_string()
    })?;

    for record in &result {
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
      .execute(&mut *tx)
      .await
      .map_err(|e| {
        error!(error = %e, "写入净值历史失败");
        e.to_string()
      })?;
    }

    tx.commit().await.map_err(|e| {
      error!(error = %e, "提交事务失败");
      e.to_string()
    })?;

    info!(count = result.len(), "净值历史已写入本地数据库");

    // 从本地数据库获取估算净值数据
    let dates: Vec<&str> = result.iter().map(|r| r.date.as_str()).collect();

    if !dates.is_empty() {
      let placeholders = dates.iter().map(|_| "?").collect::<Vec<_>>().join(",");
      let query = format!(
        "SELECT date, estimate_nav, estimate_growth_rate, estimate_time FROM estimated_nav_history WHERE fund_id = ? AND date IN ({})",
        placeholders
      );

      let mut query_builder = sqlx::query(&query).bind(fund_id);
      for date in &dates {
        query_builder = query_builder.bind(date);
      }

      let estimate_rows = query_builder.fetch_all(&*pool).await.map_err(|e| {
        error!(error = %e, "获取估算净值数据失败");
        e.to_string()
      })?;

      // 创建日期到估算净值的映射
      let mut estimate_map: std::collections::HashMap<String, EstimateData> =
        std::collections::HashMap::new();
      for row in estimate_rows {
        let date: String = row.get("date");
        let estimate_nav: Option<f64> = row.get("estimate_nav");
        let estimate_growth_rate: Option<f64> = row.get("estimate_growth_rate");
        let estimate_time: Option<String> = row.get("estimate_time");
        estimate_map.insert(date, (estimate_nav, estimate_growth_rate, estimate_time));
      }

      // 合并估算净值数据到返回结果
      for record in &mut result {
        if let Some((estimate_nav, estimate_growth_rate, estimate_time)) =
          estimate_map.get(&record.date)
        {
          record.estimate_nav = *estimate_nav;
          record.estimate_growth_rate = *estimate_growth_rate;
          record.estimate_time = estimate_time.clone();
        }
      }
    }
  }

  info!(count = result.len(), "获取基金净值历史成功");
  Ok(result)
}

#[tauri::command]
#[instrument(skip(pool), fields(code = %input.code, name = %input.name))]
pub async fn add_fund(input: FundInput, pool: State<'_, DbPool>) -> Result<Fund, String> {
  info!("添加基金");

  // 先检查基金是否已存在
  let existing = sqlx::query_as::<_, Fund>("SELECT * FROM funds WHERE code = ?")
    .bind(&input.code)
    .fetch_optional(&*pool)
    .await
    .map_err(|e| {
      error!(error = %e, "查询基金失败");
      e.to_string()
    })?;

  if let Some(fund) = existing {
    warn!(code = %input.code, "基金已存在，返回现有基金");
    return Ok(fund);
  }

  let result = sqlx::query(
    r#"
        INSERT INTO funds (code, name, type, company, manager)
        VALUES (?, ?, ?, ?, ?)
        RETURNING *
        "#,
  )
  .bind(&input.code)
  .bind(&input.name)
  .bind(&input.r#type)
  .bind(&input.company)
  .bind(&input.manager)
  .fetch_one(&*pool)
  .await
  .map_err(|e| {
    error!(error = %e, "插入基金失败");
    e.to_string()
  })?;

  let fund = Fund {
    id: result.get("id"),
    code: result.get("code"),
    name: result.get("name"),
    r#type: result.get("type"),
    company: result.get("company"),
    manager: result.get("manager"),
    nav: result.get("nav"),
    acc_nav: result.get("acc_nav"),
    nav_date: result.get("nav_date"),
    created_at: result.get("created_at"),
    updated_at: result.get("updated_at"),
  };

  info!(id = fund.id, "添加基金成功");
  Ok(fund)
}

#[tauri::command]
#[instrument(skip(pool))]
pub async fn get_local_funds(pool: State<'_, DbPool>) -> Result<Vec<Fund>, String> {
  info!("获取本地基金列表");
  let funds = sqlx::query_as::<_, Fund>("SELECT * FROM funds ORDER BY name")
    .fetch_all(&*pool)
    .await
    .map_err(|e| {
      error!(error = %e, "获取本地基金列表失败");
      e.to_string()
    })?;

  info!(count = funds.len(), "获取本地基金列表成功");
  Ok(funds)
}

#[tauri::command]
#[instrument(skip(pool), fields(code = %code))]
pub async fn get_fund_by_code(
  code: String,
  pool: State<'_, DbPool>,
) -> Result<Option<Fund>, String> {
  info!("根据代码获取基金");
  let mut fund = sqlx::query_as::<_, Fund>("SELECT * FROM funds WHERE code = ?")
    .bind(&code)
    .fetch_optional(&*pool)
    .await
    .map_err(|e| {
      error!(error = %e, "获取基金失败");
      e.to_string()
    })?;

  // 如果基金存在但缺少公司或经理信息，从 API 获取并更新
  if let Some(ref mut f) = fund {
    if f.company.is_none() || f.manager.is_none() {
      let client = EastmoneyClient::new();
      if let Ok(detail) = client.get_fund_detail(&code).await {
        let company = f.company.clone().or(detail.company);
        let manager = f.manager.clone().or(detail.manager);

        // 更新数据库
        sqlx::query(
          "UPDATE funds SET company = ?, manager = ?, updated_at = datetime('now', 'localtime') WHERE code = ?"
        )
        .bind(&company)
        .bind(&manager)
        .bind(&code)
        .execute(&*pool)
        .await
        .map_err(|e| {
          error!(error = %e, "更新基金信息失败");
          e.to_string()
        })?;

        f.company = company;
        f.manager = manager;
        info!("已从 API 更新基金公司和经理信息");
      }
    }
  }

  if fund.is_some() {
    info!("获取基金成功");
  } else {
    warn!(code = %code, "基金不存在");
  }

  Ok(fund)
}

#[tauri::command]
#[instrument(skip(pool), fields(code = %code))]
pub async fn update_fund_nav(code: String, pool: State<'_, DbPool>) -> Result<Fund, String> {
  info!("更新基金净值");
  let client = EastmoneyClient::new();

  // 使用净值历史API获取最新确认净值
  let nav_history = client.get_nav_history(&code, 1, 1).await.map_err(|e| {
    error!(error = %e, "获取基金净值历史失败");
    e.to_string()
  })?;

  let latest = nav_history
    .first()
    .ok_or_else(|| "无净值数据".to_string())?;

  let nav = latest.nav;
  let acc_nav = latest.acc_nav;
  let nav_date = &latest.date;

  info!(nav = nav, acc_nav = acc_nav, date = %nav_date, "获取最新净值");

  let result = sqlx::query(
    r#"
        UPDATE funds 
        SET nav = ?, acc_nav = ?, nav_date = ?, updated_at = datetime('now', 'localtime')
        WHERE code = ?
        RETURNING *
        "#,
  )
  .bind(nav)
  .bind(acc_nav)
  .bind(nav_date)
  .bind(&code)
  .fetch_one(&*pool)
  .await
  .map_err(|e| {
    error!(error = %e, "更新基金净值失败");
    e.to_string()
  })?;

  // 获取基金 ID 用于写入净值历史
  let fund_id: i64 = result.get("id");

  // 将净值历史写入本地数据库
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
  .bind(nav)
  .bind(acc_nav)
  .bind(nav_date)
  .bind(latest.growth_rate)
  .execute(&*pool)
  .await
  .map_err(|e| {
    error!(error = %e, "写入净值历史失败");
    e.to_string()
  })?;

  // 尝试获取实时估算净值
  if let Ok(realtime) = client.get_fund_realtime(&code).await {
    let estimate_nav: Option<f64> = realtime.gsz.parse().ok();
    let estimate_growth_rate: Option<f64> = realtime.gszzl.parse().ok();

    // 使用 API 返回的净值日期（jzrq），而不是当前日期
    // 因为周末或非交易时段，jzrq 可能是上一个交易日
    let nav_date = &realtime.jzrq;

    if let (Some(estimate_nav), Some(estimate_growth_rate)) = (estimate_nav, estimate_growth_rate) {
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
      .bind(nav_date)
      .execute(&*pool)
      .await
      .map_err(|e| {
        error!(error = %e, "写入估算净值失败");
        e.to_string()
      })?;

      info!(
        estimate_nav = estimate_nav,
        estimate_growth_rate = estimate_growth_rate,
        "估算净值已写入本地数据库"
      );
    }
  }

  let fund = Fund {
    id: result.get("id"),
    code: result.get("code"),
    name: result.get("name"),
    r#type: result.get("type"),
    company: result.get("company"),
    manager: result.get("manager"),
    nav: result.get("nav"),
    acc_nav: result.get("acc_nav"),
    nav_date: result.get("nav_date"),
    created_at: result.get("created_at"),
    updated_at: result.get("updated_at"),
  };

  info!("更新基金净值成功");
  Ok(fund)
}

#[tauri::command]
#[instrument(fields(fund_type = %fund_type, sort_column = ?sort_column, sort_order = ?sort_order, page = ?page, page_size = ?page_size))]
pub async fn get_fund_rank(
  fund_type: String,
  sort_column: Option<String>,
  sort_order: Option<String>,
  page: Option<usize>,
  page_size: Option<usize>,
) -> Result<Vec<FundRankItem>, String> {
  info!("获取基金排行榜");
  let client = EastmoneyClient::new();
  let result = client
    .get_fund_rank(
      &fund_type,
      &sort_column.unwrap_or_else(|| "day".to_string()),
      &sort_order.unwrap_or_else(|| "desc".to_string()),
      page.unwrap_or(1),
      page_size.unwrap_or(20),
    )
    .await
    .map_err(|e| {
      error!(error = %e, "获取基金排行榜失败");
      e.to_string()
    })?;

  info!(count = result.len(), "获取基金排行榜成功");
  Ok(result)
}

/// 根据基金代码和日期查询净值
#[tauri::command]
#[instrument(skip(pool), fields(code = %code, date = %date))]
pub async fn get_nav_by_date(
  code: String,
  date: String,
  pool: State<'_, DbPool>,
) -> Result<Option<f64>, String> {
  info!("查询基金历史净值");

  let nav: Option<f64> = sqlx::query_scalar(
    r#"
    SELECT nh.nav 
    FROM confirmed_nav_history nh
    JOIN funds f ON f.id = nh.fund_id
    WHERE f.code = ? AND nh.date = ?
    "#,
  )
  .bind(&code)
  .bind(&date)
  .fetch_optional(&*pool)
  .await
  .map_err(|e| {
    error!(error = %e, "查询基金历史净值失败");
    e.to_string()
  })?;

  if let Some(nav_value) = nav {
    info!(code = %code, date = %date, nav = nav_value, "查询基金历史净值成功");
  } else {
    info!(code = %code, date = %date, "该日期无净值数据");
  }

  Ok(nav)
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct FundInfoInput {
  pub company: Option<String>,
  pub manager: Option<String>,
}

#[tauri::command]
#[instrument(skip(pool), fields(code = %code))]
pub async fn refresh_fund_detail(code: String, pool: State<'_, DbPool>) -> Result<Fund, String> {
  info!("从API刷新基金详情");
  let client = EastmoneyClient::new();

  let detail = client.get_fund_detail(&code).await.map_err(|e| {
    error!(error = %e, "获取基金详情失败");
    e.to_string()
  })?;

  sqlx::query(
    "UPDATE funds SET company = COALESCE(company, ?), manager = COALESCE(manager, ?), updated_at = datetime('now', 'localtime') WHERE code = ?"
  )
  .bind(&detail.company)
  .bind(&detail.manager)
  .bind(&code)
  .execute(&*pool)
  .await
  .map_err(|e| {
    error!(error = %e, "更新基金详情失败");
    e.to_string()
  })?;

  let fund = sqlx::query_as::<_, Fund>("SELECT * FROM funds WHERE code = ?")
    .bind(&code)
    .fetch_one(&*pool)
    .await
    .map_err(|e| {
      error!(error = %e, "获取更新后的基金失败");
      e.to_string()
    })?;

  info!(code = %code, "刷新基金详情成功");
  Ok(fund)
}

#[tauri::command]
#[instrument(skip(pool), fields(code = %code))]
pub async fn update_fund_info(
  code: String,
  input: FundInfoInput,
  pool: State<'_, DbPool>,
) -> Result<Fund, String> {
  info!("手动更新基金信息");
  sqlx::query(
    "UPDATE funds SET company = ?, manager = ?, updated_at = datetime('now', 'localtime') WHERE code = ?"
  )
  .bind(&input.company)
  .bind(&input.manager)
  .bind(&code)
  .execute(&*pool)
  .await
  .map_err(|e| {
    error!(error = %e, "更新基金信息失败");
    e.to_string()
  })?;

  let fund = sqlx::query_as::<_, Fund>("SELECT * FROM funds WHERE code = ?")
    .bind(&code)
    .fetch_one(&*pool)
    .await
    .map_err(|e| {
      error!(error = %e, "获取更新后的基金失败");
      e.to_string()
    })?;

  info!(code = %code, "手动更新基金信息成功");
  Ok(fund)
}
