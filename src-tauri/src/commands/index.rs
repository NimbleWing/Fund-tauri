use crate::services::{EastmoneyClient, MarketIndex};
use tracing::{error, info, instrument};

#[tauri::command]
#[instrument]
pub async fn get_market_indices() -> Result<Vec<MarketIndex>, String> {
  info!("获取市场指数数据");
  let client = EastmoneyClient::new();
  let result = client.get_market_indices().await.map_err(|e| {
    error!(error = %e, "获取市场指数数据失败");
    e.to_string()
  })?;

  info!(count = result.len(), "获取市场指数数据成功");
  Ok(result)
}
