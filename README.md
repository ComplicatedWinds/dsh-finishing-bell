# 完成提示音 · Finishing Bell (0.1.8)

[![npm 最新版本](https://img.shields.io/npm/v/dsh-finishing-bell?style=flat-square&logo=npm&logoColor=white&color=CB3837)](https://www.npmjs.com/package/dsh-finishing-bell) [![GitHub 星标数](https://img.shields.io/github/stars/ComplicatedWinds/dsh-finishing-bell?style=flat-square&logo=github&label=Stars&color=4264A6)](https://github.com/ComplicatedWinds/dsh-finishing-bell) [![最近提交](https://img.shields.io/github/last-commit/ComplicatedWinds/dsh-finishing-bell?style=flat-square&color=16816D)](https://github.com/ComplicatedWinds/dsh-finishing-bell/commits/master/) [![许可证 GPL-3.0-only](https://img.shields.io/npm/l/dsh-finishing-bell?style=flat-square&color=6F55A2)](LICENSE)

> 本产品是Deepseek Harness的插件。本产品采用AI辅助快速形成，如不符合使用习惯，请见谅。

当 DeepSeek Harness 的主会话**等待审批、完成一轮任务或出错**时，Finishing Bell 会在应用内播放对应的铃声，不发送系统通知。三类提醒可分别设置铃声和音量。

Finishing Bell 0.1.6 已通过 DSH `0.4.1-alpha.2` 的组件兼容性测试。升级 DSH 后可继续使用现有插件和设置，无需重新安装。

## 快速上手

| 左侧栏入口 | 操作步骤 |
| :---: | --- |
| ![左侧栏底部，铃铛位于用户头像上方](img/image_1.png) | **1. 打开面板**　点击左下角头像上方的铃铛，快捷面板会向上展开。<br>**2. 试听铃声**　在「完成」一行选择铃声，点击该行的 ▶ 试听。<br>**3. 进入设置**　点击面板底部的「更多设置」，查看最近提醒、管理会话静音或导入音频。 |

### 插件设置页

也可以直接打开「插件 → 已安装 → 完成提示音 → 设置」。这里与快捷面板共用同一份配置，更改会自动保存。

[![完成提示音设置页，依次显示启用提示音、最近提醒、会话静音、快捷勿扰和总音量](img/image_2.png)](img/image_2.png)

想临时安静 25 分钟，可像图中一样将「勿扰范围」设为「全部提醒」，在「自定义时长」中输入 `25`，再点击「开始勿扰」。如果只想让一个会话静音，展开「会话静音」并选中该会话即可。

图中的总音量为 173%。首次使用时默认为 **100%**，升级时沿用已保存的音量。

## 本地安装与打包

1. 打开「插件 → 添加插件」，在「包名」框中粘贴 `.tgz` 安装包的完整路径，无需解压。
2. 点击「安装」，完成后选择「立即启用」。

如果只有源码，在仓库根目录依次运行 `npm ci` 和 `npm pack` 即可生成安装包。

从 0.1.6 起，安装包中的配置校验库会拒绝以字符串保存的回调函数。原有音量、铃声和静音设置可以继续使用。构建时的改动见 [配置库处理脚本](scripts/prepare-schema.js)。

## 在线安装

打开「插件 → 添加插件」，在「包名」框中粘贴以下任一项。

- **npm 包名**　`dsh-finishing-bell`
- **GitHub 地址**　`https://github.com/ComplicatedWinds/dsh-finishing-bell.git`

请使用一般的安装模式。

- 如在命令行安装，使用（请在两个里面，选择实际使用的操作端，与实际使用的下载名称）
```command
dsh plugin --profile [desktop|tui|web|...] add [file path|dsh-finishing-bell@latest|"git+https://github.com/ComplicatedWinds/dsh-finishing-bell.git"]
```
- 命令行查看已经安装的版本，使用
```command
dsh plugin --profile desktop list dsh-finishing-bell
```
- 如果需要卸载，使用
```command
dsh plugin --profile desktop remove dsh-finishing-bell
```
- 如在桌面端操作，在桌面端窗口输入如上包名，通过界面操作即可。

点击「安装」，完成后选择「立即启用」。插件市场收录后，也可直接搜索「完成提示音」安装。

## 更新时提示「无法移除」

如果 DSH 提示「其他配置仍在使用这个组合包的组件」，尤其是刚更新过其他插件并收到重启提示时，可以按以下步骤恢复。

1. 在「插件 → 已安装 → 完成提示音」里停用插件。若已显示「启用插件」，保持停用即可。左下角铃铛的开关只控制声音。
2. 保存工作，完全退出 DSH 桌面端后重新打开。若关闭窗口后仍驻留托盘，请从托盘菜单退出。
3. 保持停用，点击「更新」。更新成功后启用插件，打开铃铛面板，点击 ▶ 试听。

已保存的音量和铃声会保留。从 0.1.0 升级时默认使用原声。若重启后仍提示占用，请检查是否有其他配置重复加载 `dsh-finishing-bell`，无需删除个人设置。

## 提醒类型与设置

在铃铛面板中可以开关提示音、调节总音量和切换铃声。按 Esc 或点击面板外部即可收起。若旧版 DSH 不支持跳转，点击「更多设置」会在面板内展开完整设置。

| 提醒 | 默认铃声 | 触发时机 |
| --- | --- | --- |
| 完成 | 原声，清脆单响 | 主会话正常完成一轮。升级后沿用原先选择的铃声 |
| 等待审批 | 水滴，三声渐快 | 出现待批准的请求。可设置立即、5 秒或 15 秒后提醒，等待期间已处理的请求不响 |
| 出错 | 木敲，一高一低 | 主会话因错误结束本轮 |

每项都可选原声、木敲、水滴、风铃或自定义音频。取消勾选可单独静音，保留铃声，仍可试听。旧版已选「静音」的项目保持关闭，首次勾选会恢复该项默认铃声。

### 最近提醒与会话静音

在「插件 → 已安装 → 完成提示音 → 设置」查看最近 20 条提醒。点击会话名称即可返回对话。多个会话同时完成时会分别记录，铃声仍会合并。没有跳转接口时，记录仅供查看。没有插件设置页的旧版不显示记录，仍可从铃铛的「更多设置」管理会话静音。

- **最近提醒**只在插件设置页显示。记录包含提醒时间、类型和会话标识，完成时有计时数据还会显示用时。会话名称从当前列表读取。记录只保存在当前窗口内存中，刷新页面或卸载插件后清空，不保存对话正文。
- **静音此会话**会暂停该会话的三种声音。也可以展开「会话静音」提前选择主会话或解除静音。静音列表会随设置保存，清空提醒记录不影响它。
- **未响铃原因**会标在记录中，包括勿扰、会话静音、声音关闭或仅后台提醒时窗口处于前台。未达到最短用时的完成事件、延时期间已处理的审批和手动试听不计入记录。

### 勿扰与提醒时机

- **快捷勿扰**　在铃铛面板点选 15 分钟、30 分钟或 1 小时。铃铛上会显示小钟，面板显示剩余分钟数、结束时间和勿扰范围，可提前结束。自然到期后面板会显示一分钟的结束提示，沿用原有开关，不补响，不发送系统通知。
- **勿扰范围**　在「更多设置」里可选全部提醒（默认）、保留出错提醒或只暂停完成提醒。也可自定义 1 至 1440 分钟的勿扰时长。勿扰期间仍可手动试听。
- **完成提醒最短用时**　默认不限，可选 5、10、15、30 秒或 1、2、5 分钟。按本轮开始至结束的时间计算，达到所选时长才播放完成提示，审批和出错提醒不受此项影响。
- **仅后台提醒**　勾选「仅在 DSH 窗口失去焦点时提醒」后，切换到其他应用时才会自动响铃。

### 铃声与音量

点击对应行的「导入」可选择客户端能解码的 MP3、WAV、OGG 等文件，大小不超过 4 MB。插件将前 3 秒转为单声道片段，保存在 DSH 配置中。分享配置时请留意其中的音频内容。确认切换为内置铃声后，会移除该项的自定义片段。

提示音默认开启。总音量和三类提醒各自的音量均可调至 0%～200%。每项默认 100%，沿用已有总音量。总音量为 80% 时，将完成调到 50%、出错调到 150%，实际音量分别为 40% 和 120%。最终音量最高 200%，试听也使用这个音量。关闭自动提醒后仍可试听，音量为零时请先调高音量。如果铃铛显示感叹号，点一次 ▶ 试听。

完整设置底部的「恢复默认设置」会在确认后结束勿扰、解除所有会话静音、移除所有自定义片段、开启全部提醒，恢复 100% 音量和三类默认铃声。完成用时不限，审批立即提醒，仅后台提醒关闭。

请保持客户端打开。半秒内同类提醒只响一次。任务取消、普通提问和子 Agent 结束时不响。

升级时会沿用已保存的开关和音量。DSH 0.0.1-rc.1 和 0.0.1-rc.2 的铃铛位于设置页顶部，其中 0.0.1-rc.1 的更改仅在当前窗口有效。

## 作者与许可证

作者 `bihongcue876` ，[GitHub 仓库](https://github.com/ComplicatedWinds/dsh-finishing-bell) ， [GPL-3.0-only](LICENSE)

Copyright (C) 2026 ComplicatedWinds

再分发时请按 [NOTICE](NOTICE) 保留以下署名。

> Finishing Bell by ComplicatedWinds (ComplicatedWinds/dsh-finishing-bell)

[第三方许可](THIRD-PARTY.txt) · [Schemastery 源码](https://registry.npmjs.org/@deepseek-ai/schemastery/-/schemastery-3.21.0.tgz) · [Cosmokit 源码](https://registry.npmjs.org/@deepseek-ai/cosmokit/-/cosmokit-1.11.0.tgz) · [Zod 源码](https://registry.npmjs.org/zod/-/zod-4.6.6.tgz)

> 如需反馈，请在仓库下提出遇到的问题。
>
> 觉得值得实用，请点Star支持！
