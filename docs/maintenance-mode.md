# 静态维护模式 / Static maintenance mode

## 目的与范围 / Purpose and scope

数据恢复期间，所有浏览器页面入口显示独立维护页，包括首页、地址、交易、NFT 和未知深链接。维护页不渲染正常应用，不调用 CMS、数据 API、钱包或实时连接。不修改后端数据、不更改 API 响应，也不修复发布凭据。

During data recovery, every browser page entry shows an independent maintenance page, including the home page, addresses, transactions, NFTs and unknown deep links. It does not render the normal application or call CMS, data APIs, wallets or live connections. This change does not modify backend data, API responses or deployment credentials.

## 实现与取舍 / Implementation and tradeoffs

采用现有 Next.js middleware 的提前返回机制，避免 RootLayout 和子页面在维护期间执行。配置位于 `src/maintenance/config.ts`，HTML 展示位于 `src/maintenance/page.ts`，路由和响应头由 `src/middleware.ts` 负责。不新增服务或运行时依赖；请求处理没有外部 I/O，也不记录用户地址或交易标识。若平台出现异常，沿用 Next.js 的异常日志；本功能没有独立的异步任务或 Trace ID 体系。

The existing Next.js middleware returns early, before RootLayout or child pages execute. Configuration lives in `src/maintenance/config.ts`, HTML presentation in `src/maintenance/page.ts`, and routing and response headers in `src/middleware.ts`. No service or runtime dependency is added. Request handling has no external I/O and does not log addresses or transaction identifiers. Platform exceptions use existing Next.js logging; this feature has no separate background tasks or trace ID system.

页面使用英文文案、现有本地 Logo、内联 CSS/SVG，无 JavaScript 或第三方字体。返回 HTTP 503、`Cache-Control: no-store` 和 `Retry-After: 300`；300 秒只表示建议重试间隔，不是恢复时间承诺。HEAD 返回相同状态与响应头、空正文。RSC 请求也返回 503；当前 Next.js 客户端会对非成功或非 Flight 响应回退到整页导航。

The page uses English copy, the existing local logo, inline CSS/SVG, and no JavaScript or third-party fonts. It returns HTTP 503, `Cache-Control: no-store` and `Retry-After: 300`. The 300 seconds is a suggested retry interval, not a recovery estimate. HEAD returns the same status and headers without a body. RSC requests also receive 503; the current Next.js client falls back to a full navigation for unsuccessful or non-Flight responses.

静态资源、`/api` 及已有代理路径按路径段精确放行，不使用“含点号就放行”的规则。关闭维护后，普通路由继续正常处理，只有原有 `/nft` 和 `/nftItem` 入口转发到 `/pluginsPage`。维护页不会主动替换已打开的旧页面，也不能清除已有 CDN 缓存。

Static resources, `/api` and existing proxy paths pass through using exact path-segment matching, not a blanket file-extension rule. With maintenance disabled, normal routing resumes and only the original `/nft` and `/nftItem` entries rewrite to `/pluginsPage`. The maintenance page cannot proactively replace already-open pages or remove existing CDN caches.

## 开关、上线与恢复 / Switch, deployment and recovery

`maintenanceConfig.enabled` 默认 `true`。修改公告正文或将其设为 `false` 后，都需要重新构建、发布。恢复前确认后端数据验收通过，再关闭开关发布；若需回退维护版本，可重新部署已确认的原镜像。不要通过修改编译产物恢复。

`maintenanceConfig.enabled` defaults to `true`. Changing the announcement or setting it to `false` requires rebuilding and deploying. Confirm backend data recovery before publishing with the switch off. To roll back the maintenance release, redeploy a verified previous image. Do not edit generated build output.

## 镜像交付 / Docker image handoff

推送 `image/**` 分支或 `v*.*.*` tag 会在 GitHub 托管的 Ubuntu 上构建 linux/amd64 镜像。工作流进入默认分支后也可手动运行。分支构建仅交付镜像包，不使用测试网的 `release/*` 分支。GitHub 不会触发部署，运维按提交 SHA 选择镜像和部署时间。

Push an `image/**` branch or a `v*.*.*` tag to build a linux/amd64 image on GitHub-hosted Ubuntu. Manual runs are available once the workflow is on the default branch. Branch builds only deliver an archive. Avoid `release/*`, which triggers testnet. Operations selects the revision and deployment time. GitHub does not trigger deployment.

从运行页面下载 `aelf-block-explorer-<SHA>-<run>-<attempt>` artifact。有效期遵循仓库的 Actions 保留策略（当前为 3 天），请在到期前保存副本。解压后核对提交和模式，再在 Linux 上执行下列命令。SHA256SUMS 校验传输文件，image-id 校验本地加载的镜像。镜像以非 root 用户监听 3000 端口。维护开启时，流水线在禁用外部网络的容器内用故障上游验证维护响应和静态资源，结果见 verification.json。关闭维护时只验证启动和静态资源，正常应用还需传入原有环境配置并验收。

