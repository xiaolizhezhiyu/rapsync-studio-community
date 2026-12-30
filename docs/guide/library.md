<a name="chapter-top"></a>

[合拍首页](../../README.md)　 / 　[全部动图](README.md)　 / 　制作流程　01 / 15

# 曲库与练习

**导入自己的素材，找到要练的那一句。** 先导入伴奏，再加独立人声。如果手里只有一份成品，先用单轨分析了解速度和调式，之后随时可以补轨。

[本地歌曲导入](#demo-import)　·　[批量入库与分轨](#demo-batch)　·　[专辑、单曲与搜索](#demo-library)　·　[给工程追加音轨](#demo-stems)　·　[本机音频分析与 MCP](#demo-analysis)　·　[同步歌词与时间偏移](#demo-lyrics)　·　[分声部提词](#demo-player)　·　[变速、循环与节拍器](#demo-practice)

**只有一个音频文件？**　可以直接用它开始。单轨分析会读取特征，不会生成缺少的原唱或伴奏轨。

<sub>动图录自合拍社区版 v6.1.4，使用合成测试素材，不含声音。点击动图可看静态大图。</sub>

---

<a name="demo-import"></a>

## 本地歌曲导入

在「导入歌曲」选 MP3、WAV、M4A 或 FLAC，核对歌名与歌手，点「分析音频」。确认检测的 BPM 合适后点「采用速度」，有同步歌词可以一起选入。

<p align="center">
  <a href="../demos/import.webp">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="../demos/import.webp">
      <img src="../demos/import.gif" alt="本地歌曲导入操作演示。在「导入歌曲」选 MP3、WAV、M4A 或 FLAC，核对歌名与歌手，点「分析音频」。">
    </picture>
  </a>
</p>

「导入歌曲」会切换当前内容。已有录音先保存项目，只想加一条和声请用「添加音轨」。

[静态大图](../demos/import.webp) · [单独看动图](../demos/import.gif) · [本章目录](#chapter-top)

---

<a name="demo-batch"></a>

## 批量入库与分轨

在曲库打开「批量导入」，选「单轨分析」，拖入多首音频后启动队列。可以把面板收起，回来检查哪些已入库、跳过或失败。

<p align="center">
  <a href="../demos/batch.webp">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="../demos/batch.webp">
      <img src="../demos/batch.gif" alt="批量入库与分轨操作演示。在曲库打开「批量导入」，选「单轨分析」，拖入多首音频后启动队列。">
    </picture>
  </a>
</p>

相同文件会跳过，同名的不同录音可以共存。图中是单轨流程。智能分轨和缺词转写草稿需要 Windows 版另配本机引擎与模型。

[静态大图](../demos/batch.webp) · [单独看动图](../demos/batch.gif) · [本章目录](#chapter-top)

---

<a name="demo-library"></a>

## 专辑、单曲与搜索

在曲库切换网格或列表，输入曲名、专辑名或歌手名缩小范围。整张专辑点封面进入曲目页，独立单曲直接选歌名。

<p align="center">
  <a href="../demos/library.webp">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="../demos/library.webp">
      <img src="../demos/library.gif" alt="专辑、单曲与搜索操作演示。在曲库切换网格或列表，输入曲名、专辑名或歌手名缩小范围。">
    </picture>
  </a>
</p>

急着录歌可以先筛「有音轨」。有多个版本时，再核对时长和声部，避免把现场版当成录音室版。

[静态大图](../demos/library.webp) · [单独看动图](../demos/library.gif) · [本章目录](#chapter-top)

---

<a name="demo-stems"></a>

## 给工程追加音轨

在录音台点「导入一条或多条音轨」，选文件后指定主唱、和声等声部，也可按文件名识别。整首分轨从歌曲起点放入，单句素材可以从播放头放入。

<p align="center">
  <a href="../demos/stems.webp">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="../demos/stems.webp">
      <img src="../demos/stems.gif" alt="给工程追加音轨操作演示。在录音台点「导入一条或多条音轨」，选文件后指定主唱、和声等声部，也可按文件名识别。">
    </picture>
  </a>
</p>

点「添加到混音」后先独听新轨。开头有留白的整首分轨应保留留白，才能和伴奏共用原来的零点。

[静态大图](../demos/stems.webp) · [单独看动图](../demos/stems.gif) · [本章目录](#chapter-top)

---

<a name="demo-analysis"></a>

## 本机音频分析与 MCP

7.1 新增[混音复测和 43 个本机 MCP 工具的接入指南](../mcp71.md)。桌面版可接入客户端，网页版可直接做干湿声对比和分段参考匹配。

在「我的项目 → 音频分析 · MCP」选择已有轨道或拖入待检查的音频，点「分析」。读速度、调式、响度、真峰值、声道和首次有声位置，调式参考度低时先人工确认。

<p align="center">
  <a href="../demos/analysis.webp">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="../demos/analysis.webp">
      <img src="../demos/analysis.gif" alt="本机音频分析与 MCP操作演示。在「我的项目 → 音频分析 · MCP」选择已有轨道或拖入待检查的音频，点「分析」。">
    </picture>
  </a>
</p>

轨道分析取剪辑后、效果前的声音。拖入文件只暂存。图中为网页本机分析，桌面版可另行向 MCP 客户端开放当前窗口的只读或编辑权限，用完可关闭。

[静态大图](../demos/analysis.webp) · [单独看动图](../demos/analysis.gif) · [本章目录](#chapter-top)

---

<a name="demo-lyrics"></a>

## 同步歌词与时间偏移

在播放台点「编辑歌词与时间」，导入 LRC 或编辑带时间标记的行。可在播放时逐行标记当前时间，再试听和应用。图里把整份歌词向后移了 0.2 秒。

<p align="center">
  <a href="../demos/lyrics.webp">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="../demos/lyrics.webp">
      <img src="../demos/lyrics.gif" alt="同步歌词与时间偏移操作演示。在播放台点「编辑歌词与时间」，导入 LRC 或编辑带时间标记的行。">
    </picture>
  </a>
</p>

只有一句不准时改那一行的时间。整份歌词都提前或落后才改全局偏移。「保存 LRC」可以单独留下校对结果。

[静态大图](../demos/lyrics.webp) · [单独看动图](../demos/lyrics.gif) · [本章目录](#chapter-top)

---

<a name="demo-player"></a>

## 分声部提词

播放台上方可在全部声部、主唱、和声和 Ad-lib 之间切换。先点要唱的声部，再打开「专注提词」，用更大区域看当前句和下一句。

<p align="center">
  <a href="../demos/player.webp">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="../demos/player.webp">
      <img src="../demos/player.gif" alt="分声部提词操作演示。播放台上方可在全部声部、主唱、和声和 Ad-lib 之间切换。">
    </picture>
  </a>
</p>

筛选依赖歌词里的声部标记。它只改变提示内容，想让其他声部安静下来要去混音面板静音。

[静态大图](../demos/player.webp) · [单独看动图](../demos/player.gif) · [本章目录](#chapter-top)

---

<a name="demo-practice"></a>

## 变速、循环与节拍器

点播放条的倍速，先用 0.75× 练快嘴，再开「循环当前句」和节拍器。熟练后回到 1.0×，听一次这句和下一句的衔接。

<p align="center">
  <a href="../demos/practice.webp">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="../demos/practice.webp">
      <img src="../demos/practice.gif" alt="变速、循环与节拍器操作演示。点播放条的倍速，先用 0.75× 练快嘴，再开「循环当前句」和节拍器。">
    </picture>
  </a>
</p>

点「单声道」可检查左右叠唱合在一起有没有变薄。练习倍速不会改写源文件，视频按原速导出。

[静态大图](../demos/practice.webp) · [单独看动图](../demos/practice.gif) · [本章目录](#chapter-top)

---

**延伸阅读**　[配置可选分轨和转写引擎](../optional-engines.md)

[全部 120 张动图](README.md)　 · 　[项目与版本 →](projects.md)
