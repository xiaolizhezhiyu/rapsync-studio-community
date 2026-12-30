# 合拍社区版 7.1.0 兼容性与验证范围

两个下载包都从空白工程开始，含主唱、和声和 Ad-lib 三条录音轨及 26 个预设。个人录音、歌词、曲库和工作区数据均不随包分发。

| 功能 | Windows x64 | 桌面 Edge / Chrome |
| --- | --- | --- |
| 多轨录音、剪辑、编曲、效果链 | 支持 | 支持，设备访问取决于浏览器权限 |
| 本机干湿对比、分段参考匹配 | 支持 | 支持 |
| MCP 的 43 个工具、只读与编辑授权 | 支持，需另配客户端 | 只能使用合拍界面 |
| VST3、原生 ASIO、独立提词窗口 | 支持，需相应环境 | 不提供 |

Windows 版需要 WebView2 Runtime，未做数字签名。下载后请核对随发行版提供的 SHA-256 校验值。旧版工程在升级前建议导出副本。浏览器存储与配置和文件位置相关，跨浏览器或移动单文件网页时请先导出工程。

## 本版验证

- **双浏览器**　Edge 和 Chrome 各通过 10 组测试。包含空白启动、WAV 导入、编曲与工作站、工作区、旧工程迁移、混音复测、旧版助手兼容、逐音修正和工程版本操作。浏览器测试使用隔离会话调用本地处理逻辑，实际 MCP 连接在 Windows 程序中测试。
- **旧工程**　分别由 6.1.4 和 7.0.0 创建双声道合成测试工程。导入 7.1.0 后增加鼓机轨、保存并再次打开，校验轨道位置、声道、采样、速度、音量、声像和乐器。
- **真实桌面连接**　从打包程序启动独立 MCP 进程，检查 43 个工具的名称、参数与权限。使用临时配置和合成测试轨，验证参考人声、效果链和气口的组合预览、叠加伴奏、确认写入、自动复测、整组撤回及重做。
- **连接与窗口**　检查长任务中查状态、断线后不重复写入、多窗口选择、三轮最小化与还原，以及隐藏窗口中的静默渲染。
- **录音与设备**　运行合成采集、持续录制、故障切换、模拟驱动、时钟与延迟、离线电平表、片段及音符处理测试。未对每一种蓝牙耳机、声卡、MIDI 键盘、外部插件或第三方客户端做实机验证。

实测说明见 [MCP 混音复测](mcp71.md)。频段偏差、响度、真峰值等指标可用于比较同一段的方案。气口与词位由算法估算，请结合听感检查。未打印的实时外部插件不计入离线复测。

## 开发者复测

先在本机准备 Python、Node.js、Playwright、Edge、Chrome 与桌面构建依赖。复现旧工程迁移需要将旧版网页分别放入下列路径。各轮浏览器测试均使用合成数据，禁止访问真实麦克风。

```powershell
python tools/build.py --desktop
foreach ($browser in 'msedge', 'chrome') {
    $env:RAPSYNC_BROWSER = $browser
    foreach ($test in 'community','composer68','workstation70','workspace68','mcp-mix71','mcp-compat71','mcp-vocal71','mcp-project71') {
        node "tests/$test.cjs"
        if ($LASTEXITCODE) { throw "$test failed" }
    }
    node tests/migration70.cjs 'desktop/build/6.1.4/合拍.html'
    node tests/migration70.cjs 'desktop/build/7.0.0/合拍.html'
}
python tools/check_community.py
python tests/mcp-transport71.py
python tests/workspace68-native.py
python tests/engine47.py
python tools/package_community.py
```
