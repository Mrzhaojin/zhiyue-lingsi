# M5 进度：部署与可观测性

| 项 | 状态 | 说明 |
|---|---|---|
| 生产构建 | ✅ | `npm run build`；云端模式同源 `/api/ai` |
| Nginx 站点 | ✅ | `deploy/nginx-site.conf`：SPA、静态缓存、CSP、SSE 反代、healthz |
| systemd | ✅ | `deploy/zhijian-bff.service`，非 root、只监听 127.0.0.1 |
| 环境模板 | ✅ | `deploy/bff.env.example`、`deploy/frontend.env.example` |
| 发布/回滚 | ✅ | `deploy/release.sh` / `deploy/rollback.sh`，脚本语法通过 |
| 预检 | ✅ | `npm run preflight`（Node/文件/env/Supabase/BFF/密钥） |
| 健康检查 | ✅ | BFF `/healthz`；`npm run healthcheck -- --url=...` |
| CI | ✅ | `npm run verify` 含 server tests + 密钥扫描；产物上传 |
| 备份/恢复手册 | ✅ | `docs/deploy/RUNBOOK.md`（DB dump、Storage rclone、恢复演练） |
| 监控/故障手册 | ✅ | healthz、journalctl、Nginx、外部 uptime、故障表 |
| 真实云服务器部署 | ⏳ | 需要服务器 SSH/域名信息；代码侧已就绪 |

## 本地生产构建演练

- `vite preview` 增加 `/api` 与 `/healthz` 代理，生产包可在本机完整验证；
- 本地生产演练结果：

```text
npm run build                         OK（云模式）
vite preview + BFF 代理                 OK
npm run preflight                     19/19
npm run healthcheck -- --url=...      3/3
浏览器：首页/登录/AI 流式/深链 /read/...  通过，无 console error
deploy/release.sh / rollback.sh       bash -n 语法通过
```

- 待补：真实服务器首次部署、TLS、备份 cron、回滚演练。

## 验证命令

```bash
npm run verify
npm run preflight
npm run healthcheck -- --url=http://127.0.0.1:4189
```