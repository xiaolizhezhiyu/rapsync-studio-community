# Third-party notices

RapSync's MIT license applies to the project's own code and documentation. Third-party components retain their own licenses.

## Mediabunny 1.66.8

The unmodified browser bundle in [vendor/mediabunny.min.cjs](vendor/mediabunny.min.cjs) is distributed under the [Mozilla Public License 2.0](vendor/mediabunny-LICENSE.txt). Copyright (c) 2026-present, Vanilagy and contributors. The source is available in the [upstream project](https://github.com/Vanilagy/mediabunny) and the [corresponding npm package](https://www.npmjs.com/package/mediabunny/v/1.66.8). The HTML build embeds this component for offline use.

## Optional Windows dependencies

The Windows build uses [Microsoft.Web.WebView2 1.0.2903.40](https://www.nuget.org/packages/Microsoft.Web.WebView2/1.0.2903.40). The SDK and runtime are not checked into the repository. The build embeds the SDK's LICENSE.txt and NOTICE.txt alongside the loader and managed assemblies. Include applicable third-party notices when distributing a build.

Audio drivers, plugins, models, local media and optional Python packages are supplied separately by the user.
