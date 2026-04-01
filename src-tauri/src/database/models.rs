use serde::{Deserialize, Serialize};
use sqlx::FromRow;

#[derive(Debug, Clone, Serialize, Deserialize, FromRow)]
pub struct Fund {
  pub id: i64,
  pub code: String,
  pub name: String,
  pub r#type: Option<String>,
  pub company: Option<String>,
  pub manager: Option<String>,
  pub nav: Option<f64>,
  pub acc_nav: Option<f64>,
  pub nav_date: Option<String>,
  pub created_at: Option<String>,
  pub updated_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FundInput {
  pub code: String,
  pub name: String,
  pub r#type: Option<String>,
  pub company: Option<String>,
  pub manager: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, FromRow)]
pub struct Transaction {
  pub id: i64,
  pub fund_id: i64,
  pub r#type: String,
  pub amount: f64,
  pub shares: Option<f64>,
  pub nav: f64,
  pub fee: Option<f64>,
  pub date: String,
  pub note: Option<String>,
  pub created_at: Option<String>,
  pub updated_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TransactionInput {
  pub fund_id: i64,
  pub r#type: String,
  pub amount: f64,
  pub shares: Option<f64>,
  pub nav: f64,
  pub fee: Option<f64>,
  pub date: String,
  pub note: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, FromRow)]
pub struct Position {
  pub id: i64,
  pub fund_id: i64,
  pub total_shares: f64,
  pub cost_amount: f64,
  pub current_value: Option<f64>,
  pub profit_loss: Option<f64>,
  pub profit_rate: Option<f64>,
  pub updated_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PositionWithFund {
  pub position: Position,
  pub fund: Fund,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PortfolioSummary {
  pub total_assets: f64,
  pub total_cost: f64,
  pub total_profit_loss: f64,
  pub total_profit_rate: f64,
  pub fund_count: i64,
  pub today_profit: Option<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize, FromRow)]
pub struct PortfolioSnapshot {
  pub id: i64,
  pub date: String,
  pub total_assets: f64,
  pub total_cost: f64,
  pub total_profit_loss: f64,
  pub total_profit_rate: f64,
  pub today_profit: Option<f64>,
  pub created_at: Option<String>,
  pub updated_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DailyFundProfit {
  pub fund_id: i64,
  pub fund_code: String,
  pub fund_name: String,
  pub nav: Option<f64>,
  pub prev_nav: Option<f64>,
  pub shares: f64,
  pub profit: f64,
  pub profit_rate: Option<f64>,
}
