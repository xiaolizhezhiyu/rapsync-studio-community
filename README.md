# 合拍 RapSync Community

**在本机完成多轨录音、人声修整和混音。** 你可以先录一条主唱，循环补录其中一句，再把和声与 Ad-lib 分轨处理，在同一个工程里完成混音和导出。

6.1.4 · Windows x64 桌面端与单文件网页版 · [MIT](LICENSE) · [第三方许可](THIRD_PARTY.md)

## 快速开始

准备 Python 3.11 或更新版本和 Node.js 22 或更新版本。克隆仓库后，在项目根目录运行以下命令。首次安装 Pillow 需要网络，后续网页构建可离线进行。

~~~sh
python -m pip install Pillow
python tools/build.py
~~~

在近期版本的 Edge 或 Chrome 中打开生成的 **desktop/build/6.1.4/合拍.html**。如果浏览器限制本地文件的录音权限，可以运行下列命令，然后访问 [本机预览](http://127.0.0.1:8765/) 并打开页面中的合拍文件。

~~~sh
python -m http.server 8765 --bind 127.0.0.1 --directory desktop/build/6.1.4
~~~

首次打开从三条空白人声轨开始。点「导入本地歌曲」选择你有权使用的音频，或点「进入录音台」直接录制。切换浏览器、网址或桌面端时，本机存储相互独立，迁移前请先导出工程。

## 一段人声的制作流程

| 想做什么 | 从哪里开始 |
| --- | --- |
| 录主唱或补一句 | [录音台与循环录制](docs/session39.md) · [设备延迟和局部对齐](docs/timing61.md) |
| 改音准和演唱细节 | [专业修音与多遍选句](docs/tune44.md) · [人声诊断](docs/vocal49.md) · [声音档案](docs/voice60.md) |
| 编排人声 | [片段、拉伸与分组](docs/edit46.md) · [和声和叠唱](docs/creative41.md) · [说唱特效](docs/lab45.md) |
| 混音和导出 | [工作站与音频引擎](docs/workstation50.md) · [独立调音台](docs/float46.md) · [总线和母带](docs/mix40.md) |
| 连接外部工具 | [MIDI 与 VST3](docs/producer42.md) · [制作助手和 MCP 授权](docs/assistant48.md) |

## Windows 桌面版

桌面版使用 WebView2 和原生 WASAPI。需要已安装的 WebView2 Runtime、Visual Studio C++ x64 构建工具、Windows SDK 以及 .NET Framework 4.x 的 64 位 C# 编译器。请在 PowerShell 中执行。第一条命令从 NuGet 获取固定版本的 WebView2 SDK 并校验散列，只需运行一次。已有对应包时，可以给脚本传入 -Package 参数指定本机包路径。

~~~powershell
.\tools\prepare_webview2.ps1
python tools/build.py --desktop
& '.\desktop\build\6.1.4\合拍.exe'
~~~

社区版将桌面工程与设置保存在 %LOCALAPPDATA%\RapSyncCommunity 下。仓库没有附带歌曲、商业音源、歌词、录音、个人项目或远程备份。声音风格预设是独立设计的参数组合。普通录音和混音不需要 GitHub 账号或云端服务。分轨、ASIO 和 VST3 需要额外的[本机依赖](docs/optional-engines.md)。

## 构建与测试

- **src/** 包含录音、编辑、混音界面以及 Windows 宿主和音频引擎。
- **tools/** 包含打包脚本和可选的本机音频处理进程。
- **assets/voices.json** 保存 26 组人声预设。构建器只读取预设数据，初始曲库为空。
- **tests/** 使用合成数据覆盖音频处理、播放计时、录音和故障恢复。测试方法见[验证说明](docs/testing.md)。

欢迎提交可复现的问题和改进。请附操作系统、应用版本、最小复现步骤与预期结果。请勿在公开 Issue 中附上未经授权的音频、个人录音、私密工程、密钥或未脱敏的日志。
