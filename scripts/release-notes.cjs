const { readFileSync, mkdirSync, writeFileSync } = require('node:fs')
const { join, resolve } = require('node:path')

const root = resolve(__dirname, '..')
const { version, build: { productName } } = require('../package.json')
const changelog = readFileSync(join(root, 'CHANGELOG.md'), 'utf8').replace(/\r\n/g, '\n')
const section = changelog.split(/^## /m).find(item => item.split('\n', 1)[0] === version)
if (!section) throw new Error(`CHANGELOG.md 缺少 ${version} 的发布说明。`)
const changes = section.slice(section.indexOf('\n') + 1).trim()
const filename = `Starveil-${version}-win-x64.exe`
const zipFilename = `Starveil-${version}-win-x64.zip`
const output = join(root, 'release', `Starveil-${version}-release-notes.md`)
const notes = `# Starveil ${version}

Windows 10 / 11 x64 · 便携版 / Portable

日常使用推荐下载 **${zipFilename}**，完整解压后运行 **${productName}.exe**，可避免单文件版每次启动时的解压等待。也可以下载并运行单文件便携版 **${filename}**。
For repeated use, download **${zipFilename}**, extract the entire archive, and run **${productName}.exe** to avoid extraction on each launch. The single-file portable **${filename}** is also available.

无需安装 Node.js；首次使用请确认房间号并点击“开启桌面弹幕”。
No Node.js installation is needed. The app interface is in Chinese.

${changes}

## 升级与数据 / Upgrade and data

更新前请从托盘完全退出旧版本。ZIP 版请将整个压缩包解压到新目录后运行；单文件版直接运行新版。配置、每日统计和已保存的弹幕继续使用原目录。
Fully quit the previous version from the tray before updating. Extract the ZIP into a new directory, or run the new single-file portable executable. Existing settings and saved records are reused.

## 校验 / Checksum

两个下载文件分别附带同名的 **.sha256** 校验文件。在 PowerShell 中运行与下载格式对应的命令，并与校验文件中的 SHA-256 值比较：
Each download has a matching **.sha256** file. Run the command for your chosen format in PowerShell and compare the result with its checksum file:

\`\`\`powershell
Get-FileHash -Algorithm SHA256 -LiteralPath '.\\${filename}'
Get-FileHash -Algorithm SHA256 -LiteralPath '.\\${zipFilename}'
\`\`\`
`
mkdirSync(join(root, 'release'), { recursive: true })
writeFileSync(output, notes, 'utf8')
console.log('发布说明：' + output)
