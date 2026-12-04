# seekseek

给 AI Agent 用的跨平台调研 CLI 和 Skill。支持 X、Reddit、小红书、B 站、LINUX DO 和 GitHub，读取帖子与评论，输出带原始链接的调研报告。

## 安装

需要 Node.js 20.18.1 或更新版本，以及 Git。社交平台需要 Chrome，GitHub 登录需要 [GitHub CLI](https://cli.github.com/)。

```sh
npm install -g git+https://github.com/0ilyCat/seekseek.git --ignore-scripts
seekseek setup
seekseek doctor
```

首次运行 `setup` 时，在打开的 Chrome 窗口里安装 OpenCLI 扩展并登录需要的平台。随后运行 `doctor` 确认连接和授权状态。Windows PowerShell 如果拦截脚本，请使用 `npm.cmd` 和 `seekseek.cmd`。

## 使用

```sh
seekseek doctor reddit github --json
seekseek login github
seekseek opencli reddit search "research topic" -f json
```

`doctor` 检查状态，`setup` 和 `login` 打开授权入口。省略平台时会检查所有支持的平台。有多个 Chrome 配置同时连接时，可以用 `seekseek profile` 查看，再用 `seekseek profile use <id>` 选择。Telegram 默认关闭。

在 Codex 中，把仓库里的 [seekseek/](seekseek/) 复制到用户技能目录，例如 `~/.agents/skills/`。输入 `$seekseek` 并选中 Skill，再输入研究主题。授权未完成时，Skill 会继续查可用的公开来源并标明覆盖范围。 [平台能力](seekseek/references/capabilities.md)

## 会话存放

默认状态目录是 `~/.seekseek`，Windows 对应 `%USERPROFILE%\.seekseek`。Chrome 管理其中的浏览器会话，GitHub 凭证由 `gh` 管理。用 `SEEKSEEK_HOME` 可以指定另一个状态目录。

MIT 许可。研究流程改编自 [dsh-harvest](https://github.com/toustifer/dsh-harvest)。 [详细归属](seekseek/ATTRIBUTION.md)
