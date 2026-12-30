<p align="center">
  <a name="studio-top"></a>
  <a href="#快速开始">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="docs/showcase/studio-still.webp">
      <img src="docs/showcase/studio-motion.webp" width="100%" alt="RapSync Studio 合拍，多轨人声工作站。转动的透明磁带、录音电平与波形。点击查看快速开始。">
    </picture>
  </a>
</p>

<p align="center">
  <a href="https://github.com/xiaolizhezhiyu/rapsync-studio-community/releases/download/v7.1.0/RapSync-Community-7.1.0-Windows-x64.zip"><img src="docs/showcase/windows.svg" width="161" alt="下载 Windows x64 免安装版"></a>&nbsp;
  <a href="https://github.com/xiaolizhezhiyu/rapsync-studio-community/releases/download/v7.1.0/RapSync-Community-7.1.0-Web.zip"><img src="docs/showcase/web.svg" width="111" alt="下载单文件网页版"></a>
</p>

<p align="center">
  <a href="https://github.com/xiaolizhezhiyu/rapsync-studio-community/releases/tag/v7.1.0"><strong>v7.1.0</strong></a> &nbsp;·&nbsp; <a href="#快速开始">快速开始</a> &nbsp;·&nbsp; <a href="#功能图鉴"><strong>120 张动图</strong></a> &nbsp;·&nbsp; <a href="#制作指南">制作指南</a>
</p>

<p align="center">
  <a href="docs/mcp71.md"><img src="docs/showcase/mcp71.svg" width="100%" alt="7.1 MCP 混音闭环。Windows 版从 25 个工具升级到 43 个，支持选中一句、试调效果链、同段 A/B、写入后复测。"></a>
</p>

### 7.1 主打更新 · MCP 现在能把混音从预览做到复测

**Windows 版的本机 MCP 从 25 个工具扩展到 43 个。** 连上支持 MCP 的 AI 客户端后，试着这样说。

> 只处理第二遍副歌。把换气声压轻一点，保留尾音的滑音。拿同一段参考人声做 A/B，再叠上伴奏检查峰值。先给我看对比，等我确认后再写入。

合拍会在本机渲染候选。对已比较的方案，写入后会再测一次响度、真峰值和频段偏差，告诉你轨道结果是否与预览一致。整组改动可以一次撤回。**MCP 默认关闭，不通过接口传输音频。** 网页版也能直接使用「混音复测」。

