use crate::database::DbPool;
use sha2::{Digest, Sha256};
use sqlx::Row;
use tauri::State;
use tracing::{error, info, instrument};

fn generate_salt() -> String {
  use std::time::{SystemTime, UNIX_EPOCH};
  let now = SystemTime::now()
    .duration_since(UNIX_EPOCH)
    .unwrap()
    .as_nanos() as u64;
  let pid = std::process::id() as u64;
  let hash1 = now.wrapping_mul(0x9e3779b97f4a7c15);
  let hash2 = pid.wrapping_mul(0x9e3779b97f4a7c15);
  let hash3 = now.wrapping_add(pid).wrapping_mul(0x9e3779b97f4a7c15);
  format!("{:016x}{:016x}{:016x}", hash1, hash2, hash3)
}

fn hash_password(password: &str, salt: &str) -> String {
  let mut hasher = Sha256::new();
  hasher.update(salt.as_bytes());
  hasher.update(password.as_bytes());
  hasher.update(salt.as_bytes());
  format!("{:x}", hasher.finalize())
}

#[tauri::command]
#[instrument(skip(pool))]
pub async fn set_password(password: String, pool: State<'_, DbPool>) -> Result<(), String> {
  if password.len() < 4 {
    return Err("密码长度至少4位".to_string());
  }

  let salt = generate_salt();
  let password_hash = hash_password(&password, &salt);

  // Add salt column if not exists (migration)
  let _ = sqlx::query("ALTER TABLE app_auth ADD COLUMN salt TEXT")
    .execute(&*pool)
    .await;

  sqlx::query("INSERT OR REPLACE INTO app_auth (id, password_hash, salt, updated_at) VALUES (1, ?, ?, datetime('now', 'localtime'))")
        .bind(&password_hash)
        .bind(&salt)
        .execute(&*pool)
        .await
        .map_err(|e| {
            error!(error = %e, "设置密码失败");
            format!("设置密码失败: {}", e)
        })?;

  info!("密码已设置");
  Ok(())
}

#[tauri::command]
#[instrument(skip(pool))]
pub async fn verify_password(password: String, pool: State<'_, DbPool>) -> Result<bool, String> {
  let row = sqlx::query("SELECT password_hash, salt FROM app_auth WHERE id = 1")
    .fetch_optional(&*pool)
    .await
    .map_err(|e| format!("查询密码失败: {}", e))?;

  match row {
    Some(r) => {
      let stored_hash: String = r.get("password_hash");
      let salt: String = r.get("salt");
      let valid = hash_password(&password, &salt) == stored_hash;
      info!(valid = valid, "密码验证");
      Ok(valid)
    }
    None => {
      info!("未设置密码");
      Ok(true)
    }
  }
}

#[tauri::command]
#[instrument(skip(pool))]
pub async fn remove_password(pool: State<'_, DbPool>) -> Result<(), String> {
  sqlx::query("DELETE FROM app_auth WHERE id = 1")
    .execute(&*pool)
    .await
    .map_err(|e| {
      error!(error = %e, "删除密码失败");
      format!("删除密码失败: {}", e)
    })?;

  info!("密码已删除");
  Ok(())
}

#[tauri::command]
#[instrument(skip(pool))]
pub async fn has_password(pool: State<'_, DbPool>) -> Result<bool, String> {
  let row = sqlx::query("SELECT id FROM app_auth WHERE id = 1")
    .fetch_optional(&*pool)
    .await
    .map_err(|e| format!("查询密码失败: {}", e))?;

  Ok(row.is_some())
}
