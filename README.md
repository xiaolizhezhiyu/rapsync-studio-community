<p align="center">
  <img src="docs/showcase/rapsync.png" width="100%" alt="RapSync 合拍 · 多轨人声工作站">
</p>

<p align="center">
  <a href="https://github.com/xiaolizhezhiyu/rapsync-studio-community/releases/download/v6.1.4/RapSync-Community-6.1.4-Windows-x64.zip"><img src="docs/showcase/windows.svg" width="161" alt="下载 Windows x64 免安装版"></a>&nbsp;
  <a href="https://github.com/xiaolizhezhiyu/rapsync-studio-community/releases/download/v6.1.4/RapSync-Community-6.1.4-Web.zip"><img src="docs/showcase/web.svg" width="111" alt="下载单文件网页版"></a>
</p>

<p align="center">
  <a href="https://github.com/xiaolizhezhiyu/rapsync-studio-community/releases/tag/v6.1.4"><strong>v6.1.4 正式版</strong></a> &nbsp;·&nbsp; <a href="#快速开始">快速开始</a> &nbsp;·&nbsp; <a href="#制作指南">制作指南</a> &nbsp;·&nbsp; <a href="LICENSE">MIT</a>
</p>

<br>

<h2 align="center">录下主唱，再和自己合唱。</h2>
<p align="center">
  循环录一句，挑出最喜欢的那一遍。<br>
  按住 Ctrl 拖到另一轨，原片段留在原位。
</p>

<p align="center">
  <a href="docs/showcase/timeline.png">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="docs/showcase/timeline.png">
      <img src="docs/showcase/timeline.gif" width="100%" alt="跨轨复制演示。将绿色主唱片段拖到和声轨，吸附到相同时间，再点撤回复原。">
    </picture>
  </a>
</p>

<p align="center">
  <a href="docs/session39.md">循环录制</a>　 ·　 <a href="docs/edit46.md">片段剪辑</a>　 ·　 <a href="docs/timing61.md">录音对齐</a>
</p>

<br>

<h2 align="center">想要的音色，自己拧出来。</h2>
<p align="center">
  从 26 组人声预设里挑一个起点。<br>
  先调中频，再试试压缩和混响。
</p>

<p align="center">
  <a href="docs/showcase/effects.png">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="docs/showcase/effects.png">
      <img src="docs/showcase/effects.gif" width="100%" alt="效果器工作台演示。拖动中频旋钮，观察均衡曲线变化，再切换到压缩器和空间混响。">
    </picture>
  </a>
</p>

<p align="center">
  <a href="docs/tune44.md">逐音修整</a>　 ·　 <a href="docs/voice60.md">声音档案</a>　 ·　 <a href="docs/lab45.md">说唱特效</a>
</p>

<br>

<h2 align="center">主唱近一点，和声远一点。</h2>
<p align="center">
  推起和声，向左挪一点声像。<br>
  点一下「独听」，只听这一轨的细节。
</p>

<p align="center">
  <a href="docs/showcase/mixer.png">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="docs/showcase/mixer.png">
      <img src="docs/showcase/console.gif" width="100%" alt="调音台演示。推高和声轨音量，左右调整声像，开启独听后恢复全部声部。">
    </picture>
  </a>
</p>

<p align="center">
  <a href="docs/float46.md">独立调音台</a> &nbsp;·&nbsp; <a href="docs/showcase/mastering.png">查看母带界面</a> &nbsp;·&nbsp; <a href="docs/mix40.md">总线与导出</a>
</p>

<p align="center"><sub>以上动图录自社区版，使用合成测试数据。点图可查看静态大图。</sub></p>

<p align="center"><img src="docs/showcase/signal.svg" width="72%" alt=""></p>

## 快速开始

**下载后解压即可使用，无需注册，也无需安装开发工具。** 桌面版和网页版的录音、剪辑与混音都在本机完成。

| 下载版本 | 打开方式 |
| :--- | :--- |
| [Windows x64 免安装版](https://github.com/xiaolizhezhiyu/rapsync-studio-community/releases/download/v6.1.4/RapSync-Community-6.1.4-Windows-x64.zip) | 解压后双击 `合拍.exe`。需要 WebView2 Runtime。 |
| [单文件网页版](https://github.com/xiaolizhezhiyu/rapsync-studio-community/releases/download/v6.1.4/RapSync-Community-6.1.4-Web.zip) | 解压后用 Edge 或 Chrome 打开 `合拍.html`。 |

Windows 版暂未做数字签名。可以通过 [SHA-256 校验文件](https://github.com/xiaolizhezhiyu/rapsync-studio-community/releases/download/v6.1.4/SHA256SUMS.txt) 核对下载包。其他版本见[发行记录](https://github.com/xiaolizhezhiyu/rapsync-studio-community/releases)。

### 录第一段人声

1. **选一首伴奏。** 点「导入本地歌曲」选择自己的音频。想先清唱，直接进入录音台，主唱、和声和 Ad-lib 三条空轨已经备好。
2. **戴上耳机，录一句。** 选择麦克风和耳机，先做一次延迟校准。试录后回听，确认人声落在拍点上。
3. **给副歌多一层声音。** 在录音台切到和声轨，框选副歌循环录制。在效果器工作台试听「轻空灵」或「贴耳气声」。
4. **保存，再导出。** 「保存项目」保留可继续编辑的轨道。要分享成品，选择导出混音。要继续在其他软件制作，选择导出分轨。

<details>
<summary><strong>从源码构建</strong>　网页版与 Windows 桌面版</summary>

准备 Python 3.11+ 和 Node.js 22+。克隆仓库后，在项目根目录运行以下命令。

```sh
python -m pip install Pillow
python tools/build.py
```

用 Edge 或 Chrome 打开 `desktop/build/6.1.4/合拍.html`。安装依赖后，网页构建可离线完成。

**Windows 桌面版**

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

先检查系统和浏览器的麦克风权限。若本地文件仍受限，可以改用桌面版。如果电脑上有 Python，也可在解压后含有 `合拍.html` 的文件夹中运行以下命令。

```sh
python -m http.server 8765 --bind 127.0.0.1
```

访问 [本机预览](http://127.0.0.1:8765/)，打开「合拍.html」并允许使用麦克风。用完后在终端按 Ctrl+C 结束预览。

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