Download and archive the `aelf-block-explorer-<SHA>-<run>-<attempt>` artifact before it expires under the repository's Actions retention policy (currently three days). Extract it, confirm the revision and mode, and run the following on Linux. SHA256SUMS verifies the files and image-id verifies the loaded image. The non-root container listens on port 3000. Maintenance builds run offline HTTP checks with a failing upstream and record verification.json. Normal builds check startup and a static asset only. Supply the usual runtime settings and verify normal pages separately.

```sh
set -eu
sha256sum --check SHA256SUMS
cat metadata.txt
docker load -i image.tar.gz
test "$(docker image inspect --format '{{.Id}}' "$(cat image-ref)")" = "$(cat image-id)"
docker run --rm -p 127.0.0.1:3000:3000 "$(cat image-ref)"
```

可选推送：在仓库或组织设置变量 `PUBLISH_TO_GAR=true` 后，正式版本 tag（如 `v2.0.9`）才会进入 `mainnet-release` 环境。需配置 `GCP_WIF_PROVIDER`、`GCP_PUBLISH_SERVICE_ACCOUNT`、`REPOSITORY`、`REGISTRY_HOST` 和 `GCP_PROJECT_ID`，后两项可沿用 `REPOSITORY_REGION` 和 `PROJECT_ID`。GCP 侧须限制可信仓库与正式版本来源，并允许目标仓库写入。登录后推送已经验收的镜像，回读并核对 registry digest。推送失败时仍可下载镜像包。

Optional push: set the repository or organization variable `PUBLISH_TO_GAR=true` to publish release tags such as `v2.0.9` through the `mainnet-release` environment. Configure `GCP_WIF_PROVIDER`, `GCP_PUBLISH_SERVICE_ACCOUNT`, `REPOSITORY`, `REGISTRY_HOST` and `GCP_PROJECT_ID`. The last two fall back to `REPOSITORY_REGION` and `PROJECT_ID`. Restrict GCP trust to the intended repository and release refs, with write access to the target registry repository. The job pushes the tested image and verifies the registry digest. The archive remains available if publication fails.

部署前核实探针与网关配置。维护期间首页预期返回 503，可用容器内的 `/image/aelfscan.svg` 验证 HTTP 200。应透传维护正文和响应头，保留原有 API 代理。上线后用首页和深链接验收，必要时重新部署已验证的上一镜像。

Check probes and gateway settings before rollout. The home page returns 503 during maintenance. The container serves `/image/aelfscan.svg` with HTTP 200. Preserve the maintenance body, headers and existing API proxies. Check the home page and deep links after rollout and redeploy the previous verified image if needed.

## 本地验证 / Local verification

不增加测试框架。Node 内置测试执行实际 middleware，并覆盖深链接、HEAD、RSC、资源/API 放行、关闭开关和原 NFT 路由行为。

No test framework is added. Node's built-in tests execute the actual middleware and cover deep links, HEAD, RSC, asset/API pass-through, disabling the switch and original NFT routing.

```sh
yarn test:maintenance
yarn lint
NEXT_PUBLIC_CMS_URL=http://127.0.0.1:3218 NEXT_PUBLIC_API_URL=http://127.0.0.1:3218 yarn build
```

分别在两个终端启动故障上游替身和本地应用。第三个终端执行 HTTP 验收；替身计数应保持为零。页面预览地址为 `http://127.0.0.1:3217`。

Start the failing upstream fixture and the local application in separate terminals. Run HTTP verification in a third terminal; the fixture request count must stay zero. Preview the page at `http://127.0.0.1:3217`.

```sh
node scripts/maintenance-upstream-fixture.mjs
```

```sh
cp -R public .next/standalone/public
cp -R .next/static .next/standalone/.next/static
HOSTNAME=127.0.0.1 PORT=3217 NEXT_PUBLIC_CMS_URL=http://127.0.0.1:3218 NEXT_PUBLIC_API_URL=http://127.0.0.1:3218 node .next/standalone/server.js
```

```sh
yarn verify:maintenance http://127.0.0.1:3217 http://127.0.0.1:3218
```

浏览器验收还需覆盖桌面与窄屏、直接打开交易/地址链接、刷新按钮保留当前 URL，以及 Network 中没有 CMS、API、Socket 或第三方请求。HTTP 503 是维护状态的预期结果。

Browser acceptance also covers desktop and narrow screens, direct transaction/address links, the reload link preserving the current URL, and no CMS, API, socket or third-party requests in the network panel. HTTP 503 is the expected maintenance response.
