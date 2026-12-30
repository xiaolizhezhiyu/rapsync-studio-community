# 合拍 7.1 人声精修与离线复测

先调用 `hepai_status({})`。从当前窗口返回值中确认工程、`mode`、`session`、目标轨的 `trackId` 以及可选的独立参考人声轨。以下示例用 `call(工具名, 参数)` 代表 MCP 客户端的工具调用，约定返回已解析的数据对象，调用失败抛出异常。示例数字来自合成测试工程，录音从工程第 3.25 秒开始。换工程时按实际音符和气口重选时间。

## 读取与预览

所有时间均为**工程绝对秒数**。片段剪过、倒放过、从另一轨复制过，或只录了后半句，也不需要手动加减音轨偏移。读取和预览支持只读授权，不调用播放设备，不回传音频、歌词正文或文件路径。

```js
async function inspect(call, trackId, referenceTrackId) {
  const { session } = await call("hepai_status", {})
  const range = { session, trackId, referenceTrackId, start: 3.25, end: 5.95 }
  const take = await call("hepai_vocal_notes", range)
  return { range, take }
}
```

- `notes` 的 `midi` 来自原录音，`targetMidi` 来自轨道当前的调式或 MIDI 引导，`edit` 表示已有手动修音。参考音高只取同一时刻的单一参考片段。值不可靠或没有有效重叠时，`reference` 为 `null`。`referenceDeltaCents` 为参考减去录音，正数表示参考较高。切勿把所有差值直接当成修音量。
- `words.rows` 仅含 `line`、`part`、`word`、`start`、`end`。三个序号从 1 开始。中文按字，英文按词。词位按歌词行时间、声能和有声边界估算。纯文本歌词连行位置也只能估算，不能据此断言识别了哪一个字。
- `breaths` 为有声段附近的疑似气口，含置信度、建议衰减和淡化时间。先核对齿音、弱辅音、尾字和伴奏串音，再挑要压低的区间。没有稳定音高或声音太弱时，可能没有候选。
- 单次读取 0.02–60 秒，每页 64 个音符。`next` 非空时保持原参数并传 `cursor: take.next`。读完该窗口后用 `nextStart` 开下一窗，移除旧 `cursor` 和 `end`。词位最多 192 条，气口最多 64 条。遇到 `words.truncated` 或 `breathsTruncated` 请缩小时间范围。

以下操作在一次预览里修一个音，画一段滑音，再压低一个已核对的换气。不要原样套用到其他录音。

```js
async function preview(call, { range, take }) {
  const { session, trackId } = range
  const draft = await call("hepai_vocal_preview", {
    session, trackId, revision: take.revision,
    edits: [
      { kind: "pitch", start: 3.37, end: 3.69, midi: 60,
        amount: 92, keep: 15, glideMs: 22, ease: "early" },
      { kind: "curve", start: 4.29, end: 4.70, points: [
        { at: 4.29, midi: 62 }, { at: 4.48, midi: 62.5 }, { at: 4.70, midi: 61.7 }
      ] },
      { kind: "gain", start: 3.868, end: 4.125, gainDb: -7.5, fadeMs: 19 }
    ]
  })
  const ab = await call("hepai_mix_compare", {
    ...range, planId: draft.planId, includeMix: true
  })
  return { range, draft, ab }
}
```

`ab.before` 和 `ab.after` 是同窗轨道处理前后的测量。`ab.reference` 与 `ab.afterMinusReference` 可用于核对参考差距。`ab.mix.after` 可查看叠加伴奏后的总线真峰值及限幅前峰值。单轨静音、旁通、路由、外部插件未打印等情况要结合 `warnings` 判断。测量变好不能保证主观听感一定更好。

## 叠加效果链或分段匹配

要在同一预览上调整 EQ，传 `basePlanId`。示例在当前链末尾加一台设备。已满 16 台时需要先读取 `hepai_rack_get`，通过索引或设备编号调整已有设备。

```js
async function addEq(call, { range, draft }) {
  const { session, trackId } = range
  const rack = await call("hepai_rack_preview", {
    session, trackId, basePlanId: draft.planId,
    operations: [{ op: "add", type: "eq", params: { mid: 2, freq: 2800 } }]
  })
  const ab = await call("hepai_mix_compare", {
    ...range, planId: rack.planId, againstPlanId: draft.planId, includeMix: true
  })
  return { range, rack, ab }
}
```

若还需要按段落拟合参考，可用上一步的 `rack.planId` 继续生成候选。例中两段都是同一个人声轨的工程时间。用自己的主歌、副歌或不同唱法的起止时间替换。

