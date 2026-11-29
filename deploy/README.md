# BFF 部署（腾讯云 + 宝塔）

## 1. 环境文件

```bash
sudo mkdir -p /www/wwwroot/zhiyue/shared/env
sudo cp .env.server.example /www/wwwroot/zhiyue/shared/env/bff.env
sudo chmod 600 /www/wwwroot/zhiyue/shared/env/bff.env
sudo chown www-data:www-data /www/wwwroot/zhiyue/shared/env/bff.env
```

填入 DeepSeek Key、Supabase URL/anon key；**不要**把该文件放进仓库或前端构建。

## 2. systemd

```bash
sudo cp deploy/zhijian-bff.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now zhijian-bff
curl -s http://127.0.0.1:8787/api/ai/health
```

## 3. Nginx

把 `deploy/nginx-ai.conf` 的 location 加入站点配置（HTTPS server 内），`nginx -t && nginx -s reload`。

## 4. 安全清单

- [ ] BFF 只监听 `127.0.0.1:8787`（默认）；云安全组不开放 8787
- [ ] `/api/ai/` 走 TLS，`proxy_buffering off`（SSE）
- [ ] `BFF_ALLOWED_ORIGINS` 只填生产域名
- [ ] env 文件 600 权限、非 root 运行、日志不记录正文/token
- [ ] 定期轮换模型 Key；泄露时立即在供应商控制台吊销
- [ ] 单机内存限流；扩容到多实例时改为 Redis 限流

## 5. 验证

```bash
npm run verify:ai           # 需要本机 BFF + .env.local 测试账号
npm run check:secrets       # 确认仓库无明文密钥
```