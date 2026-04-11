use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter};
use tauri_plugin_updater::UpdaterExt;
use tracing::{error, info};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateInfo {
  pub version: String,
  pub current_version: String,
  pub notes: Option<String>,
  pub pub_date: Option<String>,
}

#[tauri::command]
pub async fn check_for_updates(app: AppHandle) -> Result<Option<UpdateInfo>, String> {
  info!("开始检查更新...");
  let updater = app.updater().map_err(|e| {
    error!(error = %e, "获取更新器失败");
    e.to_string()
  })?;

  let update = updater.check().await.map_err(|e| {
    error!(error = %e, "检查更新失败");
    e.to_string()
  })?;

  match update {
    Some(u) => {
      let pub_date = u.date.map(|d| d.to_string());
      let info = UpdateInfo {
        version: u.version.clone(),
        current_version: app.package_info().version.to_string(),
        notes: u.body.clone(),
        pub_date,
      };
      info!(version = %info.version, "发现新版本");
      Ok(Some(info))
    }
    None => {
      info!("当前已是最新版本");
      Ok(None)
    }
  }
}

#[tauri::command]
pub async fn download_update(app: AppHandle) -> Result<(), String> {
  info!("开始下载更新...");
  let updater = app.updater().map_err(|e| e.to_string())?;

  let update = updater
    .check()
    .await
    .map_err(|e| e.to_string())?
    .ok_or("没有可用更新")?;

  info!("发现可用更新，准备下载...");
  app.emit("download-progress", "started").ok();

  update
    .download_and_install(
      |progress, total| {
        tracing::debug!(progress, total, "下载进度");
        let percent = if let Some(t) = total {
          if t > 0 {
            ((progress as u64) * 100 / t) as u32
          } else {
            0
          }
        } else {
          0
        };
        app.emit("download-progress", format!("{}%", percent)).ok();
      },
      || {
        info!("更新下载并安装完成");
        app.emit("download-progress", "complete").ok();
      },
    )
    .await
    .map_err(|e| {
      error!(error = %e, "下载更新失败");
      e.to_string()
    })?;

  Ok(())
}
