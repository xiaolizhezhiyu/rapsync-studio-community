# 7.0.0 兼容性与验证范围

社区版首次启动是空白工程，默认提供主唱、和声和 Ad-lib 三条录音轨。可以先打开编曲工作台创建伴奏。桌面版与浏览器分别保存项目，跨环境移动请使用工程备份。

## 验证范围

| 环境 | 验证内容 |
| --- | --- |
| Windows x64、WebView2 | 从独立程序启动，核对空白曲库、导入界面和 26 个预设。使用隔离的临时目录，不访问个人项目。 |
| Windows 桌面 Edge 159、Chrome 159 | 空白启动、本地 WAV 导入、录音台、MIDI 读写、采样重开、鼓机和虚拟乐器、拖动、缩放、撤回、窄屏布局、工作区停靠和模拟刷新率。 |
| 6.1.4 → 7.0.0 | 用 6.1.4 生成双声道测试工程，在 7.0 新增鼓机轨、保存并重开，核对声道、采样、位置、速度、音量、声像及乐器。 |
| 音频路径 | 自动比较合成测试信号的后台与主线程渲染。以相同音量、声像和轨道起点，比较整曲输出和总线参考，检查静音、独奏和推子前发送。 |
| MCP | 独立进程协商、25 个工具枚举、只读与编辑模式切换、编曲预览与确认、旧授权与重复提交拦截、撤回、测试素材入库与信息补全。 |
| 多屏和驱动 | 模拟副屏移除、负坐标和窗口越界，检查原生提词绘制。使用模拟音频设备测试共享缓冲区和驱动处理。 |

物理 MIDI 键盘、独立 ASIO 声卡、蓝牙耳机及多台实物显示器未逐一实测。刷新率测试使用模拟时钟。第三方插件和硬件驱动需要分别验证。没有提供 macOS、Linux 或移动端原生安装包。

## 复测

从仓库根目录执行。需要 Python、Node.js、Playwright 和对应浏览器，桌面构建条件见[首页](../README.md)。跨版测试第二个参数为本机旧版网页路径，可以直接用 6.1.4 发行包内的文件。

```powershell
python tools/build.py --desktop
foreach ($browser in 'msedge', 'chrome') {
    $env:RAPSYNC_BROWSER = $browser
    node tests/community.cjs
    node tests/composer68.cjs
    node tests/workstation70.cjs
    node tests/workspace68.cjs
    node tests/migration70.cjs 'desktop/build/6.1.4/合拍.html'
}
python tools/check_community.py
python tests/workspace68-native.py
python tests/engine47.py
python tools/package_community.py
```

MCP 自检使用临时生成的测试脉冲，窗口保持隐藏。分发脚本仅打包程序、使用说明和许可证，重新读取压缩包逐项核对并生成 SHA-256 清单。
