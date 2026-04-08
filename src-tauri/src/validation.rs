//! 输入验证模块
//! 提供统一的输入验证功能，防止无效或恶意输入

/// 关键字搜索最大长度
pub const MAX_KEYWORD_LENGTH: usize = 50;

/// 金额范围
pub const MIN_AMOUNT: f64 = 0.01;
pub const MAX_AMOUNT: f64 = 1_000_000_000.0;

/// 净值范围
pub const MAX_NAV: f64 = 100_000.0;

/// 份额范围
pub const MIN_SHARES: f64 = 0.01;
pub const MAX_SHARES: f64 = 1_000_000_000.0;

/// 日期字符串最大长度
pub const MAX_DATE_LENGTH: usize = 20;

/// 格式化金额显示
fn format_amount(amount: f64) -> String {
  if amount >= 100_000_000.0 {
    format!("{:.2}亿", amount / 100_000_000.0)
  } else if amount >= 10_000.0 {
    format!("{:.2}万", amount / 10_000.0)
  } else {
    format!("{:.2}", amount)
  }
}

/// 验证搜索关键字
///
/// # Arguments
/// * `keyword` - 搜索关键字
///
/// # Returns
/// * `Ok(())` - 验证通过
/// * `Err(String)` - 验证失败，返回错误消息
pub fn validate_keyword(keyword: &str) -> Result<(), String> {
  let trimmed = keyword.trim();

  if trimmed.is_empty() {
    return Err("搜索关键字不能为空".to_string());
  }

  if trimmed.len() > MAX_KEYWORD_LENGTH {
    return Err(format!(
      "搜索关键字长度不能超过 {} 个字符",
      MAX_KEYWORD_LENGTH
    ));
  }

  Ok(())
}

/// 验证金额
///
/// # Arguments
/// * `amount` - 金额值
///
/// # Returns
/// * `Ok(())` - 验证通过
/// * `Err(String)` - 验证失败
pub fn validate_amount(amount: f64) -> Result<(), String> {
  if amount < MIN_AMOUNT {
    return Err(format!("金额不能小于 {}", MIN_AMOUNT));
  }

  if amount > MAX_AMOUNT {
    return Err(format!(
      "金额超出合理范围（最大 {}）",
      format_amount(MAX_AMOUNT)
    ));
  }

  if !amount.is_finite() {
    return Err("金额无效".to_string());
  }

  Ok(())
}

/// 验证净值
///
/// # Arguments
/// * `nav` - 净值
///
/// # Returns
/// * `Ok(())` - 验证通过
/// * `Err(String)` - 验证失败
pub fn validate_nav(nav: f64) -> Result<(), String> {
  if nav <= 0.0 {
    return Err("净值必须大于0".to_string());
  }

  if nav > MAX_NAV {
    return Err("净值超出合理范围".to_string());
  }

  if !nav.is_finite() {
    return Err("净值无效".to_string());
  }

  Ok(())
}

/// 验证份额
///
/// # Arguments
/// * `shares` - 份额
///
/// # Returns
/// * `Ok(())` - 验证通过
/// * `Err(String)` - 验证失败
pub fn validate_shares(shares: f64) -> Result<(), String> {
  if shares < MIN_SHARES {
    return Err(format!("份额不能小于 {}", MIN_SHARES));
  }

  if shares > MAX_SHARES {
    return Err("份额超出合理范围".to_string());
  }

  if !shares.is_finite() {
    return Err("份额无效".to_string());
  }

  Ok(())
}

/// 验证日期格式
///
/// # Arguments
/// * `date` - 日期字符串 (YYYY-MM-DD 格式)
///
/// # Returns
/// * `Ok(())` - 验证通过
/// * `Err(String)` - 验证失败
pub fn validate_date(date: &str) -> Result<(), String> {
  if date.is_empty() {
    return Err("日期不能为空".to_string());
  }

  if date.len() > MAX_DATE_LENGTH {
    return Err("日期格式无效".to_string());
  }

  chrono::NaiveDate::parse_from_str(date, "%Y-%m-%d")
    .map(|_| ())
    .map_err(|_| "日期格式错误，应为 YYYY-MM-DD".to_string())
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn test_validate_keyword_valid() {
    assert!(validate_keyword("测试").is_ok());
    assert!(validate_keyword("000001").is_ok());
    assert!(validate_keyword("  带空格  ").is_ok());
  }

  #[test]
  fn test_validate_keyword_empty() {
    assert!(validate_keyword("").is_err());
    assert!(validate_keyword("   ").is_err());
  }

  #[test]
  fn test_validate_keyword_too_long() {
    let long_keyword = "a".repeat(51);
    assert!(validate_keyword(&long_keyword).is_err());
  }

  #[test]
  fn test_validate_keyword_max_length() {
    let max_keyword = "a".repeat(50);
    assert!(validate_keyword(&max_keyword).is_ok());
  }

  #[test]
  fn test_validate_amount_valid() {
    assert!(validate_amount(100.0).is_ok());
    assert!(validate_amount(0.01).is_ok());
    assert!(validate_amount(1_000_000_000.0).is_ok());
  }

  #[test]
  fn test_validate_amount_invalid() {
    assert!(validate_amount(0.0).is_err());
    assert!(validate_amount(0.001).is_err());
    assert!(validate_amount(f64::NAN).is_err());
    assert!(validate_amount(f64::INFINITY).is_err());
    assert!(validate_amount(-100.0).is_err());
  }

  #[test]
  fn test_validate_nav_valid() {
    assert!(validate_nav(1.0).is_ok());
    assert!(validate_nav(0.0001).is_ok());
    assert!(validate_nav(100_000.0).is_ok());
  }

  #[test]
  fn test_validate_nav_invalid() {
    assert!(validate_nav(0.0).is_err());
    assert!(validate_nav(-1.0).is_err());
    assert!(validate_nav(f64::NAN).is_err());
    assert!(validate_nav(100_001.0).is_err());
  }

  #[test]
  fn test_validate_shares_valid() {
    assert!(validate_shares(100.0).is_ok());
    assert!(validate_shares(0.01).is_ok());
  }

  #[test]
  fn test_validate_shares_invalid() {
    assert!(validate_shares(0.0).is_err());
    assert!(validate_shares(f64::NAN).is_err());
  }

  #[test]
  fn test_validate_date_valid() {
    assert!(validate_date("2024-01-01").is_ok());
    assert!(validate_date("2024-12-31").is_ok());
  }

  #[test]
  fn test_validate_date_invalid() {
    assert!(validate_date("").is_err());
    assert!(validate_date("2024-13-01").is_err());
    assert!(validate_date("2024-01-32").is_err());
    assert!(validate_date("2024/01/01").is_err());
    assert!(validate_date("invalid").is_err());
  }
}
