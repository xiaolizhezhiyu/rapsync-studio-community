<a name="chapter-top"></a>

[合拍首页](../../README.md)　 / 　[全部动图](README.md)　 / 　制作流程　05 / 15

# 时间线与剪辑

**把每一个片段放到合适的位置。** 每次编辑前看一眼高亮的片段。剪点和淡化只影响选中的片段，轨道参数会影响整轨，文件夹操作会影响勾选的多轨。

[创建新轨道](#demo-lanes)　·　[时间线缩放与吸附](#demo-snap)　·　[跨轨移动与复制](#demo-timeline)　·　[分割、撤回与重做](#demo-split)　·　[片段名称、颜色与反向](#demo-clip)　·　[淡入、淡出与恢复原声](#demo-fade)　·　[片段效果与保音高拉伸](#demo-stretch)　·　[轨道文件夹与批量调整](#demo-group)　·　[轨道自动化曲线](#demo-automation)

<sub>动图录自合拍社区版 v6.1.4，使用合成测试素材，不含声音。点击动图可看静态大图。</sub>

---

<a name="demo-lanes"></a>

## 创建新轨道

在「录音台 → 剪辑」点「新建轨道」，给主唱之外的和声、回应或另一版唱法留出独立位置。图中连续加两轨，再撤回最后一次新增。

<p align="center">
  <a href="../demos/lanes.webp">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="../demos/lanes.webp">
      <img src="../demos/lanes.gif" alt="创建新轨道操作演示。在「录音台 → 剪辑」点「新建轨道」，给主唱之外的和声、回应或另一版唱法留出独立位置。">
    </picture>
  </a>
</p>

空轨没有声音。要让它发声，可以拖入片段、导入分轨或录入新的人声。

[静态大图](../demos/lanes.webp) · [单独看动图](../demos/lanes.gif) · [本章目录](#chapter-top)

---

<a name="demo-snap"></a>

## 时间线缩放与吸附

点加号放大到要编辑的句子，打开「吸附」再拖片段。靠近拍点、歌词时间或其他片段边缘时，观察对齐提示。点「全曲」回到全局视图。

<p align="center">
  <a href="../demos/snap.webp">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="../demos/snap.webp">
      <img src="../demos/snap.gif" alt="时间线缩放与吸附操作演示。点加号放大到要编辑的句子，打开「吸附」再拖片段。">
    </picture>
  </a>
</p>

吸附关闭时可按住 Shift 临时吸附。需要保留略微抢拍的咬字时，放大后关闭吸附再细调。

[静态大图](../demos/snap.webp) · [单独看动图](../demos/snap.gif) · [本章目录](#chapter-top)

---

<a name="demo-timeline"></a>

## 跨轨移动与复制

直接把片段拖到另一轨可移动它。按住 Ctrl 或 Alt 再拖，能在目标轨放一份副本，原片段留在原位。图中把主唱复制到和声轨，再点撤回。

<p align="center">
  <a href="../showcase/timeline.png">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="../showcase/timeline.png">
      <img src="../showcase/timeline.gif" alt="跨轨移动与复制操作演示。直接把片段拖到另一轨可移动它。">
    </picture>
  </a>
</p>

复制后的片段会经过目标轨的效果链。想做左右叠唱时，可以再录一遍获得自然差异，或给副本单独设计音色。

[静态大图](../showcase/timeline.png) · [单独看动图](../showcase/timeline.gif) · [本章目录](#chapter-top)

---

<a name="demo-split"></a>

## 分割、撤回与重做

选中片段，把播放头放到要切的位置，点「分割」或按 S。要去掉中间一段就在两端各切一次，再选中中间片段删除。

<p align="center">
  <a href="../demos/split.webp">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="../demos/split.webp">
      <img src="../demos/split.gif" alt="分割、撤回与重做操作演示。选中片段，把播放头放到要切的位置，点「分割」或按 S。">
    </picture>
  </a>
</p>

顶栏的左弯箭头撤回，右弯箭头重做。图里先切开、再合回、再恢复切口，方便确认编辑范围。

[静态大图](../demos/split.webp) · [单独看动图](../demos/split.gif) · [本章目录](#chapter-top)

---

<a name="demo-clip"></a>

## 片段名称、颜色与反向

选中片段打开「片段工具」，填入名称并选颜色，再用「片段增益」调整这句话的大小。点「反向」可把尾声变成倒放的引入效果。

<p align="center">
  <a href="../demos/clip.webp">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="../demos/clip.webp">
      <img src="../demos/clip.gif" alt="片段名称、颜色与反向操作演示。选中片段打开「片段工具」，填入名称并选颜色，再用「片段增益」调整这句话的大小。">
    </picture>
  </a>
</p>

先点「试听片段」，满意后应用。如果只有一句太轻，在这里调增益可以保留同轨其他句子的电平。

[静态大图](../demos/clip.webp) · [单独看动图](../demos/clip.gif) · [本章目录](#chapter-top)

---

<a name="demo-fade"></a>

## 淡入、淡出与恢复原声

在片段波形两端拖动手柄，或分别调淡入和淡出时长。开头有突响就做短淡入，尾音切得太硬就拉长淡出。图中最后点「恢复原声」。

<p align="center">
  <a href="../demos/fade.webp">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="../demos/fade.webp">
      <img src="../demos/fade.gif" alt="淡入、淡出与恢复原声操作演示。在片段波形两端拖动手柄，或分别调淡入和淡出时长。">
    </picture>
  </a>
</p>

相邻人声重叠时可以在「片段与分组」用交叉淡化。试听接缝时留心第一个辅音和最后一个尾音有没有被削掉。

[静态大图](../demos/fade.webp) · [单独看动图](../demos/fade.gif) · [本章目录](#chapter-top)

---

<a name="demo-stretch"></a>

## 片段效果与保音高拉伸

到「工作站 → 片段与分组」核对目标。只改音色就选片段 FX、调干湿比并应用。只改时长就填目标比例，再点「保音高拉伸」。图中设为 125%。

<p align="center">
  <a href="../demos/stretch.webp">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="../demos/stretch.webp">
      <img src="../demos/stretch.gif" alt="片段效果与保音高拉伸操作演示。到「工作站 → 片段与分组」核对目标。">
    </picture>
  </a>
</p>

125% 会把 1 秒延长至 1.25 秒。决定是否让后续片段跟着移动，再执行拉伸。片段效果在边界结束，长尾效果要预留空间。

[静态大图](../demos/stretch.webp) · [单独看动图](../demos/stretch.gif) · [本章目录](#chapter-top)

---

<a name="demo-group"></a>

## 轨道文件夹与批量调整

在「片段与分组」输入文件夹名，勾选要一起管理的声部，点「移入文件夹」。以后选中这组轨道，就能一起调音量、声像、修音或静音。

<p align="center">
  <a href="../demos/group.webp">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="../demos/group.webp">
      <img src="../demos/group.gif" alt="轨道文件夹与批量调整操作演示。在「片段与分组」输入文件夹名，勾选要一起管理的声部，点「移入文件夹」。">
    </picture>
  </a>
</p>

批量操作前先检查勾选结果，尤其是同名的不同 Take。锁定轨道要先解锁才能编辑。

[静态大图](../demos/group.webp) · [单独看动图](../demos/group.gif) · [本章目录](#chapter-top)

---

<a name="demo-automation"></a>

## 轨道自动化曲线

点轨道旁的自动化按钮，选择音量、声像、效果比例、混响或延迟发送。用「副歌抬升」起步，再放大区间、拖动关键点，选择直线、缓入、缓出或平滑过渡。

<p align="center">
  <a href="../demos/automation.webp">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="../demos/automation.webp">
      <img src="../demos/automation.gif" alt="轨道自动化曲线操作演示。点轨道旁的自动化按钮，选择音量、声像、效果比例、混响或延迟发送。">
    </picture>
  </a>
</p>

可以锁定关键点或把曲线复制到下一段。先旁通曲线做对比，确认后点「应用曲线」。图中还切到了声像轨迹。

[静态大图](../demos/automation.webp) · [单独看动图](../demos/automation.gif) · [本章目录](#chapter-top)

---

**延伸阅读**　[片段与分组详解](../edit46.md)

[← 选句与对齐](takes.md)　 · 　[全部 120 张动图](README.md)　 · 　[修音与精修 →](pitch.md)
