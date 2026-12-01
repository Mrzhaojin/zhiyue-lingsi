# 生产部署与运维手册（M5）

> 目标：单机 2C4G / 邀请制 ≤50 用户；可发布、可回滚、可备份、可观测。

## 1. 前置条件

- 腾讯云 CVM（Ubuntu 22.04，2C4G 起），安全组只开放 22/80/443
- 域名与 TLS 证书（宝塔申请）
- Node.js 20 LTS+（推荐 22）、git、rsync、curl
- Supabase 项目（已执行 `supabase/all-in-one.sql`、`seed.sql`、`0004_storage.sql`）
- DeepSeek API Key（只写服务器 env）
- 本地跑通 `npm run verify`

## 2. 目录约定

```text
/www/wwwroot/zhiyue/
  src/                     # git checkout，部署脚本执行位
  releases/<时间戳>/        # dist + server + 生产依赖
  current -> releases/x    # Nginx root 与 systemd 工作目录
  shared/
    env/bff.env            # 600，服务端密钥
    env/frontend.env       # 构建期 VITE_*（公开）
    cache/models           # embedding 模型
    cache/rag-index.json   # 向量索引
    logs/
```

## 3. 首次部署

```bash
sudo mkdir -p /www/wwwroot/zhiyue/{releases,shared/env,shared/cache,shared/logs}
sudo git clone <repo> /www/wwwroot/zhiyue/src
cd /www/wwwroot/zhiyue/src
sudo cp deploy/bff.env.example /www/wwwroot/zhiyue/shared/env/bff.env
sudo cp deploy/frontend.env.example /www/wwwroot/zhiyue/shared/env/frontend.env
sudo chmod 600 /www/wwwroot/zhiyue/shared/env/*.env
# 编辑两个 env 文件（域名、Supabase、DeepSeek、清理账号）
sudo cp deploy/zhijian-bff.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable zhijian-bff
sudo cp deploy/nginx-site.conf /etc/nginx/conf.d/zhiyue.conf  # 改域名与证书路径
sudo nginx -t && sudo systemctl reload nginx
sudo bash deploy/release.sh
```

首次启动会下载 embedding 模型（约 23MB）；国内可先在 `bff.env` 设 `EMBEDDING_REMOTE_HOST=https://hf-mirror.com`，或把 `shared/cache/models` 预置好。

## 4. 日常发布 / 回滚

```bash
sudo bash /www/wwwroot/zhiyue/src/deploy/release.sh   # 构建→装依赖→切 symlink→重启→健康检查→清理旧版本
sudo bash /www/wwwroot/zhiyue/src/deploy/rollback.sh  # 切回上一个 release 并健康检查
```

发布脚本行为：

1. `git fetch/reset` 到 `origin/main`；
2. 加载 `shared/env/frontend.env` 后 `npm ci && npm run verify`；
3. 新目录只拷贝 `dist/server/package*.json`，`npm ci --omit=dev`；
4. 原子切换 `current`，重启 BFF，失败自动 rollback；
5. 保留最近 3 个 release。

## 5. 上线验收清单

```bash
npm run preflight
npm run healthcheck -- --url=https://your-domain
curl -s https://your-domain/healthz
```

人工检查：

- [ ] 首页 / 论坛 / 阅读器 / 笔记 / 我的 可打开
- [ ] 云端账号注册/登录；刷新后会话保持
- [ ] AI 助手能流式回答；RAG 模式能显示引用
- [ ] 上传头像/发帖图片成功，公开 URL 可访问
- [ ] 移动端窄屏布局可用
- [ ] `journalctl -u zhijian-bff -n 50` 无异常报错

## 6. 备份与恢复

### 6.1 Supabase 数据库

先确认套餐：Dashboard → Database → Backups。Free 计划没有 PITR，必须自建备份。

