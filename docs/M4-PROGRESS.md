# M4 进度：文件上传与 Supabase Storage

> 目标：图片不再以 data URL 塞进业务表；云端模式上传到 Supabase Storage，受 Storage RLS 约束；本地模式保持零配置。

## 状态

| 项 | 状态 | 说明 |
|---|---|---|
| Storage bucket | ✅ 迁移已交付 | `uploads`，public read，5MB，仅图片 MIME |
| Storage RLS | ✅ 迁移已交付 | 公开读；登录用户只能在 `uploads/<uid>/` 下写入/覆盖/删除 |
| 上传服务 | ✅ | `src/lib/upload.ts`：类型/大小校验、云端上传、本地 data URL 回退 |
| 接入页面 | ✅ | 发帖图片、笔记图片、个人头像 |
| 头像展示 | ✅ | 我的页与资料编辑页显示已上传头像 |
| 单元测试 | ✅ | 类型/大小校验、本地回退、批量顺序 |
| 存储验收 | ✅ | `npm run verify:storage` 7/7（上传/公开读/匿名拒绝/5MB/MIME/删除） |
| 浏览器 E2E | ✅ | 头像上传 → Storage 200 → public URL 渲染 → 保存后我的页持久化 |

## 实现要点

- 路径：`uploads/<auth.uid()>/<nanoid>.<ext>`，RLS 用 `storage.foldername(name)[1] = auth.uid()::text` 校验归属。
- 校验：只允许 JPG/PNG/WebP/GIF，单图 ≤5MB；批量最多 9 张。
- 本地模式：`runtimeMode !== 'cloud'` 时继续读成 data URL，不依赖网络。
- 失败提示：bucket 未建时会明确提示先执行 `supabase/migrations/0004_storage.sql`。

## 已知边界

- 未做图片压缩/裁剪与 CDN 变换；5MB 原图直传。
- 删除帖子/笔记时不会自动删除 Storage 对象（后续可加清理任务）。
- 头像只在“我的/资料编辑”展示；帖子作者头像仍为首字母（可后续统一到 UserAvatar）。

## 执行步骤（需要项目 owner）

1. SQL Editor 执行 `supabase/migrations/0004_storage.sql`。
2. 重启 BFF / 前端不需要重新构建。
3. 在资料页或发帖页上传图片验证。