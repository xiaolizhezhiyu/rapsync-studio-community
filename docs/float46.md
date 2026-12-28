# 4.6 浮动调音台

在 Windows 桌面版的工作站打开「独立调音台」。有多个显示器时，新窗口优先放在主界面以外的一块屏幕上。可以拖到任意屏幕、缩放或最大化，重复打开会激活现有窗口。独立 HTML 版和无法建立桌面连接的环境会打开原有的调音台视图。

每条轨道显示名称、声部、声像、音量、播放峰值、静音和独听状态。它与主窗口共享同一套轨道和音频引擎。

| 操作 | 结果 |
| --- | --- |
| 拖动纵向推子 | 调整本轨音量，双击回到 0 dB |
| 拖动上方横向滑杆 | 调整左右声像，双击回到中央 |
| 左右方向键 | 选择轨道，超出屏幕时自动横向滚动 |
| 上下方向键 | 以 1% 步进调音量，按住 Shift 切换为 5% |
| M / S | 静音 / 独听，两者互斥 |

拖动会实时更新主窗口的混音，松手时合并为一次工程历史操作。可在主窗口撤回和重做。录制、忙碌、其他编辑操作和明确锁定的轨道会限制写入。工程默认锁定的伴奏也会只读，可在时间线上按需解锁。浮窗没有保存或读取工程文件的能力。关闭时会释放电平表、计时器和事件订阅。切换工程时会关闭浮窗，旧项目和已删除轨道发来的消息无法作用于当前工程。

## 静音回归测试

- `node tests/float46.cjs` 模拟桌面消息，测试调节、撤回分组、过期指令、锁定、清理和网页降级。
- Windows 下在合拍目录运行以下命令，使用独立输出目录编译隐藏控件测试。测试模拟 WebView 通道，在内存中绘制界面，无需启动合拍、加载工程或访问声卡。

```powershell
$testDir = New-Item -ItemType Directory -Force -Path 'desktop\build\check-mixer46'
$exe = Join-Path $testDir.FullName 'test-mixer.exe'
& "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /codepage:65001 /platform:x64 /target:exe "/out:$exe" /reference:System.Web.Extensions.dll src\DesktopMixer.cs tests\float46-native.cs
if ($LASTEXITCODE -eq 0) { & $exe }
```

真实多显示器的位置、混合缩放和设备的实时听感仍需在相应硬件上确认。
