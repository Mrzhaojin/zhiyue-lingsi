# M4 进度：文件上传与 Supabase Storage

> 目标：图片不再以 data URL 塞进业务表；云端模式上传到 Supabase Storage，受 Storage RLS 约束；本地模式保持零配置。

## 状态

| 项 | 状态 | 说明 |
|---|---|---|
| Storage bucket | ✅ 迁移已交付 | `uploads`，public read，5MB，仅图片 MIME |
| Storage RLS | ✅ 迁移已交付 | 公开读；登录用户只能在 `uploads/<uid>/` 下写入/覆盖/删除 |
| 上传服务 | ✅ | `src/lib/upload.ts`：类型/大小校验、云端上传、本地 data URL 回退 |
| 图片压缩 | ✅ | 最长边 1600px、WebP 0.82；实测 4.25MB→1.10MB（26%） |
| 接入页面 | ✅ | 发帖图片、笔记图片、个人头像 |
| 头像展示 | ✅ | 我的页与资料编辑页显示已上传头像 |
| 单元测试 | ✅ | 类型/大小校验、本地回退、批量顺序 |
| 存储验收 | ✅ | `npm run verify:storage` 7/7（上传/公开读/匿名拒绝/5MB/MIME/删除） |
| 对象清理 | ✅ | 宽限期扫描 + `npm run verify:storage:cleanup` 8/8 |
| 压缩 E2E | ✅ | 浏览器上传 2400×1800 JPEG → 1600×1200 WebP，26% 体积 |
| 浏览器 E2E | ✅ | 头像上传 → Storage 200 → public URL 渲染 → 保存后我的页持久化 |

## 实现要点

- 路径：`uploads/<auth.uid()>/<nanoid>.<ext>`，RLS 用 `storage.foldername(name)[1] = auth.uid()::text` 校验归属。
- 校验：只允许 JPG/PNG/WebP/GIF，单图 ≤5MB；批量最多 9 张。
- 本地模式：`runtimeMode !== 'cloud'` 时继续读成 data URL，不依赖网络。
- 失败提示：bucket 未建时会明确提示先执行 `supabase/migrations/0004_storage.sql`。

## 图片压缩

- 上传前在浏览器压缩：最长边 1600px、WebP quality 0.82；小于 300KB 的图片跳过。
- GIF 保留动画不压缩；压缩失败自动回退原图，不阻断上传。
- 实测：2400×1800 JPEG 4.25MB → 1600×1200 WebP 1.10MB（26%），尺寸校验通过。

## Storage 对象清理

软删除有 30 天回收期，立即删图会破坏恢复，因此采用宽限期扫描：

```bash
npm run storage:cleanup -- --dry-run           # 预览
npm run storage:cleanup -- --grace-days=30     # 清理超过 30 天的孤儿对象
```

- 引用来源：未删除的帖子/笔记图片、回收期内内容、当前头像；
- 只清理 `uploads/<uid>/` 下、未被引用且创建超过宽限期的对象；
- 头像替换成功后会立即删除旧头像对象（确定不再引用）；
- 生产建议每天 cron 一次（见部署文档）；当前按用户维度清理，配置 `CLEANUP_EMAIL/PASSWORD` 或复用测试账号。

## 已知边界

- 图片未做裁剪/多尺寸/CDN 变换。
- 清理按用户维度执行；全站清理需要 service_role 或管理员遍历用户（后续可加）。
- 软删除内容到期后仍保留行，图片由清理任务回收；恢复 UI 尚未实现。

## 执行步骤（需要项目 owner）

1. SQL Editor 执行 `supabase/migrations/0004_storage.sql`。
2. 重启 BFF / 前端不需要重新构建。
3. 在资料页或发帖页上传图片验证。