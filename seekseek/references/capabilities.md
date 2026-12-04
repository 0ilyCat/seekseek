# 平台路由与首次设置

## 实际启动授权

- 调用已接入的授权平台连接器。对仍需本地访问的平台运行 `seekseek setup <平台...> --json`。平台 ID 为 `twitter reddit xiaohongshu bilibili linux-do github`。Windows 若 PowerShell 拦截脚本垫片，用 `seekseek.cmd`。本机终端获准安装工具且 CLI 缺失时，用 `npm install -g git+https://github.com/0ilyCat/seekseek.git --ignore-scripts` 安装后重试。
- `authenticated` 才表示登录探针成功，仍要以实际读取结果判定搜索与评论能否访问。`login_required` 及 `actions` 显示需要的操作。`bridge_required` 表示站点登录状态未知，跳过该次 OpenCLI 站点调用，集中汇报已打开的 Chrome 扩展和登录页，继续公开回退。
- `probe_failed` 保留上游错误码，按网络、限流或解析故障处理。`doctor` 的退出码或外层 `ok` 只表示命令执行状态。OpenCLI 原生 JSON 的 `data.extensionConnected` 和 `data.connectivity.ok` 决定桥接是否可用。
- 用户完成登录后运行 `seekseek doctor <平台...> --json`，用一次搜索和一条已知有评论的帖子验证。后续读取遭遇 `AUTH_REQUIRED` 时对该站启动一次 `seekseek login <平台> --json`。遇到重复的浏览器连接错误，停止对其他依赖同一桥接的站点重试。
- GitHub CLI 缺失时可引导按 [官方方式](https://cli.github.com/) 安装，并使用公共 REST 继续公开项目调研。用户在授权页完成操作，会话由浏览器或官方 CLI 保管。

## 站内搜索与公开回退

对浏览器渠道调用 `seekseek opencli <平台> <动作> [参数] -f json`。普通 `--help` 按文本读。需要结构化帮助时，使用 `seekseek opencli <平台> <动作> --help -f json`，返回帮助字段而非执行结果的 `ok` 包装。用参数数组传入查询词或 URL，保留完整值。

| 平台 | 动作及限制 | 可用的公开回退 |
|---|---|---|
| X | `twitter search` → `thread`。区分原帖、引用和已读回复。 | 用公开 Web 发现原帖，记录是否实际打开。 |
| Reddit | `reddit search` → `read`。按需用 `--expand-more --allow-partial` 读取部分评论。 | 用 Web 阅读工具打开 Reddit 站内搜索页，再打开原帖及回复。直连若返回 403，记录到该路径。 |
| 小红书 | `xiaohongshu search` → `note`、`comments --with-replies`。内部读取保留结果返回的完整笔记 URL。 | 能打开的公开原帖可以引用。公告转载和报道用于限定范围的规则核查，记录转载来源，评论覆盖另记。 |
| B站 | `bilibili search` → `video`、`comments`。按需用 `--parent <rpid>`。 | 先查 [官方公开搜索页](https://search.bilibili.com/all)，再打开视频详情，尝试公开评论。分别记录视频卡片、简介和部分评论。 |
| LINUX DO | `linux-do search` → `topic-content <id>`、`topic <id>`。后者为首屏楼层摘录。 | 使用能打开的公开主题，关键楼层需核对全文。 |
| GitHub | `gh search issues` → `gh issue view` 或 `gh pr view`，加 `--json url,body,comments`。 | 用公共 REST 或公开 issue／PR 原文。必要时检查分页。 |

逐站记录实际读取深度。HTTP 200 还需要正文证据，搜索摘要或 Web 工具的空页面分别标作摘要、不可读。抖音等扩展渠道采用实际可用的公开站点或获准连接器，读取正文失败时保留来源缺口。Telegram 默认关闭，仅在明确获准的内容范围内使用相应的已授权来源。 [Telegram 内容许可](https://telegram.org/tos/content-licensing)
