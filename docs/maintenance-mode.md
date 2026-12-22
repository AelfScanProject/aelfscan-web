# 数据恢复期间的查询与维护 / Lookup and maintenance during recovery

## 运行模式 / Modes

配置在 `src/maintenance/config.ts`，切换后需重新构建并部署。默认 `enabled=true`、`nodeLookup=true`。首页、链首页、`/{AELF|tDVV}/tx/{交易 ID}`、`/{AELF|tDVV}/block/{高度或哈希}` 和 `/{AELF|tDVV}/address/{地址}` 对普通页面请求返回 200。代币详情、NFT 及其他未开放页面保留 503 和查询入口。静态资源与 API 继续按原路径放行。

Configure `src/maintenance/config.ts` and rebuild and deploy after changes. With both `enabled` and `nodeLookup` true, normal requests to the home page, chain home, `/{AELF|tDVV}/tx/{ID}`, `/{AELF|tDVV}/block/{height or hash}` and `/{AELF|tDVV}/address/{address}` receive HTTP 200. Token details, NFTs and other unavailable pages retain HTTP 503 with a link to search. Static and API routes pass through.

回退时优先重新部署经验证的纯维护镜像，或保持 `enabled=true` 并关闭 `nodeLookup`。纯维护页无脚本，返回 503 和 Retry-After。只有在后端数据验收后才将 `enabled` 设为 false 恢复完整应用。两种恢复期页面均禁止缓存。

For rollback, redeploy the verified maintenance-only image or disable `nodeLookup` with `enabled=true`. The static maintenance page uses no scripts and returns 503 with Retry-After. Set `enabled=false` only after validating backend recovery. Both recovery modes prevent caching.

## 只读查询 / Read-only lookup

Middleware 直接返回独立 HTML。浏览器使用 `public/lookup` 的本地模块，向所选链配置的公共节点发送无凭据请求。区块和交易查询使用 GET，节点可见请求的高度或哈希。页面不加载 CMS、索引服务、钱包或实时连接。首页按需读取链状态和不可逆区块，刷新按钮更新数据。单次请求 8.5 秒超时。错误以 `[node-lookup]` 和链标识记录到浏览器控制台，不记录查询值。

Middleware serves independent HTML. Local modules under `public/lookup` send credential-free requests to the selected public node. Block and transaction queries use GET and expose the requested height or hash to that node. The page skips the CMS, indexer, wallet and live connections. Opening or refreshing the home page reads chain status and the last irreversible block. Each request times out after 8.5 seconds. Console errors include `[node-lookup]` and the chain ID without the query.

数字高度直接查区块。64 位十六进制哈希先查交易，节点返回 NOTEXISTED 再查区块。交易执行结果与不可逆状态分开显示。已上链回执需与按高度查询的区块哈希及交易列表匹配。不可逆状态依据所选节点的不可逆高度，同高度额外比对哈希。节点未找到记录、超时或数据不一致无法证明交易失败。

Heights resolve directly. A 64-digit hex hash resolves as a transaction first and as a block on NOTEXISTED. Execution and finality are separate. Mined receipts must match the block hash and transaction list at the reported height. Finality uses the selected node’s irreversible height with an additional hash check at that height. Missing records, timeouts and inconsistent responses do not establish execution failure.

## 地址余额 / Address balance

搜索裸地址时使用当前链，输入 `ELF_<地址>_<AELF|tDVV>` 时按后缀选择链。旧版 `/multiChain/address/` 链接需要带链后缀。打开地址或切换链默认查 ELF。输入代币符号后点击 Query 查询该链的当前余额。此入口不提供资产列表或历史余额。

Bare addresses use the selected network. The suffix in `ELF_<address>_<AELF|tDVV>` selects the network and is required for legacy `/multiChain/address/` links. Opening an address or switching networks loads ELF. Enter a token symbol and select Query to read its current balance. Asset lists and historical balances are unavailable.

浏览器仅在内存中生成临时调用身份并签名，通过 `POST /api/blockChain/executeTransaction` 只读调用 MultiToken 合约。节点可见地址和币种。查询不需要用户密钥，不广播交易。先用 `GetTokenInfo` 核对币种和精度，再核对 `GetBalance` 返回的地址与币种，按精度用字符串换算 int64。代币不存在或查询失败时显示错误。

The browser signs read-only MultiToken calls with a temporary in-memory identity and sends them to `POST /api/blockChain/executeTransaction`. The node can see the address and symbol. No user key or transaction broadcast is involved. The browser verifies the symbol and decimals with `GetTokenInfo`, checks the owner and symbol in `GetBalance`, and formats the int64 using string arithmetic. Missing tokens and failed queries show an error.

## 转账与手续费 / Transfers and fees

浏览器从所选链的 MultiToken 合约回执解码事件。交易状态为 MINED 时，每条 Transferred 事件对应一笔转账。调用方与合约地址独立展示。单独的 Transfer 或 TransferFrom 参数只表示请求。手续费按 TransactionFeeCharged 事件的币种与实际付款人累加，缺少事件不代表零费用。参数和原始日志可展开查看。

The browser decodes events from the selected chain's MultiToken contract. Each Transferred event in a MINED transaction represents a transfer. The caller and contract address appear separately. Transfer and TransferFrom inputs alone describe a request. TransactionFeeCharged amounts are grouped by symbol and payer. Missing events do not establish zero fees. Expand Parameters and Logs to inspect the raw data.

`src/maintenance/tokens.mjs` 按链配置合约地址与已核实精度。两链 ELF 使用 8 位，tDVV USDT 使用 6 位。未配置的资产标记为 raw units 并保留原始整数。使用 `yarn build` 或 `yarn test:maintenance` 自动生成浏览器解码模块，直接调用 Next.js 前需先运行 `yarn build:receipt`。

`src/maintenance/tokens.mjs` configures verified contracts and decimals per chain. ELF uses eight decimals on both networks and USDT uses six on tDVV. Other assets retain the exact integer marked as raw units. Both `yarn build` and `yarn test:maintenance` generate the browser decoder. Run `yarn build:receipt` before invoking Next.js directly.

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

部署前核实探针与网关配置。仅在纯维护模式下首页预期返回 503，可用容器内的 `/image/aelfscan.svg` 验证 HTTP 200。应透传维护正文和响应头，保留原有 API 代理。上线后用首页和深链接验收，必要时重新部署已验证的上一镜像。

Check probes and gateway settings before rollout. Only the maintenance-only home page returns 503. The container serves `/image/aelfscan.svg` with HTTP 200. Preserve the maintenance body, headers and existing API proxies. Check the home page and deep links after rollout and redeploy the previous verified image if needed.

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
yarn verify:maintenance http://127.0.0.1:3217 http://127.0.0.1:3218 true
```

纯维护版将最后一个参数改为 false。HTTP 验收在禁网容器内检查路由、脚本及静态文件。另在可联网的浏览器中检查主侧链、区块高度、两类哈希、详情链接和移动端。上线后核实网关允许查询资源及节点连接，且不拦截 503 正文。

Pass false as the last argument for maintenance-only builds. Offline HTTP checks cover routes, scripts and assets. In a connected browser verify both networks, heights, both hash types, deep links and mobile layouts. Check that the gateway allows assets and node connections and preserves 503 bodies after rollout.