[连接 MCP 与试用指令](docs/mcp71.md)　·　[看实测界面](docs/mcp71.md#复测结果怎么看)　·　[逐音修正与气口](docs/mcp-vocal71.md)　·　[工程快照与恢复](docs/mcp-project71.md)　·　[兼容性与验证](docs/compatibility71.md)

<br>

<p align="center">
  <a href="#studio-record"><picture><source media="(prefers-reduced-motion: reduce)" srcset="docs/showcase/chapter-record-still.webp"><img src="docs/showcase/chapter-record-motion.webp" width="32%" alt="01 录音与剪辑"></picture></a>
  <a href="#studio-pitch"><picture><source media="(prefers-reduced-motion: reduce)" srcset="docs/showcase/chapter-pitch-still.webp"><img src="docs/showcase/chapter-pitch-motion.webp" width="32%" alt="02 修音与和声"></picture></a>
  <a href="#studio-mix"><picture><source media="(prefers-reduced-motion: reduce)" srcset="docs/showcase/chapter-mix-still.webp"><img src="docs/showcase/chapter-mix-motion.webp" width="32%" alt="03 混音与母带"></picture></a>
</p>

<p align="center">
  录音、剪辑、混音，全在本机完成。<br>
  <sub>社区版　·　无需注册　·　支持离线使用</sub>
</p>

<br>

<a name="studio-record"></a>
<h2 align="center">录下主唱，再和自己合唱。</h2>
<p align="center">
  框住一句，循环唱几遍，挑出最喜欢的那一遍。<br>
  按住 <kbd>Ctrl</kbd> 拖到和声轨，松手时吸附到同一拍。
</p>

<p align="center">
  <a href="docs/guide/editing.md#demo-timeline">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="docs/showcase/timeline.png">
      <img src="docs/showcase/timeline.gif" width="100%" alt="在时间线上把绿色主唱片段复制到和声轨，对齐起点，再撤回操作。">
    </picture>
  </a>
</p>

<p align="center">
  <a href="docs/guide/takes.md#demo-loop">循环录音</a>　·　<a href="docs/guide/takes.md#demo-comp">多遍选句</a>　·　<a href="docs/guide/editing.md#demo-timeline">跨轨剪辑</a>　·　<a href="docs/guide/takes.md#demo-whole">录音对齐</a>
</p>

<br>

<a name="studio-pitch"></a>
<h2 align="center">只修偏掉的音，留下喜欢的滑音。</h2>
<p align="center">
  在钢琴卷帘里选中一个音，上下拖动调整音高。<br>
  按住 <kbd>Shift</kbd> 微调，前后的唱法都保留。
</p>

<p align="center">
  <a href="docs/guide/pitch.md#demo-notes">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="docs/demos/notes.webp">
      <img src="docs/demos/notes.gif" width="100%" alt="在音高编辑器里选中一段主唱，查看音高曲线，单独调整音符。">
    </picture>
  </a>
</p>

<p align="center">
  <a href="docs/guide/pitch.md#demo-key">确认调式</a>　·　<a href="docs/guide/pitch.md#demo-autotone">Auto Tone</a>　·　<a href="docs/guide/pitch.md#demo-notes">逐音修整</a>　·　<a href="docs/guide/creative.md#demo-chords">生成和声</a>
</p>

<h3 align="center">到了副歌，换一个人唱。</h3>
<p align="center">
  在两句之间切开，给下一段选歌手 B。<br>
  一个人唱完整首歌，也能让主歌和副歌各用一套混音。
</p>

<p align="center">
  <a href="docs/guide/vocal.md#demo-plan">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="docs/demos/plan.webp">
      <img src="docs/demos/plan.gif" width="100%" alt="在光标处分段，把后半段设为歌手 B 的副歌。">
    </picture>
  </a>
</p>

<p align="center">
  <a href="docs/guide/vocal.md#demo-plan">双人分段</a>　·　<a href="docs/guide/vocal.md#demo-fit">个性化混音</a>　·　<a href="docs/guide/vocal.md#demo-upgrade">旧工程更新</a>
</p>

<br>

<a name="studio-mix"></a>
<h2 align="center">主唱近一点，和声远一点。</h2>
<p align="center">
  从 26 组人声预设里选一个起点，试着削一点低中频。<br>
  接上压缩和混响，再用 A/B 对比两种声音。
</p>

<p align="center">
  <a href="docs/guide/mix.md#demo-effects">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="docs/showcase/effects.png">
      <img src="docs/showcase/effects.gif" width="100%" alt="拖动中频旋钮，观察均衡曲线变化，再切换到压缩器和空间混响。">
    </picture>
  </a>
</p>

<p align="center">
  <a href="docs/guide/pitch.md#demo-voices">声音档案</a>　·　<a href="docs/guide/creative.md#demo-rap">说唱特效</a>　·　<a href="docs/guide/mix.md#demo-rack">效果链排序</a>　·　<a href="docs/guide/mix.md#demo-ab">A/B 对比</a>
</p>

<h3 align="center">给每条轨道留个位置。</h3>
<p align="center">
  推起和声，向左挪一点声像。点一下「独听」，只听这一轨。<br>
  准备导出时，关掉独听，再检查全曲响度和峰值。
</p>

<p align="center">
  <a href="docs/guide/mix.md#demo-console">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="docs/showcase/mixer.png">
      <img src="docs/showcase/console.gif" width="100%" alt="推高和声轨音量，左右调整声像，开启独听后恢复全部声部。">
    </picture>
  </a>
</p>

<p align="center">
  <a href="docs/guide/mix.md#demo-console">调音台</a>　·　<a href="docs/guide/mix.md#demo-bus">分组总线</a>　·　<a href="docs/guide/mix.md#demo-master">母带响度</a>　·　<a href="docs/guide/studio.md#demo-export">混音与分轨导出</a>
</p>

<details>
<summary><strong>再看两段演示</strong>　混响空间与母带限幅</summary>

#### 一间小屋，还是一座大厅？

先听字头，再听声音消失的那一刻。从近场小屋切到明亮板式，拧长尾音，再试空旷大厅。

<p align="center">
  <a href="docs/guide/fx-space.md#demo-fx-reverb">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="docs/demos/fx-reverb.webp">
      <img src="docs/demos/fx-reverb.gif" width="100%" alt="空间混响设备的三组快捷设置和尾音旋钮演示。">
    </picture>
  </a>
</p>

[空间混响](docs/guide/fx-space.md#demo-fx-reverb)　·　[节拍延迟](docs/guide/fx-space.md#demo-fx-delay)　·　[空间 XY](docs/guide/mix.md#demo-space)

#### 给最后一版留出余量

设置目标响度和限幅上限，点「分析全曲并生成母带」。切回原混音比较，听听鼓点和人声的起伏是否还在。

<p align="center">
  <a href="docs/guide/mix.md#demo-master">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="docs/demos/master.webp">
      <img src="docs/demos/master.gif" width="100%" alt="母带面板中调整响度目标和限幅设置的操作演示。">
    </picture>
  </a>
</p>

[母带大图](docs/showcase/mastering.png)　·　[导出前检查](docs/guide/studio.md#demo-check)　·　[导出视频](docs/guide/studio.md#demo-video)

</details>

<p align="center"><sub>实机演示使用合成测试工程，全部静音。开启系统的「减少动态效果」后，支持该设置的浏览器会显示静态图。</sub></p>

<p align="center"><a href="#studio-top"><img src="docs/showcase/signal.svg" width="72%" alt="回到合拍首页顶部"></a></p>

## 功能图鉴

**[打开全部 120 张操作动图](docs/guide/README.md)**　每项都有使用入口、调节方法和注意事项。点下面的功能名可以直接跳到对应演示。

- **人声听着闷**　[先找低中频](docs/guide/fx-clean.md#demo-fx-parametric) → [调整咬字](docs/guide/fx-clean.md#demo-fx-eq) → [对比两版](docs/guide/mix.md#demo-ab)
- **只补后面一句**　[选中歌词句](docs/guide/takes.md#demo-range) → [局部补录](docs/guide/takes.md#demo-punch) → [按这句开口对齐](docs/guide/takes.md#demo-whole)
- **副歌多一层**　[选和声预设](docs/guide/recording.md#demo-harmony) → [左右叠唱](docs/guide/creative.md#demo-double) → [推远和声](docs/guide/mix.md#demo-space)

### 从导入到交付

| 制作环节 | 点名称看操作动图 |
| :--- | :--- |
| **[01　曲库与练习](docs/guide/library.md)** | [本地歌曲导入](docs/guide/library.md#demo-import) · [批量入库与分轨](docs/guide/library.md#demo-batch) · [专辑、单曲与搜索](docs/guide/library.md#demo-library) · [给工程追加音轨](docs/guide/library.md#demo-stems) · [本机音频分析与 MCP](docs/guide/library.md#demo-analysis) · [同步歌词与时间偏移](docs/guide/library.md#demo-lyrics) · [分声部提词](docs/guide/library.md#demo-player) · [变速、循环与节拍器](docs/guide/library.md#demo-practice) |
| **[02　项目与版本](docs/guide/projects.md)** | [新建空白项目](docs/guide/projects.md#demo-projects) · [同歌多项目](docs/guide/projects.md#demo-copy) · [多项目标签切换](docs/guide/projects.md#demo-tabs) · [标签与归档](docs/guide/projects.md#demo-tags) · [搜索与收藏](docs/guide/projects.md#demo-collection) · [自动备份与版本比较](docs/guide/projects.md#demo-versions) · [一键恢复历史版本](docs/guide/projects.md#demo-restore) · [工程体检与迁移](docs/guide/projects.md#demo-health) |
| **[03　录音与监听](docs/guide/recording.md)** | [麦克风与耳机路由](docs/guide/recording.md#demo-sound) · [单路与双轨并录](docs/guide/recording.md#demo-inputs) · [延迟校准与补偿](docs/guide/recording.md#demo-timing) · [录音台内切换声部](docs/guide/recording.md#demo-record) · [录下一遍人声](docs/guide/recording.md#demo-capture) · [耳返、实时修音与原唱跟随](docs/guide/recording.md#demo-monitor) · [和声录音预设](docs/guide/recording.md#demo-harmony) · [USB 摄像头与画面录制](docs/guide/recording.md#demo-camera) |
| **[04　选句与对齐](docs/guide/takes.md)** | [用歌词或拍点划定选区](docs/guide/takes.md#demo-range) · [循环录制多遍](docs/guide/takes.md#demo-loop) · [局部补录与衔接](docs/guide/takes.md#demo-punch) · [录音历史与干声](docs/guide/takes.md#demo-takes) · [多次录音合成台](docs/guide/takes.md#demo-comp) · [按选区开口对齐整轨](docs/guide/takes.md#demo-whole) · [逐句起音对齐](docs/guide/takes.md#demo-align) · [长录音漂移检查](docs/guide/takes.md#demo-drift) |
| **[05　时间线与剪辑](docs/guide/editing.md)** | [创建新轨道](docs/guide/editing.md#demo-lanes) · [时间线缩放与吸附](docs/guide/editing.md#demo-snap) · [跨轨移动与复制](docs/guide/editing.md#demo-timeline) · [分割、撤回与重做](docs/guide/editing.md#demo-split) · [片段名称、颜色与反向](docs/guide/editing.md#demo-clip) · [淡入、淡出与恢复原声](docs/guide/editing.md#demo-fade) · [片段效果与保音高拉伸](docs/guide/editing.md#demo-stretch) · [轨道文件夹与批量调整](docs/guide/editing.md#demo-group) · [轨道自动化曲线](docs/guide/editing.md#demo-automation) |
| **[06　修音与精修](docs/guide/pitch.md)** | [识别与手选调式](docs/guide/pitch.md#demo-key) · [Auto Tone 预设与力度](docs/guide/pitch.md#demo-autotone) · [进阶音阶与自选音符](docs/guide/pitch.md#demo-scale) · [自然与强力混合修音](docs/guide/pitch.md#demo-tune) · [钢琴卷帘逐音编辑](docs/guide/pitch.md#demo-notes) · [人声精修与字头控制](docs/guide/pitch.md#demo-polish) · [建立个人声音档案](docs/guide/pitch.md#demo-voices) |
| **[07　人声与智能混音](docs/guide/vocal.md)** | [按风格挑选人声预设](docs/guide/vocal.md#demo-presets) · [双人演唱与分段混音](docs/guide/vocal.md#demo-plan) · [干声分析与个性化混音](docs/guide/vocal.md#demo-fit) · [混音后的听感诊断](docs/guide/vocal.md#demo-diagnose) · [旧工程一键更新混音](docs/guide/vocal.md#demo-upgrade) · [轨道声像、偏移与效果开关](docs/guide/vocal.md#demo-track) · [四个快速宏](docs/guide/vocal.md#demo-macro) |
| **[08　变声与创意编排](docs/guide/creative.md)** | [基础变声与共振峰](docs/guide/creative.md#demo-basic) · [说唱特效与碎拍](docs/guide/creative.md#demo-rap) · [智能尾字回弹](docs/guide/creative.md#demo-tail) · [Ad-lib 回应](docs/guide/creative.md#demo-reply) · [按音阶生成旋律和声](docs/guide/creative.md#demo-chords) · [左右叠唱](docs/guide/creative.md#demo-double) · [切片打击垫与步进编排](docs/guide/creative.md#demo-pads) · [音色渐变与节拍起伏](docs/guide/creative.md#demo-morph) · [说唱创意实验室](docs/guide/creative.md#demo-lab) · [在 XY 板画自动化](docs/guide/creative.md#demo-xy) |
| **[09　效果器与调音台](docs/guide/mix.md)** | [可视化效果器工作台](docs/guide/mix.md#demo-effects) · [搜索、收藏与添加效果器](docs/guide/mix.md#demo-addfx) · [改变顺序与单台旁通](docs/guide/mix.md#demo-rack) · [A/B 比较效果链](docs/guide/mix.md#demo-ab) · [保存与复用 DIY 预设](docs/guide/mix.md#demo-savefx) · [空间 XY 与远近感](docs/guide/mix.md#demo-space) · [调音台、独听与声像](docs/guide/mix.md#demo-console) · [整首混音场景](docs/guide/mix.md#demo-scenes) · [分组总线与并行处理](docs/guide/mix.md#demo-bus) · [母带响度与限幅](docs/guide/mix.md#demo-master) |
| **[10　工作站与导出](docs/guide/studio.md)** | [工作站与目标轨](docs/guide/studio.md#demo-workbench) · [主题与歌词显示](docs/guide/studio.md#demo-appearance) · [快捷面板与快捷键](docs/guide/studio.md#demo-layout) · [制作助手与步骤预览](docs/guide/studio.md#demo-assistant) · [MIDI 键盘与旋钮映射](docs/guide/studio.md#demo-midi) · [音频引擎与 VST3 插件](docs/guide/studio.md#demo-extensions) · [冻结音轨减轻回放负担](docs/guide/studio.md#demo-freeze) · [导出前检查](docs/guide/studio.md#demo-check) · [混音 WAV 与分轨 ZIP](docs/guide/studio.md#demo-export) · [横屏与竖屏 MP4](docs/guide/studio.md#demo-video) |

### 35 种内置效果器

每台设备都有一张独立动图。看三组快捷设置怎样改变参数，再跟着调一个关键旋钮。

| 效果器类别 | 点名称看操作动图 |
| :--- | :--- |
| **[11　清理与均衡](docs/guide/fx-clean.md)** | [清音滤波](docs/guide/fx-clean.md#demo-fx-filter) · [三段均衡](docs/guide/fx-clean.md#demo-fx-eq) · [精细均衡](docs/guide/fx-clean.md#demo-fx-parametric) · [倾斜均衡](docs/guide/fx-clean.md#demo-fx-tilt) · [动态共振抑制](docs/guide/fx-clean.md#demo-fx-resonance) · [爆破音控制](docs/guide/fx-clean.md#demo-fx-plosive) · [去齿音](docs/guide/fx-clean.md#demo-fx-deesser) |
| **[12　动态与质感](docs/guide/fx-dynamics.md)** | [压缩器](docs/guide/fx-dynamics.md#demo-fx-compressor) · [噪声门](docs/guide/fx-dynamics.md#demo-fx-gate) · [限幅器](docs/guide/fx-dynamics.md#demo-fx-limiter) · [饱和驱动](docs/guide/fx-dynamics.md#demo-fx-drive) · [磁带染色](docs/guide/fx-dynamics.md#demo-fx-tape) · [高频激励](docs/guide/fx-dynamics.md#demo-fx-exciter) · [复古颗粒](docs/guide/fx-dynamics.md#demo-fx-lofi) |
| **[13　空间与立体声](docs/guide/fx-space.md)** | [空间混响](docs/guide/fx-space.md#demo-fx-reverb) · [节拍延迟](docs/guide/fx-space.md#demo-fx-delay) · [短拍回声](docs/guide/fx-space.md#demo-fx-slap) · [多点回声](docs/guide/fx-space.md#demo-fx-multitap) · [双轨加宽](docs/guide/fx-space.md#demo-fx-doubler) · [哈斯加宽](docs/guide/fx-space.md#demo-fx-haas) · [中侧宽度](docs/guide/fx-space.md#demo-fx-width) |
| **[14　音高与律动](docs/guide/fx-motion.md)** | [双窗移调](docs/guide/fx-motion.md#demo-fx-pitch) · [元音塑形](docs/guide/fx-motion.md#demo-fx-formant) · [音高颤动](docs/guide/fx-motion.md#demo-fx-vibrato) · [合唱](docs/guide/fx-motion.md#demo-fx-chorus) · [颤音](docs/guide/fx-motion.md#demo-fx-tremolo) · [自动声像](docs/guide/fx-motion.md#demo-fx-autopan) · [节奏切门](docs/guide/fx-motion.md#demo-fx-slicer) |
| **[15　扫频与特殊音色](docs/guide/fx-texture.md)** | [镶边](docs/guide/fx-texture.md#demo-fx-flanger) · [移相器](docs/guide/fx-texture.md#demo-fx-phaser) · [自动哇音](docs/guide/fx-texture.md#demo-fx-autowah) · [环形调制](docs/guide/fx-texture.md#demo-fx-ringmod) · [双峰共振](docs/guide/fx-texture.md#demo-fx-resonator) · [波形折叠](docs/guide/fx-texture.md#demo-fx-wavefold) · [箱体模拟](docs/guide/fx-texture.md#demo-fx-cabinet) |

<sub>动图由网页版与合成测试工程录制，不含声音。录音使用合成输入，外接设备和 Windows 专属功能展示设置或入口。桌面扩展的安装条件见<a href="docs/optional-engines.md">可选依赖</a>。</sub>

## 快速开始

**下载后解压即可使用，无需注册，也无需安装开发工具。** 桌面版和网页版的录音、剪辑与混音都在本机完成。

| 下载版本 | 打开方式 |
| :--- | :--- |
| [Windows x64 免安装版](https://github.com/xiaolizhezhiyu/rapsync-studio-community/releases/download/v7.1.0/RapSync-Community-7.1.0-Windows-x64.zip) | 解压后双击 `合拍.exe`。需要 WebView2 Runtime。 |
| [单文件网页版](https://github.com/xiaolizhezhiyu/rapsync-studio-community/releases/download/v7.1.0/RapSync-Community-7.1.0-Web.zip) | 解压后用 Edge 或 Chrome 打开 `合拍.html`。 |

Windows 版暂未做数字签名。可以通过 [SHA-256 校验文件](https://github.com/xiaolizhezhiyu/rapsync-studio-community/releases/download/v7.1.0/SHA256SUMS.txt) 核对下载包。其他版本见[发行记录](https://github.com/xiaolizhezhiyu/rapsync-studio-community/releases)。

### 升级后连接 MCP

解压新版 Windows 程序，进入「我的项目 → 音频分析 · MCP → 连接 AI 客户端」，复制适合你客户端的配置。已有 7.0 配置的用户请核对程序路径，重启旧的 MCP 进程并刷新工具列表。先选「只读」试用。需要写入时选「允许编辑」，重新读取工程并生成候选。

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

用 Edge 或 Chrome 打开 `desktop/build/7.1.0/合拍.html`。安装依赖后，网页构建可离线完成。

**Windows 桌面版**

准备 WebView2 Runtime、Visual Studio C++ x64 构建工具、Windows SDK 和 .NET Framework 4.x 的 64 位 C# 编译器。完成上方的依赖安装后，在 PowerShell 中运行以下命令。

```powershell
.\tools\prepare_webview2.ps1
python tools/build.py --desktop
& '.\desktop\build\7.1.0\合拍.exe'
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
| MCP 7.1 | [同段对比与写入复测](docs/mcp71.md) · [人声精修](docs/mcp-vocal71.md) · [工程管理](docs/mcp-project71.md) |
| 编曲 | [钢琴卷帘、八路鼓机与采样器](docs/workstation70.md) |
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
  <sub><a href="#studio-top">↑ 回到顶部</a> &nbsp;·&nbsp; RapSync Community &nbsp;·&nbsp; <a href="LICENSE">MIT 许可证</a> &nbsp;·&nbsp; <a href="THIRD_PARTY.md">第三方许可</a></sub>
</p>
