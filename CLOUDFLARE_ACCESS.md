# Cloudflare Access 配置

状态：尚未配置，稍后在 dashboard 完成；不阻塞开发。

Turnstile、`HASH_SALT` 和 `EMAIL_ENCRYPTION_KEY` 已完成。此文只处理 Access，不修改它们。邮件在 Preview 和 Production 都保持关闭。

## 1. 选择免费计划

进入 Cloudflare Zero Trust（也可能显示为 Cloudflare One），选择 **Free** 计划。只允许自己的邮箱访问即可，不需要升级 Workers Paid 或开通其他付费功能。

如果尚未配置登录方式，在 Zero Trust 的 **Settings → Authentication → Login methods** 中启用邮件一次性验证码（One-time PIN），或使用已有身份提供商。菜单名称可能随 dashboard 更新略有变化。

## 2. 保护整个 Preview

1. **Workers & Pages → tsukue → Settings → General → Enable access policy**。
2. 打开生成的 Access 应用的 **Manage**。
3. 检查访问策略：使用 **Allow → Emails → 你的完整邮箱**，移除任何允许其他人的规则；不要使用 Everyone 或 Bypass。
4. 确认应用覆盖 `*.tsukue.pages.dev`，包括 `develop.tsukue.pages.dev` 和部署哈希地址。
5. 记录该应用的 **Application Audience (AUD) Tag**。

这不自动保护生产地址 `tsukue.pages.dev` 或自定义域名。

## 3. 保护 Production 管理入口

进入 **Zero Trust → Access → Applications → Add an application → Self-hosted**。

在同一个应用内添加以下主机名和路径，避免为页面和 API 创建不同 audience 的应用：

| Hostname             | Path           |
| -------------------- | -------------- |
| `tsukue.angine.tech` | `/admin`       |
| `tsukue.angine.tech` | `/api/admin/*` |

使用 **Allow → Emails → 你的完整邮箱** 策略，允许前面配置的登录方式。不要保护整个生产域名，首页和文章应保持公开。

记录此应用的 **Application Audience (AUD) Tag**。其他生产别名（例如 `tsukue.pages.dev`）若也需要管理登录，可在同一应用内添加对应的两个路径；不要只保护页面而漏掉 API。

## 4. 把配置保存到 Pages

进入 **Workers & Pages → tsukue → Settings → Variables and Secrets**，分别选择 Preview 和 Production 环境：

| 名称                 | 保存类型 | Preview                                        | Production                    |
| -------------------- | -------- | ---------------------------------------------- | ----------------------------- |
| `ACCESS_TEAM_DOMAIN` | 普通变量 | 团队域名，例如 `yourteam.cloudflareaccess.com` | 通常与 Preview 相同           |
| `ACCESS_AUD`         | 普通变量 | 第 2 步的 Preview 应用 AUD                     | 第 3 步的 Production 应用 AUD |

团队域名可在 Zero Trust 的团队设置中找到；不含 `https://`、路径或末尾斜杠。AUD 必须来自实际保护该环境的应用，而不是应用名称或 Application ID。

- 两个值都不是密码，保存为普通变量即可。
- 两个部署环境都不设置 `ADMIN_TOKEN`；本地开发仍可使用 `.dev.vars` 中的 token。
- 不设置 `MAIL_PROVIDER`、`MAIL_ENDPOINT`、`MAIL_TOKEN`、`MAIL_FROM`、`ADMIN_EMAIL`。
- 保存后重新部署 Preview；Production 在准备发布时通过现有 `develop → main` PR 流程部署，不要为此直接推送 `main`。

## 5. 验收

使用无痕窗口检查：

- Preview 的分支地址和部署哈希地址均要求登录；未授权邮箱不能进入。
- Production 首页及文章无需登录，`/admin` 和 `/api/admin/*` 要求认证。
- 用自己的邮箱登录后，打开 `/admin`，确认评论列表和统计加载成功，而不只是看到管理页面外壳。
- 若 API 报 audience 不匹配，检查当前 Pages 环境的 `ACCESS_AUD`；若报缺少 Access assertion，检查 Access 应用是否覆盖 `/api/admin/*`。

## 配置前的行为

未配置 Access 且没有 `ADMIN_TOKEN` 时，管理 API 返回配置错误并拒绝操作；静态 `/admin` 页面本身仍可能公开，但不包含管理数据。不要通过移除鉴权来继续开发。需要本地调试管理功能时，使用已有的 `.dev.vars` token。

只要设置了 `ACCESS_TEAM_DOMAIN` 或 `ACCESS_AUD` 中的任意一个，就必须同时配齐两项并通过 Access 验证；漏配或验证失败不会回退到 `ADMIN_TOKEN`。页面只显示通用错误，具体拒绝原因请查看 Functions 日志。

Preview 和 Production 仍共享 D1；Preview 中的管理操作会影响同一份数据。Access 不提供数据隔离，删除等操作也不保证能直接撤销。

## 开发边界

当前继续使用 Cloudflare Access，JWT 标准验证交给 `jose`，不自行实现验签协议：

- `packages/api/src/admin/identity.ts`：与提供商无关的认证结果，仅向业务提供已获准的操作者身份。
- `packages/api/src/admin/cloudflare-access.ts`：Access 专属请求头、公钥缓存和 RS256／issuer／audience／有效期验证。
- `packages/api/src/admin/auth.ts`：认证入口，管理业务不直接处理 Cloudflare JWT。

以后更换认证方案主要修改认证入口与实现，不必重写审批业务。但仍须重新落实管理员准入、登录会话和 CSRF 防护，不能把任意有效用户会话都当作管理员。暂不引入 Better Auth 或多提供商注册框架。

## 官方参考

- [Pages Preview Access](https://developers.cloudflare.com/pages/configuration/preview-deployments/#customize-preview-deployments-access)
- [Access Self-hosted applications](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/self-hosted-public-app/)