```js
async function fit(call, { range, rack }) {
  const { session, trackId, referenceTrackId } = range
  const result = await call("hepai_mix_match", {
    session, trackId, referenceTrackId, basePlanId: rack.planId, passes: 2,
    sections: [{ start: 3.25, end: 4.80 }, { start: 5.15, end: 5.95 }]
  })
  if (!result.improved || !result.planId) return { result }
  const ab = await call("hepai_mix_compare", {
    ...range, planId: result.planId, includeMix: true
  })
  return { result, ab }
}
```

- 对比和复测的显式起止时间需成对提供，窗口 0.05–120 秒。分段匹配允许 1–8 段，每段至少 0.6 秒，按时间递增且互不重叠，首尾总跨度最多 90 秒。传 `sections` 后不要再传顶层 `start`、`end`。也可只传一对起止时间，按工程演唱段落拆分。迭代 1–4 轮。
- 缺少重叠人声、参考歌手不符或结果没有改善时，检查 `sections`、`reason` 和 `warnings`。没有可用 `planId` 时不要提交该次匹配。参考只参与测量，不会把它的声音写入录音。

## 选择一份方案提交

只提交最终选中的一份，前面的草稿无需逐个应用。应用前需允许编辑、暂停播放并结束录音或拖动。切换授权会更换会话，须重新查询和预览。

```js
async function commitChosen(call, range, choice, selected) {
  // choice 为 vocal、rack 或 match。selected 分别传 draft、rack 或 result。
  if (!["vocal", "rack", "match"].includes(choice) || !selected?.planId ||
      selected.trackId !== range.trackId) throw Error("没有选择本轨的有效预览")
  const tool = choice === "vocal" ? "hepai_vocal_apply" : "hepai_mix_commit"
  return call(tool, { session: range.session, planId: selected.planId, confirm: true })
}
```

经过比较的混音候选由 `hepai_mix_commit` 在写入后自动复测，可查看 `verification.status`。单独提交修音或另测一段时，用原窗口调用 `hepai_mix_render`，例如 `{ session, trackId, start: 3.25, end: 5.95, stage: "track" }`，省略旧计划编号。整组编辑共占一个历史步骤。`hepai_undo({session})` 撤回，`hepai_redo({session})` 重做。用户已手动修改时不要越过其编辑执行 MCP 撤回。提交结果未知时先读取状态和已写入的音符，避免重复叠加增益。

## 精修限制

- 单次 1–64 个操作，或只传本轨 `tone`。单条音高操作 0.004–12 秒，整批音高操作累计最多 60 秒。选区必须落在同一片段内。同一片段的两次音高操作不能重叠，叠轨时用 `clipId` 指定目标。气口增益是轨道自动化，不能隔离同时响起的两个片段。
- `pitch` 的 `midi`、`deltaCents`、`snap` 三选一。`snap` 取 `key` 或 `semitone`。目标 MIDI 24–96，可含小数，最多偏离原音一个八度。`curve` 的 2–24 个点按工程时间递增。`amount` 和 `keep` 为 0–100，`glideMs` 为 0–180。`ease` 可为 `smooth`、`linear`、`early`、`late`。
- `dry` 让选区跳过修音。`clear` 清除选区的手动修音，整轨自动修音仍可能生效。原本关闭修音的轨道，手动修音默认只作用在选区。若希望整轨自动修音，显式传 `tone: { enabled: true, localOnly: false, strength: 75, speed: 65 }`。只想暂时关闭可传 `tone: { enabled: false }`，原有音符保留。
- `gain` 在既有增益基础上加减，长度 0.008–16 秒，`gainDb` 取 −24 至 +6 dB 的非零值，`fadeMs` 取 2–180 的整数，过长自动缩至半个区间。跳过锁定点、空白区和同轨重叠片段。自动化按毫秒保存，最多 512 个点。非线性曲线在插点时会用额外节点近似原形。
- 人声草稿仅保留最近一份，有效期五分钟，绑定当前会话、工程版本和音轨。重新预览、授权变化、编辑工程或切换项目后请重新获取。写入的是片段音高、自动化和轨道配置，原录音采样保持不变。

合成测试位于 [tests/mcp-vocal71.cjs](https://github.com/xiaolizhezhiyu/rapsync-studio-community/blob/v7.1.0/tests/mcp-vocal71.cjs)。它使用静音、离线的浏览器环境，覆盖候选隔离、倒放和复制片段、分页、曲线及气口、效果链组合提交、复测、工程读回和撤回。实际录音仍需核对词位、参考是否同一句及气口是否误判。
