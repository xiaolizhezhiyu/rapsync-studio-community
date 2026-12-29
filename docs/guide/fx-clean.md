<a name="chapter-top"></a>

[合拍首页](../../README.md)　 / 　[全部动图](README.md)　 / 　效果器　11 / 15

# 清理与均衡

**先找到不舒服的那一小段。** 整条轨发闷，先听低中频。只有几个字炸、刺或嗡，优先检查爆破音、齿音或随演唱变化的共振。

[清音滤波](#demo-fx-filter)　·　[三段均衡](#demo-fx-eq)　·　[精细均衡](#demo-fx-parametric)　·　[倾斜均衡](#demo-fx-tilt)　·　[动态共振抑制](#demo-fx-resonance)　·　[爆破音控制](#demo-fx-plosive)　·　[去齿音](#demo-fx-deesser)

从音轨的 **FX → 添加效果器** 搜索下方设备。每张图先切换两种设置，再拖动一个旋钮，最后选第三种设置。快捷设置只改变当前设备。按住 Shift 可微调，双击旋钮可复位。

<sub>动图录自合拍社区版 v6.1.4，使用合成测试素材，不含声音。点击动图可看静态大图。</sub>

---

<a name="demo-fx-filter"></a>

## 清音滤波 · 去掉低频震动和多余高频

先慢慢提高低切，听桌面震动和近讲轰鸣何时消失。高切决定上方保留多少空气感。

**图中设置**　轻去轰鸣　→　清理近讲　→　电话窄频　 · 　**手动调整**　低切

<p align="center">
  <a href="../demos/fx-filter.webp">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="../demos/fx-filter.webp">
      <img src="../demos/fx-filter.gif" alt="清音滤波操作演示。切换三组起点，并调整「低切」。">
    </picture>
  </a>
</p>

元音开始发薄就退回一点。电话窄频适合一句过门，把它留在整段主唱上会明显收窄声音。

[静态大图](../demos/fx-filter.webp) · [单独看动图](../demos/fx-filter.gif) · [本章目录](#chapter-top)

---

<a name="demo-fx-eq"></a>

## 三段均衡 · 调整厚度、咬字和空气感

把中频位置放在容易发闷的低中频，小幅降低中频。若字头仍靠后，再试「突出咬字」。中频 Q 越高，影响的范围越窄。

**图中设置**　温暖厚声　→　突出咬字　→　清亮高音　 · 　**手动调整**　中频

<p align="center">
  <a href="../demos/fx-eq.webp">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="../demos/fx-eq.webp">
      <img src="../demos/fx-eq.gif" alt="三段均衡操作演示。切换三组起点，并调整「中频」。">
    </picture>
  </a>
</p>

人声已经偏薄时不要继续大幅削减。想再亮一点，先比较「清亮高音」和原声的齿音。

[静态大图](../demos/fx-eq.webp) · [单独看动图](../demos/fx-eq.gif) · [本章目录](#chapter-top)

---

<a name="demo-fx-parametric"></a>

## 精细均衡 · 只动一段频率

调中心找到发闷、发鼻或刺耳的位置，再小幅降低增益。用带宽 Q 决定要处理一小点，还是一片较宽的范围。

**图中设置**　减轻闷声　→　提亮咬字　→　收住刺耳　 · 　**手动调整**　增益

<p align="center">
  <a href="../demos/fx-parametric.webp">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="../demos/fx-parametric.webp">
      <img src="../demos/fx-parametric.gif" alt="精细均衡操作演示。切换三组起点，并调整「增益」。">
    </picture>
  </a>
</p>

固定频率的问题适合用它。若只有唱到个别音才共鸣，改用动态共振抑制能少影响其他字。

[静态大图](../demos/fx-parametric.webp) · [单独看动图](../demos/fx-parametric.gif) · [本章目录](#chapter-top)

---

<a name="demo-fx-tilt"></a>

## 倾斜均衡 · 让整条人声偏暖或偏亮

先选支点，再转明暗，让支点两侧的高低频平衡一起变化。用补偿把切换前后的音量拉到接近。

**图中设置**　温暖偏暗　→　清晰通透　→　轻薄明亮　 · 　**手动调整**　明暗

<p align="center">
  <a href="../demos/fx-tilt.webp">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="../demos/fx-tilt.webp">
      <img src="../demos/fx-tilt.gif" alt="倾斜均衡操作演示。切换三组起点，并调整「明暗」。">
    </picture>
  </a>
</p>

人声整体偏暗可以少量向亮调。只有一个窄频段刺耳时，改动整体明暗容易损失其他细节。

[静态大图](../demos/fx-tilt.webp) · [单独看动图](../demos/fx-tilt.gif) · [本章目录](#chapter-top)

---

<a name="demo-fx-resonance"></a>

## 动态共振抑制 · 只在共鸣冒出来时压住它

找到房间嗡声或尖锐元音的共振中心，调灵敏度让突出时才触发，再用最大衰减限制削减量。

**图中设置**　人声齿刺　→　房间共鸣　→　尖峰保护　 · 　**手动调整**　最大衰减

<p align="center">
  <a href="../demos/fx-resonance.webp">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="../demos/fx-resonance.webp">
      <img src="../demos/fx-resonance.gif" alt="动态共振抑制操作演示。切换三组起点，并调整「最大衰减」。">
    </picture>
  </a>
</p>

持续发空通常是范围太宽或压得太狠。缩窄范围后再听长音，确认元音仍然自然。

[静态大图](../demos/fx-resonance.webp) · [单独看动图](../demos/fx-resonance.gif) · [本章目录](#chapter-top)

---

<a name="demo-fx-plosive"></a>

## 爆破音控制 · 收住近讲时突然冲出的低频

挑带明显喷麦的字，调整检测中心和灵敏度。用最大衰减控制瞬间冲击被压下多少，范围 Q 决定波及多宽。

**图中设置**　轻收爆破　→　近讲修复　→　强力防喷　 · 　**手动调整**　最大衰减

<p align="center">
  <a href="../demos/fx-plosive.webp">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="../demos/fx-plosive.webp">
      <img src="../demos/fx-plosive.gif" alt="爆破音控制操作演示。切换三组起点，并调整「最大衰减」。">
    </picture>
  </a>
</p>

正常的低音也被削薄时，降低灵敏度。已经录到削波的字，重新补录通常更干净。

[静态大图](../demos/fx-plosive.webp) · [单独看动图](../demos/fx-plosive.gif) · [本章目录](#chapter-top)

---

<a name="demo-fx-deesser"></a>

## 去齿音 · 压低突出的嘶声

循环含有明显齿音的字，先找齿音位置，再提高减弱量。灵敏度决定多轻的齿音也会被处理。

**图中设置**　轻收齿音　→　压住嘶声　→　柔化高频　 · 　**手动调整**　减弱

<p align="center">
  <a href="../demos/fx-deesser.webp">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="../demos/fx-deesser.webp">
      <img src="../demos/fx-deesser.gif" alt="去齿音操作演示。切换三组起点，并调整「减弱」。">
    </picture>
  </a>
</p>

如果声母含糊、嘴里像含着东西，先退减弱量。压缩和激励后再听一遍，齿音可能重新突出。

[静态大图](../demos/fx-deesser.webp) · [单独看动图](../demos/fx-deesser.gif) · [本章目录](#chapter-top)

---

**延伸阅读**　[添加效果器](mix.md#demo-addfx) · [调整顺序](mix.md#demo-rack) · [比较两版](mix.md#demo-ab) · [保存个人预设](mix.md#demo-savefx)

[← 工作站与导出](studio.md)　 · 　[全部 120 张动图](README.md)　 · 　[动态与质感 →](fx-dynamics.md)
