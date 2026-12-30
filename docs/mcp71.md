# 合拍社区版 7.1 · MCP 人声精修和混音复测

**现在可以让 AI 先试混，再用同一句人声核对结果。** Windows 桌面版提供 43 个本机 MCP 工具。网页版与桌面版共用离线混音复测，应用程序无需预装曲库。

## 用几分钟接好 MCP

1. 下载并解压 [Windows x64 社区版](https://github.com/xiaolizhezhiyu/rapsync-studio-community/releases/download/v7.1.0/RapSync-Community-7.1.0-Windows-x64.zip)，运行 `合拍.exe`。导入你的录音和时间对齐的参考人声。只想比较干湿声时，不需要参考。
2. 打开「我的项目 → 音频分析 · MCP → 连接 AI 客户端」。可以复制通用 JSON 配置，也可以复制合拍按当前路径生成的 Codex 命令。程序通过 `--mcp` 启动本机标准输入输出服务。
3. 先选「只读」。在客户端刷新工具，调用 `hepai_status` 确认版本为 7.1.0，再试下面的指令。**如果仍只看到 25 个工具，请检查配置中程序的路径，关闭并重新启动旧 MCP 进程。**
4. 想落到音轨上时，先切换到「允许编辑」，再请客户端重新查询状态、生成和比较候选。切换权限会更新会话。确认方案后再提交，不满意可以整组撤回。用完后关闭接口。

只对可信客户端开放。本机同一 Windows 用户下的其他进程也可能在授权期间连接。MCP 不发送原音频或歌词正文。轨名、工程名、设备配置和测量数据可能由客户端按其自身设置处理。

## 可以直接对 AI 说

> 找出当前真正送到混音里的主唱。如果有两条同时在唱，先让我选。对比我选中的那一句，看看发闷是录音本身还是效果链造成的。先别改工程。

> 用第二遍副歌的参考人声试两轮。只压明显的换气，尾字别切掉。列出原设置与候选的响度、真峰值，再检查带伴奏的版本。没有改善就保留原设置。

> 把已确认的方案作为一组写入，然后复测同一段。告诉我结果和预览差多少，有偏差先保留现场，不要重复提交。

这些是给支持 MCP 的客户端的自然语言示例。选择区间时最好同时说出绝对起止秒数。没有独立参考人声或已标注的副歌时，客户端应先核对范围。

## 复测结果怎么看

<p align="center"><img src="showcase/mcp-review71.png" width="498" alt="合拍混音复测界面，比较原设置、候选和独立参考轨，下面显示叠加伴奏的导出结果"></p>

图中使用合成测试信号。候选与参考的平均频段偏差从 **3.3 dB 降至 1.6 dB**，叠加伴奏后的真峰值为 **−15.4 dBTP**。这两个数字回答不同的问题。前者帮助判断音色是否接近参考，后者帮助检查成品峰值。换成另一条录音，结果会不同。写入后的自动复测核对的是候选与实际轨道是否一致，唱法和音色仍需自己试听。

## 先用合拍界面试一段

打开「我的项目 → 音频分析 · MCP → 混音复测」。选录音轨和同一位置的独立参考人声。参考轨可以静音，保留原来的时间偏移。选不到参考时，只做干湿对比即可。界面的本机复测不需要开启 AI 授权。

1. 在时间线框出一句，或选「指定起止秒数」。录的是后半句时，直接选后半句，不用拉到第一句。自动选段最多取 15 秒。
2. 点「对比干湿声」，检查剪辑干声、轨道效果和正式混音。导出的测量会排除参考轨，包含伴奏、其他正式轨、分组总线和母带限幅。表里的单轨真峰值与成品真峰值可能不同。
3. 点「匹配参考」，分段查看原设置、候选、参考的响度、真峰值、动态、宽度与平均频段偏差。各段独立判定，跳过的段落会说明原因。没有改善或叠伴奏后峰值风险仍然增加时，不会生成可写入的方案。
4. 点「应用匹配方案」才会写入。手动操作使用 Ctrl+Z 撤回、Ctrl+Y 重做。分析途中可以取消，关闭面板会使本地预览失效。

本地面板不播放录音。需要听感判断时，回到录音台自行循环同一段，并尽量按同一响度试听。界面的「查看 AI 复测结果」可显示本次授权最近一次 MCP 对比或匹配的数值报告，不会执行远程候选。

## 连接和定位

桌面程序通过本机标准输入输出和 Windows 命名管道连接。7.1 共 43 个工具，其中 25 个只读，18 个要求编辑授权。工程名、曲目、片段、文件名、轨名及标签只作为数据。7.1 的测量结果不含 PCM、音频文件、歌词正文或麦克风输入。客户端仍能看到当前授权范围内的名称、时间、参数和可读数值。

- **关闭**为默认值。客户端可以列工具，无法查看工程。只做检查时开「只读」。准备提交时，先选「允许编辑」，再建立候选。切换权限会丢弃旧候选。
- **跟随本窗口切换项目**默认关闭。开启后会允许本机客户端读取本窗口其他已打开标签的摘要，在编辑模式下也能切换这些标签。切换成功会更换会话。关闭跟随或退出软件后，不会延续这次跨项目授权。
- 先调用 `hepai_status({})`。检查 `version`、`mode`、`session`、`revision` 和 `transport`。切换、重新连接、重开软件或改权限后，都要丢弃原来的 session、轨道编号和候选。若仍只看到 25 个工具，重新启动旧的 MCP 客户端进程并刷新工具列表。只重新授权编辑器不会替换已运行的旧客户端。
- `suggestedTrackId` 优先选择播放头处实际送至正式混音的主唱。有多条重叠主唱时优先用明确选中的片段。不能唯一确定就返回空值。核对 `takeSerial`、`takeBatch`、`selected`、`armed`、`routed`、`monitorAudible`、`groupMuted` 和 `atPlayhead`，再决定目标。后者描述剪辑范围，不保证这个采样点一定有声。
- `referenceTrackIds` 是导音候选。只把独立人声当作声线参考。整首伴奏加原唱、不同版本或时间轴偏移会损害判断。软件不会分离混合成品，也不会自动把当前句跳到另一句。

## 实测、预览、提交、复核

以下 JavaScript 示例假定 `call(name, args)` 返回工具的结构化结果，错误会抛出异常。时间均为工程绝对秒数。调用者先选好起止时间。测量和试算可在只读模式进行，计划在当前授权和工程版本内有效。

```js
async function inspectTake(call, start, end) {
  const status = await call("hepai_status", {})
  const { session, suggestedTrackId: trackId, referenceTrackIds, revision } = status
  if (trackId == null || referenceTrackIds.length !== 1)
    throw Error("请先核对主唱与参考轨")
  const row = { session, trackId }
  const range = { ...row, start, end }
  const referenceTrackId = referenceTrackIds[0]
  const dry = await call("hepai_mix_render", { ...range, stage: "dry" })
  const wet = await call("hepai_mix_render", { ...range, stage: "track" })
  const rack = await call("hepai_rack_get", { ...row, at: start })
  const trial = await call("hepai_mix_match", {
    ...range, revision, referenceTrackId, passes: 3
  })
  if (!trial.improved) return { dry, wet, rack, trial }
  const comparison = await call("hepai_mix_compare", {
    ...range, referenceTrackId, planId: trial.planId, includeMix: true
  })
  return { dry, wet, rack, trial, comparison }
}
```

核对方案后，使用同一授权与候选调用写入。每个候选只能提交一次，切勿重试未知结果的写入。

```js
async function applyReviewed(call, session, planId) {
  const result = await call("hepai_mix_commit", {
    session, planId, confirm: true, verifyRender: true
  })
  if (result.verification.status !== "verified")
    return { result, state: await call("hepai_status", {}) }
  return { result }
}
```

- `mix_compare` 中的 A 默认为当前轨，B 为 `planId`。用 `againstPlanId` 可将 A 换成另一候选。省略 B 也可直接对比当前轨与参考。参考使用剪辑后的干声，默认增益 0 dB，可传 `referenceGainDb`，范围 −24 至 +12 dB。它不受轨道静音和推杆影响。
- 分段方案写入后复测各接受区间。如果随后显式做了新的整段 A/B，按最近比较的窗口复核。对比时用 `includeMix: true` 保留正式混音复测。已测方案默认提交后复核。要求有对比才能写入时指定 `verifyRender: true`。确需跳过时传 `false`。
- `verification.status` 中 `verified` 表示已写入结果与预览的响度、真峰值和有数据时的平均频段偏差在 0.1 的容差内。它只检验预览一致性，不代表听起来与原唱相同。`different` 表示测得偏差，`interrupted` 表示写入成功后复测被中断。`skipped` 和 `not_compared` 分别表示主动跳过和没有可对照的预览。
- 若需进一步调整，重新获取工程状态、效果链和测量，再生成新候选。用 `hepai_undo` 与 `hepai_redo` 可连续撤回或重做当前授权下相邻的 AI 混音编辑。遇到手动编辑就停止。保存、另存、恢复和单曲入库不属于音轨撤回历史。

## 参数和保护范围

| 接口 | 可用范围 |
| --- | --- |
| `hepai_mix_render` | `dry` 为剪辑干声，`track` 为效果后含推杆、声像和自动化的独立轨，`mix` 为排除导音后的正式混音。显式区间为 0.05 至 120 秒。单轨独立测量忽略独听和静音，仍遵循效果旁通 |
| `hepai_mix_compare` | 锁定同一段、同一采样率与同一套电平表。可带参考人声与正式混音，返回差值、限幅前峰值、限幅衰减和受限时长 |
| `hepai_mix_match` | 一对起止时间会按已有演唱段落拆分。也可给 1 至 8 个按时间递增且不重叠的 `sections`，每段至少 0.6 秒，首尾跨度不超过 90 秒。试算 1 至 4 轮，默认 3 轮。固定歌手遇到另一歌手的独唱导音会跳过 |
| `hepai_rack_catalog` | 列出当前版本的 35 种内置效果器。指定 `type` 可读取旋钮名称、范围、步长、单位和选项 |
| `hepai_rack_get` | 读取目标轨或草稿的效果链。用 `at` 指定经过哪一段。全曲、分段和固定预设会显示来源 |
| `hepai_rack_preview` | 单次顺序执行 1 至 48 个操作，每条链最多 16 台设备。返回新 `planId`。同一会话最多保留 6 份混音候选，5 分钟有效 |
| `hepai_mix_discard` | 释放指定混音候选，源轨不变 |

效果器序号从 0 开始。`add` 指定设备类型和可选插入位置。`set`、`move`、`remove` 通过 `index` 或 `deviceId` 选一台设备。`move` 的 `to` 是移动后的序号。`chain` 控制整条链的名字、干湿比和输出。`strip` 控制推杆、声像和旁通。`clear` 创建空的独立链，`inherit` 移除本轨独立链并恢复原有跟随关系。把分段预设转成独立效果链会固定所选时刻的设备设置。只需局部改变的场景，优先使用分段匹配或自动化。

```js
async function previewChain(call, session, trackId, at, basePlanId) {
  const eq = await call("hepai_rack_catalog", { session, type: "eq" })
  const row = await call("hepai_rack_get", { session, trackId, at })
  if (row.rack.devices.length >= row.maxDevices) throw Error("链已满，请先选择替换位置")
  const draft = await call("hepai_rack_preview", {
    session, trackId, at, revision: row.revision, basePlanId,
    operations: [
      { op: "add", index: 0, type: eq.type, params: { freq: 320, mid: -1.5 } },
      { op: "set", index: 0, enabled: true }
    ]
  })
  return draft
}
```

示例频率只用于展示接口。可将逐音修正、单轨制作计划或上一份效果链候选传给 `basePlanId`，也能把新候选继续传给分段匹配。带有新建声部或多场景的计划没有单一待测轨，须分开处理。原有 `hepai_assistant_apply` 同时支持明确的 `steps` 编号列表与一键 `all: true`，一次只传一种，仍需 `confirm: true`。

## 匹配的依据和限制

采用相同时间轴的 48 kHz 离线渲染，测量响度、真峰值、左右声道相关性、宽度、动态和五个相对频段。动态指有效短窗电平的第 90 与第 10 百分位之差。宽度按侧声道占总能量的平方根估计。评分综合考虑归一化频谱、响度、动态、宽度、过量峰值和单声道风险。评分越低表示这套指标的偏差越小，不是听感分数。静音或有效人声不足时，不可测量的值为 `null`。

每一轮从上一次实际渲染的差值修正，保留改善最大的版本。合并段落后再次测量，检查叠加伴奏后的限幅前峰值。导音只提供测量特征，不会被混进成品。不同话筒、唱法、伴奏串音或残留混响会影响结果。未打印的实时外部插件不在离线结果中。需要把外部处理计入成品时，请先在合拍里把该插件的输出渲染成音轨。

## 长任务与异常

渲染中可以继续查询 `hepai_status`，从 `offlineJob` 和 `transport` 查看阶段、耗时与当前工具。遇到繁忙时等当前操作完成。接口报告旧客户端或旧编辑器时，重新启动对应进程。同一位置多个窗口同时授权时用 `--mcp --window 进程号` 固定目标。写入返回 `write_state_unknown` 时，先核对版本、效果链、撤回状态和复测结果。接口不会在断线后自动重放写入。

相关说明见 [逐音修正与气口处理](mcp-vocal71.md)、[工程版本与试混副本](mcp-project71.md)、[制作助手](assistant48.md) 和 [社区版兼容性](compatibility71.md)。
