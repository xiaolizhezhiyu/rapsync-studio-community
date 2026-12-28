<p align="center">
  <img src="docs/showcase/rapsync.png" width="100%" alt="RapSync 合拍 · 多轨人声工作站">
</p>

<p align="center">
  <strong>v6.1.4</strong> &nbsp; · &nbsp; Windows x64 / Web &nbsp; · &nbsp; <a href="LICENSE">MIT</a>
</p>
<p align="center">
  <a href="#快速开始"><strong>快速开始&nbsp;›</strong></a>　<a href="#制作指南">制作指南&nbsp;›</a>　<a href="docs/testing.md">运行测试&nbsp;›</a>
</p>

<br>

<h2 align="center">录下主唱，再和自己合唱。</h2>
<p align="center">
  循环录一句，挑出最喜欢的那一遍。<br>
  叠上和声，留几个空拍给 Ad-lib。
</p>

<p align="center">
  <a href="docs/showcase/timeline.png"><img src="docs/showcase/timeline.png" width="100%" alt="合拍多轨录音台，七条轨道展示伴奏、主唱、和声、Ad-lib 与左右叠唱的片段编排"></a>
</p>

<p align="center">
  <a href="docs/session39.md">循环录制</a>　 ·　 <a href="docs/edit46.md">片段剪辑</a>　 ·　 <a href="docs/timing61.md">录音对齐</a>
</p>

<br>

<h2 align="center">主唱近一点，和声远一点。</h2>
<p align="center">
  从 26 组人声预设里选一种音色。<br>
  逐轨搭配效果器，切换 A/B 听差别。
</p>

<p align="center">
  <a href="docs/showcase/effects.png"><img src="docs/showcase/effects.png" width="49%" alt="效果器工作台，和声轨使用轻空灵预设，展示均衡曲线、效果器与 A/B 切换"></a>&nbsp;<a href="docs/showcase/mastering.png"><img src="docs/showcase/mastering.png" width="49%" alt="总线与智能母带，分别控制主唱、叠唱、Ad-lib 和伴奏，并比较母带响度与真峰值"></a>
</p>

<p align="center">
  <a href="docs/workstation50.md">效果器工作台</a> &nbsp;·&nbsp; <a href="docs/showcase/mixer.png">查看调音台</a> &nbsp;·&nbsp; <a href="docs/mix40.md">总线与母带</a>
</p>

<p align="center"><sub>社区版实机截图，使用合成测试数据。点图放大。</sub></p>

<p align="center"><img src="docs/showcase/signal.svg" width="72%" alt=""></p>

## 快速开始

**录音和混音都在本机完成，无需账号。** 首次打开有主唱、和声和 Ad-lib 三条空轨。点「导入本地歌曲」载入伴奏，或点「进入录音台」直接开录。

准备 Python 3.11+ 和 Node.js 22+。克隆仓库后，在项目根目录运行以下命令。

```sh
python -m pip install Pillow
python tools/build.py
```

用 Edge 或 Chrome 打开 `desktop/build/6.1.4/合拍.html`。安装依赖后，网页构建可离线完成。

<details>
<summary><strong>Windows 桌面版</strong>　使用 WebView2 和原生 WASAPI</summary>

准备 WebView2 Runtime、Visual Studio C++ x64 构建工具、Windows SDK 和 .NET Framework 4.x 的 64 位 C# 编译器。完成上方的依赖安装后，在 PowerShell 中运行以下命令。

```powershell
.\tools\prepare_webview2.ps1
python tools/build.py --desktop
& '.\desktop\build\6.1.4\合拍.exe'
```

第一条命令只需运行一次。脚本会从 NuGet 获取固定版本的 SDK 并核对散列。已有对应安装包时，可以传入 `-Package` 参数指定路径。

需要本机分轨、ASIO 声卡或 VST3 插件时，请参阅[可选依赖](docs/optional-engines.md)。

</details>

<details>
<summary><strong>浏览器录音</strong>　无法获得麦克风权限时</summary>

如果浏览器限制本地文件使用麦克风，可在项目根目录运行以下命令。

```sh
python -m http.server 8765 --bind 127.0.0.1 --directory desktop/build/6.1.4
```

访问 [本机预览](http://127.0.0.1:8765/)，打开「合拍.html」，在浏览器中允许访问麦克风。

</details>

<details>
<summary><strong>存储与迁移</strong>　找到工程，保留录音</summary>

桌面版的工程和设置位于 `%LOCALAPPDATA%\RapSyncCommunity`。网页存储按浏览器和站点区分。切换网址、浏览器或桌面端前，请先导出工程，再在新环境中导入。

社区版初始曲库为空，不附带歌曲、歌词、个人工程或远程备份。请导入有权使用的素材。声音风格预设是独立设计的参数组合。

</details>

## 制作指南

| 制作环节 | 指南 |
| :--- | :--- |
| 录音 | [循环录制与选句](docs/session39.md) · [设备校准与局部对齐](docs/timing61.md) |
| 修音 | [音准与滑音](docs/tune44.md) · [人声诊断](docs/vocal49.md) · [声音档案](docs/voice60.md) |
| 编排 | [片段、拉伸与分组](docs/edit46.md) · [和声与叠唱](docs/creative41.md) · [说唱特效](docs/lab45.md) |
| 混音 | [工作站与音频引擎](docs/workstation50.md) · [独立调音台](docs/float46.md) · [母带与导出](docs/mix40.md) |
| 扩展 | [MIDI 与 VST3](docs/producer42.md) · [制作助手与 MCP 授权](docs/assistant48.md) |

<details>
<summary><strong>参与开发</strong>　源码、测试与反馈</summary>

- [src](src/) 包含录音、剪辑、混音界面以及 Windows 宿主和音频引擎。
- [tools](tools/) 包含构建脚本和本机音频处理进程。[voices.json](assets/voices.json) 保存人声预设。
- [tests](tests/) 使用合成数据检查音频处理、播放计时、录音和故障恢复。运行方式见[验证说明](docs/testing.md)。

[反馈问题](https://github.com/xiaolizhezhiyu/rapsync-studio-community/issues/new)时，请附上系统与应用版本、复现步骤和预期结果。请勿上传未授权音频、私人录音、工程、密钥或未脱敏的日志。

</details>

<br>

<p align="center">
  <sub>RapSync Community &nbsp;·&nbsp; <a href="LICENSE">MIT 许可证</a> &nbsp;·&nbsp; <a href="THIRD_PARTY.md">第三方许可</a></sub>
</p>
