# 用 MCP 保存混音、对比副本和恢复工程

在合拍「我的项目 → 音频分析 · MCP」里选择权限。只读模式可以查看当前工程和它的版本时间线。要保存快照、做副本或切换工程，请开启「允许编辑」并暂停播放和录音。

## 推荐的混音流程

1. 使用 `hepai_status` 取得当前会话的 `session`。再调用 `hepai_project_overview`，记下 `revision` 和 `expected`。前者是内存中的编辑序号，后者是最近一次保存的版本标记。尚未存入项目库时，`expected` 为 0。
2. 用 `hepai_project_checkpoint` 将当前状态保存为「混音前」。该工具沿用项目的备份策略，并保留上一版。保存成功后使用返回的新 `expected`。
3. 要把另一种混音方案完全隔离，调用 `hepai_project_copy`，取名「副歌试混」。设 `open` 为 `true` 可保存后立即进入副本。只想保留副本时省略这个字段，原标签页会保持当前状态。
4. 在副本内完成离线对比和调整。切换成功后，先重新调用 `hepai_status` 获取新会话，再读取轨道编号。原工程的计划、素材与撤回记录不会授权给新会话。
5. 要回到历史状态，先调用 `hepai_project_versions`。选择 `restorable` 为 `true` 的版本，向 `hepai_project_restore` 提交它的 `version` 和新的工程名。加上 `open: true` 即可恢复并打开独立副本，原件和原版本时间线继续保留。

## 调用参数

四个写操作都要传入 `session`、`revision`、`expected` 和 `confirm: true`。只有在确认用户希望执行该操作时才提交确认。每次编辑、自动保存或手动保存后，先刷新工程概览。

| 工具 | 额外参数 | 返回或行为 |
| --- | --- | --- |
| `hepai_project_overview` | 可选 `start` | 当前工程的保存状态和可切换目标，见 `targets.items` |
| `hepai_project_versions` | 可选 `start` | `versions.items` 按时间倒序。第一行是当前已保存版本，未保存的编辑尚未进入时间线 |
| `hepai_project_checkpoint` | `name` | 当前工程的命名快照和新保存标记 |
| `hepai_project_copy` | `name`，可选 `open` | 复制内存中的编辑、素材和录音历史。默认返回可切换的 `targetId` |
| `hepai_project_restore` | `name`、`version`，可选 `open` | 从当前工程的本机备份恢复到独立副本。不会触发云端下载 |
| `hepai_project_switch` | `targetId` | 打开已授权的标签页或刚创建的副本。切换后刷新会话 |

只读操作需要 `session`。列表使用从 0 开始的 `start`，每页最多 32 条。使用相应列表的 `next` 读取下一页，返回 `null` 时结束。

### 将本机历史版本恢复为副本并打开

以下是发送给 `hepai_project_restore` 的参数示例。请用当前会话、概览和时间线实际返回的值替换示例中的标记。

```json
{
  "session": "来自 hepai_status",
  "revision": 12,
  "expected": 1798600123456,
  "version": 1798600012345,
  "name": "主歌 · 回到混音前",
  "open": true,
  "confirm": true
}
```

## 授权和异常处理

- 默认仅开放当前工程、它的版本信息和本次授权新建的副本。要查看或切换同一窗口中已打开的其他标签，需在界面勾选「跟随本窗口切换项目」。接口不接受任意项目路径或库内编号。
- 切换目标只在当前会话中有效，最长 5 分钟。切换、重新授权或断开连接会清除旧标记。标签过期可以刷新概览。已过期的副本仍在「我的项目」中，可由用户打开。
- 待保存或保存失败时禁止自动切换。可先创建命名快照，或用 `open: false` 保存副本，保留原工程的未保存状态。请在切换前处理尚未加入工程的临时素材。
- 如果另一个窗口已保存同一工程，请保留本窗口编辑并另存副本，再核对两边的改动。过期的保存标记无法覆盖新版。
- 如果返回 `copySaved: true` 及 `switched: false`，说明副本已在项目库，切换未完成。请先刷新工程状态，避免重复创建副本。