```bash
# 每日 pg_dump（连接串用 Supabase 的 Session Pooler，密码单独存 env）
pg_dump "$SUPABASE_DB_URL" --no-owner --no-privileges -Fc -f /www/backup/zhiyue-$(date +%F).dump
# 保留 14 天
find /www/backup -name 'zhiyue-*.dump' -mtime +14 -delete
```

恢复：

```bash
pg_restore --clean --if-exists --no-owner --no-privileges -d "$SUPABASE_DB_URL" /www/backup/zhiyue-YYYY-MM-DD.dump
```

### 6.2 Storage

在 Dashboard → Storage → S3 access keys 创建密钥，用 rclone：

```bash
rclone sync supabase:uploads /www/backup/storage/uploads --progress
```

### 6.3 配置与代码

- 代码：git 仓库即源码备份；
- 配置：`shared/env/*.env` 单独加密备份（不要进 git）；
- 恢复演练：每月把最新 dump 恢复到临时项目，验证登录/发帖/RAG 可用。

## 7. 监控与日志

| 项 | 方式 |
|---|---|
| 进程存活 | `systemctl status zhijian-bff`、`/healthz` |
| 外部可用性 | 腾讯云监控 / UptimeRobot 每分钟探测 `https://域名/healthz` |
| BFF 日志 | `journalctl -u zhijian-bff -f`（JSON，不含正文/token） |
| Nginx | `/www/wwwlogs/zhiyue.access.log`、`error.log`；AI 路径关闭 access log |
| Supabase | Dashboard 的 API/DB 指标、慢查询 |
| 磁盘/TLS | 宝塔监控；证书到期提醒 |

健康检查脚本可直接挂 cron（失败写日志 + 触发外部告警）：

```cron
*/5 * * * * cd /www/wwwroot/zhiyue/current && SITE_URL=https://your-domain node scripts/healthcheck.mjs >> /www/wwwroot/zhiyue/shared/logs/healthcheck.log 2>&1
0 4 * * * cd /www/wwwroot/zhiyue/current && node scripts/storage-cleanup.mjs --grace-days=30 >> /www/wwwroot/zhiyue/shared/logs/storage-cleanup.log 2>&1
```

## 8. 故障处理

| 现象 | 排查 | 处理 |
|---|---|---|
| 502 / 页面打不开 | `systemctl status`、`journalctl` | 重启 BFF；仍失败则 rollback |
| AI 401/502 | BFF 日志、DeepSeek 控制台用量 | 检查 Key 是否吊销/欠费；轮换 Key |
| RAG 无引用 | `/healthz` 的 `rag.status` | 等索引构建；或 `npm run rag:index -- --force` |
| 上传失败 | Storage bucket/RLS | 重跑 `0004_storage.sql`；检查 bucket 限额 |
| 磁盘满 | `df -h`、releases/logs | 清理旧 release、日志轮转、扩容 |
| 数据库异常 | Supabase 状态页 | 等待恢复；必要时切只读公告 |

### Key 泄露应急

1. DeepSeek 控制台立即吊销旧 Key；
2. 创建新 Key，更新 `shared/env/bff.env`；
3. `systemctl restart zhijian-bff`；
4. 查用量与异常请求；
5. `npm run check:secrets` 确认仓库无泄露。

## 9. 安全红线

- 8787 不暴露公网；BFF 只监听 127.0.0.1；
- `bff.env` 600、非 root 运行；日志不记录正文/token；
- Supabase RLS 已启用，前端只持有 publishable key；
- TLS 强制跳转 + HSTS；CSP 已在 Nginx 配置；
- 定期轮换模型 Key；备份文件加密保存。

## 10. 已知限制

- 单机单实例：限流/并发是进程内内存，重启即清零；
- 没有集中式前端错误上报（仅 ErrorBoundary + 控制台）；
- Storage 清理按用户维度，全站清理需要 service_role 或管理员遍历；
- 备份恢复未在本机自动化演练（需真实 Supabase 项目）。