# 完成提示音 · Finishing Bell 0.1.0

让DeepSeek Harness的主会话正常完成一轮时，插件会在应用内响一声。只要开启声音就能听到，而不通过系统通知。

## 本地安装

1. 打开「插件 → 添加插件」，在「包名」框中粘贴 `.tgz` 安装包的完整路径，无需解压。
2. 点击「安装」，完成后选择「立即启用」。

如果只有源码，在仓库根目录依次运行 `npm ci` 和 `npm pack` 即可生成安装包。

## 在线安装

打开「插件 → 添加插件」，在「包名」框中粘贴以下任一项。

- **npm 包名**　`dsh-finishing-bell`（发布到 npm 后可用）
- **GitHub 地址**　`https://github.com/ComplicatedWinds/dsh-finishing-bell.git`（代码推送到公开仓库后可用）

点击「安装」，完成后选择「立即启用」。插件市场收录后，也可直接搜索「完成提示音」安装。

## 使用

点击左下角「设置」旁的**铃铛**，即可试听、调节音量或关闭提醒。提示音默认开启，初始音量为 100%，最高可调至 200%。如果铃铛显示感叹号，点一次「试听」。

请保持客户端打开。半秒内多个会话完成只响一次。任务取消、报错或子 Agent 结束时不响。

## 作者与许可证

作者 `bihongcue876` ，[GitHub 仓库](https://github.com/ComplicatedWinds/dsh-finishing-bell) ， [GPL-3.0-only](LICENSE)

Copyright (C) 2026 ComplicatedWinds

再分发时请按 [NOTICE](NOTICE) 保留以下署名。

> Finishing Bell by ComplicatedWinds (ComplicatedWinds/dsh-finishing-bell)

[第三方许可](THIRD-PARTY.txt) · [Schemastery 源码](https://registry.npmjs.org/@deepseek-ai/schemastery/-/schemastery-3.21.0.tgz) · [Cosmokit 源码](https://registry.npmjs.org/@deepseek-ai/cosmokit/-/cosmokit-1.11.0.tgz) · [Zod 源码](https://registry.npmjs.org/zod/-/zod-4.6.6.tgz)
