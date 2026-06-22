## 项目介绍
对本地音频文件夹进行快速同步与定位
1. 选中一个存放音频的文件夹，会自动扫描并创建对应数据
2. 当文件夹内容更新了，点击同步按钮，会自动更新数据


![alt text](image.png)

支持
| 扩展名 | MIME 类型 | 说明 |
|--------|-----------|------|
| `.mp3` | `audio/mpeg` | MPEG Audio Layer III |
| `.flac` | `audio/flac` | Free Lossless Audio Codec |
| `.wav` | `audio/wav` | Waveform Audio |
| `.ogg` | `audio/ogg` | Ogg Vorbis 容器 |
| `.opus` | `audio/ogg; codecs=opus` | Opus 编码（Ogg 容器） |
| `.aac` | `audio/aac` | Advanced Audio Coding |
| `.m4a` | `audio/mp4` | MP4 容器中的 AAC 音频 |
| `.mp4` | `audio/mp4` | MP4 容器音频 |

## 开发说明

### 环境
- cargo: https://win.rustup.rs/
- visual studio build tools: https://visualstudio.microsoft.com/downloads/#build-tools-for-visual-studio-2022
  只需要C++的桌面开发(包括 MSVC、Clang、CMake或 MSBuild)

```
set RUSTUP_DIST_SERVER=https://mirrors.ustc.edu.cn/rust-static
set RUSTUP_UPDATE_ROOT=https://mirrors.ustc.edu.cn/rust-static/rustup
rustup-init.exe
```
配置镜像：`%USERPROFILE%\.cargo\config.toml`
```
[source.crates-io]
replace-with = 'ustc'

[source.ustc]
registry = "sparse+https://mirrors.ustc.edu.cn/crates.io-index/"
```


### 运行
```
npm install
npm run tauri dev
npm run tauri build
```
