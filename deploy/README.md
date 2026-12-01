# 生产部署（腾讯云 + 宝塔）

完整手册见 `docs/deploy/RUNBOOK.md`，这里是最短路径。

## 目录约定

```text
/www/wwwroot/zhiyue/
  src/                     # git checkout（部署脚本在这里执行）
  releases/<时间戳>/        # dist + server + node_modules
  current -> releases/...  # Nginx root 与 systemd WorkingDirectory
  shared/
    env/bff.env            # 600，服务端密钥
    env/frontend.env       # 构建期 VITE_*（公开）
    cache/models           # embedding 模型缓存
    cache/rag-index.json   # 向量索引
    logs/
```

## 首次部署

```bash
sudo mkdir -p /www/wwwroot/zhiyue/{releases,shared/env,shared/cache,shared/logs}
sudo git clone <repo> /www/wwwroot/zhiyue/src
sudo cp deploy/bff.env.example /www/wwwroot/zhiyue/shared/env/bff.env
sudo cp deploy/frontend.env.example /www/wwwroot/zhiyue/shared/env/frontend.env
sudo chmod 600 /www/wwwroot/zhiyue/shared/env/*.env
# 填好两个 env 文件后：
sudo cp deploy/zhijian-bff.service /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl enable zhijian-bff
sudo cp deploy/nginx-site.conf /etc/nginx/conf.d/zhiyue.conf  # 改域名/证书路径
sudo nginx -t && sudo systemctl reload nginx
sudo bash /www/wwwroot/zhiyue/src/deploy/release.sh
```

## 更新 / 回滚

```bash
sudo bash /www/wwwroot/zhiyue/src/deploy/release.sh
sudo bash /www/wwwroot/zhiyue/src/deploy/rollback.sh
```

## 验证

```bash
npm run preflight
npm run healthcheck -- --url=https://zhiyue.example.com
npm run verify:ai
npm run verify:storage
npm run verify:storage:cleanup
```