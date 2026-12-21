# WEG 的对象读取接口

## 静态演示

运行 `pnpm build:demo`，再运行 `python3 -m http.server 4209 --bind 127.0.0.1 --directory dist-demo`。浏览器打开 `http://127.0.0.1:4209/`。构建从 public/classroom/ 读取[资产清单](../../tools/assets/manifest.mjs)登记的 WebP、GLB 和烘焙探针，逐项核对 SHA-256。缺失或变更会阻止打包。运行 pnpm audit:demo 复核产物，勿将产物提交到 Git。静态演示无需启用下方的私有桶。

## 可选的远程读取

浏览器默认使用程序生成的材质和光照。开发时运行 `pnpm dev:local` 可让回环地址读取白名单内的本机成品。普通开发与构建均关闭 public 整目录复制，演示构建逐项打包已核准的成品。需要云资源时，用 `WEG_ASSETS=supabase pnpm build` 启用同源 GET。此开关不包含项目配置。

[Supabase 私有桶](https://supabase.com/docs/guides/storage/buckets/fundamentals)由 RLS 控制读取。请将以下示例放在可信服务端，将返回的处理器挂到 `/api/weg-assets/*`。它按[鉴权下载契约](https://supabase.com/docs/guides/storage/serving/downloads)读取对象，直接转发字节。保持桶私有，按作品授权。不要在浏览器中保存密钥、记录鉴权头或分发长期访问链接。

```js
import { supabaseStorage } from './supabase.mjs'

const read = supabaseStorage({
  origin: env.STORAGE_ORIGIN,
  bucket: 'approved-assets',
  manifest: new Map([
    ['worlds/school/textures/plywood_diff.webp', 'v1/school/plywood_diff.webp'],
    ['worlds/school/daylight-probes.bin', 'v1/school/daylight-probes.bin'],
  ]),
  authorize: mayReadApprovedWork,
  credentials: getScopedCredentials,
})
```

- 服务端提供 `STORAGE_ORIGIN`（项目 HTTPS 源）、`mayReadApprovedWork(request, key)`（仅许可作品返回 true）和 `getScopedCredentials(request)`（返回适用 RLS 的短期 jwt 与 apiKey）。示例不会创建资源或迁移数据库、账号与托管。
- 注册表在 `src/worlds/school/keys.ts`。共享资源按世界读取。可选的 `moments/lights-out/night-probes.bin` 仅进入该此刻时请求，无夜间烘焙时无需加入清单。对象版本变化只需更新服务端映射。本机创作不能自填资源地址或脚本。
- 当前服务端示例只支持 WebP 和 BIN，不提供 GLB。返回 200 与 `image/webp` 或 `application/octet-stream`，拒绝或缺失返回 404。失败、超时、无法解码或探针规格错误均回退。学校探针按场景定义使用半精度 RGBA、每格六方向。禁止将原始照片、工程、未审核内容或环境文件置于分发目录。
