# CHANGELOG
## Unreleased
### Features
- 支持箭头设置 `crossing over`

### Bug Fixes
- 修复弯曲箭头导致的额外空间占用不会在排版中显示

## 0.5.0
### Features
- 支持环境选项 `row sep`、`column sep`、`sep`
- 支持双线箭头选项 `Rightarrow`、`Leftarrow`、`Leftrightarrow`、`Mapsto`、`Mapsfrom`

### Changes
- `setTikzcdStyle` 现在用于设置样式名称的行、列间隔

### Bug Fixes
- 修复接近竖直箭头的 `sloped` 标签由于浮点误差随机翻转

## 0.4.0
### Features
- 支持箭头设置 `shift left`、`shift right`
- 支持箭头设置 `bend left`、`bend right`、`in`、`out`、`relative`、`loop`、`loop above`、`loop below`、`loop left`、`loop right`
- 支持箭头设置 `solid`、`dotted`
- 为无效/不支持的设置值添加警告

## 0.3.0
### Features
- 渲染效果更美观，接近原生 tikz-cd
- 支持 `equal` 箭头

### Bug Fixes
- `sloped` 标签不再会上下颠倒
- `marking` 标签现在会使用正常字号

## 0.2.0
### Features
- 支持标签样式设置
- 支持多标签
- 支持箭头样式设置

## 0.1.0
### Features
- 支持单元格解析
- 支持基本的箭头及单标签设置
