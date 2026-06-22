## 项目介绍
对本地mp3文件夹进行快速检索与定位
1. 选中一个存放mp3的文件夹，会自动扫描并创建对应数据
2. 当文件夹内容更新了，点击同步按钮，会自动更新数据


![alt text](image.png)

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
