"""Assemble only tested community binaries, notices and documentation."""
import hashlib
import re
import zipfile
from desktop_paths import BINARY_DIR, ROOT, VERSION

def package():
    out = ROOT / 'desktop' / 'release' / ('v' + VERSION) / 'packages'
    out.mkdir(parents=True, exist_ok=True)
    web = (BINARY_DIR / '合拍.html').read_bytes()
    assert b'"library": []' in web and b'"lyrics": ""' in web
    assert b'function startBlankStudio(' in web and b'async function demoSong(' not in web
    assert b'RapSyncCommunity' in (ROOT / 'src/Launcher.cs').read_bytes()
    assert not (BINARY_DIR / 'RapSync.Library.pack').exists()
    common = {'LICENSE.txt': ROOT / 'LICENSE', 'THIRD_PARTY.md': ROOT / 'THIRD_PARTY.md',
              'licenses/Mediabunny-MPL-2.0.txt': ROOT / 'vendor/mediabunny-LICENSE.txt',
              '编曲与工作站.md': ROOT / 'docs/workstation70.md',
              'showcase/mcp-review71.png': ROOT / 'docs/showcase/mcp-review71.png'}
    for guide in ('mcp71.md', 'mcp-vocal71.md', 'mcp-project71.md', 'compatibility71.md', 'assistant48.md'):
        common[guide] = ROOT / 'docs' / guide
    lines = []
    for platform, app in [('Web','合拍.html'), ('Windows-x64','合拍.exe')]:
        files = {**common, app: BINARY_DIR / app}
        if platform == 'Windows-x64':
            for key in ('LICENSE', 'NOTICE'):
                files['licenses/WebView2-' + key + '.txt'] = ROOT / 'desktop/webview2' / (key + '.txt')
        content = {name: path.read_bytes() for name, path in files.items()}
        # The archive embeds the browser bundle. Link the notice to its exact
        # published source and to the local license included in both editions.
        source = 'https://github.com/xiaolizhezhiyu/rapsync-studio-community/blob/v' + VERSION
        notices = content['THIRD_PARTY.md'].decode('utf8')
        notices = notices.replace('](vendor/mediabunny.min.cjs)', '](' + source + '/vendor/mediabunny.min.cjs)')
        notices = notices.replace('](vendor/mediabunny-LICENSE.txt)', '](licenses/Mediabunny-MPL-2.0.txt)')
        content['THIRD_PARTY.md'] = notices.encode('utf8')
        how = ('用桌面 Edge 或 Chrome 打开合拍.html。浏览器存储与浏览器配置关联，建议另存工程备份。'
               if platform == 'Web' else '双击合拍.exe。需要 Windows x64 和 WebView2 Runtime。此版本未做代码签名。')
        mcp = ('网页版可以直接点「混音复测」做干湿对比和参考匹配。连接 AI 客户端请使用 Windows 版。'
               if platform == 'Web' else 'Windows 版提供 43 个本机 MCP 工具。连接 AI 客户端时请先选「只读」。旧版用户请检查程序路径并刷新工具列表。')
        text = ('合拍社区版 ' + VERSION + '\n\n解压后，' + how +
                '\n\n7.1 新功能 · 我的项目 → 音频分析 · MCP\n' + mcp +
                '\n说明和对比示例见 mcp71.md。可先预览，同段叠加伴奏检查峰值，再决定是否写入。\n' +
                '\n点击左上角合拍工作站，在编曲与工具中打开编曲工作台。\n'
                '本包没有预装曲库或私人录音。可直接新建乐器轨或导入本地授权素材。\n'
                '使用新版保存前建议保留旧工程副本。可选插件、驱动和模型需另行安装。\n'
                'https://github.com/xiaolizhezhiyu/rapsync-studio-community\n')
        content['使用说明.txt'] = text.replace('\n','\r\n').encode('utf-8-sig')
        path = out / ('RapSync-Community-' + VERSION + '-' + platform + '.zip')
        with zipfile.ZipFile(path,'w',zipfile.ZIP_DEFLATED,compresslevel=9) as z:
            for name, data in sorted(content.items()):
                z.writestr(zipfile.ZipInfo(name), data, compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)
        with zipfile.ZipFile(path) as z:
            assert z.testzip() is None and sorted(z.namelist()) == sorted(content)
            for name, data in content.items():
                assert z.read(name) == data
                if name.endswith('.md'):
                    for link in re.findall(r'(?:\]\(|(?:href|src|srcset)=")([^\s"#\)]+)', data.decode('utf8')):
                        assert '://' in link or link in content, (name, link)
        lines.append(hashlib.sha256(path.read_bytes()).hexdigest() + '  ' + path.name)
    (out / 'SHA256SUMS.txt').write_text('\n'.join(lines)+'\n', encoding='ascii', newline='')
    print('\n'.join(lines))

if __name__ == '__main__':
    package()
