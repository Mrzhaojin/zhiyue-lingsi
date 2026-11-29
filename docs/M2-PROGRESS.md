# M2 进度：Supabase 云端账号与 RLS

> 目标：云端模式下使用真实 Supabase 账号；数据权限由 Postgres RLS 强制，前端只持有 publishable key。

## 状态

| 项 | 状态 | 说明 |
|---|---|---|
| 项目连通性 | ✅ | `auth/v1/health` 200；publishable key 可访问 PostgREST（404 为表未建，非鉴权失败） |
| Schema 迁移 | ✅ 已执行 | `supabase/all-in-one.sql` 已在项目 SQL Editor 执行成功 |
| RLS 策略 | ✅ 已生效 | `verify:cloud` 匿名/表访问检查通过 |
| 服务端 RPC | ✅ 已生效 | 发布/软删/互动/评论/对账 |
| 云 auth 客户端 | ✅ 已存在 | PKCE、会话持久化、身份同步到本地数据层 |
| 云数据仓储 | ✅ 已完成 | `repositories/cloud/*`；按 `runtimeMode` 自动切换；真实云端集成测试 5/5 |
| Storage | ⏳ M4 | 头像/图片仍以 data URL 存储 |

## 已验证

```text
GET /auth/v1/health                 → 200 GoTrue v2.199.0
GET /rest/v1/profiles               → 404（表未建）
GET /rest/v1/posts                  → 200（模板表，空）
npm run verify:cloud                → 2/8（auth ✅，表/RLS 待执行迁移）
```

项目里原有三张模板表：`posts`、`users`、`comments`（结构与目标不一致，其中 `posts` 有 5 行数据）。
迁移已把 `posts/comments` 自动改名为 `legacy_posts/legacy_comments`，**5 行数据原样保留**；`users` 保留不动。

## 登录态验收（已完成）

测试账号 `test@zhiyue.local` 已创建并自动确认；`.env.local` 含 `CLOUD_TEST_EMAIL/PASSWORD`（git 忽略）。

- `verify:cloud`：10/10
- `verify:cloud:rls`：11/11（真实写入路径，结束后软删测试数据）

可选：SQL Editor 执行 `supabase/seed.sql` 写入 3 本公版书。

## 云端仓储（已完成）

- 入口：`src/data/repositories/index.ts` 按 `runtimeMode` 选择 `localRepositories` / `cloudRepositories`。
- 覆盖：posts、notes（含 publish/unpublish/软删）、comments、interactions（RPC）、books/chapters、profiles/settings、shelf、reading、vocab、notifications、assistant、admin_config。
- 写入统一走服务端 RPC；计数无法被客户端伪造。
- 云端没有本地 Dexie 写入，因此新增全局 mutation 成功 → `invalidateQueries()`，保证云端写后 UI 刷新。
- 真实集成测试：`RUN_CLOUD_REPOS=1 npx vitest run src/data/repositories/cloud/cloud.integration.test.ts` → **5/5**（资料/书库、笔记发布 join、帖子+评论、书架/进度/生词/通知/AI、备份边界）。

## 已知边界（不装样子）

- 云端模式的业务数据已走 Supabase；本地 IndexedDB 仍会在启动时初始化（保留离线回退与身份记录），但页面不再读写它。
- 云端模式不支持应用内 JSON 备份/导入（提示使用 Supabase 备份）。
- 阅读时长在云端暂不累加（等后续 RPC）；标签表写入仅管理员，普通用户新标签不落库但会写入笔记的 tags 数组。
- 列表分页使用 offset；热门排序在客户端对当前页排序（数据量大时需改 RPC）。
- RLS 的越权测试需要在迁移执行后用真实 JWT 跑；脚本已预留登录态检查。

## 下一步

1. 执行迁移 + 提权，跑通 `verify:cloud` 8/8。
2. 实现 `repositories/cloud/`：先 profiles + books/chapters，再 posts/notes（含 RPC 调用）。
3. 本地/云端仓储按 `runtimeMode` 切换；契约测试对两套实现复用。
4. Storage bucket + 图片上传策略（M4）。
