use chrono::Datelike;
use once_cell::sync::Lazy;
use reqwest::Client;
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::sync::{Mutex, RwLock};
use tracing::info;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FundDetail {
  pub company: Option<String>,
  pub manager: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FundRealtime {
  pub fundcode: String,
  pub name: String,
  pub jzrq: String,
  pub dwjz: String,
  pub gsz: String,
  pub gszzl: String,
  pub gztime: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FundListItem {
  pub code: String,
  pub abbreviation: String,
  pub name: String,
  pub r#type: String,
  pub pinyin: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NavRecord {
  pub date: String,
  pub nav: f64,
  pub acc_nav: f64,
  pub growth_rate: f64,
  pub estimate_nav: Option<f64>,
  pub estimate_growth_rate: Option<f64>,
  pub estimate_time: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FundRankItem {
  pub code: String,
  pub name: String,
  pub nav: Option<f64>,
  pub acc_nav: Option<f64>,
  pub nav_date: Option<String>,
  pub day_growth: Option<f64>,
  pub week_growth: Option<f64>,
  pub month_growth: Option<f64>,
  pub year_growth: Option<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MarketIndex {
  pub code: String,
  pub name: String,
  pub current: f64,
  pub change: f64,
  pub change_percent: f64,
}

pub struct EastmoneyClient {
  client: Client,
}

static SHARED_CLIENT: Lazy<Client> = Lazy::new(|| {
  Client::builder()
    .timeout(std::time::Duration::from_secs(10))
    .build()
    .unwrap_or_else(|e| {
      tracing::error!(error = %e, "创建 HTTP 客户端失败");
      Client::new()
    })
});

impl EastmoneyClient {
  pub fn new() -> Self {
    Self {
      client: SHARED_CLIENT.clone(),
    }
  }

  pub async fn get_fund_realtime(&self, code: &str) -> anyhow::Result<FundRealtime> {
    let url = format!("https://fundgz.1234567.com.cn/js/{}.js", code);
    info!(url = %url, "请求基金实时数据");
    let resp = self.client.get(&url).send().await?;
    let text = resp.text().await?;

    let json_str = text
      .strip_prefix("jsonpgz(")
      .and_then(|s| s.strip_suffix(");"))
      .ok_or_else(|| anyhow::anyhow!("Invalid JSONP response"))?;

    let data: FundRealtime = serde_json::from_str(json_str)?;
    Ok(data)
  }

  pub async fn get_fund_list(&self) -> anyhow::Result<Vec<FundListItem>> {
    let url = "https://fund.eastmoney.com/js/fundcode_search.js";
    info!(url = %url, "请求基金列表");
    let resp = self.client.get(url).send().await?;
    let text = resp.text().await?;

    // 移除UTF-8 BOM
    let text = text.trim_start_matches('\u{feff}');

    let json_str = text
      .strip_prefix("var r = ")
      .and_then(|s| s.strip_suffix(";"))
      .ok_or_else(|| anyhow::anyhow!("Invalid response format"))?;

    let raw_list: Vec<Vec<String>> = serde_json::from_str(json_str)?;

    let list = raw_list
      .into_iter()
      .filter(|item| item.len() >= 5)
      .map(|item| FundListItem {
        code: item[0].clone(),
        abbreviation: item[1].clone(),
        name: item[2].clone(),
        r#type: item[3].clone(),
        pinyin: item[4].clone(),
      })
      .collect();

    Ok(list)
  }

  pub async fn search_funds(&self, keyword: &str) -> anyhow::Result<Vec<FundListItem>> {
    let all_funds = self.get_fund_list_cached().await?;
    let keyword_lower = keyword.to_lowercase();

    let results: Vec<FundListItem> = all_funds
      .into_iter()
      .filter(|fund| {
        fund.code.contains(&keyword_lower)
          || fund.name.to_lowercase().contains(&keyword_lower)
          || fund.pinyin.to_lowercase().contains(&keyword_lower)
      })
      .take(20)
      .collect();

    Ok(results)
  }

  async fn get_fund_list_cached(&self) -> anyhow::Result<Vec<FundListItem>> {
    {
      let guard = FUND_LIST_CACHE
        .read()
        .map_err(|e| anyhow::anyhow!("获取读锁失败: {}", e))?;
      let (cached_list, fetched_at) = &*guard;

      if !cached_list.is_empty() && fetched_at.elapsed() < FUND_LIST_CACHE_DURATION {
        return Ok(cached_list.clone());
      }
    }

    let fresh_list = self.get_fund_list().await?;
    {
      let mut guard = FUND_LIST_CACHE
        .write()
        .map_err(|e| anyhow::anyhow!("获取写锁失败: {}", e))?;
      *guard = (fresh_list.clone(), std::time::Instant::now());
    }
    Ok(fresh_list)
  }

  pub async fn get_nav_history(
    &self,
    code: &str,
    page: usize,
    per_page: usize,
  ) -> anyhow::Result<Vec<NavRecord>> {
    let url = format!(
      "https://fundf10.eastmoney.com/F10DataApi.aspx?type=lsjz&code={}&page={}&per={}",
      code, page, per_page
    );
    info!(url = %url, "请求基金净值历史");
    let resp = self.client.get(&url).send().await?;
    let text = resp.text().await?;

    let html_content = text
      .strip_prefix("var apidata={ content:\"")
      .and_then(|s| s.split("\",records:").next())
      .ok_or_else(|| anyhow::anyhow!("Invalid response format"))?;

    let mut records = Vec::new();

    for line in html_content.split("</tr>") {
      if !line.contains("<td") {
        continue;
      }

      let cells: Vec<&str> = line.split("</td>").collect();
      if cells.len() < 4 {
        continue;
      }

      let extract_value =
        |cell: &str| -> String { cell.split('>').next_back().unwrap_or("").trim().to_string() };

      let date = extract_value(cells[0]);
      let nav_str = extract_value(cells[1]);
      let acc_nav_str = extract_value(cells[2]);
      let growth_str = extract_value(cells[3]);

      if let (Ok(nav), Ok(acc_nav), Ok(growth_rate)) = (
        nav_str.parse::<f64>(),
        acc_nav_str.parse::<f64>(),
        growth_str.trim_end_matches('%').parse::<f64>(),
      ) {
        records.push(NavRecord {
          date,
          nav,
          acc_nav,
          growth_rate,
          estimate_nav: None,
          estimate_growth_rate: None,
          estimate_time: None,
        });
      }
    }

    Ok(records)
  }

  pub async fn get_fund_rank(
    &self,
    fund_type: &str,
    sort_column: &str,
    sort_order: &str,
    page: usize,
    page_size: usize,
  ) -> anyhow::Result<Vec<FundRankItem>> {
    let ft = match fund_type {
      "gp" => "gp",
      "hh" => "hh",
      "zq" => "zq",
      "zs" => "zs",
      "qdii" => "qdii",
      _ => "all",
    };

    let sc = match sort_column {
      "day" => "rzdf",
      "week" => "zzf_1w",
      "month" => "zzf_1m",
      "year" => "zzf_1n",
      _ => "zzf",
    };

    let st = if sort_order == "asc" { "asc" } else { "desc" };

    let url = format!(
      "https://fund.eastmoney.com/data/rankhandler.aspx?op=ph&dt=kf&ft={}&rs=&gs=0&sc={}&st={}&pi={}&pn={}",
      ft, sc, st, page, page_size
    );
    info!(url = %url, "请求基金排行");

    let resp = self
      .client
      .get(&url)
      .header("Referer", "https://fund.eastmoney.com/")
      .header("User-Agent", "Mozilla/5.0")
      .send()
      .await?;
    let text = resp.text().await?;

    // 提取 datas 数组: 从 {datas:[...], ...} 中提取 [...]
    let datas_str = text
      .strip_prefix("var rankData = {datas:")
      .and_then(|s| s.split("],").next())
      .map(|s| format!("{}]", s))
      .ok_or_else(|| anyhow::anyhow!("Invalid response format"))?;

    let datas: Vec<String> =
      serde_json::from_str(&datas_str).map_err(|e| anyhow::anyhow!("JSON parse error: {}", e))?;

    let mut records = Vec::new();
    for item in datas {
      let fields: Vec<&str> = item.split(',').collect();
      if fields.len() < 10 {
        continue;
      }

      let parse_f64 = |s: &str| -> Option<f64> {
        if s.is_empty() || s == "--" || s == "null" {
          None
        } else {
          s.parse().ok()
        }
      };

      records.push(FundRankItem {
        code: fields[0].to_string(),
        name: fields[1].to_string(),
        nav: parse_f64(fields[3]),
        acc_nav: parse_f64(fields[4]),
        nav_date: if fields[5].is_empty() {
          None
        } else {
          Some(fields[5].to_string())
        },
        day_growth: parse_f64(fields[6]),
        week_growth: parse_f64(fields[7]),
        month_growth: parse_f64(fields[8]),
        year_growth: parse_f64(fields[9]),
      });
    }

    Ok(records)
  }

  pub async fn get_fund_detail(&self, code: &str) -> anyhow::Result<FundDetail> {
    // 从 pingzhongdata API 获取基金经理信息
    let url = format!("https://fund.eastmoney.com/pingzhongdata/{}.js", code);
    info!(url = %url, "请求基金详情数据");
    let resp = self.client.get(&url).send().await?;
    let text = resp.text().await?;

    // 提取基金经理名称
    let manager = self.extract_manager_from_js(&text);

    // 从基金详情页面获取基金公司
    let detail_url = format!("https://fundf10.eastmoney.com/jbgk_{}.html", code);
    info!(url = %detail_url, "请求基金详情页面");
    let detail_resp = self.client.get(&detail_url).send().await?;
    let detail_text = detail_resp.text().await?;

    let company = self.extract_company_from_html(&detail_text);

    Ok(FundDetail { company, manager })
  }

  fn extract_manager_from_js(&self, text: &str) -> Option<String> {
    // 查找 Data_currentFundManager 变量（格式：Data_currentFundManager =[...] ;）
    let marker = "Data_currentFundManager =";
    let start = text.find(marker)?;
    let json_start = start + marker.len();
    let end = text[json_start..].find(";")?;
    let json_str = &text[json_start..json_start + end].trim();

    // 解析 JSON 数组获取第一个经理的 name
    let managers: Vec<serde_json::Value> = serde_json::from_str(json_str).ok()?;
    managers
      .first()?
      .get("name")?
      .as_str()
      .map(|s| s.to_string())
  }

  fn extract_company_from_html(&self, html: &str) -> Option<String> {
    // 查找 "基金管理人" 标签后的链接文本
    let start = html.find("基金管理人</th>")?;
    let td_start = html[start..].find("<td")?;
    let link_start = html[start + td_start..].find(">")?;
    let link_end = html[start + td_start + link_start..].find("</a>")?;

    let link_content =
      &html[start + td_start + link_start + 1..start + td_start + link_start + link_end];
    // 提取 > 后的文本
    let text_start = link_content.rfind('>')?;
    Some(link_content[text_start + 1..].trim().to_string())
  }

  pub async fn get_market_indices(&self) -> anyhow::Result<Vec<MarketIndex>> {
    // 腾讯财经指数代码 (sh=上证, sz=深证)
    let codes = vec![
      ("sh000001", "上证指数", "000001"),
      ("sz399001", "深证成指", "399001"),
      ("sz399006", "创业板指", "399006"),
    ];

    let codes_str = codes
      .iter()
      .map(|(c, _, _)| *c)
      .collect::<Vec<_>>()
      .join(",");
    let url = format!("https://qt.gtimg.cn/q={}", codes_str);
    info!(url = %url, "请求指数数据");

    let mut results = Vec::new();

    match self.client.get(&url).send().await {
      Ok(resp) => match resp.text().await {
        Ok(text) => {
          // 解析腾讯财经返回的数据格式
          // v_sh000001="1~上证指数~000001~3948.55~3891.86~..."
          for (code_key, name, code) in &codes {
            let marker = format!("v_{}=\"", code_key);
            if let Some(start) = text.find(&marker) {
              let data_start = start + marker.len();
              if let Some(end) = text[data_start..].find('"') {
                let data_str = &text[data_start..data_start + end];
                let fields: Vec<&str> = data_str.split('~').collect();

                if fields.len() >= 5 {
                  let current: f64 = fields[3].parse().unwrap_or(0.0);
                  let prev_close: f64 = fields[4].parse().unwrap_or(0.0);

                  let change = if current > 0.0 && prev_close > 0.0 {
                    current - prev_close
                  } else {
                    0.0
                  };

                  let change_percent = if prev_close > 0.0 {
                    (change / prev_close) * 100.0
                  } else {
                    0.0
                  };

                  results.push(MarketIndex {
                    code: code.to_string(),
                    name: name.to_string(),
                    current,
                    change,
                    change_percent,
                  });
                }
              }
            }
          }
        }
        Err(e) => {
          tracing::error!(error = %e, "读取指数数据响应失败");
        }
      },
      Err(e) => {
        tracing::error!(error = %e, "请求指数数据失败");
      }
    }

    Ok(results)
  }
}

impl Default for EastmoneyClient {
  fn default() -> Self {
    Self::new()
  }
}

// =====================================================
// 交易日历管理
// =====================================================

use crate::database::DbPool;

/// 非周末休市日期缓存
static NON_TRADING_DAYS_CACHE: Lazy<Mutex<HashSet<String>>> =
  Lazy::new(|| Mutex::new(HashSet::new()));

/// 基金列表缓存（避免每次搜索都下载完整列表）
static FUND_LIST_CACHE: Lazy<RwLock<(Vec<FundListItem>, std::time::Instant)>> =
  Lazy::new(|| RwLock::new((Vec::new(), std::time::Instant::now())));

const FUND_LIST_CACHE_DURATION: std::time::Duration = std::time::Duration::from_secs(3600); // 1小时

/// 检查是否为交易日
/// 逻辑：
/// 1. 周末（周六日）→ 非交易日
/// 2. 在非周末休市日期表中 → 非交易日  
/// 3. 其他日期 → 交易日
pub fn is_trading_day(date: &str) -> bool {
  // 1. 先排除周末
  if is_weekend(date) {
    return false;
  }

  // 2. 检查是否为手动设置的休市日（非周末）
  let cache = NON_TRADING_DAYS_CACHE.lock().ok();
  if let Some(dates) = cache.as_ref() {
    if dates.contains(date) {
      return false;
    }
  }

  // 3. 其他都是交易日
  true
}

/// 检查是否为周末
fn is_weekend(date: &str) -> bool {
  if let Ok(d) = chrono::NaiveDate::parse_from_str(date, "%Y-%m-%d") {
    let weekday = d.weekday();
    matches!(weekday, chrono::Weekday::Sat | chrono::Weekday::Sun)
  } else {
    true // 无法解析的日期当作非交易日
  }
}

/// 重新加载非周末休市日期缓存（从数据库）
pub async fn reload_non_trading_days_cache(pool: &DbPool) -> Result<(), String> {
  let dates: Vec<String> = sqlx::query_scalar("SELECT date FROM non_trading_days")
    .fetch_all(pool)
    .await
    .map_err(|e| format!("查询非周末休市日期失败: {}", e))?;

  let mut cache = NON_TRADING_DAYS_CACHE
    .lock()
    .map_err(|e| format!("锁定缓存失败: {}", e))?;
  cache.clear();
  for date in dates {
    cache.insert(date);
  }

  tracing::info!(count = cache.len(), "非周末休市日期已加载");
  Ok(())
}

/// 检查当年是否设置了休市日期
pub fn check_current_year_non_trading_days() -> bool {
  let current_year = chrono::Local::now().format("%Y").to_string();

  let cache = NON_TRADING_DAYS_CACHE.lock().ok();
  if let Some(dates) = cache.as_ref() {
    let count = dates
      .iter()
      .filter(|d| d.starts_with(&current_year))
      .count();

    if count == 0 {
      tracing::warn!(
          current_year = %current_year,
          "当年({})未设置任何休市日期，建议在设置中添加以确保准确判断交易日",
          current_year
      );
      return false;
    } else {
      tracing::info!(
          current_year = %current_year,
          count = count,
          "当年已设置 {} 个休市日期",
          count
      );
    }
  }

  true
}
