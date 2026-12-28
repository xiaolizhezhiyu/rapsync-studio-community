# 可选的本机处理引擎

在 Windows 上使用。请只安装来自可信来源且与你的环境兼容的依赖。网页构建和常规录音不依赖这些组件。

## 本机曲库引擎

程序内置调用桥接与离线处理脚本。用户级运行环境位于 `%LOCALAPPDATA%\RapSyncCommunity\LibraryEngine`。已有数据和本地模型无需加入 Git。仅使用可信的本地 Python、FFmpeg、Demucs、PyTorch 与可选的 Qwen3-ASR 依赖。安装脚本不会下载软件或模型。

准备好环境后，用同一个带有 Torch、SciPy、NumPy、SoundFile 的 Python 执行下列命令。缓存目录应包含 `deps/demucs` 及 `5c90dfd2-34c22ccb.th`。FFmpeg 需要 libmp3lame 与 rubberband。可省略两个转写参数，只部署分轨功能。

```powershell
python tools/setup_library_engine.py "<分轨缓存>" --speech "<本机 ASR 模型>" --packages "<ASR 的 site-packages>"
```


## VST3 本机依赖

Windows x64 独立版使用本机曲库引擎配置的 Python 解释器。已有 NumPy 和 SoundFile 的环境可按下列方式把插件宿主安装在当前用户的独立目录中。命令会从 Python 软件源获取指定版本的二进制包。

```powershell
$engine = Join-Path $env:LOCALAPPDATA 'RapSyncCommunity\LibraryEngine'
$config = Get-Content -LiteralPath (Join-Path $engine 'engine.json') -Raw -Encoding UTF8 | ConvertFrom-Json
& $config.python -m pip install --target (Join-Path $engine 'vst-deps') --only-binary=:all: --no-deps pedalboard==0.9.26
```

宿主由 `src/DesktopVst.cs` 启动独立进程执行 `tools/vst_worker.py`。插件由用户选择，工程只保存已渲染的结果和说明。

## ASIO 与实时处理

社区版在 Windows x64 上通过 `src/EngineWorker.cs` 和 `tools/engine_worker.py` 为当前选择的 ASIO 声卡及 VST3 效果器分别创建进程。宿主向子进程传递共享内存句柄。VST3 沿用上面的依赖。ASIO 需要该解释器已有 NumPy 和 CFFI，且用户已有相应驱动。可按下面的命令装到独立目录。

```powershell
$engine = Join-Path $env:LOCALAPPDATA 'RapSyncCommunity\LibraryEngine'
$config = Get-Content -LiteralPath (Join-Path $engine 'engine.json') -Raw -Encoding UTF8 | ConvertFrom-Json
& $config.python -m pip install --target (Join-Path $engine 'asio-deps') --only-binary=:all: --no-deps sounddevice==0.5.6
```

仅 ASIO 子进程在导入 sounddevice 前设置 `SD_ENABLE_ASIO`。参见 [sounddevice 安装说明](https://python-sounddevice.readthedocs.io/en/latest/installation.html)。未安装时仍可使用默认 WASAPI。使用 `python tests/engine47.py` 执行模拟声卡测试。
