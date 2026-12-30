# 验证社区版

[7.1 社区版验收范围与复测命令](compatibility71.md)包含 MCP 混音、权限、工程恢复与两个旧版本的导入测试。

在仓库根目录先运行以下命令。音频测试使用合成数值，不依赖外部歌曲或个人曲库。

~~~sh
python tools/build.py
node tests/region-audio-unit.cjs
node tests/latency-dsp.cjs
node tests/listening-dsp.cjs
node tests/note-dsp.cjs
node tests/tune44.cjs
node tests/float46.cjs
node tests/stream-clock.cjs
~~~

Python 模拟声卡测试需要 NumPy。测试只模拟驱动接口。

~~~sh
python -m pip install numpy
python tests/engine47.py
~~~

## 离线浏览器检查

需要系统已安装 Microsoft Edge。安装 Playwright 后，以下脚本会使用独立、静音的无头浏览器。测试期间不需要提供音频文件。

~~~sh
npm install --no-save --package-lock=false playwright
node tests/community.cjs
node tests/capture-health.cjs
node tests/long-capture.cjs
node tests/live-failover.cjs
~~~

## Windows 自检

按[快速开始](../README.md)构建桌面版后，执行以下 PowerShell 命令。程序用隔离配置检查空白工程、录音轨、导入面板、曲库和 Windows 桥接。请检查输出中的 ok 是否为 true。

~~~powershell
$app = (Resolve-Path -LiteralPath 'desktop/build/7.1.0/合拍.exe').Path
$test = Start-Process -FilePath $app -ArgumentList '--self-test' -WindowStyle Hidden -PassThru -Wait
Get-Content -LiteralPath (Join-Path $env:TEMP "RapSync-check-$($test.Id).json") -Raw -Encoding UTF8
~~~

以上测试无法测量真实耳机延迟、声卡驱动稳定性或第三方插件的听感。请使用目标设备另行校准和回听。
