# 应用发布指南

本文档详细介绍 Fund-tauri 应用的发布流程，包括版本管理、本地构建、CI/CD 发布和更新测试。

## 目录

1. [发布前准备](#发布前准备)
2. [本地开发测试](#本地开发测试)
3. [版本发布流程](#版本发布流程)
4. [CI/CD 说明](#cicd-说明)
5. [更新测试](#更新测试)
6. [常见问题](#常见问题)

---

## 发布前准备

### 1.1 安装必要工具

- **Node.js**: >= 20
- **pnpm**: >= 10
- **Rust**: stable
- **GitHub CLI**: 用于查看 CI 构建状态

### 1.2 配置签名密钥

发布更新需要签名密钥，密钥文件用于签署安装包，确保更新安全。

#### 1.2.1 生成新密钥（首次设置）

```bash
# 进入项目目录
cd D:\NimbleWing\Fund-tauri

# 生成签名密钥（无密码）
echo "" | pnpm tauri signer generate -w "$env:USERPROFILE\.tauri\my-key.key" --ci --force
```

生成的密钥文件：
- 私钥: `C:\Users\ASUS\.tauri\my-key.key`
- 公钥: `C:\Users\ASUS\.tauri\my-key.key.pub`

#### 1.2.2 配置公钥到项目

1. 复制公钥内容
2. 编辑 `src-tauri/tauri.conf.json`
3. 更新 `plugins.updater.pubkey`:

```json
{
  "plugins": {
    "updater": {
      "pubkey": "你的公钥内容",
      ...
    }
  }
}
```

#### 1.2.3 配置私钥到 GitHub Secrets

1. 打开: https://github.com/NimbleWing/Fund-tauri/settings/secrets
2. 添加或更新 `TAURI_SIGNING_PRIVATE_KEY`:
   - Name: `TAURI_SIGNING_PRIVATE_KEY`
   - Value: 私钥文件内容（整个文件内容）

#### 1.2.4 使用已有密钥（推荐）

当前项目已配置好密钥，位于：
- 私钥: `C:\Users\ASUS\.tauri\test.key`
- 公钥: `C:\Users\ASUS\.tauri\test.key.pub`

**重要**: 保持密钥一致，不要轻易更换，否则会导致更新验证失败。

---

### 1.3 更新 GitHub Secrets

如果密钥变化，需要更新 GitHub 仓库的 Secrets：
1. 打开: https://github.com/NimbleWing/Fund-tauri/settings/secrets
2. 更新 `TAURI_SIGNING_PRIVATE_KEY` 为私钥内容

---

## 本地开发测试

### 2.1 启动开发模式

```bash
pnpm tauri dev
```

### 2.2 构建前端

```bash
pnpm build
```

### 2.3 运行 Lint 检查

```bash
# 前端检查
pnpm lint

# Rust 检查
pnpm lint:rust

# 全部检查
pnpm lint:all
```

---

## 版本发布流程

### 3.1 更新版本号

编辑以下文件，将版本号从当前版本升级到新版本：

**src-tauri/tauri.conf.json**:
```json
{
  "version": "0.1.6"
}
```

**package.json**:
```json
{
  "version": "0.1.6"
}
```

### 3.2 提交代码

```bash
# 添加所有更改
git add -A

# 提交（使用合适的 commit message）
git commit -m "release: v0.1.6"

# 推送到远程
git push origin init2026041001
```

### 3.3 创建版本标签

```bash
# 删除旧标签（如果存在）
git tag -d v0.1.5

# 删除远程旧标签
git push origin :refs/tags/v0.1.5

# 创建新标签
git tag v0.1.6

# 推送到远程
git push origin v0.1.6
```

### 3.4 等待 CI 构建

1. 打开: https://github.com/NimbleWing/Fund-tauri/actions
2. 等待 "Release" workflow 完成（约 3-10 分钟）
3. 首次构建约 10 分钟，后续约 3-5 分钟（已启用缓存）

### 3.5 发布 Release

构建完成后，运行以下命令发布：

```bash
gh release edit v0.1.6 --draft=false
```

或者手动操作：
1. 打开 release 页面
2. 点击 "Edit release"
3. 取消 "Save draft" 勾选
4. 发布

### 3.6 验证发布

```bash
# 检查 latest.json
curl -sL "https://github.com/NimbleWing/Fund-tauri/releases/latest/download/latest.json"
```

确认输出包含正确版本号。

---

## CI/CD 说明

### 4.1 Workflow 文件

位置: `.github/workflows/release.yml`

### 4.2 构建步骤

1. **Checkout** - 拉取代码
2. **Setup Node.js** - 配置 Node.js 20
3. **Setup pnpm** - 配置 pnpm
4. **Install Rust** - 安装 Rust stable
5. **Cache Rust dependencies** - 缓存编译结果
6. **Install dependencies** - 安装前端依赖
7. **Build and release** - 构建并发布

### 4.3 缓存优化

- **pnpm 缓存**: 通过 `actions/setup-node` 的 `cache: 'pnpm'` 实现
- **Rust 缓存**: 通过 `Swatinem/rust-cache@v2` 实现

缓存命中时，构建时间可从 10 分钟缩短到 3-5 分钟。

### 4.4 签名机制

- 私钥来自 GitHub Secrets `TAURI_SIGNING_PRIVATE_KEY`
- 公钥配置在 `tauri.conf.json` 的 `plugins.updater.pubkey`
- 两者必须匹配，否则安装时会报 "signature was created with a different key" 错误

---

## 更新测试

### 5.1 测试场景

1. **手动检查更新**:
   - 打开应用
   - 进入"设置"页面
   - 点击"检查更新"按钮
   - 如果有新版本会弹出更新对话框

2. **自动检测更新**:
   - 应用启动时自动检查更新
   - 发现新版本会自动弹出对话框

### 5.2 更新流程

1. 检查更新 → 显示新版本信息
2. 点击"下载更新" → 显示下载进度
3. 下载完成 → 显示"更新已就绪"
4. 点击"立即重启" → 安装更新并重启

---

## 常见问题

### Q1: 构建时间过长

**原因**: 首次构建或缓存未命中
**解决**: 等待缓存建立，后续构建会更快

### Q2: 签名验证失败

**错误**: "The signature was created with a different key than the one provided"

**原因**: GitHub Secrets 中的私钥与本地公钥不匹配

**解决**: 
1. 确认本地公钥: `C:\Users\ASUS\.tauri\test.key.pub`
2. 更新 GitHub Secrets 中的私钥

### Q3: 更新检查失败

**可能原因**:
- 网络问题
- latest.json 格式错误
- release 未发布

**解决**: 
1. 检查网络连接
2. 确认 release 已发布（非草稿）
3. 查看日志排查具体错误

### Q4: 下载进度不显示

**说明**: dev 模式下签名可能不匹配，进度条可能显示但安装会失败。这是预期行为。生产环境安装包测试正常。

---

## 快速参考

```bash
# 发布新版本
1. 修改版本号 (tauri.conf.json, package.json)
2. git add -A && git commit -m "release: v0.1.x"
3. git push origin init2026041001
4. git tag -d v0.1.x-1 && git push origin :refs/tags/v0.1.x-1
5. git tag v0.1.x && git push origin v0.1.x
6. 等待 CI 完成 (约 3-10 分钟)
7. gh release edit v0.1.x --draft=false
8. 验证: curl -sL ".../latest.json"
```

---

## 相关链接

- GitHub Releases: https://github.com/NimbleWing/Fund-tauri/releases
- CI/CD 状态: https://github.com/NimbleWing/Fund-tauri/actions
- Tauri Updater 文档: https://v2.tauri.app/plugin/updater/